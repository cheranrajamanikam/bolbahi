import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { createApp } from '../src/app.js';
import { JsonFileDataStore } from '../src/storage.js';
import { MockSTTProvider } from '../src/stt-service.js';
import { renderHisaabPdf, renderRegisterPdf } from '../src/pdf-export.js';

describe('Bolbahi Server API Suite', () => {
  const testDataDir = path.resolve('./data-test');
  let app: any;
  let store: JsonFileDataStore;
  const accessCode = 'test-access-code';

  beforeEach(async () => {
    process.env.BOLBAHI_ACCESS_CODE = accessCode;
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
    store = new JsonFileDataStore(testDataDir);
    const mockSTT = new MockSTTProvider();
    app = createApp(store, mockSTT);
  });

  it('1. GET /api/health responds with status ok without auth', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('bolbahi-server');
  });

  it('2. Enforces access code on API routes', async () => {
    // Missing access code
    const resNoAuth = await request(app).get('/api/sessions');
    expect(resNoAuth.status).toBe(401);
    expect(resNoAuth.body.error.code).toBe('UNAUTHORIZED');

    // Valid access code header
    const resAuth = await request(app)
      .get('/api/sessions')
      .set('x-bolbahi-access-code', accessCode);
    expect(resAuth.status).toBe(200);
  });

  it('3. POST /api/sessions creates session, runs segmentation & rules extraction', async () => {
    const transcript = 'aaj teen ghar gaye. pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai, sab theek hai. phir doosra visit radha ke ghar tha jiska navjaat shishu 14 din ka hai, doodh nahi pi raha. teesra ghar kavita ke yahan gaye jiska bachha 2 saal ka hai.';

    const res = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'hinglish',
        transcript
      });

    expect(res.status).toBe(201);
    expect(res.body.session).toBeDefined();
    expect(res.body.records.length).toBe(3);

    // Check reconciliation
    expect(res.body.reconciliation.visitsMentioned).toBe(3);
    expect(res.body.reconciliation.recordsFound).toBe(3);
    expect(res.body.reconciliation.matches).toBe(true);

    // Check danger sign in second record
    const radhaRec = res.body.records.find((r: any) => r.fields.name?.value === 'Radha');
    expect(radhaRec).toBeDefined();
    expect(radhaRec.dangerFlags.some((f: any) => f.ruleId === 'NB_NOT_FEEDING')).toBe(true);
  });

  it('4. Confirmation gating: POST /api/records/:id/confirm returns 409 when blocked', async () => {
    // Create record with missing name
    const res = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        transcript: 'uske ghar gaye jo 8 mahine ki garbhwati hai.'
      });

    const record = res.body.records[0];
    expect(record.issues.some((i: any) => i.severity === 'blocking')).toBe(true);

    // Attempt to confirm -> MUST return 409 Conflict
    const confirmRes = await request(app)
      .post(`/api/records/${record.id}/confirm`)
      .set('x-bolbahi-access-code', accessCode);

    expect(confirmRes.status).toBe(409);
    expect(confirmRes.body.error.code).toBe('RECORD_CONFIRMATION_BLOCKED');
    expect(confirmRes.body.error.blockingReasons.length).toBeGreaterThan(0);

    // Now answer the missing name
    const answerRes = await request(app)
      .post(`/api/records/${record.id}/answer`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ field: 'name', value: 'Geeta' });

    expect(answerRes.status).toBe(200);
    expect(answerRes.body.record.fields.name.value).toBe('Geeta');

    // Confirm again -> should succeed
    const confirmRes2 = await request(app)
      .post(`/api/records/${record.id}/confirm`)
      .set('x-bolbahi-access-code', accessCode);

    expect(confirmRes2.status).toBe(200);
    expect(confirmRes2.body.record.status).toBe('confirmed');
  });

  it('5. Corrections and undo via API', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        transcript: 'Sunita ke ghar gaye 7 mahine ki garbhwati.'
      });

    const record = res.body.records[0];

    // Correct name: "nahi, Savita, Sunita nahi"
    const corrRes = await request(app)
      .post(`/api/records/${record.id}/correct`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ text: 'nahi, Savita, Sunita nahi', method: 'voice' });

    expect(corrRes.status).toBe(200);
    expect(corrRes.body.record.fields.name.value).toBe('Savita');

    // Undo correction
    const undoRes = await request(app)
      .post(`/api/records/${record.id}/undo`)
      .set('x-bolbahi-access-code', accessCode);

    expect(undoRes.status).toBe(200);
    expect(undoRes.body.record.fields.name.value).toBe('Sunita');
  });

  it('6. Danger sign acknowledgment ("ANM informed")', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        transcript: 'Radha ka newborn doodh nahi pi raha.'
      });

    const record = res.body.records[0];
    const flag = record.dangerFlags[0];
    expect(flag.acknowledged).toBe(false);

    // Acknowledge flag
    const ackRes = await request(app)
      .post(`/api/flags/${flag.id}/acknowledge`)
      .set('x-bolbahi-access-code', accessCode);

    expect(ackRes.status).toBe(200);
    const updatedFlag = ackRes.body.record.dangerFlags.find((f: any) => f.id === flag.id);
    expect(updatedFlag.acknowledged).toBe(true);
    expect(updatedFlag.acknowledgedAt).toBeDefined();
  });

  it('7. GET /api/export.csv includes ONLY confirmed records with evidence quotes', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        transcript: 'Sunita ke ghar gaye 7 mahine ki garbhwati hai, sab theek.'
      });

    const record = res.body.records[0];

    // Export before confirmation -> MUST be empty (headers only)
    const exportRes1 = await request(app)
      .get('/api/export.csv')
      .set('x-bolbahi-access-code', accessCode);

    expect(exportRes1.status).toBe(200);
    const lines1 = exportRes1.text.trim().split('\n');
    expect(lines1.length).toBe(1); // Only header line!

    // Confirm record
    await request(app)
      .post(`/api/records/${record.id}/confirm`)
      .set('x-bolbahi-access-code', accessCode);

    // Export after confirmation -> MUST contain the record with Evidence Quotes column
    const exportRes2 = await request(app)
      .get('/api/export.csv')
      .set('x-bolbahi-access-code', accessCode);

    const lines2 = exportRes2.text.trim().split('\n');
    expect(lines2.length).toBe(2);
    expect(lines2[0]).toContain('Evidence Quotes');
    expect(lines2[1]).toContain('Sunita');
    expect(lines2[1]).toContain('7 mahine');
  });

  it('8. Memory endpoints and suggestions', async () => {
    // List memory items
    const res = await request(app)
      .get('/api/memory')
      .set('x-bolbahi-access-code', accessCode);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);

    // Add memory item
    const addRes = await request(app)
      .post('/api/memory')
      .set('x-bolbahi-access-code', accessCode)
      .send({ kind: 'place', text: 'Rampur Sub-centre' });
    expect(addRes.status).toBe(201);
    expect(addRes.body.text).toBe('Rampur Sub-centre');

    // Suggestions
    const sugRes = await request(app)
      .get('/api/memory/suggestions')
      .set('x-bolbahi-access-code', accessCode);
    expect(sugRes.status).toBe(200);
    expect(sugRes.body.suggestions.length).toBeGreaterThan(0);
    expect(sugRes.body.statusMessage).toBeDefined();
  });

  it('9. MOCKED unit: STT and TTS fall back cleanly to OpenAI when Sarvam returns HTTP 402', async () => {
    const { SarvamSTTProvider } = await import('../src/stt-service.js');
    const { SarvamTTSService } = await import('../src/tts-service.js');
    const origFetch = global.fetch;
    global.fetch = (async (url: any) => {
      const target = String(url);
      if (target.includes('sarvam.ai')) {
        return new Response(JSON.stringify({ error: { message: 'No credits available.' } }), { status: 402 });
      }
      if (target.includes('openai.com/v1/audio/transcriptions')) {
        return new Response(JSON.stringify({ text: 'First visit Sunita in Rampur.' }), { status: 200 });
      }
      if (target.includes('openai.com/v1/audio/speech')) {
        return new Response(Buffer.from('RIFFdemoWAVEaudio'), { status: 200, headers: { 'content-type': 'audio/wav' } });
      }
      return new Response('not found', { status: 404 });
    }) as any;

    try {
      const stt = new SarvamSTTProvider('sarvam-key', 'openai-key');
      const sttOut = await stt.transcribeChunk(Buffer.from('RIFFtest'), 'audio/wav', 'hi-IN');
      expect(sttOut.provider).toBe('openai');
      expect(sttOut.transcript).toBe('First visit Sunita in Rampur.');
      expect(sttOut.fallbackReason).toContain('HTTP 402');

      const tts = new SarvamTTSService('sarvam-key', 'openai-key');
      const ttsOut = await tts.synthesize({ text: 'Namaste', languageCode: 'hi-IN' });
      expect(ttsOut.provider).toBe('openai');
      expect(ttsOut.audioBase64).toBe(Buffer.from('RIFFdemoWAVEaudio').toString('base64'));
      expect(ttsOut.fallbackReason).toContain('HTTP 402');
    } finally {
      global.fetch = origFetch;
    }
  });

  it('10. Configured PostgreSQL unreachable fails loudly with 503 and NEVER falls back to JSON', async () => {
    const { resolvePrimaryDataStore } = await import('../src/db/store-factory.js');
    const prevDb = process.env.DATABASE_URL;
    const prevStorage = process.env.STORAGE;
    process.env.DATABASE_URL = 'postgresql://bolbahi:SuperSecretPass123@127.0.0.1:5999/bolbahi';
    delete process.env.STORAGE;
    process.env.DATABASE_CONNECT_TIMEOUT_MS = '800';

    try {
      const { store: downStore, startupError } = await resolvePrimaryDataStore({
        databaseUrl: process.env.DATABASE_URL,
        nodeEnv: 'development',
        dataDir: testDataDir,
        maxRetries: 1
      });
      expect(downStore.isPostgres).toBe(false);
      expect(downStore.isUnavailable).toBe(true);
      expect(startupError || '').not.toContain('SuperSecretPass123');

      const downApp = createApp(downStore, new MockSTTProvider());

      const healthRes = await request(downApp).get('/api/health');
      expect(healthRes.status).toBe(503);
      expect(healthRes.body.storage).toBe('unavailable');

      const intRes = await request(downApp).get('/api/health/integrations');
      expect(intRes.status).toBe(200);
      expect(intRes.body.integrations.postgres.status).toBe('UNAVAILABLE');
      expect(intRes.body.integrations.postgres.activeStorageProvider).toBe('unavailable');
      expect(intRes.body.integrations.postgres.liveConnectionTest).toBe(false);
      expect(intRes.body.integrations.postgres.error).toBeTruthy();

      const writeRes = await request(downApp)
        .post('/api/sessions')
        .set('x-bolbahi-access-code', accessCode)
        .send({ consentGiven: true, language: 'en', transcript: 'Visited Sunita in Rampur.' });
      expect(writeRes.status).toBe(503);
      expect(writeRes.body.error.code).toBe('STORAGE_UNAVAILABLE');
    } finally {
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
      else delete process.env.DATABASE_URL;
      if (prevStorage !== undefined) process.env.STORAGE = prevStorage;
      else delete process.env.STORAGE;
      delete process.env.DATABASE_CONNECT_TIMEOUT_MS;
    }
  });

  it('11. SSL resolver handles local vs hosted Postgres URLs cleanly and STORAGE=json is opt-in only', async () => {
    const { resolvePostgresSslConfig, redactConnectionError } = await import('../src/db/postgres-store.js');
    const { resolvePrimaryDataStore } = await import('../src/db/store-factory.js');

    expect(resolvePostgresSslConfig('postgresql://u:p@127.0.0.1:5432/bolbahi')).toBe(false);
    expect(resolvePostgresSslConfig('postgresql://u:p@dpg-xyz.oregon-postgres.render.com/bolbahi')).toEqual({
      rejectUnauthorized: false
    });
    expect(resolvePostgresSslConfig('postgresql://u:p@dpg-xyz.render.com/bolbahi?sslmode=disable')).toBe(false);
    expect(redactConnectionError('connect failed for postgresql://admin:TopSecretPW@db.example.com:5432/app')).not.toContain('TopSecretPW');

    const { store: explicitJson } = await resolvePrimaryDataStore({
      storageMode: 'json',
      dataDir: testDataDir,
      nodeEnv: 'development'
    });
    expect(explicitJson.isPostgres).toBe(false);
    expect(explicitJson.isUnavailable).toBeFalsy();
  });

  it('12. Preserves confirmed records against unconfirmed draft overwrites and persists preferences/summaries', async () => {
    const createRes = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'en',
        transcript: 'Visited Sunita at Kalyanpur village, 7 months pregnant.'
      });
    expect(createRes.status).toBe(201);
    const rec = createRes.body.records[0];

    const confRes = await request(app)
      .post(`/api/records/${rec.id}/confirm`)
      .set('x-bolbahi-access-code', accessCode);
    expect(confRes.status).toBe(200);
    expect(confRes.body.record.status).toBe('confirmed');

    // Attempt to overwrite confirmed record with an unconfirmed draft payload using same ID
    await store.saveRecord({
      ...confRes.body.record,
      status: 'captured',
      confirmedAt: undefined
    });
    const fetched = await store.getRecord(rec.id);
    expect(fetched?.status).toBe('confirmed');

    const putPref = await request(app)
      .put('/api/preferences')
      .set('x-bolbahi-access-code', accessCode)
      .send({ language: 'kn', theme: 'dark', minutesPerVisit: 8, roleTemplate: 'ANM', soundCues: false, hideNamesOnShare: true });
    expect(putPref.status).toBe(200);
    const getPref = await request(app)
      .get('/api/preferences')
      .set('x-bolbahi-access-code', accessCode);
    expect(getPref.status).toBe(200);
    expect(getPref.body.preferences.language).toBe('kn');
    expect(getPref.body.preferences.theme).toBe('dark');
  });

  it('13. Stateless speech routes (/api/tts) keep working even when storage is unavailable', async () => {
    const { UnavailableDataStore } = await import('../src/storage.js');
    const { SarvamTTSService } = await import('../src/tts-service.js');
    const downStore = new UnavailableDataStore('PostgreSQL connection/migration failed: connect ECONNREFUSED 127.0.0.1:5432');
    const downApp = createApp(downStore, new MockSTTProvider(), {
      ttsService: new SarvamTTSService(undefined, undefined)
    });

    const ttsRes = await request(downApp)
      .post('/api/tts')
      .set('x-bolbahi-access-code', accessCode)
      .send({ text: 'Namaste', languageCode: 'hi-IN' });
    expect(ttsRes.status).toBe(200);
    expect(ttsRes.body.provider).toBe('browser-fallback');

    const writeRes = await request(downApp)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({ consentGiven: true, language: 'en', transcript: 'Visited Sunita.' });
    expect(writeRes.status).toBe(503);
    expect(writeRes.body.error.code).toBe('STORAGE_UNAVAILABLE');
  });

  it('14. SarvamTTSService logs redacted response on 503, retries once with backoff, and falls back visibly to browser speech', async () => {
    const { SarvamTTSService } = await import('../src/tts-service.js');
    const origFetch = global.fetch;
    const origWarn = console.warn;
    const warnings: string[] = [];
    let calls = 0;

    console.warn = (...args: any[]) => {
      warnings.push(args.map((a) => String(a)).join(' '));
    };

    try {
      // Attempt 1 fails with 503 containing secret, Attempt 2 succeeds
      global.fetch = (async () => {
        calls++;
        if (calls === 1) {
          return new Response(
            JSON.stringify({ message: 'Upstream 503 overload for secret_sarvam_key_999' }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ audios: ['UklGRg=='] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const ttsRetryOk = new SarvamTTSService('secret_sarvam_key_999', undefined, 5);
      const okRes = await ttsRetryOk.synthesize({ text: 'Namaste', languageCode: 'hi-IN' });
      expect(calls).toBe(2);
      expect(okRes.provider).toBe('sarvam');
      expect(okRes.audioBase64).toBe('UklGRg==');
      expect(warnings.some((w) => w.includes('[SarvamTTS] HTTP 503') && w.includes('[REDACTED]'))).toBe(true);
      expect(warnings.every((w) => !w.includes('secret_sarvam_key_999'))).toBe(true);

      // Both attempts 503 without OpenAI key -> visible browser-fallback
      calls = 0;
      global.fetch = (async () => {
        calls++;
        return new Response('Service Temporarily Unavailable', { status: 503 });
      }) as typeof fetch;
      const ttsFail = new SarvamTTSService('secret_sarvam_key_999', undefined, 5);
      const fbRes = await ttsFail.synthesize({ text: 'Namaste', languageCode: 'hi-IN' });
      expect(calls).toBe(2);
      expect(fbRes.provider).toBe('browser-fallback');
      expect(fbRes.fallbackReason).toContain('HTTP 503');
    } finally {
      global.fetch = origFetch;
      console.warn = origWarn;
    }
  });

  it('15. resolvePrimaryDataStore retries with backoff on DB boot failure and /api/health exposes pool stats', async () => {
    const { resolvePrimaryDataStore } = await import('../src/db/store-factory.js');
    const origWarn = console.warn;
    const retryLogs: string[] = [];
    console.warn = (...args: any[]) => retryLogs.push(args.map((a) => String(a)).join(' '));
    try {
      const { store: retriedStore } = await resolvePrimaryDataStore({
        databaseUrl: 'postgresql://bolbahi:RetrySecret99@127.0.0.1:5999/bolbahi',
        maxRetries: 2,
        retryBaseDelayMs: 10
      });
      expect(retriedStore.isUnavailable).toBe(true);
      expect(retryLogs.some((l) => l.includes('attempt 1/2'))).toBe(true);
      expect(retryLogs.every((l) => !l.includes('RetrySecret99'))).toBe(true);
    } finally {
      console.warn = origWarn;
    }

    const fakePoolApp = createApp(
      {
        ...(store as any),
        saveSession: store.saveSession.bind(store),
        getSession: store.getSession.bind(store),
        listSessions: store.listSessions.bind(store),
        deleteSession: store.deleteSession.bind(store),
        saveRecords: store.saveRecords.bind(store),
        saveRecord: store.saveRecord.bind(store),
        getRecord: store.getRecord.bind(store),
        getRecordsBySession: store.getRecordsBySession.bind(store),
        listAllRecords: store.listAllRecords.bind(store),
        deleteRecordsBySession: store.deleteRecordsBySession.bind(store),
        saveMemoryItem: store.saveMemoryItem.bind(store),
        listMemoryItems: store.listMemoryItems.bind(store),
        deleteMemoryItem: store.deleteMemoryItem.bind(store),
        createWorker: store.createWorker.bind(store),
        getWorkerByPhone: store.getWorkerByPhone.bind(store),
        getWorkerById: store.getWorkerById.bind(store),
        saveFollowUp: store.saveFollowUp.bind(store),
        listFollowUps: store.listFollowUps.bind(store),
        completeFollowUp: store.completeFollowUp.bind(store),
        snoozeFollowUp: store.snoozeFollowUp.bind(store),
        logAudit: store.logAudit.bind(store),
        deleteAllData: store.deleteAllData.bind(store),
        isPostgres: true,
        getPoolStats: () => ({ totalCount: 3, idleCount: 3, waitingCount: 0 })
      },
      new MockSTTProvider()
    );
    const h = await request(fakePoolApp).get('/api/health');
    expect(h.status).toBe(200);
    expect(h.body.storage).toBe('postgres-pgvector');
    expect(h.body.pool).toEqual({ totalCount: 3, idleCount: 3, waitingCount: 0 });
  });

  it('16. runTranscriptPipeline deduplicates identical gestation duration mistakenly echoed into age for pregnant_woman', async () => {
    const { runTranscriptPipeline } = await import('../src/ai-pipeline.js');
    const fakeLlm = {
      getConfiguredProviders: () => [{ provider: 'gemini', model: 'test-model' }],
      complete: async () => ({
        provider: 'gemini',
        model: 'test-model',
        content: JSON.stringify({
          detectedLanguage: 'en',
          visitsCount: 1,
          candidates: [
            {
              beneficiaryName: 'Savita',
              nameQuote: 'Savita',
              beneficiaryType: 'pregnant_woman',
              typeQuote: 'pregnant',
              ageValue: 7,
              ageUnit: 'months',
              ageQuote: '7 months',
              gestationValue: 7,
              gestationUnit: 'months',
              gestationQuote: '7 months pregnant',
              villageOrLocation: 'Kalyanpur',
              locationQuote: 'Kalyanpur',
              sourceSpan: 'Savita, 7 months pregnant at Kalyanpur village'
            }
          ]
        })
      })
    } as any;

    const out = await runTranscriptPipeline({
      transcript: 'Savita, 7 months pregnant at Kalyanpur village',
      sessionId: 'sess_gest_dedupe',
      workerId: 'default',
      language: 'en',
      llmService: fakeLlm
    });

    expect(out.records).toHaveLength(1);
    expect(out.records[0].fields.gestation?.value).toEqual({ value: 7, unit: 'months', raw: '7 months pregnant' });
    expect(out.records[0].fields.age).toBeUndefined();
    expect(out.records[0].issues.some((i) => i.code === 'CONFLICTING_FIELDS')).toBe(false);
    expect(out.records[0].status).toBe('ready_for_confirmation');
  });

  it('19. Localized Register & Hisaab PDFs embed matching Noto Indic fonts across all 6 languages', async () => {
    const sampleRec: any = {
      id: 'rec_pdf_1',
      sessionId: 'sess_pdf_1',
      workerId: 'default',
      status: 'confirmed',
      createdAt: '2026-12-13T10:00:00.000Z',
      segmentTranscript: 'Sunita Devi Kalyanpur 7 months pregnant',
      fields: {
        name: { value: 'Sunita Devi', offsets: [0, 11], quote: 'Sunita Devi', certainty: 'explicit' },
        beneficiaryType: { value: 'pregnant_woman', offsets: [0, 0], quote: 'pregnant', certainty: 'explicit' },
        place: { value: 'Kalyanpur', offsets: [0, 0], quote: 'Kalyanpur', certainty: 'explicit' },
        gestation: { value: { value: 7, unit: 'months', raw: '7 months' }, offsets: [0, 0], quote: '7 months', certainty: 'explicit' },
        symptoms: [],
        vaccinationsGiven: [],
        vaccinationsPlanned: []
      },
      dangerFlags: [],
      issues: [],
      corrections: []
    };

    const expectedFontTags: Record<string, string> = {
      en: 'NotoSans',
      hi: 'NotoSansDevanagari',
      kn: 'NotoSansKannada',
      ta: 'NotoSansTamil',
      te: 'NotoSansTelugu',
      ml: 'NotoSansMalayalam'
    };

    for (const [lang, expectedFont] of Object.entries(expectedFontTags)) {
      const regPdf = await renderRegisterPdf({
        records: [sampleRec],
        view: 'all',
        generatedAtIso: '2026-12-13',
        lang
      });
      expect(regPdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(regPdf.toString('latin1')).toContain(expectedFont);

      const hisaabPdf = await renderHisaabPdf({
        date: '2026-12-13',
        summaryText: 'Test summary',
        visitsMentioned: 1,
        totalVisitEntries: 1,
        confirmedCount: 1,
        incompleteCount: 0,
        awaitingReviewCount: 0,
        pendingFollowUpsCount: 0,
        beneficiarySummaries: [{ name: 'Sunita Devi', status: 'confirmed', summary: 'Kalyanpur' }],
        hideNames: false,
        lang
      });
      expect(hisaabPdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(hisaabPdf.toString('latin1')).toContain(expectedFont);
    }
  });

  it('20. Localized CSV export & view-only translation route never overwrite stored records', async () => {
    const sessRes = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'en',
        transcript: 'Sunita Devi in Kalyanpur is 7 months pregnant.'
      });
    expect(sessRes.status).toBe(201);
    const recId = sessRes.body.records[0].id;
    const originalRecordBefore = await store.getRecord(recId);

    const csvRes = await request(app)
      .get('/api/export.csv?view=all&lang=kn')
      .set('x-bolbahi-access-code', accessCode);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['x-bolbahi-export-lang']).toBe('kn');
    expect(csvRes.headers['x-bolbahi-view-label']).toBe('All Records (Includes Drafts)');
    expect(csvRes.text).toContain('ಫಲಾನುಭವಿ ಹೆಸರು');

    const badTr = await request(app)
      .post('/api/records/translate')
      .set('x-bolbahi-access-code', accessCode)
      .send({ recordIds: [], targetLang: 'kn' });
    expect(badTr.status).toBe(400);

    // Ensure stored record in DB remains completely untouched regardless of translate calls
    await request(app)
      .post('/api/records/translate')
      .set('x-bolbahi-access-code', accessCode)
      .send({ recordIds: [recId], targetLang: 'kn' });
    const originalRecordAfter = await store.getRecord(recId);
    expect(originalRecordAfter).toEqual(originalRecordBefore);
  });
});
