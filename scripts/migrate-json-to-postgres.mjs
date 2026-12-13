#!/usr/bin/env node
/**
 * Idempotent JSON -> PostgreSQL Import Script
 * - Defaults to DRY-RUN (reads & counts only; writes nothing unless --apply is passed).
 * - Never modifies or deletes source JSON files.
 * - Prints masked DATABASE_URL host/db before any DB access.
 * - Refuses non-local databases unless --allow-remote is explicitly supplied.
 * - Preserves timestamps, statuses, relations, and NEVER overwrites confirmed Postgres records.
 *
 * Usage:
 *   node scripts/migrate-json-to-postgres.mjs [--data-dir=./data] [--dry-run] [--apply] [--allow-remote]
 */
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config({ path: path.resolve('.env') });

const args = process.argv.slice(2);
const applyMode = args.includes('--apply');
const allowRemote = args.includes('--allow-remote');
const dirArg = args.find((a) => a.startsWith('--data-dir='))?.slice(11) || process.env.DATA_DIR || './data';
const dataDir = path.resolve(dirArg);

const dbUrl = (process.env.DATABASE_URL || '').trim();
if (!dbUrl) {
  console.error('ERROR: DATABASE_URL is not set.');
  process.exit(1);
}

const parsedUrl = new URL(dbUrl);
const maskedHostDb = `${parsedUrl.hostname}:${parsedUrl.port || 5432}${parsedUrl.pathname}`;
console.log(`DATABASE_URL host/db (password masked): ${maskedHostDb}`);

const isLocal = ['127.0.0.1', 'localhost', '::1'].includes(parsedUrl.hostname.toLowerCase());
if (!isLocal && !allowRemote) {
  console.error(`REFUSED: Host "${parsedUrl.hostname}" is non-local. Re-run with --allow-remote only after explicit approval.`);
  process.exit(2);
}

