import { describe, it, expect } from 'vitest';
import {
  parseNumberWordOrDigit,
  formatNumberWithSpokenHindi,
  checkSymptomNegation,
  detectDangerSigns,
  segmentTranscript,
  RulesExtractor,
  DANGER_RULES,
  detectRecordIssues,
  applyCorrection,
  undoLastCorrection,
  confirmRecord,
  reconcileSession,
  classifyRecordFieldIntegrity,
  generateDayCloseSummary,
  formatRecordForReadback
} from '../src/index.js';

describe('1. Hindi and English Number Word Parsing', () => {
  it('parses numeric digits and Hindi number words', () => {
    expect(parseNumberWordOrDigit('14')).toBe(14);
    expect(parseNumberWordOrDigit('chaudah')).toBe(14);
    expect(parseNumberWordOrDigit('saat')).toBe(7);
    expect(parseNumberWordOrDigit('teen')).toBe(3);
    expect(parseNumberWordOrDigit('twenty-eight')).toBe(28);
    expect(parseNumberWordOrDigit('invalid_token')).toBeNull();
  });

  it('formats number with spoken Hindi equivalents', () => {
    expect(formatNumberWithSpokenHindi(14, 'din')).toBe('14 din, chaudah din');
    expect(formatNumberWithSpokenHindi(7, 'mahine')).toBe('7 mahine, saat mahine');
    expect(formatNumberWithSpokenHindi(3, 'records')).toBe('3 records, teen records');
  });
});

describe('2. Negation Handling & Innate Negative Symptoms', () => {
  it('identifies negated symptoms correctly', () => {
    const res1 = checkSymptomNegation('Sunita ko bukhar nahi hai', 'bukhar');
    expect(res1.isNegated).toBe(true);
    expect(res1.isInnateNegativeSymptom).toBe(false);

    const res2 = checkSymptomNegation('patient denies headache or vomiting', 'headache');
    expect(res2.isNegated).toBe(true);
  });

  it('does NOT negate positive symptoms', () => {
    const res = checkSymptomNegation('Sunita ko kal se tez bukhar hai', 'bukhar');
    expect(res.isNegated).toBe(false);
  });

  it('recognizes innate negative symptoms as danger signs (not negated)', () => {
    const res = checkSymptomNegation('baccha subah se doodh nahi pi raha hai', 'doodh');
    expect(res.isInnateNegativeSymptom).toBe(true);
    expect(res.isNegated).toBe(false);
    expect(res.matchedNegativeRule).toBe('NB_NOT_FEEDING');
  });
});

describe('3. MoHFW Danger Sign Detection', () => {
  it('detects maternal danger signs with exact quotes and guidance', () => {
    const text = 'Sunita ke ghar gaye, unko vaginal bleeding ho rahi hai aur tez sar dard hai.';
    const flags = detectDangerSigns(text, 0);

    expect(flags.length).toBeGreaterThanOrEqual(1);
    const bleedingFlag = flags.find(f => f.ruleId === 'MAT_VAGINAL_BLEEDING');
    expect(bleedingFlag).toBeDefined();
    expect(bleedingFlag?.category).toBe('maternal');
    expect(bleedingFlag?.sourceUrl).toContain('Case-sheet-L2.pdf');
    expect(bleedingFlag?.guidance).toContain('Per MoHFW guidance');
  });

  it('detects newborn danger signs (e.g. not feeding, weak cry)', () => {
    const text = 'Radha ka newborn baby doodh nahi pi raha aur sharir thanda pad gaya hai.';
    const flags = detectDangerSigns(text, 0);

    const feedFlag = flags.find(f => f.ruleId === 'NB_NOT_FEEDING');
    expect(feedFlag).toBeDefined();
    expect(feedFlag?.category).toBe('newborn');
    expect(feedFlag?.sourceUrl).toContain('HBYC.pdf');

    const tempFlag = flags.find(f => f.ruleId === 'NB_TEMP_ABNORMAL');
    expect(tempFlag).toBeDefined();
  });

  it('does NOT flag when a danger sign is explicitly negated', () => {
    const text = 'Rekha ko koi bleeding nahi hai aur bukhar nahi hai.';
    const flags = detectDangerSigns(text, 0);
    expect(flags.length).toBe(0);
  });

  it('does NOT false-positive maternal bleeding on anemia ("khoon ki kami") or nose bleeding', () => {
    expect(detectDangerSigns('Sunita ko khoon ki kami hai, IFA diya.', 0).length).toBe(0);
    expect(detectDangerSigns('Rohan ko nose bleeding hui thi.', 0).length).toBe(0);
  });
});

