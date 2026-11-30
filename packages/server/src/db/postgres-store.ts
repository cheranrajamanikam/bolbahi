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
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    const candidates = [
      path.resolve('src/db/migrations/001_init.sql'),
      path.resolve('packages/server/src/db/migrations/001_init.sql'),
      path.resolve('dist/db/migrations/001_init.sql')
    ];
    const sqlPath = candidates.find((p) => fs.existsSync(p));
    if (sqlPath) {
      const sql = fs.readFileSync(sqlPath, 'utf-8');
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
      `INSERT INTO sessions (id, worker_id, created_at, consent_given, language, transcript, chunk_status, extractor_used, visits_mentioned, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (id) DO UPDATE SET
         transcript = EXCLUDED.transcript,
         chunk_status = EXCLUDED.chunk_status,
         visits_mentioned = EXCLUDED.visits_mentioned,
         status = EXCLUDED.status`,
      [
        session.id,
        session.workerId || 'default',
        session.createdAt,
        session.consentGiven,
        session.language,
        session.transcript,
        JSON.stringify(session.chunkStatus),
        session.extractorUsed,
        session.visitsMentioned ?? null,
        session.status
      ]
    );
  }

  public async getSession(id: string): Promise<Session | null> {
    const res = await this.pool.query('SELECT * FROM sessions WHERE id = $1', [id]);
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
    const res = await this.pool.query('DELETE FROM sessions WHERE id = $1', [id]);
    return (res.rowCount || 0) > 0;
  }

  public async saveRecords(records: BeneficiaryRecord[]): Promise<void> {
    for (const r of records) {
      await this.pool.query(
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
      dueDateIso: r.due_date_iso ? new Date(r.due_date_iso).toISOString().slice(0, 10) : undefined,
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
      status: r.status,
      confirmedByWorker: r.confirmed_by_worker,
      completedAt: new Date(r.completed_at).toISOString()
    };
  }

  public async logAudit(entry: AuditLogInput): Promise<void> {
    await this.pool.query(
      'INSERT INTO audit_logs (worker_id, action, target_id, detail) VALUES ($1, $2, $3, $4)',
      [entry.workerId, entry.action, entry.targetId || null, entry.detail || null]
    );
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
      createdAt: new Date(r.created_at).toISOString(),
      consentGiven: r.consent_given,
      language: r.language,
      transcript: r.transcript,
      chunkStatus: r.chunk_status,
      extractorUsed: r.extractor_used,
      visitsMentioned: r.visits_mentioned ?? undefined,
      status: r.status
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
