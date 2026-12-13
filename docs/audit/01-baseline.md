# Phase 1 — Baseline Functionality Audit

**Date:** 2026-12-11 | **Branch:** `fix/finale-readiness` | **Base commit:** `0771a1d`  
**Pre-existing uncommitted changes in tree (prior session):** `packages/server/src/app.ts`, `packages/server/src/middleware/rate-limit.ts`, `eval/results/report.md`

---

## 1. Architecture Summary

| Workspace / File | Role | Key Exports / Entrypoints |
|---|---|---|
| `packages/core` (`@bolbahi/core`) | Deterministic NLP, safety & domain engine | `segmentTranscript`, `RulesExtractor`, `LLMExtractor`, `detectDangerSigns`, `checkSymptomNegation`, `detectRecordIssues`, `confirmRecord`, `reconcileSession`, `generateDayCloseSummary`, `applyCorrection`, `undoLastCorrection`, `formatRecordForReadback` |
| `packages/server` (`@bolbahi/server`) | Express API, AI orchestration, auth, DB/JSON store | `index.ts`, `app.ts`, `routes/api.ts`, `ai-pipeline.ts`, `assistant-service.ts`, `llm-service.ts`, `stt-service.ts`, `tts-service.ts`, `embedding-service.ts`, `memory-service.ts`, `auth-service.ts`, `storage.ts`, `db/postgres-store.ts`, `db/migrations/001_init.sql` |
| `packages/web` (`@bolbahi/web`) | React 18 + Vite 6 PWA/SPA | `App.tsx`, `api.ts`, `i18n.ts`, `index.css`, `Navbar.tsx` (hidden), `OdometerNumber.tsx`, 9 screens (`Dashboard`, `Speak`, `Review`, `Register`, `Memory`, `Accuracy`, `HealthDashboard`, `Notifications`, `Settings`) |
| Tooling / Deploy | CI, containers, hosting, smoke test | `.github/workflows/ci.yml`, `Dockerfile`, `docker-compose.yml`, `render.yaml`, `vercel.json`, `api/index.ts`, `scripts/smoke-test.mjs` |

---

## 2. Baseline Command & Test Results

| Check | Command | Status | REAL / MOCKED | Evidence |
|---|---|---|---|---|
| Typecheck | `npm run typecheck` | **PASS** | REAL | Exit `0` (`@bolbahi/core`, `@bolbahi/server`, `@bolbahi/web`) |
| Lint | `npm run lint` | **FAIL** | REAL | Exit `2`: missing `eslint.config.(js\|mjs\|cjs)` for ESLint 9.39.5 |
| Core tests | `npm run test:core` | **PASS** | REAL (deterministic) | 29/29 (`core.test.ts` 20, `multilingual.test.ts` 9) |
| Server tests | `npm run test:server` | **PASS** | **MOCKED** | 22/22 (`MockSTTProvider`, `JsonFileDataStore`, `GEMINI_API_KEY` deleted) |
| Web tests | `npm run test:web` | **PASS** | **MOCKED** | 2/2 (`i18n` `hi`/`en` parity + `getExportCsvUrl` only; zero UI rendering tests) |
| Prod build | `npm run build` | **PASS** | REAL | `core` + `server` + `web` (`dist/assets/index-*.js` 347.48 kB) |
| Dev build | `npm run dev` | **NOT VERIFIED** | — | Not started in Phase 1; tested in Phase 3 |
| Synthetic Eval | `npm run eval` | **PASS** | **MOCKED / SYNTHETIC** | 42 transcripts: Seg `95.2%`, Name `96.6%`, Danger `91.5%`, Neg `100.0%`, p95 `4.49ms` |
| Smoke test | `node scripts/smoke-test.mjs` | **PASS (fallback)** | PARTIAL REAL | 16/16 on `:4799`; Gemini failed (`HTTP 400`) -> `rules-fallback`; JSON store |
| `npm audit` | `npm audit` | **FAIL** | REAL | 7 vulns: 2 critical (`tinypool`), 2 high (`zod <4.6.6`), 3 moderate (`@vitest/mocker`, `esbuild`) |

---

## 3. Page & Feature Audit Matrix

