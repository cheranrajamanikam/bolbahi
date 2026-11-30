// Vercel Serverless Function — wraps the compiled BolBahi Express app
// This file is processed by @vercel/node at runtime; it imports from the
// server package's compiled dist (built by the Vercel build command).

import dotenv from 'dotenv';
dotenv.config();

// Import from compiled server output
// @ts-ignore — built by tsc before Vercel deploys this function
import { JsonFileDataStore } from '../packages/server/dist/storage.js';
// @ts-ignore
import { PostgresDataStore } from '../packages/server/dist/db/postgres-store.js';
// @ts-ignore
import { SarvamSTTProvider, MockSTTProvider } from '../packages/server/dist/stt-service.js';
// @ts-ignore
import { SarvamTTSService } from '../packages/server/dist/tts-service.js';
// @ts-ignore
import { LLMService } from '../packages/server/dist/llm-service.js';
// @ts-ignore
import { EmbeddingService } from '../packages/server/dist/embedding-service.js';
// @ts-ignore
import { MemoryService } from '../packages/server/dist/memory-service.js';
// @ts-ignore
import { createApp } from '../packages/server/dist/app.js';

let appInstance: any = null;

async function getApp() {
  if (appInstance) return appInstance;

  let store: any;
  if (process.env.DATABASE_URL) {
    const pgStore = new PostgresDataStore(process.env.DATABASE_URL);
    try {
      await pgStore.init();
      store = pgStore;
    } catch {
      store = new JsonFileDataStore('/tmp/bolbahi-data');
    }
  } else {
    store = new JsonFileDataStore('/tmp/bolbahi-data');
  }

  const rawSarvamKey = process.env.SARVAM_API_KEY?.trim();
  const hasSarvamKey = Boolean(rawSarvamKey && !rawSarvamKey.includes('your_'));

  const sttProvider = hasSarvamKey && rawSarvamKey
    ? new SarvamSTTProvider(rawSarvamKey)
    : new MockSTTProvider();

  const ttsService = new SarvamTTSService(rawSarvamKey);
  const llmService = new LLMService();
  const embeddingService = new EmbeddingService();
  const memoryService = new MemoryService(store, embeddingService);

  appInstance = createApp(store, sttProvider, {
    ttsService, llmService, embeddingService, memoryService
  });

  return appInstance;
}

export default async function handler(req: any, res: any) {
  const app = await getApp();
  return app(req, res);
}
