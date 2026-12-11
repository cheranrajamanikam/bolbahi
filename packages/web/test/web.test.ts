import { describe, it, expect } from 'vitest';
import { translations } from '../src/i18n';
import { getAccessCode, setAccessCode, getExportCsvUrl } from '../src/api';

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
});
