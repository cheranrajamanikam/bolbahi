import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pool, PoolConfig } from 'pg';
import { BeneficiaryRecord, FollowUpItem, MemoryItem, Session } from '@bolbahi/core';
import {
  AuditLogInput,
  DailySummaryRecord,
  DatabaseHealthDiagnostics,
  IDataStore,
  MemoryItemWithVector,
  WorkerPreferencesRecord,
  WorkerSessionRecord
} from '../storage.js';
import { StoredWorker } from '../auth-service.js';

export function redactConnectionError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw || 'Unknown database error');
  return msg
    .replace(/postgres(?:ql)?:\/\/([^:\s]+):([^@\s]+)@/gi, 'postgresql://$1:***@')
    .replace(/password=([^\s;&]+)/gi, 'password=***')
    .slice(0, 320);
}

export function resolvePostgresSslConfig(connectionString: string): PoolConfig['ssl'] {
  const explicitSsl = (process.env.DATABASE_SSL || '').trim().toLowerCase();
  const pgSslMode = (process.env.PGSSLMODE || '').trim().toLowerCase();
  let urlSslMode = '';
  let hostname = '';
  try {
    const parsed = new URL(connectionString);
    hostname = parsed.hostname.toLowerCase();
    urlSslMode = (parsed.searchParams.get('sslmode') || '').trim().toLowerCase();
  } catch {
    // Non-URL connection string; fall back to env flags
  }

  const mode = explicitSsl || urlSslMode || pgSslMode;
  if (mode === 'false' || mode === 'disable' || mode === 'off' || mode === '0') {
    return false;
  }
  if (mode === 'verify-full' || mode === 'strict') {
    return { rejectUnauthorized: true };
  }
  if (mode === 'true' || mode === 'require' || mode === 'prefer' || mode === 'no-verify' || mode === '1') {
    return { rejectUnauthorized: false };
  }

  const isLocalHost = hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
  return isLocalHost || !hostname ? false : { rejectUnauthorized: false };
}

export class PostgresDataStore implements IDataStore {
  public readonly isPostgres = true;
  public readonly storageProviderName = 'postgresql' as const;
  private pool: Pool;
  private initialized = false;
  private migrationStatus: 'applied' | 'pending' | 'failed' = 'pending';
  private migrationVersion: string | null = null;
  private lastSuccessfulConnectionAt: string | null = null;
  private lastError: string | undefined;

