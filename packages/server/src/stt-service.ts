/**
 * Speech-to-Text provider interface and implementation for Sarvam STT.
 * Docs: https://docs.sarvam.ai/api/speech-to-text/transcribe
 * Supports Indian languages + English, code-mixing, in-memory chunk processing.
 */

export interface STTProvider {
  transcribeChunk(audioBuffer: Buffer, mimeType: string, languageCode?: string): Promise<{ transcript: string; confidence?: number }>;
}

export class SarvamSTTProvider implements STTProvider {
  private apiKey: string;
  private endpoint = 'https://api.sarvam.ai/speech-to-text';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  public async transcribeChunk(
    audioBuffer: Buffer,
    mimeType: string = 'audio/wav',
    languageCode: string = 'hi-IN'
  ): Promise<{ transcript: string; confidence?: number }> {
    // Check key
    if (!this.apiKey) {
      throw new Error('Sarvam API key is not configured.');
    }

    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: mimeType });
    formData.append('file', blob, 'audio.wav');
    formData.append('model', 'saaras:v1');
    formData.append('language_code', languageCode);

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'api-subscription-key': this.apiKey
      },
      body: formData
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Sarvam STT failed HTTP ${res.status}: ${errText}`);
    }

    const data = await res.json() as any;
    return {
      transcript: data.transcript || '',
      confidence: data.confidence
    };
  }
}

export class MockSTTProvider implements STTProvider {
  public async transcribeChunk(
    _audioBuffer: Buffer,
    _mimeType: string,
    _languageCode?: string
  ): Promise<{ transcript: string }> {
    // Fallback mock transcript simulating a 3-visit debrief
    return {
      transcript: 'aaj pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai, sab theek hai. phir doosra visit radha ke ghar tha jiska navjaat shishu 14 din ka hai, doodh nahi pi raha. teesra ghar pooja ke yahan gaye jiska bachha 2 saal ka hai.'
    };
  }
}
