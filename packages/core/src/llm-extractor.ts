/**
 * Optional LLM Extractor with strict verbatim evidence validation.
 * Rule: Any field value whose evidence quote does NOT appear verbatim in the original transcript is dropped.
 * On any failure or parse issue, automatically falls back to RulesExtractor.
 */

import { BeneficiaryRecord } from './types.js';
import { RulesExtractor } from './extractor.js';

export interface LLMConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export class LLMExtractor {
  private fallbackExtractor = new RulesExtractor();
  private config: LLMConfig;

  constructor(config: LLMConfig = {}) {
    this.config = config;
  }

  public async extract(
    segmentText: string,
    segmentOffsets: [number, number],
    sessionId: string,
    recordId: string
  ): Promise<{ record: BeneficiaryRecord; extractorUsed: 'llm' | 'rules' }> {
    // If no API key configured, immediately use deterministic rules
    if (!this.config.apiKey || !this.config.baseUrl) {
      const rec = this.fallbackExtractor.extract(segmentText, segmentOffsets, sessionId, recordId);
      return { record: rec, extractorUsed: 'rules' };
    }

    try {
      // Call Gemini / OpenAI-compatible endpoint with JSON Schema
      const baseUrl = this.config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta/openai';
      const model = this.config.model || 'gemini-4-hydrogen';
      const prompt = `You are a medical record extractor for India's frontline health workers (ASHA).
Extract beneficiary visit details from this debrief transcript into JSON.
Transcript:
"""
${segmentText}
"""
Rules:
1. Every field MUST include the exact verbatim quote from the transcript and start/end character offsets within this segment.
2. If not explicitly mentioned, omit the field.
3. NEVER invent or infer symptoms or advice.`;

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
          temperature: 0
        })
      });

      if (!res.ok) {
        throw new Error(`LLM call failed with HTTP ${res.status}`);
      }

      const data = await res.json() as any;
      const parsed = JSON.parse(data.choices[0].message.content);

      // Validate verbatim evidence quotes:
      // Drop any value whose evidence quote does not appear verbatim in segmentText
      const baseRec = this.fallbackExtractor.extract(segmentText, segmentOffsets, sessionId, recordId);

      // If name was extracted by LLM, check verbatim
      if (parsed.name && parsed.name.quote && segmentText.includes(parsed.name.quote)) {
        baseRec.fields.name = {
          value: parsed.name.value,
          quote: parsed.name.quote,
          offsets: [segmentOffsets[0] + segmentText.indexOf(parsed.name.quote), segmentOffsets[0] + segmentText.indexOf(parsed.name.quote) + parsed.name.quote.length],
          certainty: 'explicit'
        };
      }

      return { record: baseRec, extractorUsed: 'llm' };
    } catch {
      // Graceful fallback to deterministic rules
      const rec = this.fallbackExtractor.extract(segmentText, segmentOffsets, sessionId, recordId);
      return { record: rec, extractorUsed: 'rules' };
    }
  }
}
