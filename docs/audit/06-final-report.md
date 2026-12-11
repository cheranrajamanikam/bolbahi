# BolBahi — Phase 6 Finale Acceptance & Audit Report

**Date:** 2026-12-11 | **Branch:** `fix/finale-readiness` | **Base Commit:** `0771a1d`  
**Local Runtime Stack Verified:** Node.js v24.9.0, PostgreSQL 16.16 + pgvector 0.6.0 (`127.0.0.1:5432`), Sarvam STT (`saaras:v3`), Sarvam TTS (`bulbul:v3`), Gemini LLM (`gemini-3.5-flash-lite`), Gemini Embeddings (`gemini-embedding-001`, 256-dim).

---

## 1. Baseline vs Final Verification Summary

| Script / Gate | Baseline (Phase 1) | Final (Phase 6) | REAL / MOCKED | Evidence |
|---|---|---|---|---|
| `npm run typecheck` | **PASS** (exit `0`) | **PASS** (exit `0`) | REAL | `core`, `server`, `web` compiled with `0` TS errors |
| `npm run lint` | **FAIL** (exit `2`) | **PASS** (exit `0`) | REAL | ESLint 9 + `eslint.config.mjs`: `0` errors, `16` unused-var warnings |
| `npm test` (`--workspaces`) | **PASS** (53/53) | **PASS** (63/63) | MOCKED / UNIT | `@bolbahi/core` `32/32`, `@bolbahi/server` `28/28`, `@bolbahi/web` `3/3` |
| `npm run build` | **PASS** | **PASS** | REAL | `core`, `server` (+ `.sql` copy to `dist`), `web` (`354.12 kB` JS, `20.09 kB` CSS) |
| `npm run eval` | **PASS** (42 cases) | **PASS** (42 cases + 7 langs) | MOCKED / SYNTHETIC | Seg `95.2%` (`40/42`), Name `94.4%`, Danger `91.4%`, Neg `100.0%`, p50 `0.43ms`, p95 `1.16ms` |
| `node scripts/smoke-test.mjs` | **PASS** (rules fallback) | **PASS** (`16/16`, `extractor=llm`) | PARTIAL REAL | In-memory HTTP `:4799`, `JsonFileDataStore` (`storage=json-file`), REAL Gemini `extractor=llm` |
| `npm audit` | **FAIL** (`7` vulns) | **FAIL** (`7` vulns) | REAL | `2` critical (`tinypool`), `2` high (`zod`), `3` moderate (`@vitest/mocker`, `esbuild`) |
| Localhost Full API + PG Journey | **FAIL** (B-02, B-03, B-04, B-09) | **PASS** | **REAL** | `http://127.0.0.1:3000`: PG16+pgvector, Sarvam TTS/STT, Gemini LLM/Embeddings, HMAC isolation, bundle scan |
| Live Browser UI Walkthrough (Chrome DevTools) | **NOT VERIFIED** | **NOT VERIFIED** | **MANUAL** | Chrome remote debugging (`DevToolsActivePort`) unavailable on host; HTML SPA (`200`) & unit/API verified instead |
| Render Production Endpoint | Untouched per rules | **NOT VERIFIED** | — | Live Render URL/env untouched on `fix/finale-readiness` |

---

## 2. All Ranked Bugs, Root Causes & Repairs

