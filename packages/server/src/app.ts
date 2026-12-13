import express, { Express, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { IDataStore } from './storage.js';
import { STTProvider } from './stt-service.js';
import { SarvamTTSService } from './tts-service.js';
import { LLMService } from './llm-service.js';
import { EmbeddingService } from './embedding-service.js';
import { MemoryService } from './memory-service.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { createApiRouter, ApiServices } from './routes/api.js';

export function createApp(
  store: IDataStore,
  sttProvider: STTProvider,
  services?: Partial<ApiServices>
): Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: false
  }));

  const corsOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : undefined;
  app.use(cors(corsOrigins ? { origin: corsOrigins } : undefined));

  const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10);
  const maxReq = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '200', 10);
  app.use(createRateLimiter(maxReq, windowMs));

  const maxBodyMb = process.env.MAX_REQUEST_BODY_MB || '10';
  app.use(express.json({ limit: `${maxBodyMb}mb` }));
  app.use(express.raw({
    type: ['audio/*', 'video/webm', 'application/octet-stream'],
    limit: `${process.env.MAX_AUDIO_SIZE_MB || '10'}mb`
  }));

  const accessCode = process.env.BOLBAHI_ACCESS_CODE;
  if (!accessCode || accessCode === 'CHANGE_THIS_TO_A_STRONG_SECRET') {
    console.warn('⚠️ WARNING: BOLBAHI_ACCESS_CODE is missing or default placeholder.');
  }
  app.use(createAuthMiddleware(accessCode));

  const embeddingService = services?.embeddingService || new EmbeddingService();
  const apiServices: ApiServices = {
    ttsService: services?.ttsService || new SarvamTTSService(process.env.SARVAM_API_KEY, process.env.OPENAI_API_KEY),
    llmService: services?.llmService || new LLMService(),
    embeddingService,
    memoryService: services?.memoryService || new MemoryService(store, embeddingService)
  };

  const apiRouter = createApiRouter(store, sttProvider, apiServices);
  app.use('/api', apiRouter);

  // Ensure unmatched /api routes always return JSON (never empty or HTML)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).setHeader('Content-Type', 'application/json').json({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'API route not found' },
      mode: 'error'
    });
  });

  const webDistPath = path.resolve('../web/dist');
  const webDistLocal = path.resolve('./packages/web/dist');
  const staticPath = fs.existsSync(webDistPath) ? webDistPath : (fs.existsSync(webDistLocal) ? webDistLocal : null);

  if (staticPath) {
    app.use(express.static(staticPath));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      res.sendFile(path.join(staticPath, 'index.html'));
    });
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Server error code:', err.code || 'UNKNOWN_ERROR');
    if (res.headersSent) return;
    res
      .status(err.status || 500)
      .setHeader('Content-Type', 'application/json')
      .json({
        ok: false,
        error: {
          code: err.code || 'INTERNAL_SERVER_ERROR',
          message: err.message || 'An unexpected error occurred. No patient data or transcripts were logged.'
        },
        mode: 'error'
      });
  });

  return app;
}
