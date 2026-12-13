-- BolBahi Migration 003: Supervisor role, tracked worker sessions, preferences, and daily summaries
-- Safe to run idempotently inside a transaction.

ALTER TABLE workers DROP CONSTRAINT IF EXISTS workers_role_check;
ALTER TABLE workers
  ADD CONSTRAINT workers_role_check CHECK (role IN ('ASHA', 'ANM', 'Anganwadi', 'Supervisor'));

CREATE INDEX IF NOT EXISTS idx_records_worker_updated ON records(worker_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS worker_sessions (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL DEFAULT 'default',
  session_type TEXT NOT NULL CHECK (session_type IN ('workspace', 'worker')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_worker_sessions_worker_exp ON worker_sessions(worker_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS worker_preferences (
  worker_id TEXT PRIMARY KEY,
  language TEXT NOT NULL DEFAULT 'hi',
  theme TEXT NOT NULL DEFAULT 'light',
  minutes_per_visit INTEGER NOT NULL DEFAULT 6,
  role_template TEXT NOT NULL DEFAULT 'ASHA',
  sound_cues BOOLEAN NOT NULL DEFAULT TRUE,
  hide_names_on_share BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_summaries (
  worker_id TEXT NOT NULL DEFAULT 'default',
  summary_date DATE NOT NULL,
  summary_json JSONB NOT NULL,
  ai_summary_text TEXT,
  source TEXT NOT NULL DEFAULT 'rules',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (worker_id, summary_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_summaries_date ON daily_summaries(summary_date DESC);