| ID | Sev | Area | Root Cause | Fix & Files Modified | Regression Evidence |
|---|---|---|---|---|---|
| **B-01** | **P0** | Infra / Health | `rate-limit` blocked `/api/health` behind proxy; missing `trust proxy` | `app.set('trust proxy', 1)`; exempted `/api/health`, `/healthz`, non-`/api`; `.unref()` timer (`app.ts`, `middleware/rate-limit.ts`) | `v2-workflows.test.ts` #10 (`PASS`) |
| **B-02** | **P0** | DB / Persistence | Prod silently degraded to JSON/`/tmp` if `DATABASE_URL` missing or PG down | Added `UnavailableDataStore`; prod returns `503` `STORAGE_UNAVAILABLE` unless `ALLOW_JSON_IN_PRODUCTION=true` (`storage.ts`, `index.ts`, `routes/api.ts`) | `v2-workflows.test.ts` #8 (`PASS`) |
| **B-03** | **P0** | DB / Schema | `001_init.sql` dropped session `history`, `conversationState`, `currentQuestion`, `askedQuestions`; `saveRecords` un-transactional; build omitted `.sql` | `002_session_state_and_idempotency.sql` (`ALTER TABLE sessions`, HNSW vector index, unique idempotency index); `saveRecords` transaction + `pool.on('error')` (`postgres-store.ts`, `server/package.json`) | REAL PG16 restart + follow-up merge (`PASS`) |
| **B-04** | **P0** | Security / Auth | `default` bypassed `workerId` filter; `:id` routes skipped ownership checks | Strict `ownsResource()` + signed token `workerId` scoping across all routes (`routes/api.ts`, `assistant-service.ts`) | `v2-workflows.test.ts` #6 + Phase 6 cross-worker `403` (`PASS`) |
| **B-05** | **P0** | AI / Config | `.env` broken `LLM_MODEL=LLM_MODEL=...` & invalid key; `gemini-4-hydrogen` & `text-embedding-004` 404s; fake-healthy embeddings | Default `gemini-3.5-flash-lite` + `429/503` retries + `/models` check; `gemini-embedding-001` + live `checkHealth()` (`llm-service.ts`, `embedding-service.ts`, `routes/api.ts`) | Phase 6 `/api/health/integrations` (`HEALTHY`, REAL) |
| **B-06** | **P0** | Core / Integrity | `reconcileSession` checked `status === 'draft'` -> `recordsIncomplete` always `0` | Updated filter to `incomplete`/`captured`/`draft` + blocking issues (`reconciliation.ts`) | `core.test.ts` (`PASS`) |
| **B-07** | **P1** | Voice / Consent | UI pre-checked consent `true`; server accepted `consentGiven=false` | Default consent `false` in `SpeakScreen.tsx`; server enforces `400 CONSENT_REQUIRED` (`routes/api.ts`, `assistant-service.ts`) | `v2-workflows.test.ts` #7 + Phase 6 `400` (`PASS`) |
| **B-08** | **P1** | Voice / STT | `SpeechRecognition` & `MediaRecorder` raced in `transcriptRef`; no Cancel; truncated transcript | Split `sarvamTranscriptRef` vs `browserTranscriptRef`; added Cancel; full transcript saved; expanded `express.raw` types (`SpeakScreen.tsx`, `app.ts`) | `npm run build` (`PASS`) + REAL `/api/transcribe` |
| **B-09** | **P1** | Idempotency | Duplicate submits created duplicate sessions & records | Added `x-idempotency-key` dedup on `POST /sessions` (DB + in-flight map) & `/assistant/turn` (`storage.ts`, `postgres-store.ts`, `routes/api.ts`, `api.ts`) | Phase 6 `idempotentDeduplicated: true` (`PASS`) |
| **B-10** | **P1** | Review / UI | Inline edit omitted `gestation` & `age`; used `alert()` | Added `gestation`/`age` inputs + accessible inline error banner (`ReviewScreen.tsx`) | `npm run typecheck` + `build` (`PASS`) |
| **B-11** | **P1** | Security / Bundle | Client bundle embedded default access code & CSV URL `?access_code=`; static prod signing fallback | Removed secret in `api.ts` & `codePlaceholder` in `i18n.ts`; header-auth `downloadExportCsv`; fail-fast prod secret (`auth-service.ts`, `App.tsx`, `RegisterScreen.tsx`) | `web.test.ts` #2 + Phase 6 `bundleScan: 0 leaks` (`PASS`) |
| **B-12** | **P1** | Safety / Rules | `MAT_VAGINAL_BLEEDING` matched bare `/(bleeding\|khoon)/i` | Tightened obstetric pattern & excluded nose/gum bleeding & *khoon ki kami* (`danger-rules.ts`) | `core.test.ts` (`PASS`) |
| **B-13** | **P1** | Storage / JSON | Unserialized JSON `.tmp` writes; `deleteSession` leaked follow-ups | Added per-store `withWriteLock`, unique `.tmp` filenames, follow-up cleanup (`storage.ts`) | Server suite `28/28` (`PASS`) |
| **B-14** | **P1** | Evidence / TTS | `findSpan` searched from index `0`; Review/Dashboard bypassed `/api/tts` | Bounded `findSpan` to `segOffsets[0]`; wired `synthesizeSpeech` with browser fallback (`ai-pipeline.ts`, `ReviewScreen.tsx`, `DashboardScreen.tsx`) | `npm run build` (`PASS`) |
| **B-15** | **P1** | CI / Deps | `npm run lint` exited `2`; `@types/pg` in `dependencies` | Added `eslint.config.mjs`, `typescript-eslint`, fixed root `lint` & `ci.yml`, moved `@types/pg` to `devDependencies` | `npm run lint` exit `0` (`PASS`) |
| **B-16** | **P2** | Memory / Encoding | `MemoryScreen` UTF-8 mojibake; weak PII filter; `roundtrip-test` bug | Fixed mojibake strings; expanded multilingual PII filter; fixed `roundtrip-test` (`MemoryScreen.tsx`, `memory-service.ts`, `routes/api.ts`) | `v2-workflows.test.ts` #9 + Phase 6 `ok: true` (`PASS`) |
| **B-17** | **P2** | Home / Dark Mode | Fake sparklines; UTC `getTodayISO()`; `#FFFBFB` broke dark mode; missing `Hinglish` row; dead `<Navbar>` | Removed fake sparklines; IST date; dark-mode CSS vars + `Hinglish` row; unified badge counts; removed `<Navbar>`; surfaced A11y toggles | `npm run build` + `typecheck` (`PASS`) |

