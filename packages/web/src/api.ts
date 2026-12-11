import {
  AssistantMessage,
  BeneficiaryRecord,
  ConversationState,
  DayCloseSummary,
  FollowUpItem,
  MemoryItem,
  Reconciliation,
  Session,
  SupportedLanguage,
  WorkerProfile,
  WorkerRole
} from '@bolbahi/core';

const BASE_URL = '/api';

let memoryCode = '';
let memoryWorkerToken = '';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getAccessCode(): string {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem('bolbahi_access_code') || memoryCode;
  }
  return memoryCode;
}

export function setAccessCode(code: string): void {
  memoryCode = code;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('bolbahi_access_code', code);
  }
}

export function getWorkerToken(): string {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem('bolbahi_worker_token') || memoryWorkerToken;
  }
  return memoryWorkerToken;
}

export function setWorkerToken(token: string): void {
  memoryWorkerToken = token;
  if (typeof localStorage !== 'undefined') {
    if (token) {
      localStorage.setItem('bolbahi_worker_token', token);
    } else {
      localStorage.removeItem('bolbahi_worker_token');
    }
  }
}

function getHeaders(customHeaders: Record<string, string> = {}): Record<string, string> {
  const code = getAccessCode();
  const token = getWorkerToken();
  const headers: Record<string, string> = { ...customHeaders };
  if (code) headers['x-bolbahi-access-code'] = code;
  if (token) headers['x-worker-token'] = token;
  return headers;
}

/**
 * Safe JSON parser: reads response as text first, then parses.
 * On empty body, non-JSON, or HTTP error — throws a human-readable Error
 * that includes the HTTP status and the raw body (truncated).
 * Never throws "Failed to execute 'json' on 'Response': Unexpected end of JSON input".
 */
async function safeJson<T = any>(res: Response): Promise<T> {
  let text = '';
  try {
    text = await res.text();
  } catch (e) {
    throw new Error(`HTTP ${res.status}: Could not read response body.`);
  }

  if (!text || !text.trim()) {
    throw new Error(
      `HTTP ${res.status}: Server returned an empty response. ` +
      `Check that the backend is running on port 3000 and your access code is correct.`
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      `HTTP ${res.status}: Server returned non-JSON — ${text.slice(0, 150)}`
    );
  }

  if (!res.ok) {
    const msg = parsed?.error?.message || parsed?.message || `Request failed (HTTP ${res.status})`;
    throw new ApiError(msg, res.status, parsed?.error?.code);
  }

  return parsed as T;
}

// ==========================================
// HEALTH & AUTH
// ==========================================

export async function checkHealth(): Promise<{ status: string; uptime: number; storage?: string }> {
  const res = await fetch(`${BASE_URL}/health`);
  return safeJson(res);
}

export async function getHealthIntegrations(): Promise<{
  integrations: Record<string, {
    status: string;
    configured: boolean;
    latencyMs?: number;
    error?: string;
    detail?: string;
    checkedAt: string;
  }>;
  timestamp: string;
}> {
  const res = await fetch(`${BASE_URL}/health/integrations`);
  return safeJson(res);
}

export async function registerWorker(data: {
  name: string;
  phone: string;
  role: WorkerRole;
  village?: string;
  preferredLanguage: SupportedLanguage;
  pin: string;
}): Promise<{ worker: WorkerProfile; token: string }> {
  const res = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });
  const body = await safeJson<{ worker: WorkerProfile; token: string }>(res);
  setWorkerToken(body.token);
  return body;
}

export async function loginWorker(phone: string, pin: string): Promise<{ worker: WorkerProfile; token: string }> {
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ phone, pin })
  });
  const body = await safeJson<{ worker: WorkerProfile; token: string }>(res);
  setWorkerToken(body.token);
  return body;
}

export async function getCurrentWorker(): Promise<WorkerProfile | null> {
  if (!getWorkerToken()) return null;
  const res = await fetch(`${BASE_URL}/auth/me`, { headers: getHeaders() });
  if (!res.ok) {
    if (res.status === 401) setWorkerToken('');
    return null;
  }
  const body = await safeJson<{ worker: WorkerProfile }>(res);
  return body.worker || null;
}

// ==========================================
// SPEECH & CONVERSATIONAL ASSISTANT
// ==========================================

