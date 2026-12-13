-- BolBahi Migration 002: Session conversation state, idempotency, HNSW vector index & audit index
-- Safe to run idempotently.

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS conversation_state TEXT DEFAULT 'IDLE';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS history JSONB NOT NULL DEFAULT '[]';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS current_question TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS asked_questions JSONB NOT NULL DEFAULT '[]';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS answered_questions JSONB NOT NULL DEFAULT '[]';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS missing_fields_summary JSONB NOT NULL DEFAULT '[]';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_worker_idempotency
  ON sessions(worker_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_followups_session ON followups(session_id);
CREATE INDEX IF NOT EXISTS idx_audit_worker_created ON audit_logs(worker_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_memory_embedding_hnsw
  ON memory_items USING hnsw (embedding vector_cosine_ops);
