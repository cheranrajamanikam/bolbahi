import { describe, it, expect } from 'vitest';
import {
  parseNumberWordOrDigit,
  formatNumberWithSpokenHindi,
  checkSymptomNegation,
  detectDangerSigns,
  segmentTranscript,
  RulesExtractor,
  formatRecordForReadback
} from '../src/index.js';

describe('Multilingual Core Logic (Kannada, Tamil, Telugu, Malayalam, Hindi, English)', () => {
  const extractor = new RulesExtractor();

  describe('1. Multilingual Number Word Parsing', () => {
    it('parses Kannada, Tamil, Telugu, and Malayalam numbers in script and transliteration', () => {
      // Kannada
      expect(parseNumberWordOrDigit('ondu')).toBe(1);
      expect(parseNumberWordOrDigit('hadinaalku')).toBe(14);
      expect(parseNumberWordOrDigit('ಹದಿನಾಲ್ಕು')).toBe(14);
      expect(parseNumberWordOrDigit('ಮೂರು')).toBe(3);

      // Tamil
      expect(parseNumberWordOrDigit('ondru')).toBe(1);
      expect(parseNumberWordOrDigit('pathinaangu')).toBe(14);
      expect(parseNumberWordOrDigit('இரண்டு')).toBe(2);
      expect(parseNumberWordOrDigit('பதினான்கு')).toBe(14);

      // Telugu
      expect(parseNumberWordOrDigit('okati')).toBe(1);
      expect(parseNumberWordOrDigit('padnaalugu')).toBe(14);
      expect(parseNumberWordOrDigit('రెండు')).toBe(2);
      expect(parseNumberWordOrDigit('పద్నాలుగు')).toBe(14);

      // Malayalam
      expect(parseNumberWordOrDigit('onnu')).toBe(1);
      expect(parseNumberWordOrDigit('pathinaalu')).toBe(14);
      expect(parseNumberWordOrDigit('രണ്ട്')).toBe(2);
      expect(parseNumberWordOrDigit('പതിനാല്')).toBe(14);
    });

    it('formats numbers with native language spoken readback', () => {
      expect(formatNumberWithSpokenHindi(14, 'ದಿನ', 'kn')).toBe('14 ದಿನ, hadinaalku ದಿನ');
      expect(formatNumberWithSpokenHindi(14, 'நாட்கள்', 'ta')).toBe('14 நாட்கள், pathinaangu நாட்கள்');
      expect(formatNumberWithSpokenHindi(14, 'రోజులు', 'te')).toBe('14 రోజులు, padnaalugu రోజులు');
      expect(formatNumberWithSpokenHindi(14, 'ദിവസങ്ങൾ', 'ml')).toBe('14 ദിവസങ്ങൾ, pathinaalu ദിവസങ്ങൾ');
    });
  });

  describe('2. Multilingual Negation & Innate Danger Signs', () => {
    it('correctly negates symptoms in Kannada ("jwara illa"), Tamil ("kaichal illai"), Telugu ("jwaram ledu"), Malayalam ("pani illa")', () => {
      expect(checkSymptomNegation('roopa ge jwara illa', 'jwara').isNegated).toBe(true);
      expect(checkSymptomNegation('selvi ku kaichal illai', 'kaichal').isNegated).toBe(true);
      expect(checkSymptomNegation('vani ki jwaram ledu', 'jwaram').isNegated).toBe(true);
      expect(checkSymptomNegation('athira kku pani illa', 'pani').isNegated).toBe(true);
    });

    it('recognizes innate feeding refusal as danger signs in all Dravidian languages', () => {
      // Kannada: haalu kudiyuttilla
      const knRes = checkSymptomNegation('koosu haalu kudiyuttilla', 'haalu');
      expect(knRes.isInnateNegativeSymptom).toBe(true);
      expect(knRes.matchedNegativeRule).toBe('NB_NOT_FEEDING');

      // Tamil: paal kudikkavillai
      const taRes = checkSymptomNegation('kuzhanthai paal kudikkavillai', 'paal');
      expect(taRes.isInnateNegativeSymptom).toBe(true);
      expect(taRes.matchedNegativeRule).toBe('NB_NOT_FEEDING');

      // Telugu: paalu taagadam ledu
      const teRes = checkSymptomNegation('bidda paalu taagadam ledu', 'paalu');
      expect(teRes.isInnateNegativeSymptom).toBe(true);
      expect(teRes.matchedNegativeRule).toBe('NB_NOT_FEEDING');

      // Malayalam: paal kudikkunnilla
      const mlRes = checkSymptomNegation('kunj paal kudikkunnilla', 'paal');
      expect(mlRes.isInnateNegativeSymptom).toBe(true);
      expect(mlRes.matchedNegativeRule).toBe('NB_NOT_FEEDING');
    });
  });

  describe('3. Multilingual Maternal & Newborn Danger Sign Detection', () => {
    it('detects maternal vaginal bleeding in Kannada, Tamil, Telugu, and Malayalam', () => {
      const knFlags = detectDangerSigns('lakshmi avara manege hodevu, rakthasrava aagide');
      expect(knFlags.some(f => f.ruleId === 'MAT_VAGINAL_BLEEDING')).toBe(true);

      const taFlags = detectDangerSigns('selvi veettukku sendrom, rathapokku irukku');
      expect(taFlags.some(f => f.ruleId === 'MAT_VAGINAL_BLEEDING')).toBe(true);

      const teFlags = detectDangerSigns('vani intiki vellamu, rakthasravam undi');
      expect(teFlags.some(f => f.ruleId === 'MAT_VAGINAL_BLEEDING')).toBe(true);

      const mlFlags = detectDangerSigns('athira veettil poyi, rakthasravam undu');
      expect(mlFlags.some(f => f.ruleId === 'MAT_VAGINAL_BLEEDING')).toBe(true);
    });
  });

  describe('4. Multilingual Visit Segmentation', () => {
    it('segments multiple home visits in Kannada', () => {
      const transcript = 'modala mane lakshmi avara manege hodevu 7 tingalu garbhini. aamele shobha maneyalli navajatha koosu 14 dina doodh theek kudiyuttide.';
      const segments = segmentTranscript(transcript);
      expect(segments.length).toBe(2);
      expect(segments[0].text).toContain('lakshmi');
      expect(segments[1].text).toContain('shobha');
    });

    it('segments multiple home visits in Tamil', () => {
      const transcript = 'muthal veedu selvi veettukku sendrom 6 maatham karppini. aduthu valli veettil pirantha kuzhanthai 10 naal aaguthu.';
      const segments = segmentTranscript(transcript);
      expect(segments.length).toBe(2);
      expect(segments[0].text).toContain('selvi');
      expect(segments[1].text).toContain('valli');
    });
  });

  describe('5. Multilingual Extraction & Readback', () => {
    it('extracts pregnant woman and newborn in Kannada with evidence quotes', () => {
      const text = 'lakshmi avara manege hodevu 7 tingalu garbhini, jwara illa.';
      const rec = extractor.extract(text, [0, text.length], 'sess_kn', 'rec_kn_1');

      expect(rec.fields.name?.value).toBe('Lakshmi');
      expect(rec.fields.beneficiaryType?.value).toBe('pregnant_woman');
      expect(rec.fields.gestation?.value.value).toBe(7);
      expect(rec.fields.gestation?.value.unit).toBe('months');
      // jwara illa must not be extracted
      expect(rec.fields.symptoms.some(s => s.value.includes('Fever'))).toBe(false);

      const readback = formatRecordForReadback(rec, 'kn');
      expect(readback).toContain('ಫಲಾನುಭವಿ: Lakshmi');
      expect(readback).toContain('ಗರ್ಭಿಣಿ ಮಹಿಳೆ');
    });

    it('formats record readback in Tamil, Telugu, and Malayalam', () => {
      const text = 'selvi veettukku sendrom 8 maatham karppini.';
      const rec = extractor.extract(text, [0, text.length], 'sess_ta', 'rec_ta_1');
      const readbackTa = formatRecordForReadback(rec, 'ta');
      expect(readbackTa).toContain('பயனாளி: Selvi');
      expect(readbackTa).toContain('கர்ப்பிணிப் பெண்');

      const readbackTe = formatRecordForReadback(rec, 'te');
      expect(readbackTe).toContain('లబ్ధిదారు: Selvi');
      expect(readbackTe).toContain('గర్భిణీ స్త్రీ');

      const readbackMl = formatRecordForReadback(rec, 'ml');
      expect(readbackMl).toContain('ഗുണഭോക്താവ്: Selvi');
      expect(readbackMl).toContain('ഗർഭിണി');
    });
  });
});