export async function transcribeChunk(
  audioBlob: Blob,
  lang: string = 'hi-IN',
  mode?: string
): Promise<{ transcript: string; provider?: 'sarvam' | 'mock'; mode?: string; confidence?: number }> {
  const q = new URLSearchParams({ lang });
  if (mode) q.set('mode', mode);
  const res = await fetch(`${BASE_URL}/transcribe?${q.toString()}`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': audioBlob.type || 'audio/wav' }),
    body: audioBlob
  });
  return safeJson(res);
}

export async function synthesizeSpeech(
  text: string,
  languageCode: string = 'hi-IN',
  pace: number = 1.0
): Promise<{ audioBase64?: string; mimeType?: string; provider: 'sarvam' | 'browser-fallback'; fallbackReason?: string }> {
  const res = await fetch(`${BASE_URL}/tts`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ text, languageCode, pace })
  });
  if (!res.ok) {
    return { provider: 'browser-fallback', fallbackReason: `HTTP ${res.status}` };
  }
  return safeJson(res);
}

export async function getAssistantGreeting(lang: SupportedLanguage): Promise<{ greeting: string }> {
  const res = await fetch(`${BASE_URL}/assistant/greeting?lang=${encodeURIComponent(lang)}`, {
    headers: getHeaders()
  });
  if (!res.ok) return { greeting: 'Namaste! Tell me about your field visits today.' };
  return safeJson(res);
}

export async function sendAssistantTurn(params: {
  sessionId?: string;
  message: string;
  language: SupportedLanguage;
  consentGiven?: boolean;
  idempotencyKey?: string;
}): Promise<{
  sessionId: string;
  conversationState?: ConversationState;
  shouldContinueListening?: boolean;
  shouldOpenReview?: boolean;
  currentQuestion?: string;
  detectedLanguageSwitch?: SupportedLanguage;
  reply: AssistantMessage;
  records: BeneficiaryRecord[];
  reconciliation: Reconciliation;
  summary: DayCloseSummary;
  providerUsed: 'llm' | 'deterministic';
  extractorUsed?: 'llm' | 'rules-fallback' | 'rules';
  providerDetail?: string;
  fallbackReason?: string;
}> {
  const { idempotencyKey, ...body } = params;
  const extra: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idempotencyKey) extra['x-idempotency-key'] = idempotencyKey;
  const res = await fetch(`${BASE_URL}/assistant/turn`, {
    method: 'POST',
    headers: getHeaders(extra),
    body: JSON.stringify(body)
  });
  return safeJson(res);
}

// ==========================================
// SESSIONS, RECORDS & REGISTER
// ==========================================

export async function createSession(data: {
  consentGiven: boolean;
  language: SupportedLanguage;
  transcript: string;
  visitsMentioned?: number;
  idempotencyKey?: string;
}): Promise<{
  session: Session;
  records: BeneficiaryRecord[];
  reconciliation: Reconciliation;
  summary: DayCloseSummary;
}> {
  const { idempotencyKey, ...body } = data;
  const extra: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idempotencyKey) extra['x-idempotency-key'] = idempotencyKey;
  const res = await fetch(`${BASE_URL}/sessions`, {
    method: 'POST',
    headers: getHeaders(extra),
    body: JSON.stringify(body)
  });
  return safeJson(res);
}

export async function getSession(id: string): Promise<{
  session: Session;
  records: BeneficiaryRecord[];
  reconciliation: Reconciliation;
  summary: DayCloseSummary;
}> {
  const res = await fetch(`${BASE_URL}/sessions/${encodeURIComponent(id)}`, { headers: getHeaders() });
  return safeJson(res);
}

export async function listSessions(): Promise<Session[]> {
  const res = await fetch(`${BASE_URL}/sessions`, { headers: getHeaders() });
  if (!res.ok) return [];
  const body = await safeJson<Session[]>(res).catch(() => []);
  return body;
}

export async function listRecords(params?: {
  view?: 'all' | 'confirmed';
  status?: string;
  search?: string;
  date?: string;
}): Promise<BeneficiaryRecord[]> {
  const q = new URLSearchParams();
  if (params?.view) q.set('view', params.view);
  if (params?.status) q.set('status', params.status);
  if (params?.search) q.set('search', params.search);
  if (params?.date) q.set('date', params.date);
  const res = await fetch(`${BASE_URL}/records?${q.toString()}`, { headers: getHeaders() });
  if (!res.ok) return [];
  return safeJson<BeneficiaryRecord[]>(res).catch(() => []);
}

