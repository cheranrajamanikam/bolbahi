# Engineering and Design Decisions (DECISIONS.md)

This log records major technical, architectural, UI/UX, and safety decisions made during the construction of **Bolbahi**.

## 1. Monorepo and Pure Core Architecture
- **Decision:** Separate the engine into pure TypeScript (`@bolbahi/core`) with zero I/O or network dependencies, and package server/web as consumers.
- **Rationale:** Ensures all healthcare logic (segmentation, symptom extraction, negation, danger signs, gating, reconciliation) is testable in isolation with millisecond unit tests and 100% deterministic reproducibility.
- **Date:** 2026-11-28

## 2. Deterministic Rules-First Extractor with Optional LLM Fallback
- **Decision:** The deterministic rules extractor is the primary default engine. If an LLM is enabled, its output must undergo strict verbatim quote validation: any extracted field whose evidence quote does not appear verbatim in the original transcript is automatically dropped. On failure, it cleanly falls back to the deterministic rules engine.
- **Rationale:** Healthcare workflows cannot tolerate hallucinated symptoms or medications. Zero-key operation is mandatory.
- **Date:** 2026-11-28

## 3. Strict Confirmation Gating and 409 Conflict Response
- **Decision:** Unconfirmed records cannot reach the register or CSV export. Attempting to confirm a record with blocking issues returns HTTP 409 with an explicit list of blocking reasons.
- **Rationale:** Protects against incomplete or ambiguous patient records slipping into official reporting.
- **Date:** 2026-11-28

## 4. Visual Identity: The "Khata" (Ledger) Aesthetic
- **Decision:** Use a warm cream paper background (`#FAF7F0`), deep ink text (`#1C1917`), vermilion red accents (`#C2410C`), ruled-line textures, and Noto Serif Devanagari. Avoid generic SaaS purple gradients or card grids.
- **Rationale:** Anchors the product in the familiar visual language of the physical registers ASHA workers already use daily, building immediate trust and comfort under poor lighting.
- **Date:** 2026-11-28

## 5. Audio in Memory Only & No PII Persistence
- **Decision:** Audio chunks are buffered strictly in memory for transcription and discarded immediately. No audio is ever written to disk or logged. Logs never contain patient transcripts or names.
- **Rationale:** Privacy and security by design for frontline health communications.
- **Date:** 2026-11-28


## 6. Multilingual Expansion Across 5 Indian Languages (Hi, Kn, Ta, Te, Ml, En)
- **Decision:** Expanded natural language processing, number parsing, negation scoping, beneficiary categorization, danger rule triggers, and spoken read-back to five major Indian languages: Hindi (`hi`), Kannada (`kn`), Tamil (`ta`), Telugu (`te`), Malayalam (`ml`), as well as English (`en`) and Hinglish (`hinglish`).
- **Rationale:** Frontline healthcare workers across Southern and Northern states speak diverse Dravidian and Indo-Aryan tongues. Bolbahi must support mother tongues natively in script, speech recognition, and synthesized voice readback without breaking the zero-PII and verbatim quote verification invariants.
- **Date:** 2026-11-28

## 7. Professional SaaS Redesign with Lucide Icons and High-Contrast Accessibility
- **Decision:** Elevated the UI with Lucide icons (`lucide-react`), refined typography hierarchy (Inter + Noto Sans Indic family), warm ivory card surfaces (`#FAF8F5`), responsive split-pane review for desktop (>=1024px) with sticky transcript verification, and dedicated Large-Print / High-Contrast modes.
- **Rationale:** Ensures comfortable touch-target operations (min 48px) on budget smartphones in direct sunlight and poor field conditions, while offering desktop administrative power for ANM register compilation.
- **Date:** 2026-11-28


## 8. Complete Dark Mode & Theme System
- **Decision:** Implement `[data-theme="dark"]` on `document.documentElement` using CSS custom property overrides. All design tokens (surfaces, text, borders, shadows, status colours, vermilion accent) have dark-mode variants. Dark mode is persisted in `localStorage` under key `bolbahi_theme` and respects the OS `prefers-color-scheme` media query on first visit.
- **Rationale:** Frontline workers often use their phones at night or in low-light field conditions. A properly designed dark mode (not inverted) reduces eye strain and battery consumption on OLED screens.
- **Date:** 2026-11-28

## 9. Live API Health Diagnostic Endpoint
- **Decision:** Added `GET /api/health/integrations` — a server-side endpoint that tests each external integration (OpenAI, Sarvam, Hindsight, Server Auth) with real HTTP requests and returns structured status objects. API keys are tested internally and **never returned to the client** — only status strings, latency, and error messages are returned.
- **Rationale:** The dashboard `HealthDashboardScreen` needed reliable integration status without exposing credentials to the browser. All credential validation happens server-side.
- **Date:** 2026-11-28

## 10. Sarvam STT Model: saaras:v1 → saaras:v3
- **Decision:** Updated `SarvamSTTProvider` and health check endpoint to use `saaras:v3` (the current production model). Both `saaras:v1` and `saarika:v2` were confirmed deprecated by the Sarvam API in live tests.
- **Rationale:** Sarvam deprecated older model names rapidly. The fix required two iterations: `saaras:v1` → `saarika:v2` (also deprecated) → `saaras:v3` (HTTP 200 confirmed with real API key).
- **Date:** 2026-11-28

## 11. AI Summary Enhancement Endpoint with Multi-Stage Chunking
- **Decision:** Added `POST /api/sessions/:id/ai-summary` which constructs a structured OpenAI prompt from confirmed records, open danger flags, follow-ups, and the full transcript. For transcripts longer than 3000 characters, it performs hierarchical summarization (chunk → per-chunk summary → final merge). Gracefully falls back to the deterministic rules summary when OpenAI is unavailable.
- **Rationale:** The existing `generateDayCloseSummary()` function produced only a spoken TTS string (counts of records and flags). Workers and supervisors need a structured written summary with executive overview, action items, and clinical flag details. The multi-stage approach prevents truncation of long debriefs.
- **Date:** 2026-11-28
