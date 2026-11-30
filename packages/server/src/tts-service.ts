/**
 * Text-to-Speech Service using Sarvam AI Bulbul
 * Endpoint: POST https://api.sarvam.ai/text-to-speech
 * Supports Indian languages (hi-IN, kn-IN, ta-IN, te-IN, ml-IN, en-IN).
 * When unconfigured, explicitly reports fallback to browser SpeechSynthesis.
 */

export interface TTSResult {
  audioBase64?: string;
  mimeType?: string;
  provider: 'sarvam' | 'browser-fallback';
  model?: string;
  fallbackReason?: string;
}

export class SarvamTTSService {
  private apiKey?: string;
  private model: string;
  private speaker: string;
  private endpoint = 'https://api.sarvam.ai/text-to-speech';

  constructor(apiKey?: string) {
    this.apiKey = apiKey && !apiKey.includes('your_') ? apiKey : undefined;
    this.model = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
    this.speaker = process.env.SARVAM_TTS_SPEAKER || 'ritu';
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  public async synthesize(params: {
    text: string;
    languageCode?: string;
    pace?: number;
  }): Promise<TTSResult> {
    if (!this.apiKey) {
      return {
        provider: 'browser-fallback',
        fallbackReason: 'Sarvam API key is not configured.'
      };
    }

    const cleanText = params.text.trim().slice(0, 2400);
    if (!cleanText) {
      return {
        provider: 'browser-fallback',
        fallbackReason: 'Empty text.'
      };
    }

    const pace = Math.min(2.0, Math.max(0.5, params.pace ?? 1.0));
    const languageCode = params.languageCode || 'hi-IN';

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
        return {
          provider: 'browser-fallback',
          fallbackReason: `Sarvam TTS HTTP ${res.status}: ${errText.slice(0, 120)}`
        };
      }

      const data = (await res.json()) as any;
      const audioBase64 = Array.isArray(data.audios) ? data.audios[0] : data.audio;
      if (!audioBase64) {
        return {
          provider: 'browser-fallback',
          fallbackReason: 'Sarvam TTS returned no audio payload.'
        };
      }

      return {
        audioBase64,
        mimeType: 'audio/wav',
        provider: 'sarvam',
        model: this.model
      };
    } catch (err: any) {
      return {
        provider: 'browser-fallback',
        fallbackReason: err.message || 'Sarvam TTS request failed.'
      };
    }
  }
}
