# Phase 4 — Repairs & Regression Report

**Date:** 2026-12-11 | **Branch:** `fix/finale-readiness`

---

## 1. Repaired Bugs Log (P0 -> P1 -> P2)

| Bug | Root Cause | Fix Applied | Files Changed | Regression Test |
|---|---|---|---|---|
| **B-01** | `rate-limit` blocked `/api/health` behind Render proxy; missing `trust proxy` | Added `app.set('trust proxy', 1)`, exempted `/api/health`, `/healthz`, non-`/api` paths, `.unref()` cleanup timer | `packages/server/src/app.ts`, `middleware/rate-limit.ts` | `v2-workflows.test.ts` #10 |
| **B-02** | `index.ts` silently fell back to `JsonFileDataStore` in production when `DATABASE_URL` missing or Postgres unreachable | Added `UnavailableDataStore`; `NODE_ENV=production` returns `HTTP 503` (`status=not_ready`, `STORAGE_UNAVAILABLE`) unless `ALLOW_JSON_IN_PRODUCTION=true` | `packages/server/src/storage.ts`, `index.ts`, `routes/api.ts` | `v2-workflows.test.ts` #8 + Phase 3/4 check #10 |
| **B-03** | `001_init.sql` & `PostgresDataStore` dropped session `history`, `conversationState`, `currentQuestion`, `askedQuestions`, causing duplicate records on follow-up; `saveRecords` lacked transactions; `build` omitted `.sql` | Added `002_session_state_and_idempotency.sql` (`ALTER TABLE sessions`, HNSW vector index, audit/idempotency indexes), SQL transaction in `saveRecords`, `pool.on('error')`, SQL copy in `build` | `002_session_state_and_idempotency.sql`, `postgres-store.ts`, `packages/server/package.json` | Phase 3/4 checks #5b, #6b (REAL PG16) |
| **B-04** | `default` passed `undefined` to store queries; `:id` routes skipped `workerId` checks | Strict `ownsResource()` checks on all `:id` routes; `workerId` always scoped on `sessions`, `records`, `flags`, `followups`, `export.csv`, `memory`, `demo/clear`, `data` | `packages/server/src/routes/api.ts`, `assistant-service.ts` | `v2-workflows.test.ts` #6 |
| **B-05** | `llm-service.ts` defaulted to `gemini-4-hydrogen` with no `429/503` retry; `embedding-service.ts` used 404ing `text-embedding-004` & faked `HEALTHY` status; `.env` had invalid key & doubled `LLM_MODEL=` | Updated default LLM to `gemini-3.5-flash-lite` with `429/503` backoff retries + `/models` membership check; updated embeddings to `gemini-embedding-001` with live `checkHealth()` | `llm-service.ts`, `embedding-service.ts`, `routes/api.ts`, local `.env` | Phase 3/4 checks #2, #5a, #9 (REAL) |
| **B-06** | `reconcileSession` filtered `r.status === 'draft'` instead of `'incomplete'`/`'captured'` | Fixed status filter to include `incomplete`, `captured`, `draft`, or blocking issues | `packages/core/src/reconciliation.ts` | `core.test.ts` B-06 regression |
| **B-07** | Consent pre-checked `true`; `POST /sessions` & `/assistant/turn` allowed unconsented submissions | Default `consentGiven` to `false` in `SpeakScreen`; enforce consent on UI actions and reject `consentGiven=false` with `400 CONSENT_REQUIRED` on backend | `SpeakScreen.tsx`, `routes/api.ts`, `assistant-service.ts` | `v2-workflows.test.ts` #7 |
| **B-08** | `SpeakScreen` raced `SpeechRecognition` & `MediaRecorder -> /api/transcribe` in `transcriptRef`; no Cancel button; `session.transcript` truncated | Isolated `sarvamTranscriptRef` vs `browserTranscriptRef`; added `Cancel` button; preserved full multi-turn transcript; expanded `express.raw` types (`video/webm`, `octet-stream`) | `SpeakScreen.tsx`, `app.ts` | Typecheck + Vite build |
| **B-09** | Double submits created duplicate sessions/records | Added `x-idempotency-key` deduplication across `POST /sessions` (DB-backed + in-flight map) & `POST /assistant/turn`, sent from `api.ts`/`SpeakScreen` | `types.ts`, `storage.ts`, `postgres-store.ts`, `routes/api.ts`, `api.ts`, `SpeakScreen.tsx` | `v2-workflows.test.ts` #7 + Phase 3/4 check #7 |
| **B-10** | `ReviewScreen` inline edit lacked `gestation` & `age`; used `alert()` | Added `gestation` & `age` fields to Edit form; replaced `alert()` with inline accessible error banner | `ReviewScreen.tsx` | Typecheck + Vite build |
| **B-11** | `api.ts` hardcoded `'bolbahi2026'` & put `access_code` in CSV URL; `auth-service.ts` used static dev signing key in prod | Removed hardcoded access code in `api.ts` + added unlock prompt in `App.tsx`; replaced CSV URL secret with header-authenticated `downloadExportCsv`; fail fast in prod `auth-service.ts` | `api.ts`, `RegisterScreen.tsx`, `App.tsx`, `auth-service.ts`, `web.test.ts` | `web.test.ts` #2 |
| **B-12** | `MAT_VAGINAL_BLEEDING` matched bare `/(bleeding\|khoon)/i` | Tightened pattern to obstetric bleeding phrases & excluded nose/gum bleeding | `packages/core/src/danger-rules.ts` | `core.test.ts` false-positive test |
| **B-13** | `JsonFileDataStore` lacked write serialization & `deleteSession` leaked follow-ups | Added per-store `withWriteLock`, PID/random `.tmp` names, and follow-up cleanup in `deleteSession` | `packages/server/src/storage.ts` | Server suite |
| **B-14** | `findSpan` searched full transcript from `0`; `ReviewScreen`/`DashboardScreen` bypassed Sarvam TTS | Scoped `findSpan` to `segOffsets[0]` first; wired `synthesizeSpeech` (`/api/tts`) with browser fallback in `ReviewScreen` & `DashboardScreen` | `ai-pipeline.ts`, `ReviewScreen.tsx`, `DashboardScreen.tsx` | Typecheck + build |
| **B-15** | `npm run lint` broken (`exit 2`); `@types/pg` in server `dependencies` | Added `eslint.config.mjs` + `typescript-eslint`, fixed `package.json` `lint` & `ci.yml`, moved `@types/pg` to `devDependencies` | `eslint.config.mjs`, `package.json`, `.github/workflows/ci.yml`, `packages/server/package.json` | `npm run lint` exit `0` |
| **B-16** | `MemoryScreen` UTF-8 mojibake; weak PII filter; `roundtrip-test` checked `created.id` instead of `created.item.id` | Fixed mojibake strings; expanded multilingual clinical/PII regex; fixed `roundtrip-test` | `MemoryScreen.tsx`, `memory-service.ts`, `routes/api.ts` | `v2-workflows.test.ts` #9 |
| **B-17** | `DashboardScreen` fake sparkline bars & UTC date; `AccuracyScreen` dark mode; `App.tsx` badge mismatch, dead `<Navbar>`, hidden A11y controls | Removed fake sparklines, switched `getTodayISO()` to IST, fixed dark-mode CSS vars & added `Hinglish` row, unified badge counts, removed hidden `<Navbar>`, surfaced Large Print & High Contrast in dock | `DashboardScreen.tsx`, `AccuracyScreen.tsx`, `NotificationsScreen.tsx`, `App.tsx` | `npm run build` + `typecheck` |

---

## 2. Migrations, Dependency Changes & Suite Results

- **Migration added:** `packages/server/src/db/migrations/002_session_state_and_idempotency.sql` (idempotent `ALTER TABLE`, HNSW `vector_cosine_ops` index, idempotency unique index, audit index).
- **Dependency change (justified):** Added `typescript-eslint` (`devDependencies`) so ESLint v9 lints `.ts`/`.tsx` files (`npm run lint` failed without a TS parser); moved `@types/pg` from `dependencies` to `devDependencies` in `@bolbahi/server`.
- **Full Suite Verification (after repairs):**
  - `npm run typecheck`: **PASS** (`0` errors)
  - `npm run lint`: **PASS** (`exit 0`, 0 errors, 16 unused-var warnings)
  - `npm run build`: **PASS** (all 3 workspaces + SQL migration copy)
  - `npm test`: **PASS** (`core` 31/31, `server` 27/27, `web` 2/2 = **60/60**)
  - Local REAL validation (`phase3_validate.mjs` against PG16+pgvector, Sarvam STT/TTS, Gemini): **21/21 checks PASS**
