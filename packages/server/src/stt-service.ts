/**
 * Speech-to-Text provider interface and Sarvam AI Saaras v3 implementation.
 * Docs: https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
 * Supports Indian languages + English, code-mixing (Hinglish), in-memory chunk processing.
 */

export interface STTResult {
  transcript: string;
  confidence?: number;
  provider: 'sarvam' | 'openai' | 'mock';
  mode: string;
  languageCode?: string;
  fallbackReason?: string;
}

export interface STTProvider {
  readonly name: 'sarvam' | 'openai' | 'mock';
  transcribeChunk(audioBuffer: Buffer, mimeType: string, languageCode?: string, mode?: string): Promise<STTResult>;
}

function sanitizeOptionalKey(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.includes('your_') || trimmed.includes('YOUR_') || trimmed.includes('CHANGE_THIS')) {
    return undefined;
  }
  return trimmed;
}

function toWhisperLanguage(lang?: string): string | undefined {
  const clean = (lang || '').trim().toLowerCase();
  if (!clean || clean === 'hinglish' || clean === 'hi-en') return undefined;
  const code = clean.split('-')[0];
  return ['hi', 'kn', 'ta', 'te', 'ml', 'en', 'bn', 'gu', 'mr', 'pa'].includes(code) ? code : undefined;
}

export function normalizeSarvamLanguage(lang?: string): { languageCode: string; mode: string } {
  const raw = (lang || 'hi-IN').trim();
  const lower = raw.toLowerCase();
  if (lower === 'hinglish' || lower === 'hi-en') {
    return { languageCode: 'hi-IN', mode: 'codemix' };
  }
  const map: Record<string, string> = {
    hi: 'hi-IN',
    kn: 'kn-IN',
    ta: 'ta-IN',
    te: 'te-IN',
    ml: 'ml-IN',
    en: 'en-IN',
    bn: 'bn-IN',
    gu: 'gu-IN',
    mr: 'mr-IN',
    pa: 'pa-IN',
    od: 'od-IN'
  };
  const languageCode = map[lower] || (raw.includes('-') ? raw : 'hi-IN');
  return { languageCode, mode: 'transcribe' };
}

export class SarvamSTTProvider implements STTProvider {
  public readonly name = 'sarvam' as const;
  private apiKey: string;
  private openAiApiKey?: string;
  private endpoint = 'https://api.sarvam.ai/speech-to-text';

  constructor(apiKey: string, openAiApiKey?: string) {
    this.apiKey = apiKey;
    this.openAiApiKey = sanitizeOptionalKey(openAiApiKey);
  }

  private async transcribeWithOpenAi(
    audioBuffer: Buffer,
    mimeType: string,
    languageCode: string,
    mode: string,
    reason: string
  ): Promise<STTResult> {
    if (!this.openAiApiKey) {
      throw new Error(reason);
    }
    const ext = mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp3') ? 'mp3' : 'wav';
    const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
    const formData = new FormData();
    formData.append('file', new Blob([audioBuffer], { type: mimeType }), `audio.${ext}`);
    formData.append('model', process.env.OPENAI_STT_MODEL || 'whisper-1');
    const whisperLang = toWhisperLanguage(languageCode);
    if (whisperLang) {
      formData.append('language', whisperLang);
    }
    const res = await fetch(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.openAiApiKey}` },
      body: formData,
      signal: AbortSignal.timeout(20000)
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`${reason}; OpenAI Whisper fallback HTTP ${res.status}: ${errText.slice(0, 160)}`);
    }
    const data = (await res.json()) as any;
    return {
      transcript: data.text || '',
      provider: 'openai',
      mode,
      languageCode,
      fallbackReason: reason
    };
  }

  public async transcribeChunk(
    audioBuffer: Buffer,
    mimeType: string = 'audio/wav',
    languageCode: string = 'hi-IN',
    explicitMode?: string
  ): Promise<STTResult> {
    if (!audioBuffer || audioBuffer.length === 0) {
      throw new Error('Empty audio buffer received.');
    }

    const normalized = normalizeSarvamLanguage(languageCode);
    const mode = explicitMode || normalized.mode;

    if (!this.apiKey) {
      return this.transcribeWithOpenAi(
        audioBuffer,
        mimeType,
        normalized.languageCode,
        mode,
        'Sarvam API key is not configured.'
      );
    }

    const ext = mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp3') ? 'mp3' : 'wav';
    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: mimeType });
    formData.append('file', blob, `audio.${ext}`);
    formData.append('model', 'saaras:v3');
    formData.append('language_code', normalized.languageCode);
    formData.append('mode', mode);

    try {
      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'api-subscription-key': this.apiKey
        },
        body: formData,
        signal: AbortSignal.timeout(15000)
      });

      if (!res.ok) {
        const errText = await res.text();
        const reason = `Sarvam STT failed HTTP ${res.status}: ${errText.slice(0, 200)}`;
        return this.transcribeWithOpenAi(audioBuffer, mimeType, normalized.languageCode, mode, reason);
      }

      const data = (await res.json()) as any;
      return {
        transcript: data.transcript || '',
        confidence: data.confidence,
        provider: 'sarvam',
        mode,
        languageCode: data.language_code || normalized.languageCode
      };
    } catch (err: any) {
      const reason = err?.message || 'Sarvam STT request failed';
      return this.transcribeWithOpenAi(audioBuffer, mimeType, normalized.languageCode, mode, reason);
    }
  }
}

export class MockSTTProvider implements STTProvider {
  public readonly name = 'mock' as const;

  public async transcribeChunk(
    _audioBuffer: Buffer,
    _mimeType: string,
    languageCode?: string
  ): Promise<STTResult> {
    return {
      transcript:
        'aaj pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai, sab theek hai. phir doosra visit radha ke ghar tha jiska navjaat shishu 14 din ka hai, doodh nahi pi raha. teesra ghar pooja ke yahan gaye jiska bachha 2 saal ka hai.',
      provider: 'mock',
      mode: 'mock',
      languageCode: languageCode || 'hi-IN'
    };
  }
}
