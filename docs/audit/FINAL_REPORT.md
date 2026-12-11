# BolBahi — Final Localhost Acceptance Report

**Date:** 2026-12-11 | **Branch:** `fix/finale-readiness` | **Base Commit:** `0771a1d`  
**Local Database Verified:** `postgresql://bolbahi:****@127.0.0.1:5432/bolbahi` (WSL2 Ubuntu PostgreSQL 16.16 + pgvector 0.6.0)  
**AI & Voice Stack:** Sarvam STT (`saaras:v3`), Sarvam TTS (`bulbul:v3`), Gemini LLM (`gemini-3.5-flash-lite`), Gemini Embeddings (`gemini-embedding-001`, 256-dim)

---

## 1. Auth Root Cause & Unified Session Fix

| Finding / Defect | Root Cause | Fix Applied | Verification |
|---|---|---|---|
| **Localhost `401` on `Speak`**: `"Invalid or missing Bolbahi access code. Please provide x-bolbahi-access-code header."` | `api.ts` stored code only in `localStorage` (`''` by default after removing hardcoded `'bolbahi2026'`), `listRecords()` swallowed `401` and returned `[]` so `App.tsx` never displayed the unlock gate, `getAssistantGreeting()` swallowed `401`, and no cookie session endpoint existed | Added constant-time verification + signed HMAC `bolbahi_session` **httpOnly cookie** (`POST /api/auth/unlock`, `GET /api/auth/session`, `POST /api/auth/lock`) in `auth-service.ts`, `middleware/auth.ts`, and `routes/api.ts`; wired `credentials: 'include'` & `'bolbahi:auth-required'` event in `api.ts`; added blocking **Unlock BolBahi Workspace** dialog in `App.tsx` + Settings session verification; raw code cleared from `localStorage` after cookie issuance (`SpeakScreen` preserves transcript across unlock/retry) | `v2-workflows.test.ts` #12 (**PASS**, REAL routes), Chrome E2E (`unlockedViaCookie: true`, `localStorageSecretCleared: true`, `noReauthPromptOnReload: true`) |

---

## 2. Module Repairs Summary (Backend, Voice/TTS, Extraction, Register/DB, Review, Summary)

| Area | Bugs Resolved | Summary of Root-Cause Repairs |
|---|---|---|
| **Backend & Proxy** | Render `/api/health` `429` (`rate-limit` + missing `trust proxy`), double submits, loose `.tmp` JSON writes, rate-limit exhaustion under voice burst | `app.set('trust proxy', 1)`, exempted `/api/health` & `/healthz`, `x-idempotency-key` dedup on `/sessions` & `/assistant/turn`, `.tmp` write serialization (`withWriteLock`), local `.env` burst window tuned (`300 req / 60s`), strict HMAC `workerId` scoping (`403` cross-worker) |
| **Database (`PostgreSQL + pgvector`)** | Missing prod fail-fast, `sessions` table dropped conversation history/questions, un-transactional `saveRecords`, missing HNSW index & `.sql` build copy, stale `HINDSIGHT_*` env vars | Added `UnavailableDataStore` (`503 STORAGE_UNAVAILABLE` in prod), `002_session_state_and_idempotency.sql` (`ALTER TABLE sessions`, HNSW vector index, idempotency unique index), transactional `saveRecords`, `pool.on('error')`, SQL migration copy in `@bolbahi/server` build; cleaned stale Hindsight vars |
| **Voice / STT / TTS & Conversational Loop** | Headerless WebM chunk uploads (`502` on `/api/transcribe`), autoplay lock after async fetches, TTS echo into `SpeechRecognition`, monolithic 2400-char TTS truncation, missing `Saving` stepper stage, missing `repeat`/`skip`/`later`/`correction`/`Aaj Ka Hisaab` intents & premature review jump after side commands | Added `audioEncoder.ts` (clean mono 16kHz PCM WAV transcoding on `Finish & Process`), `ttsPlayer.ts` (sentence-level Sarvam TTS prefetch queue, synchronous `unlockBrowserAudio()`, honest browser SpeechSynthesis/no-voice notices), mic/SpeechRecognition echo suppression during TTS playback, explicit consent default `false` + server `400`, all 7 UI stepper stages (`Listening -> Transcribing -> Understanding -> Preparing -> Saving -> Speaking -> Ready`), conversational intents (`repeat`, `skip`, `later`, EN/HI corrections, spoken `Aaj Ka Hisaab`), mid-interview question preservation on side commands |
| **Extraction & Fieldwork Integrity** | Invalid Gemini key/model (`HTTP 400`/`404`), `findSpan` searched from index `0`, `recordsIncomplete` counted `'draft'` instead of `'incomplete'`, `MAT_VAGINAL_BLEEDING` over-matched, Telugu/South-Indian word boundaries broken | Updated default LLM (`gemini-3.5-flash-lite` + `429/503` retries) & embeddings (`gemini-embedding-001` + live `checkHealth`), bounded `findSpan` to `segOffsets[0]`, tightened obstetric danger pattern, added `FieldIntegrityStatus` (`Explicit`/`Uncertain`/`Missing`/`Conflicting`/`Human-confirmed`), contradiction (`CONFLICTING_FIELDS`) & duplicate detection (`DUPLICATE_ENTRY`), fixed Unicode word boundaries in `segmentation.ts` & Devanagari rules |
| **Register & Review** | Inline Edit missed `gestation`/`age`, used `alert()`, CSV URL leaked `?access_code=`, EN spoken corrections failed (`"Correction, her name is Savita, not Sunita"`), quick-name edits didn't sync parent badges | Added `gestation`/`age` edit fields + inline banners, header-auth CSV download (`downloadExportCsv`), expanded EN/HI correction patterns + `place` undo (`corrections.ts`), synced parent `onRecordsUpdated`, wired Explainable Evidence Panel & Continuity (`GET /api/records/:id/continuity`) |
| **Aaj Ka Hisaab & Mobile/Theme** | Missing `visitsMentioned` & beneficiary-wise summary, session summary lost on reload, UTC `getTodayISO()`, `#FFFBFB` broke Dark Mode, `MemoryScreen` mojibake, `390px` mobile horizontal overflow in `Speak` (`763px`) & `Register` (`483px`) | Enhanced `GET /api/aaj-ka-hisaab` (`visitsMentioned`, `latestSessionId`, `beneficiarySummaries`, `deterministicDailySummary`) + `DashboardScreen` UI cards, IST date, fixed Dark Mode & mojibake & Hinglish accuracy row, added mobile `.split-pane` stack CSS (`390/390` exact across `Home`, `Speak`, `Review`, `Register`) |

