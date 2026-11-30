/**
 * Speech-to-Text provider interface and Sarvam AI Saaras v3 implementation.
 * Docs: https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
 * Supports Indian languages + English, code-mixing (Hinglish), in-memory chunk processing.
 */

export interface STTResult {
  transcript: string;
  confidence?: number;
  provider: 'sarvam' | 'mock';
  mode: string;
  languageCode?: string;
}

export interface STTProvider {
  readonly name: 'sarvam' | 'mock';
  transcribeChunk(audioBuffer: Buffer, mimeType: string, languageCode?: string, mode?: string): Promise<STTResult>;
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
  private endpoint = 'https://api.sarvam.ai/speech-to-text';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  public async transcribeChunk(
    audioBuffer: Buffer,
    mimeType: string = 'audio/wav',
    languageCode: string = 'hi-IN',
    explicitMode?: string
  ): Promise<STTResult> {
    if (!this.apiKey) {
      throw new Error('Sarvam API key is not configured.');
    }
    if (!audioBuffer || audioBuffer.length === 0) {
      throw new Error('Empty audio buffer received.');
    }

    const normalized = normalizeSarvamLanguage(languageCode);
    const mode = explicitMode || normalized.mode;
    const ext = mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp3') ? 'mp3' : 'wav';

    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: mimeType });
    formData.append('file', blob, `audio.${ext}`);
    formData.append('model', 'saaras:v3');
    formData.append('language_code', normalized.languageCode);
    formData.append('mode', mode);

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
      throw new Error(`Sarvam STT failed HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as any;
    return {
      transcript: data.transcript || '',
      confidence: data.confidence,
      provider: 'sarvam',
      mode,
      languageCode: data.language_code || normalized.languageCode
    };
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
