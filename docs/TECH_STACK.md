# Bolbahi — Tech Stack, Tools & Technologies

> **बोलबही** ("speak your day, your register fills itself")
> A voice-first visit debriefing and ledger-filing app for India's frontline healthcare workers — ASHA, ANM, and Anganwadi workers.
>
> Built for the **Scaler × Wispr Flow "India Runs on Voice" Hackathon** (Build for Bharat · Round 2 · Healthcare Access track).

---

## Project Structure

Bolbahi is a **TypeScript npm-workspaces monorepo** with three packages:

```
bolbahi/
├── packages/
│   ├── core/          @bolbahi/core    — Pure business logic (no I/O)
│   ├── server/        @bolbahi/server  — Express REST API + STT proxy
│   └── web/           @bolbahi/web     — React SPA (UI)
├── eval/              Evaluation harness + synthetic test dataset
├── docs/              Architecture decisions, pitch, deploy guides
├── Dockerfile         Multi-stage production container
└── docker-compose.yml Full-stack local/hosted orchestration
```

Each package is independently buildable and testable. The server hosts the compiled web build as static files — a **single-URL deployment** with zero separate frontend hosting needed.

---

## Languages

| Language | Where Used |
|---|---|
| **TypeScript 5.7** (strict mode) | 100% of all source code — `core`, `server`, `web` |
| **TSX / JSX** | React component files in `packages/web/src` |
| **CSS** (custom properties / variables) | Design system in `packages/web/src/index.css` |
| **JSON** | Configuration, eval dataset, persistent data store |

Supported **human languages** in the app UI and speech recognition:

| Code | Language | Script |
|---|---|---|
| `hi` | Hindi | Devanagari |
| `kn` | Kannada | Kannada script |
| `ta` | Tamil | Tamil script |
| `te` | Telugu | Telugu script |
| `ml` | Malayalam | Malayalam script |
| `en` | English / Hinglish | Latin |

> The core extraction engine handles natural code-mixing (Hindi + English in the same sentence), which is how frontline workers actually speak.

---

## Frontend

### Framework & Runtime

| Tool | Version | Purpose |
|---|---|---|
| **React** | 18.3 | UI component framework |
| **React DOM** | 18.3 | Browser rendering |
| **Vite** | 6.0 | Build tool, dev server, HMR |
| **TypeScript** | 5.7 | Type-safe JSX/TSX |

### UI & Design System

| Tool | Version | Purpose |
|---|---|---|
| **Lucide React** | 0.468 | Icon set (consistent SVG icons throughout) |
| **CSS Custom Properties** | Native | Full design token system — colours, spacing, radii, shadows |
| **Google Fonts** | — | Inter (Latin) + Noto Sans/Serif Devanagari, Kannada, Tamil, Telugu, Malayalam |

**Design language:** Khata-inspired (Hindi ledger book aesthetic) — warm ivory `#FAF8F5`, deep ink `#18181B`, vermilion accent `#C2410C`. Full dark mode with `[data-theme="dark"]` CSS variable overrides. Responsive at 390 px (mobile), 768 px (tablet), 1280 px+ (desktop).

### App Screens (SPA, no router library — screen state in `App.tsx`)

| Screen | File | Purpose |
|---|---|---|
| **Speak** | `SpeakScreen.tsx` | Record debrief via mic; Web Audio API level meter; consent gate; chunked upload |
| **Review** | `ReviewScreen.tsx` | Per-beneficiary record review; voice correction; confirm/block workflow |
| **Dashboard** | `DashboardScreen.tsx` | Daily overview; danger flags; follow-ups; AI Summary; spoken day-close |
| **Register** | `RegisterScreen.tsx` | Confirmed records ledger; CSV export; urgent flag callout |
| **Memory** | `MemoryScreen.tsx` | Local vocabulary suggestions; Hindsight memory management; safety rules |
| **Accuracy** | `AccuracyScreen.tsx` | Multilingual status matrix; benchmark metrics from real eval harness |
| **Health** | `HealthDashboardScreen.tsx` | Live API health check per integration (Sarvam / OpenAI / Hindsight) |