| Feature / Page | Status | Evidence | Issues / Gaps |
|---|---|---|---|
| **Home** (`DashboardScreen` `home`) | **PARTIAL** | `DashboardScreen.tsx:217-508` | Hardcoded fake sparkline bars (`:461-464`); `getTodayISO()` uses UTC instead of IST (`:58`); `effectiveRecords` falls back to stale `records` prop (`:193`); follow-up/flag actions lack `try/catch` (`:175-191`) |
| **Speak / Voice** (`SpeakScreen`) | **PARTIAL** | `SpeakScreen.tsx:82-895` | `consentGiven` pre-checked `true` (`:85`) & unchecked on `handleFullDebriefSubmit` (`:466`); `SpeechRecognition` & `MediaRecorder -> /api/transcribe` race on `transcriptRef` (`:280-315`); no Cancel button; `onSessionReady` passes only last message as `session.transcript` (`:434`); live mic **MANUAL** |
| **STT (7 languages)** | **PARTIAL** | `stt-service.ts`, `routes/api.ts:375` | `saaras:v3` code exists (`hi, kn, ta, te, ml, en, hinglish`); `.env` `SUPPORTED_LANGUAGES` omits `hinglish`; no automated 7-language synthetic WAV fixture test |
| **Conversation** (`assistant-service.ts`) | **PARTIAL** | `assistant-service.ts:149-422` | Multi-turn state (`history`, `askedQuestions`, `currentQuestion`, `conversationState`) works on JSON store, **dropped in Postgres** (`001_init.sql` & `postgres-store.ts`) |
| **TTS** (`tts-service.ts`) | **PARTIAL** | `SpeakScreen.tsx:178`, `ReviewScreen.tsx:71`, `DashboardScreen.tsx:154` | `SpeakScreen` uses `/api/tts` (Sarvam `bulbul:v3`) + browser fallback; `ReviewScreen` & `DashboardScreen` bypass `/api/tts` and call `speechSynthesis` directly |
| **Extraction (Gemini + Rules)** | **FAIL (real LLM)** | `ai-pipeline.ts`, `llm-service.ts`, `extractor.ts` | `.env` has broken `LLM_MODEL=LLM_MODEL=gemini-3.5-flash-lite` + 26-char invalid `GEMINI_API_KEY` -> `HTTP 400`; `findSpan` searches whole transcript from index 0 instead of segment (`ai-pipeline.ts:69`); `reconcileSession` checks `status === 'draft'` so `recordsIncomplete` is always `0` (`reconciliation.ts:29`); `MAT_VAGINAL_BLEEDING` matches bare `/(bleeding\|khoon)/i` (`danger-rules.ts:36`) |
| **Review** (`ReviewScreen`) | **PARTIAL** | `ReviewScreen.tsx:40-435` | Inline edit omits `gestation` & `age` (blocking fields, `:300-332`); `alert()` error handling (`:107-166`); on reload `transcript` joins all records (`App.tsx:141`) |
| **Register** (`RegisterScreen`) | **PARTIAL** | `RegisterScreen.tsx:29-339`, `api.ts:407` | All vs Confirmed views exist; CSV export leaks `access_code` in URL query (`api.ts:413`) and ignores `workerId` (`routes/api.ts:906`); uses `window.prompt` (`:107`); no delete/archive safeguard |
| **Aaj Ka Hisaab** (`summary`) | **PARTIAL** | `routes/api.ts:850`, `DashboardScreen.tsx:511` | IST date filtering works; `Session Structured Summary` disappears after page refresh (`sessionId` null); JSON `deleteSession` leaks follow-ups (`storage.ts:155`) |
| **Memory** (`MemoryScreen`) | **PARTIAL** | `MemoryScreen.tsx`, `memory-service.ts` | UTF-8 mojibake (`â†’`, `Â·`, `âœ…`, `â Œ` at `:152,175,181,299`); weak clinical PII regex (`memory-service.ts:37`) |
| **Accuracy & Limits** (`AccuracyScreen`) | **PARTIAL** | `AccuracyScreen.tsx` | Light-only `#FFFBFB` card breaks dark mode (`:66`); `hinglish` missing from matrix (`:39-46`) |
| **API Health** (`HealthDashboardScreen`) | **PARTIAL** | `HealthDashboardScreen.tsx`, `routes/api.ts:102` | `embeddings` reports `HEALTHY` without validating `GEMINI_API_KEY` (`embedding-service.ts:104-114`); unauthenticated external probes |
| **Notifications & Settings & Auth** | **PARTIAL** | `NotificationsScreen.tsx`, `SettingsScreen.tsx`, `App.tsx`, `api.ts` | `App.tsx:165,171` badge counts only `awaiting_review`; sign-out doesn't clear session (`:655`); hidden dead `<Navbar>` (`:611`); `api.ts:17` hardcodes `'bolbahi2026'` in client JS |

---

## 4. Must-Preserve List

- Multilingual deterministic extraction, negation scoping, and MoHFW source-linked danger-sign alerts (`danger-rules.ts`).
- Strict confirmation gating (`409 RECORD_CONFIRMATION_BLOCKED` on blocking issues).
- Separation of `All Records` vs `Officially Confirmed Records`, IST `Aaj Ka Hisaab`, zero-PII memory separation.
- Sarvam STT (`saaras:v3`) / TTS (`bulbul:v3`) integration & explicit deterministic fallback labelling.
- Khata/ledger visual identity (cream paper + terracotta accents, light/dark modes, Indic fonts).

---

## 5. Initial Ranked Bug List (Merged with Phase 2 in `02-backend.md`)

- **P0:** Missing Postgres `DATABASE_URL` + silent production JSON degradation (`index.ts:31`); Postgres schema drops session conversation state (`001_init.sql`); broken `workerId` isolation (`routes/api.ts`); invalid `GEMINI_API_KEY` & malformed `LLM_MODEL=LLM_MODEL=...` in `.env`; `reconcileSession` checks `'draft'` instead of `'incomplete'` (`reconciliation.ts:29`); `rate-limit` blocks `/api/health` without `trust proxy` (local uncommitted fix).
- **P1:** `SpeakScreen` `SpeechRecognition` vs `MediaRecorder` overwrite/duplication race; pre-checked consent & missing server consent check; no idempotency keys on `/sessions` & `/assistant/turn`; `ReviewScreen` inline edit lacks `gestation`/`age`; `api.ts` hardcodes access code + puts it in CSV URL; `MAT_VAGINAL_BLEEDING` false-positive regex; `JsonFileDataStore` lacks write locking & `deleteSession` leaks follow-ups; `npm run lint` broken + `npm audit` CVEs; `findSpan` offsets match from transcript start.
- **P2:** `MemoryScreen` mojibake & weak PII filter; `DashboardScreen` fake sparkline bars & UTC `getTodayISO()`; `AccuracyScreen` dark-mode defect & missing `hinglish` row; `App.tsx` badge count mismatch & dead hidden `<Navbar>`; `embeddings` false `HEALTHY` check; stale `HINDSIGHT_*` env vars.
