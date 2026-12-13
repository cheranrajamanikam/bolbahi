import {
  AssistantMessage,
  BeneficiaryRecord,
  ConversationState,
  DayCloseSummary,
  DueListItem,
  FollowUpItem,
  VoiceSearchResultItem,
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

export type RequestFailureKind = 'offline' | 'db_unavailable' | 'server_error';

export function classifyRequestFailure(err: unknown, browserOnline: boolean): RequestFailureKind {
  if (!browserOnline) return 'offline';
  const status = typeof (err as any)?.status === 'number' ? (err as any).status : 0;
  const code = typeof (err as any)?.code === 'string' ? (err as any).code : '';
  const msg = String((err as any)?.message || '');

  if (err instanceof ApiError || status > 0) {
    if (code === 'STORAGE_UNAVAILABLE' || (status === 503 && /storage|database|postgres/i.test(msg))) {
      return 'db_unavailable';
    }
    return 'server_error';
  }
  if (/Failed to fetch|NetworkError|Load failed|HTTP 0|browser offline/i.test(msg)) {
    return 'offline';
  }
  return 'server_error';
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
    if (code) {
      localStorage.setItem('bolbahi_access_code', code);
    } else {
      localStorage.removeItem('bolbahi_access_code');
    }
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

function notifyAuthRequired(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bolbahi:auth-required'));
  }
}

async function apiFetch(
  path: string,
  init: RequestInit = {},
  extraHeaders: Record<string, string> = {},
  suppressAuthPrompt = false,
  timeoutMs = 25000
): Promise<Response> {
  const mergedHeaders = getHeaders({
    ...(init.headers as Record<string, string> | undefined),
    ...extraHeaders
  });
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : undefined;
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers: mergedHeaders,
      ...(controller && !init.signal ? { signal: controller.signal } : {})
    });
    if (res.status === 401 && !path.startsWith('/auth/') && !suppressAuthPrompt) {
      notifyAuthRequired();
    }
    return res;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiError('Request timed out — please tap Retry.', 408, 'REQUEST_TIMEOUT');
    }
    throw err;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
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
  const res = await apiFetch('/health');
  return safeJson(res);
}

export async function getAuthSession(): Promise<{ authenticated: boolean; authRequired: boolean }> {
  const res = await apiFetch('/auth/session');
  return safeJson(res);
}

export async function unlockWorkspace(accessCode: string): Promise<{ unlocked: boolean }> {
  const res = await apiFetch('/auth/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessCode })
  });
  const body = await safeJson<{ unlocked: boolean }>(res);
  // Once verified and stored in the httpOnly session cookie, remove any raw code from localStorage
  setAccessCode('');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bolbahi:auth-unlocked'));
  }
  return body;
}

export async function lockWorkspace(): Promise<void> {
  setAccessCode('');
  await apiFetch('/auth/lock', { method: 'POST' }).catch(() => null);
  notifyAuthRequired();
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
  const res = await apiFetch('/health/integrations', {}, {}, false, 45000);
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
  const res = await apiFetch('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const body = await safeJson<{ worker: WorkerProfile; token: string }>(res);
  setWorkerToken(body.token);
  return body;
}

export async function loginWorker(phone: string, pin: string): Promise<{ worker: WorkerProfile; token: string }> {
  const res = await apiFetch('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, pin })
  });
  const body = await safeJson<{ worker: WorkerProfile; token: string }>(res);
  setWorkerToken(body.token);
  return body;
}