describe('4. Multi-Beneficiary Segmentation', () => {
  it('segments transcript by ordinal cues and house visits without capitalisation reliance', () => {
    const transcript = 'aaj pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai. phir doosra visit radha ke ghar tha jiska navjaat shishu 14 din ka hai. teesra ghar kavita ke yahan gaye jiska bachha 2 saal ka hai.';
    const segments = segmentTranscript(transcript);

    expect(segments.length).toBe(3);
    expect(segments[0].text).toContain('sunita');
    expect(segments[1].text).toContain('radha');
    expect(segments[2].text).toContain('kavita');
  });
});

describe('5. Deterministic Rules Extraction', () => {
  const extractor = new RulesExtractor();

  it('extracts pregnant woman with gestation, evidence quotes, and offsets', () => {
    const segment = 'Pehla visit Sunita ke yahan tha jo 7 mahine ki garbhwati hai, usko tez sar dard hai.';
    const record = extractor.extract(segment, [0, segment.length], 'sess_1', 'rec_1');

    expect(record.fields.name?.value).toBe('Sunita');
    expect(record.fields.beneficiaryType?.value).toBe('pregnant_woman');
    expect(record.fields.gestation?.value.value).toBe(7);
    expect(record.fields.gestation?.value.unit).toBe('months');
    expect(record.fields.gestation?.quote).toContain('7 mahine');
    expect(record.fields.symptoms.length).toBeGreaterThan(0);
  });

  it('extracts newborn with age in days and checks negation for symptoms', () => {
    const segment = 'Doosra ghar Radha ke yahan navjaat shishu 14 din ka hai, bukhar nahi hai par doodh nahi pi raha.';
    const record = extractor.extract(segment, [0, segment.length], 'sess_1', 'rec_2');

    expect(record.fields.name?.value).toBe('Radha');
    expect(record.fields.beneficiaryType?.value).toBe('newborn');
    expect(record.fields.age?.value.value).toBe(14);
    expect(record.fields.age?.value.unit).toBe('days');

    // "bukhar nahi hai" must NOT be in symptoms
    expect(record.fields.symptoms.some(s => s.value.includes('Fever'))).toBe(false);
    // "doodh nahi pi raha" MUST trigger a danger flag
    expect(record.dangerFlags.some(f => f.ruleId === 'NB_NOT_FEEDING')).toBe(true);
  });
});

describe('6. Issue Detection and Confirmation Gating', () => {
  const extractor = new RulesExtractor();

  it('blocks confirmation when mandatory name is missing', () => {
    const segment = 'Uske ghar gaye jo 8 mahine ki garbhwati hai.';
    const record = extractor.extract(segment, [0, segment.length], 'sess_1', 'rec_err');

    const issues = detectRecordIssues(record, [record]);
    expect(issues.some(i => i.severity === 'blocking' && i.field === 'name')).toBe(true);

    const confirmRes = confirmRecord(record, [record]);
    expect(confirmRes.success).toBe(false);
    expect(confirmRes.blockingReasons?.length).toBeGreaterThan(0);
  });

  it('blocks confirmation when gestation is implausible (> 10 months)', () => {
    const segment = 'Pooja ke ghar gaye jo 12 mahine ki garbhwati hai.';
    const record = extractor.extract(segment, [0, segment.length], 'sess_1', 'rec_err2');

    const issues = detectRecordIssues(record, [record]);
    expect(issues.some(i => i.code === 'IMPLAUSIBLE_GESTATION')).toBe(true);

    const confirmRes = confirmRecord(record, [record]);
    expect(confirmRes.success).toBe(false);
  });

  it('warns about similar names across records in same session', () => {
    const rec1 = extractor.extract('Sunita ke ghar gaye 7 mahine ki garbhwati.', [0, 40], 'sess_1', 'rec_1');
    const rec2 = extractor.extract('Savita ke ghar gaye 8 mahine ki garbhwati.', [41, 80], 'sess_1', 'rec_2');

    const issues = detectRecordIssues(rec2, [rec1, rec2]);
    expect(issues.some(i => i.code === 'SIMILAR_NAME')).toBe(true);
  });

  it('confirms a clean record and sets confirmedAt', () => {
    const segment = 'Sunita ke ghar gaye jo 7 mahine ki garbhwati hai, sab theek hai.';
    const record = extractor.extract(segment, [0, segment.length], 'sess_1', 'rec_clean');

    const confirmRes = confirmRecord(record, [record]);
    expect(confirmRes.success).toBe(true);
    expect(record.status).toBe('confirmed');
    expect(record.confirmedAt).toBeDefined();
  });
});

