import fs from 'fs';
import path from 'path';
import { BeneficiaryRecord, FollowUpItem, MemoryItem, Session } from '@bolbahi/core';
import { StoredWorker } from './auth-service.js';

export type MemoryItemWithVector = MemoryItem & { embedding?: number[] };

export interface AuditLogInput {
  workerId: string;
  action: string;
  targetId?: string;
  detail?: string;
}

export interface IDataStore {
  isPostgres?: boolean;
  isUnavailable?: boolean;
  unavailableReason?: string;

  // Sessions
  saveSession(session: Session): Promise<void>;
  getSession(id: string): Promise<Session | null>;
  getSessionByIdempotencyKey?(workerId: string, idempotencyKey: string): Promise<Session | null>;
  listSessions(workerId?: string): Promise<Session[]>;
  deleteSession(id: string): Promise<boolean>;

  // Records
  saveRecords(records: BeneficiaryRecord[]): Promise<void>;
  saveRecord(record: BeneficiaryRecord): Promise<void>;
  getRecord(id: string): Promise<BeneficiaryRecord | null>;
  getRecordsBySession(sessionId: string): Promise<BeneficiaryRecord[]>;
  listAllRecords(workerId?: string): Promise<BeneficiaryRecord[]>;
  deleteRecord?(id: string): Promise<boolean>;
  deleteRecordsBySession(sessionId: string): Promise<void>;

  // Memory
  saveMemoryItem(item: MemoryItemWithVector): Promise<void>;
  listMemoryItems(workerId?: string): Promise<MemoryItemWithVector[]>;
  deleteMemoryItem(id: string): Promise<boolean>;
  searchMemoryByVector?(embedding: number[], workerId: string, limit: number): Promise<MemoryItem[]>;

  // Workers
  createWorker(worker: StoredWorker): Promise<void>;
  getWorkerByPhone(phone: string): Promise<StoredWorker | null>;
  getWorkerById(id: string): Promise<StoredWorker | null>;
  listWorkers?(): Promise<StoredWorker[]>;

  // Follow-ups
  saveFollowUp(item: FollowUpItem): Promise<void>;
  listFollowUps(workerId?: string): Promise<FollowUpItem[]>;
  completeFollowUp(id: string): Promise<FollowUpItem | null>;
  snoozeFollowUp(id: string, dueDateIso: string, dueText: string): Promise<FollowUpItem | null>;

  // Audit & Maintenance
  logAudit(entry: AuditLogInput): Promise<void>;
  listAuditLogsForTarget?(targetId: string): Promise<Array<AuditLogInput & { createdAt: string }>>;
  deleteAllData(workerId?: string): Promise<void>;
  checkConnection?(): Promise<{ ok: boolean; pgvector: boolean; error?: string }>;
}

