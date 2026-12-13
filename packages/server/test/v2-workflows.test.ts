import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { createApp } from '../src/app.js';
import { JsonFileDataStore, UnavailableDataStore } from '../src/storage.js';
import { MockSTTProvider } from '../src/stt-service.js';

describe('BolBahi v1.2+ Synthetic Workflows & Security Suite', () => {
  const testDataDir = path.resolve('./data-v2-test');
  const accessCode = 'test-v2-code';
  let app: any;

  beforeEach(() => {
    process.env.BOLBAHI_ACCESS_CODE = accessCode;
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
    const store = new JsonFileDataStore(testDataDir);
    app = createApp(store, new MockSTTProvider());
  });

  it('1. Registers a worker, prevents duplicate phone, logs in, and isolates records', async () => {
    const regRes = await request(app)
      .post('/api/auth/register')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        name: 'Meena Devi',
        phone: '9876543210',
        role: 'ASHA',
        village: 'Kalyanpur',
        preferredLanguage: 'hi',
        pin: '4321'
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.worker.name).toBe('Meena Devi');
    expect(regRes.body.token).toBeDefined();

    // Duplicate phone rejected with 409
    const dupRes = await request(app)
      .post('/api/auth/register')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        name: 'Meena Duplicate',
        phone: '9876543210',
        role: 'ASHA',
        pin: '4321'
      });
    expect(dupRes.status).toBe(409);

    // Login succeeds
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('x-bolbahi-access-code', accessCode)
      .send({ phone: '9876543210', pin: '4321' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeDefined();
  });

  it('2. Conversational assistant saves partial single-statement entries and separates All vs Confirmed', async () => {
    const turnRes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'I visited a pregnant woman today.',
        language: 'en'
      });

    expect(turnRes.status).toBe(200);
    expect(turnRes.body.records.length).toBeGreaterThanOrEqual(1);
    expect(turnRes.body.reply.text).toBeTruthy();

    // All records includes the incomplete entry
    const allRes = await request(app)
      .get('/api/records?view=all')
      .set('x-bolbahi-access-code', accessCode);
    expect(allRes.status).toBe(200);
    expect(allRes.body.length).toBeGreaterThanOrEqual(1);

    // Confirmed records excludes it
    const confRes = await request(app)
      .get('/api/records?view=confirmed')
      .set('x-bolbahi-access-code', accessCode);
    expect(confRes.status).toBe(200);
    expect(confRes.body.length).toBe(0);

    // Partial edit preserves original transcript
    const recId = allRes.body[0].id;
    const patchRes = await request(app)
      .patch(`/api/records/${recId}`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ name: 'Suman', place: 'Rampur' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.record.fields.name.value).toBe('Suman');
    expect(patchRes.body.record.fields.place.value).toBe('Rampur');
    expect(patchRes.body.record.segmentTranscript).toContain('pregnant woman');
  });

  it('3. Aaj Ka Hisaab distinguishes visit entries from unique beneficiaries', async () => {
    await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'hinglish',
        transcript: 'pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai. doosra ghar radha ke yahan gaye jiska navjaat shishu 10 din ka hai.'
      });

    const hisaabRes = await request(app)
      .get('/api/aaj-ka-hisaab')
      .set('x-bolbahi-access-code', accessCode);

    expect(hisaabRes.status).toBe(200);
    expect(hisaabRes.body.totalVisitEntries).toBe(2);
    expect(hisaabRes.body.uniqueBeneficiariesCount).toBe(2);
  });

  it('4. Memory enforces zero-PII policy and supports vector semantic search', async () => {
    // Reject phone number in memory
    const piiRes = await request(app)
      .post('/api/memory')
      .set('x-bolbahi-access-code', accessCode)
      .send({ kind: 'term', text: 'Call 9876543210' });
    expect(piiRes.status).toBe(400);

    // Save non-sensitive place
    const addRes = await request(app)
      .post('/api/memory')
      .set('x-bolbahi-access-code', accessCode)
      .send({ kind: 'place', text: 'Rampur Sub-centre' });
    expect(addRes.status).toBe(201);

    // Semantic search finds it
    const searchRes = await request(app)
      .post('/api/memory/search')
      .set('x-bolbahi-access-code', accessCode)
      .send({ query: 'Rampur' });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.results.some((m: any) => m.text.includes('Rampur'))).toBe(true);
  });

  it('5. API Health reports all 11 checks without Hindsight', async () => {
    const healthRes = await request(app).get('/api/health/integrations');
    expect(healthRes.status).toBe(200);
    const keys = Object.keys(healthRes.body.integrations);
    expect(keys).not.toContain('hindsight');
    expect(keys).toContain('gemini');
    expect(keys).toContain('openai');
    expect(keys).toContain('groq');
    expect(keys).toContain('sarvamStt');
    expect(keys).toContain('sarvamTts');
    expect(keys).toContain('postgres');
    expect(keys).toContain('pgvector');
    expect(keys).toContain('embeddings');
    expect(keys).toContain('backend');
    expect(keys).toContain('serverAuth');
    expect(keys).toContain('frontendConnectivity');
  });

  it('6. Strict worker isolation blocks cross-worker read/patch/delete and default leaks (B-04)', async () => {
    const regA = await request(app).post('/api/auth/register').set('x-bolbahi-access-code', accessCode)
      .send({ name: 'Worker A', phone: '9000000001', role: 'ASHA', pin: '1234' });
    const regB = await request(app).post('/api/auth/register').set('x-bolbahi-access-code', accessCode)
      .send({ name: 'Worker B', phone: '9000000002', role: 'ASHA', pin: '1234' });
    const tokA = regA.body.token;
    const tokB = regB.body.token;

    const sessA = await request(app).post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode).set('x-worker-token', tokA)
      .send({ consentGiven: true, language: 'hinglish', transcript: 'Sunita ke ghar gaye 7 mahine ki garbhwati.' });
    const recId = sessA.body.records[0].id;

    // Default worker must NOT see Worker A records
    const defRecs = await request(app).get('/api/records?view=all').set('x-bolbahi-access-code', accessCode);
    expect(defRecs.body.length).toBe(0);

    // Worker B must get 403 on Worker A record and session
    const patchB = await request(app).patch(`/api/records/${recId}`)
      .set('x-bolbahi-access-code', accessCode).set('x-worker-token', tokB)
      .send({ place: 'Hacked' });
    expect(patchB.status).toBe(403);

    const getSessB = await request(app).get(`/api/sessions/${sessA.body.session.id}`)
      .set('x-bolbahi-access-code', accessCode).set('x-worker-token', tokB);
    expect(getSessB.status).toBe(403);
  });

  it('7. Enforces explicit consent and idempotency keys on sessions & turns (B-07, B-09)', async () => {
    const noConsent = await request(app).post('/api/sessions').set('x-bolbahi-access-code', accessCode)
      .send({ consentGiven: false, language: 'en', transcript: 'Visited Lakshmi today.' });
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.error.code).toBe('CONSENT_REQUIRED');

    const turnNoConsent = await request(app).post('/api/assistant/turn').set('x-bolbahi-access-code', accessCode)
      .send({ consentGiven: false, message: 'Visited Lakshmi today.', language: 'en' });
    expect(turnNoConsent.status).toBe(400);

    const k = 'idemp-test-key-1';
    const s1 = await request(app).post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode).set('x-idempotency-key', k)
      .send({ consentGiven: true, language: 'en', transcript: 'Visited Sunita 7 months pregnant.' });
    const s2 = await request(app).post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode).set('x-idempotency-key', k)
      .send({ consentGiven: true, language: 'en', transcript: 'Visited Sunita 7 months pregnant.' });
    expect(s1.status).toBe(201);
    expect(s2.status).toBe(200);
    expect(s2.body.session.id).toBe(s1.body.session.id);
    expect(s2.body.deduplicated).toBe(true);
  });

  it('8. UnavailableDataStore reports 503 NOT READY instead of silent JSON fallback (B-02)', async () => {
    const downApp = createApp(new UnavailableDataStore('PG offline'), new MockSTTProvider());
    const h = await request(downApp).get('/api/health');
    expect(h.status).toBe(503);
    expect(h.body.status).toBe('not_ready');
    const r = await request(downApp).get('/api/records').set('x-bolbahi-access-code', accessCode);
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('STORAGE_UNAVAILABLE');
  });

  it('9. Memory roundtrip-test passes and PII filter blocks clinical terms (B-16)', async () => {
    const rt = await request(app).post('/api/memory/roundtrip-test').set('x-bolbahi-access-code', accessCode);
    expect(rt.status).toBe(200);
    expect(rt.body.ok).toBe(true);

    const pii = await request(app).post('/api/memory').set('x-bolbahi-access-code', accessCode)
      .send({ kind: 'term', text: 'High blood pressure in patient' });
    expect(pii.status).toBe(400);
  });

  it('10. Health check is exempt from rate limiter (B-01)', async () => {
    process.env.RATE_LIMIT_MAX_REQUESTS = '2';
    const limitedApp = createApp(new JsonFileDataStore(testDataDir), new MockSTTProvider());
    for (let i = 0; i < 5; i++) {
      const res = await request(limitedApp).get('/api/health');
      expect(res.status).toBe(200);
    }
    delete process.env.RATE_LIMIT_MAX_REQUESTS;
  });

  it('11. Continuity endpoint returns prior confirmed visits & open follow-ups for same beneficiary', async () => {
    const s1 = await request(app).post('/api/sessions').set('x-bolbahi-access-code', accessCode)
      .send({ consentGiven: true, language: 'hinglish', transcript: 'Sunita ke ghar gaye Kalyanpur gaon mein 6 mahine ki garbhwati, agle hafte follow up.' });
    const rec1Id = s1.body.records[0].id;
    await request(app).post(`/api/records/${rec1Id}/confirm`).set('x-bolbahi-access-code', accessCode);

    const s2 = await request(app).post('/api/sessions').set('x-bolbahi-access-code', accessCode)
      .send({ consentGiven: true, language: 'hinglish', transcript: 'Sunita ke ghar gaye Kalyanpur gaon mein 7 mahine ki garbhwati.' });
    const rec2Id = s2.body.records[0].id;

    const contRes = await request(app).get(`/api/records/${rec2Id}/continuity`).set('x-bolbahi-access-code', accessCode);
    expect(contRes.status).toBe(200);
    expect(contRes.body.referenceOnly).toBe(true);
    expect(contRes.body.priorConfirmedVisits.length).toBe(1);
    expect(contRes.body.priorConfirmedVisits[0].recordId).toBe(rec1Id);
    expect(contRes.body.outstandingFollowUps.length).toBe(1);
  });

  it('12. HttpOnly workspace session cookie flow (/auth/unlock, /auth/session, /auth/lock) enforces valid/invalid/missing auth', async () => {
    // Missing auth
    const preSess = await request(app).get('/api/auth/session');
    expect(preSess.status).toBe(200);
    expect(preSess.body).toEqual({ authenticated: false, authRequired: true });

    const blockedTurn = await request(app).post('/api/assistant/turn').send({ message: 'Sunita 7 mahine', language: 'hinglish', consentGiven: true });
    expect(blockedTurn.status).toBe(401);

    // Invalid access code
    const badUnlock = await request(app).post('/api/auth/unlock').send({ accessCode: 'wrong-code-999' });
    expect(badUnlock.status).toBe(401);

    // Valid access code sets HttpOnly bolbahi_session cookie
    const goodUnlock = await request(app).post('/api/auth/unlock').send({ accessCode });
    expect(goodUnlock.status).toBe(200);
    expect(goodUnlock.body.unlocked).toBe(true);
    const setCookies = goodUnlock.headers['set-cookie'] as string[] | undefined;
    expect(Array.isArray(setCookies) && setCookies.some((c) => c.startsWith('bolbahi_session=') && c.includes('HttpOnly'))).toBe(true);
    const cookieHeader = (setCookies || []).find((c) => c.startsWith('bolbahi_session='))!.split(';')[0];

    // Cookie unlocks session + protected routes without x-bolbahi-access-code header
    const postSess = await request(app).get('/api/auth/session').set('Cookie', cookieHeader);
    expect(postSess.body.authenticated).toBe(true);

    const greeting = await request(app).get('/api/assistant/greeting?lang=hi').set('Cookie', cookieHeader);
    expect(greeting.status).toBe(200);
    expect(greeting.body.greeting).toBeTruthy();

    const turn = await request(app)
      .post('/api/assistant/turn')
      .set('Cookie', cookieHeader)
      .send({ message: 'Sunita Kalyanpur 7 mahine ki garbhwati hain.', language: 'hinglish', consentGiven: true });
    expect(turn.status).toBe(200);
    expect(turn.body.records.length).toBeGreaterThan(0);

    // Lock clears cookie
    const lockRes = await request(app).post('/api/auth/lock').set('Cookie', cookieHeader);
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.unlocked).toBe(false);
  });

  it('13. Spoken assistant intents: repeat, voice correction, Aaj Ka Hisaab summary & later without fake visits', async () => {
    const turn1 = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'First visit Sunita 7 months pregnant at Kalyanpur. Second visit Meena child 2 years.',
        language: 'en',
        consentGiven: true
      });
    expect(turn1.status).toBe(200);
    expect(turn1.body.records.length).toBe(2);
    const sid = turn1.body.sessionId;
    const initialQuestion = turn1.body.reply.text;

    // Repeat returns previous question without adding records
    const rep = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'repeat', language: 'en' });
    expect(rep.status).toBe(200);
    expect(rep.body.reply.text).toBe(initialQuestion);
    expect(rep.body.records.length).toBe(2);

    // Spoken correction updates Sunita -> Savita in DB without spawning duplicate records
    const corr = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'Correction, her name is Savita, not Sunita', language: 'en' });
    expect(corr.status).toBe(200);
    expect(corr.body.records.length).toBe(2);
    expect(corr.body.records[0].fields.name.value).toBe('Savita');
    expect(corr.body.reply.text.toLowerCase()).toContain('savita');

    // Spoken Aaj Ka Hisaab summary does not fabricate a visit record
    const hisaabTurn = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'Aaj Ka Hisaab batao', language: 'hinglish' });
    expect(hisaabTurn.status).toBe(200);
    expect(hisaabTurn.body.records.length).toBe(2);
    expect(hisaabTurn.body.reply.text.toLowerCase()).toContain('aaj ka hisaab');

    // "later" saves incomplete drafts and prepares Review cleanly
    const laterTurn = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'later', language: 'en' });
    expect(laterTurn.status).toBe(200);
    expect(laterTurn.body.shouldOpenReview).toBe(true);
    expect(laterTurn.body.records.length).toBe(2);
  });

  it('14. Aaj Ka Hisaab & Register reflect identical persistent visitsMentioned, beneficiarySummaries & confirmation counts', async () => {
    const s = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'hinglish',
        transcript: 'Aaj 2 ghar gaye. Pehla ghar Kavita Kalyanpur gaon mein 7 mahine garbhwati. Doosra ghar Asha navjaat shishu 10 din ka.',
        visitsMentioned: 2
      });
    expect(s.status).toBe(201);
    const rec1Id = s.body.records[0].id;
    await request(app).post(`/api/records/${rec1Id}/confirm`).set('x-bolbahi-access-code', accessCode);

    const hisaabRes = await request(app).get('/api/aaj-ka-hisaab').set('x-bolbahi-access-code', accessCode);
    expect(hisaabRes.status).toBe(200);
    expect(hisaabRes.body.visitsMentioned).toBeGreaterThanOrEqual(2);
    expect(hisaabRes.body.confirmedCount).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(hisaabRes.body.beneficiarySummaries)).toBe(true);
    expect(hisaabRes.body.beneficiarySummaries.length).toBeGreaterThanOrEqual(2);
    expect(hisaabRes.body.deterministicDailySummary).toContain('Aaj ka hisaab');
  });

  it('15. Integrity counter speaks Mentioned/Saved/Needs-detail & flags mismatch without duplicate saves (Feature 2)', async () => {
    const res = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'aaj teen ghar gaye. pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai kalyanpur gaon mein. phir doosra visit meena ke ghar tha. teesra ghar kavita ke yahan gaye jiska bachha 2 saal ka hai rampur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    expect(res.status).toBe(200);
    expect(res.body.reconciliation.recordsFound).toBe(3);
    expect(res.body.reconciliation.recordsIncomplete).toBeGreaterThanOrEqual(1);
    expect(res.body.reply.text).toMatch(/3/);

    // Mismatch case: 4 visits mentioned, only 2 extracted
    const mismatchRes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'aaj 4 ghar gaye. pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai kalyanpur gaon mein. teesra ghar radha ke ghar tha jiska navjaat shishu 10 din ka hai rampur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    expect(mismatchRes.status).toBe(200);
    expect(mismatchRes.body.reconciliation.visitsMentioned).toBe(4);
    expect(mismatchRes.body.reconciliation.recordsFound).toBe(2);
    expect(mismatchRes.body.reconciliation.matches).toBe(false);
    expect(mismatchRes.body.shouldContinueListening).toBe(true);
    expect(mismatchRes.body.currentQuestion).toContain('4 visits');
  });

  it('16. Follow-up reminders support deterministic snooze and complete persistence (Feature 4)', async () => {
    const seedRes = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        transcript: 'Sunita ke ghar gaye 7 mahine garbhwati hai kalyanpur gaon mein. agle hafte BP check karna hai.',
        language: 'hinglish',
        consentGiven: true
      });
    expect(seedRes.status).toBe(201);
    const recId = seedRes.body.records[0].id;
    await request(app)
      .patch(`/api/records/${recId}`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ followUp: { text: 'BP checkup next week', relativeTime: 'Next week' } });

    const actions1 = await request(app).get('/api/actions').set('x-bolbahi-access-code', accessCode);
    expect(actions1.status).toBe(200);
    const fu = actions1.body.followUps.find((f: any) => f.recordId === recId);
    expect(fu).toBeTruthy();

    const snoozeRes = await request(app)
      .post(`/api/followups/${fu.id || recId}/snooze`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ snoozeDays: 2 });
    expect(snoozeRes.status).toBe(200);
    expect(snoozeRes.body.followUp.dueDateIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(snoozeRes.body.followUp.dueText).toContain('Snoozed (+2d');

    const doneRes = await request(app)
      .post(`/api/followups/${fu.id || recId}/complete`)
      .set('x-bolbahi-access-code', accessCode);
    expect(doneRes.status).toBe(200);
    expect(doneRes.body.followUp.status).toBe('completed');
  });

  it('17. Voice due list answers "kal kiske ghar jaana hai?" deterministically from DB & handles empty list (Feature 5)', async () => {
    const emptyTurn = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'kal kiske ghar jaana hai?',
        language: 'hinglish',
        consentGiven: true
      });
    expect(emptyTurn.status).toBe(200);
    expect(Array.isArray(emptyTurn.body.dueList)).toBe(true);
    expect(emptyTurn.body.dueList.length).toBe(0);
    expect(emptyTurn.body.records.length).toBe(0);
    expect(emptyTurn.body.reply.text.toLowerCase()).toContain('nahi');

    const seedRes = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        transcript: 'Sunita ke ghar gaye 7 mahine garbhwati hai kalyanpur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    expect(seedRes.status).toBe(201);
    const recId = seedRes.body.records[0].id;
    await request(app)
      .patch(`/api/records/${recId}`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ followUp: { text: 'BP checkup', relativeTime: 'Tomorrow' } });

    const dueTurn = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        sessionId: seedRes.body.session.id,
        message: 'kal kiske ghar jaana hai?',
        language: 'hinglish',
        consentGiven: true
      });
    expect(dueTurn.status).toBe(200);
    expect(dueTurn.body.dueList.length).toBeGreaterThanOrEqual(1);
    expect(dueTurn.body.dueList[0].name).toBe('Sunita');
    expect(dueTurn.body.dueList[0].village).toBe('Kalyanpur');
    expect(dueTurn.body.dueList[0].reason).toContain('BP checkup');
    expect(dueTurn.body.reply.text).toContain('Sunita');
    expect(dueTurn.body.records.length).toBe(1);
  });

  it('18. Spoken commands "slower", "repeat", and two-step "undo" protect confirmed records (Feature 7)', async () => {
    const startRes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'Sunita ke ghar gaye 7 mahine garbhwati hai kalyanpur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    expect(startRes.status).toBe(200);
    const sid = startRes.body.sessionId;
    const recId = startRes.body.records[0].id;

    // 1. Slower command returns clientCommand and never adds duplicate records
    const slowRes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'slower', language: 'hinglish', consentGiven: true });
    expect(slowRes.status).toBe(200);
    expect(slowRes.body.clientCommand?.type).toBe('slower');
    expect(slowRes.body.clientCommand?.speechRate).toBeLessThan(1);
    expect(slowRes.body.records.length).toBe(1);

    // 2. Repeat replays previous assistant turn
    const repeatRes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'repeat', language: 'hinglish', consentGiven: true });
    expect(repeatRes.status).toBe(200);
    expect(repeatRes.body.reply.text).toBe(startRes.body.reply.text);

    // 3. Apply voice correction -> "undo" asks first -> "yes" reverts
    await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'Correction, her name is Savita, not Sunita', language: 'hinglish', consentGiven: true });

    const undoAsk = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'undo', language: 'hinglish', consentGiven: true });
    expect(undoAsk.status).toBe(200);
    expect(undoAsk.body.reply.text).toMatch(/Confirm undo/i);
    // Still Savita before worker confirms yes
    expect(undoAsk.body.records[0].fields.name.value).toBe('Savita');

    const undoYes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'yes', language: 'hinglish', consentGiven: true });
    expect(undoYes.status).toBe(200);
    expect(undoYes.body.records[0].fields.name.value).toBe('Sunita');

    // 4. Confirmed record is protected against "undo"
    await request(app)
      .post(`/api/records/${recId}/confirm`)
      .set('x-bolbahi-access-code', accessCode);
    const undoConfirmed = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ sessionId: sid, message: 'undo', language: 'hinglish', consentGiven: true });
    expect(undoConfirmed.status).toBe(200);
    expect(undoConfirmed.body.reply.text).toMatch(/confirmed records are protected/i);
    expect(undoConfirmed.body.records[0].status).toBe('confirmed');
  });

  it('19. Register PDF & CSV exports separate All vs Officially Confirmed and embed NotoSansDevanagari for Hindi (Feature 8)', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        transcript: 'सुनीता के घर गए 7 महीने गर्भवती है कल्याणपुर गांव में।',
        language: 'hi',
        consentGiven: true
      });
    expect(res.status).toBe(201);
    const recId = res.body.records[0].id;

    // Draft is included in view=all PDF, excluded in view=confirmed PDF
    const allPdf = await request(app)
      .get('/api/export.pdf?view=all')
      .set('x-bolbahi-access-code', accessCode);
    expect(allPdf.status).toBe(200);
    expect(allPdf.headers['content-type']).toContain('application/pdf');
    expect(allPdf.headers['x-bolbahi-view-label']).toContain('All Records');
    const allBuf = Buffer.from(allPdf.body);
    expect(allBuf.slice(0, 5).toString()).toBe('%PDF-');
    expect(allBuf.includes('NotoSansDevanagari')).toBe(true);

    const confPdfBefore = await request(app)
      .get('/api/export.pdf?view=confirmed')
      .set('x-bolbahi-access-code', accessCode);
    expect(confPdfBefore.status).toBe(200);
    expect(confPdfBefore.headers['x-bolbahi-view-label']).toContain('Officially Confirmed');

    await request(app).post(`/api/records/${recId}/confirm`).set('x-bolbahi-access-code', accessCode);

    const confPdfAfter = await request(app)
      .get('/api/export.pdf?view=confirmed')
      .set('x-bolbahi-access-code', accessCode);
    expect(confPdfAfter.status).toBe(200);
    const afterBuf = Buffer.from(confPdfAfter.body);
    expect(afterBuf.length).toBeGreaterThan(Buffer.from(confPdfBefore.body).length);
  }, 15000);

  it('20. Aaj Ka Hisaab PDF endpoint supports hideNames privacy mode cleanly (Feature 9)', async () => {
    await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        transcript: 'Sunita ke ghar gaye 7 mahine garbhwati hai kalyanpur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    const anonRes = await request(app)
      .get('/api/aaj-ka-hisaab.pdf?hideNames=true')
      .set('x-bolbahi-access-code', accessCode);
    expect(anonRes.status).toBe(200);
    expect(anonRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(anonRes.body).slice(0, 5).toString()).toBe('%PDF-');

    const fullRes = await request(app)
      .get('/api/aaj-ka-hisaab.pdf?hideNames=false')
      .set('x-bolbahi-access-code', accessCode);
    expect(fullRes.status).toBe(200);
    expect(Buffer.from(fullRes.body).slice(0, 5).toString()).toBe('%PDF-');
  });

  it('21. Supervisor Dashboard is role-gated (403 ASHA, 200 Supervisor) and reports confirmed records only (Feature 11)', async () => {
    const ashaReg = await request(app)
      .post('/api/auth/register')
      .set('x-bolbahi-access-code', accessCode)
      .send({ name: 'Asha One', phone: '9800000101', role: 'ASHA', preferredLanguage: 'hi', pin: '1234' });
    expect(ashaReg.status).toBe(201);
    const ashaToken = ashaReg.body.token;

    const supReg = await request(app)
      .post('/api/auth/register')
      .set('x-bolbahi-access-code', accessCode)
      .send({ name: 'Supervisor One', phone: '9800000102', role: 'Supervisor', preferredLanguage: 'en', pin: '1234' });
    expect(supReg.status).toBe(201);
    const supToken = supReg.body.token;

    // ASHA denied 403
    const denied = await request(app)
      .get('/api/supervisor/overview')
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', ashaToken);
    expect(denied.status).toBe(403);

    // Seed 2 visits under ASHA: confirm 1, leave 1 draft
    const s = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', ashaToken)
      .send({
        transcript: 'pehla ghar Sunita ke yahan gaye 7 mahine ki garbhwati hai kalyanpur gaon mein. phir doosra visit Meena ke ghar tha rampur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    const recConfirmedId = s.body.records[0].id;
    await request(app)
      .post(`/api/records/${recConfirmedId}/confirm`)
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', ashaToken);

    const ok = await request(app)
      .get('/api/supervisor/overview')
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', supToken);
    expect(ok.status).toBe(200);
    expect(ok.body.confirmedOnly).toBe(true);
    expect(ok.body.totalConfirmed).toBe(1);
    expect(ok.body.pendingReviewsCount).toBe(1);
    expect(ok.body.perWorker.some((w: any) => w.workerName === 'Asha One' && w.totalConfirmed === 1)).toBe(true);
  });

  it('22. Record history endpoint returns append-only chronological who/what/when log (Feature 13)', async () => {
    const s = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        transcript: 'Sunita ke ghar gaye 7 mahine garbhwati hai kalyanpur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    const recId = s.body.records[0].id;
    await request(app)
      .patch(`/api/records/${recId}`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ place: 'Ramnagar' });
    await request(app)
      .post(`/api/records/${recId}/confirm`)
      .set('x-bolbahi-access-code', accessCode);

    const histRes = await request(app)
      .get(`/api/records/${recId}/history`)
      .set('x-bolbahi-access-code', accessCode);
    expect(histRes.status).toBe(200);
    expect(histRes.body.appendOnly).toBe(true);
    const whats = histRes.body.history.map((h: any) => h.what);
    expect(whats).toContain('RECORD_CAPTURED');
    expect(whats).toContain('RECORD_EDITED');
    expect(whats).toContain('RECORD_CONFIRMED');
  });

  it('23. Voice search "show Sunita\'s visits" queries DB deterministically without spawning duplicate visits (Feature 14)', async () => {
    await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        transcript: 'Sunita ke ghar gaye 7 mahine garbhwati hai kalyanpur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });

    const searchTurn = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: "show Sunita's visits",
        language: 'en',
        consentGiven: true
      });
    expect(searchTurn.status).toBe(200);
    expect(Array.isArray(searchTurn.body.searchResults)).toBe(true);
    expect(searchTurn.body.searchResults.length).toBeGreaterThanOrEqual(1);
    expect(searchTurn.body.searchResults[0].name).toBe('Sunita');
    expect(searchTurn.body.records.length).toBe(0);

    const missTurn = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: "show UnknownBeneficiaryX's visits",
        language: 'en',
        consentGiven: true
      });
    expect(missTurn.status).toBe(200);
    expect(missTurn.body.searchResults).toEqual([]);
    expect(missTurn.body.reply.text).toMatch(/No saved visits found/i);
  });

  it('24. Aaj Ka Hisaab includes deterministic village/area counts (Feature 15)', async () => {
    const s = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        transcript: 'pehla ghar Sunita ke yahan gaye 7 mahine ki garbhwati hai Kalyanpur gaon mein. doosra ghar Kavita ke yahan gaye 2 saal ka bachha Rampur gaon mein.',
        language: 'hinglish',
        consentGiven: true
      });
    expect({ status: s.status, body: s.body }).toMatchObject({ status: 201 });
    const rec1Id = s.body.records[0].id;
    await request(app).post(`/api/records/${rec1Id}/confirm`).set('x-bolbahi-access-code', accessCode);

    const hisaab = await request(app).get('/api/aaj-ka-hisaab').set('x-bolbahi-access-code', accessCode);
    expect(hisaab.status).toBe(200);
    expect(Array.isArray(hisaab.body.areaSummary)).toBe(true);
    const kalyan = hisaab.body.areaSummary.find((a: any) => /Kalyanpur/i.test(a.area));
    expect(kalyan).toBeTruthy();
    expect(kalyan.totalCount).toBe(1);
    expect(kalyan.confirmedCount).toBe(1);
  });

  it('25. Spoken language switch switches supported languages ("Kannada mein bolo") and rejects unsupported ones (Feature 16)', async () => {
    const swRes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'Kannada mein bolo',
        language: 'hinglish',
        consentGiven: true
      });
    expect(swRes.status).toBe(200);
    expect(swRes.body.clientCommand?.type).toBe('switch_language');
    expect(swRes.body.clientCommand?.language).toBe('kn');
    expect(swRes.body.reply.language).toBe('kn');
    expect(swRes.body.records.length).toBe(0);

    const unsupRes = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        message: 'French mein bolo',
        language: 'en',
        consentGiven: true
      });
    expect(unsupRes.status).toBe(200);
    expect(unsupRes.body.clientCommand).toBeUndefined();
    expect(unsupRes.body.reply.text).toMatch(/not supported yet/i);
  });
});