describe('7. Corrections Engine and Undo Stack', () => {
  const extractor = new RulesExtractor();

  it('applies spoken correction ("nahi, Savita, Sunita nahi") and allows undo', () => {
    const segment = 'Sunita ke ghar gaye 7 mahine ki garbhwati hai.';
    const record = extractor.extract(segment, [0, segment.length], 'sess_1', 'rec_corr');
    expect(record.fields.name?.value).toBe('Sunita');

    const { updatedRecord, correction } = applyCorrection(record, 'nahi, Savita, Sunita nahi', 'voice');
    expect(updatedRecord.fields.name?.value).toBe('Savita');
    expect(updatedRecord.corrections.length).toBe(1);
    expect(correction.field).toBe('name');

    // Undo correction
    const rolledBack = undoLastCorrection(updatedRecord);
    expect(rolledBack.fields.name?.value).toBe('Sunita');
    expect(rolledBack.corrections.length).toBe(0);
  });

  it('updates age via correction', () => {
    const segment = 'Radha ka baccha 7 din ka hai.';
    const record = extractor.extract(segment, [0, segment.length], 'sess_1', 'rec_age');
    expect(record.fields.age?.value.value).toBe(7);

    applyCorrection(record, 'umar 14 din hai', 'voice');
    expect(record.fields.age?.value.value).toBe(14);
    expect(record.fields.age?.value.unit).toBe('days');
  });
});

