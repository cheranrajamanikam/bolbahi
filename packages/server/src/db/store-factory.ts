import { IDataStore, JsonFileDataStore, UnavailableDataStore } from '../storage.js';
import { PostgresDataStore, redactConnectionError } from './postgres-store.js';

export interface ResolveStoreOptions {
  databaseUrl?: string;
  storageMode?: string;
  dataDir?: string;
  nodeEnv?: string;
}

export async function resolvePrimaryDataStore(opts?: ResolveStoreOptions): Promise<{
  store: IDataStore;
  startupError?: string;
}> {
  const storageMode = (opts?.storageMode ?? process.env.STORAGE ?? '').trim().toLowerCase();
  const dbUrl = (opts?.databaseUrl ?? process.env.DATABASE_URL ?? '').trim();
  const dataDir = opts?.dataDir ?? process.env.DATA_DIR ?? './data';
  const nodeEnv = opts?.nodeEnv ?? process.env.NODE_ENV ?? 'development';

  // Explicit opt-in JSON mode for isolated local development or tests only
  if (storageMode === 'json') {
    if (nodeEnv === 'production' && process.env.ALLOW_JSON_IN_PRODUCTION !== 'true') {
      const reason = 'STORAGE=json is disallowed in production unless ALLOW_JSON_IN_PRODUCTION=true.';
      return {
        store: new UnavailableDataStore(reason, { migrationStatus: 'not_applicable' }),
        startupError: reason
      };
    }
    return { store: new JsonFileDataStore(dataDir) };
  }

  // When DATABASE_URL is configured, PostgreSQL is the ONLY store — never silently fall back to JSON
  if (dbUrl) {
    const pgStore = new PostgresDataStore(dbUrl);
    try {
      await pgStore.init();
      return { store: pgStore };
    } catch (err: any) {
      const redacted = redactConnectionError(err);
      await pgStore.close().catch(() => {});
      return {
        store: new UnavailableDataStore(`PostgreSQL connection/migration failed: ${redacted}`, {
          migrationStatus: 'failed'
        }),
        startupError: redacted
      };
    }
  }

  const reason = 'DATABASE_URL is not configured. Set DATABASE_URL (recommended) or STORAGE=json for local dev/tests.';
  return {
    store: new UnavailableDataStore(reason, { migrationStatus: 'not_applicable' }),
    startupError: reason
  };
}
