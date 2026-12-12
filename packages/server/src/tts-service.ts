/**
 * Text-to-Speech Service using Sarvam AI Bulbul
 * Endpoint: POST https://api.sarvam.ai/text-to-speech
 * Supports Indian languages (hi-IN, kn-IN, ta-IN, te-IN, ml-IN, en-IN).
 * When unconfigured, explicitly reports fallback to browser SpeechSynthesis.
 */

export interface TTSResult {
  audioBase64?: string;
  mimeType?: string;
  provider: 'sarvam' | 'openai' | 'browser-fallback';
  model?: string;
  fallbackReason?: string;
}

function sanitizeOptionalKey(key?: string): string | undefined {
  const trimmed = key?.trim();
  if (!trimmed || trimmed.includes('your_') || trimmed.includes('YOUR_') || trimmed.includes('CHANGE_THIS')) {
    return undefined;
  }
  return trimmed;
}

export class SarvamTTSService {
  private apiKey?: string;
  private openAiApiKey?: string;
  private model: string;
  private speaker: string;
  private endpoint = 'https://api.sarvam.ai/text-to-speech';

  constructor(apiKey?: string, openAiApiKey?: string) {
    this.apiKey = sanitizeOptionalKey(apiKey);
    this.openAiApiKey = sanitizeOptionalKey(openAiApiKey);
    this.model = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
    this.speaker = process.env.SARVAM_TTS_SPEAKER || 'ritu';
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey || this.openAiApiKey);
  }

  private async synthesizeWithOpenAi(
    cleanText: string,
    pace: number,
    sarvamReason: string
  ): Promise<TTSResult> {
    if (!this.openAiApiKey) {
      return {
        provider: 'browser-fallback',
        fallbackReason: sarvamReason
      };
    }
    const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
    const model = process.env.OPENAI_TTS_MODEL || 'tts-1';
    const voice = process.env.OPENAI_TTS_VOICE || 'nova';
    const speed = Math.min(4.0, Math.max(0.25, pace));
    try {
      const res = await fetch(`${baseUrl}/audio/speech`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.openAiApiKey}`
        },
        body: JSON.stringify({
          model,
          voice,
          input: cleanText,
          response_format: 'wav',
          speed
        }),
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) {
        const errText = await res.text();
        return {
          provider: 'browser-fallback',
          fallbackReason: `${sarvamReason}; OpenAI TTS HTTP ${res.status}: ${errText.slice(0, 100)}`
        };
      }
      const audioBase64 = Buffer.from(await res.arrayBuffer()).toString('base64');
      if (!audioBase64) {
        return {
          provider: 'browser-fallback',
          fallbackReason: `${sarvamReason}; OpenAI TTS returned empty audio.`
        };
      }
      return {
        audioBase64,
        mimeType: 'audio/wav',
        provider: 'openai',
        model,
        fallbackReason: sarvamReason
      };
    } catch (err: any) {
      return {
        provider: 'browser-fallback',
        fallbackReason: `${sarvamReason}; OpenAI TTS failed: ${err?.message || 'request error'}`
      };
    }
  }

  public async synthesize(params: {
    text: string;
    languageCode?: string;
    pace?: number;
  }): Promise<TTSResult> {
    const cleanText = params.text.trim().slice(0, 2400);
    if (!cleanText) {
      return {
        provider: 'browser-fallback',
        fallbackReason: 'Empty text.'
      };
    }

    const pace = Math.min(2.0, Math.max(0.5, params.pace ?? 1.0));
    const languageCode = params.languageCode || 'hi-IN';

    if (!this.apiKey) {
      return this.synthesizeWithOpenAi(cleanText, pace, 'Sarvam API key is not configured.');
    }

    try {
      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': this.apiKey
        },
        body: JSON.stringify({
          text: cleanText,
          target_language_code: languageCode,
          language_code: languageCode,
          model: this.model,
          speaker: this.speaker,
          pace,
          speech_sample_rate: 22050,
          output_audio_codec: 'wav'
        }),
        signal: AbortSignal.timeout(12000)
      });

      if (!res.ok) {
        const errText = await res.text();
        return this.synthesizeWithOpenAi(
          cleanText,
          pace,
          `Sarvam TTS HTTP ${res.status}: ${errText.slice(0, 120)}`
        );
      }

      const data = (await res.json()) as any;
      const audioBase64 = Array.isArray(data.audios) ? data.audios[0] : data.audio;
      if (!audioBase64) {
        return this.synthesizeWithOpenAi(cleanText, pace, 'Sarvam TTS returned no audio payload.');
      }

      return {
        audioBase64,
        mimeType: 'audio/wav',
        provider: 'sarvam',
        model: this.model
      };
    } catch (err: any) {
      return this.synthesizeWithOpenAi(
        cleanText,
        pace,
        err.message || 'Sarvam TTS request failed.'
      );
    }
  }
}
