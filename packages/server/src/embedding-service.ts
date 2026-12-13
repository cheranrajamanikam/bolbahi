/**
 * Configurable Embedding Provider (Independent of LLM Provider)
 * Supports:
 * - 'gemini': Google Gemini text-embedding-004 (256-dim)
 * - 'openai': OpenAI text-embedding-3-small (256-dim)
 * - 'local': Deterministic 256-dim character n-gram & token hash vector (zero external deps)
 */

export type EmbeddingProviderName = 'gemini' | 'openai' | 'local';

export interface EmbeddingResult {
  vector: number[];
  provider: EmbeddingProviderName;
  model: string;
}

export const EMBEDDING_DIM = 256;

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function computeLocalEmbedding(text: string, dim = EMBEDDING_DIM): number[] {
  const vec = new Array<number>(dim).fill(0);
  const normalized = text.toLowerCase().trim();
  if (!normalized) return vec;

  // Token + character 3-gram hashing for multilingual/phonetic resilience
  const tokens = normalized.split(/\s+/);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dim;
    vec[idx] += 2.0;
  }

  for (let i = 0; i <= normalized.length - 3; i++) {
    const tri = normalized.slice(i, i + 3);
    let h = 2166136261;
    for (let j = 0; j < tri.length; j++) {
      h ^= tri.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dim;
    vec[idx] += 1.0;
  }

  let norm = 0;
  for (let i = 0; i < dim; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dim; i++) vec[i] /= norm;
  }
  return vec;
}

export class EmbeddingService {
  private provider: EmbeddingProviderName;
  private model: string;

  constructor(provider?: EmbeddingProviderName, model?: string) {
    const envProv = (process.env.EMBEDDING_PROVIDER || '').toLowerCase() as EmbeddingProviderName;
    if (provider) {
      this.provider = provider;
    } else if (envProv === 'gemini' || envProv === 'openai' || envProv === 'local') {
      this.provider = envProv;
    } else if (this.getValidKey(process.env.GEMINI_API_KEY)) {
      this.provider = 'gemini';
    } else if (this.getValidKey(process.env.OPENAI_API_KEY)) {
      this.provider = 'openai';
    } else {
      this.provider = 'local';
    }

    this.model =
      model ||
      process.env.EMBEDDING_MODEL ||
      (this.provider === 'gemini'
        ? 'gemini-embedding-001'
        : this.provider === 'openai'
          ? 'text-embedding-3-small'
          : 'local-ngram-256');
  }

  private getValidKey(key?: string): string | undefined {
    if (!key) return undefined;
    if (key.includes('your_') || key.includes('YOUR_')) return undefined;
    return key;
  }

  public getStatus(): { provider: EmbeddingProviderName; model: string; configured: boolean } {
    const hasKey =
      this.provider === 'local' ||
      (this.provider === 'gemini' && Boolean(this.getValidKey(process.env.GEMINI_API_KEY))) ||
      (this.provider === 'openai' && Boolean(this.getValidKey(process.env.OPENAI_API_KEY)));
    return {
      provider: this.provider,
      model: this.model,
      configured: hasKey
    };
  }

  public async checkHealth(): Promise<{
    status: 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'NOT_CONFIGURED';
    configured: boolean;
    latencyMs?: number;
    detail?: string;
    error?: string;
  }> {
    const st = this.getStatus();
    if (this.provider === 'local') {
      return { status: 'HEALTHY', configured: true, latencyMs: 1, detail: 'Provider: local (local-ngram-256)' };
    }
    if (!st.configured) {
      return { status: 'NOT_CONFIGURED', configured: false, detail: `No valid key for ${this.provider} embeddings.` };
    }
    const t0 = Date.now();
    if (this.provider === 'gemini') {
      const key = this.getValidKey(process.env.GEMINI_API_KEY)!;
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:embedContent?key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: `models/${this.model}`,
            content: { parts: [{ text: 'health check' }] },
            outputDimensionality: EMBEDDING_DIM
          }),
          signal: AbortSignal.timeout(8000)
        });
        const latencyMs = Date.now() - t0;
        if (res.ok) {
          return { status: 'HEALTHY', configured: true, latencyMs, detail: `Provider: gemini (${this.model})` };
        }
        const errBody = (await res.json().catch(() => ({}))) as any;
        return {
          status: res.status === 400 || res.status === 401 || res.status === 403 ? 'UNAVAILABLE' : 'DEGRADED',
          configured: true,
          latencyMs,
          error: `HTTP ${res.status}: ${errBody?.error?.message || 'Embedding check failed'}`
        };
      } catch (err: any) {
        return { status: 'UNAVAILABLE', configured: true, latencyMs: Date.now() - t0, error: err.message };
      }
    }
    return { status: 'HEALTHY', configured: true, detail: `Provider: ${this.provider} (${this.model})` };
  }

  public async embed(text: string): Promise<EmbeddingResult> {
    if (this.provider === 'gemini') {
      const key = this.getValidKey(process.env.GEMINI_API_KEY);
      if (key) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:embedContent?key=${encodeURIComponent(key)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: `models/${this.model}`,
              content: { parts: [{ text }] },
              outputDimensionality: EMBEDDING_DIM
            }),
            signal: AbortSignal.timeout(8000)
          });
          if (res.ok) {
            const data = (await res.json()) as any;
            if (Array.isArray(data?.embedding?.values) && data.embedding.values.length === EMBEDDING_DIM) {
              return { vector: data.embedding.values, provider: 'gemini', model: this.model };
            }
          }
        } catch {
          // Graceful fallback to local deterministic embedding
        }
      }
    }

    if (this.provider === 'openai') {
      const key = this.getValidKey(process.env.OPENAI_API_KEY);
      if (key) {
        try {
          const res = await fetch('https://api.openai.com/v1/embeddings', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${key}`
            },
            body: JSON.stringify({
              model: this.model,
              input: text,
              dimensions: EMBEDDING_DIM
            }),
            signal: AbortSignal.timeout(8000)
          });
          if (res.ok) {
            const data = (await res.json()) as any;
            const vec = data?.data?.[0]?.embedding;
            if (Array.isArray(vec) && vec.length === EMBEDDING_DIM) {
              return { vector: vec, provider: 'openai', model: this.model };
            }
          }
        } catch {
          // Graceful fallback to local deterministic embedding
        }
      }
    }

    return {
      vector: computeLocalEmbedding(text),
      provider: 'local',
      model: 'local-ngram-256'
    };
  }
}
