import dotenv from 'dotenv';
dotenv.config();

import { JsonFileDataStore } from './storage.js';
import { SarvamSTTProvider, MockSTTProvider } from './stt-service.js';
import { HindsightService } from './hindsight-service.js';
import { createApp } from './app.js';

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = process.env.DATA_DIR || './data';
const store = new JsonFileDataStore(DATA_DIR);

const sttProvider = process.env.SARVAM_API_KEY
  ? new SarvamSTTProvider(process.env.SARVAM_API_KEY)
  : new MockSTTProvider();

const hindsightService = new HindsightService(
  process.env.HINDSIGHT_BASE_URL,
  process.env.HINDSIGHT_API_KEY
);

const app = createApp(store, sttProvider, hindsightService);

app.listen(PORT, () => {
  console.log(`🌿 Bolbahi server running on port ${PORT}`);
  console.log(`📦 Data storage: ${DATA_DIR}`);
  console.log(`🎙️ STT Provider: ${process.env.SARVAM_API_KEY ? 'Sarvam AI' : 'Mock / Browser Fallback'}`);
  console.log(`🧠 Extractor: ${process.env.EXTRACTOR || 'rules'} (deterministic rules active)`);
});