function readJsonList(fileName) {
  const full = path.join(dataDir, fileName);
  if (!fs.existsSync(full)) return [];
  try {
    const raw = fs.readFileSync(full, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function main() {
  const workers = readJsonList('workers.json');
  const sessions = readJsonList('sessions.json');
  const records = readJsonList('records.json');
  const followups = readJsonList('followups.json');
  const memoryItems = readJsonList('memory.json');
  const auditLogs = readJsonList('audit.json');
  const prefs = readJsonList('worker_preferences.json');
  const summaries = readJsonList('daily_summaries.json');

  const counts = {
    mode: applyMode ? 'APPLY' : 'DRY-RUN',
    dataDir,
    sourceCounts: {
      workers: workers.length,
      sessions: sessions.length,
      records: records.length,
      followups: followups.length,
      memoryItems: memoryItems.length,
      auditLogs: auditLogs.length,
      preferences: prefs.length,
      dailySummaries: summaries.length
    },
    inserted: { workers: 0, sessions: 0, records: 0, followups: 0, memoryItems: 0, preferences: 0, dailySummaries: 0 },
    skippedDuplicatesOrConfirmed: 0
  };

  if (!applyMode) {
    console.log('MIGRATE_JSON_TO_POSTGRES_DRY_RUN:', JSON.stringify(counts));
    return;
  }

  const pool = new Pool({
    connectionString: dbUrl,
    connectionTimeoutMillis: 8000,
    ssl: isLocal ? false : { rejectUnauthorized: false }
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const w of workers) {
      const r = await client.query(
        `INSERT INTO workers (id, name, phone, role, village, preferred_language, pin_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, NOW()))
         ON CONFLICT (phone) DO NOTHING`,
        [w.id, w.name, w.phone, w.role || 'ASHA', w.village || null, w.preferredLanguage || 'hi', w.pinHash, w.createdAt || null]
      );
      if ((r.rowCount || 0) > 0) counts.inserted.workers++;
      else counts.skippedDuplicatesOrConfirmed++;
    }

    for (const s of sessions) {
      const r = await client.query(
        `INSERT INTO sessions (id, worker_id, idempotency_key, created_at, consent_given, language, transcript, chunk_status, extractor_used, visits_mentioned, status, conversation_state, history, current_question, asked_questions, answered_questions, missing_fields_summary, updated_at)
         VALUES ($1, $2, $3, COALESCE($4::timestamptz, NOW()), $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW())
         ON CONFLICT (id) DO NOTHING`,
        [
          s.id,
          s.workerId || 'default',
          s.idempotencyKey || null,
          s.createdAt || null,
          Boolean(s.consentGiven),
          s.language || 'hinglish',
          s.transcript || '',
          JSON.stringify(s.chunkStatus || { total: 1, processed: 1, failed: 0 }),
          s.extractorUsed || 'rules',
          s.visitsMentioned ?? null,
          s.status || 'active',
          s.conversationState || 'IDLE',
          JSON.stringify(s.history || []),
          s.currentQuestion ?? null,
          JSON.stringify(s.askedQuestions || []),
          JSON.stringify(s.answeredQuestions || []),
          JSON.stringify(s.missingFieldsSummary || [])
        ]
      );
      if ((r.rowCount || 0) > 0) counts.inserted.sessions++;
      else counts.skippedDuplicatesOrConfirmed++;
    }

    for (const rec of records) {
      // Protect existing confirmed records: ON CONFLICT DO NOTHING preserves any existing confirmed DB row cleanly
      const r = await client.query(
        `INSERT INTO records (id, session_id, worker_id, segment_offsets, segment_transcript, status, fields, danger_flags, issues, corrections, created_at, updated_at, confirmed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11::timestamptz, NOW()), COALESCE($12::timestamptz, NOW()), $13)
         ON CONFLICT (id) DO NOTHING`,
        [
          rec.id,
          rec.sessionId,
          rec.workerId || 'default',
          JSON.stringify(rec.segmentOffsets || [0, 0]),
          rec.segmentTranscript || '',
          rec.status || 'captured',
          JSON.stringify(rec.fields || {}),
          JSON.stringify(rec.dangerFlags || []),
          JSON.stringify(rec.issues || []),
          JSON.stringify(rec.corrections || []),
          rec.createdAt || null,
          rec.updatedAt || null,
          rec.confirmedAt || null
        ]
      );
      if ((r.rowCount || 0) > 0) counts.inserted.records++;
      else counts.skippedDuplicatesOrConfirmed++;
    }

    for (const f of followups) {
      const r = await client.query(
        `INSERT INTO followups (id, record_id, session_id, worker_id, beneficiary_name, note, due_text, due_date_iso, status, confirmed_by_worker, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          f.id || `fu_${f.recordId}`,
          f.recordId,
          f.sessionId || '',
          f.workerId || 'default',
          f.beneficiaryName || 'Unknown',
          f.note || '',
          f.dueText || 'Next visit',
          f.dueDateIso || null,
          f.status || 'pending',
          Boolean(f.confirmedByWorker),
          f.completedAt || null
        ]
      );
      if ((r.rowCount || 0) > 0) counts.inserted.followups++;
      else counts.skippedDuplicatesOrConfirmed++;
    }

    for (const m of memoryItems) {
      const vecLit = Array.isArray(m.embedding) ? `[${m.embedding.join(',')}]` : null;
      const r = await client.query(
        `INSERT INTO memory_items (id, worker_id, kind, text, source, approved, embedding, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::vector, COALESCE($8::timestamptz, NOW()))
         ON CONFLICT (id) DO NOTHING`,
        [m.id, m.workerId || 'default', m.kind, m.text, m.source, m.approved ?? true, vecLit, m.createdAt || null]
      );
      if ((r.rowCount || 0) > 0) counts.inserted.memoryItems++;
      else counts.skippedDuplicatesOrConfirmed++;
    }

    for (const p of prefs) {
      const r = await client.query(
        `INSERT INTO worker_preferences (worker_id, language, theme, minutes_per_visit, role_template, sound_cues, hide_names_on_share, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, NOW()))
         ON CONFLICT (worker_id) DO NOTHING`,
        [p.workerId || 'default', p.language || 'hi', p.theme || 'light', p.minutesPerVisit || 6, p.roleTemplate || 'ASHA', p.soundCues ?? true, p.hideNamesOnShare ?? true, p.updatedAt || null]
      );
      if ((r.rowCount || 0) > 0) counts.inserted.preferences++;
      else counts.skippedDuplicatesOrConfirmed++;
    }

    for (const d of summaries) {
      const r = await client.query(
        `INSERT INTO daily_summaries (worker_id, summary_date, summary_json, ai_summary_text, source, updated_at)
         VALUES ($1, $2::date, $3, $4, $5, COALESCE($6::timestamptz, NOW()))
         ON CONFLICT (worker_id, summary_date) DO NOTHING`,
        [d.workerId || 'default', d.summaryDate, JSON.stringify(d.summaryJson || {}), d.aiSummaryText || null, d.source || 'rules', d.updatedAt || null]
      );
      if ((r.rowCount || 0) > 0) counts.inserted.dailySummaries++;
      else counts.skippedDuplicatesOrConfirmed++;
    }

    await client.query('COMMIT');
    console.log('MIGRATE_JSON_TO_POSTGRES_APPLIED:', JSON.stringify(counts));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('MIGRATE_JSON_TO_POSTGRES_ERROR:', err.message);
  process.exit(1);
});