describe('8. Reconciliation and Day-Close Summary', () => {
  const extractor = new RulesExtractor();

  it('reconciles mentioned visits vs records found and warns on discrepancy', () => {
    const rec1 = extractor.extract('Sunita ke ghar 7 mahine garbhwati.', [0, 30], 'sess_1', 'rec_1');
    const rec2 = extractor.extract('Radha ka newborn 10 din ka.', [31, 60], 'sess_1', 'rec_2');

    // Mentioned 3 visits, but found only 2
    const recon = reconcileSession([rec1, rec2], 3);
    expect(recon.matches).toBe(false);
    expect(recon.recordsFound).toBe(2);
    expect(recon.warning).toContain('Visited 3 houses mentioned, but 2 beneficiary records were extracted');
  });

  it('counts records with status "incomplete" or "captured" in recordsIncomplete (B-06 regression)', () => {
    const rec = extractor.extract('Uske ghar gaye jo garbhwati hai.', [0, 31], 'sess_1', 'rec_inc');
    rec.issues = detectRecordIssues(rec, [rec]);
    rec.status = 'incomplete';
    const recon = reconcileSession([rec], 1);
    expect(recon.recordsIncomplete).toBe(1);
  });

  it('generates day-close summary with spoken text', () => {
    const rec1 = extractor.extract('Sunita ke ghar 7 mahine garbhwati, agle hafte aana hai.', [0, 50], 'sess_1', 'rec_1');
    confirmRecord(rec1, [rec1]);

    const summary = generateDayCloseSummary('sess_1', [rec1], 1);
    expect(summary.totalRecords).toBe(1);
    expect(summary.confirmedCount).toBe(1);
    expect(summary.followUpsDue.length).toBe(1);
    expect(summary.spokenSummaryText).toContain('Aaj ka hisaab');
    expect(summary.spokenSummaryText).toContain('1 records, ek records');
  });

  it('formats record for audio readback with Hindi numbers', () => {
    const rec = extractor.extract('Radha ka newborn baby 14 din ka hai.', [0, 40], 'sess_1', 'rec_1');
    const readback = formatRecordForReadback(rec);
    expect(readback).toContain('Laabharthi: Radha');
    expect(readback).toContain('14 din, chaudah din');
  });

  it('Fieldwork Integrity Engine classifies Explicit / Missing / Uncertain / Conflicting / Human-confirmed & detects duplicates', () => {
    const rec1 = extractor.extract('Sunita ke ghar gaye 7 mahine garbhwati.', [0, 38], 'sess_1', 'rec_1');
    rec1.fields.place = { value: 'Kalyanpur', offsets: [0, 0], quote: 'Kalyanpur', certainty: 'uncertain', provenance: 'ai_interpreted' };
    rec1.issues = detectRecordIssues(rec1, [rec1]);

    const integrity1 = classifyRecordFieldIntegrity(rec1);
    expect(integrity1.find(e => e.field === 'name')?.status).toBe('Explicit');
    expect(integrity1.find(e => e.field === 'place')?.status).toBe('Uncertain');
    expect(integrity1.find(e => e.field === 'place')?.confirmationRequired).toBe(true);
    const recMissing = extractor.extract('aaj ek garbhwati mahila ko dekha', [0, 32], 'sess_1', 'rec_miss');
    const integrityMiss = classifyRecordFieldIntegrity(recMissing);
    expect(integrityMiss.find(e => e.field === 'gestation')?.status).toBe('Missing');
    expect(integrityMiss.find(e => e.field === 'gestation')?.quote).toBeUndefined();

    // Contradiction: newborn with gestation
    const recConflict = extractor.extract('Radha ka navjaat shishu 7 mahine ka hai.', [0, 41], 'sess_1', 'rec_c');
    recConflict.fields.gestation = { value: { value: 7, unit: 'months', raw: '7 mahine' }, offsets: [24, 32], quote: '7 mahine', certainty: 'explicit' };
    recConflict.issues = detectRecordIssues(recConflict, [recConflict]);
    expect(recConflict.issues.some(i => i.code === 'CONFLICTING_FIELDS')).toBe(true);
    const integrityC = classifyRecordFieldIntegrity(recConflict);
    expect(integrityC.find(e => e.field === 'gestation')?.status).toBe('Conflicting');

    // Duplicate + unresolved visits reconciliation
    const recDup = extractor.extract('Sunita ke ghar gaye 7 mahine garbhwati.', [0, 38], 'sess_1', 'rec_2');
    recDup.issues = detectRecordIssues(recDup, [rec1, recDup]);
    const recon = reconcileSession([rec1, recDup], 3);
    expect(recon.unresolvedVisitsCount).toBe(1);
    expect(recon.duplicateRecordIds).toContain('rec_2');
    expect(recon.ungroundedFieldsCount).toBeGreaterThanOrEqual(1);
  });

  it('supports natural English and Hindi voice corrections including undo for name and place', () => {
    const rec = extractor.extract('Sunita 7 mahine garbhwati Kalyanpur gaon mein.', [0, 47], 'sess_1', 'rec_corr');
    const { updatedRecord, correction } = applyCorrection(rec, 'Correction, her name is Savita, not Sunita', 'voice');
    expect(correction.field).toBe('name');
    expect(updatedRecord.fields.name?.value).toBe('Savita');

    const { correction: placeCorr } = applyCorrection(updatedRecord, 'village is Ramnagar', 'voice');
    expect(placeCorr.field).toBe('place');
    expect(updatedRecord.fields.place?.value).toBe('Ramnagar');

    undoLastCorrection(updatedRecord);
    expect(updatedRecord.fields.place?.value).toBe('Kalyanpur');
  });

  it('9. Every Danger-Sign rule cites authoritative MoHFW/NHM guidelines and never diagnoses', () => {
    expect(DANGER_RULES.length).toBeGreaterThanOrEqual(8);
    for (const rule of DANGER_RULES) {
      expect(rule.sourceUrl).toMatch(/^https:\/\/(.*\.)?(nhm|mohfw)\.gov\.in\//i);
      expect(rule.guidanceText).toMatch(/MoHFW|ANM|refer/i);
      expect(rule.guidanceText).not.toMatch(/\byou have\b|\bdiagnosed with\b/i);
    }
  });
});
