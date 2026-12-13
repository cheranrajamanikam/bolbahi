import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  segmentTranscript,
  RulesExtractor,
  LLMExtractor,
  detectRecordIssues,
  computeRecordLifecycleStatus,
  applyCorrection,
  undoLastCorrection,
  confirmRecord,
  reconcileSession,
  generateDayCloseSummary,
  detectVisitsMentionedInTranscript,
  BeneficiaryRecord,
  Session,
  SupportedLanguage
} from '@bolbahi/core';
import { IDataStore } from '../storage.js';
import { redactConnectionError } from '../db/postgres-store.js';
import { STTProvider } from '../stt-service.js';
import { SarvamTTSService } from '../tts-service.js';
import { LLMService } from '../llm-service.js';
import { EmbeddingService } from '../embedding-service.js';
import { MemoryService } from '../memory-service.js';
import { renderHisaabPdf, renderRegisterPdf } from '../pdf-export.js';
import { getExportStrings, normalizeExportLanguage } from '../export-i18n.js';
import {
  extractWorkerId,
  hashPin,
  signWorkerToken,
  signWorkspaceSessionToken,
  toPublicWorker,
  verifyAccessCodeConstantTime,
  verifyPin,
  verifyWorkerToken
} from '../auth-service.js';
import {
  isRequestWorkspaceAuthenticated,
  WORKSPACE_SESSION_COOKIE
} from '../middleware/auth.js';
import { getGreetingForLanguage, processAssistantTurn } from '../assistant-service.js';
import { runTranscriptPipeline } from '../ai-pipeline.js';

function toIstDateString(input?: string | Date): string {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

export interface ApiServices {
  ttsService: SarvamTTSService;
  llmService: LLMService;
  embeddingService: EmbeddingService;
  memoryService: MemoryService;
}

function extractParamId(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0];
  return param || '';
}

function ownsResource(resourceWorkerId: string | undefined, requestWorkerId: string): boolean {
  return (resourceWorkerId || 'default') === requestWorkerId;
}

function getIdempotencyKey(req: Request): string | undefined {
  const h = req.headers['x-idempotency-key'];
  const raw = typeof h === 'string' ? h : (typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : '');
  const clean = raw.trim();
  return clean ? clean.slice(0, 128) : undefined;
}