export class JsonFileDataStore implements IDataStore {
  public readonly isPostgres = false;
  private dataDir: string;
  private sessionsFile: string;
  private recordsFile: string;
  private memoryFile: string;
  private workersFile: string;
  private followupsFile: string;
  private auditFile: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string = './data') {
    this.dataDir = path.resolve(dataDir);
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    this.sessionsFile = path.join(this.dataDir, 'sessions.json');
    this.recordsFile = path.join(this.dataDir, 'records.json');
    this.memoryFile = path.join(this.dataDir, 'memory.json');
    this.workersFile = path.join(this.dataDir, 'workers.json');
    this.followupsFile = path.join(this.dataDir, 'followups.json');
    this.auditFile = path.join(this.dataDir, 'audit.json');

    this.initFile(this.sessionsFile, []);
    this.initFile(this.recordsFile, []);
    this.initFile(this.workersFile, []);
    this.initFile(this.followupsFile, []);
    this.initFile(this.auditFile, []);
    this.initFile(this.memoryFile, [
      {
        id: 'mem_1',
        workerId: 'default',
        kind: 'term',
        text: 'ANM',
        source: 'worker-approved',
        createdAt: new Date().toISOString(),
        approved: true
      },
      {
        id: 'mem_2',
        workerId: 'default',
        kind: 'term',
        text: 'Anganwadi',
        source: 'worker-approved',
        createdAt: new Date().toISOString(),
        approved: true
      },
      {
        id: 'mem_3',
        workerId: 'default',
        kind: 'place',
        text: 'Kalyanpur',
        source: 'worker-approved',
        createdAt: new Date().toISOString(),
        approved: true
      }
    ]);
  }

  private initFile(filePath: string, defaultContent: unknown) {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(defaultContent, null, 2), 'utf-8');
    }
  }

  private readJson<T>(filePath: string): T {
    try {
      const data = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(data) as T;
    } catch {
      return [] as unknown as T;
    }
  }

  private writeJson<T>(filePath: string, data: T): void {
    const content = JSON.stringify(data, null, 2);
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
    fs.writeFileSync(tmpPath, content, 'utf-8');
    try {
      fs.renameSync(tmpPath, filePath);
    } catch {
      // Windows NTFS file-lock EPERM/EBUSY fallback during rapid test writes
      fs.writeFileSync(filePath, content, 'utf-8');
      try { fs.rmSync(tmpPath, { force: true }); } catch {}
    }
  }

  private withWriteLock<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.writeQueue.then(() => fn());
    this.writeQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  public async saveSession(session: Session): Promise<void> {
    return this.withWriteLock(() => {
      const list = this.readJson<Session[]>(this.sessionsFile);
      const idx = list.findIndex((s) => s.id === session.id);
      if (idx >= 0) {
        list[idx] = session;
      } else {
        list.unshift(session);
      }
      this.writeJson(this.sessionsFile, list);
    });
  }

  public async getSession(id: string): Promise<Session | null> {
    const list = this.readJson<Session[]>(this.sessionsFile);
    return list.find((s) => s.id === id) || null;
  }

  public async getSessionByIdempotencyKey(workerId: string, idempotencyKey: string): Promise<Session | null> {
    const list = this.readJson<Session[]>(this.sessionsFile);
    return list.find((s) => (s.workerId || 'default') === workerId && s.idempotencyKey === idempotencyKey) || null;
  }

  public async listSessions(workerId?: string): Promise<Session[]> {
    const list = this.readJson<Session[]>(this.sessionsFile);
    if (!workerId) return list;
    return list.filter((s) => (s.workerId || 'default') === workerId);
  }

  public async deleteSession(id: string): Promise<boolean> {
    return this.withWriteLock(async () => {
      let list = this.readJson<Session[]>(this.sessionsFile);
      const lenBefore = list.length;
      list = list.filter((s) => s.id !== id);
      this.writeJson(this.sessionsFile, list);
      const records = this.readJson<BeneficiaryRecord[]>(this.recordsFile).filter((r) => r.sessionId !== id);
      this.writeJson(this.recordsFile, records);
      const followups = this.readJson<FollowUpItem[]>(this.followupsFile).filter((f) => f.sessionId !== id);
      this.writeJson(this.followupsFile, followups);
      return list.length < lenBefore;
    });
  }

  public async saveRecords(records: BeneficiaryRecord[]): Promise<void> {
    return this.withWriteLock(() => {
      const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
      for (const r of records) {
        const now = new Date().toISOString();
        const enriched: BeneficiaryRecord = {
          ...r,
          createdAt: r.createdAt || now,
          updatedAt: now
        };
        const idx = list.findIndex((item) => item.id === r.id);
        if (idx >= 0) {
          list[idx] = enriched;
        } else {
          list.push(enriched);
        }
      }
      this.writeJson(this.recordsFile, list);
    });
  }

  public async saveRecord(record: BeneficiaryRecord): Promise<void> {
    await this.saveRecords([record]);
  }

  public async getRecord(id: string): Promise<BeneficiaryRecord | null> {
    const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    return list.find((r) => r.id === id) || null;
  }

  public async getRecordsBySession(sessionId: string): Promise<BeneficiaryRecord[]> {
    const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    return list.filter((r) => r.sessionId === sessionId);
  }

  public async listAllRecords(workerId?: string): Promise<BeneficiaryRecord[]> {
    const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    if (!workerId) return list;
    return list.filter((r) => (r.workerId || 'default') === workerId);
  }

  public async deleteRecord(id: string): Promise<boolean> {
    return this.withWriteLock(async () => {
      const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
      const next = list.filter((r) => r.id !== id);
      if (next.length === list.length) return false;
      this.writeJson(this.recordsFile, next);
      const followups = this.readJson<FollowUpItem[]>(this.followupsFile).filter((f) => f.recordId !== id);
      this.writeJson(this.followupsFile, followups);
      return true;
    });
  }

  public async deleteRecordsBySession(sessionId: string): Promise<void> {
    let list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    list = list.filter((r) => r.sessionId !== sessionId);
    this.writeJson(this.recordsFile, list);
  }

  public async saveMemoryItem(item: MemoryItemWithVector): Promise<void> {
    const list = this.readJson<MemoryItemWithVector[]>(this.memoryFile);
    const idx = list.findIndex((m) => m.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    this.writeJson(this.memoryFile, list);
  }

  public async listMemoryItems(workerId?: string): Promise<MemoryItemWithVector[]> {
    const list = this.readJson<MemoryItemWithVector[]>(this.memoryFile);
    if (!workerId) return list;
    return list.filter((m) => !m.workerId || m.workerId === workerId || m.workerId === 'default');
  }

  public async deleteMemoryItem(id: string): Promise<boolean> {
    let list = this.readJson<MemoryItemWithVector[]>(this.memoryFile);
    const lenBefore = list.length;
    list = list.filter((m) => m.id !== id);
    this.writeJson(this.memoryFile, list);
    return list.length < lenBefore;
  }

  public async createWorker(worker: StoredWorker): Promise<void> {
    const list = this.readJson<StoredWorker[]>(this.workersFile);
    const idx = list.findIndex((w) => w.id === worker.id || w.phone === worker.phone);
    if (idx >= 0) {
      list[idx] = worker;
    } else {
      list.push(worker);
    }
    this.writeJson(this.workersFile, list);
  }

  public async getWorkerByPhone(phone: string): Promise<StoredWorker | null> {
    const list = this.readJson<StoredWorker[]>(this.workersFile);
    return list.find((w) => w.phone === phone) || null;
  }

  public async getWorkerById(id: string): Promise<StoredWorker | null> {
    const list = this.readJson<StoredWorker[]>(this.workersFile);
    return list.find((w) => w.id === id) || null;
  }

  public async listWorkers(): Promise<StoredWorker[]> {
    return this.readJson<StoredWorker[]>(this.workersFile);
  }

  public async saveFollowUp(item: FollowUpItem): Promise<void> {
    const list = this.readJson<FollowUpItem[]>(this.followupsFile);
    const id = item.id || `fu_${item.recordId}`;
    const entry: FollowUpItem = { ...item, id };
    const idx = list.findIndex((f) => f.id === id || f.recordId === item.recordId);
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
    }
    this.writeJson(this.followupsFile, list);
  }

  public async listFollowUps(workerId?: string): Promise<FollowUpItem[]> {
    const list = this.readJson<FollowUpItem[]>(this.followupsFile);
    if (!workerId) return list;
    return list.filter((f) => (f.workerId || 'default') === workerId);
  }

  public async completeFollowUp(id: string): Promise<FollowUpItem | null> {
    const list = this.readJson<FollowUpItem[]>(this.followupsFile);
    const idx = list.findIndex((f) => f.id === id || f.recordId === id);
    if (idx < 0) return null;
    list[idx] = {
      ...list[idx],
      status: 'completed',
      completedAt: new Date().toISOString()
    };
    this.writeJson(this.followupsFile, list);
    return list[idx];
  }

  public async snoozeFollowUp(id: string, dueDateIso: string, dueText: string): Promise<FollowUpItem | null> {
    const list = this.readJson<FollowUpItem[]>(this.followupsFile);
    const idx = list.findIndex((f) => f.id === id || f.recordId === id);
    if (idx < 0) return null;
    list[idx] = {
      ...list[idx],
      dueDateIso,
      dueText,
      status: 'pending'
    };
    this.writeJson(this.followupsFile, list);
    return list[idx];
  }

  public async logAudit(entry: AuditLogInput): Promise<void> {
    const list = this.readJson<Array<AuditLogInput & { createdAt: string }>>(this.auditFile);
    list.unshift({ ...entry, createdAt: new Date().toISOString() });
    if (list.length > 500) list.length = 500;
    this.writeJson(this.auditFile, list);
  }

  public async listAuditLogsForTarget(targetId: string): Promise<Array<AuditLogInput & { createdAt: string }>> {
    const list = this.readJson<Array<AuditLogInput & { createdAt: string }>>(this.auditFile);
    return list.filter((e) => e.targetId === targetId).reverse();
  }

  public async deleteAllData(workerId?: string): Promise<void> {
    if (!workerId) {
      this.writeJson(this.sessionsFile, []);
      this.writeJson(this.recordsFile, []);
      this.writeJson(this.memoryFile, []);
      this.writeJson(this.followupsFile, []);
      return;
    }
    this.writeJson(
      this.sessionsFile,
      this.readJson<Session[]>(this.sessionsFile).filter((s) => (s.workerId || 'default') !== workerId)
    );
    this.writeJson(
      this.recordsFile,
      this.readJson<BeneficiaryRecord[]>(this.recordsFile).filter((r) => (r.workerId || 'default') !== workerId)
    );
    this.writeJson(
      this.memoryFile,
      this.readJson<MemoryItemWithVector[]>(this.memoryFile).filter((m) => (m.workerId || 'default') !== workerId)
    );
    this.writeJson(
      this.followupsFile,
      this.readJson<FollowUpItem[]>(this.followupsFile).filter((f) => (f.workerId || 'default') !== workerId)
    );
  }
}

