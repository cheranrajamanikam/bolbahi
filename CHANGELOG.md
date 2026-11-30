# Changelog

## v1.2.1 — Glassy Studio UI, Conversation State Machine & Hackathon Delivery
- **Backend Reliability & Access Control**: Fixed `BOLBAHI_ACCESS_CODE` mismatch (`bolbahi2026`), wrapped all API routes in async error-catching middleware, added `/api` 404 JSON fallback, and guaranteed JSON error responses with `Content-Type: application/json` (no empty JSON responses).
- **Conversation State Machine (`assistant-service.ts`)**: Added `ConversationState` (`IDLE`, `GREETING`, `SPEAKING`, `LISTENING`, `TRANSCRIBING`, `ANALYZING`, `GENERATING_FOLLOWUP`, `CONFIRMING`, `COMPLETED`, `PAUSED`, `ERROR`, `RETRY`), follow-up merging into existing records (`mergeFollowUpAnswerIntoExisting`), `askedQuestions` deduplication, `shouldContinueListening`, `shouldOpenReview`, and script-based language switch detection.
- **Glassy Studio UI**: Redesigned `App.tsx`, `DashboardScreen.tsx`, `SpeakScreen.tsx`, and `index.css` with frosted-glass dock sidebar, terracotta hero card + circular progress ring, `OdometerNumber` counters, mobile bottom dock, conversation state stepper, circular pulsing mic button, and hands-free mode toggle.
- **Settings, Notifications & Diagnostics**: Added `SettingsScreen` (with `POST /api/demo/load`, `DELETE /api/demo/clear`, access code editor, and data reset), `NotificationsScreen`, and `POST /api/memory/roundtrip-test` in `MemoryScreen`.

## v1.2.0 — End-to-End Pipeline Repair, pgvector Memory & Sarvam-Inspired UI
- **Speak → AI → Review Pipeline**: Added greeting-before-listening flow, eliminated `MediaRecorder` async chunk race on stop, added schema-validated LLM extraction (`ai-pipeline.ts`) with JSON repair-and-retry, field provenance (`stated`, `ai_interpreted`, `missing`, `conflicting`), and automatic transition to Review.
- **Review & Register**: Added refresh/logout persistence in `App.tsx`, plain-language missing-field prompts, inline partial editing (`PATCH /api/records/:id`), and separated **All Records** from **Officially Confirmed Records**.
- **Aaj Ka Hisaab**: Fixed `Asia/Kolkata` (IST) local date filtering and added distinct visit-entry vs unique-beneficiary counts.
- **Memory**: Replaced Hindsight with PostgreSQL + `pgvector` (`001_init.sql`, `postgres-store.ts`, `memory-service.ts`, `embedding-service.ts`) with strict zero-PII enforcement and local vector fallback.
- **Providers & Auth**: Added Sarvam STT (`saaras:v3`), Sarvam TTS (`bulbul:v3`), multi-LLM support (Gemini `gemini-4-hydrogen`, OpenAI, Groq), worker registration/login (`scrypt` + HMAC tokens), and 11-point live API Health diagnostics.
