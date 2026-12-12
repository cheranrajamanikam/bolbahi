export type BeneficiaryType = 'pregnant_woman' | 'newborn' | 'child';

export type FieldProvenance = 'stated' | 'ai_interpreted' | 'missing' | 'conflicting';

export type FieldIntegrityStatus =
  | 'Explicit'
  | 'Uncertain'
  | 'Missing'
  | 'Conflicting'
  | 'Human-confirmed';

export interface FieldIntegrityEntry {
  field: string;
  label: string;
  valueDisplay: string;
  status: FieldIntegrityStatus;
  quote?: string;
  offsets?: [number, number];
  confirmationRequired: boolean;
  reason?: string;
}

export interface ContradictionItem {
  recordId: string;
  field: string;
  message: string;
}

export interface FieldEvidence<T = string> {
  value: T;
  offsets: [number, number]; // [start, end] in original transcript
  quote: string;
  certainty: 'explicit' | 'uncertain';
  provenance?: FieldProvenance;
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
  visitDate?: FieldEvidence<string>;
  visitPurpose?: FieldEvidence<string>;
  serviceProvided?: FieldEvidence<string>[];
  medicineOrSupplement?: FieldEvidence<string>[];
  workerAction?: FieldEvidence<string>;
  notes?: FieldEvidence<string>;
}

export type IssueSeverity = 'blocking' | 'warning';

export interface RecordIssue {
  code:
    | 'MISSING_NAME'
    | 'MISSING_TYPE'
    | 'MISSING_AGE_OR_GESTATION'
    | 'MISSING_LOCATION'
    | 'SIMILAR_NAME'
    | 'PRONOUN_ONLY'
    | 'IMPLAUSIBLE_GESTATION'
    | 'IMPLAUSIBLE_AGE'
    | 'FUZZY_MATCH'
    | 'CONFLICTING_FIELDS'
    | 'DUPLICATE_ENTRY';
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

export type RecordStatus =
  | 'captured'
  | 'incomplete'
  | 'awaiting_review'
  | 'ready_for_confirmation'
  | 'confirmed'
  | 'draft';

export interface BeneficiaryRecord {
  id: string;
  sessionId: string;
  workerId?: string;
  segmentOffsets: [number, number];
  segmentTranscript: string;
  status: RecordStatus;
  fields: RecordFields;
  dangerFlags: DangerFlag[];
  issues: RecordIssue[];
  corrections: Correction[];
  createdAt?: string;
  updatedAt?: string;
  confirmedAt?: string;
}

export type SupportedLanguage = 'hi' | 'kn' | 'ta' | 'te' | 'ml' | 'en' | 'hinglish';

export interface ChunkProgress {
  total: number;
  processed: number;
  failed: number;
}

export type ConversationState =
  | 'IDLE'
  | 'GREETING'
  | 'SPEAKING'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'ANALYZING'
  | 'GENERATING_FOLLOWUP'
  | 'SAVING'
  | 'CONFIRMING'
  | 'COMPLETED'
  | 'PAUSED'
  | 'ERROR'
  | 'RETRY';

export interface Session {
  id: string;
  workerId?: string;
  idempotencyKey?: string;
  createdAt: string;
  consentGiven: boolean;
  language: SupportedLanguage;
  transcript: string;
  chunkStatus: ChunkProgress;
  extractorUsed: 'rules' | 'llm';
  visitsMentioned?: number;
  status: 'active' | 'completed';
  conversationState?: ConversationState;
  history?: Array<{ role: 'user' | 'assistant'; text: string; timestamp: string }>;
  currentQuestion?: string;
  askedQuestions?: string[];
  answeredQuestions?: Array<{ question: string; answer: string }>;
  missingFieldsSummary?: string[];
}

export interface Reconciliation {
  visitsMentioned?: number;
  recordsFound: number;
  recordsConfirmed: number;
  recordsIncomplete: number;
  matches: boolean;
  warning?: string;
  unresolvedVisitsCount?: number;
  duplicateRecordIds?: string[];
  contradictions?: ContradictionItem[];
  ungroundedFieldsCount?: number;
  missingRequiredFieldsCount?: number;
  targetedFollowUps?: string[];
}

export interface FollowUpItem {
  id?: string;
  recordId: string;
  sessionId?: string;
  workerId?: string;
  beneficiaryName: string;
  note: string;
  dueText: string;
  dueDateApprox?: string;
  dueDateIso?: string;
  status?: 'pending' | 'completed' | 'overdue';
  confirmedByWorker?: boolean;
  completedAt?: string;
}

export interface DayCloseSummary {
  sessionId: string;
  date: string;
  totalVisitsMentioned?: number;
  totalRecords: number;
  uniqueBeneficiariesCount?: number;
  confirmedCount: number;
  incompleteCount?: number;
  openFlagsCount: number;
  openFlags: DangerFlag[];
  followUpsDue: FollowUpItem[];
  processingDurationMs?: number;
  spokenSummaryText: string;
}

export interface MemoryItem {
  id: string;
  workerId?: string;
  kind: 'term' | 'place' | 'preference';
  text: string;
  source: 'worker-approved' | 'semantic-suggestion';
  createdAt: string;
  approved: boolean;
  similarityScore?: number;
}

export type WorkerRole = 'ASHA' | 'ANM' | 'Anganwadi' | 'Supervisor';

export interface WorkerProfile {
  id: string;
  name: string;
  phone: string;
  role: WorkerRole;
  village?: string;
  preferredLanguage: SupportedLanguage;
  createdAt: string;
}

export interface DueListItem {
  followUpId: string;
  recordId: string;
  name: string;
  village: string;
  reason: string;
  dueText: string;
  dueDateIso?: string;
}

export interface VoiceSearchResultItem {
  recordId: string;
  name: string;
  status: string;
  place?: string;
  detail?: string;
  createdAt?: string;
  summary: string;
}

export interface AssistantAction {
  type:
    | 'extract_records'
    | 'save_partial'
    | 'confirm_record'
    | 'schedule_followup'
    | 'acknowledge_flag'
    | 'ask_clarification'
    | 'correction_applied'
    | 'speak_summary'
    | 'due_list'
    | 'voice_search';
  status: 'suggested' | 'attempted' | 'completed' | 'failed';
  description: string;
  recordId?: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: SupportedLanguage;
  timestamp: string;
  actions?: AssistantAction[];
  readbackText?: string;
  missingPrompts?: string[];
  dueList?: DueListItem[];
  searchResults?: VoiceSearchResultItem[];
}
