import { synthesizeSpeech } from './api';

export interface QueuedSpeechOptions {
  languageCode: string;
  pace?: number;
  muted?: boolean;
  suppressAuthPrompt?: boolean;
  onNotice?: (notice: string) => void;
  onPlayingChange?: (speaking: boolean) => void;
}

let activeGeneration = 0;
let activeAudioEl: HTMLAudioElement | null = null;
let sharedAudioContext: AudioContext | null = null;

/**
 * Unlock browser audio playback synchronously from a user click/tap gesture
 * so asynchronous Sarvam TTS Audio playback does not hit NotAllowedError.
 */
export function unlockBrowserAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
        sharedAudioContext = new AudioCtx();
      }
      if (sharedAudioContext.state === 'suspended') {
        sharedAudioContext.resume().catch(() => {});
      }
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Split multi-sentence text cleanly across English and Indic punctuation (danda '।', '.', '?', '!')
 * while guaranteeing each chunk stays under Sarvam TTS character bounds.
 */
export function splitIntoSpeakableSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const rawParts = clean.split(/(?<=[।.?!])\s+/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  for (const part of rawParts) {
    if (part.length <= 420) {
      chunks.push(part);
    } else {
      // Split long run-on clause on commas or spaces
      let remaining = part;
      while (remaining.length > 420) {
        let cut = remaining.lastIndexOf(',', 420);
        if (cut < 120) cut = remaining.lastIndexOf(' ', 420);
        if (cut < 80) cut = 420;
        chunks.push(remaining.slice(0, cut + 1).trim());
        remaining = remaining.slice(cut + 1).trim();
      }
      if (remaining) chunks.push(remaining);
    }
  }
  return chunks;
}

export function stopQueuedSpeech(): void {
  activeGeneration++;
  if (activeAudioEl) {
    try {
      activeAudioEl.onended = null;
      activeAudioEl.onerror = null;
      activeAudioEl.pause();
      activeAudioEl.src = '';
    } catch {
      // Ignore cleanup errors
    }
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cleanup errors
    }
  }
}

function playSingleAudioBase64(
  base64: string,
  mimeType: string,
  pace: number,
  generation: number
): Promise<'ok' | 'autoplay-blocked' | 'error'> {
  return new Promise((resolve) => {
    if (generation !== activeGeneration) {
      resolve('ok');
      return;
    }
    const audio = new Audio(`data:${mimeType};base64,${base64}`);
    activeAudioEl = audio;
    audio.playbackRate = pace;
    audio.onended = () => {
      if (activeAudioEl === audio) activeAudioEl = null;
      resolve('ok');
    };
    audio.onerror = () => {
      if (activeAudioEl === audio) activeAudioEl = null;
      resolve('error');
    };
    audio.play().catch((err: any) => {
      if (activeAudioEl === audio) activeAudioEl = null;
      if (err?.name === 'NotAllowedError') {
        resolve('autoplay-blocked');
      } else {
        resolve('error');
      }
    });
  });
}

function playBrowserSynthesisSentence(
  sentence: string,
  languageCode: string,
  pace: number,
  generation: number
): Promise<{ ok: boolean; noVoice?: boolean }> {
  return new Promise((resolve) => {
    if (generation !== activeGeneration) {
      resolve({ ok: true });
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve({ ok: false, noVoice: true });
      return;
    }
    const voices = window.speechSynthesis.getVoices?.() || [];
    const prefix = languageCode.split('-')[0].toLowerCase();
    const hasExactOrPrefix =
      voices.length === 0 || voices.some((v) => v.lang.toLowerCase().startsWith(prefix));

    const utter = new SpeechSynthesisUtterance(sentence);
    utter.lang = languageCode;
    utter.rate = pace;
    if (voices.length > 0) {
      const match =
        voices.find((v) => v.lang.toLowerCase() === languageCode.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
      if (match) utter.voice = match;
    }
    utter.onend = () => resolve({ ok: true, noVoice: !hasExactOrPrefix });
    utter.onerror = () => resolve({ ok: false, noVoice: !hasExactOrPrefix });
    try {
      window.speechSynthesis.speak(utter);
    } catch {
      resolve({ ok: false, noVoice: !hasExactOrPrefix });
    }
  });
}

/**
 * Play multi-sentence text sequentially using a sentence-level audio queue.
 * Prefetches the next Sarvam TTS audio chunk while the current one plays so
 * long responses never truncate, never duplicate, and only resolve after completion.
 */
export async function speakSentenceQueue(
  text: string,
  opts: QueuedSpeechOptions
): Promise<boolean> {
  if (opts.muted || !text.trim()) {
    opts.onPlayingChange?.(false);
    return false;
  }

  stopQueuedSpeech();
  const generation = activeGeneration;
  const sentences = splitIntoSpeakableSentences(text);
  if (sentences.length === 0) {
    opts.onPlayingChange?.(false);
    return false;
  }

  const pace = opts.pace ?? 1.0;
  opts.onPlayingChange?.(true);

  const ttsRequests = sentences.map((sentence) =>
    synthesizeSpeech(sentence, opts.languageCode, pace, opts.suppressAuthPrompt).catch((err: any) => ({
      provider: 'browser-fallback' as const,
      fallbackReason: err?.message || 'Network failure'
    }))
  );

  let usedBrowserFallback = false;
  let anyPlayed = false;

  try {
    for (let i = 0; i < sentences.length; i++) {
      if (generation !== activeGeneration) {
        return anyPlayed;
      }

      const res = await ttsRequests[i];
      if (generation !== activeGeneration) {
        return anyPlayed;
      }

      if ((res.provider === 'sarvam' || res.provider === 'openai') && res.audioBase64) {
        opts.onNotice?.(res.provider === 'openai' ? 'OpenAI TTS (tts-1 fallback)' : 'Sarvam TTS (bulbul)');
        const status = await playSingleAudioBase64(
          res.audioBase64,
          res.mimeType || 'audio/wav',
          pace,
          generation
        );
        if (status === 'ok') {
          anyPlayed = true;
          continue;
        }
        if (status === 'autoplay-blocked') {
          opts.onNotice?.('Browser autoplay blocked — tap Replay to listen');
          return false;
        }
      }

      // Honest browser SpeechSynthesis fallback (never silently drops into text-only without notice)
      usedBrowserFallback = true;
      const reason = res.fallbackReason ? ` (${res.fallbackReason})` : '';
      const synResult = await playBrowserSynthesisSentence(
        sentences[i],
        opts.languageCode,
        pace,
        generation
      );
      if (synResult.ok) {
        anyPlayed = true;
        opts.onNotice?.(
          synResult.noVoice
            ? `No native ${opts.languageCode} voice on device — attempted browser fallback`
            : `Browser SpeechSynthesis fallback${reason}`
        );
      } else {
        opts.onNotice?.(`Voice playback unavailable for ${opts.languageCode}${reason} — caption shown`);
      }
    }

    if (usedBrowserFallback && !anyPlayed) {
      opts.onNotice?.(`No spoken voice available for ${opts.languageCode} — caption shown`);
    }
    return anyPlayed;
  } finally {
    if (generation === activeGeneration) {
      opts.onPlayingChange?.(false);
    }
  }
}