---

## 3. Competitive Upgrades (Phase 5)

| Priority | Feature | Files Added / Changed | Verification |
|---|---|---|---|
| **1** | **Fieldwork Integrity Engine** (`Explicit`, `Uncertain`, `Missing`, `Conflicting`, `Human-confirmed`, duplicate & contradiction checks, targeted follow-ups) | `packages/core/src/{types,issues,reconciliation}.ts`, `core.test.ts` | `core.test.ts` (`PASS`) + Phase 6 `reconcile` (`PASS`) |
| **2** | **Explainable Evidence Panel & Reconciliation Bar** (verbatim quotes, `[start..end]` offsets, confirmation-required flags) | `packages/web/src/screens/ReviewScreen.tsx`, `App.tsx` | `typecheck` + `build` (`PASS`) |
| **3** | **Offline-First Capture Queue** (`localStorage` draft queue, `Sync Now`, auto-sync on `online`, honest offline badge) | `packages/web/src/offlineQueue.ts`, `SpeakScreen.tsx`, `web.test.ts` | `web.test.ts` #3 (`PASS`) |
| **4** | **Patient Continuity Endpoint & Reference Panel** (`GET /api/records/:id/continuity`, `referenceOnly: true`) | `routes/api.ts`, `api.ts`, `ReviewScreen.tsx`, `v2-workflows.test.ts` | `v2-workflows.test.ts` #11 + Phase 6 `200` (`PASS`) |
| **5** | **7-Language Evaluation Matrix** (Unicode boundary fixes in `segmentation.ts`, Devanagari extraction rules in `extractor.ts`) | `eval/runner.ts`, `segmentation.ts`, `extractor.ts`, `core/package.json`, `eval/results/report.md` | `npm run eval` + `eval_7lang_real.mjs` (`7/7` REAL) |

---

## 4. Provider Verification Matrix (Phase 6 Localhost)

| Provider / Service | Verification Type | Status | Evidence |
|---|---|---|---|
| **PostgreSQL 16.16 + pgvector 0.6.0** | **REAL** (local WSL2 `127.0.0.1:5432`) | **PASS** | `/api/health` -> `storage=postgres-pgvector`; `/api/health/integrations` -> `HEALTHY` (`29ms`); `roundtrip-test` `200 ok:true` |
| **Sarvam STT (`saaras:v3`)** | **REAL** (live API + TTS WAV audio) | **PASS** | `/api/health/integrations` `HEALTHY` (`354ms`); `POST /api/transcribe?lang=hi-IN` `200` (`provider=sarvam`, `49` chars); 7/7 languages in Phase 5 |
| **Sarvam TTS (`bulbul:v3`)** | **REAL** (live API) | **PASS** | `/api/health/integrations` `HEALTHY`; `POST /api/tts` `200` (`provider=sarvam`, WAV base64 audio); 7/7 languages in Phase 5 |
| **Gemini LLM (`gemini-3.5-flash-lite`)** | **REAL** (live API) | **PASS** | `/api/health/integrations` `HEALTHY` (`382ms`); `POST /api/sessions` `201` (`extractorUsed=llm`, 2 records); `smoke-test` `extractor=llm` |
| **Gemini Embeddings (`gemini-embedding-001`)** | **REAL** (live API, 256-dim) | **PASS** | `/api/health/integrations` `HEALTHY` (`521ms`); pgvector memory roundtrip `ok=true` |
| **Live Browser UI & Microphone** | **MANUAL** | **NOT VERIFIED** | Chrome DevTools port unavailable; hardware mic per language requires manual user verification |

---

## 5. 7-Language Evaluation Matrix

