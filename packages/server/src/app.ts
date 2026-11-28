import express, { Express, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { IDataStore } from './storage.js';
import { STTProvider } from './stt-service.js';
import { HindsightService } from './hindsight-service.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { createApiRouter } from './routes/api.js';

export function createApp(
  store: IDataStore,
  sttProvider: STTProvider,
  hindsightService: HindsightService = new HindsightService()
): Express {
  const app = express();

  // 1. Security headers via Helmet
  app.use(helmet({
    contentSecurityPolicy: false // Allow inline scripts/styles for web client preview
  }));

  // 2. CORS
  app.use(cors());

  // 3. Rate limiting (200 requests/min)
  app.use(createRateLimiter(200, 60000));

  // 4. Body parsers with size limit
  app.use(express.json({ limit: '10mb' }));
  app.use(express.raw({ type: 'audio/*', limit: '10mb' }));

  // 5. Bolbahi access code authentication
  const accessCode = process.env.BOLBAHI_ACCESS_CODE;
  if (!accessCode) {
    console.warn('⚠️ WARNING: BOLBAHI_ACCESS_CODE is not set in environment. Access code check is bypassed.');
  }
  app.use(createAuthMiddleware(accessCode));

  // 6. Mount API Router
  const apiRouter = createApiRouter(store, sttProvider, hindsightService);
  app.use('/api', apiRouter);

  // 7. Serve built web frontend if available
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

  // 8. Safe error handling middleware (NEVER logs transcripts or PII)
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Server error code:', err.code || 'UNKNOWN_ERROR', 'message:', err.message);
    res.status(err.status || 500).json({
      error: {
        code: err.code || 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred. No patient data or transcripts were stored or logged.'
      }
    });
  });

  return app;
}
