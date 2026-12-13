/**
 * Schema-Validated Transcript-to-AI Extraction Pipeline
 *
 * 1. When an LLM provider (Gemini, OpenAI, Groq) is configured, extracts distinct
 *    visit/beneficiary candidates with Zod schema validation + repair-and-retry on malformed JSON.
 * 2. Verifies every extracted field against the original transcript, tagging provenance:
 *    - 'stated': exact verbatim quote found in transcript
 *    - 'ai_interpreted': normalized/interpreted from transcript (flagged for worker review)
 *    - 'conflicting': contradictory values detected
 * 3. Always runs deterministic MoHFW danger-sign rules & negation checks.
 * 4. Falls back cleanly to RulesExtractor when LLM is unconfigured or fails,
 *    explicitly labelling the fallback so the UI never fakes AI extraction.
 */

import { z } from 'zod';
import {
  BeneficiaryRecord,
  FieldEvidence,
  RulesExtractor,
  SupportedLanguage,
  computeRecordLifecycleStatus,
  detectDangerSigns,
  detectRecordIssues,
  detectVisitsMentionedInTranscript,
  segmentTranscript
} from '@bolbahi/core';
import { LLMService } from './llm-service.js';

const ExtractedCandidateSchema = z.object({
  beneficiaryName: z.string().nullable().optional(),
  nameQuote: z.string().nullable().optional(),
  beneficiaryType: z.enum(['pregnant_woman', 'newborn', 'child']).nullable().optional(),
  typeQuote: z.string().nullable().optional(),
  ageValue: z.number().nullable().optional(),
  ageUnit: z.enum(['days', 'weeks', 'months', 'years']).nullable().optional(),
  ageQuote: z.string().nullable().optional(),
  gestationValue: z.number().nullable().optional(),
  gestationUnit: z.enum(['weeks', 'months']).nullable().optional(),
  gestationQuote: z.string().nullable().optional(),
  villageOrLocation: z.string().nullable().optional(),
  locationQuote: z.string().nullable().optional(),
  visitPurpose: z.string().nullable().optional(),
  visitDate: z.string().nullable().optional(),
  observations: z.array(z.string()).optional().default([]),
  servicesProvided: z.array(z.string()).optional().default([]),
  medicinesOrSupplements: z.array(z.string()).optional().default([]),
  workerAction: z.string().nullable().optional(),
  followUpRequired: z.boolean().optional().default(false),
  followUpNote: z.string().nullable().optional(),
  followUpDate: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  sourceSpan: z.string().min(1)
});

const AIExtractionResponseSchema = z.object({
  detectedLanguage: z.string().optional(),
  visitsCount: z.number().int().min(1).optional(),
  candidates: z.array(ExtractedCandidateSchema).min(1)
});

export interface PipelineResult {
  records: BeneficiaryRecord[];
  visitsMentioned?: number;
  extractorUsed: 'llm' | 'rules-fallback' | 'rules';
  providerDetail?: string;
  fallbackReason?: string;
}

function findSpan(
  transcript: string,
  quote?: string | null,
  preferredStart = 0
): { offsets: [number, number]; quote: string; matched: boolean } {
  if (!quote || !quote.trim()) return { offsets: [0, 0], quote: '', matched: false };
  const clean = quote.trim().toLowerCase();
  const lower = transcript.toLowerCase();
  const idx = preferredStart > 0 ? lower.indexOf(clean, preferredStart) : -1;
  const matchedIdx = idx >= 0 ? idx : lower.indexOf(clean);
  if (matchedIdx >= 0) {
    return {
      offsets: [matchedIdx, matchedIdx + quote.trim().length],
      quote: transcript.slice(matchedIdx, matchedIdx + quote.trim().length),
      matched: true
    };
  }
  return { offsets: [0, 0], quote: quote.trim(), matched: false };
}

function buildEvidence<T>(
  transcript: string,
  value: T,
  quote?: string | null,
  preferredStart = 0
): FieldEvidence<T> {
  const span = findSpan(transcript, quote, preferredStart);
  return {
    value,
    offsets: span.offsets,
    quote: span.quote || String(value),
    certainty: span.matched ? 'explicit' : 'uncertain',
    provenance: span.matched ? 'stated' : 'ai_interpreted'
  };
}

