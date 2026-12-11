# Phase 2 — Backend, Database, AI & Security Audit

**Date:** 2026-12-11 | **Branch:** `fix/finale-readiness` | **Mode:** Read-only audit

---

## 1. Backend Routes vs Frontend Wiring

| Route (`routes/api.ts`) | Frontend Caller (`api.ts` / Screen) | Wiring Status | Gaps / Bugs |
|---|---|---|---|
| `GET /api/health` | `checkHealth()` (not called by UI) | **PARTIAL** | Rate limiter blocks `/api/health` without `trust proxy` (local uncommitted fix) |
| `GET /api/health/integrations` | `HealthDashboardScreen`, `DashboardScreen` | **PARTIAL** | Unauthenticated; `embeddings` reports `HEALTHY` without live key test (`embedding-service.ts:104`); `gemini` checks `/models` instead of model completion (`llm-service.ts:149`) |
| `POST /api/auth/{register,login}`, `GET /auth/me` | `App.tsx`, `Navbar.tsx` (hidden) | **PASS** | `auth-service.ts:21` falls back to static `'bolbahi-local-dev-signing-key'` even in prod |
| `POST /api/transcribe` | `SpeakScreen` (`transcribeChunk`) | **PARTIAL** | `app.ts:34` `express.raw({ type: 'audio/*' })` fails if client sends `application/octet-stream` or `video/webm` |
| `POST /api/tts` | `SpeakScreen` only | **PARTIAL** | `ReviewScreen:71` & `DashboardScreen:154` bypass `/api/tts` and only call browser `speechSynthesis` |
| `GET /api/assistant/greeting`, `POST /assistant/turn` | `SpeakScreen` | **PARTIAL** | No idempotency key; ignores consent verification (`consentGiven: true` hardcoded `assistant-service.ts:222`); no `workerId` check on `sessionId` |
| `POST /api/sessions` | `SpeakScreen` (`handleFullDebriefSubmit`) | **PARTIAL** | Accepts `consentGiven: false` (`:442`); no idempotency key; double-submit creates duplicate sessions/records |
| `GET /api/sessions`, `GET /sessions/:id`, `DELETE /sessions/:id`, `GET /sessions/:id/reconciliation`, `POST /records/:id/answer`, `GET /actions` | Unused in active UI (`listSessions`, `getSession`, `getActions` unused; `DELETE /sessions/:id`, `/answer`, `/reconciliation` missing in `api.ts`) | **PARTIAL** | No `workerId` ownership check on `:id` routes |
| `GET /api/records`, `PATCH /records/:id`, `POST /records/:id/{correct,confirm,undo}` | `App`, `Dashboard`, `Review`, `Register` | **FAIL (isolation)** | `workerId === 'default'` passes `undefined` -> lists **all workers' records** (`:557`); `:id` routes skip ownership check |
| `POST /api/flags/:id/acknowledge` | `Review`, `Dashboard`, `Notifications` | **FAIL (isolation)** | Calls `store.listAllRecords()` without `workerId` (`:757`) |
| `GET /api/aaj-ka-hisaab` | `DashboardScreen`, `NotificationsScreen` | **PARTIAL** | Uses `workerId === 'default' ? undefined : workerId` (`:855`); includes orphan follow-ups if session deleted in JSON store |
| `GET /api/export.csv` | `RegisterScreen` (`<a href>`) | **FAIL (security/isolation)** | Leaks `BOLBAHI_ACCESS_CODE` via `?access_code=` query (`api.ts:413`); ignores `workerId` (`:906`) |
| `GET/POST/DELETE /api/memory*` | `MemoryScreen` | **PARTIAL** | `DELETE /memory/:id` skips `workerId` check (`:993`); weak clinical PII regex (`memory-service.ts:37`) |
| `POST /api/sessions/:id/ai-summary` | `DashboardScreen` | **PARTIAL** | Skips `workerId` check (`:1030`); unavailable in `summary` mode after page reload (`sessionId` null) |
| `POST /api/demo/load`, `DELETE /api/demo/clear`, `DELETE /api/data` | `SettingsScreen`, `MemoryScreen` | **FAIL (isolation)** | `DELETE /api/data` with `workerId === 'default'` passes `undefined` and wipes **ALL workers' data** (`:547`) |

---

## 2. Postgres, pgvector & Persistence Audit (`001_init.sql`, `postgres-store.ts`, `storage.ts`, `index.ts`)

