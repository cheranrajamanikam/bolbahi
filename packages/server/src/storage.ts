import fs from 'fs';
import path from 'path';
import { BeneficiaryRecord, DayCloseSummary, MemoryItem, Session } from '@bolbahi/core';

export interface IDataStore {
  saveSession(session: Session): Promise<void>;
  getSession(id: string): Promise<Session | null>;
  listSessions(): Promise<Session[]>;
  deleteSession(id: string): Promise<boolean>;

  saveRecords(records: BeneficiaryRecord[]): Promise<void>;
  saveRecord(record: BeneficiaryRecord): Promise<void>;
  getRecord(id: string): Promise<BeneficiaryRecord | null>;
  getRecordsBySession(sessionId: string): Promise<BeneficiaryRecord[]>;
  listAllRecords(): Promise<BeneficiaryRecord[]>;
  deleteRecordsBySession(sessionId: string): Promise<void>;

  saveMemoryItem(item: MemoryItem): Promise<void>;
  listMemoryItems(): Promise<MemoryItem[]>;
  deleteMemoryItem(id: string): Promise<boolean>;

  deleteAllData(): Promise<void>;
}

export class JsonFileDataStore implements IDataStore {
  private dataDir: string;
  private sessionsFile: string;
  private recordsFile: string;
  private memoryFile: string;

  constructor(dataDir: string = './data') {
    this.dataDir = path.resolve(dataDir);
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    this.sessionsFile = path.join(this.dataDir, 'sessions.json');
    this.recordsFile = path.join(this.dataDir, 'records.json');
    this.memoryFile = path.join(this.dataDir, 'memory.json');

    this.initFile(this.sessionsFile, []);
    this.initFile(this.recordsFile, []);
    this.initFile(this.memoryFile, [
      // Seed default approved medical terms and place references
      {
        id: 'mem_1',
        kind: 'term',
        text: 'ANM',
        source: 'worker-approved',
        createdAt: new Date().toISOString(),
        approved: true
      },
      {
        id: 'mem_2',
        kind: 'term',
        text: 'Anganwadi',
        source: 'worker-approved',
        createdAt: new Date().toISOString(),
        approved: true
      },
      {
        id: 'mem_3',
        kind: 'place',
        text: 'Kalyanpur',
        source: 'worker-approved',
        createdAt: new Date().toISOString(),
        approved: true
      }
    ]);
  }

  private initFile(filePath: string, defaultContent: any) {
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
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  public async saveSession(session: Session): Promise<void> {
    const list = this.readJson<Session[]>(this.sessionsFile);
    const idx = list.findIndex(s => s.id === session.id);
    if (idx >= 0) {
      list[idx] = session;
    } else {
      list.unshift(session);
    }
    this.writeJson(this.sessionsFile, list);
  }

  public async getSession(id: string): Promise<Session | null> {
    const list = this.readJson<Session[]>(this.sessionsFile);
    return list.find(s => s.id === id) || null;
  }

  public async listSessions(): Promise<Session[]> {
    return this.readJson<Session[]>(this.sessionsFile);
  }

  public async deleteSession(id: string): Promise<boolean> {
    let list = this.readJson<Session[]>(this.sessionsFile);
    const lenBefore = list.length;
    list = list.filter(s => s.id !== id);
    this.writeJson(this.sessionsFile, list);
    await this.deleteRecordsBySession(id);
    return list.length < lenBefore;
  }

  public async saveRecords(records: BeneficiaryRecord[]): Promise<void> {
    const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    for (const r of records) {
      const idx = list.findIndex(item => item.id === r.id);
      if (idx >= 0) {
        list[idx] = r;
      } else {
        list.push(r);
      }
    }
    this.writeJson(this.recordsFile, list);
  }

  public async saveRecord(record: BeneficiaryRecord): Promise<void> {
    await this.saveRecords([record]);
  }

  public async getRecord(id: string): Promise<BeneficiaryRecord | null> {
    const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    return list.find(r => r.id === id) || null;
  }

  public async getRecordsBySession(sessionId: string): Promise<BeneficiaryRecord[]> {
    const list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    return list.filter(r => r.sessionId === sessionId);
  }

  public async listAllRecords(): Promise<BeneficiaryRecord[]> {
    return this.readJson<BeneficiaryRecord[]>(this.recordsFile);
  }

  public async deleteRecordsBySession(sessionId: string): Promise<void> {
    let list = this.readJson<BeneficiaryRecord[]>(this.recordsFile);
    list = list.filter(r => r.sessionId !== sessionId);
    this.writeJson(this.recordsFile, list);
  }

  public async saveMemoryItem(item: MemoryItem): Promise<void> {
    const list = this.readJson<MemoryItem[]>(this.memoryFile);
    const idx = list.findIndex(m => m.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    this.writeJson(this.memoryFile, list);
  }

  public async listMemoryItems(): Promise<MemoryItem[]> {
    return this.readJson<MemoryItem[]>(this.memoryFile);
  }

  public async deleteMemoryItem(id: string): Promise<boolean> {
    let list = this.readJson<MemoryItem[]>(this.memoryFile);
    const lenBefore = list.length;
    list = list.filter(m => m.id !== id);
    this.writeJson(this.memoryFile, list);
    return list.length < lenBefore;
  }

  public async deleteAllData(): Promise<void> {
    this.writeJson(this.sessionsFile, []);
    this.writeJson(this.recordsFile, []);
    this.writeJson(this.memoryFile, []);
  }
}
