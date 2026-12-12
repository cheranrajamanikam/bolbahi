# BolBahi — Product Build & Regression Gate Progress

**Branch:** `feature/finale-build` (created from `fix/finale-readiness` `c5d3677`)  
**Started:** 2026-12-12  
**Note on Rule 1:** This tracks Features 1–21 & Final Acceptance cleanly. Each feature runs existing tests + Playwright 3-visit regression gate before committing on `feature/finale-build`.

| # | Feature | Tier | Status | Evidence | Files | Issues / Notes |
|---|---|---|---|---|---|---|
| 1 | Login Language Picker + Audio Instructions | CORE | **PASS** (non-EN UI `NOT VERIFIED` native speaker) | `70/70` unit (`web.test.ts` #6), `playwright-gate` (`loginLanguageAndAuth=PASS`) | `packages/web/src/i18n/*`, `App.tsx`, `SettingsScreen.tsx`, `api.ts`, `ttsPlayer.ts` | Non-English UI text awaits native speaker verification |
| 2 | Integrity Counter (`Mentioned / Saved / Needs detail`) | CORE | **PASS** | `71/71` unit (`v2-workflows.test.ts` #15), `playwright-gate` (`integrityCounter=PASS`, 0 errors) | `assistant-service.ts`, `SpeakScreen.tsx`, `v2-workflows.test.ts` | Live DB/extraction counts + spoken readout & mismatch prompt |
| 3 | Evidence on Tap | CORE | **PASS** | `71/71` unit (`core.test.ts` #8), `playwright-gate` (`evidenceOnTap=PASS`, 0 errors) | `ReviewScreen.tsx`, `RegisterScreen.tsx`, `core.test.ts` | Exact segment/offsets or explicit `"No supporting words found"` |
| 4 | To-Do + Reminder Cards | CORE | **PASS** | `72/72` unit (`v2-workflows.test.ts` #16), `playwright-gate` (`todoReminders=PASS`, 0 errors) | `storage.ts`, `postgres-store.ts`, `routes/api.ts`, `web/src/api.ts`, `DashboardScreen.tsx` | Privacy-safe generic reminder cards + Done/Snooze + local IST date round-trip fix |
| 5 | Voice Due List (`kal kiske ghar jaana hai?`) | CORE | **PASS** | `73/73` unit (`v2-workflows.test.ts` #17), `playwright-gate` (`voiceDueList=PASS`, 0 errors) | `core/types.ts`, `assistant-service.ts`, `web/api.ts`, `SpeakScreen.tsx`, `v2-workflows.test.ts` | Deterministic DB due list (name, village, reason) + honest empty readout |
| 6 | Time-Saved Counter | QUICK WIN | **PASS** | `74/74` unit (`web.test.ts` #7), `playwright-gate` (`timeSavedCounter=PASS`, 0 errors) | `preferences.ts`, `DashboardScreen.tsx`, `SettingsScreen.tsx`, `web.test.ts` | Labelled estimate + clamped 1–60 min/visit config in Home & Settings |
| 7 | Spoken Commands (`undo` / `repeat` / `slower`) | QUICK WIN | **PASS** | `75/75` unit (`v2-workflows.test.ts` #18), `playwright-gate` (`spokenCommands=PASS`, 0 errors) | `storage.ts`, `postgres-store.ts`, `assistant-service.ts`, `web/api.ts`, `SpeakScreen.tsx` | `"slower"` adjusts TTS pace, `"repeat"` replays, `"undo"` asks confirm & protects confirmed records |
| 8 | Export PDF & CSV (All vs Officially Confirmed + Noto) | QUICK WIN | **PASS** | `76/76` unit (`v2-workflows.test.ts` #19), `playwright-gate` (`exportPdfCsv=PASS`, NotoDeva font embedded) | `pdf-export.ts`, `assets/fonts/NotoSans*.ttf`, `routes/api.ts`, `RegisterScreen.tsx`, `web/api.ts` | Separated All vs Officially Confirmed PDF/CSV + embedded Noto Devanagari & Latin fonts |
| 9 | Share Summary (`Aaj Ka Hisaab` PDF / `wa.me`) | QUICK WIN | **PASS** | `78/78` unit (`web.test.ts` #8, `v2-workflows.test.ts` #20), `playwright-gate` (`shareSummary=PASS`) | `preferences.ts`, `DashboardScreen.tsx`, `pdf-export.ts`, `routes/api.ts`, `web/api.ts` | Default hide-names toggle, privacy notice, `wa.me` share & `/api/aaj-ka-hisaab.pdf` |
| 10 | Real Pipeline Evaluation (`~10` debriefs -> `docs/EVAL_RESULTS.md`) | QUICK WIN | **PASS** | `node scripts/run-real-eval.mjs` (REAL Gemini): `10/10` visits, `55/55` (100%) fields, `1` invented (`"Mahila"`), med `1114ms`, worst `2016ms` | `eval/real-pipeline-bench.json`, `scripts/run-real-eval.mjs`, `docs/EVAL_RESULTS.md` | Honest weak spot documented: generic `"mahila"` mapped as name when unnamed |
| 11 | Supervisor Dashboard | EXTENDED | **PASS** | `79/79` unit (`v2-workflows.test.ts` #21), `playwright-gate` (`supervisorRoleGate=PASS`, 0 errors) | `core/types.ts`, `storage.ts`, `postgres-store.ts`, `routes/api.ts`, `SupervisorScreen.tsx`, `Navbar.tsx`, `App.tsx` | Role-gated (403 ASHA/default, 200 Supervisor/ANM); confirmed records only + per-worker bar chart |
| 12 | Role Templates (`ASHA`/`ANM`/`Anganwadi`) | EXTENDED | **PASS** | `80/80` unit (`web.test.ts` #9), `playwright-gate` (`roleTemplates=PASS`, 0 errors) | `preferences.ts`, `ReviewScreen.tsx`, `SettingsScreen.tsx`, `web.test.ts` | Config-driven selector (`ASHA` default) mapped strictly to real register fields |
| 13 | Append-Only Record History | EXTENDED | **IN PROGRESS** | — | — | Who/what/when log viewable in Review |
| 14 | Voice Search (`show Sunita's visits`) | EXTENDED | **PENDING** | — | — | Deterministic DB search spoken & shown |
| 15 | Area Summary (Village/Location counts) | EXTENDED | **PENDING** | — | — | Saved-record village counts |
| 16 | Spoken Language Switch (`Kannada mein bolo`) | EXTENDED | **PENDING** | — | — | Switch among supported languages by voice |
| 17 | Big-Button Low-Text Mode | EXTENDED | **PENDING** | — | — | Larger targets & concise icons |
| 18 | Mutable Sound Cues | EXTENDED | **PENDING** | — | — | Listening/saved tones never overlapping TTS |
| 19 | PWA + Offline Draft Queue | EXTENDED | **PENDING** | — | — | Manifest + SW + local queue sync & status |
| 20 | Push Notifications | EXTENDED | **PENDING** | — | — | Local feasibility / HTTPS web-push check |
| 21 | Authoritative Danger-Sign Flags | EXTENDED | **PENDING** | — | — | NHM/MoHFW source links, human review |
| — | Final Acceptance & Final Report | ACCEPTANCE | **PENDING** | — | `docs/audit/FINAL_REPORT.md` / `docs/FINAL_REPORT.md` | Full suite, bundle scan, `npm audit`, 7-lang journey |
