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

export interface WorkerSessionRecord {
  id: string;
  workerId: string;
  sessionType: 'workspace' | 'worker';
  expiresAt: string;
  revokedAt?: string;
  createdAt?: string;
  lastSeenAt?: string;
}

export interface WorkerPreferencesRecord {
  workerId: string;
  language: string;
  theme: 'light' | 'dark';
  minutesPerVisit: number;
  roleTemplate: 'ASHA' | 'ANM' | 'Anganwadi';
  soundCues: boolean;
  hideNamesOnShare: boolean;
  updatedAt?: string;
}

export interface DailySummaryRecord {
  workerId: string;
  summaryDate: string;
  summaryJson: any;
  aiSummaryText?: string;
  source: 'llm' | 'rules' | 'rules-fallback';
  updatedAt?: string;
}

export interface DatabaseHealthDiagnostics {
  ok: boolean;
  pgvector: boolean;
  activeStorageProvider: 'postgresql' | 'json' | 'unavailable';
  liveConnectionTest: boolean;
  migrationStatus: 'applied' | 'pending' | 'failed' | 'not_applicable';
  migrationVersion: string | null;
  lastSuccessfulConnectionAt: string | null;
  error?: string;
}

export interface IDataStore {
  isPostgres?: boolean;
  isUnavailable?: boolean;
  unavailableReason?: string;
  storageProviderName?: 'postgresql' | 'json' | 'unavailable';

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

  // Audit, Preferences, Sessions, Daily Summaries & Maintenance
  saveWorkerSession?(session: WorkerSessionRecord): Promise<void>;
  getWorkerSession?(id: string): Promise<WorkerSessionRecord | null>;
  revokeWorkerSession?(id: string): Promise<void>;
  getWorkerPreferences?(workerId: string): Promise<WorkerPreferencesRecord | null>;
  saveWorkerPreferences?(prefs: WorkerPreferencesRecord): Promise<WorkerPreferencesRecord>;
  saveDailySummary?(entry: DailySummaryRecord): Promise<void>;
  getDailySummary?(workerId: string, summaryDate: string): Promise<DailySummaryRecord | null>;
  logAudit(entry: AuditLogInput): Promise<void>;
  listAuditLogsForTarget?(targetId: string): Promise<Array<AuditLogInput & { createdAt: string }>>;
  deleteAllData(workerId?: string): Promise<void>;
  checkConnection?(): Promise<DatabaseHealthDiagnostics>;
  getPoolStats?(): { totalCount: number; idleCount: number; waitingCount: number };
}

export class JsonFileDataStore implements IDataStore {
  public readonly isPostgres = false;
  public readonly storageProviderName = 'json' as const;
  private dataDir: string;
  private sessionsFile: string;
  private recordsFile: string;
  private memoryFile: string;
  private workersFile: string;
  private followupsFile: string;
  private auditFile: string;
  private workerSessionsFile: string;
  private preferencesFile: string;
  private dailySummariesFile: string;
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
    this.workerSessionsFile = path.join(this.dataDir, 'worker_sessions.json');
    this.preferencesFile = path.join(this.dataDir, 'worker_preferences.json');
    this.dailySummariesFile = path.join(this.dataDir, 'daily_summaries.json');

    this.initFile(this.sessionsFile, []);
    this.initFile(this.recordsFile, []);
    this.initFile(this.workersFile, []);
    this.initFile(this.followupsFile, []);
    this.initFile(this.auditFile, []);
    this.initFile(this.workerSessionsFile, []);
    this.initFile(this.preferencesFile, []);
    this.initFile(this.dailySummariesFile, []);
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
          // Never overwrite an officially confirmed record with an unconfirmed draft
          if (list[idx].status === 'confirmed' && enriched.status !== 'confirmed') {
            continue;
          }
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

  public async saveWorkerSession(session: WorkerSessionRecord): Promise<void> {
    return this.withWriteLock(() => {
      const list = this.readJson<WorkerSessionRecord[]>(this.workerSessionsFile);
      const idx = list.findIndex((s) => s.id === session.id);
      const next = { ...session, lastSeenAt: new Date().toISOString(), createdAt: session.createdAt || new Date().toISOString() };
      if (idx >= 0) list[idx] = next;
      else list.push(next);
      this.writeJson(this.workerSessionsFile, list);
    });
  }

  public async getWorkerSession(id: string): Promise<WorkerSessionRecord | null> {
    return this.readJson<WorkerSessionRecord[]>(this.workerSessionsFile).find((s) => s.id === id) || null;
  }