export async function getCurrentWorker(): Promise<WorkerProfile | null> {
  if (!getWorkerToken()) return null;
  const res = await apiFetch('/auth/me');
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
  const res = await apiFetch(`/transcribe?${q.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': audioBlob.type || 'audio/wav' },
    body: audioBlob
  }, {}, false, 45000);
  return safeJson(res);
}

export async function synthesizeSpeech(
  text: string,
  languageCode: string = 'hi-IN',
  pace: number = 1.0,
  suppressAuthPrompt: boolean = false
): Promise<{ audioBase64?: string; mimeType?: string; provider: 'sarvam' | 'openai' | 'browser-fallback'; fallbackReason?: string }> {
  const res = await apiFetch(
    '/tts',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, languageCode, pace })
    },
    {},
    suppressAuthPrompt,
    15000
  );
  if (res.status === 401) {
    if (suppressAuthPrompt) {
      return { provider: 'browser-fallback', fallbackReason: 'Workspace locked (using browser speech fallback)' };
    }
    return safeJson(res);
  }
  if (!res.ok) {
    return { provider: 'browser-fallback', fallbackReason: `HTTP ${res.status}` };
  }
  return safeJson(res);
}

export async function getAssistantGreeting(lang: SupportedLanguage): Promise<{ greeting: string }> {
  const res = await apiFetch(`/assistant/greeting?lang=${encodeURIComponent(lang)}`);
  if (res.status === 401) {
    return safeJson(res);
  }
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
  dueList?: DueListItem[];
  searchResults?: VoiceSearchResultItem[];
  clientCommand?:
    | { type: 'slower'; speechRate: number }
    | { type: 'switch_language'; language: SupportedLanguage };
  providerUsed: 'llm' | 'deterministic';
  extractorUsed?: 'llm' | 'rules-fallback' | 'rules';
  providerDetail?: string;
  fallbackReason?: string;
}> {
  const { idempotencyKey, ...body } = params;
  const extra: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idempotencyKey) extra['x-idempotency-key'] = idempotencyKey;
  const res = await apiFetch('/assistant/turn', {
    method: 'POST',
    headers: extra,
    body: JSON.stringify(body)
  }, {}, false, 45000);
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
  const res = await apiFetch('/sessions', {
    method: 'POST',
    headers: extra,
    body: JSON.stringify(body)
  }, {}, false, 45000);
  return safeJson(res);
}

export async function getSession(id: string): Promise<{
  session: Session;
  records: BeneficiaryRecord[];
  reconciliation: Reconciliation;
  summary: DayCloseSummary;
}> {
  const res = await apiFetch(`/sessions/${encodeURIComponent(id)}`);
  return safeJson(res);
}

export async function listSessions(): Promise<Session[]> {
  const res = await apiFetch('/sessions');
  if (res.status === 401) return safeJson(res);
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
  const res = await apiFetch(`/records?${q.toString()}`);
  if (res.status === 401) {
    return safeJson(res);
  }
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
  const res = await apiFetch(`/records/${encodeURIComponent(recordId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  });
  return safeJson(res);
}

export async function applyRecordCorrection(
  recordId: string,
  text: string,
  method: 'voice' | 'text' = 'voice'
): Promise<{ record: BeneficiaryRecord }> {
  const res = await apiFetch(`/records/${encodeURIComponent(recordId)}/correct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, method })
  });
  return safeJson(res);
}

export async function undoRecordCorrection(recordId: string): Promise<{ record: BeneficiaryRecord }> {
  const res = await apiFetch(`/records/${encodeURIComponent(recordId)}/undo`, {
    method: 'POST'
  });
  return safeJson(res);
}

export interface RecordHistoryEntry {
  who: string;
  what: string;
  when: string;
  detail: string;
}

export async function getRecordHistory(
  recordId: string
): Promise<{ recordId: string; appendOnly: boolean; history: RecordHistoryEntry[] }> {
  const res = await apiFetch(`/records/${encodeURIComponent(recordId)}/history`);
  if (!res.ok) return { recordId, appendOnly: true, history: [] };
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
  const res = await apiFetch(`/records/${encodeURIComponent(recordId)}/continuity`);
  if (!res.ok) {
    return { referenceOnly: true, priorConfirmedVisits: [], outstandingFollowUps: [] };
  }
  return safeJson(res);
}

export async function confirmRecordApi(
  recordId: string
): Promise<{ success: boolean; record: BeneficiaryRecord; error?: any }> {
  const res = await apiFetch(`/records/${encodeURIComponent(recordId)}/confirm`, {
    method: 'POST'
  });
  let data: any;
  try {
    data = await safeJson(res);
  } catch (e: any) {
    if (res.status === 409) {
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
  const res = await apiFetch(`/flags/${encodeURIComponent(flagId)}/acknowledge`, {
    method: 'POST'
  });
  return safeJson(res);
}

// ==========================================
// FOLLOW-UPS & AAJ KA HISAAB
// ==========================================

export async function getActions(): Promise<{ openDangerFlags: any[]; followUps: FollowUpItem[] }> {
  const res = await apiFetch('/actions');
  if (!res.ok) return { openDangerFlags: [], followUps: [] };
  return safeJson(res).catch(() => ({ openDangerFlags: [], followUps: [] }));
}

export async function confirmFollowUp(id: string, dueDateIso?: string): Promise<{ followUp: FollowUpItem }> {
  const res = await apiFetch(`/followups/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dueDateIso })
  });
  return safeJson(res);
}

