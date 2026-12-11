/**
 * PostgreSQL + pgvector Semantic Memory Service
 * Replaces Hindsight completely.
 *
 * Strict Safety Invariants:
 * 1. NEVER store sensitive beneficiary names, phone numbers, Aadhaar IDs, or clinical/health data in memory.
 * 2. User-isolated by workerId.
 * 3. Supports semantic retrieval, relevance ranking, duplicate detection, and local fallback when PostgreSQL is not configured.
 */

import { MemoryItem } from '@bolbahi/core';
import { IDataStore } from './storage.js';
import { EmbeddingService, cosineSimilarity } from './embedding-service.js';

export interface MemorySuggestion {
  id: string;
  kind: 'term' | 'place' | 'preference';
  text: string;
  source: 'semantic-suggestion';
}

const DEFAULT_SUGGESTIONS: MemorySuggestion[] = [
  { id: 'sug_1', kind: 'place', text: 'Kalyanpur Sub-centre', source: 'semantic-suggestion' },
  { id: 'sug_2', kind: 'term', text: 'VHND (Village Health Nutrition Day)', source: 'semantic-suggestion' },
  { id: 'sug_3', kind: 'term', text: 'Kishori Diwas', source: 'semantic-suggestion' },
  { id: 'sug_4', kind: 'term', text: 'HBNC (Home Based Newborn Care)', source: 'semantic-suggestion' }
];

// Reject PII and clinical/health conditions from general-purpose semantic memory
export function containsSensitivePII(text: string): string | null {
  if (/\b\d{10,}\b/.test(text)) {
    return 'Phone numbers or numeric IDs cannot be stored in general vocabulary memory.';
  }
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) {
    return 'Aadhaar-like 12-digit identifiers cannot be stored in memory.';
  }
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) {
    return 'Email addresses cannot be stored in general vocabulary memory.';
  }
  if (/\b(fever|bleeding|seizure|convulsion|pregnant|pregnancy|garbhwati|garbhini|bukhar|daura|doodh nahi|jwara|kaichal|jwaram|pani|raktha|rathapokku|anemia|anaemia|blood pressure|hypertension|diabetes|sugar|diarrhea|diarrhoea|vomiting|ulti|dast|patient|diagnosis|symptom)\b/i.test(text) ||
      /(बुखार|खून|गर्भवती|दौरे|ಜ್ವರ|ರಕ್ತ|காய்ச்சல்|இரத்த|జ్వరం|రక్త|പനി|രക്ത)/.test(text)) {
    return 'Clinical symptoms or patient conditions belong in protected beneficiary records, not general memory.';
  }
  return null;
}

export class MemoryService {
  constructor(
    private store: IDataStore,
    private embeddings: EmbeddingService = new EmbeddingService()
  ) {}

  public async addMemoryItem(params: {
    workerId: string;
    kind: 'term' | 'place' | 'preference';
    text: string;
    approved?: boolean;
  }): Promise<{ item: MemoryItem; duplicateOf?: MemoryItem }> {
    const cleanText = params.text.trim();
    const piiReason = containsSensitivePII(cleanText);
    if (piiReason) {
      throw new Error(piiReason);
    }

    const existing = await this.store.listMemoryItems(params.workerId);
    const emb = await this.embeddings.embed(cleanText);

    // Duplicate / near-duplicate check
    for (const ex of existing) {
      if (ex.text.toLowerCase() === cleanText.toLowerCase() && ex.kind === params.kind) {
        return { item: ex, duplicateOf: ex };
      }
      if (ex.embedding && ex.embedding.length === emb.vector.length) {
        const sim = cosineSimilarity(ex.embedding, emb.vector);
        if (sim >= 0.94 && ex.kind === params.kind) {
          return { item: ex, duplicateOf: ex };
        }
      }
    }

    const item: MemoryItem & { embedding?: number[] } = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      workerId: params.workerId,
      kind: params.kind,
      text: cleanText,
      source: 'worker-approved',
      createdAt: new Date().toISOString(),
      approved: params.approved !== false,
      embedding: emb.vector
    };

    await this.store.saveMemoryItem(item);
    return { item };
  }

  public async searchMemory(query: string, workerId: string, limit = 8): Promise<MemoryItem[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return this.store.listMemoryItems(workerId);
    }

    const emb = await this.embeddings.embed(cleanQuery);

    if (this.store.searchMemoryByVector) {
      return this.store.searchMemoryByVector(emb.vector, workerId, limit);
    }

    const items = await this.store.listMemoryItems(workerId);
    const scored = await Promise.all(
      items.map(async (item) => {
        const vec = item.embedding || (await this.embeddings.embed(item.text)).vector;
        const sim = cosineSimilarity(emb.vector, vec);
        const exactBoost = item.text.toLowerCase().includes(cleanQuery.toLowerCase()) ? 0.25 : 0;
        return {
          ...item,
          similarityScore: Math.min(1, Number((sim + exactBoost).toFixed(4)))
        };
      })
    );

    return scored
      .sort((a, b) => (b.similarityScore || 0) - (a.similarityScore || 0))
      .slice(0, limit);
  }

  public async getSuggestions(workerId: string): Promise<{
    suggestions: MemorySuggestion[];
    backend: 'postgres-pgvector' | 'local-vector';
    embeddingProvider: string;
    statusMessage: string;
  }> {
    const existing = await this.store.listMemoryItems(workerId);
    const existingTexts = new Set(existing.map((e) => e.text.toLowerCase()));
    const filtered = DEFAULT_SUGGESTIONS.filter((s) => !existingTexts.has(s.text.toLowerCase()));
    const embStatus = this.embeddings.getStatus();
    const backend = this.store.isPostgres ? 'postgres-pgvector' : 'local-vector';

    return {
      suggestions: filtered,
      backend,
      embeddingProvider: `${embStatus.provider} (${embStatus.model})`,
      statusMessage: this.store.isPostgres
        ? `Connected to PostgreSQL + pgvector (${embStatus.provider} embeddings).`
        : `Using local vector similarity (${embStatus.provider} embeddings).`
    };
  }
}
