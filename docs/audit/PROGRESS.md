# BolBahi Audit & Repair Progress

**Branch:** `fix/finale-readiness`  
**Last Updated:** 2026-12-11

| Phase | Status | Deliverable | Commit | Notes / Failures |
|---|---|---|---|---|
| Phase 1 — Spoken Workflow & Auth Audit | **DONE** | `docs/audit/PROGRESS.md` | Pending | Root-caused localhost 401 (`x-bolbahi-access-code` missing before unlock banner; no httpOnly session cookie); audited `SpeakScreen`, `tts-service`, `assistant-service`, `corrections.ts`, `DashboardScreen`, `SettingsScreen` |
| Phase 2 — Auth, Backend, Database | **DONE** | `/api/auth/{unlock,session,lock}`, `auth-service.ts`, `auth.ts`, `api.ts`, `App.tsx`, `SettingsScreen.tsx` | Pending | HttpOnly `bolbahi_session` cookie + signed HMAC auth flow implemented & tested (`v2-workflows.test.ts` #12; `64/64` tests pass, build pass); `127.0.0.1:5432/bolbahi` verified local |
| Phase 3 — Spoken Conversational Assistant | **DONE** | `ttsPlayer.ts`, `SpeakScreen.tsx`, `assistant-service.ts`, `corrections.ts`, `DashboardScreen.tsx`, `ReviewScreen.tsx` | Pending | Sentence-level Sarvam TTS queue + autoplay unlock + echo-safe mic guard; 7-state stepper (`Saving` added); `repeat`/`skip`/`later`/correction/`Aaj Ka Hisaab` voice intents; `67/67` tests pass |
| Phase 4 — Record Everything & Module Sync | **DONE** | `routes/api.ts`, `DashboardScreen.tsx`, `RegisterScreen.tsx`, `v2-workflows.test.ts` #14 | Pending | Unified `/api/aaj-ka-hisaab` (`visitsMentioned`, `latestSessionId`, `beneficiarySummaries`, `deterministicDailySummary`) across Register/Review/Dashboard; `68/68` tests & `lint` pass |
| Phase 5 — Fieldwork Integrity & Eval | **DONE** | `eval/results/report.md`, `reconciliation.ts`, `ReviewScreen.tsx`, `offlineQueue.ts` | Pending | 42-case eval PASS (Seg 95.2%, Name 94.4%, Neg 100.0%, p95 1.19ms) + 7/7 language scenarios 100%; Fieldwork Integrity & Evidence intact |
| Phase 6 — Localhost E2E & Final Deliverables | **DONE** | `docs/audit/FINAL_REPORT.md`, `docs/RENDER_DEPLOYMENT_CHECKLIST.md` | Pending | All 69/69 unit tests, 16/16 smoke tests, 42-case eval, real Chrome 3-visit fake-mic E2E (`0` console/5xx/overflow), and all 7 languages (`en, hi, hinglish, kn, ta, te, ml`) PASS on localhost |