export class UnavailableDataStore implements IDataStore {
  public readonly isPostgres = false;
  public readonly isUnavailable = true;
  public readonly unavailableReason: string;

  constructor(reason: string) {
    this.unavailableReason = reason;
  }

  private fail(): never {
    const err: any = new Error(`Database unavailable: ${this.unavailableReason}`);
    err.status = 503;
    err.code = 'STORAGE_UNAVAILABLE';
    throw err;
  }

  public async saveSession(): Promise<void> { this.fail(); }
  public async getSession(): Promise<Session | null> { this.fail(); }
  public async getSessionByIdempotencyKey(): Promise<Session | null> { this.fail(); }
  public async listSessions(): Promise<Session[]> { this.fail(); }
  public async deleteSession(): Promise<boolean> { this.fail(); }
  public async saveRecords(): Promise<void> { this.fail(); }
  public async saveRecord(): Promise<void> { this.fail(); }
  public async getRecord(): Promise<BeneficiaryRecord | null> { this.fail(); }
  public async getRecordsBySession(): Promise<BeneficiaryRecord[]> { this.fail(); }
  public async listAllRecords(): Promise<BeneficiaryRecord[]> { this.fail(); }
  public async deleteRecord(): Promise<boolean> { this.fail(); }
  public async deleteRecordsBySession(): Promise<void> { this.fail(); }
  public async saveMemoryItem(): Promise<void> { this.fail(); }
  public async listMemoryItems(): Promise<MemoryItemWithVector[]> { this.fail(); }
  public async deleteMemoryItem(): Promise<boolean> { this.fail(); }
  public async createWorker(): Promise<void> { this.fail(); }
  public async getWorkerByPhone(): Promise<StoredWorker | null> { this.fail(); }
  public async getWorkerById(): Promise<StoredWorker | null> { this.fail(); }
  public async listWorkers(): Promise<StoredWorker[]> { this.fail(); }
  public async saveFollowUp(): Promise<void> { this.fail(); }
  public async listFollowUps(): Promise<FollowUpItem[]> { this.fail(); }
  public async completeFollowUp(): Promise<FollowUpItem | null> { this.fail(); }
  public async snoozeFollowUp(): Promise<FollowUpItem | null> { this.fail(); }
  public async logAudit(): Promise<void> { /* non-fatal when DB unavailable */ }
  public async listAuditLogsForTarget(): Promise<Array<AuditLogInput & { createdAt: string }>> { return []; }
  public async deleteAllData(): Promise<void> { this.fail(); }
  public async checkConnection(): Promise<{ ok: boolean; pgvector: boolean; error?: string }> {
    return { ok: false, pgvector: false, error: this.unavailableReason };
  }
}