export async function completeFollowUp(id: string): Promise<{ followUp: FollowUpItem }> {
  const res = await apiFetch(`/followups/${encodeURIComponent(id)}/complete`, {
    method: 'POST'
  });
  return safeJson(res);
}

export async function snoozeFollowUp(id: string, snoozeDays = 1): Promise<{ followUp: FollowUpItem }> {
  const res = await apiFetch(`/followups/${encodeURIComponent(id)}/snooze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snoozeDays })
  });
  if (!res.ok) {
    throw new Error(`Could not snooze follow-up (${res.status})`);
  }
  return safeJson(res);
}

export async function getAajKaHisaab(date?: string, lang: string = 'en'): Promise<{
  date: string;
  visitsMentioned?: number;
  latestSessionId?: string;
  totalVisitEntries: number;
  uniqueBeneficiariesCount: number;
  unnamedEntriesCount: number;
  confirmedCount: number;
  incompleteCount: number;
  awaitingReviewCount: number;
  servicesRecorded: string[];
  openDangerFlags: any[];
  pendingFollowUps: FollowUpItem[];
  beneficiarySummaries?: Array<{
    recordId: string;
    name: string;
    status: string;
    type?: string;
    place?: string;
    summary: string;
  }>;
  areaSummary?: Array<{ area: string; totalCount: number; confirmedCount: number }>;
  deterministicDailySummary?: string;
  records: BeneficiaryRecord[];
}> {
  const q = new URLSearchParams({ lang });
  if (date) q.set('date', date);
  const res = await apiFetch(`/aaj-ka-hisaab?${q.toString()}`);
  return safeJson(res);
}

export function getExportCsvUrl(sessionId?: string, view: 'confirmed' | 'all' = 'confirmed', lang: string = 'en'): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const url = new URL(`${origin}/api/export.csv`);
  url.searchParams.set('view', view);
  url.searchParams.set('lang', lang);
  if (sessionId) url.searchParams.set('sessionId', sessionId);
  return url.toString();
}

export interface SupervisorOverview {
  date: string;
  confirmedOnly: true;
  role: string;
  confirmedVisitsToday: number;
  totalConfirmed: number;
  pendingReviewsCount: number;
  overdueFollowUpsCount: number;
  overdueFollowUps: Array<{
    id: string;
    recordId: string;
    workerId: string;
    beneficiaryName: string;
    dueDateIso?: string;
    dueText: string;
    note: string;
  }>;
  perWorker: Array<{
    workerId: string;
    workerName: string;
    role: string;
    confirmedToday: number;
    totalConfirmed: number;
    pendingReviews: number;
  }>;
  areaCounts: Array<{ area: string; confirmedCount: number }>;
}

export async function getSupervisorOverview(): Promise<
  { ok: true; data: SupervisorOverview } | { ok: false; forbidden: boolean; message: string }
> {
  const res = await apiFetch('/supervisor/overview');
  if (res.status === 403) {
    const body = await res.json().catch(() => ({}));
    return { ok: false, forbidden: true, message: body?.error?.message || 'Supervisor or ANM sign-in required.' };
  }
  if (!res.ok) {
    return { ok: false, forbidden: false, message: `Could not load supervisor overview (HTTP ${res.status})` };
  }
  return { ok: true, data: await safeJson<SupervisorOverview>(res) };
}

export interface TranslatedRecordFields {
  name?: string;
  place?: string;
  gestation?: string;
  age?: string;
  symptoms?: string[];
  vaccinationsGiven?: string[];
  vaccinationsPlanned?: string[];
  followUp?: string;
  segmentTranscript?: string;
}

export async function translateRecordsApi(
  recordIds: string[],
  targetLang: string
): Promise<{
  targetLang: string;
  machineTranslated: boolean;
  provider?: string;
  model?: string;
  translations: Record<string, TranslatedRecordFields>;
}> {
  const res = await apiFetch('/records/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recordIds, targetLang })
  });
  return safeJson(res);
}

export async function downloadExportCsv(sessionId?: string, view: 'confirmed' | 'all' = 'confirmed', lang: string = 'en'): Promise<void> {
  const q = new URLSearchParams({ view, lang });
  if (sessionId) q.set('sessionId', sessionId);
  const res = await apiFetch(`/export.csv?${q.toString()}`);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new ApiError(errText || `Export failed (HTTP ${res.status})`, res.status);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = `bolbahi_${view}_register_${lang}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function downloadExportPdf(sessionId?: string, view: 'all' | 'confirmed' = 'confirmed', lang: string = 'en'): Promise<void> {
  const q = new URLSearchParams();
  if (sessionId) q.set('sessionId', sessionId);
  q.set('view', view);
  q.set('lang', lang);
  const res = await apiFetch(`/export.pdf?${q.toString()}`);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new ApiError(errText || `PDF export failed (HTTP ${res.status})`, res.status);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = `bolbahi_${view}_register_${lang}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function downloadAajKaHisaabPdf(hideNames: boolean, date?: string, lang: string = 'en'): Promise<void> {
  const q = new URLSearchParams();
  if (hideNames) q.set('hideNames', 'true');
  if (date) q.set('date', date);
  q.set('lang', lang);
  const res = await apiFetch(`/aaj-ka-hisaab.pdf?${q.toString()}`);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new ApiError(errText || `Aaj Ka Hisaab PDF export failed (HTTP ${res.status})`, res.status);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = `bolbahi_aaj_ka_hisaab${date ? `_${date}` : ''}_${lang}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

// ==========================================
// MEMORY (PGVECTOR)
// ==========================================

export async function listMemory(): Promise<MemoryItem[]> {
  const res = await apiFetch('/memory');
  if (res.status === 401) return safeJson(res);
  if (!res.ok) return [];
  return safeJson<MemoryItem[]>(res).catch(() => []);
}

export async function addMemoryItemApi(kind: 'term' | 'place' | 'preference', text: string): Promise<MemoryItem & { duplicate?: boolean }> {
  const res = await apiFetch('/memory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, text, approved: true })
  });
  return safeJson(res);
}

export async function searchMemoryApi(query: string): Promise<MemoryItem[]> {
  const res = await apiFetch('/memory/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
  const res = await apiFetch('/memory/suggestions');
  if (!res.ok) {
    return { suggestions: [], backend: 'local-vector', embeddingProvider: 'local', statusMessage: 'Unavailable' };
  }
  return safeJson(res).catch(() => ({
    suggestions: [], backend: 'local-vector', embeddingProvider: 'local', statusMessage: 'Unavailable'
  }));
}

export async function deleteMemoryItem(id: string): Promise<boolean> {
  const res = await apiFetch(`/memory/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  return res.ok;
}

export async function deleteAllData(): Promise<boolean> {
  const res = await apiFetch('/data', {
    method: 'DELETE'
  });
  return res.ok;
}

export async function getEvalReport(): Promise<{ markdown: string }> {
  const res = await apiFetch('/eval/report');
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
  const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}/ai-summary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  return safeJson(res);
}

export async function runMemoryRoundtripTest(): Promise<{
  ok: boolean;
  storage: string;
  embeddingProvider: string;
  steps: Array<{ step: string; ok: boolean; detail: string }>;
}> {
  const res = await apiFetch('/memory/roundtrip-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  return safeJson(res);
}

export async function loadDemoData(): Promise<{
  ok: boolean;
  sessionId: string;
  recordsAdded: number;
  message: string;
}> {
  const res = await apiFetch('/demo/load', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  return safeJson(res);
}

export async function clearDemoData(): Promise<{
  ok: boolean;
  removedSessions: number;
  message: string;
}> {
  const res = await apiFetch('/demo/clear', {
    method: 'DELETE'
  });
  return safeJson(res);
}

export interface ServerPreferencesPayload {
  language: 'hi' | 'kn' | 'ta' | 'te' | 'ml' | 'en';
  theme: 'light' | 'dark';
  minutesPerVisit: number;
  roleTemplate: 'ASHA' | 'ANM' | 'Anganwadi';
  soundCues: boolean;
  hideNamesOnShare: boolean;
}

export async function getServerPreferences(): Promise<{ preferences: ServerPreferencesPayload } | null> {
  const res = await apiFetch('/preferences', {}, {}, true);
  if (!res.ok) return null;
  return safeJson(res).catch(() => null);
}

export async function saveServerPreferences(prefs: ServerPreferencesPayload): Promise<void> {
  await apiFetch(
    '/preferences',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prefs)
    },
    {},
    true
  ).catch(() => {});
}
