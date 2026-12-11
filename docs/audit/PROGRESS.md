# BolBahi Audit & Repair Progress

**Branch:** `fix/finale-readiness`  
**Last Updated:** 2026-12-11

| Phase | Status | Deliverable | Commit | Notes / Failures |
|---|---|---|---|---|
| Phase 1 — Spoken Workflow & Auth Audit | **DONE** | `docs/audit/PROGRESS.md` | Pending | Root-caused localhost 401 (`x-bolbahi-access-code` missing before unlock banner; no httpOnly session cookie); audited `SpeakScreen`, `tts-service`, `assistant-service`, `corrections.ts`, `DashboardScreen`, `SettingsScreen` |
| Phase 2 — Auth, Backend, Database | **DONE** | `/api/auth/{unlock,session,lock}`, `auth-service.ts`, `auth.ts`, `api.ts`, `App.tsx`, `SettingsScreen.tsx` | Pending | HttpOnly `bolbahi_session` cookie + signed HMAC auth flow implemented & tested (`v2-workflows.test.ts` #12; `64/64` tests pass, build pass); `127.0.0.1:5432/bolbahi` verified local |
| Phase 3 — Spoken Conversational Assistant | **IN PROGRESS** | — | — | Sentence-level TTS queue + autoplay unlock + mic echo guard, UI 7-state stepper (`Saving` added), voice intents (`skip`/`later`/`repeat`/`correct that`/`aaj ka hisaab`), 7-language verification |
| Phase 4 — Record Everything & Module Sync | **PENDING** | — | — | Register/Review/Aaj Ka Hisaab unified PG persistence, `visitsMentioned` + beneficiary-wise summaries, EN/HI voice corrections |
| Phase 5 — Fieldwork Integrity & Eval | **PENDING** | — | — | Integrity engine, evidence classification, offline queue, 7-language eval + real Sarvam/Gemini runs |
| Phase 6 — Localhost E2E & Final Deliverables | **PENDING** | `docs/audit/FINAL_REPORT.md`, `docs/RENDER_DEPLOYMENT_CHECKLIST.md` | — | Real Chrome fake-mic synthetic WAV E2E across all 7 languages + regression chain + 5-step demo script |
