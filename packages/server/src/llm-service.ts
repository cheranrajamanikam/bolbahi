/**
 * Configurable Multi-Provider LLM Abstraction
 * Supports: Google Gemini, OpenAI, and Groq.
 * Independent of STT, TTS, and Embedding providers.
 */

export type LLMProviderName = 'gemini' | 'openai' | 'groq';

export interface LLMProviderConfig {
  provider: LLMProviderName;
  baseUrl: string;
  apiKey?: string;
  model: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMCompletionResult {
  content: string;
  provider: LLMProviderName;
  model: string;
}

function sanitizeKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('your_') || trimmed.includes('YOUR_') || trimmed.includes('CHANGE_THIS')) {
    return undefined;
  }
  return trimmed;
}

export class LLMService {
  public getProviderConfig(provider: LLMProviderName): LLMProviderConfig {
    if (provider === 'gemini') {
      return {
        provider: 'gemini',
        baseUrl: process.env.LLM_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai',
        apiKey: sanitizeKey(process.env.GEMINI_API_KEY || process.env.LLM_API_KEY),
        model: process.env.GEMINI_MODEL || process.env.LLM_MODEL || 'gemini-4-hydrogen'
      };
    }
    if (provider === 'openai') {
      return {
        provider: 'openai',
        baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
        apiKey: sanitizeKey(process.env.OPENAI_API_KEY),
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini'
      };
    }
    return {
      provider: 'groq',
      baseUrl: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
      apiKey: sanitizeKey(process.env.GROQ_API_KEY),
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'
    };
  }

  public getConfiguredProviders(): LLMProviderConfig[] {
    const preferred = (process.env.LLM_PROVIDER || 'gemini').toLowerCase() as LLMProviderName;
    const order: LLMProviderName[] = ['gemini', 'openai', 'groq'];
    const sorted = [preferred, ...order.filter((p) => p !== preferred)];
    return sorted
      .map((p) => this.getProviderConfig(p))
      .filter((cfg) => Boolean(cfg.apiKey));
  }

  public async complete(params: {
    messages: ChatMessage[];
    maxTokens?: number;
    temperature?: number;
    jsonMode?: boolean;
    preferredProvider?: LLMProviderName;
  }): Promise<LLMCompletionResult> {
    let candidates = this.getConfiguredProviders();
    if (params.preferredProvider) {
      const pref = this.getProviderConfig(params.preferredProvider);
      if (pref.apiKey) {
        candidates = [pref, ...candidates.filter((c) => c.provider !== pref.provider)];
      }
    }

    if (candidates.length === 0) {
      throw new Error('No LLM provider API key is configured (Gemini, OpenAI, or Groq).');
    }

    let lastError = 'LLM request failed';
    for (const cfg of candidates) {
      try {
        const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.apiKey}`
          },
          body: JSON.stringify({
            model: cfg.model,
            messages: params.messages,
            max_tokens: params.maxTokens ?? 800,
            temperature: params.temperature ?? 0.1,
            ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {})
          }),
          signal: AbortSignal.timeout(15000)
        });

        const data = (await res.json()) as any;
        if (!res.ok) {
          lastError = `${cfg.provider} HTTP ${res.status}: ${data?.error?.message || 'Request failed'}`;
          continue;
        }

        const content = data?.choices?.[0]?.message?.content?.trim();
        if (!content) {
          lastError = `${cfg.provider} returned empty content`;
          continue;
        }

        return {
          content,
          provider: cfg.provider,
          model: cfg.model
        };
      } catch (err: any) {
        lastError = `${cfg.provider}: ${err.message}`;
      }
    }

    throw new Error(lastError);
  }

  public async checkHealth(provider: LLMProviderName): Promise<{
    status: 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'NOT_CONFIGURED';
    configured: boolean;
    latencyMs?: number;
    detail?: string;
    error?: string;
  }> {
    const cfg = this.getProviderConfig(provider);
    if (!cfg.apiKey) {
      return { status: 'NOT_CONFIGURED', configured: false, detail: `No ${provider} API key set.` };
    }

    const t0 = Date.now();
    try {
      // Use lightweight models list endpoint where supported to avoid unnecessary token spend
      const res = await fetch(`${cfg.baseUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        signal: AbortSignal.timeout(8000)
      });
      const latencyMs = Date.now() - t0;

      if (res.ok) {
        return {
          status: 'HEALTHY',
          configured: true,
          latencyMs,
          detail: `Authenticated (${cfg.model})`
        };
      }

      const body = await res.json().catch(() => ({})) as any;
      if (res.status === 401 || res.status === 403) {
        return {
          status: 'UNAVAILABLE',
          configured: true,
          latencyMs,
          error: `Authentication failed (HTTP ${res.status}): invalid API key.`
        };
      }
      if (res.status === 429) {
        return {
          status: 'DEGRADED',
          configured: true,
          latencyMs,
          error: body?.error?.message || 'Rate limit or quota exceeded.'
        };
      }
      return {
        status: 'DEGRADED',
        configured: true,
        latencyMs,
        error: `HTTP ${res.status}: ${body?.error?.message || 'Provider check failed'}`
      };
    } catch (err: any) {
      return {
        status: 'UNAVAILABLE',
        configured: true,
        latencyMs: Date.now() - t0,
        error: err.message || 'Connection failed'
      };
    }
  }
}