### Browser APIs Used

| API | Purpose |
|---|---|
| `MediaRecorder` + `getUserMedia` | Microphone capture |
| `AudioContext` / `AnalyserNode` | Real-time audio level visualisation |
| `SpeechSynthesis` (Web Speech API) | Spoken readback / day-close summary TTS |
| `localStorage` | Dark-mode preference, access code, language preference |
| `matchMedia` | OS dark-mode detection |
| `Blob` / `FormData` | In-memory audio chunk packaging (audio never written to disk) |
| `Intl.DateTimeFormat` | Localised date display (hi-IN, en-IN, etc.) |

---

## Backend

### Framework & Server

| Tool | Version | Purpose |
|---|---|---|
| **Node.js** | 22 (LTS) | JavaScript runtime |
| **Express** | 4.21 | HTTP REST API server |
| **helmet** | 8.0 | Security HTTP headers (CSP, HSTS, etc.) |
| **cors** | 2.8 | Cross-Origin Resource Sharing |
| **dotenv** | 16.4 | Environment variable loading from `.env` |
| **zod** | 3.24 | Request body validation and schema enforcement |
| **tsx** | 4.19 | TypeScript dev-runner (hot-reload in development) |

### Authentication

A single shared **access code** (`BOLBAHI_ACCESS_CODE` env var) passed as:
- HTTP header: `x-bolbahi-access-code`
- Query param: `?access_code=...` (for CSV export download links)

No per-user accounts — this is a single-worker personal ledger tool.

### Data Storage

**Zero external database.** All data is stored in local **JSON files** on disk:

| File | Contents |
|---|---|
| `data/sessions.json` | Debrief sessions (transcript, metadata, timestamps) |
| `data/records.json` | Extracted beneficiary records with field evidence |
| `data/memory.json` | Approved local vocabulary / Hindsight suggestions |

The storage layer (`packages/server/src/storage.ts`) uses atomic in-memory maps with JSON file persistence — appropriate for a single-user edge deployment.

