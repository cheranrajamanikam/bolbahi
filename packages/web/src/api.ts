import { BeneficiaryRecord, DayCloseSummary, MemoryItem, Reconciliation, Session } from '@bolbahi/core';

const BASE_URL = '/api';

let memoryCode = 'bolbahi2026';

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

function getHeaders(customHeaders: Record<string, string> = {}): Record<string, string> {
  const code = getAccessCode();
  const headers: Record<string, string> = {
    ...customHeaders
  };
  if (code) {
    headers['x-bolbahi-access-code'] = code;
  }
  return headers;
}

export async function checkHealth(): Promise<{ status: string; uptime: number }> {
  const res = await fetch(`${BASE_URL}/health`);
  return res.json();
}

export async function transcribeChunk(audioBlob: Blob, lang: string = 'hi-IN'): Promise<{ transcript: string }> {
  const res = await fetch(`${BASE_URL}/transcribe?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': audioBlob.type || 'audio/wav' }),
    body: audioBlob
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: 'Transcription request failed' } }));
    throw new Error(err.error?.message || `HTTP ${res.status}`);
  }

  return res.json();
}

export async function createSession(data: {
  consentGiven: boolean;
  language: 'hi' | 'en' | 'hinglish';
  transcript: string;
  visitsMentioned?: number;
}): Promise<{
  session: Session;
  records: BeneficiaryRecord[];
  reconciliation: Reconciliation;
  summary: DayCloseSummary;
}> {
  const res = await fetch(`${BASE_URL}/sessions`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: 'Failed to create session' } }));
    throw new Error(err.error?.message || `HTTP ${res.status}`);
  }

  return res.json();
}

export async function getSession(id: string): Promise<{
  session: Session;
  records: BeneficiaryRecord[];
  reconciliation: Reconciliation;
  summary: DayCloseSummary;
}> {
  const res = await fetch(`${BASE_URL}/sessions/${encodeURIComponent(id)}`, {
    headers: getHeaders()
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function listSessions(): Promise<Session[]> {
  const res = await fetch(`${BASE_URL}/sessions`, {
    headers: getHeaders()
  });
  if (!res.ok) return [];
  return res.json();
}

export async function applyRecordCorrection(recordId: string, text: string, method: 'voice' | 'text' = 'voice'): Promise<{ record: BeneficiaryRecord }> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}/correct`, {
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ text, method })
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error?.message || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function undoRecordCorrection(recordId: string): Promise<{ record: BeneficiaryRecord }> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}/undo`, {
    method: 'POST',
    headers: getHeaders()
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function confirmRecordApi(recordId: string): Promise<{ success: boolean; record: BeneficiaryRecord; error?: any }> {
  const res = await fetch(`${BASE_URL}/records/${encodeURIComponent(recordId)}/confirm`, {
    method: 'POST',
    headers: getHeaders()
  });

  const data = await res.json();
  if (res.status === 409) {
    return { success: false, record: data.record, error: data.error };
  }
  if (!res.ok) {
    throw new Error(data.error?.message || `HTTP ${res.status}`);
  }
  return { success: true, record: data.record };
}

export async function acknowledgeDangerFlag(flagId: string): Promise<{ success: boolean; record: BeneficiaryRecord }> {
  const res = await fetch(`${BASE_URL}/flags/${encodeURIComponent(flagId)}/acknowledge`, {
    method: 'POST',
    headers: getHeaders()
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function getActions(): Promise<{ openDangerFlags: any[]; followUps: any[] }> {
  const res = await fetch(`${BASE_URL}/actions`, {
    headers: getHeaders()
  });
  if (!res.ok) return { openDangerFlags: [], followUps: [] };
  return res.json();
}

export function getExportCsvUrl(sessionId?: string): string {
  const code = getAccessCode();
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const url = new URL(`${origin}/api/export.csv`);
  if (sessionId) url.searchParams.set('sessionId', sessionId);
  if (code) url.searchParams.set('access_code', code);
  return url.toString();
}

export async function listMemory(): Promise<MemoryItem[]> {
  const res = await fetch(`${BASE_URL}/memory`, {
    headers: getHeaders()
  });
  if (!res.ok) return [];
  return res.json();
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
  const res = await fetch(`${BASE_URL}/eval/report`, {
    headers: getHeaders()
  });
  if (!res.ok) return { markdown: '# Report unavailable' };
  return res.json();
}
