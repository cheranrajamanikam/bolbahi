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