export async function patchRecord(
  recordId: string,
  updates: {
    name?: string;
    beneficiaryType?: 'pregnant_woman' | 'newborn' | 'child';
    place?: string;
    gestation?: { value: number; unit: 'weeks' | 'months'; raw: string };
    age?: { value: number; unit: 'days' | 'weeks' | 'months' | 'years'; raw: string };
    followUp?: { text: string; relativeTime?: string };
  }
): Promise<{ record: BeneficiaryRecord }> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}`, {
    method: 'PATCH',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(updates)
  });
  return safeJson(res);
}

export async function applyRecordCorrection(
  recordId: string,
  text: string,
  method: 'voice' | 'text' = 'voice'
): Promise<{ record: BeneficiaryRecord }> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}/correct`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ text, method })
  });
  return safeJson(res);
}

export async function undoRecordCorrection(recordId: string): Promise<{ record: BeneficiaryRecord }> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}/undo`, {
    method: 'POST',
    headers: getHeaders()
  });
  return safeJson(res);
}

export interface ContinuityResult {
  referenceOnly: boolean;
  beneficiaryName?: string;
  priorConfirmedVisits: Array<{
    recordId: string;
    sessionId: string;
    confirmedAt?: string;
    place?: string;
    beneficiaryType?: string;
    detail?: string;
    visitPurpose?: string;
  }>;
  outstandingFollowUps: Array<{
    id: string;
    recordId: string;
    note: string;
    dueText: string;
    confirmedByWorker: boolean;
  }>;
}

export async function getRecordContinuity(recordId: string): Promise<ContinuityResult> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}/continuity`, {
    headers: getHeaders()
  });
  if (!res.ok) {
    return { referenceOnly: true, priorConfirmedVisits: [], outstandingFollowUps: [] };
  }
  return safeJson(res);
}

export async function confirmRecordApi(
  recordId: string
): Promise<{ success: boolean; record: BeneficiaryRecord; error?: any }> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}/confirm`, {
    method: 'POST',
    headers: getHeaders()
  });
  // safeJson will throw on non-JSON, but 409 body is still JSON
  let data: any;
  try {
    data = await safeJson(res);
  } catch (e: any) {
    if (res.status === 409) {
      // Try to get the body anyway for 409
      return { success: false, record: {} as BeneficiaryRecord, error: { message: e.message } };
    }
    throw e;
  }
  if (res.status === 409) {
    return { success: false, record: data.record, error: data.error };
  }
  return { success: true, record: data.record };
}

export async function acknowledgeDangerFlag(flagId: string): Promise<{ success: boolean; record: BeneficiaryRecord }> {
  const res = await fetch(`${BASE_URL}/flags/${encodeURIComponent(flagId)}/acknowledge`, {
    method: 'POST',
    headers: getHeaders()
  });
  return safeJson(res);
}

// ==========================================
// FOLLOW-UPS & AAJ KA HISAAB
// ==========================================

export async function getActions(): Promise<{ openDangerFlags: any[]; followUps: FollowUpItem[] }> {
  const res = await fetch(`${BASE_URL}/actions`, { headers: getHeaders() });
  if (!res.ok) return { openDangerFlags: [], followUps: [] };
  return safeJson(res).catch(() => ({ openDangerFlags: [], followUps: [] }));
}

export async function confirmFollowUp(id: string, dueDateIso?: string): Promise<{ followUp: FollowUpItem }> {
  const res = await fetch(`${BASE_URL}/followups/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ dueDateIso })
  });
  return safeJson(res);
}