| Language | Rules Eval (`npm run eval` — Synthetic) | REAL Pipeline (`Sarvam TTS -> Sarvam STT -> Gemini LLM`) |
|---|---|---|
| `hi` (Hindi) | `100%` Seg / Name / Loc / Type / Num / Evidence, `0%` hallu, `0` false danger (`9.46ms`) | `sarvam` TTS + `sarvam` STT (`PASS`), Gemini `llm` (`2` records, reconciled `true`, `8,315ms`) |
| `hinglish` | `100%` all metrics, `0%` hallu, `0` false danger (`0.17ms`) | `sarvam` TTS + `sarvam` STT (`PASS`), Gemini `llm` (`2` records, reconciled `true`, `7,328ms`) |
| `en` (English) | `100%` all metrics, `0%` hallu, `0` false danger (`0.28ms`) | `sarvam` TTS + `sarvam` STT (`PASS`), Gemini `llm` (`2` records, reconciled `true`, `11,561ms`) |
| `kn` (Kannada) | `100%` all metrics, `0%` hallu, `0` false danger (`0.30ms`) | `sarvam` TTS + `sarvam` STT (`PASS`), Gemini `llm` (`2` records, reconciled `true`, `8,281ms`) |
| `ta` (Tamil) | `100%` all metrics, `0%` hallu, `0` false danger (`0.30ms`) | `sarvam` TTS + `sarvam` STT (`PASS`), Gemini `llm` (`2` records, reconciled `true`, `11,661ms`) |
| `te` (Telugu) | `100%` all metrics, `0%` hallu, `0` false danger (`0.69ms`) | `sarvam` TTS + `sarvam` STT (`PASS`), Gemini `llm` (`2` records, reconciled `true`, `5,287ms`) |
| `ml` (Malayalam) | `100%` all metrics, `0%` hallu, `0` false danger (`0.27ms`) | `sarvam` TTS + `sarvam` STT (`PASS`), Gemini `llm` (`2` records, reconciled `true`, `6,742ms`) |

---

## 6. Security, Migrations, Dependencies & Remaining Limitations

| Category | Finding / Detail | Status |
|---|---|---|
| **Bundle & Secret Scan** | Removed `'bolbahi2026'` from `api.ts` and `i18n.ts`; removed `?access_code=` CSV URL secret; verified `packages/web/dist/assets/index-*.js` contains `0` credential or access-code leaks | **PASS** |
| **Auth & Worker Isolation** | `401` on missing access code; signed HMAC `x-worker-token` isolates records across workers (`sessionIsolationLeakedCount: 0`, cross-worker `PATCH` returns `403`) | **PASS** |
| **Consent & Clinical Safety** | Explicit consent required (`false` default in UI, `400 CONSENT_REQUIRED` on server); MoHFW danger flags require human review and make zero diagnostic claims | **PASS** |
| **Migrations & Dependencies** | Added `002_session_state_and_idempotency.sql`; added `typescript-eslint` (devDep) for ESLint 9; moved `@types/pg` to `devDependencies` | **APPLIED** |
| **Known Limitations** | 1) `npm audit` reports `7` dev/transitive CVEs (`tinypool`, `zod`, `@vitest/mocker`, `esbuild` — fixing via breaking major upgrades deferred). 2) Chrome DevTools UI walkthrough & live mic capture per language require manual browser verification. 3) Live Render deployment not inspected or updated on this branch. | **OPEN** |

---

## 7. Readiness Verdict & Acceptance Checklist

- **Verdict:** **READY (Localhost API, PostgreSQL+pgvector, Sarvam/Gemini Pipeline, Security & Build Verified)** — pending **MANUAL** browser UI + live microphone checks before pushing/deploying with user approval.

| Acceptance Criterion | Status |
|---|---|
| Core build, typecheck, lint (`0` errors), unit/integration tests (`63/63`), smoke test (`16/16`) pass | **PASS** |
| Local PostgreSQL 16 + pgvector connected cleanly with `001` & `002` migrations and transaction/HNSW indexes | **PASS** |
| REAL Sarvam STT/TTS, Gemini LLM extraction, and Gemini Embeddings verified (`HEALTHY`) | **PASS** |
| Worker session isolation, idempotency, consent enforcement, and zero bundle secrets verified | **PASS** |
| Local `.env` untouched/ignored by Git; `main` untouched; zero push or Render mutations executed | **PASS** |
| Live desktop/mobile browser walkthrough & live mic tests in 7 languages | **MANUAL** |