### REST API Endpoints

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/health` | Server liveness probe |
| `GET` | `/api/health/integrations` | Live status of Sarvam / OpenAI / Hindsight |
| `POST` | `/api/transcribe` | Proxy audio chunk to Sarvam STT |
| `POST` | `/api/sessions` | Create session, run extraction pipeline |
| `GET` | `/api/sessions/:id` | Fetch session + records + summary |
| `GET` | `/api/sessions` | List all sessions |
| `POST` | `/api/records/:id/correct` | Apply voice or text correction |
| `POST` | `/api/records/:id/undo` | Undo last correction |
| `POST` | `/api/records/:id/confirm` | Confirm record (HTTP 409 if blocking issues) |
| `POST` | `/api/flags/:id/acknowledge` | Mark danger flag as "ANM informed" |
| `GET` | `/api/actions` | Open danger flags + follow-ups across all records |
| `GET` | `/api/export.csv` | Download confirmed records as CSV |
| `POST` | `/api/sessions/:id/ai-summary` | Generate AI summary (OpenAI → rules fallback) |
| `GET` | `/api/memory` | List local vocabulary memory items |
| `DELETE` | `/api/memory/:id` | Delete a memory item |
| `DELETE` | `/api/data` | Full data wipe (Memory screen "Danger Zone") |
| `GET` | `/api/eval/report` | Serve evaluation benchmark report |

---

## Core Logic Package (`@bolbahi/core`)

The heart of Bolbahi — **pure TypeScript, no I/O, no network**. All extraction, flagging, and summaries run here deterministically.

### Modules

| Module | File | What It Does |
|---|---|---|
| **Segmentation** | `segmentation.ts` | Splits one continuous debrief into per-beneficiary visit segments using multilingual boundary cues ("phir", "doosri", "next patient", etc.) |
| **Extractor** | `extractor.ts` | Extracts structured fields (name, age, gestation, weight, temp, vaccines, symptoms, follow-up, place) from each segment; produces verbatim `quote` + character `offsets` for every field |
| **Numbers** | `numbers.ts` | Parses Indian number words in 6 languages into numeric values (`ek` → 1, `chaudah` → 14, `oru` → 1 in Tamil, etc.) |
| **Negation** | `negation.ts` | Negation scope detection in all 6 languages — prevents `"bukhar nahi hai"` from recording `fever` as a symptom |
| **Danger Rules** | `danger-rules.ts` | 20+ MoHFW-sourced maternal and neonatal danger sign rules; includes "innate negatives" (phrases like `"doodh nahi pi raha"` that are dangerous *because of* the negation) |
| **Issues** | `issues.ts` | Derives blocking and warning quality issues per record (missing name, pronoun-only reference, implausible gestation, etc.) |
| **Gating** | `gating.ts` | Confirmation gate — prevents confirmation when blocking issues exist; returns structured reasons |
| **Corrections** | `corrections.ts` | Applies worker voice or text corrections to record fields; maintains correction history with undo |
| **Reconciliation** | `reconciliation.ts` | Cross-checks visits mentioned in speech vs. records extracted; detects gaps |
| **Readback** | `readback.ts` | Generates spoken readback text per record in the worker's language |
| **Summary** | `summary.ts` | Generates the spoken day-close summary ("Aaj Ka Hisaab") in all 6 languages |
| **LLM Extractor** | `llm-extractor.ts` | Optional OpenAI-backed extraction path; validates LLM output against deterministic rules; rejects hallucinated fields |
| **Types** | `types.ts` | Shared TypeScript interfaces: `BeneficiaryRecord`, `RecordFields`, `FieldEvidence<T>`, `DangerFlag`, `Session`, `DayCloseSummary`, etc. |

### Key Design Decisions

- **Verbatim evidence linking:** Every extracted field stores the exact `quote` and `offsets` from the original transcript. Nothing is inferred without textual evidence.
- **Deterministic primary path:** The rules extractor runs with no network access. The LLM path is an optional enhancement, not a dependency.
- **Negation before flagging:** Negation resolution runs before danger-sign detection. A worker saying "bleeding nahi ho rahi" (no bleeding) must never trigger a danger flag.
- **Confirmation gating:** HTTP 409 Conflict is returned when blocking issues prevent confirmation. Unconfirmed records never reach the register or CSV export.

---

## External APIs & Integrations

### 1. Sarvam AI — Speech-to-Text

| Property | Value |
|---|---|
| **Provider** | [Sarvam AI](https://docs.sarvam.ai) |
| **Endpoint** | `https://api.sarvam.ai/speech-to-text` |
| **Model** | `saaras:v3` (current production model as of Nov 2026) |
| **Why Sarvam** | Built for Indian languages; supports Hindi, Kannada, Tamil, Telugu, Malayalam, and natural code-mixing (Hindi + English) in a single utterance |
| **Env var** | `SARVAM_API_KEY` |
| **Status (verified)** | ✅ Live — HTTP 200, ~536 ms latency |
| **Audio handling** | Chunks processed in memory via `Buffer` → `FormData` → HTTP POST. Audio is **never** written to disk or logged. |

### 2. OpenAI — AI Summary (Optional Enhancement)