export async function completeFollowUp(id: string): Promise<{ followUp: FollowUpItem }> {
  const res = await fetch(`${BASE_URL}/followups/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    headers: getHeaders()
  });
  return safeJson(res);
}

export async function getAajKaHisaab(date?: string): Promise<{
  date: string;
  totalVisitEntries: number;
  uniqueBeneficiariesCount: number;
  unnamedEntriesCount: number;
  confirmedCount: number;
  incompleteCount: number;
  awaitingReviewCount: number;
  servicesRecorded: string[];
  openDangerFlags: any[];
  pendingFollowUps: FollowUpItem[];
  records: BeneficiaryRecord[];
}> {
  const q = date ? `?date=${encodeURIComponent(date)}` : '';
  const res = await fetch(`${BASE_URL}/aaj-ka-hisaab${q}`, { headers: getHeaders() });
  return safeJson(res);
}

export function getExportCsvUrl(sessionId?: string, view: 'confirmed' | 'all' = 'confirmed'): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const url = new URL(`${origin}/api/export.csv`);
  url.searchParams.set('view', view);
  if (sessionId) url.searchParams.set('sessionId', sessionId);
  return url.toString();
}

export async function downloadExportCsv(sessionId?: string, view: 'confirmed' | 'all' = 'confirmed'): Promise<void> {
  const q = new URLSearchParams({ view });
  if (sessionId) q.set('sessionId', sessionId);
  const res = await fetch(`${BASE_URL}/export.csv?${q.toString()}`, {
    headers: getHeaders()
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new ApiError(errText || `Export failed (HTTP ${res.status})`, res.status);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = `bolbahi_${view}_register.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

// ==========================================
// MEMORY (PGVECTOR)
// ==========================================

export async function listMemory(): Promise<MemoryItem[]> {
  const res = await fetch(`${BASE_URL}/memory`, { headers: getHeaders() });
  if (!res.ok) return [];
  return safeJson<MemoryItem[]>(res).catch(() => []);
}

export async function addMemoryItemApi(kind: 'term' | 'place' | 'preference', text: string): Promise<MemoryItem & { duplicate?: boolean }> {
  const res = await fetch(`${BASE_URL}/memory`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ kind, text, approved: true })
  });
  return safeJson(res);
}

export async function searchMemoryApi(query: string): Promise<MemoryItem[]> {
  const res = await fetch(`${BASE_URL}/memory/search`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ query })
  });
  if (!res.ok) return [];
  const body = await safeJson<{ results: MemoryItem[] }>(res).catch(() => ({ results: [] }));
  return body.results || [];
}

export async function getMemorySuggestions(): Promise<{
  suggestions: Array<{ id: string; kind: 'term' | 'place' | 'preference'; text: string }>;
  backend: string;
  embeddingProvider: string;
  statusMessage: string;
}> {
  const res = await fetch(`${BASE_URL}/memory/suggestions`, { headers: getHeaders() });
  if (!res.ok) {
    return { suggestions: [], backend: 'local-vector', embeddingProvider: 'local', statusMessage: 'Unavailable' };
  }
  return safeJson(res).catch(() => ({
    suggestions: [], backend: 'local-vector', embeddingProvider: 'local', statusMessage: 'Unavailable'
  }));
}

export async function deleteMemoryItem(id: string): Promise<boolean> {
  const res = await fetch(`${BASE_URL}/memory/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  return res.ok;
}

export async function deleteAllData(): Promise<boolean> {
  const res = await fetch(`${BASE_URL}/data`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  return res.ok;
}

export async function getEvalReport(): Promise<{ markdown: string }> {
  const res = await fetch(`${BASE_URL}/eval/report`, { headers: getHeaders() });
  if (!res.ok) return { markdown: '# Report unavailable' };
  return safeJson(res).catch(() => ({ markdown: '# Report unavailable' }));
}

export async function getAiSummary(sessionId: string): Promise<{
  source: string;
  aiSummaryMarkdown?: string;
  summary?: any;
  message: string;
  llmError?: string;
  model?: string;
}> {
  const res = await fetch(`${BASE_URL}/sessions/${encodeURIComponent(sessionId)}/ai-summary`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' })
  });
  return safeJson(res);
}

export async function runMemoryRoundtripTest(): Promise<{
  ok: boolean;
  storage: string;
  embeddingProvider: string;
  steps: Array<{ step: string; ok: boolean; detail: string }>;
}> {
  const res = await fetch(`${BASE_URL}/memory/roundtrip-test`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' })
  });
  return safeJson(res);
}

export async function loadDemoData(): Promise<{
  ok: boolean;
  sessionId: string;
  recordsAdded: number;
  message: string;
}> {
  const res = await fetch(`${BASE_URL}/demo/load`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' })
  });
  return safeJson(res);
}

export async function clearDemoData(): Promise<{
  ok: boolean;
  removedSessions: number;
  message: string;
}> {
  const res = await fetch(`${BASE_URL}/demo/clear`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  return safeJson(res);
}