  constructor(connectionString: string) {
    const connectTimeout = Number(process.env.DATABASE_CONNECT_TIMEOUT_MS || 8000);
    const statementTimeout = Number(process.env.DATABASE_STATEMENT_TIMEOUT_MS || 15000);
    this.pool = new Pool({
      connectionString,
      max: Number(process.env.DATABASE_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: Number.isFinite(connectTimeout) ? connectTimeout : 8000,
      statement_timeout: Number.isFinite(statementTimeout) ? statementTimeout : 15000,
      query_timeout: 15000,
      ssl: resolvePostgresSslConfig(connectionString)
    });
    this.pool.on('error', (err) => {
      const redacted = redactConnectionError(err);
      this.lastError = redacted;
      console.error('PostgreSQL pool error:', redacted);
    });
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }

  public getPoolStats(): { totalCount: number; idleCount: number; waitingCount: number } {
    return {
      totalCount: this.pool.totalCount,
      idleCount: this.pool.idleCount,
      waitingCount: this.pool.waitingCount
    };
  }

  private resolveMigrationsDir(): string {
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(moduleDir, 'migrations'),
      path.resolve('dist/db/migrations'),
      path.resolve('src/db/migrations'),
      path.resolve('packages/server/dist/db/migrations'),
      path.resolve('packages/server/src/db/migrations')
    ];
    const dir = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isDirectory());
    if (!dir) {
      throw new Error('PostgreSQL migrations directory not found.');
    }
    return dir;
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    try {
      await this.pool.query('SELECT 1');
      await this.pool.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version TEXT PRIMARY KEY,
          checksum TEXT NOT NULL,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      const migrationsDir = this.resolveMigrationsDir();
      const sqlFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
      const appliedRes = await this.pool.query('SELECT version, checksum FROM schema_migrations ORDER BY version ASC');
      const appliedMap = new Map<string, string>(
        appliedRes.rows.map((r: any) => [String(r.version), String(r.checksum)])
      );

      for (const file of sqlFiles) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
        const checksum = crypto.createHash('sha256').update(sql).digest('hex');
        if (appliedMap.get(file) === checksum) {
          this.migrationVersion = file;
          continue;
        }
        const client = await this.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(sql);
          await client.query(
            `INSERT INTO schema_migrations (version, checksum, applied_at)
             VALUES ($1, $2, NOW())
             ON CONFLICT (version) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = NOW()`,
            [file, checksum]
          );
          await client.query('COMMIT');
          this.migrationVersion = file;
        } catch (migErr) {
          await client.query('ROLLBACK').catch(() => {});
          throw migErr;
        } finally {
          client.release();
        }
      }

      if (!this.migrationVersion && sqlFiles.length > 0) {
        this.migrationVersion = sqlFiles[sqlFiles.length - 1];
      }
      this.migrationStatus = 'applied';
      this.lastSuccessfulConnectionAt = new Date().toISOString();
      this.lastError = undefined;
      this.initialized = true;
    } catch (err: any) {
      const redacted = redactConnectionError(err);
      this.migrationStatus = 'failed';
      this.lastError = redacted;
      throw new Error(redacted);
    }
  }

  public async checkConnection(): Promise<DatabaseHealthDiagnostics> {
    try {
      await this.pool.query('SELECT 1');
      const ext = await this.pool.query("SELECT extname FROM pg_extension WHERE extname = 'vector'");
      const mig = await this.pool
        .query('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1')
        .catch(() => ({ rows: [] as any[] }));
      if (mig.rows[0]?.version) {
        this.migrationVersion = String(mig.rows[0].version);
        this.migrationStatus = 'applied';
      }
      this.lastSuccessfulConnectionAt = new Date().toISOString();
      this.lastError = undefined;
      return {
        ok: true,
        pgvector: ext.rows.length > 0,
        activeStorageProvider: 'postgresql',
        liveConnectionTest: true,
        migrationStatus: this.migrationStatus,
        migrationVersion: this.migrationVersion,
        lastSuccessfulConnectionAt: this.lastSuccessfulConnectionAt
      };
    } catch (err: any) {
      const redacted = redactConnectionError(err);
      this.lastError = redacted;
      return {
        ok: false,
        pgvector: false,
        activeStorageProvider: 'postgresql',
        liveConnectionTest: false,
        migrationStatus: this.migrationStatus,
        migrationVersion: this.migrationVersion,
        lastSuccessfulConnectionAt: this.lastSuccessfulConnectionAt,
        error: redacted
      };
    }
  }

  public async saveSession(session: Session): Promise<void> {
    await this.pool.query(
      `INSERT INTO sessions (
         id, worker_id, idempotency_key, created_at, consent_given, language, transcript,
         chunk_status, extractor_used, visits_mentioned, status,
         conversation_state, history, current_question, asked_questions, answered_questions, missing_fields_summary, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW())
       ON CONFLICT (id) DO UPDATE SET
         transcript = EXCLUDED.transcript,
         chunk_status = EXCLUDED.chunk_status,
         visits_mentioned = EXCLUDED.visits_mentioned,
         status = EXCLUDED.status,
         conversation_state = EXCLUDED.conversation_state,
         history = EXCLUDED.history,
         current_question = EXCLUDED.current_question,
         asked_questions = EXCLUDED.asked_questions,
         answered_questions = EXCLUDED.answered_questions,
         missing_fields_summary = EXCLUDED.missing_fields_summary,
         updated_at = NOW()`,
      [
        session.id,
        session.workerId || 'default',
        session.idempotencyKey || null,
        session.createdAt,
        session.consentGiven,
        session.language,
        session.transcript,
        JSON.stringify(session.chunkStatus),
        session.extractorUsed,
        session.visitsMentioned ?? null,
        session.status,
        session.conversationState || 'IDLE',
        JSON.stringify(session.history || []),
        session.currentQuestion ?? null,
        JSON.stringify(session.askedQuestions || []),
        JSON.stringify(session.answeredQuestions || []),
        JSON.stringify(session.missingFieldsSummary || [])
      ]
    );
  }

  public async getSession(id: string): Promise<Session | null> {
    const res = await this.pool.query('SELECT * FROM sessions WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapSession(res.rows[0]);
  }

  public async getSessionByIdempotencyKey(workerId: string, idempotencyKey: string): Promise<Session | null> {
    const res = await this.pool.query(
      'SELECT * FROM sessions WHERE worker_id = $1 AND idempotency_key = $2 LIMIT 1',
      [workerId || 'default', idempotencyKey]
    );
    if (res.rows.length === 0) return null;
    return this.mapSession(res.rows[0]);
  }

  public async listSessions(workerId?: string): Promise<Session[]> {
    const res = workerId
      ? await this.pool.query('SELECT * FROM sessions WHERE worker_id = $1 ORDER BY created_at DESC', [workerId])
      : await this.pool.query('SELECT * FROM sessions ORDER BY created_at DESC');
    return res.rows.map((r: any) => this.mapSession(r));
  }

  public async deleteSession(id: string): Promise<boolean> {
    await this.pool.query('DELETE FROM followups WHERE session_id = $1', [id]);
    const res = await this.pool.query('DELETE FROM sessions WHERE id = $1', [id]);
    return (res.rowCount || 0) > 0;
  }

  public async saveRecords(records: BeneficiaryRecord[]): Promise<void> {
    if (records.length === 0) return;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const r of records) {
        await client.query(
          `INSERT INTO records (id, session_id, worker_id, segment_offsets, segment_transcript, status, fields, danger_flags, issues, corrections, created_at, updated_at, confirmed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), $12)
           ON CONFLICT (id) DO UPDATE SET
             status = EXCLUDED.status,
             fields = EXCLUDED.fields,
             danger_flags = EXCLUDED.danger_flags,
             issues = EXCLUDED.issues,
             corrections = EXCLUDED.corrections,
             updated_at = NOW(),
             confirmed_at = EXCLUDED.confirmed_at
           WHERE records.status <> 'confirmed' OR EXCLUDED.status = 'confirmed'`,
          [
            r.id,
            r.sessionId,
            r.workerId || 'default',
            JSON.stringify(r.segmentOffsets),
            r.segmentTranscript,
            r.status,
            JSON.stringify(r.fields),
            JSON.stringify(r.dangerFlags),
            JSON.stringify(r.issues),
            JSON.stringify(r.corrections),
            r.createdAt || new Date().toISOString(),
            r.confirmedAt || null
          ]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  public async saveRecord(record: BeneficiaryRecord): Promise<void> {
    await this.saveRecords([record]);
  }

  public async getRecord(id: string): Promise<BeneficiaryRecord | null> {
    const res = await this.pool.query('SELECT * FROM records WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapRecord(res.rows[0]);
  }

  public async getRecordsBySession(sessionId: string): Promise<BeneficiaryRecord[]> {
    const res = await this.pool.query('SELECT * FROM records WHERE session_id = $1 ORDER BY created_at ASC', [sessionId]);
    return res.rows.map((r: any) => this.mapRecord(r));
  }

  public async listAllRecords(workerId?: string): Promise<BeneficiaryRecord[]> {
    const res = workerId
      ? await this.pool.query('SELECT * FROM records WHERE worker_id = $1 ORDER BY created_at DESC', [workerId])
      : await this.pool.query('SELECT * FROM records ORDER BY created_at DESC');
    return res.rows.map((r: any) => this.mapRecord(r));
  }

  public async deleteRecord(id: string): Promise<boolean> {
    await this.pool.query('DELETE FROM followups WHERE record_id = $1', [id]);
    const res = await this.pool.query('DELETE FROM records WHERE id = $1', [id]);
    return (res.rowCount || 0) > 0;
  }

  public async deleteRecordsBySession(sessionId: string): Promise<void> {
    await this.pool.query('DELETE FROM records WHERE session_id = $1', [sessionId]);
  }

  public async saveMemoryItem(item: MemoryItemWithVector): Promise<void> {
    const vecLiteral = item.embedding ? `[${item.embedding.join(',')}]` : null;
    await this.pool.query(
      `INSERT INTO memory_items (id, worker_id, kind, text, source, approved, embedding, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8)
       ON CONFLICT (id) DO UPDATE SET
         text = EXCLUDED.text,
         approved = EXCLUDED.approved,
         embedding = EXCLUDED.embedding`,
      [
        item.id,
        item.workerId || 'default',
        item.kind,
        item.text,
        item.source,
        item.approved,
        vecLiteral,
        item.createdAt
      ]
    );
  }

  public async listMemoryItems(workerId?: string): Promise<MemoryItemWithVector[]> {
    const res = workerId
      ? await this.pool.query(
          "SELECT id, worker_id, kind, text, source, approved, created_at FROM memory_items WHERE worker_id = $1 OR worker_id = 'default' ORDER BY created_at DESC",
          [workerId]
        )
      : await this.pool.query('SELECT id, worker_id, kind, text, source, approved, created_at FROM memory_items ORDER BY created_at DESC');
    return res.rows.map((r: any) => ({
      id: r.id,
      workerId: r.worker_id,
      kind: r.kind,
      text: r.text,
      source: r.source,
      approved: r.approved,
      createdAt: new Date(r.created_at).toISOString()
    }));
  }

  public async deleteMemoryItem(id: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM memory_items WHERE id = $1', [id]);
    return (res.rowCount || 0) > 0;
  }

  public async searchMemoryByVector(embedding: number[], workerId: string, limit: number): Promise<MemoryItem[]> {
    const vecLiteral = `[${embedding.join(',')}]`;
    const res = await this.pool.query(
      `SELECT id, worker_id, kind, text, source, approved, created_at,
              1 - (embedding <=> $1::vector) AS similarity
       FROM memory_items
       WHERE (worker_id = $2 OR worker_id = 'default') AND embedding IS NOT NULL
       ORDER BY embedding <=> $1::vector ASC
       LIMIT $3`,
      [vecLiteral, workerId, limit]
    );
    return res.rows.map((r: any) => ({
      id: r.id,
      workerId: r.worker_id,
      kind: r.kind,
      text: r.text,
      source: r.source,
      approved: r.approved,
      createdAt: new Date(r.created_at).toISOString(),
      similarityScore: Number(Number(r.similarity || 0).toFixed(4))
    }));
  }

  public async createWorker(worker: StoredWorker): Promise<void> {
    await this.pool.query(
      `INSERT INTO workers (id, name, phone, role, village, preferred_language, pin_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [worker.id, worker.name, worker.phone, worker.role, worker.village || null, worker.preferredLanguage, worker.pinHash, worker.createdAt]
    );
  }

  public async getWorkerByPhone(phone: string): Promise<StoredWorker | null> {
    const res = await this.pool.query('SELECT * FROM workers WHERE phone = $1', [phone]);
    if (res.rows.length === 0) return null;
    return this.mapWorker(res.rows[0]);
  }

  public async getWorkerById(id: string): Promise<StoredWorker | null> {
    const res = await this.pool.query('SELECT * FROM workers WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapWorker(res.rows[0]);
  }

  public async listWorkers(): Promise<StoredWorker[]> {
    const res = await this.pool.query('SELECT * FROM workers ORDER BY created_at DESC');
    return res.rows.map((r: any) => this.mapWorker(r));
  }

  public async saveFollowUp(item: FollowUpItem): Promise<void> {
    const id = item.id || `fu_${item.recordId}`;
    await this.pool.query(
      `INSERT INTO followups (id, record_id, session_id, worker_id, beneficiary_name, note, due_text, due_date_iso, status, confirmed_by_worker, completed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO UPDATE SET
         note = EXCLUDED.note,
         due_text = EXCLUDED.due_text,
         due_date_iso = EXCLUDED.due_date_iso,
         status = EXCLUDED.status,
         confirmed_by_worker = EXCLUDED.confirmed_by_worker,
         completed_at = EXCLUDED.completed_at`,
      [
        id,
        item.recordId,
        item.sessionId || '',
        item.workerId || 'default',
        item.beneficiaryName,
        item.note,
        item.dueText,
        item.dueDateIso || null,
        item.status || 'pending',
        item.confirmedByWorker ?? false,
        item.completedAt || null
      ]
    );
  }

  private static formatDateCol(val: unknown): string | undefined {
    if (!val) return undefined;
    if (typeof val === 'string') return val.slice(0, 10);
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, '0');
      const d = String(val.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return undefined;
  }

  public async listFollowUps(workerId?: string): Promise<FollowUpItem[]> {
    const res = workerId
      ? await this.pool.query('SELECT * FROM followups WHERE worker_id = $1 ORDER BY created_at DESC', [workerId])
      : await this.pool.query('SELECT * FROM followups ORDER BY created_at DESC');
    return res.rows.map((r: any) => ({
      id: r.id,
      recordId: r.record_id,
      sessionId: r.session_id,
      workerId: r.worker_id,
      beneficiaryName: r.beneficiary_name,
      note: r.note,
      dueText: r.due_text,
      dueDateIso: PostgresDataStore.formatDateCol(r.due_date_iso),
      status: r.status,
      confirmedByWorker: r.confirmed_by_worker,
      completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : undefined
    }));
  }

  public async completeFollowUp(id: string): Promise<FollowUpItem | null> {
    const res = await this.pool.query(
      `UPDATE followups SET status = 'completed', completed_at = NOW() WHERE id = $1 OR record_id = $1 RETURNING *`,
      [id]
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      recordId: r.record_id,
      sessionId: r.session_id,
      workerId: r.worker_id,
      beneficiaryName: r.beneficiary_name,
      note: r.note,
      dueText: r.due_text,
      dueDateIso: PostgresDataStore.formatDateCol(r.due_date_iso),
      status: r.status,
      confirmedByWorker: r.confirmed_by_worker,
      completedAt: new Date(r.completed_at).toISOString()
    };
  }

  public async snoozeFollowUp(id: string, dueDateIso: string, dueText: string): Promise<FollowUpItem | null> {
    const res = await this.pool.query(
      `UPDATE followups SET due_date_iso = $2, due_text = $3, status = 'pending' WHERE id = $1 OR record_id = $1 RETURNING *`,
      [id, dueDateIso, dueText]
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      recordId: r.record_id,
      sessionId: r.session_id,
      workerId: r.worker_id,
      beneficiaryName: r.beneficiary_name,
      note: r.note,
      dueText: r.due_text,
      dueDateIso: PostgresDataStore.formatDateCol(r.due_date_iso),
      status: r.status,
      confirmedByWorker: r.confirmed_by_worker,
      completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : undefined
    };
  }

  public async saveWorkerSession(session: WorkerSessionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO worker_sessions (id, worker_id, session_type, expires_at, revoked_at, created_at, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, NOW()), NOW())
       ON CONFLICT (id) DO UPDATE SET
         expires_at = EXCLUDED.expires_at,
         revoked_at = EXCLUDED.revoked_at,
         last_seen_at = NOW()`,
      [
        session.id,
        session.workerId || 'default',
        session.sessionType,
        session.expiresAt,
        session.revokedAt || null,
        session.createdAt || null
      ]
    );
  }

  public async getWorkerSession(id: string): Promise<WorkerSessionRecord | null> {
    const res = await this.pool.query('SELECT * FROM worker_sessions WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      workerId: r.worker_id,
      sessionType: r.session_type,
      expiresAt: new Date(r.expires_at).toISOString(),
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : undefined,
      createdAt: new Date(r.created_at).toISOString(),
      lastSeenAt: new Date(r.last_seen_at).toISOString()
    };
  }

  public async revokeWorkerSession(id: string): Promise<void> {
    await this.pool.query('UPDATE worker_sessions SET revoked_at = NOW() WHERE id = $1', [id]);
  }

  public async getWorkerPreferences(workerId: string): Promise<WorkerPreferencesRecord | null> {
    const res = await this.pool.query('SELECT * FROM worker_preferences WHERE worker_id = $1', [workerId || 'default']);
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      workerId: r.worker_id,
      language: r.language,
      theme: r.theme === 'dark' ? 'dark' : 'light',
      minutesPerVisit: Number(r.minutes_per_visit || 6),
      roleTemplate: r.role_template === 'ANM' || r.role_template === 'Anganwadi' ? r.role_template : 'ASHA',
      soundCues: Boolean(r.sound_cues),
      hideNamesOnShare: Boolean(r.hide_names_on_share),
      updatedAt: new Date(r.updated_at).toISOString()
    };
  }

  public async saveWorkerPreferences(prefs: WorkerPreferencesRecord): Promise<WorkerPreferencesRecord> {
    const key = prefs.workerId || 'default';
    const res = await this.pool.query(
      `INSERT INTO worker_preferences (worker_id, language, theme, minutes_per_visit, role_template, sound_cues, hide_names_on_share, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (worker_id) DO UPDATE SET
         language = EXCLUDED.language,
         theme = EXCLUDED.theme,
         minutes_per_visit = EXCLUDED.minutes_per_visit,
         role_template = EXCLUDED.role_template,
         sound_cues = EXCLUDED.sound_cues,
         hide_names_on_share = EXCLUDED.hide_names_on_share,
         updated_at = NOW()
       RETURNING *`,
      [key, prefs.language, prefs.theme, prefs.minutesPerVisit, prefs.roleTemplate, prefs.soundCues, prefs.hideNamesOnShare]
    );
    const r = res.rows[0];
    return {
      workerId: r.worker_id,
      language: r.language,
      theme: r.theme === 'dark' ? 'dark' : 'light',
      minutesPerVisit: Number(r.minutes_per_visit || 6),
      roleTemplate: r.role_template,
      soundCues: Boolean(r.sound_cues),
      hideNamesOnShare: Boolean(r.hide_names_on_share),
      updatedAt: new Date(r.updated_at).toISOString()
    };
  }

  public async saveDailySummary(entry: DailySummaryRecord): Promise<void> {
    const key = entry.workerId || 'default';
    await this.pool.query(
      `INSERT INTO daily_summaries (worker_id, summary_date, summary_json, ai_summary_text, source, updated_at)
       VALUES ($1, $2::date, $3, $4, $5, NOW())
       ON CONFLICT (worker_id, summary_date) DO UPDATE SET
         summary_json = EXCLUDED.summary_json,
         ai_summary_text = COALESCE(EXCLUDED.ai_summary_text, daily_summaries.ai_summary_text),
         source = EXCLUDED.source,
         updated_at = NOW()`,
      [key, entry.summaryDate, JSON.stringify(entry.summaryJson), entry.aiSummaryText || null, entry.source]
    );
  }

  public async getDailySummary(workerId: string, summaryDate: string): Promise<DailySummaryRecord | null> {
    const res = await this.pool.query(
      'SELECT * FROM daily_summaries WHERE worker_id = $1 AND summary_date = $2::date',
      [workerId || 'default', summaryDate]
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      workerId: r.worker_id,
      summaryDate: PostgresDataStore.formatDateCol(r.summary_date) || summaryDate,
      summaryJson: r.summary_json,
      aiSummaryText: r.ai_summary_text || undefined,
      source: r.source,
      updatedAt: new Date(r.updated_at).toISOString()
    };
  }

  public async logAudit(entry: AuditLogInput): Promise<void> {
    await this.pool.query(
      'INSERT INTO audit_logs (worker_id, action, target_id, detail) VALUES ($1, $2, $3, $4)',
      [entry.workerId, entry.action, entry.targetId || null, entry.detail || null]
    );
  }

  public async listAuditLogsForTarget(targetId: string): Promise<Array<AuditLogInput & { createdAt: string }>> {
    const res = await this.pool.query(
      'SELECT worker_id, action, target_id, detail, created_at FROM audit_logs WHERE target_id = $1 ORDER BY created_at ASC',
      [targetId]
    );
    return res.rows.map((r: any) => ({
      workerId: r.worker_id,
      action: r.action,
      targetId: r.target_id || undefined,
      detail: r.detail || undefined,
      createdAt: new Date(r.created_at).toISOString()
    }));
  }

  public async deleteAllData(workerId?: string): Promise<void> {
    if (!workerId) {
      await this.pool.query('TRUNCATE followups, records, sessions, memory_items, daily_summaries CASCADE');
      return;
    }
    await this.pool.query('DELETE FROM followups WHERE worker_id = $1', [workerId]);
    await this.pool.query('DELETE FROM records WHERE worker_id = $1', [workerId]);
    await this.pool.query('DELETE FROM sessions WHERE worker_id = $1', [workerId]);
    await this.pool.query('DELETE FROM memory_items WHERE worker_id = $1', [workerId]);
    await this.pool.query('DELETE FROM daily_summaries WHERE worker_id = $1', [workerId]);
  }

  private mapSession(r: any): Session {
    return {
      id: r.id,
      workerId: r.worker_id,
      idempotencyKey: r.idempotency_key || undefined,
      createdAt: new Date(r.created_at).toISOString(),
      consentGiven: r.consent_given,
      language: r.language,
      transcript: r.transcript,
      chunkStatus: r.chunk_status,
      extractorUsed: r.extractor_used,
      visitsMentioned: r.visits_mentioned ?? undefined,
      status: r.status,
      conversationState: r.conversation_state || undefined,
      history: Array.isArray(r.history) && r.history.length > 0 ? r.history : undefined,
      currentQuestion: r.current_question || undefined,
      askedQuestions: Array.isArray(r.asked_questions) && r.asked_questions.length > 0 ? r.asked_questions : undefined,
      answeredQuestions: Array.isArray(r.answered_questions) && r.answered_questions.length > 0 ? r.answered_questions : undefined,
      missingFieldsSummary: Array.isArray(r.missing_fields_summary) && r.missing_fields_summary.length > 0 ? r.missing_fields_summary : undefined
    };
  }

  private mapRecord(r: any): BeneficiaryRecord {
    return {
      id: r.id,
      sessionId: r.session_id,
      workerId: r.worker_id,
      segmentOffsets: r.segment_offsets,
      segmentTranscript: r.segment_transcript,
      status: r.status,
      fields: r.fields,
      dangerFlags: r.danger_flags,
      issues: r.issues,
      corrections: r.corrections,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
      confirmedAt: r.confirmed_at ? new Date(r.confirmed_at).toISOString() : undefined
    };
  }

  private mapWorker(r: any): StoredWorker {
    return {
      id: r.id,
      name: r.name,
      phone: r.phone,
      role: r.role,
      village: r.village || undefined,
      preferredLanguage: r.preferred_language,
      pinHash: r.pin_hash,
      createdAt: new Date(r.created_at).toISOString()
    };
  }
}