export function createApiRouter(
  store: IDataStore,
  sttProvider: STTProvider,
  services: ApiServices
): Router {
  const router = Router();
  const rulesExtractor = new RulesExtractor();
  const { ttsService, llmService, embeddingService, memoryService } = services;
  const turnIdempotencyCache = new Map<string, { expiresAt: number; payload: any }>();
  const sessionInFlight = new Map<string, Promise<any>>();

  // Wrap every route handler so async rejections always hit the JSON error handler
  for (const method of ['get', 'post', 'patch', 'delete'] as const) {
    const orig = router[method].bind(router);
    (router as any)[method] = (path: any, ...handlers: any[]) => {
      const wrapped = handlers.map((fn) =>
        typeof fn === 'function'
          ? (req: Request, res: Response, next: NextFunction) => {
              try {
                const out = fn(req, res, next);
                if (out && typeof out.catch === 'function') {
                  out.catch(next);
                }
              } catch (err) {
                next(err);
              }
            }
          : fn
      );
      return orig(path, ...wrapped);
    };
  }

  // ==========================================
  // HEALTH & GENUINE INTEGRATION DIAGNOSTICS
  // ==========================================

  router.get('/health', (_req: Request, res: Response) => {
    if (store.isUnavailable) {
      return res.status(503).json({
        status: 'not_ready',
        service: 'bolbahi-server',
        version: '1.2.0',
        uptime: process.uptime(),
        storage: 'unavailable',
        error: store.unavailableReason,
        timestamp: new Date().toISOString()
      });
    }
    res.json({
      status: 'ok',
      service: 'bolbahi-server',
      version: '1.2.0',
      uptime: process.uptime(),
      storage: store.isPostgres ? 'postgres-pgvector' : 'json-file',
      ...(store.getPoolStats ? { pool: store.getPoolStats() } : {}),
      timestamp: new Date().toISOString()
    });
  });

  router.get('/health/integrations', async (_req: Request, res: Response) => {
    const now = () => new Date().toISOString();
    const results: Record<string, {
      status: 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'NOT_CONFIGURED' | 'TESTING';
      configured: boolean;
      latencyMs?: number;
      error?: string;
      detail?: string;
      checkedAt: string;
      activeStorageProvider?: 'postgresql' | 'json' | 'unavailable';
      liveConnectionTest?: boolean;
      migrationStatus?: 'applied' | 'pending' | 'failed' | 'not_applicable';
      migrationVersion?: string | null;
      lastSuccessfulConnectionAt?: string | null;
    }> = {};

    // 1-3. LLM Providers: Gemini, OpenAI, Groq
    const [geminiRes, openaiRes, groqRes] = await Promise.all([
      llmService.checkHealth('gemini'),
      llmService.checkHealth('openai'),
      llmService.checkHealth('groq')
    ]);
    results.gemini = { ...geminiRes, checkedAt: now() };
    results.openai = { ...openaiRes, checkedAt: now() };
    results.groq = { ...groqRes, checkedAt: now() };

    // 4. Sarvam STT (real lightweight WAV auth check)
    const rawSarvamKey = process.env.SARVAM_API_KEY?.trim();
    const sarvamKey = rawSarvamKey && !rawSarvamKey.includes('your_') ? rawSarvamKey : undefined;
    if (!sarvamKey) {
      results.sarvamStt = {
        status: 'NOT_CONFIGURED',
        configured: false,
        detail: process.env.NODE_ENV === 'production'
          ? 'SARVAM_API_KEY missing. Production STT unavailable.'
          : 'SARVAM_API_KEY missing. Running in development Mock STT mode.',
        checkedAt: now()
      };
    } else {
      const t0 = Date.now();
      try {
        const sampleRate = 16000;
        const numSamples = 1600;
        const dataSize = numSamples * 2;
        const wavBuffer = Buffer.alloc(44 + dataSize);
        wavBuffer.write('RIFF', 0); wavBuffer.writeUInt32LE(36 + dataSize, 4); wavBuffer.write('WAVE', 8);
        wavBuffer.write('fmt ', 12); wavBuffer.writeUInt32LE(16, 16); wavBuffer.writeUInt16LE(1, 20);
        wavBuffer.writeUInt16LE(1, 22); wavBuffer.writeUInt32LE(sampleRate, 24); wavBuffer.writeUInt32LE(sampleRate * 2, 28);
        wavBuffer.writeUInt16LE(2, 32); wavBuffer.writeUInt16LE(16, 34); wavBuffer.write('data', 36); wavBuffer.writeUInt32LE(dataSize, 40);

        const formData = new FormData();
        formData.append('file', new Blob([wavBuffer], { type: 'audio/wav' }), 'health.wav');
        formData.append('model', 'saaras:v3');
        formData.append('language_code', 'hi-IN');

        const r = await fetch('https://api.sarvam.ai/speech-to-text', {
          method: 'POST',
          headers: { 'api-subscription-key': sarvamKey },
          body: formData,
          signal: AbortSignal.timeout(10000)
        });
        const latencyMs = Date.now() - t0;
        const body = (await r.json().catch(() => ({}))) as any;
        if (r.ok) {
          results.sarvamStt = { status: 'HEALTHY', configured: true, latencyMs, detail: 'saaras:v3 authenticated', checkedAt: now() };
        } else if (r.status === 401 || r.status === 403) {
          results.sarvamStt = { status: 'UNAVAILABLE', configured: true, latencyMs, error: 'Invalid Sarvam API key', checkedAt: now() };
        } else {
          results.sarvamStt = {
            status: 'DEGRADED',
            configured: true,
            latencyMs,
            error: `HTTP ${r.status}: ${body?.error?.message || 'Check failed'}`,
            detail: openaiRes.status === 'HEALTHY' ? 'OpenAI Whisper STT fallback active' : undefined,
            checkedAt: now()
          };
        }
      } catch (e: any) {
        results.sarvamStt = {
          status: 'UNAVAILABLE',
          configured: true,
          latencyMs: Date.now() - t0,
          error: e.message,
          detail: openaiRes.status === 'HEALTHY' ? 'OpenAI Whisper STT fallback active' : undefined,
          checkedAt: now()
        };
      }
    }

    // 5. Sarvam TTS
    if (!sarvamKey) {
      results.sarvamTts = {
        status: 'NOT_CONFIGURED',
        configured: false,
        detail: openaiRes.status === 'HEALTHY'
          ? 'OpenAI TTS (tts-1) fallback active; browser SpeechSynthesis backup.'
          : 'Using browser SpeechSynthesis fallback when supported.',
        checkedAt: now()
      };
    } else {
      results.sarvamTts = {
        status: results.sarvamStt.status === 'HEALTHY' ? 'HEALTHY' : results.sarvamStt.status,
        configured: true,
        detail: `Model: ${process.env.SARVAM_TTS_MODEL || 'bulbul:v3'}${openaiRes.status === 'HEALTHY' && results.sarvamStt.status !== 'HEALTHY' ? ' (OpenAI tts-1 fallback active)' : ''}`,
        checkedAt: now()
      };
    }

    // 6 & 7. PostgreSQL + pgvector (live query verified; never healthy just because URL exists)
    const storageMode = (process.env.STORAGE || '').trim().toLowerCase();
    const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
    if (storageMode === 'json') {
      results.postgres = {
        status: hasDatabaseUrl ? 'DEGRADED' : 'NOT_CONFIGURED',
        configured: hasDatabaseUrl,
        activeStorageProvider: 'json',
        liveConnectionTest: false,
        migrationStatus: 'not_applicable',
        migrationVersion: null,
        lastSuccessfulConnectionAt: null,
        detail: 'Explicit STORAGE=json mode active for local development/testing.',
        error: hasDatabaseUrl ? 'DATABASE_URL is set, overridden by explicit STORAGE=json.' : undefined,
        checkedAt: now()
      };
      results.pgvector = {
        status: 'NOT_CONFIGURED',
        configured: false,
        detail: 'Local 256-dim vector cosine similarity active (JSON store).',
        checkedAt: now()
      };
    } else if (store.checkConnection) {
      const t0 = Date.now();
      const dbCheck = await store.checkConnection();
      const latencyMs = Date.now() - t0;
      const migNote = dbCheck.migrationVersion
        ? `migration ${dbCheck.migrationVersion} (${dbCheck.migrationStatus})`
        : `migration status: ${dbCheck.migrationStatus}`;
      if (dbCheck.ok && dbCheck.liveConnectionTest) {
        const migHealthy = dbCheck.migrationStatus === 'applied';
        results.postgres = {
          status: migHealthy ? 'HEALTHY' : 'DEGRADED',
          configured: true,
          latencyMs,
          activeStorageProvider: dbCheck.activeStorageProvider,
          liveConnectionTest: true,
          migrationStatus: dbCheck.migrationStatus,
          migrationVersion: dbCheck.migrationVersion,
          lastSuccessfulConnectionAt: dbCheck.lastSuccessfulConnectionAt,
          detail: `PostgreSQL pool connected · ${migNote}`,
          error: migHealthy ? undefined : dbCheck.error,
          checkedAt: now()
        };
      } else {
        results.postgres = {
          status: 'UNAVAILABLE',
          configured: hasDatabaseUrl,
          latencyMs,
          activeStorageProvider: dbCheck.activeStorageProvider,
          liveConnectionTest: false,
          migrationStatus: dbCheck.migrationStatus,
          migrationVersion: dbCheck.migrationVersion,
          lastSuccessfulConnectionAt: dbCheck.lastSuccessfulConnectionAt,
          detail: `Storage provider: ${dbCheck.activeStorageProvider} · ${migNote}`,
          error: dbCheck.error || store.unavailableReason || 'PostgreSQL live connection check failed.',
          checkedAt: now()
        };
      }
      results.pgvector = dbCheck.ok && dbCheck.pgvector
        ? { status: 'HEALTHY', configured: true, latencyMs, detail: 'pgvector extension active', checkedAt: now() }
        : {
            status: dbCheck.ok ? 'DEGRADED' : 'UNAVAILABLE',
            configured: hasDatabaseUrl,
            latencyMs,
            error: dbCheck.ok ? 'pgvector extension not enabled in database' : (dbCheck.error || 'Database unavailable'),
            checkedAt: now()
          };
    } else {
      results.postgres = {
        status: 'UNAVAILABLE',
        configured: hasDatabaseUrl,
        activeStorageProvider: 'unavailable',
        liveConnectionTest: false,
        migrationStatus: 'failed',
        migrationVersion: null,
        lastSuccessfulConnectionAt: null,
        error: store.unavailableReason || 'PostgreSQL store is not active.',
        checkedAt: now()
      };
      results.pgvector = {
        status: 'UNAVAILABLE',
        configured: hasDatabaseUrl,
        error: 'Database unavailable.',
        checkedAt: now()
      };
    }

    // 8. Embedding provider (live health check)
    const embRes = await embeddingService.checkHealth();
    results.embeddings = { ...embRes, checkedAt: now() };

    // 9. Backend
    results.backend = {
      status: 'HEALTHY',
      configured: true,
      latencyMs: 1,
      detail: `Express server uptime ${Math.round(process.uptime())}s`,
      checkedAt: now()
    };

    // 10. Server Auth / Access Control
    const accessCode = process.env.BOLBAHI_ACCESS_CODE;
    if (!accessCode) {
      results.serverAuth = {
        status: 'NOT_CONFIGURED',
        configured: false,
        detail: 'BOLBAHI_ACCESS_CODE is not set — /api endpoints are open.',
        checkedAt: now()
      };
    } else if (accessCode === 'CHANGE_THIS_TO_A_STRONG_SECRET') {
      results.serverAuth = {
        status: 'DEGRADED',
        configured: true,
        error: 'Default placeholder BOLBAHI_ACCESS_CODE detected. Set a strong secret in .env.',
        checkedAt: now()
      };
    } else {
      results.serverAuth = {
        status: 'HEALTHY',
        configured: true,
        detail: 'Access code & worker token authentication active.',
        checkedAt: now()
      };
    }

    // 11. Frontend-to-backend connectivity (confirmed by this request arriving)
    results.frontendConnectivity = {
      status: 'HEALTHY',
      configured: true,
      detail: 'API reachable from client.',
      checkedAt: now()
    };

    res.json({ integrations: results, timestamp: now() });
  });

  router.get('/auth/session', (req: Request, res: Response) => {
    const expectedCode = process.env.BOLBAHI_ACCESS_CODE;
    res.json({
      authenticated: isRequestWorkspaceAuthenticated(req, expectedCode),
      authRequired: Boolean(expectedCode)
    });
  });

  router.post('/auth/unlock', async (req: Request, res: Response) => {
    const expectedCode = process.env.BOLBAHI_ACCESS_CODE;
    const provided = typeof req.body?.accessCode === 'string' ? req.body.accessCode.trim() : '';

    if (expectedCode && !verifyAccessCodeConstantTime(provided, expectedCode)) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid BolBahi access code. Please check your workspace code and try again.'
        }
      });
    }

    const sessionToken = signWorkspaceSessionToken(60 * 60 * 24 * 7);
    const sessionId = `ws_${sessionToken.slice(0, 24)}`;
    if (!store.isUnavailable && store.saveWorkerSession) {
      await store
        .saveWorkerSession({
          id: sessionId,
          workerId: extractWorkerId(req),
          sessionType: 'workspace',
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
        })
        .catch(() => {});
    }
    const isSecure = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
    res.cookie(WORKSPACE_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      secure: isSecure
    });
    res.json({ unlocked: true, expiresInSeconds: 60 * 60 * 24 * 7 });
  });

  router.post('/auth/lock', async (req: Request, res: Response) => {
    const cookies = (req.headers.cookie || '').split(';').find((c) => c.trim().startsWith(`${WORKSPACE_SESSION_COOKIE}=`));
    const tok = cookies ? cookies.split('=').slice(1).join('=').trim() : '';
    if (tok && !store.isUnavailable && store.revokeWorkerSession) {
      await store.revokeWorkerSession(`ws_${decodeURIComponent(tok).slice(0, 24)}`).catch(() => {});
    }
    res.clearCookie(WORKSPACE_SESSION_COOKIE, { path: '/' });
    res.json({ unlocked: false });
  });

  // ==========================================
  // STATELESS SPEECH & GREETING ROUTES (work even while DB is unavailable)
  // ==========================================

  router.post('/transcribe', async (req: Request, res: Response) => {
    try {
      const audioBuffer = req.body instanceof Buffer ? req.body : Buffer.from(req.body?.audio || '', 'base64');
      const mimeType = (req.headers['content-type'] as string) || 'audio/wav';
      const lang = (req.query.lang as string) || 'hi-IN';
      const mode = (req.query.mode as string) || undefined;

      const result = await sttProvider.transcribeChunk(audioBuffer, mimeType, lang, mode);
      res.json(result);
    } catch (err: any) {
      res.status(502).json({
        error: {
          code: 'TRANSCRIPTION_FAILED',
          provider: sttProvider.name,
          message: err.message || 'Speech to text transcription failed'
        }
      });
    }
  });

  router.post('/tts', async (req: Request, res: Response) => {
    const { text, languageCode, pace } = req.body || {};
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'text is required' } });
    }
    const result = await ttsService.synthesize({ text, languageCode, pace });
    res.json(result);
  });

  router.get('/assistant/greeting', (req: Request, res: Response) => {
    const lang = ((req.query.lang as string) || 'hi') as SupportedLanguage;
    res.json({ greeting: getGreetingForLanguage(lang), language: lang });
  });

  // Block data-mutating/query endpoints cleanly if configured primary DB is unavailable
  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (store.isUnavailable) {
      return res.status(503).json({
        ok: false,
        error: {
          code: 'STORAGE_UNAVAILABLE',
          message: store.unavailableReason || 'Database unavailable — server not ready.'
        }
      });
    }
    next();
  });

  // ==========================================
  // WORKER REGISTRATION & AUTHENTICATION
  // ==========================================

  const registerSchema = z.object({
    name: z.string().min(2).max(80),
    phone: z.string().min(8).max(15),
    role: z.enum(['ASHA', 'ANM', 'Anganwadi', 'Supervisor']).default('ASHA'),
    village: z.string().max(100).optional(),
    preferredLanguage: z.enum(['hi', 'kn', 'ta', 'te', 'ml', 'en', 'hinglish']).default('hi'),
    pin: z.string().min(4).max(20)
  });

  router.post('/auth/register', async (req: Request, res: Response) => {
    try {
      const parsed = registerSchema.parse(req.body);
      const cleanPhone = parsed.phone.replace(/\s+/g, '');
      const existing = await store.getWorkerByPhone(cleanPhone);
      if (existing) {
        return res.status(409).json({
          error: { code: 'WORKER_EXISTS', message: 'A worker with this phone number is already registered.' }
        });
      }

      const worker = {
        id: `wrk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: parsed.name.trim(),
        phone: cleanPhone,
        role: parsed.role,
        village: parsed.village?.trim() || undefined,
        preferredLanguage: parsed.preferredLanguage,
        pinHash: hashPin(parsed.pin),
        createdAt: new Date().toISOString()
      };

      await store.createWorker(worker);
      await store.logAudit({ workerId: worker.id, action: 'WORKER_REGISTERED', targetId: worker.id });

      const publicWorker = toPublicWorker(worker);
      const token = signWorkerToken(publicWorker);
      if (store.saveWorkerSession) {
        await store.saveWorkerSession({
          id: `ws_wrk_${worker.id}_${Date.now()}`,
          workerId: worker.id,
          sessionType: 'worker',
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
        });
      }
      res.status(201).json({ worker: publicWorker, token });
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please check name, phone, and 4+ digit PIN.', details: err.errors } });
      }
      res.status(500).json({ error: { code: 'REGISTRATION_FAILED', message: err.message } });
    }
  });

  const loginSchema = z.object({
    phone: z.string().min(8).max(15),
    pin: z.string().min(4).max(20)
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const cleanPhone = parsed.phone.replace(/\s+/g, '');
      const worker = await store.getWorkerByPhone(cleanPhone);
      if (!worker || !verifyPin(parsed.pin, worker.pinHash)) {
        return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid phone number or PIN.' } });
      }
      const publicWorker = toPublicWorker(worker);
      const token = signWorkerToken(publicWorker);
      if (store.saveWorkerSession) {
        await store.saveWorkerSession({
          id: `ws_wrk_${worker.id}_${Date.now()}`,
          workerId: worker.id,
          sessionType: 'worker',
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
        });
      }
      await store.logAudit({ workerId: worker.id, action: 'WORKER_LOGIN', targetId: worker.id });
      res.json({ worker: publicWorker, token });
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Phone and PIN are required.' } });
      }
      res.status(500).json({ error: { code: 'LOGIN_FAILED', message: err.message } });
    }
  });

  router.get('/auth/me', async (req: Request, res: Response) => {
    const token =
      (req.headers['x-worker-token'] as string) ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '');
    if (!token) {
      return res.json({ worker: null });
    }
    const payload = verifyWorkerToken(token);
    if (!payload) {
      return res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'Session expired. Please sign in again.' } });
    }
    const worker = await store.getWorkerById(payload.sub);
    res.json({ worker: worker ? toPublicWorker(worker) : null });
  });

  // ==========================================
  // WORKER PREFERENCES (Persisted in Postgres)
  // ==========================================

  const preferencesSchema = z.object({
    language: z.enum(['hi', 'kn', 'ta', 'te', 'ml', 'en']).default('hi'),
    theme: z.enum(['light', 'dark']).default('light'),
    minutesPerVisit: z.number().int().min(1).max(60).default(6),
    roleTemplate: z.enum(['ASHA', 'ANM', 'Anganwadi']).default('ASHA'),
    soundCues: z.boolean().default(true),
    hideNamesOnShare: z.boolean().default(true)
  });

  router.get('/preferences', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const saved = await store.getWorkerPreferences?.(workerId);
    res.json({
      preferences: saved || {
        workerId,
        language: 'hi',
        theme: 'light',
        minutesPerVisit: 6,
        roleTemplate: 'ASHA',
        soundCues: true,
        hideNamesOnShare: true
      }
    });
  });

  router.put('/preferences', async (req: Request, res: Response) => {
    try {
      const workerId = extractWorkerId(req);
      const parsed = preferencesSchema.parse(req.body || {});
      const saved = await store.saveWorkerPreferences?.({
        workerId,
        ...parsed
      });
      res.json({ preferences: saved || { workerId, ...parsed } });
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid preferences payload', details: err.errors } });
      }
      res.status(500).json({ error: { code: 'PREFERENCES_ERROR', message: redactConnectionError(err) } });
    }
  });

  // ==========================================
  // CONVERSATIONAL ASSISTANT
  // ==========================================

  router.post('/assistant/turn', async (req: Request, res: Response) => {
    try {
      const workerId = extractWorkerId(req);
      const { sessionId, message, language, history, consentGiven } = req.body || {};
      if (!message || typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'message is required' } });
      }
      const idempKey = getIdempotencyKey(req);
      const cacheKey = idempKey ? `${workerId}:turn:${idempKey}` : undefined;
      if (cacheKey) {
        const cached = turnIdempotencyCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          return res.json(cached.payload);
        }
      }
      const output = await processAssistantTurn(
        {
          workerId,
          sessionId,
          message,
          language: (language || 'hi') as SupportedLanguage,
          consentGiven,
          idempotencyKey: idempKey,
          history
        },
        store,
        llmService
      );
      if (cacheKey) {
        turnIdempotencyCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60_000, payload: output });
      }
      res.json(output);
    } catch (err: any) {
      res.status(err.status || 500).json({
        error: { code: err.code || 'ASSISTANT_ERROR', message: err.message }
      });
    }
  });

  // ==========================================
  // SESSIONS & EXTRACTION
  // ==========================================

  const createSessionSchema = z.object({
    consentGiven: z.boolean(),
    language: z.enum(['hi', 'kn', 'ta', 'te', 'ml', 'en', 'hinglish']).default('hinglish'),
    transcript: z.string().min(1),
    visitsMentioned: z.number().optional()
  });

  router.post('/sessions', async (req: Request, res: Response) => {
    try {
      const parsed = createSessionSchema.parse(req.body);
      if (!parsed.consentGiven) {
        return res.status(400).json({
          error: { code: 'CONSENT_REQUIRED', message: 'Explicit worker consent is required before recording or submitting a session.' }
        });
      }
      const workerId = extractWorkerId(req);
      const idempKey = getIdempotencyKey(req);

      const buildExistingPayload = async (existing: Session) => {
        const recs = await store.getRecordsBySession(existing.id);
        return {
          session: existing,
          records: recs,
          reconciliation: reconcileSession(recs, existing.visitsMentioned),
          summary: generateDayCloseSummary(existing.id, recs, existing.visitsMentioned, undefined, existing.language),
          extractorUsed: existing.extractorUsed === 'llm' ? 'llm' : 'rules',
          deduplicated: true
        };
      };

      if (idempKey && store.getSessionByIdempotencyKey) {
        const existing = await store.getSessionByIdempotencyKey(workerId, idempKey);
        if (existing) {
          return res.status(200).json(await buildExistingPayload(existing));
        }
        const flightKey = `${workerId}:sess:${idempKey}`;
        const pending = sessionInFlight.get(flightKey);
        if (pending) {
          const existingOrResult = await pending;
          return res.status(200).json(existingOrResult);
        }

        const work = (async () => {
          const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
          const pipelineRes = await runTranscriptPipeline({
            transcript: parsed.transcript,
            sessionId,
            workerId,
            language: parsed.language,
            llmService
          });
          const visitsMentioned = parsed.visitsMentioned ?? pipelineRes.visitsMentioned ?? detectVisitsMentionedInTranscript(parsed.transcript);
          const records = pipelineRes.records;
          const session: Session = {
            id: sessionId,
            workerId,
            idempotencyKey: idempKey,
            createdAt: new Date().toISOString(),
            consentGiven: parsed.consentGiven,
            language: parsed.language,
            transcript: parsed.transcript,
            chunkStatus: { total: 1, processed: 1, failed: 0 },
            extractorUsed: pipelineRes.extractorUsed === 'llm' ? 'llm' : 'rules',
            visitsMentioned,
            status: 'active'
          };
          const reconciliation = reconcileSession(records, visitsMentioned);
          const summary = generateDayCloseSummary(sessionId, records, visitsMentioned, undefined, parsed.language);
          await store.saveSession(session);
          await store.saveRecords(records);
          for (const rec of records) {
            if (rec.fields.followUp) {
              await store.saveFollowUp({
                id: `fu_${rec.id}`,
                recordId: rec.id,
                sessionId,
                workerId,
                beneficiaryName: rec.fields.name?.value || 'Unnamed beneficiary',
                note: rec.fields.followUp.value.text,
                dueText: rec.fields.followUp.value.relativeTime || 'Next visit',
                status: 'pending',
                confirmedByWorker: false
              });
            }
          }
          await store.logAudit({ workerId, action: 'SESSION_CREATED', targetId: sessionId, detail: `records=${records.length}` });
          return {
            session,
            records,
            reconciliation,
            summary,
            extractorUsed: pipelineRes.extractorUsed,
            providerDetail: pipelineRes.providerDetail,
            fallbackReason: pipelineRes.fallbackReason
          };
        })();

        sessionInFlight.set(flightKey, work);
        try {
          const result = await work;
          return res.status(201).json(result);
        } finally {
          sessionInFlight.delete(flightKey);
        }
      }

      const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      const pipelineRes = await runTranscriptPipeline({
        transcript: parsed.transcript,
        sessionId,
        workerId,
        language: parsed.language,
        llmService
      });

      const visitsMentioned = parsed.visitsMentioned ?? pipelineRes.visitsMentioned ?? detectVisitsMentionedInTranscript(parsed.transcript);
      const records = pipelineRes.records;

      const session: Session = {
        id: sessionId,
        workerId,
        createdAt: new Date().toISOString(),
        consentGiven: parsed.consentGiven,
        language: parsed.language,
        transcript: parsed.transcript,
        chunkStatus: { total: 1, processed: 1, failed: 0 },
        extractorUsed: pipelineRes.extractorUsed === 'llm' ? 'llm' : 'rules',
        visitsMentioned,
        status: 'active'
      };

      const reconciliation = reconcileSession(records, visitsMentioned);
      const summary = generateDayCloseSummary(sessionId, records, visitsMentioned, undefined, parsed.language);

      await store.saveSession(session);
      await store.saveRecords(records);
      for (const rec of records) {
        if (rec.fields.followUp) {
          await store.saveFollowUp({
            id: `fu_${rec.id}`,
            recordId: rec.id,
            sessionId,
            workerId,
            beneficiaryName: rec.fields.name?.value || 'Unnamed beneficiary',
            note: rec.fields.followUp.value.text,
            dueText: rec.fields.followUp.value.relativeTime || 'Next visit',
            status: 'pending',
            confirmedByWorker: false
          });
        }
      }
      await store.logAudit({ workerId, action: 'SESSION_CREATED', targetId: sessionId, detail: `records=${records.length}` });

      res.status(201).json({
        session,
        records,
        reconciliation,
        summary,
        extractorUsed: pipelineRes.extractorUsed,
        providerDetail: pipelineRes.providerDetail,
        fallbackReason: pipelineRes.fallbackReason
      });
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: err.errors } });
      }
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: err.message } });
    }
  });

  router.get('/sessions', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const list = await store.listSessions(workerId);
    res.json(list);
  });

  router.get('/sessions/:id', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const session = await store.getSession(id);
    if (!session) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
    }
    if (!ownsResource(session.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this session' } });
    }
    const records = await store.getRecordsBySession(session.id);
    const reconciliation = reconcileSession(records, session.visitsMentioned);
    const summary = generateDayCloseSummary(session.id, records, session.visitsMentioned, undefined, session.language);
    res.json({ session, records, reconciliation, summary });
  });

  router.delete('/sessions/:id', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const session = await store.getSession(id);
    if (!session) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
    }
    if (!ownsResource(session.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this session' } });
    }
    await store.deleteSession(id);
    res.json({ success: true, message: 'Session and its records deleted.' });
  });

  router.delete('/data', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    await store.deleteAllData(workerId);
    res.json({ success: true, message: 'BolBahi data wiped.' });
  });

  // ==========================================
  // RECORDS & REGISTER (ALL vs CONFIRMED)
  // ==========================================

  router.get('/records', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    let records = await store.listAllRecords(workerId);

    const view = typeof req.query.view === 'string' ? req.query.view : 'all';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    if (view === 'confirmed') {
      records = records.filter((r) => r.status === 'confirmed');
    }
    if (statusFilter && statusFilter !== 'all') {
      records = records.filter((r) => r.status === statusFilter);
    }
    if (dateFilter) {
      records = records.filter((r) => (r.createdAt || '').startsWith(dateFilter));
    }
    if (search) {
      records = records.filter((r) =>
        (r.fields.name?.value || '').toLowerCase().includes(search) ||
        (r.fields.place?.value || '').toLowerCase().includes(search) ||
        r.segmentTranscript.toLowerCase().includes(search)
      );
    }

    res.json(records);
  });

  router.patch('/records/:id', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
    if (!ownsResource(record.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this record' } });
    }

    const body = req.body || {};
    const makeCorrection = (field: string, oldVal: any, newVal: any) => {
      record.corrections.push({
        id: `corr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        field,
        oldValue: oldVal,
        newValue: newVal,
        method: 'text',
        quote: typeof newVal === 'string' ? newVal : JSON.stringify(newVal),
        timestamp: new Date().toISOString()
      });
    };

    if (typeof body.name === 'string') {
      makeCorrection('name', record.fields.name?.value, body.name);
      record.fields.name = body.name.trim()
        ? { value: body.name.trim(), offsets: [0, 0], quote: body.name.trim(), certainty: 'explicit' }
        : undefined;
    }
    if (body.beneficiaryType) {
      makeCorrection('beneficiaryType', record.fields.beneficiaryType?.value, body.beneficiaryType);
      record.fields.beneficiaryType = {
        value: body.beneficiaryType,
        offsets: [0, 0],
        quote: String(body.beneficiaryType),
        certainty: 'explicit'
      };
    }
    if (typeof body.place === 'string') {
      makeCorrection('place', record.fields.place?.value, body.place);
      record.fields.place = body.place.trim()
        ? { value: body.place.trim(), offsets: [0, 0], quote: body.place.trim(), certainty: 'explicit' }
        : undefined;
    }
    if (body.gestation && body.gestation.value) {
      makeCorrection('gestation', record.fields.gestation?.value, body.gestation);
      record.fields.gestation = {
        value: body.gestation,
        offsets: [0, 0],
        quote: `${body.gestation.value} ${body.gestation.unit}`,
        certainty: 'explicit'
      };
    }
    if (body.age && body.age.value) {
      makeCorrection('age', record.fields.age?.value, body.age);
      record.fields.age = {
        value: body.age,
        offsets: [0, 0],
        quote: `${body.age.value} ${body.age.unit}`,
        certainty: 'explicit'
      };
    }
    if (body.followUp && typeof body.followUp.text === 'string') {
      makeCorrection('followUp', record.fields.followUp?.value, body.followUp);
      record.fields.followUp = {
        value: body.followUp,
        offsets: [0, 0],
        quote: body.followUp.text,
        certainty: 'explicit'
      };
    }

    const allRecords = await store.getRecordsBySession(record.sessionId);
    record.issues = detectRecordIssues(record, allRecords);
    if (record.status !== 'confirmed') {
      record.status = computeRecordLifecycleStatus(record);
    }

    await store.saveRecord(record);
    await store.logAudit({
      workerId,
      action: 'RECORD_EDITED',
      targetId: record.id,
      detail: `fields=${Object.keys(body).filter((k) => body[k] !== undefined).join(',') || 'edit'}`
    });
    if (record.fields.followUp?.value?.text && (body.followUp || body.name)) {
      await store.saveFollowUp({
        id: `fu_${record.id}`,
        recordId: record.id,
        sessionId: record.sessionId,
        workerId: record.workerId || workerId,
        beneficiaryName: record.fields.name?.value || 'Unnamed beneficiary',
        note: record.fields.followUp.value.text,
        dueText: record.fields.followUp.value.relativeTime || 'Next visit',
        status: 'pending',
        confirmedByWorker: false
      });
    }
    res.json({ record });
  });

  router.post('/records/:id/correct', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
    if (!ownsResource(record.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this record' } });
    }
    const text = req.body?.text;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Correction text is required' } });
    }
    const method = req.body?.method === 'text' ? 'text' : 'voice';
    const { updatedRecord, correction } = applyCorrection(record, text, method);
    const allRecords = await store.getRecordsBySession(record.sessionId);
    updatedRecord.issues = detectRecordIssues(updatedRecord, allRecords);
    if (updatedRecord.status !== 'confirmed') {
      updatedRecord.status = computeRecordLifecycleStatus(updatedRecord);
    }
    await store.saveRecord(updatedRecord);
    await store.logAudit({
      workerId,
      action: 'RECORD_CORRECTED',
      targetId: updatedRecord.id,
      detail: `${correction.field} (${method}): ${typeof correction.newValue === 'object' ? JSON.stringify(correction.newValue) : correction.newValue}`
    });
    res.json({ record: updatedRecord, correction });
  });

  router.post('/records/:id/answer', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
    if (!ownsResource(record.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this record' } });
    }
    const { field, value } = req.body;
    if (!field || value === undefined) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Field and value are required' } });
    }
    if (field === 'name') {
      record.fields.name = { value: String(value), offsets: [0, 0], quote: String(value), certainty: 'explicit' };
    } else if (field === 'beneficiaryType') {
      record.fields.beneficiaryType = { value, offsets: [0, 0], quote: String(value), certainty: 'explicit' };
    } else if (field === 'gestation') {
      record.fields.gestation = { value, offsets: [0, 0], quote: `${value.value} ${value.unit}`, certainty: 'explicit' };
    } else if (field === 'age') {
      record.fields.age = { value, offsets: [0, 0], quote: `${value.value} ${value.unit}`, certainty: 'explicit' };
    } else if (field === 'place') {
      record.fields.place = { value: String(value), offsets: [0, 0], quote: String(value), certainty: 'explicit' };
    }

    const allRecords = await store.getRecordsBySession(record.sessionId);
    record.issues = detectRecordIssues(record, allRecords);
    if (record.status !== 'confirmed') {
      record.status = computeRecordLifecycleStatus(record);
    }
    await store.saveRecord(record);
    if (record.fields.followUp?.value?.text && (field === 'name' || field === 'followUp')) {
      await store.saveFollowUp({
        id: `fu_${record.id}`,
        recordId: record.id,
        sessionId: record.sessionId,
        workerId: record.workerId || workerId,
        beneficiaryName: record.fields.name?.value || 'Unnamed beneficiary',
        note: record.fields.followUp.value.text,
        dueText: record.fields.followUp.value.relativeTime || 'Next visit',
        status: 'pending',
        confirmedByWorker: false
      });
    }
    res.json({ record });
  });

  router.post('/records/:id/confirm', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
    if (!ownsResource(record.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this record' } });
    }
    const allRecords = await store.getRecordsBySession(record.sessionId);
    const confirmRes = confirmRecord(record, allRecords);
    if (!confirmRes.success) {
      return res.status(409).json({
        error: {
          code: 'RECORD_CONFIRMATION_BLOCKED',
          message: 'Cannot confirm record due to unresolved blocking issues.',
          blockingReasons: confirmRes.blockingReasons
        },
        record,
        issues: confirmRes.issues
      });
    }
    await store.saveRecord(record);
    await store.logAudit({ workerId: extractWorkerId(req), action: 'RECORD_CONFIRMED', targetId: record.id });
    res.json({ success: true, record });
  });

  router.post('/records/:id/undo', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
    if (!ownsResource(record.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this record' } });
    }
    const reverted = undoLastCorrection(record);
    const allRecords = await store.getRecordsBySession(record.sessionId);
    reverted.issues = detectRecordIssues(reverted, allRecords);
    if (reverted.status !== 'confirmed') {
      reverted.status = computeRecordLifecycleStatus(reverted);
    }
    await store.saveRecord(reverted);
    await store.logAudit({
      workerId,
      action: 'RECORD_UNDONE',
      targetId: reverted.id,
      detail: 'Reverted last correction'
    });
    res.json({ success: true, record: reverted });
  });

  router.get('/records/:id/history', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
    if (!ownsResource(record.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this record' } });
    }

    const audits = store.listAuditLogsForTarget ? await store.listAuditLogsForTarget(record.id) : [];
    const whoLabel = record.workerId && record.workerId !== 'default' ? record.workerId : 'Worker (Default)';
    const timeline: Array<{ who: string; what: string; when: string; detail: string }> = [
      {
        who: whoLabel,
        what: 'RECORD_CAPTURED',
        when: record.createdAt || new Date().toISOString(),
        detail: `Captured visit (${record.fields.name?.value || 'Unnamed'})`
      }
    ];
    for (const c of record.corrections || []) {
      timeline.push({
        who: whoLabel,
        what: `CORRECTION_${c.method.toUpperCase()}`,
        when: c.timestamp,
        detail: `Changed ${c.field} -> ${typeof c.newValue === 'object' ? JSON.stringify(c.newValue) : String(c.newValue)}`
      });
    }
    for (const a of audits) {
      timeline.push({
        who: a.workerId || whoLabel,
        what: a.action,
        when: a.createdAt,
        detail: a.detail || a.action
      });
    }
    if (record.confirmedAt && !audits.some((a) => a.action === 'RECORD_CONFIRMED')) {
      timeline.push({
        who: whoLabel,
        what: 'RECORD_CONFIRMED',
        when: record.confirmedAt,
        detail: 'Record officially confirmed'
      });
    }

    timeline.sort((a, b) => a.when.localeCompare(b.when));
    res.json({ recordId: record.id, appendOnly: true, history: timeline });
  });

  router.get('/records/:id/continuity', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
    if (!ownsResource(record.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this record' } });
    }
    const targetName = record.fields.name?.value?.trim().toLowerCase();
    if (!targetName) {
      return res.json({ referenceOnly: true, priorConfirmedVisits: [], outstandingFollowUps: [] });
    }
    const allRecords = await store.listAllRecords(workerId);
    const priorConfirmedVisits = allRecords
      .filter(
        (r) =>
          r.id !== record.id &&
          r.status === 'confirmed' &&
          r.fields.name?.value?.trim().toLowerCase() === targetName
      )
      .slice(0, 5)
      .map((r) => ({
        recordId: r.id,
        sessionId: r.sessionId,
        confirmedAt: r.confirmedAt || r.createdAt,
        place: r.fields.place?.value,
        beneficiaryType: r.fields.beneficiaryType?.value,
        detail: r.fields.gestation?.value.raw || r.fields.age?.value.raw,
        visitPurpose: r.fields.visitPurpose?.value
      }));
    const allFollowUps = await store.listFollowUps(workerId);
    const outstandingFollowUps = allFollowUps
      .filter(
        (f) =>
          f.status !== 'completed' &&
          f.recordId !== record.id &&
          f.beneficiaryName.trim().toLowerCase() === targetName
      )
      .map((f) => ({
        id: f.id || f.recordId,
        recordId: f.recordId,
        note: f.note,
        dueText: f.dueText,
        confirmedByWorker: Boolean(f.confirmedByWorker)
      }));

    res.json({
      referenceOnly: true,
      beneficiaryName: record.fields.name?.value,
      priorConfirmedVisits,
      outstandingFollowUps
    });
  });

  router.post('/flags/:id/acknowledge', async (req: Request, res: Response) => {
    const flagId = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const allRecords = await store.listAllRecords(workerId);
    let foundRecord: BeneficiaryRecord | null = null;
    for (const r of allRecords) {
      const flag = r.dangerFlags.find((f) => f.id === flagId);
      if (flag) {
        flag.acknowledged = true;
        flag.acknowledgedAt = new Date().toISOString();
        foundRecord = r;
        break;
      }
    }
    if (!foundRecord) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Danger flag not found' } });
    }
    await store.saveRecord(foundRecord);
    res.json({ success: true, record: foundRecord });
  });

  router.get('/sessions/:id/reconciliation', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const session = await store.getSession(id);
    if (!session) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
    }
    if (!ownsResource(session.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this session' } });
    }
    const records = await store.getRecordsBySession(session.id);
    res.json(reconcileSession(records, session.visitsMentioned));
  });

  // ==========================================
  // FOLLOW-UPS & AAJ KA HISAAB
  // ==========================================

  router.get('/actions', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const records = await store.listAllRecords(workerId);
    const savedFollowUps = await store.listFollowUps(workerId);
    const openDangerFlags: Array<any> = [];
    const followUps: Array<any> = [...savedFollowUps];

    for (const r of records) {
      for (const flag of r.dangerFlags) {
        if (!flag.acknowledged) {
          openDangerFlags.push({
            ...flag,
            recordId: r.id,
            sessionId: r.sessionId,
            beneficiaryName: r.fields.name?.value || 'Unknown'
          });
        }
      }
      if (r.fields.followUp && !followUps.some((f) => f.recordId === r.id)) {
        followUps.push({
          id: `fu_${r.id}`,
          recordId: r.id,
          sessionId: r.sessionId,
          beneficiaryName: r.fields.name?.value || 'Unknown',
          note: r.fields.followUp.value.text,
          dueText: r.fields.followUp.value.relativeTime || 'Next visit',
          status: 'pending',
          confirmedByWorker: false
        });
      }
    }

    res.json({ openDangerFlags, followUps });
  });

  router.post('/followups/:id/confirm', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const list = await store.listFollowUps(workerId);
    const item = list.find((f) => f.id === id || f.recordId === id);
    if (!item) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Follow-up not found' } });
    }
    const updated = {
      ...item,
      confirmedByWorker: true,
      dueDateIso: req.body?.dueDateIso || item.dueDateIso
    };
    await store.saveFollowUp(updated);
    res.json({ followUp: updated });
  });

  router.post('/followups/:id/complete', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const list = await store.listFollowUps(workerId);
    const item = list.find((f) => f.id === id || f.recordId === id);
    if (!item) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Follow-up not found' } });
    }
    const updated = await store.completeFollowUp(id);
    if (!updated) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Follow-up not found' } });
    }
    res.json({ followUp: updated });
  });

  router.post('/followups/:id/snooze', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const daysRaw = Number(req.body?.snoozeDays ?? 1);
    const snoozeDays = Number.isFinite(daysRaw) ? Math.min(30, Math.max(1, Math.round(daysRaw))) : 1;

    const list = await store.listFollowUps(workerId);
    const item = list.find((f) => f.id === id || f.recordId === id);
    if (!item) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Follow-up not found' } });
    }

    const baseIst = new Date(`${toIstDateString()}T00:00:00Z`);
    baseIst.setUTCDate(baseIst.getUTCDate() + snoozeDays);
    const targetIso = baseIst.toISOString().slice(0, 10);
    const dueText = `Snoozed (+${snoozeDays}d until ${targetIso})`;

    const updated = await store.snoozeFollowUp(id, targetIso, dueText);
    if (!updated) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Follow-up not found' } });
    }
    await store.logAudit({
      workerId,
      action: 'followups.snooze',
      targetId: id,
      detail: `Snoozed by ${snoozeDays} day(s) until ${targetIso}`
    });
    res.json({ followUp: updated });
  });

  router.get('/aaj-ka-hisaab', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const rawLang = typeof req.query.lang === 'string' && req.query.lang.trim() ? req.query.lang.trim() : undefined;
    const lang = normalizeExportLanguage(rawLang || 'en');
    const summaryLang = rawLang ? lang : 'hi';
    const exp = getExportStrings(lang);
    const targetDate = typeof req.query.date === 'string' && req.query.date.trim()
      ? req.query.date.trim()
      : toIstDateString();
    const [allRecords, allSessions, allFollowUps] = await Promise.all([
      store.listAllRecords(workerId),
      store.listSessions(workerId),
      store.listFollowUps(workerId)
    ]);

    const todayRecords = allRecords.filter((r) => {
      if (!r.createdAt) return true;
      return toIstDateString(r.createdAt) === targetDate;
    });
    const todaySessions = allSessions.filter((s) => !s.createdAt || toIstDateString(s.createdAt) === targetDate);
    const summedMentions = todaySessions.reduce((acc, s) => acc + (s.visitsMentioned || 0), 0);
    const visitsMentioned = summedMentions > 0 ? Math.max(summedMentions, todayRecords.length) : todayRecords.length;
    const latestSessionId = todaySessions[0]?.id;

    const uniqueNames = new Set(
      todayRecords
        .map((r) => r.fields.name?.value?.trim().toLowerCase())
        .filter((n): n is string => Boolean(n))
    );

    const servicesRecorded = todayRecords.flatMap((r) => [
      ...r.fields.vaccinationsGiven.map((v) => v.value),
      ...r.fields.vaccinationsPlanned.map((v) => `${v.value}`),
      ...(r.fields.serviceProvided || []).map((s) => s.value),
      ...(r.fields.medicineOrSupplement || []).map((m) => `${m.value}`)
    ]);

    const confirmedCount = todayRecords.filter((r) => r.status === 'confirmed').length;
    const incompleteCount = todayRecords.filter((r) => r.status === 'incomplete' || r.status === 'captured' || r.status === 'draft').length;
    const awaitingReviewCount = todayRecords.filter((r) => r.status === 'awaiting_review' || r.status === 'ready_for_confirmation').length;
    const openDangerFlags = todayRecords.flatMap((r) =>
      r.dangerFlags.filter((f) => !f.acknowledged).map((f) => ({ ...f, recordId: r.id, beneficiaryName: r.fields.name?.value || exp.unnamedEntry }))
    );
    const followUps = allFollowUps.filter((f) => f.status !== 'completed');

    const beneficiarySummaries = todayRecords.map((r, idx) => {
      const name = r.fields.name?.value || `${exp.unnamedEntry} ${idx + 1}`;
      const rawType = r.fields.beneficiaryType?.value || 'unspecified';
      const typeLabel = exp.beneficiaryTypes[rawType] || rawType.replace('_', ' ');
      const detail = r.fields.gestation?.value.raw || r.fields.age?.value.raw;
      const place = r.fields.place?.value;
      const parts = [typeLabel, detail, place ? `${exp.locationLabel}: ${place}` : undefined].filter(Boolean);
      const fu = r.fields.followUp?.value.text ? `${exp.followUpLabel}: ${r.fields.followUp.value.text}` : undefined;
      return {
        recordId: r.id,
        name,
        status: r.status,
        type: r.fields.beneficiaryType?.value,
        place,
        summary: [...parts, fu].filter(Boolean).join(' · ')
      };
    });

    const areaBuckets = new Map<string, { area: string; totalCount: number; confirmedCount: number }>();
    for (const r of todayRecords) {
      const area = r.fields.place?.value?.trim() || 'Unspecified Village';
      const entry = areaBuckets.get(area) || { area, totalCount: 0, confirmedCount: 0 };
      entry.totalCount++;
      if (r.status === 'confirmed') entry.confirmedCount++;
      areaBuckets.set(area, entry);
    }
    const areaSummary = Array.from(areaBuckets.values()).sort((a, b) => b.totalCount - a.totalCount);

    const deterministicSummaryObj = generateDayCloseSummary(
      latestSessionId || 'today',
      todayRecords,
      visitsMentioned,
      undefined,
      summaryLang
    );

    const payload = {
      date: targetDate,
      visitsMentioned,
      latestSessionId,
      totalVisitEntries: todayRecords.length,
      uniqueBeneficiariesCount: uniqueNames.size,
      unnamedEntriesCount: todayRecords.filter((r) => !r.fields.name?.value).length,
      confirmedCount,
      incompleteCount,
      awaitingReviewCount,
      servicesRecorded,
      openDangerFlags,
      pendingFollowUps: followUps,
      beneficiarySummaries,
      areaSummary,
      deterministicDailySummary: deterministicSummaryObj.spokenSummaryText,
      records: todayRecords
    };
    await store.saveDailySummary?.({
      workerId,
      summaryDate: targetDate,
      summaryJson: {
        ...payload,
        records: todayRecords.map((r) => r.id)
      },
      source: 'rules'
    });
    res.json(payload);
  });

  router.get('/supervisor/overview', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const worker = workerId !== 'default' ? await store.getWorkerById(workerId) : null;
    if (!worker || (worker.role !== 'Supervisor' && worker.role !== 'ANM')) {
      return res.status(403).json({
        error: {
          code: 'SUPERVISOR_REQUIRED',
          message: 'Supervisor or ANM account sign-in is required to view supervisor analytics.'
        }
      });
    }

    const todayIso = toIstDateString();
    const [allRecords, allFollowUps, workers] = await Promise.all([
      store.listAllRecords(),
      store.listFollowUps(),
      store.listWorkers ? store.listWorkers() : Promise.resolve([])
    ]);

    const confirmedRecords = allRecords.filter((r) => r.status === 'confirmed');
    const confirmedRecIds = new Set(confirmedRecords.map((r) => r.id));
    const confirmedVisitsToday = confirmedRecords.filter((r) => !r.createdAt || toIstDateString(r.createdAt) === todayIso).length;
    const pendingReviewsCount = allRecords.filter((r) => r.status !== 'confirmed').length;

    const overdueConfirmedFollowUps = allFollowUps
      .filter((f) =>
        f.status !== 'completed' &&
        confirmedRecIds.has(f.recordId) &&
        Boolean(f.dueDateIso && f.dueDateIso < todayIso)
      )
      .map((f) => ({
        id: f.id || f.recordId,
        recordId: f.recordId,
        workerId: f.workerId || 'default',
        beneficiaryName: f.beneficiaryName,
        dueDateIso: f.dueDateIso,
        dueText: f.dueText,
        note: f.note
      }));

    const workerMeta = new Map(workers.map((w) => [w.id, w]));
    const workerBuckets = new Map<string, { workerId: string; workerName: string; role: string; confirmedToday: number; totalConfirmed: number; pendingReviews: number }>();

    for (const r of allRecords) {
      const wid = r.workerId || 'default';
      const meta = workerMeta.get(wid);
      const bucket = workerBuckets.get(wid) || {
        workerId: wid,
        workerName: meta?.name || (wid === 'default' ? 'Default Workspace' : wid),
        role: meta?.role || 'ASHA',
        confirmedToday: 0,
        totalConfirmed: 0,
        pendingReviews: 0
      };
      if (r.status === 'confirmed') {
        bucket.totalConfirmed++;
        if (!r.createdAt || toIstDateString(r.createdAt) === todayIso) {
          bucket.confirmedToday++;
        }
      } else {
        bucket.pendingReviews++;
      }
      workerBuckets.set(wid, bucket);
    }

    const areaMap = new Map<string, number>();
    for (const r of confirmedRecords) {
      const area = r.fields.place?.value?.trim() || 'Unspecified Village';
      areaMap.set(area, (areaMap.get(area) || 0) + 1);
    }

    res.json({
      date: todayIso,
      confirmedOnly: true,
      role: worker.role,
      confirmedVisitsToday,
      totalConfirmed: confirmedRecords.length,
      pendingReviewsCount,
      overdueFollowUpsCount: overdueConfirmedFollowUps.length,
      overdueFollowUps: overdueConfirmedFollowUps,
      perWorker: Array.from(workerBuckets.values()).sort((a, b) => b.totalConfirmed - a.totalConfirmed),
      areaCounts: Array.from(areaMap.entries())
        .map(([area, confirmedCount]) => ({ area, confirmedCount }))
        .sort((a, b) => b.confirmedCount - a.confirmedCount)
    });
  });

  router.post('/records/translate', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const TranslateSchema = z.object({
      recordIds: z.array(z.string().min(1)).min(1).max(30),
      targetLang: z.enum(['en', 'hi', 'kn', 'ta', 'te', 'ml'])
    });
    const parsed = TranslateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', details: parsed.error.errors } });
    }
    const { recordIds, targetLang } = parsed.data;
    const allRecords = await store.listAllRecords(workerId);
    const idSet = new Set(recordIds);
    const targets = allRecords.filter((r) => idSet.has(r.id));
    if (targets.length === 0) {
      return res.json({ targetLang, machineTranslated: true, translations: {} });
    }

    const langNames: Record<string, string> = {
      en: 'English',
      hi: 'Hindi (Devanagari script)',
      kn: 'Kannada',
      ta: 'Tamil',
      te: 'Telugu',
      ml: 'Malayalam'
    };

    const payload = targets.map((r) => ({
      id: r.id,
      name: r.fields.name?.value || '',
      place: r.fields.place?.value || '',
      gestation: r.fields.gestation?.value.raw || '',
      age: r.fields.age?.value.raw || '',
      symptoms: r.fields.symptoms.map((s) => s.value),
      vaccinationsGiven: r.fields.vaccinationsGiven.map((v) => v.value),
      vaccinationsPlanned: r.fields.vaccinationsPlanned.map((v) => v.value),
      followUp: r.fields.followUp?.value.text || '',
      segmentTranscript: r.segmentTranscript.slice(0, 320)
    }));

    try {
      const completion = await llmService.complete({
        preferredProvider: 'gemini',
        jsonMode: true,
        temperature: 0.1,
        maxTokens: 1600,
        messages: [
          {
            role: 'system',
            content: `You are a neutral administrative translator. Translate the values inside each record object from RECORDS_JSON into ${langNames[targetLang] || targetLang}.
Return valid JSON matching: { "translations": { "<recordId>": { "name": string, "place": string, "gestation": string, "age": string, "symptoms": string[], "vaccinationsGiven": string[], "vaccinationsPlanned": string[], "followUp": string, "segmentTranscript": string } } }.
RULES:
- Preserve numbers, dates, vaccine codes, and empty strings accurately.
- Transliterate or preserve personal names and village names naturally in ${langNames[targetLang]}.
- NEVER invent symptoms, diagnoses, or clinical recommendations.
- Never omit any record ID.`
          },
          {
            role: 'user',
            content: `RECORDS_JSON=${JSON.stringify(payload)}`
          }
        ]
      });

      let cleaned = completion.content.trim();
      const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fence && fence[1]) cleaned = fence[1].trim();
      const parsedJson = JSON.parse(cleaned);
      const translationsMap =
        parsedJson && typeof parsedJson.translations === 'object' && parsedJson.translations
          ? parsedJson.translations
          : {};

      res.json({
        targetLang,
        machineTranslated: true,
        provider: completion.provider,
        model: completion.model,
        translations: translationsMap
      });
    } catch (err: any) {
      res.status(503).json({
        error: {
          code: 'TRANSLATION_UNAVAILABLE',
          message: err?.message || 'Gemini translation service unavailable.'
        }
      });
    }
  });

  // ==========================================
  // CSV EXPORT
  // ==========================================

  router.get('/export.csv', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
    const view = req.query.view === 'all' ? 'all' : 'confirmed';
    const lang = normalizeExportLanguage(typeof req.query.lang === 'string' ? req.query.lang : 'en');
    const exp = getExportStrings(lang);
    const asciiScopeLabel = view === 'all' ? 'All Records (Includes Drafts)' : 'Officially Confirmed Only';
    const localizedScopeLabel = view === 'all' ? exp.scopeAll : exp.scopeConfirmed;
    let records = await store.listAllRecords(workerId);

    if (view !== 'all') {
      records = records.filter((r) => r.status === 'confirmed');
    }
    if (sessionId) {
      records = records.filter((r) => r.sessionId === sessionId);
    }

    const headers = exp.csvHeaders;

    const rows = records.map((r) => {
      const name = r.fields.name?.value || '';
      const rawType = r.fields.beneficiaryType?.value || '';
      const type = rawType ? (exp.beneficiaryTypes[rawType] || rawType) : '';
      const statusText = exp.statuses[r.status] || r.status;
      const place = r.fields.place?.value || '';
      const gest = r.fields.gestation ? `${r.fields.gestation.value.value} ${r.fields.gestation.value.unit}` : '';
      const age = r.fields.age ? `${r.fields.age.value.value} ${r.fields.age.value.unit}` : '';
      const syms = r.fields.symptoms.map((s) => s.value).join('; ');
      const flags = r.dangerFlags.map((f) => `${f.title} (${f.acknowledged ? exp.anmInformed : exp.openFlag})`).join('; ');
      const vaxGiven = r.fields.vaccinationsGiven.map((v) => v.value).join('; ');
      const vaxPlanned = r.fields.vaccinationsPlanned.map((v) => v.value).join('; ');
      const fu = r.fields.followUp ? `${r.fields.followUp.value.text}` : '';

      const quotes: string[] = [];
      if (r.fields.name?.quote) quotes.push(`${exp.csvHeaders[5]}: "${r.fields.name.quote}"`);
      if (r.fields.gestation?.quote) quotes.push(`${exp.csvHeaders[8]}: "${r.fields.gestation.quote}"`);
      if (r.fields.age?.quote) quotes.push(`${exp.csvHeaders[9]}: "${r.fields.age.quote}"`);
      for (const s of r.fields.symptoms) quotes.push(`${exp.symptomsLabel}: "${s.quote}"`);
      for (const f of r.dangerFlags) quotes.push(`${exp.observationsLabel}: "${f.quote}"`);

      const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
      return [
        escapeCsv(localizedScopeLabel), escapeCsv(r.id), escapeCsv(r.sessionId), escapeCsv(statusText), escapeCsv(r.confirmedAt || ''),
        escapeCsv(name), escapeCsv(type), escapeCsv(place), escapeCsv(gest), escapeCsv(age),
        escapeCsv(syms), escapeCsv(flags), escapeCsv(vaxGiven), escapeCsv(vaxPlanned),
        escapeCsv(fu), escapeCsv(quotes.join(' | '))
      ].join(',');
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('X-Bolbahi-View-Label', asciiScopeLabel);
    res.setHeader('X-Bolbahi-Export-Lang', lang);
    res.setHeader('Content-Disposition', `attachment; filename="bolbahi_${view}_register_${lang}.csv"`);
    res.send('\uFEFF' + [headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','), ...rows].join('\n'));
  });

  router.get('/export.pdf', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
    const view: 'all' | 'confirmed' = req.query.view === 'all' ? 'all' : 'confirmed';
    const lang = normalizeExportLanguage(typeof req.query.lang === 'string' ? req.query.lang : 'en');
    const asciiScopeLabel = view === 'all' ? 'All Records (Includes Drafts)' : 'Officially Confirmed Only';
    let records = await store.listAllRecords(workerId);
    if (view !== 'all') {
      records = records.filter((r) => r.status === 'confirmed');
    }
    if (sessionId) {
      records = records.filter((r) => r.sessionId === sessionId);
    }
    const pdfBuf = await renderRegisterPdf({
      records,
      view,
      generatedAtIso: toIstDateString(),
      lang
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Bolbahi-View-Label', asciiScopeLabel);
    res.setHeader('X-Bolbahi-Export-Lang', lang);
    res.setHeader('Content-Disposition', `attachment; filename="bolbahi_${view}_register_${lang}.pdf"`);
    res.send(pdfBuf);
  });

  router.get('/aaj-ka-hisaab.pdf', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const hideNames = req.query.hideNames === 'true' || req.query.hideNames === '1';
    const lang = normalizeExportLanguage(typeof req.query.lang === 'string' ? req.query.lang : 'en');
    const exp = getExportStrings(lang);
    const targetDate = typeof req.query.date === 'string' && req.query.date.trim()
      ? req.query.date.trim()
      : toIstDateString();
    const [allRecords, allSessions, allFollowUps] = await Promise.all([
      store.listAllRecords(workerId),
      store.listSessions(workerId),
      store.listFollowUps(workerId)
    ]);
    const todayRecords = allRecords.filter((r) => !r.createdAt || toIstDateString(r.createdAt) === targetDate);
    const todaySessions = allSessions.filter((s) => !s.createdAt || toIstDateString(s.createdAt) === targetDate);
    const summedMentions = todaySessions.reduce((acc, s) => acc + (s.visitsMentioned || 0), 0);
    const visitsMentioned = summedMentions > 0 ? Math.max(summedMentions, todayRecords.length) : todayRecords.length;
    const confirmedCount = todayRecords.filter((r) => r.status === 'confirmed').length;
    const incompleteCount = todayRecords.filter((r) => r.status === 'incomplete' || r.status === 'captured' || r.status === 'draft').length;
    const awaitingReviewCount = todayRecords.filter((r) => r.status === 'awaiting_review' || r.status === 'ready_for_confirmation').length;
    const followUps = allFollowUps.filter((f) => f.status !== 'completed');

    const beneficiarySummaries = todayRecords.map((r, idx) => {
      const name = r.fields.name?.value || `${exp.unnamedEntry} ${idx + 1}`;
      const rawType = r.fields.beneficiaryType?.value || 'unspecified';
      const typeLabel = exp.beneficiaryTypes[rawType] || rawType.replace('_', ' ');
      const detail = r.fields.gestation?.value.raw || r.fields.age?.value.raw;
      const place = r.fields.place?.value;
      const parts = [typeLabel, detail, place ? `${exp.locationLabel}: ${place}` : undefined].filter(Boolean);
      const fu = r.fields.followUp?.value.text ? `${exp.followUpLabel}: ${r.fields.followUp.value.text}` : undefined;
      return {
        name,
        status: r.status,
        summary: [...parts, fu].filter(Boolean).join(' · ')
      };
    });

    const deterministicSummaryObj = generateDayCloseSummary(todaySessions[0]?.id || 'today', todayRecords, visitsMentioned, undefined, lang);
    const summaryText = hideNames
      ? `${exp.hisaabTitlePrefix} (${targetDate}): ${exp.visitsMentionedLabel} ${visitsMentioned}, ${exp.savedEntriesLabel} ${todayRecords.length} (${exp.confirmedLabel}: ${confirmedCount}, ${exp.awaitingReviewLabel}: ${awaitingReviewCount}, ${exp.incompleteDraftsLabel}: ${incompleteCount}), ${exp.pendingFollowUpsLabel}: ${followUps.length}. ${exp.privacyToggleSummarySuffix}`
      : deterministicSummaryObj.spokenSummaryText;

    const pdfBuf = await renderHisaabPdf({
      date: targetDate,
      summaryText,
      visitsMentioned,
      totalVisitEntries: todayRecords.length,
      confirmedCount,
      incompleteCount,
      awaitingReviewCount,
      pendingFollowUpsCount: followUps.length,
      beneficiarySummaries,
      hideNames,
      lang
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Bolbahi-Export-Lang', lang);
    res.setHeader('Content-Disposition', `attachment; filename="bolbahi_aaj_ka_hisaab_${targetDate}_${lang}.pdf"`);
    res.send(pdfBuf);
  });

  // ==========================================
  // PGVECTOR SEMANTIC MEMORY (Hindsight removed)
  // ==========================================

  router.get('/memory', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const items = await store.listMemoryItems(workerId);
    res.json(items);
  });

  router.post('/memory', async (req: Request, res: Response) => {
    const { kind, text, approved } = req.body || {};
    if (!text || !kind) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'text and kind are required' } });
    }
    try {
      const workerId = extractWorkerId(req);
      const result = await memoryService.addMemoryItem({
        workerId,
        kind,
        text: String(text),
        approved
      });
      if (result.duplicateOf) {
        return res.status(200).json({ ...result.item, duplicate: true });
      }
      res.status(201).json(result.item);
    } catch (err: any) {
      res.status(400).json({ error: { code: 'MEMORY_POLICY_BLOCKED', message: err.message } });
    }
  });

  router.post('/memory/search', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const query = String(req.body?.query || '');
    const results = await memoryService.searchMemory(query, workerId, 10);
    res.json({ results });
  });

  router.delete('/memory/:id', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const items = await store.listMemoryItems(workerId);
    const target = items.find((m) => m.id === id);
    if (!target) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Memory item not found' } });
    }
    if (!ownsResource(target.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Cannot delete another worker memory item' } });
    }
    const deleted = await store.deleteMemoryItem(id);
    if (!deleted) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Memory item not found' } });
    }
    res.json({ success: true });
  });

  router.get('/memory/suggestions', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const result = await memoryService.getSuggestions(workerId);
    res.json(result);
  });

  // ==========================================
  // EVAL REPORT & AI SUMMARY
  // ==========================================

  router.get('/eval/report', async (_req: Request, res: Response) => {
    try {
      const fs = await import('fs');
      const path = await import('path');
      const p1 = path.resolve('../../eval/results/report.md');
      const p2 = path.resolve('./eval/results/report.md');
      const reportPath = fs.existsSync(p1) ? p1 : (fs.existsSync(p2) ? p2 : null);
      if (reportPath) {
        return res.json({ markdown: fs.readFileSync(reportPath, 'utf-8') });
      }
      res.json({ markdown: '# BolBahi Evaluation Report\n\nRun `npm run eval` to generate report.' });
    } catch (err: any) {
      res.status(500).json({ error: { code: 'REPORT_ERROR', message: err.message } });
    }
  });

  router.post('/sessions/:id/ai-summary', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const workerId = extractWorkerId(req);
    const session = await store.getSession(id);
    if (!session) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
    }
    if (!ownsResource(session.workerId, workerId)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied for this session' } });
    }
    const records = await store.getRecordsBySession(session.id);
    const rulesSum = generateDayCloseSummary(session.id, records, session.visitsMentioned, undefined, session.language);

    if (llmService.getConfiguredProviders().length === 0) {
      return res.json({
        source: 'rules',
        summary: rulesSum,
        message: 'LLM not configured — returning deterministic summary'
      });
    }

    try {
      const confirmedRecords = records.filter((r) => r.status === 'confirmed');
      const unconfirmedRecords = records.filter((r) => r.status !== 'confirmed');
      const dangerFlags = records.flatMap((r) => r.dangerFlags.filter((f) => !f.acknowledged));
      const followUps = records
        .filter((r) => r.fields.followUp)
        .map((r) => ({
          name: r.fields.name?.value || 'Unnamed beneficiary',
          note: r.fields.followUp?.value.text,
          due: r.fields.followUp?.value.relativeTime
        }));

      const recordContext = records
        .map((r, i) =>
          `Entry ${i + 1} [${r.status}]: ${r.fields.name?.value || 'Unnamed'} | Type: ${r.fields.beneficiaryType?.value || 'Unspecified'} | Location: ${r.fields.place?.value || 'Unspecified'} | ${r.fields.gestation ? `Gestation: ${r.fields.gestation.value.raw}` : ''} ${r.fields.age ? `Age: ${r.fields.age.value.raw}` : ''} | Symptoms: ${r.fields.symptoms.map((s) => s.value).join(', ') || 'none'} | Danger flags: ${r.dangerFlags.map((f) => f.title).join(', ') || 'none'} | Follow-up: ${r.fields.followUp?.value.text || 'none'}`
        )
        .join('\n');

      const systemPrompt = `You are an administrative documentation assistant for India's frontline health workers (ASHA, ANM, Anganwadi).
STRICT RULES:
1. Only report facts explicitly stated in the records or transcript. Never infer, speculate, or add clinical advice.
2. Distinguish Confirmed vs Incomplete/Unconfirmed information.
3. Never invent beneficiary names, symptoms, or follow-up dates.`;

      const userPrompt = `Generate an Aaj Ka Hisaab (Today's Work Summary) in language "${session.language}".
Visits mentioned: ${session.visitsMentioned ?? 'unknown'}
Records: ${records.length} (${confirmedRecords.length} confirmed, ${unconfirmedRecords.length} pending review)

EXTRACTED RECORDS:
${recordContext || 'No records yet.'}

OPEN DANGER FLAGS (${dangerFlags.length}):
${dangerFlags.map((f) => `- ${f.title}: "${f.quote}"`).join('\n') || 'None'}

FOLLOW-UPS (${followUps.length}):
${followUps.map((f) => `- ${f.name}: ${f.note} (${f.due || 'next visit'})`).join('\n') || 'None'}

SOURCE TRANSCRIPT:
"""
${session.transcript.slice(0, 4000)}
"""

Use concise headings:
## Visit Overview
## Confirmed Information
## Needs Review / Missing Details
## Open Danger Signs
## Pending Follow-Ups`;

      const completion = await llmService.complete({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        maxTokens: 1000,
        temperature: 0.1
      });

      await store.saveDailySummary?.({
        workerId,
        summaryDate: toIstDateString(session.createdAt),
        summaryJson: rulesSum,
        aiSummaryText: completion.content,
        source: 'llm'
      });

      return res.json({
        source: completion.provider,
        aiSummaryMarkdown: completion.content,
        summary: rulesSum,
        model: completion.model,
        message: `AI summary generated by ${completion.provider} (${completion.model})`
      });
    } catch (err: any) {
      await store.saveDailySummary?.({
        workerId,
        summaryDate: toIstDateString(session.createdAt),
        summaryJson: rulesSum,
        source: 'rules-fallback'
      });
      return res.json({
        source: 'rules-fallback',
        summary: rulesSum,
        llmError: err.message,
        message: `LLM unavailable (${err.message}). Deterministic summary returned.`
      });
    }
  });

  // ==========================================
  // MEMORY ROUND-TRIP TEST & DEMO DATA
  // ==========================================

  router.post('/memory/roundtrip-test', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const probeText = `Synthetic Test Term ${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const steps: Array<{ step: string; ok: boolean; detail: string }> = [];

    const created = await memoryService.addMemoryItem({
      workerId,
      kind: 'term',
      text: probeText,
      approved: true
    });
    const wrote = Boolean(created?.item?.id);
    steps.push({ step: 'Write non-PII term', ok: wrote, detail: wrote ? `id=${created.item.id}` : 'Write failed' });

    const allItems = await store.listMemoryItems(workerId);
    const readBack = wrote && allItems.some((m) => m.id === created.item.id);
    steps.push({ step: 'Read from store', ok: readBack, detail: readBack ? 'Found persisted item' : 'Not found in store' });

    const searchRes = await memoryService.searchMemory(probeText, workerId, 20);
    const searched = wrote && searchRes.some((m) => m.id === created.item.id);
    steps.push({ step: 'Semantic vector search', ok: searched, detail: `${searchRes.length} match(es)` });

    let cleaned = false;
    if (wrote && !created.duplicateOf) {
      cleaned = await store.deleteMemoryItem(created.item.id);
    }
    steps.push({ step: 'Cleanup test probe', ok: cleaned, detail: cleaned ? 'Removed cleanly' : 'Cleanup skipped' });

    const ok = steps.every((s) => s.ok);
    res.json({
      ok,
      storage: store.isPostgres ? 'postgres-pgvector' : 'json-file',
      embeddingProvider: embeddingService.getStatus().provider,
      steps
    });
  });

  router.post('/demo/load', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const now = new Date();
    const todayIso = now.toISOString();
    const demoSessionId = `sess_demo_${Date.now()}`;

    const demoTranscript =
      'Main Lakshmi se mili Kalyanpur gaon mein, woh 7 mahine ki garbhwati hain aur IFA goli le rahi hain. ' +
      'Phir Sunita ke ghar gayi Rampur mein, unka 2 saal ka baccha Rohan ko bukhar tha, ORS diya aur kal follow-up rakha.';

    const demoSession: Session = {
      id: demoSessionId,
      workerId,
      createdAt: todayIso,
      consentGiven: true,
      language: 'hinglish',
      transcript: demoTranscript,
      chunkStatus: { total: 1, processed: 1, failed: 0 },
      extractorUsed: 'rules',
      visitsMentioned: 2,
      status: 'active',
      conversationState: 'CONFIRMING'
    };

    const rec1: BeneficiaryRecord = {
      id: `rec_demo_${Date.now()}_1`,
      sessionId: demoSessionId,
      workerId,
      segmentOffsets: [0, 86],
      segmentTranscript: 'Main Lakshmi se mili Kalyanpur gaon mein, woh 7 mahine ki garbhwati hain aur IFA goli le rahi hain.',
      status: 'confirmed',
      confirmedAt: todayIso,
      fields: {
        name: { value: 'Lakshmi (Synthetic Demo)', offsets: [5, 12], quote: 'Lakshmi', certainty: 'explicit', provenance: 'stated' },
        beneficiaryType: { value: 'pregnant_woman', offsets: [56, 70], quote: 'garbhwati hain', certainty: 'explicit', provenance: 'stated' },
        gestation: { value: { value: 7, unit: 'months', raw: '7 mahine' }, offsets: [45, 53], quote: '7 mahine', certainty: 'explicit', provenance: 'stated' },
        place: { value: 'Kalyanpur', offsets: [21, 30], quote: 'Kalyanpur', certainty: 'explicit', provenance: 'stated' },
        visitPurpose: { value: 'ANC Pregnancy Checkup', offsets: [56, 70], quote: 'garbhwati', certainty: 'uncertain', provenance: 'ai_interpreted' },
        medicineOrSupplement: [{ value: 'IFA Tablet', offsets: [75, 83], quote: 'IFA goli', certainty: 'explicit', provenance: 'stated' }],
        symptoms: [],
        vaccinationsGiven: [],
        vaccinationsPlanned: [],
        followUp: { value: { text: 'Next ANC checkup & BP monitoring', relativeTime: 'Next Tuesday' }, offsets: [0, 12], quote: 'follow-up', certainty: 'uncertain', provenance: 'ai_interpreted' }
      },
      dangerFlags: [],
      issues: [],
      corrections: [],
      createdAt: todayIso
    };

    const rec2: BeneficiaryRecord = {
      id: `rec_demo_${Date.now()}_2`,
      sessionId: demoSessionId,
      workerId,
      segmentOffsets: [87, demoTranscript.length],
      segmentTranscript: 'Phir Sunita ke ghar gayi Rampur mein, unka 2 saal ka baccha Rohan ko bukhar tha, ORS diya aur kal follow-up rakha.',
      status: 'awaiting_review',
      fields: {
        name: { value: 'Rohan (Synthetic Demo)', offsets: [148, 153], quote: 'Rohan', certainty: 'explicit', provenance: 'stated' },
        beneficiaryType: { value: 'child', offsets: [141, 147], quote: 'baccha', certainty: 'explicit', provenance: 'stated' },
        age: { value: { value: 2, unit: 'years', raw: '2 saal' }, offsets: [131, 137], quote: '2 saal', certainty: 'explicit', provenance: 'stated' },
        place: { value: 'Rampur', offsets: [112, 118], quote: 'Rampur', certainty: 'explicit', provenance: 'stated' },
        visitPurpose: { value: 'Child Fever & ORS Follow-up', offsets: [157, 163], quote: 'bukhar', certainty: 'explicit', provenance: 'stated' },
        serviceProvided: [{ value: 'ORS Packet & Temperature Check', offsets: [169, 177], quote: 'ORS diya', certainty: 'explicit', provenance: 'stated' }],
        symptoms: [{ value: 'Fever', offsets: [157, 163], quote: 'bukhar', certainty: 'explicit', provenance: 'stated' }],
        vaccinationsGiven: [],
        vaccinationsPlanned: [],
        followUp: { value: { text: 'Check fever recovery', relativeTime: 'Tomorrow 10:00 AM' }, offsets: [182, 200], quote: 'kal follow-up', certainty: 'explicit', provenance: 'stated' }
      },
      dangerFlags: [],
      issues: [],
      corrections: [],
      createdAt: todayIso
    };

    const rec3: BeneficiaryRecord = {
      id: `rec_demo_${Date.now()}_3`,
      sessionId: demoSessionId,
      workerId,
      segmentOffsets: [0, 40],
      segmentTranscript: 'Meera ji se mili, 4 mahine ki garbhwati hain.',
      status: 'incomplete',
      fields: {
        name: { value: 'Meera (Synthetic Demo)', offsets: [0, 5], quote: 'Meera', certainty: 'explicit', provenance: 'stated' },
        beneficiaryType: { value: 'pregnant_woman', offsets: [31, 40], quote: 'garbhwati', certainty: 'explicit', provenance: 'stated' },
        gestation: { value: { value: 4, unit: 'months', raw: '4 mahine' }, offsets: [18, 26], quote: '4 mahine', certainty: 'explicit', provenance: 'stated' },
        symptoms: [],
        vaccinationsGiven: [],
        vaccinationsPlanned: []
      },
      dangerFlags: [],
      issues: [],
      corrections: [],
      createdAt: todayIso
    };

    for (const r of [rec1, rec2, rec3]) {
      r.issues = detectRecordIssues(r, [rec1, rec2, rec3]);
      r.status = computeRecordLifecycleStatus(r);
    }

    await store.saveSession(demoSession);
    await store.saveRecords([rec1, rec2, rec3]);
    await store.saveFollowUp({
      id: `fu_demo_${Date.now()}_1`,
      recordId: rec1.id,
      sessionId: demoSessionId,
      workerId,
      beneficiaryName: 'Lakshmi (Synthetic Demo)',
      note: 'Next ANC checkup & BP monitoring',
      dueText: 'Next Tuesday · 10:30 AM',
      status: 'pending',
      confirmedByWorker: true
    });
    await store.saveFollowUp({
      id: `fu_demo_${Date.now()}_2`,
      recordId: rec2.id,
      sessionId: demoSessionId,
      workerId,
      beneficiaryName: 'Rohan (Synthetic Demo)',
      note: 'Check fever recovery & ORS hydration',
      dueText: 'Tomorrow · 09:30 AM',
      status: 'pending',
      confirmedByWorker: false
    });

    res.status(201).json({
      ok: true,
      sessionId: demoSessionId,
      recordsAdded: 3,
      message: 'Synthetic demo data loaded (3 records, 2 follow-ups).'
    });
  });

  router.delete('/demo/clear', async (req: Request, res: Response) => {
    const workerId = extractWorkerId(req);
    const sessions = await store.listSessions(workerId);
    let removedSessions = 0;
    for (const s of sessions) {
      if (s.id.startsWith('sess_demo_')) {
        await store.deleteSession(s.id);
        removedSessions++;
      }
    }
    res.json({ ok: true, removedSessions, message: 'Synthetic demo data cleared.' });
  });

  return router;
}
