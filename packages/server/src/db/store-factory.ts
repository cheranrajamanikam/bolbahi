import { IDataStore, JsonFileDataStore, UnavailableDataStore } from '../storage.js';
import { PostgresDataStore, redactConnectionError } from './postgres-store.js';

export interface ResolveStoreOptions {
  databaseUrl?: string;
  storageMode?: string;
  dataDir?: string;
  nodeEnv?: string;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}

const DEFAULT_RETRY_DELAYS_MS = [500, 1000, 2000, 3000];

function waitMs(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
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

  // When DATABASE_URL is configured, PostgreSQL is the ONLY store — retry startup with backoff, never silently fall back to JSON
  if (dbUrl) {
    const envRetries = Number(process.env.DATABASE_STARTUP_RETRIES);
    const maxAttempts = Math.max(
      1,
      opts?.maxRetries ?? (Number.isFinite(envRetries) && envRetries > 0 ? envRetries : 5)
    );
    const pgStore = new PostgresDataStore(dbUrl);
    let lastRedacted = 'Unknown database connection error';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await pgStore.init();
        return { store: pgStore };
      } catch (err: any) {
        lastRedacted = redactConnectionError(err);
        if (attempt < maxAttempts) {
          const delayMs =
            opts?.retryBaseDelayMs !== undefined
              ? opts.retryBaseDelayMs * attempt
              : DEFAULT_RETRY_DELAYS_MS[Math.min(attempt - 1, DEFAULT_RETRY_DELAYS_MS.length - 1)];
          console.warn(
            `⏳ Waiting for PostgreSQL (attempt ${attempt}/${maxAttempts} failed: ${lastRedacted}) — retrying in ${delayMs}ms...`
          );
          await waitMs(delayMs);
        }
      }
    }

    await pgStore.close().catch(() => {});
    return {
      store: new UnavailableDataStore(`PostgreSQL connection/migration failed: ${lastRedacted}`, {
        migrationStatus: 'failed'
      }),
      startupError: lastRedacted
    };
  }

  const reason = 'DATABASE_URL is not configured. Set DATABASE_URL (recommended) or STORAGE=json for local dev/tests.';
  return {
    store: new UnavailableDataStore(reason, { migrationStatus: 'not_applicable' }),
    startupError: reason
  };
}
