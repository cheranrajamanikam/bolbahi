# BolBahi — Complete Product Build Final Report (Localhost Only)

- **Branch:** `feature/finale-build` (branched from `fix/finale-readiness` `c5d3677`; **zero** pushes to `main` or live Render)
- **Database:** Isolated local WSL2 PostgreSQL + `pgvector` (`127.0.0.1:5432/bolbahi`)
- **AI Stack Verified:** Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001` **HEALTHY**); OpenAI (`gpt-4o-mini` **HEALTHY**, plus `whisper-1` STT & `tts-1` WAV fallbacks **PASS (REAL)**); Sarvam STT (`saaras:v3`) & TTS (`bulbul:v3`) verified REAL through Feature 15, then `DEGRADED (HTTP 402: No credits available.)` (OpenAI Whisper/TTS fallback active).
- **Default ASHA Demo Journey:** **PASS** (text/synthetic debrief -> 3-visit segmentation -> Postgres draft save -> verbal correction `Sunita -> Savita` -> Register `All` vs `Officially Confirmed` separation -> `Aaj Ka Hisaab` -> page reload persistence).

---

## 1. Feature Status Matrix (Features 1–21)

| # | Feature | Tier | Status | Verification Type & Evidence | Files Changed / Added | Known Issues / Caveats |
|---:|---|---|---|---|---|---|
| 1 | Login Language Picker + Audio Instructions | CORE | **PASS** (`NOT VERIFIED` native translation) | REAL Postgres/cookie; `web.test.ts` #6; `playwright-gate` (`loginLanguageAndAuth=PASS`) | `packages/web/src/i18n/*`, `App.tsx`, `SettingsScreen.tsx`, `api.ts`, `ttsPlayer.ts` | Sarvam TTS fell back after credit exhaustion (`HTTP 402`); non-EN UI copy requires native speaker review |
| 2 | Integrity Counter (`Mentioned / Saved / Needs detail`) | CORE | **PASS** | REAL Gemini + Postgres; `v2-workflows.test.ts` #15; `playwright-gate` (`integrityCounter=PASS`) | `assistant-service.ts`, `SpeakScreen.tsx`, `v2-workflows.test.ts` | Live DB/extraction counts; prompts once when visits differ |
| 3 | Evidence on Tap | CORE | **PASS** | `core.test.ts` #8; `playwright-gate` (`evidenceOnTap=PASS`) | `ReviewScreen.tsx`, `RegisterScreen.tsx`, `core.test.ts` | Shows verbatim segment/offset + provenance or `"No supporting words found"` |
| 4 | To-Do + Reminder Cards | CORE | **PASS** | REAL Postgres (`followups`); `v2-workflows.test.ts` #16; `playwright-gate` (`todoReminders=PASS`) | `storage.ts`, `postgres-store.ts`, `routes/api.ts`, `DashboardScreen.tsx` | Privacy-safe generic wording (no names); fixed IST date column shift bug |
| 5 | Voice Due List (`kal kiske ghar jaana hai?`) | CORE | **PASS** | REAL DB query; `v2-workflows.test.ts` #17; `playwright-gate` (`voiceDueList=PASS`) | `core/types.ts`, `assistant-service.ts`, `SpeakScreen.tsx`, `v2-workflows.test.ts` | Deterministic DB lookup; speaks & lists or states none due |
| 6 | Time-Saved Counter | QUICK WIN | **PASS** | `web.test.ts` #7; `playwright-gate` (`timeSavedCounter=PASS`) | `preferences.ts`, `DashboardScreen.tsx`, `SettingsScreen.tsx`, `web.test.ts` | Labelled estimate; clamped `1–60` min/visit config |
| 7 | Spoken Commands (`undo` / `repeat` / `slower`) | QUICK WIN | **PASS** | REAL DB; `v2-workflows.test.ts` #18; `playwright-gate` (`spokenCommands=PASS`) | `storage.ts`, `postgres-store.ts`, `assistant-service.ts`, `SpeakScreen.tsx` | Two-step confirmation before `undo`; never silently deletes confirmed records |
| 8 | Export PDF & CSV (All vs Confirmed + Noto) | QUICK WIN | **PASS** | REAL `pdfkit` (`NotoSansDevanagari.ttf`); `v2-workflows.test.ts` #19; `playwright-gate` (`exportPdfCsv=PASS`) | `pdf-export.ts`, `packages/server/assets/fonts/NotoSans*.ttf`, `routes/api.ts`, `RegisterScreen.tsx` | Explicit All Records vs Officially Confirmed separation |
| 9 | Share `Aaj Ka Hisaab` PDF & `wa.me` | QUICK WIN | **PASS** | `web.test.ts` #8; `v2-workflows.test.ts` #20; `playwright-gate` (`shareSummary=PASS`) | `preferences.ts`, `DashboardScreen.tsx`, `pdf-export.ts`, `routes/api.ts` | `hideNamesOnShare=true` default + privacy notice; `/api/aaj-ka-hisaab.pdf` |
| 10 | Real Pipeline Evaluation (`~10` debriefs) | QUICK WIN | **PASS** | REAL Gemini `gemini-3.5-flash-lite` (`scripts/run-real-eval.mjs`): `10/10` visits (`15/15`), `55/55` (100%) fields, `1` invented, med `1114 ms`, worst `2016 ms` | `eval/real-pipeline-bench.json`, `scripts/run-real-eval.mjs`, `docs/EVAL_RESULTS.md` | Weak spot logged: `"mahila"` mapped as `unnamed.name="Mahila"` on `eval_09_hinglish_incomplete_pronoun` |
| 11 | Supervisor Dashboard | EXTENDED | **PASS** | REAL Postgres + RBAC; `v2-workflows.test.ts` #21; `playwright-gate` (`supervisorRoleGate=PASS`) | `postgres-store.ts`, `routes/api.ts`, `SupervisorScreen.tsx`, `Navbar.tsx`, `App.tsx` | Returns `403` for ASHA/default, `200` for Supervisor/ANM; confirmed records only |
| 12 | Role Templates (`ASHA`/`ANM`/`Anganwadi`) | EXTENDED | **PASS** | `web.test.ts` #9; `playwright-gate` (`roleTemplates=PASS`) | `preferences.ts`, `ReviewScreen.tsx`, `SettingsScreen.tsx`, `web.test.ts` | Maps strictly to existing real Register fields (`ASHA` default) |
| 13 | Append-Only Record History | EXTENDED | **PASS** | REAL Postgres (`audit_logs`); `v2-workflows.test.ts` #22; `playwright-gate` (`recordHistory=PASS`) | `storage.ts`, `postgres-store.ts`, `routes/api.ts`, `ReviewScreen.tsx` | Who/what/when timeline visible in Review |
| 14 | Voice Search (`show Sunita's visits`) | EXTENDED | **PASS** | REAL DB search; `v2-workflows.test.ts` #23; `playwright-gate` (`voiceSearch=PASS`) | `core/types.ts`, `assistant-service.ts`, `SpeakScreen.tsx`, `v2-workflows.test.ts` | Deterministic search; never invents matching visits |
| 15 | Area Summary (Village/Location counts) | EXTENDED | **PASS** | REAL DB aggregation; `v2-workflows.test.ts` #24; `playwright-gate` (`areaSummary=PASS`) | `routes/api.ts`, `RegisterScreen.tsx`, `DashboardScreen.tsx` | Village/area breakdown in Register & Aaj Ka Hisaab |
| 16 | Spoken Language Switch (`Kannada mein bolo`) | EXTENDED | **PASS** (STT `NOT VERIFIED: 402`) | `v2-workflows.test.ts` #25; `playwright-gate` (`spokenLangSwitch=PASS`) | `assistant-service.ts`, `SpeakScreen.tsx`, `App.tsx`, `web/api.ts` | Switches across 7 supported languages; honest message if unsupported |
| 17 | Big-Button Low-Text Mode | EXTENDED | **PASS** | `web.test.ts` #10; `playwright-gate` (`bigButtonLowText=PASS`, `>=54px` buttons) | `preferences.ts`, `index.css`, `App.tsx`, `SettingsScreen.tsx` | `[data-low-text="true"]` 56px+ targets & condensed labels |
| 18 | Mutable Sound Cues | EXTENDED | **PASS** | `web.test.ts` #11; `playwright-gate` (`soundCues=PASS`) | `soundCues.ts`, `SpeakScreen.tsx`, `SettingsScreen.tsx`, `web.test.ts` | WebAudio tones with `isTtsSpeaking` guard against overlapping TTS |
| 19 | PWA + Offline Draft Queue | EXTENDED | **PASS** | `web.test.ts` #3; `playwright-gate` (`pwaAndOfflineQueue=PASS`) | `manifest.webmanifest`, `sw.js`, `index.html`, `main.tsx`, `SpeakScreen.tsx` | SW caches app shell only (`/api/` bypassed); deduped retry sync |
| 20 | Push Notifications | EXTENDED | **NOT VERIFIED** | — | — | Requires HTTPS origin + VAPID keys & Web Push endpoint not run locally |
| 21 | Authoritative Danger-Sign Flags | EXTENDED | **PASS** | `core.test.ts` #9 (`>=8` MoHFW URL rules); `playwright-gate` (`dangerSignFlags=PASS`) | `ReviewScreen.tsx`, `DashboardScreen.tsx`, `NotificationsScreen.tsx`, `core.test.ts`, `api.ts`, `assistant-service.ts`, `storage.ts` | Cites MoHFW Dakshata/HBYC URLs; non-diagnostic disclaimer; human review required; fixed Postgres FK save order & NTFS rename fallback |

---

## 2. Dependencies Added

| Package | Version | Workspace | Reason |
|---|---|---|---|
| `pdfkit` | `^0.21.0` | `@bolbahi/server` | Generate server-side Register & `Aaj Ka Hisaab` PDFs with embedded Noto Devanagari & Latin fonts |
| `@types/pdfkit` | `^0.17.7` | `@bolbahi/server` | TypeScript declarations for `pdfkit` |
| `playwright-core` | `1.66.0` | root `devDependencies` | Automated localhost browser regression gate & 7-language/mobile/theme verification against local Chrome |

---

## 3. Verification Runs Executed After Latest Source Build

| Check / Suite | Type (REAL vs MOCKED) | Latest Result | Evidence Summary |
|---|---|---|---|
| `npm run typecheck` | Static (`tsc --noEmit`) | **PASS** | 0 errors across `@bolbahi/core`, `@bolbahi/server`, `@bolbahi/web` |
| `npm run lint` | Static (`eslint`) | **PASS** | 0 errors (15 unused-var warnings) |
| `npm test` | Mixed (in-memory/file unit + Express supertest + MOCKED fetch fallback) | **PASS (`88/88`)** | `core`: 34/34; `server`: 43/43 (`server.test.ts` #9 verifies OpenAI STT/TTS fallback on Sarvam `402`); `web`: 11/11 |
| `npm run eval` | Rules harness (42 synthetic transcripts) | **PASS** | Segmentation `95.2%`, Name Match `94.4%`, Danger Recall `91.4%`, Negation `100.0%`, p50 `0.63 ms`, p95 `2.66 ms` |
| `npm run build` | Production build | **PASS** | `packages/web/dist/assets/index-ofyPCu56.js` (`408.14 kB`), `index-8XZ_EKfX.css` (`20.96 kB`), `server` + `core` `dist/` |
| `npm audit --omit=dev` | Supply-chain check | **1 high (`zod <4.6.6`)** | Breaking upgrade (`zod@4.6.7`) intentionally not auto-forced; full `npm audit` reports 7 advisories (6 dev-only `vitest`/`vite`/`esbuild`/`tinypool`, 1 prod `zod`) |
| Bundle Secret Scan (`packages/web/dist`) | Static scan vs `.env` values + key patterns | **PASS (`0` secrets)** | Scanned 6 built files against 6 `.env` secrets (incl. `OPENAI_API_KEY`) & regexes; `secretHits: []` |
| `scripts/final-acceptance-check.mjs` | **REAL** (Chrome + Express + Postgres + Gemini) | **PASS** | 6 native-script Unlock UIs (`hi/kn/ta/te/ml/en`); **7-language REAL Gemini extraction** (`en/hi/hinglish/kn/ta/te/ml`, native names extracted, paced against RPM 429); light/dark `data-theme` toggle; Mobile `390x844` overflow `<=390px` on Home/Speak/Review/Register; consent unchecked on load; 0 raw audio saved; drafts excluded from Official; 2-worker isolation (`cross-PATCH HTTP 403`); `0` console/page/5xx errors |
| `scripts/playwright-gate.mjs` | **REAL** Gemini + OpenAI Audio + Postgres (Sarvam `402`) | **PASS** (Sarvam STT `NOT VERIFIED`; REAL audio capture via OpenAI Whisper) | 23/24 checks **PASS** plus **REAL audio synthesis (`tts-1`) & Chrome mic capture -> OpenAI `whisper-1` STT -> 3-visit extraction**; `sarvamSttCapture`: `NOT VERIFIED (HTTP 402: No credits available.; REAL audio capture PASS via OpenAI Whisper)` |

---

## 4. Remaining Limitations & Manual Checks Required

| Item | Category | Action Needed From User |
|---|---|---|
| Sarvam STT & TTS Credits | External Provider | Account returned `HTTP 402: No credits available.` as of `2026-12-12T18:33:14Z`; top up Sarvam credits to use live STT/TTS instead of browser fallback |
| Live Microphone Capture (7 languages) | **MANUAL** | Speak live test debriefs in `en`, `hi`, `hinglish`, `kn`, `ta`, `te`, `ml` into physical hardware mic after topping up Sarvam credits |
| Non-English UI Translations (`hi/kn/ta/te/ml`) | **MANUAL** | Have native ASHA/ANM speakers review UI phrasing in `packages/web/src/i18n/{hi,kn,ta,te,ml}.ts` |
| Mobile Phone PWA Install & Push (Feature 20) | **MANUAL / NOT VERIFIED** | Test "Add to Home Screen" on Android Chrome over HTTPS and configure VAPID keys if push notifications are later enabled |
| Gemini Free-Tier Burst RPM | Rate Limit | Rapid consecutive multi-turn bursts (`~14` calls in `16s`) hit Gemini `HTTP 429`, triggering deterministic `rules-fallback`; `eval_09` also invented generic `"Mahila"` as name when unnamed |
