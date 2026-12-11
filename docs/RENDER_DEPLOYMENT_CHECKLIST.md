# Render Deployment Checklist — BolBahi

> **DO NOT EXECUTE WITHOUT EXPLICIT APPROVAL.** This checklist documents every step required to deploy the `fix/finale-readiness` changes to Render safely once manual browser checks are complete. Never commit secret values to Git or `render.yaml`.

---

## 1. Provision Managed PostgreSQL + `pgvector`

1. Create a managed PostgreSQL database (Render PostgreSQL or external managed PG 15/16+ with `pgvector` enabled).
2. Confirm the `vector` extension is enabled on the target database before or during app startup (`CREATE EXTENSION IF NOT EXISTS vector;` is run idempotently by `001_init.sql`, requiring database privilege or pre-enabled extension on managed PG).
3. Copy the **Internal Database URL** (for Render PostgreSQL in the same region) for `DATABASE_URL`.
4. Ensure migrations are present in the build output (`packages/server/package.json` build script automatically copies `001_init.sql` and `002_session_state_and_idempotency.sql` into `packages/server/dist/db/migrations/`). Both run idempotently on server boot (`PostgresDataStore.init()`).

---

## 2. Environment Variables to Configure in Render Dashboard (Names Only)

| Variable Name | Required | Recommended Setting / Notes |
|---|---|---|
| `NODE_ENV` | **Yes** | `production` (fails fast to HTTP `503` if `DATABASE_URL` is missing/down unless `ALLOW_JSON_IN_PRODUCTION=true`) |
| `DATABASE_URL` | **Yes** | Managed PostgreSQL connection string (`pgvector` enabled) |
| `BOLBAHI_ACCESS_CODE` | **Yes** | Strong secret workspace passphrase (do not use placeholder `bolbahi2026` in prod) |
| `BOLBAHI_AUTH_SECRET` | **Yes** | High-entropy random HMAC secret (`auth-service.ts` throws in prod if weak/missing) |
| `SARVAM_API_KEY` | **Yes** | Valid Sarvam AI API subscription key |
| `STT_PROVIDER` | **Yes** | `sarvam` |
| `SARVAM_TTS_MODEL` | **Yes** | `bulbul:v3` |
| `SARVAM_TTS_SPEAKER` | Optional | `ritu` (default) |
| `DEFAULT_LANGUAGE` | **Yes** | `hi-IN` |
| `GEMINI_API_KEY` | **Yes** | Valid Google Gemini API key |
| `EXTRACTOR` | **Yes** | `llm` (override `render.yaml` `rules` default once Gemini key is verified) |
| `LLM_PROVIDER` | **Yes** | `gemini` |
| `LLM_BASE_URL` | **Yes** | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `LLM_MODEL` | **Yes** | `gemini-3.5-flash-lite` |
| `EMBEDDING_PROVIDER` | **Yes** | `gemini` (or `local` for deterministic zero-network embeddings) |
| `EMBEDDING_MODEL` | Conditional | `gemini-embedding-001` (required when `EMBEDDING_PROVIDER=gemini`) |
| `SUPPORTED_LANGUAGES` | **Yes** | `hi,hinglish,en,kn,ta,te,ml` |
| `RATE_LIMIT_WINDOW_MS` | Optional | `60000` (1-minute window; avoids voice TTS burst `429`s) |
| `RATE_LIMIT_MAX_REQUESTS` | Optional | `300` (per window; `/api/health` is exempted) |
| `MAX_AUDIO_SIZE_MB` | Optional | `10` |
| `MAX_REQUEST_BODY_MB` | Optional | `10` |

> **Note:** Remove stale `HINDSIGHT_BASE_URL` / `HINDSIGHT_API_KEY` variables if still present in Render's dashboard. Do NOT rely on `DATA_DIR=/tmp/bolbahi-data` as primary persistence (ephemeral FS wipes on deploy/restart).

---

## 3. Build, Start & Health Check Settings

| Setting | Value |
|---|---|
| **Build Command** | `npm install --include=dev && npm run build -w @bolbahi/core && npm run build -w @bolbahi/server && npm run build -w @bolbahi/web` |
| **Start Command** | `node packages/server/dist/index.js` |
| **Health Check Path** | `/api/health` (exempted from rate limiter; `trust proxy = 1` configured; returns HTTP `200` with `storage=postgres-pgvector` or HTTP `503` `not_ready` if DB down) |

---

## 4. Rollback Plan

1. If the new deploy fails `/api/health` or returns `503 STORAGE_UNAVAILABLE`, check Render runtime logs for PostgreSQL connectivity or `BOLBAHI_AUTH_SECRET` errors.
2. Schema changes in `002_session_state_and_idempotency.sql` use additive `ADD COLUMN IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`, remaining backward-compatible with prior queries.
3. In Render Dashboard -> **Events / Deploys**, trigger **Rollback to previous deploy** if an urgent regression appears, while fixing env/migration config.

---

## 5. Post-Deploy Smoke Tests (Run Against Deployed URL Only After Approved Deploy)

1. `GET /api/health` -> Verify HTTP `200` and `"storage": "postgres-pgvector"`.
2. `GET /api/records` (without header) -> Verify HTTP `401 UNAUTHORIZED`.
3. `GET /api/health/integrations` (with `x-bolbahi-access-code` header) -> Verify `postgres`, `pgvector`, `gemini`, `embeddings`, `sarvamStt`, `sarvamTts` all show `HEALTHY` and no `hindsight` key exists.
4. Open web UI at `/` -> Enter `BOLBAHI_ACCESS_CODE`, register/sign in as a synthetic test worker, process a 2-visit synthetic debrief with consent checked, confirm 1 record, check `Aaj Ka Hisaab`, export CSV (no secret in URL), reload page to confirm Postgres persistence, then clear test records (`Settings -> Clear Demo/Data`).
