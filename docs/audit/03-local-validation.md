# Phase 3 — Local Environment Validation Report

**Date:** 2026-12-11 | **Branch:** `fix/finale-readiness` | **DB Host Verified Local:** `postgresql://bolbahi:****@127.0.0.1:5432/bolbahi` (WSL2 Ubuntu PostgreSQL 16.16 + pgvector 0.6.0)

---

## 1. Environment & Real Service Verification

| Component | Status | REAL / MOCKED | Evidence |
|---|---|---|---|
| **Local PostgreSQL 16 + pgvector** | **PASS** | REAL | `PG_INIT_OK_127`, `/api/health` -> `storage=postgres-pgvector`, `/api/health/integrations` -> `postgres: HEALTHY`, `pgvector: HEALTHY` |
| **Vite Frontend + `/api` Proxy** | **PASS** | REAL | `http://127.0.0.1:5175/` returned `index.html` (`VITE_HTML_OK: true`); `/api/health` proxied to `:3000` (`ok`, `postgres-pgvector`) |
| **Sarvam TTS (`bulbul:v3`)** | **PASS** | REAL | `POST /api/tts` (`hi-IN`) returned `provider=sarvam`, WAV `audioBase64` len `230872` |
| **Sarvam STT (`saaras:v3`)** | **PASS** | REAL | Transcribed real TTS WAV audio -> `provider=sarvam`, `"सुनीता सात महीने की गर्भवती है और कल्याणपुर में रहती है।"` |
| **Gemini LLM (`gemini-3.5-flash-lite`)** | **PARTIAL** | REAL | `/api/health/integrations` -> `HEALTHY`; `POST /api/assistant/turn` succeeded (`200`) in Run 1 (`extractor=llm`, 2 records), hit intermittent `HTTP 503` in Run 2 (`rules-fallback` activated cleanly; no 503 retry in `llm-service.ts`) |
| **Gemini Embeddings (`gemini-embedding-001`)** | **PARTIAL** | REAL | `text-embedding-004` returned `404`; `gemini-embedding-001` (`256`-dim) returned `200`, `embeddings: HEALTHY` |
| **Live Microphone Capture** | **MANUAL** | — | Hardware mic input requires manual browser testing (synthetic TTS WAV used for STT verification) |

---

## 2. End-to-End Synthetic Journey & Failure-Mode Results (Localhost + Postgres)

| Check | Status | REAL / MOCKED | Evidence & Findings |
|---|---|---|---|
| Worker registration & HMAC tokens | **PASS** | REAL | Registered `workerA` & `workerB`, received signed tokens (`wrk_*`) |
| Multi-beneficiary debrief -> extraction | **PASS** | REAL | 2 records created (Sunita + Meena); Run 1 used `llm` (`gemini-3.5-flash-lite`), Run 2 used `rules-fallback` after transient `503` |
| Follow-up turn merge on Postgres | **FAIL** | REAL | `records` jumped `2 -> 3` (spawned duplicate Meena record) instead of merging because `PostgresDataStore` drops `session.currentQuestion` (**B-03**) |
| Voice correction & confirmation | **PASS** | REAL | `POST /records/:id/correct` (`nahi, Savita, Sunita nahi`) -> `Savita`; `POST /confirm` -> `confirmed`; `view=confirmed` & `aaj-ka-hisaab` updated (`confirmed=1`) |
| Record persistence across restart | **PASS** | REAL | Killed & restarted server -> `GET /records?view=all` returned all `3` records from Postgres |
| Multi-turn session state on restart | **FAIL** | REAL | `history=undefined`, `conversationState=undefined` after restart on Postgres (**B-03**) |
| Duplicate submission protection | **FAIL** | REAL | Concurrent identical `POST /sessions` created two sessions (`sess_...4ko1r` & `sess_...ig9d9`) (**B-09**) |
| Worker session isolation | **FAIL** | REAL | `workerB` `PATCH /records/:id` on `workerA`'s record returned `HTTP 200`; `default` `GET /records` saw `5` `workerA` records (**B-04**) |
| Memory PG+pgvector roundtrip | **FAIL** | REAL | `POST /api/memory/roundtrip-test` returned `ok=false` when mixing/searching under `gemini` embedding fallback or stale test rows |
| Prod DB failure behavior (`5499`) | **FAIL** | REAL | `NODE_ENV=production` + unreachable PG silently degraded to `storage=json-file` instead of failing/reporting `NOT READY` (**B-02**) |