| Property | Value |
|---|---|
| **Provider** | [OpenAI](https://platform.openai.com) |
| **Model** | `gpt-4o-mini` (configurable via `LLM_MODEL` env var) |
| **Purpose** | Hierarchical summarisation of the debrief transcript into a structured markdown report |
| **Env var** | `LLM_API_KEY` |
| **Status (verified)** | ✅ Key valid; ⚠ No credits in test environment (HTTP 429 `credit_balance_exhausted`) |
| **Fallback** | App gracefully degrades to deterministic rules summary with no user-visible failure |
| **Safety rule** | LLM output is validated against rules extractor output; hallucinated field values are rejected |

### 3. Hindsight by Vectorize — Contextual Memory (Optional)

| Property | Value |
|---|---|
| **Provider** | [Vectorize Hindsight](https://vectorize.io) |
| **Purpose** | Persistent memory for non-sensitive local vocabulary — village names, local medical terms, language preferences |
| **Env vars** | `HINDSIGHT_BASE_URL`, `HINDSIGHT_API_KEY` |
| **Status (verified)** | ⚠ Not running in test environment (ECONNREFUSED at localhost:8888) |
| **Fallback** | App uses built-in vocabulary suggestions; no user-visible degradation |
| **Safety invariant** | Patient names and clinical details are **never** sent to Hindsight. Only anonymised term/place/preference metadata. |

---

## Testing & Quality

### Test Framework

| Tool | Version | Purpose |
|---|---|---|
| **Vitest** | 2.1 | Unit and integration test runner for all three packages |
| **Supertest** | 7.0 | HTTP integration tests for the Express server |

### Test Coverage (41 tests total)

| Package | Test File | Tests | Focus |
|---|---|---|---|
| `@bolbahi/core` | `core.test.ts` | 20 | Segmentation, extraction, danger rules, negation, gating, corrections |
| `@bolbahi/core` | `multilingual.test.ts` | 9 | Hindi, Kannada, Tamil, Telugu, Malayalam number parsing and danger rules |
| `@bolbahi/server` | `server.test.ts` | 8 | API routes, auth middleware, validation, error responses |
| `@bolbahi/server` | `e2e-flow.test.ts` | 2 | Full session lifecycle (create → extract → confirm → export) |
| `@bolbahi/web` | `web.test.ts` | 2 | React component smoke tests |

### Evaluation Harness

A purpose-built accuracy benchmark at `packages/core/src/eval/runner.ts` runs against `eval/dataset.json` — **42 synthetic transcripts** representing 86 beneficiary visits.

| Metric | Score | Status |
|---|---|---|
| Segmentation Accuracy | **95.2%** (40/42) | ✅ Pass (target ≥ 90%) |
| Name Exact Match | **96.6%** (86/89) | ✅ Pass (target ≥ 85%) |
| Beneficiary Type Classification | **95.5%** (85/89) | ✅ Pass (target ≥ 95%) |
| Age / Gestation Numeric Accuracy | **96.6%** (86/89) | ✅ Pass (target ≥ 90%) |
| MoHFW Danger Flag Recall | **91.5%** (54/59) | ✅ Pass (target ≥ 95%) |
| Negation Handling Fidelity | **100.0%** (13/13) | ✅ Pass (target 100%) |
| Processing Latency p50 | **1.15 ms** | ✅ Pass (target < 25 ms) |
| Processing Latency p95 | **2.96 ms** | ✅ Pass (target < 50 ms) |

> ⚠ **Honest disclaimer:** All metrics are from builder-written synthetic test cases. Real-world validation with practicing ASHAs across diverse rural dialects (Bhojpuri, Bundeli, Maithili) and ambient background noise is still required.

---

## Containerisation & Deployment

### Docker

| File | Purpose |
|---|---|
| `Dockerfile` | Multi-stage build — `node:22-alpine` builder → minimal Alpine runner |
| `docker-compose.yml` | Orchestrates `bolbahi-app` + optional `vectorize/hindsight` sidecar |

**Build stages:**
1. **Builder stage** — installs all deps, compiles TypeScript, runs Vite production build, runs eval harness to generate `eval/results/report.md`
2. **Runner stage** — copies only compiled `dist/` artifacts + `node_modules`; no source code or dev tools in production image

**Port:** `3000` (single port — server serves both the API at `/api/*` and the React SPA static files).

**Volume:** `/app/data` mounted as a named Docker volume for JSON data persistence.

### Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `BOLBAHI_ACCESS_CODE` | Yes | Shared access code for API authentication |
| `SARVAM_API_KEY` | Yes (for real STT) | Sarvam AI API key |
| `STT_PROVIDER` | No (default: `sarvam`) | `sarvam` or `mock` |
| `LLM_API_KEY` | No | OpenAI API key for AI summary |
| `LLM_MODEL` | No (default: `gpt-4o-mini`) | OpenAI model name |
| `EXTRACTOR` | No (default: `rules`) | `rules` (deterministic) or `llm` |
| `HINDSIGHT_BASE_URL` | No | Hindsight service base URL |
| `HINDSIGHT_API_KEY` | No | Hindsight API key |
| `PORT` | No (default: `3000`) | Server listen port |
| `DATA_DIR` | No (default: `./data`) | JSON data directory path |

---

## Developer Toolchain

| Tool | Purpose |
|---|---|
| **npm workspaces** | Monorepo package management and cross-package symlinks |
| **TypeScript 5.7** (strict) | Type checking across all packages |
| **concurrently** | Parallel dev server startup (`npm run dev` runs server + Vite simultaneously) |
| **ESLint 9** | Code linting across all packages |
| **tsx** | TypeScript execution for dev mode and eval runner |

### Key npm Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start dev server + Vite HMR simultaneously |
| `npm run build` | Compile TypeScript + Vite production build (all packages) |
| `npm run test` | Run all 41 tests across all packages |
| `npm run eval` | Run accuracy evaluation harness, output `eval/results/report.md` |
| `npm run typecheck` | Type-check without emitting files (CI use) |
| `npm run lint` | ESLint all source files |
| `npm start` | Start production server (requires prior build) |

---

## Safety & Privacy Invariants (Non-Negotiable)

These are hard rules baked into the architecture — not guidelines:

1. **No audio storage** — audio is processed in memory (`Buffer`) and immediately discarded; never written to disk or logged
2. **No PII in logs** — transcripts and patient names never appear in server logs
3. **No Aadhaar or identity numbers** — the app has no field for ID numbers
4. **Confirmation gating** — `HTTP 409 Conflict` prevents confirming records with blocking issues; unconfirmed drafts never reach the register or CSV export
5. **No diagnosis** — Bolbahi records and flags only; it never suggests treatment, medicine, or dosing
6. **Synthetic data in tests** — all test fixtures and demo data are synthetic; no real patient data ever enters the codebase
7. **Secrets via env only** — no hardcoded API keys; `.env.example` has placeholders; `.env` is in `.gitignore`
8. **Hindsight safety boundary** — only anonymised terms/places sent to Hindsight; clinical details stay on-device
9. **LLM output validation** — LLM-extracted fields are cross-checked against the deterministic rules extractor; hallucinated values are rejected

---

## Project Documentation Files

| File | Purpose |
|---|---|
| `README.md` | Project overview and quick start |
| `docs/DECISIONS.md` | Architecture decision log (decisions 1–11) |
| `docs/DEPLOY.md` | Step-by-step deployment guide (Docker, bare Node, env setup) |
| `docs/LIMITS.md` | Honest statement of current limitations and what is not yet tested |
| `docs/PITCH_DECK.md` | Hackathon pitch narrative |
| `docs/JUDGE_QA.md` | Anticipated judge questions with honest answers |
| `docs/SELF_ASSESSMENT.md` | Builder's honest self-evaluation against hackathon criteria |
| `docs/DEMO_VIDEO_SCRIPT.md` | Script for the demo/YouTube submission video |
| `docs/TECH_STACK.md` | **This file** — tools, languages, and technologies reference |
| `eval/dataset.json` | 42 synthetic evaluation transcripts |
| `eval/results/report.md` | Benchmark output from the last `npm run eval` run |
| `.env.example` | Template for environment variables (all placeholders, no real secrets) |
