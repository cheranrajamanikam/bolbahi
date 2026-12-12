import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { BeneficiaryRecord, FollowUpItem, MemoryItem, Session } from '@bolbahi/core';
import { AuditLogInput, IDataStore, MemoryItemWithVector } from '../storage.js';
import { StoredWorker } from '../auth-service.js';

export class PostgresDataStore implements IDataStore {
  public readonly isPostgres = true;
  private pool: Pool;
  private initialized = false;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    });
    this.pool.on('error', (err) => {
      console.error('PostgreSQL pool error:', err.message);
    });
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    const candidates = [
      path.resolve('dist/db/migrations'),
      path.resolve('src/db/migrations'),
      path.resolve('packages/server/dist/db/migrations'),
      path.resolve('packages/server/src/db/migrations')
    ];
    const migrationsDir = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isDirectory());
    if (!migrationsDir) {
      throw new Error('PostgreSQL migrations directory not found.');
    }
    const sqlFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
    for (const file of sqlFiles) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      await this.pool.query(sql);
    }
    this.initialized = true;
  }

  public async checkConnection(): Promise<{ ok: boolean; pgvector: boolean; error?: string }> {
    try {
      await this.pool.query('SELECT 1');
      const ext = await this.pool.query("SELECT extname FROM pg_extension WHERE extname = 'vector'");
      return { ok: true, pgvector: ext.rows.length > 0 };
    } catch (err: any) {
      return { ok: false, pgvector: false, error: err.message };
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
             confirmed_at = EXCLUDED.confirmed_at`,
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
      await this.pool.query('TRUNCATE followups, records, sessions, memory_items CASCADE');
      return;
    }
    await this.pool.query('DELETE FROM followups WHERE worker_id = $1', [workerId]);
    await this.pool.query('DELETE FROM records WHERE worker_id = $1', [workerId]);
    await this.pool.query('DELETE FROM sessions WHERE worker_id = $1', [workerId]);
    await this.pool.query('DELETE FROM memory_items WHERE worker_id = $1', [workerId]);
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
