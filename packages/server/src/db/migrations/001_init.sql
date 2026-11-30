-- BolBahi PostgreSQL + pgvector Schema Migration (001_init.sql)
-- Safe to run idempotently.

CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Frontline Workers (ASHA, ANM, Anganwadi)
CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('ASHA', 'ANM', 'Anganwadi')),
  village TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'hi',
  pin_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Debriefing Sessions
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL DEFAULT 'default',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  consent_given BOOLEAN NOT NULL DEFAULT FALSE,
  language TEXT NOT NULL DEFAULT 'hinglish',
  transcript TEXT NOT NULL,
  chunk_status JSONB NOT NULL DEFAULT '{"total":1,"processed":1,"failed":0}',
  extractor_used TEXT NOT NULL DEFAULT 'rules',
  visits_mentioned INTEGER,
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE INDEX IF NOT EXISTS idx_sessions_worker_created ON sessions(worker_id, created_at DESC);

-- 3. Beneficiary Records (All captured, incomplete, awaiting review, confirmed)
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  worker_id TEXT NOT NULL DEFAULT 'default',
  segment_offsets JSONB NOT NULL DEFAULT '[0,0]',
  segment_transcript TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'captured',
  fields JSONB NOT NULL DEFAULT '{}',
  danger_flags JSONB NOT NULL DEFAULT '[]',
  issues JSONB NOT NULL DEFAULT '[]',
  corrections JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_records_worker_status ON records(worker_id, status);
CREATE INDEX IF NOT EXISTS idx_records_session ON records(session_id);

-- 4. Follow-Up Tracker
CREATE TABLE IF NOT EXISTS followups (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  worker_id TEXT NOT NULL DEFAULT 'default',
  beneficiary_name TEXT NOT NULL,
  note TEXT NOT NULL,
  due_text TEXT NOT NULL,
  due_date_iso DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'overdue')),
  confirmed_by_worker BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_followups_worker_status ON followups(worker_id, status);

-- 5. Non-Sensitive Semantic Memory (pgvector)
-- Strict invariant: NEVER store PII, beneficiary names, or clinical details here.
CREATE TABLE IF NOT EXISTS memory_items (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL DEFAULT 'default',
  kind TEXT NOT NULL CHECK (kind IN ('term', 'place', 'preference')),
  text TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('worker-approved', 'semantic-suggestion')),
  approved BOOLEAN NOT NULL DEFAULT TRUE,
  embedding vector(256),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memory_worker_kind ON memory_items(worker_id, kind);

-- 6. Audit Logs (Non-PII action trail)
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  worker_id TEXT NOT NULL DEFAULT 'default',
  action TEXT NOT NULL,
  target_id TEXT,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
