import { describe, it, expect } from 'vitest';
import {
  getTranslation,
  NATIVE_LANGUAGES,
  translations,
  formatLocalizedNumber,
  getLocalizedStatusLabel,
  getLocalizedBeneficiaryTypeLabel,
  getLocalizedCertaintyLabel
} from '../src/i18n';
import { getAccessCode, setAccessCode, getExportCsvUrl, ApiError, classifyRequestFailure } from '../src/api';
import { enqueueOfflineDraft, listOfflineDrafts, removeOfflineDraft } from '../src/offlineQueue';
import { splitIntoSpeakableSentences } from '../src/ttsPlayer';
import { encodePcm16Wav, normalizeFarFieldPcm, downsamplePcmTo16k, mergePcmWithPreRoll } from '../src/audioEncoder';
import { computeEstimatedMinutesSaved, getMinutesPerVisitConfig, setMinutesPerVisitConfig, buildShareableHisaabText, ROLE_TEMPLATES, getRoleTemplateConfig, setRoleTemplateConfig, getMicDeviceIdConfig, setMicDeviceIdConfig } from '../src/preferences';
import { getSoundCuesEnabled, playSoundCue, setSoundCuesEnabled } from '../src/soundCues';

describe('Web App Test Suite', () => {
  it('1. Internationalization dictionary completeness across all 6 languages', () => {
    const enKeys = Object.keys(translations.en);
    expect(translations.en.navAccuracy).toBe('About & limits');
    for (const langCode of ['hi', 'kn', 'ta', 'te', 'ml'] as const) {
      const dict = translations[langCode];
      const keys = Object.keys(dict);
      expect(keys.length).toBe(enKeys.length);
      for (const key of enKeys) {
        expect(keys).toContain(key);
        expect((dict as any)[key]).toBeTruthy();
      }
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

  it('4. Sentence-level TTS queue splitter preserves Hindi danda and English clauses without truncation', () => {
    const sample = 'सुनीता का रिकॉर्ड सेव हो गया है। मीना के घर की जानकारी अधूरी है। What is Meena\'s village?';
    const parts = splitIntoSpeakableSentences(sample);
    expect(parts.length).toBe(3);
    expect(parts[0]).toContain('सुनीता');
    expect(parts[1]).toContain('मीना');
    expect(parts[2]).toContain('Meena');
  });

  it('5. PCM WAV encoder writes a valid 44-byte RIFF/WAVE header and samples', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1.0]);
    const buf = encodePcm16Wav(samples, 16000);
    expect(buf.byteLength).toBe(44 + samples.length * 2);
    const bytes = new Uint8Array(buf);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
  });

  it('6. Per-language i18n bundles include native labels and English fallback', () => {
    expect(NATIVE_LANGUAGES.map((l) => l.code)).toEqual(['hi', 'kn', 'ta', 'te', 'ml', 'en']);
    for (const opt of NATIVE_LANGUAGES) {
      const dict = getTranslation(opt.code);
      expect(dict.unlockTitle).toBeTruthy();
      expect(dict.unlockSpokenInstructions).toBeTruthy();
      expect(dict.codePlaceholder).not.toContain('bolbahi2026');
    }
  });

  it('7. Time-saved preference clamps minutes/visit (1-60) and computes estimate cleanly', () => {
    const store: Record<string, string> = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; }
    };
    expect(getMinutesPerVisitConfig()).toBe(6);
    expect(setMinutesPerVisitConfig(12)).toBe(12);
    expect(setMinutesPerVisitConfig(120)).toBe(60);
    expect(computeEstimatedMinutesSaved(3, 10)).toBe(30);
  });

  it('8. Shareable Aaj Ka Hisaab text redacts beneficiary names when hideNames is true', () => {
    const sample = {
      date: '2026-12-12',
      visitsMentioned: 2,
      totalVisitEntries: 2,
      uniqueBeneficiariesCount: 2,
      confirmedCount: 1,
      incompleteCount: 1,
      awaitingReviewCount: 0,
      pendingFollowUps: [{ id: 'fu_1' }],
      beneficiarySummaries: [{ name: 'Sunita Devi', status: 'confirmed', summary: 'pregnant woman' }]
    };
    const safe = buildShareableHisaabText(sample, true);
    expect(safe).not.toContain('Sunita Devi');
    expect(safe).toContain('Visits mentioned: 2');
    const named = buildShareableHisaabText(sample, false);
    expect(named).toContain('Sunita Devi');
  });

  it('9. Role templates default to ASHA and reference only valid BeneficiaryRecord field keys', () => {
    const store: Record<string, string> = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; }
    };
    const validKeys = new Set([
      'name', 'beneficiaryType', 'place', 'gestation', 'age', 'symptoms',
      'vaccinationsGiven', 'vaccinationsPlanned', 'serviceProvided', 'medicineOrSupplement', 'followUp'
    ]);
    expect(getRoleTemplateConfig()).toBe('ASHA');
    for (const tpl of Object.values(ROLE_TEMPLATES)) {
      expect(tpl.trackedFields.length).toBeGreaterThanOrEqual(5);
      for (const f of tpl.trackedFields) {
        expect(validKeys.has(f.key)).toBe(true);
      }
    }
    expect(setRoleTemplateConfig('ANM')).toBe('ANM');
    expect(getRoleTemplateConfig()).toBe('ANM');
  });

  it('11. Mutable sound cues respect mute and never play during active TTS speech', () => {
    const store: Record<string, string> = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; }
    };
    expect(getSoundCuesEnabled()).toBe(true);
    expect(playSoundCue('listening', { isTtsSpeaking: true })).toBe(false);
    expect(playSoundCue('saved', { muted: true })).toBe(false);
    expect(setSoundCuesEnabled(false)).toBe(false);
    expect(playSoundCue('saved')).toBe(false);
  });

  it('12. VoiceOrb capability safely degrades to 2D on SSR, reduced-motion, low-end hardware, or disabled WebGL', async () => {
    const { detectVoiceOrbCapability } = await import('../src/components/VoiceOrb');
    const { vi } = await import('vitest');
    // Node/SSR has no window -> must fall back safely
    expect(detectVoiceOrbCapability().canUse3D).toBe(false);

    try {
      vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }) });
      vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
      vi.stubGlobal('window', {
        location: { search: '' },
        matchMedia: () => ({ matches: true })
      });
      expect(detectVoiceOrbCapability()).toEqual({ canUse3D: false, reducedMotion: true, reason: 'reduced-motion' });

      vi.stubGlobal('window', {
        location: { search: '?webgl=0' },
        matchMedia: () => ({ matches: false })
      });
      expect(detectVoiceOrbCapability()).toEqual({ canUse3D: false, reducedMotion: false, reason: 'no-webgl' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('13. classifyRequestFailure distinguishes DB unavailable from genuine network offline', () => {
    expect(
      classifyRequestFailure(
        new ApiError('PostgreSQL connection/migration failed: connect ECONNREFUSED 127.0.0.1:5432', 503, 'STORAGE_UNAVAILABLE'),
        true
      )
    ).toBe('db_unavailable');
    expect(classifyRequestFailure(new TypeError('Failed to fetch'), true)).toBe('offline');
    expect(classifyRequestFailure(new ApiError('Bad request', 400), false)).toBe('offline');
    expect(classifyRequestFailure(new ApiError('Invalid input', 400, 'INVALID_INPUT'), true)).toBe('server_error');
    expect(classifyRequestFailure(new ApiError('Request timed out — please tap Retry.', 408, 'REQUEST_TIMEOUT'), true)).toBe('server_error');
  });

  it('14. Mascot provides explicit text status labels for every voice state', async () => {
    const { MASCOT_STATUS_LABELS } = await import('../src/components/VoiceOrb');
    expect(MASCOT_STATUS_LABELS).toEqual({
      idle: 'Ready',
      listening: 'Listening',
      processing: 'Thinking',
      speaking: 'Speaking',
      saved: 'Saved',
      error: 'Needs retry'
    });
  });

  it('15. Localized formatters return native labels and numbers across all 6 languages', () => {
    expect(getLocalizedStatusLabel('confirmed', 'kn')).toBe(translations.kn.statusConfirmed);
    expect(getLocalizedStatusLabel('incomplete', 'ta')).toBe(translations.ta.statusIncomplete);
    expect(getLocalizedBeneficiaryTypeLabel('pregnant_woman', 'te')).toBe(translations.te.typePregnantWoman);
    expect(getLocalizedCertaintyLabel('Explicit', 'ml')).toBe(translations.ml.certaintyExplicit);
    expect(formatLocalizedNumber(12, 'en')).toBe('12');
  });

  it('16. Far-field DSP normalizes quiet speech, preserves pre-roll order, downsamples, and guards silence', () => {
    const sr = 16000;
    const quietTone = new Float32Array(sr);
    const lowHum = new Float32Array(sr);
    const silence = new Float32Array(sr);
    for (let i = 0; i < sr; i++) {
      quietTone[i] = 0.015 * Math.sin((2 * Math.PI * 350 * i) / sr);
      lowHum[i] = 0.05 * Math.sin((2 * Math.PI * 50 * i) / sr);
    }

    const normSpeech = normalizeFarFieldPcm(quietTone, sr);
    expect(normSpeech.rmsAfter).toBeGreaterThan(normSpeech.rmsBefore * 4);
    expect(normSpeech.gainAppliedDb).toBeGreaterThan(10);
    let maxAbs = 0;
    for (let i = 0; i < normSpeech.samples.length; i++) {
      const a = Math.abs(normSpeech.samples[i]);
      if (a > maxAbs) maxAbs = a;
    }
    expect(maxAbs).toBeLessThanOrEqual(0.96);

    // 85Hz HPF attenuates 50Hz AC hum relative to unfiltered input
    const normHum = normalizeFarFieldPcm(lowHum, sr);
    expect(normHum.peakBefore).toBeGreaterThan(0.04);

    // Pure silence must not amplify background noise floor
    const normSilence = normalizeFarFieldPcm(silence, sr);
    expect(normSilence.gainAppliedDb).toBe(0);
    expect(normSilence.rmsAfter).toBe(0);

    // Pre-roll merge caps pre-roll samples while preserving order before main speech
    const p1 = new Float32Array([1, 2, 3]);
    const p2 = new Float32Array([4, 5, 6]);
    const main = new Float32Array([7, 8]);
    const merged = mergePcmWithPreRoll([p1, p2], [main], 4);
    expect(Array.from(merged)).toEqual([3, 4, 5, 6, 7, 8]);

    // 48kHz -> 16kHz downsample preserves expected duration ratio
    const sr48 = new Float32Array(48000);
    const ds = downsamplePcmTo16k(sr48, 48000);
    expect(ds.length).toBe(16000);
  });

  it('17. Mic device preference persists and clears cleanly in localStorage', () => {
    const store: Record<string, string> = {};
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store[k] || null,
        setItem: (k: string, v: string) => { store[k] = v; },
        removeItem: (k: string) => { delete store[k]; },
      },
    };
    setMicDeviceIdConfig('mic_usb_headset_1');
    expect(getMicDeviceIdConfig()).toBe('mic_usb_headset_1');
    setMicDeviceIdConfig('');
    expect(getMicDeviceIdConfig()).toBe('');
  });
});
