#!/usr/bin/env node
/**
 * Reset ONLY synthetic demo/default-workspace records in local PostgreSQL.
 * Preserves schema, schema_migrations, and registered worker accounts.
 * NEVER runs against a non-local DATABASE_URL.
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
  console.error('❌ DATABASE_URL is not configured. Nothing to reset.');
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(rawDbUrl);
} catch {
  console.error('❌ Invalid DATABASE_URL format.');
  process.exit(1);
}

const masked = `${parsed.protocol}//${parsed.username || 'user'}:****@${parsed.hostname}:${parsed.port || 5432}${parsed.pathname}`;
console.log(`DATABASE_URL host/db: ${masked}`);

if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname.toLowerCase())) {
  console.error('❌ Safety abort: demo:reset refuses to run against a non-local database host.');
  process.exit(1);
}

const pool = new Pool({ connectionString: rawDbUrl });
try {
  await pool.query('BEGIN');
  const fu = await pool.query("DELETE FROM followups WHERE worker_id = 'default' OR id LIKE 'fu_demo_%'");
  const rec = await pool.query("DELETE FROM records WHERE worker_id = 'default' OR id LIKE 'rec_demo_%'");
  const sess = await pool.query("DELETE FROM sessions WHERE worker_id = 'default' OR id LIKE 'sess_demo_%'");
  const sum = await pool.query("DELETE FROM daily_summaries WHERE worker_id = 'default'");
  const aud = await pool.query("DELETE FROM audit_logs WHERE worker_id = 'default'");
  await pool.query('COMMIT');
  console.log(
    `✅ Synthetic demo data reset (schema & workers preserved): deleted followups=${fu.rowCount}, records=${rec.rowCount}, sessions=${sess.rowCount}, summaries=${sum.rowCount}, audit=${aud.rowCount}.`
  );
} catch (err) {
  await pool.query('ROLLBACK').catch(() => {});
  console.error('❌ demo:reset failed:', err?.message || err);
  process.exit(1);
} finally {
  await pool.end();
}
