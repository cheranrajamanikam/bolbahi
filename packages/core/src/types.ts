export type BeneficiaryType = 'pregnant_woman' | 'newborn' | 'child';

export interface FieldEvidence<T = string> {
  value: T;
  offsets: [number, number]; // [start, end] in original transcript
  quote: string;
  certainty: 'explicit' | 'uncertain';
}

export interface RecordFields {
  name?: FieldEvidence<string>;
  beneficiaryType?: FieldEvidence<BeneficiaryType>;
  age?: FieldEvidence<{ value: number; unit: 'days' | 'weeks' | 'months' | 'years'; raw: string }>;
  gestation?: FieldEvidence<{ value: number; unit: 'weeks' | 'months'; raw: string }>;
  symptoms: FieldEvidence<string>[];
  vaccinationsGiven: FieldEvidence<string>[];
  vaccinationsPlanned: FieldEvidence<string>[];
  weight?: FieldEvidence<{ value: number; unit: 'kg'; raw: string }>;
  temperature?: FieldEvidence<{ value: number; unit: 'F' | 'C'; raw: string }>;
  followUp?: FieldEvidence<{ text: string; relativeTime?: string }>;
  place?: FieldEvidence<string>;
}

export type IssueSeverity = 'blocking' | 'warning';

export interface RecordIssue {
  code:
    | 'MISSING_NAME'
    | 'MISSING_TYPE'
    | 'MISSING_AGE_OR_GESTATION'
    | 'SIMILAR_NAME'
    | 'PRONOUN_ONLY'
    | 'IMPLAUSIBLE_GESTATION'
    | 'IMPLAUSIBLE_AGE'
    | 'FUZZY_MATCH';
  severity: IssueSeverity;
  field: string;
  message: string;
}

export interface DangerFlag {
  id: string;
  ruleId: string;
  category: 'maternal' | 'newborn';
  title: string;
  quote: string;
  offsets: [number, number];
  sourceUrl: string;
  guidance: string; // "Mentioned: [quote]. Per MoHFW guidance, inform the ANM or refer."
  acknowledged: boolean;
  acknowledgedAt?: string;
}

export interface Correction {
  id: string;
  field: string;
  oldValue: any;
  newValue: any;
  method: 'voice' | 'text';
  quote: string;
  timestamp: string;
}

export interface BeneficiaryRecord {
  id: string;
  sessionId: string;
  segmentOffsets: [number, number];
  segmentTranscript: string;
  status: 'draft' | 'confirmed';
  fields: RecordFields;
  dangerFlags: DangerFlag[];
  issues: RecordIssue[];
  corrections: Correction[];
  confirmedAt?: string;
}

export interface ChunkProgress {
  total: number;
  processed: number;
  failed: number;
}

export interface Session {
  id: string;
  createdAt: string;
  consentGiven: boolean;
  language: 'hi' | 'en' | 'hinglish';
  transcript: string;
  chunkStatus: ChunkProgress;
  extractorUsed: 'rules' | 'llm';
  visitsMentioned?: number;
  status: 'active' | 'completed';
}

export interface Reconciliation {
  visitsMentioned?: number;
  recordsFound: number;
  recordsConfirmed: number;
  recordsIncomplete: number;
  matches: boolean;
  warning?: string;
}

export interface FollowUpItem {
  recordId: string;
  beneficiaryName: string;
  note: string;
  dueText: string;
  dueDateApprox?: string;
}

export interface DayCloseSummary {
  sessionId: string;
  date: string;
  totalVisitsMentioned?: number;
  totalRecords: number;
  confirmedCount: number;
  openFlagsCount: number;
  openFlags: DangerFlag[];
  followUpsDue: FollowUpItem[];
  processingDurationMs?: number;
  spokenSummaryText: string;
}

export interface MemoryItem {
  id: string;
  kind: 'term' | 'place' | 'preference';
  text: string;
  source: 'worker-approved' | 'hindsight-suggestion';
  createdAt: string;
  approved: boolean;
}
