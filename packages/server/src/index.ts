import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
// Load .env.local first, then .env (first found root for each) so process env > .env.local > .env
const envRoots = [
  process.cwd(),
  path.resolve(process.cwd(), '../..'),
  path.resolve(moduleDir, '../../..')
];
for (const filename of ['.env.local', '.env']) {
  for (const rootDir of envRoots) {
    const candidate = path.resolve(rootDir, filename);
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      break;
    }
  }
}

import { resolvePrimaryDataStore } from './db/store-factory.js';
import { SarvamSTTProvider, MockSTTProvider, STTProvider } from './stt-service.js';
import { SarvamTTSService } from './tts-service.js';
import { LLMService } from './llm-service.js';
import { EmbeddingService } from './embedding-service.js';
import { MemoryService } from './memory-service.js';
import { createApp } from './app.js';

async function bootstrap() {
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const DATA_DIR = process.env.DATA_DIR || './data';
  const resolvedDataDir = path.resolve(DATA_DIR);

  const { store, startupError } = await resolvePrimaryDataStore({ dataDir: DATA_DIR });
  if (store.isPostgres) {
    console.log('🐘 PostgreSQL + pgvector connected and migrated');
  } else if (store.isUnavailable) {
    console.error('❌ Storage unavailable (fail-loud mode, no JSON fallback):', startupError || store.unavailableReason);
    if (process.env.NODE_ENV !== 'production') {
      console.warn('💡 Local dev without PostgreSQL: set STORAGE=json in .env and restart the server.');
    }
  } else {
    console.log(`📁 Explicit JSON store active (STORAGE=json -> ${resolvedDataDir})`);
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
    console.log(
      `📦 Active Storage: ${
        store.isPostgres
          ? 'PostgreSQL + pgvector (connected & migrated)'
          : store.isUnavailable
            ? 'UNAVAILABLE (fail-loud; PostgreSQL required)'
            : `Local JSON store (explicit STORAGE=json -> ${resolvedDataDir})`
      }`
    );
    console.log(`🎙️ STT Provider: ${sttProvider.name === 'sarvam' ? 'Sarvam AI (saaras:v3)' : 'Mock STT (dev/test)'}`);
    console.log(`🔊 TTS Provider: ${ttsService.isConfigured() ? 'Sarvam AI (bulbul)' : 'Browser SpeechSynthesis fallback'}`);
    console.log(`🧠 LLM Providers configured: ${llmService.getConfiguredProviders().map((p) => p.provider).join(', ') || 'None (deterministic rules)'}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
