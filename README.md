# बोलबही (BolBahi) v1.2 — Voice-First Fieldwork Assistant for India's Frontline Health Workers

**BolBahi** is a voice-first, multilingual digital ledger and conversational fieldwork assistant built for **ASHA, ANM, and Anganwadi** workers in India. A worker speaks naturally for 2–4 minutes about their field visits, and BolBahi structures multiple visit entries, links each field to its verbatim transcript evidence, identifies missing details, reads back what it understood, saves every partial entry safely, and compiles **Aaj Ka Hisaab** (Today's Work Summary).

> [!IMPORTANT]
> **Administrative Documentation Only:** BolBahi is not a medical diagnosis system, treatment recommendation engine, or replacement for official government health portals. Unconfirmed entries never appear in Officially Confirmed exports, and MoHFW danger-sign alerts always require human review.

---

## 1. Architecture & Data Flow (Speak → Memory)

```mermaid
flowchart LR
  A["Speak (Mic / Text)"] -->|"Audio chunk"| B["Sarvam STT (saaras:v3) / Browser Speech"]
  B -->|"Transcript"| C["AI Extraction Pipeline (Gemini / OpenAI / Groq + Zod)"]
  C -->|"Fallback if unconfigured/error"| D["Deterministic Multilingual Rules"]
  C --> E["Structured Records (stated / ai_interpreted / missing)"]
  D --> E
  E -->|"Partial Save"| F["PostgreSQL + pgvector / Local JSON Store"]
  E --> G["Review (Edit, Correct, Confirm)"]
  G -->|"Confirmed"| F
  F --> H["Register (All vs Confirmed)"]
  F --> I["Aaj Ka Hisaab (IST Asia/Kolkata)"]
  F --> J["Non-Sensitive Semantic Memory (Zero-PII)"]
```

---

## 2. Tech Stack & Folder Structure

- **Monorepo (`npm` workspaces)**:
  - `packages/core` (`@bolbahi/core`): Multilingual rules extractor, segmentation, negation, MoHFW danger-sign rules, issue detection, confirmation gating, reconciliation, summary, read-back, and TypeScript domain types.
  - `packages/server` (`@bolbahi/server`): Express API, Sarvam STT/TTS clients, multi-LLM service (Gemini, OpenAI, Groq), Zod-validated AI extraction pipeline, PostgreSQL + `pgvector` store (`001_init.sql`) with local JSON fallback, worker auth (`scryptSync` + HMAC tokens), and rate limiting.
  - `packages/web` (`@bolbahi/web`): React 18 + TypeScript + Vite frontend with Sarvam-inspired light/dark design system, Lucide icons, and responsive desktop/tablet/mobile layouts.

---

## 3. Feature Guide

- **Speak (Conversational Assistant & State Machine)**: Press **Speak** for a spoken greeting in the selected language (`hi`, `hinglish`, `en`, `kn`, `ta`, `te`, `ml`), followed by live listening, automatic transcript-to-AI processing, spoken read-back via **Sarvam TTS** (`bulbul:v3`) or explicit **Browser SpeechSynthesis** fallback, hands-free loop continuation (`shouldContinueListening`), follow-up merging into existing records, and automatic transition to Review.
  - **Conversation State Machine**: `IDLE → GREETING → SPEAKING → LISTENING → TRANSCRIBING → ANALYZING → GENERATING_FOLLOWUP → CONFIRMING → COMPLETED` (with `PAUSED`, `ERROR`, `RETRY`).
- **Home (Glassy Studio)**: Frosted-glass dock sidebar, terracotta hero card with circular confirmation ring, live odometer counters, calendar & today's follow-ups, quick actions, and **Aaj Ka Hisaab**.
- **Review**: Plain-language missing-field prompts (e.g., *"Village name is missing. Would you like to add it now?"*), verbatim transcript evidence highlighting, inline partial editing (`PATCH /api/records/:id`), natural corrections + undo, MoHFW danger-flag acknowledgement ("ANM Informed"), and strict confirmation gating (`409` if blocking fields are missing).
- **Register**: Two clearly separated views — **All Records** (`captured`, `incomplete`, `awaiting_review`, `ready_for_confirmation`, `confirmed`) and **Officially Confirmed Records** — with search, status/date filters, sorting, evidence modal, CSV export, and print view.
- **Aaj Ka Hisaab**: Computed strictly from saved database records in `Asia/Kolkata` (IST) local date: total visit entries, distinct named beneficiaries (no double-counting), services/medicines recorded, pending follow-ups, open danger flags, and listen/copy/export controls.
- **Memory (PostgreSQL + pgvector)**: Stores only approved non-sensitive terminology, village/sub-centre names, and preferences with `vector(256)` similarity search, strict zero-PII rejection (blocks phone numbers, 12-digit IDs, and clinical symptoms), and an interactive **Test Memory (Write → Read → Search)** round-trip button (`POST /api/memory/roundtrip-test`).
- **Notifications & Settings**: Centralized alerts view for danger flags, pending follow-ups, and incomplete records; Settings screen with **Load synthetic demo data** (`POST /api/demo/load`), **Clear demo data** (`DELETE /api/demo/clear`), Worker ID management, and `BOLBAHI_ACCESS_CODE` configuration.

---

## 4. Database Schema & Memory Separation

Schema migration: [001_init.sql](packages/server/src/db/migrations/001_init.sql)

1. `workers`: Frontline worker accounts (`ASHA`, `ANM`, `Anganwadi`) with salted `scrypt` PIN hashes.
2. `sessions`: Raw debrief transcripts and metadata, isolated by `worker_id`.
3. `records`: Protected beneficiary/visit records (`fields`, `danger_flags`, `issues`, `corrections`, `status`).
4. `followups`: Worker-confirmed and pending follow-up tracker entries.
5. `memory_items`: Non-sensitive vocabulary/places/preferences with `embedding vector(256)` (strictly separated from beneficiary health records).
6. `audit_logs`: Non-PII action trail.

---

## 5. AI Extraction, Providers & Health Checks

- **LLM Providers**: Configurable across **Google Gemini** (`gemini-4-hydrogen`), **OpenAI** (`gpt-4o-mini`), and **Groq** (`llama-3.3-70b-versatile`) with Zod schema validation, JSON repair-and-retry, timeouts, and explicit deterministic fallback labelling.
- **Speech Providers**: **Sarvam STT** (`saaras:v3`, `codemix` for Hinglish) and **Sarvam TTS** (`bulbul:v3`). Production never silently falls back to mock STT.
- **API Health (`GET /api/health/integrations`)**: Performs live checks across Gemini, OpenAI, Groq, Sarvam STT, Sarvam TTS, PostgreSQL, pgvector, Embeddings, Backend, Server Auth, and Frontend Connectivity (`HEALTHY`, `DEGRADED`, `UNAVAILABLE`, `NOT_CONFIGURED`).

---

## 6. Environment Variables

| Variable | Purpose | Required |
| :--- | :--- | :--- |
| `PORT` | Backend HTTP port (default `3000`) | Optional |
| `BOLBAHI_ACCESS_CODE` | API access code (`x-bolbahi-access-code`) | Recommended |
| `BOLBAHI_AUTH_SECRET` | HMAC secret for worker session tokens | Recommended |
| `DATABASE_URL` | PostgreSQL + pgvector connection string (falls back to `DATA_DIR` JSON if unset) | Optional |
| `SARVAM_API_KEY` | Sarvam AI key for STT (`saaras:v3`) and TTS (`bulbul`) | Optional (Dev) / Required (Prod STT) |
| `GEMINI_API_KEY` | Google Gemini API key | Optional |
| `OPENAI_API_KEY` | OpenAI API key | Optional |
| `GROQ_API_KEY` | Groq API key | Optional |
| `EMBEDDING_PROVIDER` | `gemini`, `openai`, or `local` (default `local`) | Optional |

---

## 7. Commands (Install, Build, Test, Run)

```bash
# 1. Install dependencies
npm install

# 2. Build all workspaces (core -> server -> web)
npm run build

# 3. Typecheck all workspaces
npm run typecheck

# 4. Run all automated tests
npm test

# 4b. Run end-to-end smoke test (Speak -> Extraction -> Review -> Register -> Hisaab -> Memory -> Persistence)
node scripts/smoke-test.mjs

# 5. Start development servers (backend :3000 + Vite :5173)
npm run dev

# 6. Start production server (serves built web/dist + API on :3000)
npm run build && node packages/server/dist/index.js

# 7. Start with Docker (PostgreSQL + pgvector + BolBahi)
docker compose up --build
```

---

## 8. 3-Minute Demo Walkthrough

1. **Settings → Synthetic Demo Data**: Open **Settings** from the dock sidebar and click **Load synthetic demo data** to populate 3 tagged demo visits (Lakshmi confirmed ANC, Rohan awaiting review, Meera incomplete) + 2 follow-ups.
2. **Home & Aaj Ka Hisaab**: Return to **Home** to view live odometer stats, the terracotta progress ring, today's follow-up calendar, and **Aaj Ka Hisaab**.
3. **Speak (Voice Loop)**: Open **Speak**, toggle **Hands-free: ON**, and tap the circular **Speak** button (or click **Demo Visit**). Watch the state stepper advance through `LISTENING → ANALYZING → SPEAKING → CONFIRMING`, inspect the extracted record, and reply with a missing detail (e.g. village name) to see it merge into the existing record.
4. **Review & Register**: Confirm a record in **Review**, then verify it appears under **Officially Confirmed Records** in **Register**.
5. **Memory Round-Trip**: Open **Memory** and click **Test Memory (Write → Read → Search)** to verify live storage, embedding, and PII-safe search.
6. **Clean Up**: In **Settings**, click **Clear demo data** to remove all `sess_demo_` records.

---

## 9. Known Limitations

- **PostgreSQL / pgvector**: When `DATABASE_URL` is not configured or PostgreSQL is offline, BolBahi automatically uses `JsonFileDataStore` in `DATA_DIR` (`./data`).
- **AI Providers**: Requires at least one valid provider key (`GEMINI_API_KEY`, `OPENAI_API_KEY`, or `GROQ_API_KEY`) for LLM extraction; otherwise BolBahi explicitly labels outputs as **"Basic mode, AI unavailable"** using the deterministic multilingual rules extractor.