| Check | Status | Evidence / Finding |
|---|---|---|
| Production DB requirement | **FAIL** | `index.ts:30-42` silently falls back to `JsonFileDataStore` on connection error or missing `DATABASE_URL` (no `NOT READY` fail-fast in prod) |
| Migration execution | **FAIL** | `PostgresDataStore.init()` (`postgres-store.ts:24-33`) skips migration silently if `001_init.sql` path missing (`tsc` doesn't copy `.sql` to `dist/`) |
| Schema parity (`sessions`) | **FAIL** | `001_init.sql:19-30` lacks `conversation_state`, `history`, `current_question`, `asked_questions`, `answered_questions`, `missing_fields_summary`, `idempotency_key` -> multi-turn state lost on Postgres |
| Vector index & pool | **PARTIAL** | `memory_items.embedding` (`vector(256)`) has no HNSW/IVFFlat index (`001_init.sql:74-85`); `Pool` (`postgres-store.ts:14`) lacks `pool.on('error')`; `saveRecords` (`:89-118`) loops without SQL transaction (`BEGIN`/`COMMIT`) |
| JSON fallback safety | **PARTIAL** | `JsonFileDataStore.writeJson` uses single fixed `.tmp` without async write queue (`storage.ts:127`); `deleteSession` (`:155`) leaks follow-ups |
| Hindsight removal | **PARTIAL** | Code/UI clean (`hindsight-service.ts` removed), but `.env` still contains `HINDSIGHT_BASE_URL` & `HINDSIGHT_API_KEY` |

---

## 3. AI Providers & Embeddings Audit

| Provider | Config / Code | Status | Evidence / Defect |
|---|---|---|---|
| **Sarvam STT** (`saaras:v3`) | `stt-service.ts:43-99` | **PASS (auth/format)** | `POST https://api.sarvam.ai/speech-to-text`, `api-subscription-key`, `codemix` for Hinglish, 15s timeout; `routes/api.ts:375` returns 502 on failure |
| **Sarvam TTS** (`bulbul:v3`) | `tts-service.ts:16-105` | **PASS (format)** | `POST https://api.sarvam.ai/text-to-speech`, 12s timeout, explicit `browser-fallback` return |
| **Gemini LLM** | `llm-service.ts:36-132`, `.env` | **FAIL** | `.env` has `LLM_MODEL=LLM_MODEL=gemini-3.5-flash-lite` + 26-char invalid `GEMINI_API_KEY` -> `HTTP 400`; `llm-service.ts:43` defaults to `gemini-4-hydrogen`; `checkHealth()` checks `/models` not chat completions |
| **Extraction Pipeline** | `ai-pipeline.ts:69-300` | **PARTIAL** | `findSpan(transcript, quote)` searches full `transcript` from index 0 instead of `segOffsets` (`:69`); falls back to `rules-fallback` on error; LLM extraction (`LLMExtractor` in `core/src/llm-extractor.ts`) unused duplicate of `ai-pipeline.ts` |
| **Embeddings** | `embedding-service.ts:70-179` | **PARTIAL** | `text-embedding-004` / `local-ngram-256`; `getStatus()` doesn't test live API key (`:104-114`); silent catch fallback to local vector (`:138`) |

---

## 4. Dependencies, Security, Safety & Render Config Audit

| Category | Status | Findings |
|---|---|---|
| **Dependencies (`npm audit`)** | **FAIL** | 7 vulnerabilities: `tinypool <=2.1.1` (2 critical), `zod <4.6.6` (2 high), `@vitest/mocker <=4.1.11` & `esbuild <=0.24.2` (3 moderate). `@types/pg` in `server/dependencies` instead of `devDependencies`; `@types/express` v5 with `express` v4; `eslint.config.js` missing (`npm run lint` exits 2); `server` `tsx` unused |
| **Security & Privacy** | **FAIL** | Client `api.ts:17` bakes default `'bolbahi2026'` in bundle; `?access_code=` query param allowed in `auth.ts:15` & CSV URL (`api.ts:413`); wildcard `cors()` (`app.ts:26`); `default` worker can access/delete all workers' records; weak `memory-service.ts:37` clinical PII filter |
| **Consent & Audio** | **PARTIAL** | No permanent audio file saved (streamed in-memory to STT); however `SpeakScreen` pre-checks consent (`:85`) & server doesn't enforce `consentGiven === true` (`routes/api.ts:442`) |
| **Safety (MoHFW)** | **PARTIAL** | Danger flags cite official NHM Dakshata / MoHFW HBYC PDFs, show them in `ReviewScreen`, require ANM acknowledgement, and avoid diagnosis; **defect**: `MAT_VAGINAL_BLEEDING` fallback pattern `/(bleeding\|khoon)/i` (`danger-rules.ts:36`) risks false positives |
| **Render Config** (`render.yaml`) | **RISK** | `runtime: node`, `plan: free`, `healthCheckPath: /api/health`; **risks**: `DATA_DIR=/tmp/bolbahi-data` (ephemeral FS wipes data on restart/sleep), `DATABASE_URL` missing, `EXTRACTOR=rules`, `LLM_MODEL=gemini-3.5-flash-lite` |

---

## 5. Merged Ranked Bug List (Phase 1 + Phase 2)

| ID | Sev | Area | Defect & Root Cause | Location |
|---|---|---|---|---|
| **B-01** | **P0** | Infra / Health | Render 429 health check failure (`rate-limit` blocks `/api/health`, missing `trust proxy`) | `app.ts:22`, `rate-limit.ts:22` |
| **B-02** | **P0** | DB / Persistence | Prod silently falls back to JSON/ephemeral `/tmp` when `DATABASE_URL` missing or Postgres fails | `index.ts:30-42`, `render.yaml:13` |
| **B-03** | **P0** | DB / Schema | Postgres `sessions` table drops conversation state (`history`, `askedQuestions`, `currentQuestion`, `conversationState`); `init()` silently skips missing `.sql`; `saveRecords` lacks transaction; no vector index or pool error handler | `001_init.sql`, `postgres-store.ts:14-118` |
| **B-04** | **P0** | Security / Auth | Broken `workerId` isolation: `default` sees/deletes all workers' records; `:id` routes (`sessions`, `records`, `flags`, `memory`, `export.csv`) lack ownership checks | `routes/api.ts:518-1035` |
| **B-05** | **P0** | AI / Config | Invalid `GEMINI_API_KEY` (`HTTP 400`), malformed `LLM_MODEL=LLM_MODEL=gemini-3.5-flash-lite` in `.env`, `gemini-4-hydrogen` default in `llm-service.ts:43`, false-healthy `embeddings` status | `.env`, `llm-service.ts:43`, `embedding-service.ts:104` |
| **B-06** | **P0** | Core / Integrity | `reconcileSession` filters `r.status === 'draft'` instead of `'incomplete'` -> `recordsIncomplete` always `0` | `reconciliation.ts:28-30` |
| **B-07** | **P1** | Voice / Consent | `SpeakScreen` pre-checks consent (`true`), ignores consent in `handleFullDebriefSubmit`, and server accepts `consentGiven: false` / hardcodes `true` | `SpeakScreen.tsx:85,466`, `routes/api.ts:442`, `assistant-service.ts:222` |
| **B-08** | **P1** | Voice / STT | `SpeakScreen` runs `SpeechRecognition` and `MediaRecorder -> /api/transcribe` into same `transcriptRef`, overwriting/duplicating text; no Cancel button; `onSessionReady` passes only last message as `session.transcript` | `SpeakScreen.tsx:274-315,434` |
| **B-09** | **P1** | Backend / Idempotency | No `idempotencyKey` deduplication on `POST /sessions` or `POST /assistant/turn` | `routes/api.ts:413,448` |
| **B-10** | **P1** | Review / Lifecycle | `ReviewScreen` inline edit omits `gestation` & `age` (blocking fields); uses browser `alert()` | `ReviewScreen.tsx:107-166,300-332` |
| **B-11** | **P1** | Security / Bundle | `api.ts:17` hardcodes `'bolbahi2026'` in bundle; CSV export puts `access_code` in URL query; `auth-service.ts:21` falls back to static key in prod | `api.ts:17,413`, `auth.ts:15`, `auth-service.ts:21` |
| **B-12** | **P1** | Safety / Rules | `MAT_VAGINAL_BLEEDING` pattern `/(bleeding\|khoon)/i` triggers on non-obstetric/anemia phrases | `danger-rules.ts:36` |
| **B-13** | **P1** | Storage / Concurrency | `JsonFileDataStore` shares single `.tmp` without write mutex; `deleteSession` leaves orphan follow-ups | `storage.ts:127-162` |
| **B-14** | **P1** | Extraction / Evidence | `ai-pipeline.ts:69` `findSpan` searches whole transcript from index 0 instead of segment range; `TTS` bypassed in `ReviewScreen` & `DashboardScreen` | `ai-pipeline.ts:69`, `ReviewScreen.tsx:71`, `DashboardScreen.tsx:154` |
| **B-15** | **P1** | CI / Deps | `npm run lint` exits 2 (missing `eslint.config.js`); `npm audit` has 7 CVEs; `@types/pg` in `dependencies` | Root `package.json`, `ci.yml:29`, `server/package.json` |
| **B-16** | **P2** | UI / Encoding | `MemoryScreen` UTF-8 mojibake (`â†’`, `Â·`, `âœ…`, `â Œ`); weak PII regex (`memory-service.ts:37`); stale `HINDSIGHT_*` in `.env` | `MemoryScreen.tsx`, `memory-service.ts`, `.env` |
| **B-17** | **P2** | UI / Accuracy & Home | `DashboardScreen` fake sparkline bars (`:461`) & UTC `getTodayISO()` (`:58`); `AccuracyScreen` `#FFFBFB` breaks dark mode & misses `hinglish`; `App.tsx` badge mismatch (`:165,171`), sign-out doesn't clear session (`:655`), dead hidden `<Navbar>` (`:611`), accessibility toggles hidden | `DashboardScreen.tsx`, `AccuracyScreen.tsx`, `App.tsx` |
