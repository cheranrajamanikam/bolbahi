/**
 * Offline-first local draft queue (browser localStorage persistence).
 * Preserves transcripts with idempotency keys when offline/unreachable.
 * Never runs fake offline AI extraction — clearly marks extraction as pending sync.
 */

import { SupportedLanguage } from '@bolbahi/core';
import { classifyRequestFailure, createSession } from './api';

export interface OfflineDraftItem {
  id: string;
  idempotencyKey: string;
  transcript: string;
  language: SupportedLanguage;
  consentGiven: boolean;
  createdAt: string;
  syncStatus: 'pending' | 'syncing' | 'conflict' | 'failed';
  errorMessage?: string;
}

const STORAGE_KEY = 'bolbahi_offline_queue_v1';

export function listOfflineDrafts(): OfflineDraftItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQueue(items: OfflineDraftItem[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function enqueueOfflineDraft(params: {
  transcript: string;
  language: SupportedLanguage;
  consentGiven: boolean;
  idempotencyKey?: string;
}): OfflineDraftItem {
  const clean = params.transcript.trim();
  const list = listOfflineDrafts();
  const idempotencyKey =
    params.idempotencyKey || `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const existing = list.find(
    (d) => d.idempotencyKey === idempotencyKey || (d.transcript.trim() === clean && d.syncStatus !== 'syncing')
  );
  if (existing) return existing;

  const item: OfflineDraftItem = {
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    idempotencyKey,
    transcript: clean,
    language: params.language,
    consentGiven: params.consentGiven,
    createdAt: new Date().toISOString(),
    syncStatus: 'pending'
  };
  saveQueue([item, ...list]);
  return item;
}

export function removeOfflineDraft(id: string): void {
  saveQueue(listOfflineDrafts().filter((d) => d.id !== id));
}

export function updateOfflineDraft(id: string, patch: Partial<OfflineDraftItem>): void {
  saveQueue(listOfflineDrafts().map((d) => (d.id === id ? { ...d, ...patch } : d)));
}

export async function syncOfflineDrafts(): Promise<{
  syncedCount: number;
  failedCount: number;
  lastSessionResult?: Awaited<ReturnType<typeof createSession>>;
}> {
  const drafts = listOfflineDrafts();
  let syncedCount = 0;
  let failedCount = 0;
  let lastSessionResult: Awaited<ReturnType<typeof createSession>> | undefined;

  for (const draft of drafts) {
    if (!draft.consentGiven) {
      updateOfflineDraft(draft.id, { syncStatus: 'conflict', errorMessage: 'Consent required before syncing.' });
      failedCount++;
      continue;
    }
    updateOfflineDraft(draft.id, { syncStatus: 'syncing', errorMessage: undefined });
    try {
      const res = await createSession({
        consentGiven: draft.consentGiven,
        language: draft.language,
        transcript: draft.transcript,
        idempotencyKey: draft.idempotencyKey
      });
      removeOfflineDraft(draft.id);
      syncedCount++;
      lastSessionResult = res;
    } catch (err: any) {
      const msg = String(err?.message || 'Sync failed');
      const failureKind = classifyRequestFailure(err, typeof navigator !== 'undefined' ? navigator.onLine : true);
      const isConflict = /409|400|consent/i.test(msg);
      const formattedMsg =
        failureKind === 'db_unavailable'
          ? (msg.toLowerCase().includes('database unavailable') ? msg : `Database unavailable: ${msg}`)
          : msg;
      updateOfflineDraft(draft.id, {
        syncStatus: isConflict ? 'conflict' : 'failed',
        errorMessage: formattedMsg
      });
      failedCount++;
    }
  }

  return { syncedCount, failedCount, lastSessionResult };
}
