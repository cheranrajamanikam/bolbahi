import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { createApp } from '../src/app.js';
import { JsonFileDataStore } from '../src/storage.js';
import { MockSTTProvider } from '../src/stt-service.js';

describe('Mandatory End-to-End Scenarios (Cases A–G)', () => {
  const dataDir = path.resolve('./data-ag-test');
  const accessCode = 'bolbahi-ag-test';
  let app: any;

  beforeEach(() => {
    process.env.BOLBAHI_ACCESS_CODE = accessCode;
    // Ensure deterministic rules path during offline unit/e2e suite
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GROQ_API_KEY;
    if (fs.existsSync(dataDir)) {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
    const store = new JsonFileDataStore(dataDir);
    app = createApp(store, new MockSTTProvider());
  });

  it('Case A (Basic visit): "I visited Lakshmi today. She is pregnant." creates partial record with missing fields flagged', async () => {
    const res = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ message: 'I visited Lakshmi today. She is pregnant.', language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.records.length).toBe(1);
    const rec = res.body.records[0];
    expect(rec.fields.name?.value).toBe('Lakshmi');
    expect(rec.fields.beneficiaryType?.value).toBe('pregnant_woman');
    expect(rec.status).toBe('incomplete');
    expect(rec.issues.some((i: any) => i.field === 'gestation')).toBe(true);
    expect(rec.issues.some((i: any) => i.field === 'place')).toBe(true);

    // Appears in All Records
    const allRes = await request(app)
      .get('/api/records?view=all')
      .set('x-bolbahi-access-code', accessCode);
    expect(allRes.status).toBe(200);
    expect(allRes.body.some((r: any) => r.fields.name?.value === 'Lakshmi')).toBe(true);
  });

  it('Case B (Complete entry): extracts, confirms, and updates Register & Aaj Ka Hisaab', async () => {
    const turnRes = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'hinglish',
        transcript: 'Main Sunita se mili Kalyanpur gaon mein. Woh 7 mahine ki garbhwati hain. IFA diya aur agle hafte follow up hai.'
      });

    expect(turnRes.status).toBe(201);
    const rec = turnRes.body.records[0];
    expect(rec.fields.name?.value).toBe('Sunita');
    expect(rec.fields.place?.value).toBe('Kalyanpur');
    expect(rec.fields.gestation?.value.value).toBe(7);
    expect(rec.fields.followUp).toBeDefined();

    // Confirm
    const confRes = await request(app)
      .post(`/api/records/${rec.id}/confirm`)
      .set('x-bolbahi-access-code', accessCode);
    expect(confRes.status).toBe(200);
    expect(confRes.body.record.status).toBe('confirmed');

    // Register confirmed view & Aaj Ka Hisaab updated
    const regRes = await request(app)
      .get('/api/records?view=confirmed')
      .set('x-bolbahi-access-code', accessCode);
    expect(regRes.body.length).toBe(1);

    const hisaabRes = await request(app)
      .get('/api/aaj-ka-hisaab')
      .set('x-bolbahi-access-code', accessCode);
    expect(hisaabRes.body.confirmedCount).toBe(1);
    expect(hisaabRes.body.uniqueBeneficiariesCount).toBe(1);
  });

  it('Case C (Multiple beneficiaries): two people in one conversation produce two separate evidence-linked records', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'hinglish',
        transcript: 'pehla ghar Sunita ke yahan gaye jo 6 mahine ki garbhwati hai. doosra ghar Radha ke yahan gaye jiska navjaat shishu 10 din ka hai.'
      });

    expect(res.status).toBe(201);
    expect(res.body.records.length).toBe(2);
    expect(res.body.records[0].fields.name?.value).toBe('Sunita');
    expect(res.body.records[1].fields.name?.value).toBe('Radha');
    expect(res.body.records[0].segmentTranscript).not.toContain('Radha');
    expect(res.body.records[1].segmentTranscript).not.toContain('Sunita');
  });

  it('Case D (Missing information): retained and completable later via PATCH', async () => {
    const res = await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ message: 'Meena ke ghar ANC visit ke liye gaye.', language: 'hinglish' });

    const rec = res.body.records[0];
    expect(rec.fields.name?.value).toBe('Meena');
    expect(rec.status).toBe('incomplete');

    const patchRes = await request(app)
      .patch(`/api/records/${rec.id}`)
      .set('x-bolbahi-access-code', accessCode)
      .send({
        beneficiaryType: 'pregnant_woman',
        gestation: { value: 5, unit: 'months', raw: '5 months' },
        place: 'Rampur'
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.record.fields.place.value).toBe('Rampur');
    expect(patchRes.body.record.segmentTranscript).toContain('Meena');
  });

  it('Case E (Voice & Greeting): multilingual greetings across all 7 languages + TTS fallback', async () => {
    for (const lang of ['hi', 'hinglish', 'en', 'kn', 'ta', 'te', 'ml']) {
      const gRes = await request(app)
        .get(`/api/assistant/greeting?lang=${lang}`)
        .set('x-bolbahi-access-code', accessCode);
      expect(gRes.status).toBe(200);
      expect(gRes.body.greeting.length).toBeGreaterThan(10);
    }

    const ttsRes = await request(app)
      .post('/api/tts')
      .set('x-bolbahi-access-code', accessCode)
      .send({ text: 'Namaste', languageCode: 'hi-IN' });
    expect(ttsRes.status).toBe(200);
    expect(['sarvam', 'openai', 'browser-fallback']).toContain(ttsRes.body.provider);
  });

  it('Case F (Persistence): survives worker login/logout and simulated backend restart', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .set('x-bolbahi-access-code', accessCode)
      .send({ name: 'Kavita', phone: '9988776655', role: 'ASHA', pin: '1234' });
    const token = reg.body.token;

    await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', token)
      .send({ message: 'I visited Lakshmi today. She is pregnant.', language: 'en' });

    await request(app)
      .post('/api/memory')
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', token)
      .send({ kind: 'place', text: 'Kalyanpur Sub-centre' });

    // Simulate backend restart by creating a fresh store & app instance on same dataDir
    const restartedStore = new JsonFileDataStore(dataDir);
    const restartedApp = createApp(restartedStore, new MockSTTProvider());

    const loginRes = await request(restartedApp)
      .post('/api/auth/login')
      .set('x-bolbahi-access-code', accessCode)
      .send({ phone: '9988776655', pin: '1234' });
    expect(loginRes.status).toBe(200);

    const recsRes = await request(restartedApp)
      .get('/api/records?view=all')
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', loginRes.body.token);
    expect(recsRes.body.length).toBe(1);
    expect(recsRes.body[0].fields.name.value).toBe('Lakshmi');

    const memRes = await request(restartedApp)
      .post('/api/memory/search')
      .set('x-bolbahi-access-code', accessCode)
      .set('x-worker-token', loginRes.body.token)
      .send({ query: 'Kalyanpur' });
    expect(memRes.body.results.some((m: any) => m.text.includes('Kalyanpur'))).toBe(true);
  });

  it('Case G (Aaj Ka Hisaab): avoids double-counting unique beneficiaries across multiple visits', async () => {
    await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ message: 'Lakshmi ke ghar gaye jo 7 mahine ki garbhwati hai. agle hafte follow up.', language: 'hinglish' });

    await request(app)
      .post('/api/assistant/turn')
      .set('x-bolbahi-access-code', accessCode)
      .send({ message: 'Lakshmi ke ghar dobara gaye IFA dene.', language: 'hinglish' });

    const hisaabRes = await request(app)
      .get('/api/aaj-ka-hisaab')
      .set('x-bolbahi-access-code', accessCode);

    expect(hisaabRes.status).toBe(200);
    expect(hisaabRes.body.totalVisitEntries).toBe(2);
    expect(hisaabRes.body.uniqueBeneficiariesCount).toBe(1);
  });
});