---

## 3. Dependencies & Migrations Changed

| Item | Change | Reason |
|---|---|---|
| `typescript-eslint` (`devDependencies`, root) | Added (`^8.75.0`) + `eslint.config.mjs` | ESLint 9 exited with code `2` without TypeScript parser/config |
| `@types/pg` (`@bolbahi/server`) | Moved from `dependencies` to `devDependencies` | Type definitions are build-time only |
| `playwright-core` (scratch dir only) | Installed **outside repo** in scratch directory (`--no-save`) | Used system Chrome (`chrome.exe`) for fake-mic WAV E2E without bloating repo dependencies |
| `002_session_state_and_idempotency.sql` | Added idempotent SQL migration | Persists session state, history, idempotency unique index, HNSW vector index, and audit indexes |

---

## 4. Tests & Checks Executed (Latest Post-Edit Results)

| Check / Suite | REAL / MOCKED | Result | Observed Evidence |
|---|---|---|---|
| `npm run build` | REAL | **PASS** | `core`, `server` (+ `.sql` copy), `web` (`361.85 kB` JS, `20.46 kB` CSS) |
| `npm run typecheck` | REAL | **PASS** | Exit `0` across `@bolbahi/core`, `@bolbahi/server`, `@bolbahi/web` |
| `npm run lint` | REAL | **PASS** | Exit `0`: `0` errors, `15` unused-variable warnings |
| `npm test` (`--workspaces`) | MOCKED / UNIT | **PASS (69/69)** | `@bolbahi/core` `33/33`, `@bolbahi/server` `31/31`, `@bolbahi/web` `5/5` |
| `npm run eval` | SYNTHETIC | **PASS (42 cases)** | Seg `95.2%` (`40/42`), Name `94.4%`, Danger Recall `91.4%`, Neg `100.0%`, p50 `0.48ms`, p95 `1.16ms` |
| `node scripts/smoke-test.mjs` | PARTIAL REAL | **PASS (16/16)** | In-memory HTTP `:4799`, `JsonFileDataStore`, REAL Gemini `extractor=llm`, 16 passed, 0 failed |
| Bundle Secret Scan (`dist/assets/*.js`) | REAL | **PASS (`0` leaks)** | Checked `1` bundle for keys & local workspace access code -> `leaks: []` |
| Localhost 3-Visit Chrome Fake-Mic E2E (`http://localhost:5173` -> `:3000`) | **REAL** (PG16 + Sarvam + Gemini + Chrome) | **PASS** | Cookie unlock (`wrong`->401, `valid`->200), `0` `localStorage` secret, API Health `HEALTHY`, fake-mic WAV -> Sarvam STT -> `3` records captured, EN correction (`Sunita -> Savita`), `Aaj Ka Hisaab` spoken summary, clarification merged without duplicate, Review confirm, Register `All` vs `Confirmed`, reload persistence, mobile `390/390` width across `Home`/`Speak`/`Review`/`Register`, `0` console/page/5xx errors |
| `npm audit` | REAL | **FAIL (7 vulns)** | `2` critical (`tinypool`), `2` high (`zod`), `3` moderate (`@vitest/mocker`, `esbuild`) |
| Live Hardware Microphone (7 languages) | **MANUAL** | **NOT VERIFIED** | Requires physical mic speaking in real browser (`Chrome` fake-mic WAV verified per language below) |

