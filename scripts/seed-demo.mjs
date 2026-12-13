#!/usr/bin/env node
/**
 * Idempotently seed 3 synthetic ASHA fieldwork records (1 confirmed, 1 ready, 1 incomplete)
 * into local PostgreSQL so the dashboard starts realistic for demos.
 * Safe to run repeatedly; NEVER touches non-local databases.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const req = createRequire(path.resolve('packages/server/package.json'));
const dotenv = req('dotenv');
const { Pool } = req('pg');

for (const file of ['.env.local', '.env']) {
  const full = path.resolve(file);
  if (fs.existsSync(full)) dotenv.config({ path: full });
}

const rawDbUrl = (process.env.DATABASE_URL || '').trim();
if (!rawDbUrl) {
  console.error('❌ DATABASE_URL is not configured.');
  process.exit(1);
}

const parsed = new URL(rawDbUrl);
const masked = `${parsed.protocol}//${parsed.username || 'user'}:****@${parsed.hostname}:${parsed.port || 5432}${parsed.pathname}`;
console.log(`DATABASE_URL host/db: ${masked}`);

if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname.toLowerCase())) {
  console.error('❌ Safety abort: demo:seed refuses to run against a non-local database host.');
  process.exit(1);
}

const nowIso = new Date().toISOString();
const sessId = 'sess_demo_seed_1';
const transcript =
  'Aaj maine 3 ghar dekhe. Pehla ghar Lakshmi ji ka Kalyanpur mein, 7 mahine ki garbhwati hain, TT lag chuka hai, agle hafte BP check karana hai. Doosra ghar baby Rohan ka Rampur mein, 10 din ka navjat shishu hai, kal weight check hai. Teesra ghar Meera ji ka, 4 mahine ki garbhwati hain.';

const seedRecords = [
  {
    id: 'rec_demo_seed_1',
    sessionId: sessId,
    workerId: 'default',
    segmentOffsets: [25, 138],
    segmentTranscript: 'Lakshmi ji Kalyanpur mein, 7 mahine ki garbhwati hain, TT lag chuka hai, agle hafte BP check karana hai.',
    status: 'confirmed',
    confirmedAt: nowIso,
    fields: {
      name: { value: 'Lakshmi (Synthetic Demo)', offsets: [0, 7], quote: 'Lakshmi ji', certainty: 'explicit', provenance: 'stated' },
      beneficiaryType: { value: 'pregnant_woman', offsets: [39, 48], quote: 'garbhwati', certainty: 'explicit', provenance: 'stated' },
      place: { value: 'Kalyanpur', offsets: [11, 20], quote: 'Kalyanpur', certainty: 'explicit', provenance: 'stated' },
      gestation: { value: { value: 7, unit: 'months', raw: '7 mahine' }, offsets: [26, 34], quote: '7 mahine', certainty: 'explicit', provenance: 'stated' },
      symptoms: [],
      vaccinationsGiven: [{ value: 'TT Booster', offsets: [55, 65], quote: 'TT lag chuka', certainty: 'explicit', provenance: 'stated' }],
      vaccinationsPlanned: [],
      followUp: { value: { text: 'BP checkup', relativeTime: 'next week' }, offsets: [72, 101], quote: 'agle hafte BP check', certainty: 'explicit', provenance: 'stated' }
    },
    dangerFlags: [],
    issues: [],
    corrections: []
  },
  {
    id: 'rec_demo_seed_2',
    sessionId: sessId,
    workerId: 'default',
    segmentOffsets: [140, 224],
    segmentTranscript: 'Baby Rohan Rampur mein, 10 din ka navjat shishu hai, kal weight check hai.',
    status: 'ready_for_confirmation',
    confirmedAt: null,
    fields: {
      name: { value: 'Rohan (Synthetic Demo)', offsets: [5, 10], quote: 'Rohan', certainty: 'explicit', provenance: 'stated' },
      beneficiaryType: { value: 'newborn', offsets: [34, 47], quote: 'navjat shishu', certainty: 'explicit', provenance: 'stated' },
      place: { value: 'Rampur', offsets: [11, 17], quote: 'Rampur', certainty: 'explicit', provenance: 'stated' },
      age: { value: { value: 10, unit: 'days', raw: '10 din' }, offsets: [24, 30], quote: '10 din', certainty: 'explicit', provenance: 'stated' },
      symptoms: [],
      vaccinationsGiven: [],
      vaccinationsPlanned: [],
      followUp: { value: { text: 'Weight checkup', relativeTime: 'tomorrow' }, offsets: [53, 73], quote: 'kal weight check', certainty: 'explicit', provenance: 'stated' }
    },
    dangerFlags: [],
    issues: [],
    corrections: []
  },
  {
    id: 'rec_demo_seed_3',
    sessionId: sessId,
    workerId: 'default',
    segmentOffsets: [226, 275],
    segmentTranscript: 'Meera ji se mili, 4 mahine ki garbhwati hain.',
    status: 'incomplete',
    confirmedAt: null,
    fields: {
      name: { value: 'Meera (Synthetic Demo)', offsets: [0, 5], quote: 'Meera ji', certainty: 'explicit', provenance: 'stated' },
      beneficiaryType: { value: 'pregnant_woman', offsets: [30, 39], quote: 'garbhwati', certainty: 'explicit', provenance: 'stated' },
      gestation: { value: { value: 4, unit: 'months', raw: '4 mahine' }, offsets: [18, 26], quote: '4 mahine', certainty: 'explicit', provenance: 'stated' },
      symptoms: [],
      vaccinationsGiven: [],
      vaccinationsPlanned: []
    },
    dangerFlags: [],
    issues: [
      { id: 'iss_demo_place', field: 'place', severity: 'warning', message: 'Village / locality not mentioned yet.' }
    ],
    corrections: []
  }
];

const pool = new Pool({ connectionString: rawDbUrl });
try {
  await pool.query('BEGIN');
  await pool.query(
    `INSERT INTO sessions (
       id, worker_id, idempotency_key, created_at, consent_given, language, transcript,
       chunk_status, extractor_used, visits_mentioned, status, conversation_state, updated_at
     ) VALUES ($1, 'default', 'idemp_demo_seed_1', $2, TRUE, 'hinglish', $3, '{"total":1,"processed":1,"failed":0}', 'rules', 3, 'active', 'CONFIRMING', NOW())
     ON CONFLICT (id) DO UPDATE SET
       transcript = EXCLUDED.transcript,
       visits_mentioned = EXCLUDED.visits_mentioned,
       updated_at = NOW()`,
    [sessId, nowIso, transcript]
  );

  for (const r of seedRecords) {
    await pool.query(
      `INSERT INTO records (
         id, session_id, worker_id, segment_offsets, segment_transcript, status,
         fields, danger_flags, issues, corrections, created_at, updated_at, confirmed_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), $12)
       ON CONFLICT (id) DO UPDATE SET
         status = CASE WHEN records.status = 'confirmed' THEN 'confirmed' ELSE EXCLUDED.status END,
         fields = EXCLUDED.fields,
         issues = EXCLUDED.issues,
         updated_at = NOW()`,
      [
        r.id,
        r.sessionId,
        r.workerId,
        JSON.stringify(r.segmentOffsets),
        r.segmentTranscript,
        r.status,
        JSON.stringify(r.fields),
        JSON.stringify(r.dangerFlags),
        JSON.stringify(r.issues),
        JSON.stringify(r.corrections),
        nowIso,
        r.confirmedAt
      ]
    );
  }

  await pool.query(
    `INSERT INTO followups (id, record_id, session_id, worker_id, beneficiary_name, note, due_text, due_date_iso, status, confirmed_by_worker, created_at)
     VALUES
       ('fu_demo_seed_1', 'rec_demo_seed_1', $1, 'default', 'Lakshmi (Synthetic Demo)', 'BP checkup & ANC follow-up', 'Next week', NULL, 'pending', TRUE, $2),
       ('fu_demo_seed_2', 'rec_demo_seed_2', $1, 'default', 'Rohan (Synthetic Demo)', 'Newborn weight checkup', 'Tomorrow', NULL, 'pending', FALSE, $2)
     ON CONFLICT (id) DO NOTHING`,
    [sessId, nowIso]
  );

  await pool.query('COMMIT');
  const countRes = await pool.query("SELECT count(*)::int AS cnt FROM records WHERE worker_id = 'default'");
  console.log(`✅ Seeded 3 synthetic demo records + 2 follow-ups (default workspace record count: ${countRes.rows[0].cnt}).`);
} catch (err) {
  await pool.query('ROLLBACK').catch(() => {});
  console.error('❌ demo:seed failed:', err?.message || err);
  process.exit(1);
} finally {
  await pool.end();
}
