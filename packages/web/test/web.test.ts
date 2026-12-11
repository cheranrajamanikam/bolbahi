import { describe, it, expect } from 'vitest';
import { translations } from '../src/i18n';
import { getAccessCode, setAccessCode, getExportCsvUrl } from '../src/api';
import { enqueueOfflineDraft, listOfflineDrafts, removeOfflineDraft } from '../src/offlineQueue';

describe('Web App Test Suite', () => {
  it('1. Internationalization dictionary completeness', () => {
    const hiKeys = Object.keys(translations.hi);
    const enKeys = Object.keys(translations.en);

    expect(hiKeys.length).toBe(enKeys.length);
    for (const key of hiKeys) {
      expect(enKeys).toContain(key);
      expect((translations.hi as any)[key]).toBeTruthy();
      expect((translations.en as any)[key]).toBeTruthy();
    }
  });

  it('2. Access Code management and CSV export URL generator never leaks access_code in URL', () => {
    setAccessCode('custom_pin_123');
    expect(getAccessCode()).toBe('custom_pin_123');

    const csvUrl = getExportCsvUrl('sess_test');
    expect(csvUrl).toContain('/api/export.csv');
    expect(csvUrl).toContain('sessionId=sess_test');
    expect(csvUrl).not.toContain('access_code=');
    expect(csvUrl).not.toContain('custom_pin_123');
  });

  it('3. Offline queue deduplicates and preserves transcripts safely', () => {
    const store: Record<string, string> = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; }
    };
    const d1 = enqueueOfflineDraft({ transcript: 'Sunita ke ghar gaye.', language: 'hinglish', consentGiven: true, idempotencyKey: 'k1' });
    const d2 = enqueueOfflineDraft({ transcript: 'Sunita ke ghar gaye.', language: 'hinglish', consentGiven: true, idempotencyKey: 'k1' });
    expect(d2.id).toBe(d1.id);
    expect(listOfflineDrafts().length).toBe(1);
    removeOfflineDraft(d1.id);
    expect(listOfflineDrafts().length).toBe(0);
  });
});