export async function runTranscriptPipeline(params: {
  transcript: string;
  sessionId: string;
  workerId: string;
  language: SupportedLanguage;
  llmService: LLMService;
  existingRecordCount?: number;
}): Promise<PipelineResult> {
  const { transcript, sessionId, workerId, language, llmService, existingRecordCount = 0 } = params;
  const rulesExtractor = new RulesExtractor();
  const visitsMentioned = detectVisitsMentionedInTranscript(transcript);

  const configuredProviders = llmService.getConfiguredProviders();
  if (configuredProviders.length === 0) {
    const records = extractWithRules(transcript, sessionId, workerId, existingRecordCount, rulesExtractor);
    return {
      records,
      visitsMentioned,
      extractorUsed: 'rules',
      fallbackReason: 'No LLM API key configured — using deterministic multilingual rules.'
    };
  }

  const systemPrompt = `You are a clinical-documentation extraction engine for India's frontline health workers (ASHA, ANM, Anganwadi).
Extract distinct beneficiary/visit records from the worker's transcript into strict JSON.
RULES:
1. NEVER merge unrelated people or activities. Create one candidate object per distinct beneficiary or visit.
2. ONLY extract facts explicitly supported by the transcript. NEVER invent names, ages, villages, medicines, or diagnoses.
3. For each field, include the verbatim quote from the transcript when present (null if not mentioned).
4. Normalize colloquial/mixed-language speech (Hindi, Hinglish, Kannada, Tamil, Telugu, Malayalam, English) while preserving local names and places.
5. Return ONLY valid JSON matching:
{
  "detectedLanguage": "string",
  "visitsCount": number,
  "candidates": [
    {
      "beneficiaryName": string | null,
      "nameQuote": string | null,
      "beneficiaryType": "pregnant_woman" | "newborn" | "child" | null,
      "typeQuote": string | null,
      "ageValue": number | null,
      "ageUnit": "days" | "weeks" | "months" | "years" | null,
      "ageQuote": string | null,
      "gestationValue": number | null,
      "gestationUnit": "weeks" | "months" | null,
      "gestationQuote": string | null,
      "villageOrLocation": string | null,
      "locationQuote": string | null,
      "visitPurpose": string | null,
      "visitDate": string | null,
      "observations": string[],
      "servicesProvided": string[],
      "medicinesOrSupplements": string[],
      "workerAction": string | null,
      "followUpRequired": boolean,
      "followUpNote": string | null,
      "followUpDate": string | null,
      "notes": string | null,
      "sourceSpan": "exact substring from transcript supporting this entry"
    }
  ]
}`;

  const userPrompt = `Language hint: ${language}\nTranscript:\n"""\n${transcript}\n"""`;

  try {
    let completion = await llmService.complete({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      maxTokens: 1600,
      temperature: 0,
      jsonMode: true
    });

    let parsedJson: unknown;
    let validated: z.infer<typeof AIExtractionResponseSchema> | null = null;

    try {
      parsedJson = JSON.parse(completion.content);
      validated = AIExtractionResponseSchema.parse(parsedJson);
    } catch (parseErr: any) {
      // Repair-and-retry pass once on malformed JSON or schema mismatch
      const repairCompletion = await llmService.complete({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
          { role: 'assistant', content: completion.content },
          {
            role: 'user',
            content: `Your previous JSON failed validation (${parseErr.message}). Return ONLY valid JSON matching the exact schema.`
          }
        ],
        maxTokens: 1600,
        temperature: 0,
        jsonMode: true
      });
      completion = repairCompletion;
      parsedJson = JSON.parse(repairCompletion.content);
      validated = AIExtractionResponseSchema.parse(parsedJson);
    }

    const records: BeneficiaryRecord[] = validated.candidates.map((cand, idx) => {
      const recordId = `rec_${sessionId}_${existingRecordCount + idx + 1}`;
      const span = findSpan(transcript, cand.sourceSpan);
      const segText = span.matched ? span.quote : cand.sourceSpan || transcript;
      const segOffsets: [number, number] = span.matched ? span.offsets : [0, transcript.length];

      // Run deterministic rules on the segment to catch MoHFW danger flags & negation safely
      const rulesRec = rulesExtractor.extract(segText, segOffsets, sessionId, recordId);
      const dangerFlags = detectDangerSigns(segText, segOffsets[0]);

      const fields = { ...rulesRec.fields };

      const segStart = segOffsets[0];
      if (cand.beneficiaryName) {
        fields.name = buildEvidence(transcript, cand.beneficiaryName, cand.nameQuote || cand.beneficiaryName, segStart);
      }
      if (cand.beneficiaryType) {
        fields.beneficiaryType = buildEvidence(transcript, cand.beneficiaryType, cand.typeQuote || cand.beneficiaryType, segStart);
      }
      if (cand.ageValue && cand.ageUnit) {
        fields.age = buildEvidence(
          transcript,
          { value: cand.ageValue, unit: cand.ageUnit, raw: cand.ageQuote || `${cand.ageValue} ${cand.ageUnit}` },
          cand.ageQuote,
          segStart
        );
      }
      if (cand.gestationValue && cand.gestationUnit) {
        fields.gestation = buildEvidence(
          transcript,
          { value: cand.gestationValue, unit: cand.gestationUnit, raw: cand.gestationQuote || `${cand.gestationValue} ${cand.gestationUnit}` },
          cand.gestationQuote,
          segStart
        );
      }
      // Prevent identical gestation duration (e.g. "7 months pregnant") from also being stored as pregnant woman's age
      if (
        fields.beneficiaryType?.value === 'pregnant_woman' &&
        fields.gestation &&
        fields.age &&
        fields.age.value.unit !== 'years' &&
        fields.age.value.value === fields.gestation.value.value &&
        fields.age.value.unit === fields.gestation.value.unit
      ) {
        delete fields.age;
      }
      if (cand.villageOrLocation) {
        fields.place = buildEvidence(transcript, cand.villageOrLocation, cand.locationQuote || cand.villageOrLocation, segStart);
      }
      if (cand.visitPurpose) {
        fields.visitPurpose = buildEvidence(transcript, cand.visitPurpose, cand.visitPurpose, segStart);
      }
      if (cand.visitDate) {
        fields.visitDate = buildEvidence(transcript, cand.visitDate, cand.visitDate, segStart);
      }
      if (cand.servicesProvided.length > 0) {
        fields.serviceProvided = cand.servicesProvided.map((s) => buildEvidence(transcript, s, s, segStart));
      }
      if (cand.medicinesOrSupplements.length > 0) {
        fields.medicineOrSupplement = cand.medicinesOrSupplements.map((m) => buildEvidence(transcript, m, m, segStart));
      }
      if (cand.workerAction) {
        fields.workerAction = buildEvidence(transcript, cand.workerAction, cand.workerAction, segStart);
      }
      if (cand.notes) {
        fields.notes = buildEvidence(transcript, cand.notes, cand.notes, segStart);
      }
      if (cand.observations.length > 0 && fields.symptoms.length === 0) {
        fields.symptoms = cand.observations.map((obs) => buildEvidence(transcript, obs, obs, segStart));
      }
      if (cand.followUpRequired || cand.followUpNote) {
        const fuText = cand.followUpNote || 'Follow-up required';
        fields.followUp = buildEvidence(
          transcript,
          { text: fuText, relativeTime: cand.followUpDate || undefined },
          cand.followUpDate || cand.followUpNote,
          segStart
        );
      }

      const rec: BeneficiaryRecord = {
        id: recordId,
        sessionId,
        workerId,
        segmentOffsets: segOffsets,
        segmentTranscript: segText,
        status: 'captured',
        fields,
        dangerFlags: dangerFlags.length > 0 ? dangerFlags : rulesRec.dangerFlags,
        issues: [],
        corrections: [],
        createdAt: new Date().toISOString()
      };
      return rec;
    });

    for (const rec of records) {
      rec.issues = detectRecordIssues(rec, records);
      rec.status = computeRecordLifecycleStatus(rec);
    }

    return {
      records,
      visitsMentioned: validated.visitsCount ?? visitsMentioned,
      extractorUsed: 'llm',
      providerDetail: `${completion.provider} (${completion.model})`
    };
  } catch (err: any) {
    const records = extractWithRules(transcript, sessionId, workerId, existingRecordCount, rulesExtractor);
    return {
      records,
      visitsMentioned,
      extractorUsed: 'rules-fallback',
      fallbackReason: `LLM extraction failed (${err.message}). Deterministic rules fallback applied.`
    };
  }
}

function extractWithRules(
  transcript: string,
  sessionId: string,
  workerId: string,
  existingRecordCount: number,
  rulesExtractor: RulesExtractor
): BeneficiaryRecord[] {
  const segments = segmentTranscript(transcript);
  const records: BeneficiaryRecord[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const recordId = `rec_${sessionId}_${existingRecordCount + i + 1}`;
    const rec = rulesExtractor.extract(seg.text, seg.offsets, sessionId, recordId);
    rec.workerId = workerId;
    rec.createdAt = new Date().toISOString();
    records.push(rec);
  }
  for (const rec of records) {
    rec.issues = detectRecordIssues(rec, records);
    rec.status = computeRecordLifecycleStatus(rec);
  }
  return records;
}
