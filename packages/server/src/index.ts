import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// Load .env from cwd or monorepo root reliably
for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env')
]) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
    break;
  }
}

import { JsonFileDataStore, UnavailableDataStore, IDataStore } from './storage.js';
import { PostgresDataStore } from './db/postgres-store.js';
import { SarvamSTTProvider, MockSTTProvider, STTProvider } from './stt-service.js';
import { SarvamTTSService } from './tts-service.js';
import { LLMService } from './llm-service.js';
import { EmbeddingService } from './embedding-service.js';
import { MemoryService } from './memory-service.js';
import { createApp } from './app.js';

async function bootstrap() {
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const DATA_DIR = process.env.DATA_DIR || './data';
  const isProd = process.env.NODE_ENV === 'production';
  const allowJsonInProd = process.env.ALLOW_JSON_IN_PRODUCTION === 'true';

  let store: IDataStore;
  if (process.env.DATABASE_URL) {
    const pgStore = new PostgresDataStore(process.env.DATABASE_URL);
    try {
      await pgStore.init();
      store = pgStore;
      console.log('🐘 PostgreSQL + pgvector connected and migrated');
    } catch (err: any) {
      if (isProd && !allowJsonInProd) {
        console.error('❌ Production PostgreSQL connection failed (NOT READY):', err.message);
        store = new UnavailableDataStore(`PostgreSQL connection failed: ${err.message}`);
      } else {
        console.error('⚠️ PostgreSQL connection failed, falling back to local JSON store (dev):', err.message);
        store = new JsonFileDataStore(DATA_DIR);
      }
    }
  } else if (isProd && !allowJsonInProd) {
    console.error('❌ Production DATABASE_URL is missing (NOT READY).');
    store = new UnavailableDataStore('DATABASE_URL is not configured in production.');
  } else {
    store = new JsonFileDataStore(DATA_DIR);
  }

  const rawSarvamKey = process.env.SARVAM_API_KEY?.trim();
  const rawOpenAiKey = process.env.OPENAI_API_KEY?.trim();
  const hasSarvamKey = Boolean(rawSarvamKey && !rawSarvamKey.includes('your_'));
  const hasOpenAiKey = Boolean(rawOpenAiKey && !rawOpenAiKey.includes('your_'));
  const sttMode = (process.env.STT_PROVIDER || (hasSarvamKey || hasOpenAiKey ? 'sarvam' : 'mock')).toLowerCase();

  let sttProvider: STTProvider;
  if (sttMode === 'sarvam' && (hasSarvamKey || hasOpenAiKey)) {
    sttProvider = new SarvamSTTProvider(hasSarvamKey && rawSarvamKey ? rawSarvamKey : '', rawOpenAiKey);
  } else if (process.env.NODE_ENV === 'production' && sttMode === 'sarvam') {
    // In production, never silently fall back to MockSTTProvider
    sttProvider = new SarvamSTTProvider('', rawOpenAiKey);
  } else {
    sttProvider = new MockSTTProvider();
  }

  const ttsService = new SarvamTTSService(rawSarvamKey, rawOpenAiKey);
  const llmService = new LLMService();
  const embeddingService = new EmbeddingService();
  const memoryService = new MemoryService(store, embeddingService);

  const app = createApp(store, sttProvider, {
    ttsService,
    llmService,
    embeddingService,
    memoryService
  });

  app.listen(PORT, () => {
    console.log(`🌿 BolBahi server running on port ${PORT}`);
    console.log(`📦 Storage: ${store.isPostgres ? 'PostgreSQL + pgvector' : `Local JSON (${DATA_DIR})`}`);
    console.log(`🎙️ STT Provider: ${sttProvider.name === 'sarvam' ? 'Sarvam AI (saaras:v3)' : 'Mock STT (dev/test)'}`);
    console.log(`🔊 TTS Provider: ${ttsService.isConfigured() ? 'Sarvam AI (bulbul)' : 'Browser SpeechSynthesis fallback'}`);
    console.log(`🧠 LLM Providers configured: ${llmService.getConfiguredProviders().map((p) => p.provider).join(', ') || 'None (deterministic rules)'}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
