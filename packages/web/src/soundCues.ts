/**
 * Mutable gentle Web Audio cues for Listening & Saved states.
 * Never overlaps active TTS speech (`isTtsSpeaking` guard) and defaults gracefully if AudioContext is blocked.
 */

const SOUND_CUES_KEY = 'bolbahi_sound_cues';

export function getSoundCuesEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  const raw = localStorage.getItem(SOUND_CUES_KEY);
  return raw === null ? true : raw === 'true';
}

export function setSoundCuesEnabled(enabled: boolean): boolean {
  const val = Boolean(enabled);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SOUND_CUES_KEY, val ? 'true' : 'false');
  }
  return val;
}

export function playSoundCue(
  kind: 'listening' | 'saved',
  opts?: { isTtsSpeaking?: boolean; muted?: boolean }
): boolean {
  if (!getSoundCuesEnabled() || opts?.muted || opts?.isTtsSpeaking) {
    return false;
  }
  if (typeof window === 'undefined') return false;
  const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = kind === 'listening' ? [587.33, 880] : [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.05, now + idx * 0.085 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.12);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 350);
    return true;
  } catch {
    return false;
  }
}