  public async revokeWorkerSession(id: string): Promise<void> {
    return this.withWriteLock(() => {
      const list = this.readJson<WorkerSessionRecord[]>(this.workerSessionsFile);
      const idx = list.findIndex((s) => s.id === id);
      if (idx >= 0) {
        list[idx] = { ...list[idx], revokedAt: new Date().toISOString() };
        this.writeJson(this.workerSessionsFile, list);
      }
    });
  }

  public async getWorkerPreferences(workerId: string): Promise<WorkerPreferencesRecord | null> {
    return this.readJson<WorkerPreferencesRecord[]>(this.preferencesFile).find((p) => p.workerId === (workerId || 'default')) || null;
  }

  public async saveWorkerPreferences(prefs: WorkerPreferencesRecord): Promise<WorkerPreferencesRecord> {
    return this.withWriteLock(() => {
      const list = this.readJson<WorkerPreferencesRecord[]>(this.preferencesFile);
      const key = prefs.workerId || 'default';
      const saved: WorkerPreferencesRecord = { ...prefs, workerId: key, updatedAt: new Date().toISOString() };
      const idx = list.findIndex((p) => p.workerId === key);
      if (idx >= 0) list[idx] = saved;
      else list.push(saved);
      this.writeJson(this.preferencesFile, list);
      return saved;
    });
  }

  public async saveDailySummary(entry: DailySummaryRecord): Promise<void> {
    return this.withWriteLock(() => {
      const list = this.readJson<DailySummaryRecord[]>(this.dailySummariesFile);
      const key = entry.workerId || 'default';
      const saved: DailySummaryRecord = { ...entry, workerId: key, updatedAt: new Date().toISOString() };
      const idx = list.findIndex((d) => d.workerId === key && d.summaryDate === entry.summaryDate);
      if (idx >= 0) list[idx] = { ...list[idx], ...saved, aiSummaryText: saved.aiSummaryText ?? list[idx].aiSummaryText };
      else list.push(saved);
      this.writeJson(this.dailySummariesFile, list);
    });
  }

  public async getDailySummary(workerId: string, summaryDate: string): Promise<DailySummaryRecord | null> {
    return (
      this.readJson<DailySummaryRecord[]>(this.dailySummariesFile).find(
        (d) => d.workerId === (workerId || 'default') && d.summaryDate === summaryDate
      ) || null
    );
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
    this.writeJson(
      this.dailySummariesFile,
      this.readJson<DailySummaryRecord[]>(this.dailySummariesFile).filter((d) => (d.workerId || 'default') !== workerId)
    );
  }

  public async checkConnection(): Promise<DatabaseHealthDiagnostics> {
    return {
      ok: true,
      pgvector: false,
      activeStorageProvider: 'json',
      liveConnectionTest: true,
      migrationStatus: 'not_applicable',
      migrationVersion: null,
      lastSuccessfulConnectionAt: new Date().toISOString()
    };
  }
}

export class UnavailableDataStore implements IDataStore {
  public readonly isPostgres = false;
  public readonly isUnavailable = true;
  public readonly storageProviderName = 'unavailable' as const;
  public readonly unavailableReason: string;
  private migrationStatus: 'applied' | 'pending' | 'failed' | 'not_applicable';
  private migrationVersion: string | null;

  constructor(
    reason: string,
    opts?: { migrationStatus?: 'applied' | 'pending' | 'failed' | 'not_applicable'; migrationVersion?: string | null }
  ) {
    this.unavailableReason = reason;
    this.migrationStatus = opts?.migrationStatus || 'failed';
    this.migrationVersion = opts?.migrationVersion ?? null;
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
  public async saveWorkerSession(): Promise<void> { this.fail(); }
  public async getWorkerSession(): Promise<WorkerSessionRecord | null> { this.fail(); }
  public async revokeWorkerSession(): Promise<void> { this.fail(); }
  public async getWorkerPreferences(): Promise<WorkerPreferencesRecord | null> { this.fail(); }
  public async saveWorkerPreferences(): Promise<WorkerPreferencesRecord> { this.fail(); }
  public async saveDailySummary(): Promise<void> { this.fail(); }
  public async getDailySummary(): Promise<DailySummaryRecord | null> { this.fail(); }
  public async logAudit(): Promise<void> { this.fail(); }
  public async listAuditLogsForTarget(): Promise<Array<AuditLogInput & { createdAt: string }>> { this.fail(); }
  public async deleteAllData(): Promise<void> { this.fail(); }
  public async checkConnection(): Promise<DatabaseHealthDiagnostics> {
    return {
      ok: false,
      pgvector: false,
      activeStorageProvider: 'unavailable',
      liveConnectionTest: false,
      migrationStatus: this.migrationStatus,
      migrationVersion: this.migrationVersion,
      lastSuccessfulConnectionAt: null,
      error: this.unavailableReason
    };
  }
}
