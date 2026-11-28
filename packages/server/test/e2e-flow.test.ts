import { describe, it, expect } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { createApp } from '../src/app.js';
import { JsonFileDataStore } from '../src/storage.js';
import { MockSTTProvider } from '../src/stt-service.js';

describe('End-to-End User Journey: Bolbahi Full Flow', () => {
  const testDataDir = path.resolve('./data-e2e-test');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  const store = new JsonFileDataStore(testDataDir);
  const mockSTT = new MockSTTProvider();
  const accessCode = 'bolbahi-e2e';
  process.env.BOLBAHI_ACCESS_CODE = accessCode;

  const app = createApp(store, mockSTT);

  it('executes full debrief -> exceptions-first review -> correction -> confirm -> day-close summary -> CSV export flow', async () => {
    // 1. Worker speaks or types a 3-visit debrief
    const transcript = 'aaj teen ghar gaye. pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai, bukhar nahi hai par tez sar dard hai. phir doosra visit radha ke ghar tha jiska navjaat shishu 14 din ka hai, doodh nahi pi raha. teesra ghar kavita ke yahan gaye jiska bachha 2 saal ka hai.';

    const sessionRes = await request(app)
      .post('/api/sessions')
      .set('x-bolbahi-access-code', accessCode)
      .send({
        consentGiven: true,
        language: 'hinglish',
        transcript
      });

    expect(sessionRes.status).toBe(201);
    const { session, records, reconciliation, summary } = sessionRes.body;

    expect(records.length).toBe(3);
    expect(reconciliation.visitsMentioned).toBe(3);
    expect(reconciliation.recordsFound).toBe(3);
    expect(reconciliation.matches).toBe(true);

    // 2. Verify Negation: "bukhar nahi hai" must NOT create fever symptom
    const sunitaRec = records[0];
    expect(sunitaRec.fields.symptoms.some((s: any) => s.value.includes('Fever'))).toBe(false);

    // 3. Verify Danger Sign: "doodh nahi pi raha" triggers MoHFW newborn danger flag
    const radhaRec = records[1];
    const feedFlag = radhaRec.dangerFlags.find((f: any) => f.ruleId === 'NB_NOT_FEEDING');
    expect(feedFlag).toBeDefined();
    expect(feedFlag.sourceUrl).toContain('HBYC.pdf');
    expect(feedFlag.acknowledged).toBe(false);

    // 4. Test Correction & Undo on Sunita record
    const corrRes = await request(app)
      .post(`/api/records/${sunitaRec.id}/correct`)
      .set('x-bolbahi-access-code', accessCode)
      .send({ text: 'nahi, Savita, Sunita nahi', method: 'voice' });

    expect(corrRes.status).toBe(200);
    expect(corrRes.body.record.fields.name.value).toBe('Savita');

    const undoRes = await request(app)
      .post(`/api/records/${sunitaRec.id}/undo`)
      .set('x-bolbahi-access-code', accessCode);

    expect(undoRes.status).toBe(200);
    expect(undoRes.body.record.fields.name.value).toBe('Sunita');

    // 5. Acknowledge Danger Sign ("ANM informed")
    const ackRes = await request(app)
      .post(`/api/flags/${feedFlag.id}/acknowledge`)
      .set('x-bolbahi-access-code', accessCode);

    expect(ackRes.status).toBe(200);

    // 6. Confirm all records
    for (const r of records) {
      const confRes = await request(app)
        .post(`/api/records/${r.id}/confirm`)
        .set('x-bolbahi-access-code', accessCode);
      expect(confRes.status).toBe(200);
      expect(confRes.body.record.status).toBe('confirmed');
    }

    // 7. Verify Day-Close Summary
    const finalSession = await request(app)
      .get(`/api/sessions/${session.id}`)
      .set('x-bolbahi-access-code', accessCode);

    expect(finalSession.body.reconciliation.recordsConfirmed).toBe(3);
    expect(finalSession.body.summary.spokenSummaryText).toContain('Aaj ka hisaab');

    // 8. Verify CSV Export: all 3 confirmed records appear with evidence quotes
    const exportRes = await request(app)
      .get(`/api/export.csv?sessionId=${session.id}`)
      .set('x-bolbahi-access-code', accessCode);

    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('text/csv');
    const rows = exportRes.text.trim().split('\n');
    expect(rows.length).toBe(4); // 1 header + 3 records
    expect(rows[0]).toContain('Evidence Quotes');
    expect(rows[1]).toContain('Sunita');
    expect(rows[2]).toContain('Radha');
    expect(rows[3]).toContain('Kavita');
  });

  it('serves health endpoint and web index.html cleanly', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.text).toContain('बोलबही');
  });
});