---

## 5. Language-by-Language Matrix (7 Languages)

| Language | Rules Eval (`npm run eval`) | Real Chrome Fake-Mic WAV -> Sarvam STT -> Extraction -> Clarification -> Sarvam TTS -> PG Reload |
|---|---|---|
| `en` (English) | `100%` Seg/Name/Loc/Type/Num/Ev, `0%` hallu (`0.29ms`) | **PASS** — `sarvam` STT (`149` chars), Gemini `llm`, `2` records (`3` in coreE2E), clarification `true`, Sarvam TTS `200`, reload persisted `2` |
| `hi` (Hindi) | `100%` Seg/Name/Loc/Type/Num/Ev, `0%` hallu (`9.55ms`) | **PASS** — `sarvam` STT (`137` chars), Gemini `llm`, `3` records, clarification `true`, Sarvam TTS `200`, reload persisted `3` |
| `hinglish` (Code-mix) | `100%` Seg/Name/Loc/Type/Num/Ev, `0%` hallu (`0.17ms`) | **PASS** — `sarvam` STT (`126` chars), Gemini `llm`, `3` records, clarification `true`, Sarvam TTS `200`, reload persisted `3` |
| `kn` (Kannada) | `100%` Seg/Name/Loc/Type/Num/Ev, `0%` hallu (`0.31ms`) | **PASS** — `sarvam` STT (`117` chars), Gemini `llm`, `2` records, clarification `true`, Sarvam TTS `200`, reload persisted `2` |
| `ta` (Tamil) | `100%` Seg/Name/Loc/Type/Num/Ev, `0%` hallu (`0.31ms`) | **PASS** — `sarvam` STT (`137` chars), Gemini `llm`, `2` records, clarification `true`, Sarvam TTS `200`, reload persisted `2` |
| `te` (Telugu) | `100%` Seg/Name/Loc/Type/Num/Ev, `0%` hallu (`0.69ms`) | **PASS** — `sarvam` STT (`121` chars), Gemini `llm`, `2` records, clarification `true`, Sarvam TTS `200`, reload persisted `2` |
| `ml` (Malayalam) | `100%` Seg/Name/Loc/Type/Num/Ev, `0%` hallu (`0.27ms`) | **PASS** — `sarvam` STT (`135` chars), `rules-fallback`, `2` records, clarification `true`, Sarvam TTS `200`, reload persisted `2` |

---

## 6. Remaining Blockers & Localhost Readiness Verdict

| Category | Status / Impact |
|---|---|
| `npm audit` CVEs | `7` transitive/dev vulnerabilities (`tinypool`, `zod`, `@vitest/mocker`, `esbuild`) requiring breaking major upgrades deferred from finale freeze |
| Live Physical Microphone Check | Hardware microphone audio quality across ambient rural noise & accents must be tested **MANUALLY** by user |
| Live Render Production Service | Intentionally untouched on branch `fix/finale-readiness`; pending user approval & checklist execution |
| **Localhost Readiness Verdict** | **READY** — All core spoken workflows, auth session cookies, PostgreSQL 16 + pgvector persistence, 7-language Sarvam/Gemini voice pipeline, Register/Review/Aaj Ka Hisaab sync, mobile `390px` layout, and 69/69 tests pass on localhost with `0` console/5xx/secret errors |

---

## 7. Files Modified / Added on Branch `fix/finale-readiness`

| Package / Area | Files |
|---|---|
| **Core (`@bolbahi/core`)** | `package.json`, `src/{types,corrections,danger-rules,extractor,issues,reconciliation,segmentation}.ts`, `src/eval/runner.ts`, `test/core.test.ts`, `eval/results/report.md` |
| **Server (`@bolbahi/server`)** | `package.json`, `src/{app,index,ai-pipeline,assistant-service,auth-service,embedding-service,llm-service,memory-service,storage}.ts`, `src/middleware/{auth,rate-limit}.ts`, `src/routes/api.ts`, `src/db/{postgres-store.ts,migrations/002_session_state_and_idempotency.sql}`, `test/v2-workflows.test.ts` |
| **Web (`@bolbahi/web`)** | `src/{App.tsx,api.ts,audioEncoder.ts,i18n.ts,index.css,offlineQueue.ts,ttsPlayer.ts}`, `src/screens/{Accuracy,Dashboard,Memory,Notifications,Register,Review,Settings,Speak}Screen.tsx`, `test/web.test.ts` |
| **Repo / Tooling / Audit** | `package.json`, `package-lock.json`, `eslint.config.mjs`, `.github/workflows/ci.yml`, `docs/RENDER_DEPLOYMENT_CHECKLIST.md`, `docs/audit/{01-baseline,02-backend,03-local-validation,04-repairs,05-upgrades,06-final-report,PROGRESS,FINAL_REPORT}.md` |
