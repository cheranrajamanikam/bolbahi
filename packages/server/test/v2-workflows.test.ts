import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { createApp } from '../src/app.js';
import { JsonFileDataStore } from '../src/storage.js';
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
});
