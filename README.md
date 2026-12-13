# बोलबही (BolBahi) — Aaj Ka Hisaab

## 1. One-Line Pitch

**BolBahi** is a voice-first, multilingual fieldwork ledger that turns a frontline health worker's spoken debrief into evidence-linked draft visit records, guides spoken review, and compiles **Aaj Ka Hisaab** (end-of-day administrative summary).

---

## 2. Problem & User

- **Primary Users:** India's frontline community health workers — **ASHA**, **ANM**, and **Anganwadi** workers.
- **Workforce Scale:** `[ADD CITED NUMBER + SOURCE]` (e.g., total active ASHA/ANM/Anganwadi workforce in India).
- **Daily Paperwork Burden:** Workers conduct home visits and immunization/ANC sessions across multiple villages, then spend `[ADD CITED NUMBER + SOURCE]` minutes/hours daily copying scattered notes into physical registers and digital portals.
- **Why Current Tools Fail on the Ground:**
  - Form-heavy mobile apps require tapping through dozens of dropdowns and English/transliterated keyboards while walking between homes.
  - `[ADD CITED NUMBER + SOURCE]` (e.g., percentage of time spent on manual documentation / delayed register entry / transcription errors).
  - Unstructured voice notes cannot be audited or reconciled unless every field traces back to what the worker actually said.

---

## 3. Market Opportunity

- **Target Segment (India Public Health & Community Workers):** `[ADD CITED NUMBER + SOURCE]` frontline workers across `[ADD CITED NUMBER + SOURCE]` sub-centres / Primary Health Centres (PHCs).
- **Adjacent Expansion (SHGs, Rural Field Officers, Agri/Nutrition Extension):** `[ADD CITED NUMBER + SOURCE]` field-documentation workers operating in low-typing, multilingual environments.
- **B2G / Institutional / CSR Delivery Model:** `[ADD CITED NUMBER + SOURCE]` (state health missions, NHM pilots, NGO health programs, CSR-funded district rollouts).

---

## 4. Today vs. BolBahi (Why Voice)

| Dimension | Today (Paper Registers & Form Apps) | With BolBahi (Voice-First Khata) |
| :--- | :--- | :--- |
| **Input Flow** | One rigid form per beneficiary; constant typing & tabbing | Speak naturally once for multiple visits ("Main Sunita aur Meena ke ghar gayi...") |
| **Language** | Often English-first UI or awkward phonetic keyboards | Speak & hear replies in Hindi, Hinglish, Kannada, Tamil, Telugu, Malayalam, or English |
| **Draft Safety** | Unfinished notes kept on scraps or lost on app exit | Every debrief auto-saves persistent drafts (`All Records`) vs human-gated `Officially Confirmed` |
| **Auditability** | No link back to original spoken words | Tap any field to see verbatim transcript evidence & certainty (`Explicit / Uncertain / Missing`) |
| **Day Close** | Manual evening tally across pages | Instant **Aaj Ka Hisaab** counts, pending follow-ups, CSV & Noto-font PDF exports |

---

## 5. How It Works

```mermaid
flowchart LR
  V["Worker Voice Debrief"] --> STT["Sarvam STT (saaras:v3)"]
  STT --> TR["Transcript Saved (Session + Idempotency Key)"]
  TR --> SEG["Multi-Visit Segmentation"]
  SEG --> EXT["Gemini LLM Extraction + Zod Schema & Verbatim Evidence Links"]
  EXT -->|"If LLM unavailable"| RULES["Deterministic Multilingual Rules Fallback"]
  EXT --> DR["Persistent Drafts in PostgreSQL (All Records)"]
  RULES --> DR
  DR --> INT["Integrity & Missing-Field Check"]
  INT -->|"One question at a time"| TTS["Spoken Reply (Sarvam TTS bulbul:v3 / Browser Fallback)"]
  DR --> REV["Review Screen (Tap Evidence, Voice/Text Corrections, Human Confirm)"]
  REV -->|"Human Confirmation Gate"| CONF["Officially Confirmed Register"]
  DR --> HIS["Aaj Ka Hisaab (IST Daily Summary, Follow-ups, PDF/CSV)"]
  CONF --> HIS
```

---

## 6. What We Built Ourselves vs. Third-Party APIs

| Layer | Built by Us (Real Repo Modules) | Third-Party APIs & Infra |
| :--- | :--- | :--- |
| **Domain & Integrity Engine (`packages/core`)** | `segmentation.ts`, `extractor.ts`, `llm-extractor.ts`, `numbers.ts`, `negation.ts`, `reconciliation.ts`, `issues.ts`, `gating.ts`, `corrections.ts`, `danger-rules.ts`, `summary.ts`, `readback.ts` | — |
| **Voice Assistant & State Machine (`packages/server`)** | `assistant-service.ts`, `ai-pipeline.ts`, `export-i18n.ts`, `pdf-export.ts`, `auth-service.ts`, `memory-service.ts`, `routes/api.ts`, `db/postgres-store.ts`, `db/migrations/001–003.sql` | **Sarvam AI** (`saaras:v3` STT + `bulbul:v3` TTS), **Google Gemini** (`gemini-3.5-flash-lite` primary LLM; OpenAI `gpt-4o-mini` / Groq optional fallback) |
| **Frontend Ledger UI (`packages/web`)** | `SpeakScreen.tsx`, `ReviewScreen.tsx`, `RegisterScreen.tsx`, `DashboardScreen.tsx` (Home + Aaj Ka Hisaab), `VoiceOrb.tsx` (Bahi mascot), `ttsPlayer.ts`, `audioEncoder.ts`, `offlineQueue.ts`, `i18n/` | **PostgreSQL + `pgvector`** (source of truth), **Lucide Icons**, **Google Noto Fonts** (embedded in PDF export) |

---

## 7. Features: Verified Working vs. Experimental

### Verified Working (Tested Locally with PostgreSQL + Live APIs + Playwright)
- **Spoken & Text Multi-Visit Debrief → Separate Drafts:** Mention multiple beneficiaries in one debrief; segments and extracts separate drafts with persistence across browser reload and server restart (`POST /api/assistant/turn`, PostgreSQL).
- **Evidence-Linked Fields & Certainty Tags:** Fields link back to verbatim transcript quotes (`stated` vs `ai_interpreted` / `uncertain` / `missing` / `human-confirmed`).
- **Draft vs. Confirmed Separation:** Register strictly isolates `All Records` (`captured`, `incomplete`, `awaiting_review`, `ready_for_confirmation`, `confirmed`) from `Officially Confirmed Records` (human-confirmed only).
- **Review, Corrections & Confirmation Gate:** Plain-language missing-detail prompts, voice/text corrections with undo, MoHFW danger-sign attribution, ANM acknowledgement, and `409` blocking when required fields are incomplete.
- **Spoken Read-Back & Replies:** Sentence-level TTS playback queue (`Sarvam TTS bulbul:v3` with retry and visible `Browser SpeechSynthesis` / OpenAI fallback) + mic-mute echo guard + Bahi animated ledger mascot (`VoiceOrb.tsx`).
- **Aaj Ka Hisaab & Exports:** Real IST (`Asia/Kolkata`) daily counts, beneficiary summaries, follow-up to-do reminders (`Done` / `Snooze`), voice due list, CSV & Noto-font PDF exports, WhatsApp share link with privacy redaction toggle, and `demo:seed` / `demo:reset` scripts.
- **PostgreSQL + Zero-PII Semantic Memory:** Idempotent SQL migrations, strict fail-loud DB health check (`GET /api/health/integrations`), worker login/registration (`scrypt` + HMAC), and `pgvector` non-PII vocabulary memory.

### Experimental / Limited
- **Live Far-Field Microphone Capture:** Hardware/room acoustics vary widely; live mic across all 6 Indic languages requires **MANUAL** real-device verification.
- **UI Translations (`hi`, `kn`, `ta`, `te`, `ml`):** All non-English UI dictionaries are marked `NOT VERIFIED` until reviewed by native-speaking ASHA/ANM workers.
- **Spoken Commands (`undo`, `repeat`, `slower`), Voice Search & Spoken Language Switch:** Pattern-matched in `assistant-service.ts`; tested in English/Hinglish/Hindi fixtures, limited coverage across regional phrasing variations.
- **Role Templates (`ANM`, `Anganwadi`):** Selector adjusts tracked display fields; ASHA workflow remains the deeply tested default.
- **Offline Pending Draft Queue (`offlineQueue.ts`):** Queues unsent transcripts locally and deduplicates on reconnect via idempotency keys; does **not** perform offline AI extraction.
- **Push Notifications:** Not verified locally over HTTPS (`NOT VERIFIED`).

---

## 8. Language Support Matrix

Pipeline extraction results below come from `docs/EVAL_RESULTS.md` (10 synthetic debriefs across 7 speech modes). Real-device live mic checks remain `MANUAL`.

| Language | STT (`saaras:v3`) | AI Extraction (`gemini-3.5-flash-lite`) | TTS (`bulbul:v3`) | App UI (`i18n`) |
| :--- | :--- | :--- | :--- | :--- |
| **English (`en-IN`)** | VERIFIED (real WAV fixture) | VERIFIED (`eval_01`, `eval_08`: 14/14 fields) | VERIFIED | VERIFIED (native baseline) |
| **Hindi (`hi-IN`)** | VERIFIED (real WAV fixture) | VERIFIED (`eval_03`, `eval_10`: 12/12 fields) | VERIFIED (with browser fallback) | COMPLETE (`NOT VERIFIED` by native speaker) |
| **Hinglish (`hi-IN` + `codemix`)** | VERIFIED (synthetic audio) | PARTIAL (`eval_02`, `eval_09`: 10/10 fields, 1 invented `"Mahila"` on pronoun case) | Uses `hi-IN` / `en-IN` | Uses `hi` or `en` UI |
| **Kannada (`kn-IN`)** | `NOT VERIFIED` (live mic MANUAL) | VERIFIED on text (`eval_04`: 4/4 fields) | `NOT VERIFIED` | COMPLETE (`NOT VERIFIED` by native speaker) |
| **Tamil (`ta-IN`)** | `NOT VERIFIED` (live mic MANUAL) | VERIFIED on text (`eval_05`: 7/7 fields) | `NOT VERIFIED` | COMPLETE (`NOT VERIFIED` by native speaker) |
| **Telugu (`te-IN`)** | `NOT VERIFIED` (live mic MANUAL) | VERIFIED on text (`eval_06`: 4/4 fields) | `NOT VERIFIED` | COMPLETE (`NOT VERIFIED` by native speaker) |
| **Malayalam (`ml-IN`)** | `NOT VERIFIED` (live mic MANUAL) | VERIFIED on text (`eval_07`: 4/4 fields) | `NOT VERIFIED` | COMPLETE (`NOT VERIFIED` by native speaker) |

---

## 9. Risks, Fallbacks & What We Don't Know Yet

| Risk Area | Risk | Implemented Fallback / Safeguard |
| :--- | :--- | :--- |
| **API Cost & Quotas** | Paid STT/TTS/LLM usage scales per debrief turn | Deterministic `RulesExtractor` for offline/unconfigured fallback; bounded `max_tokens` (200–800); browser `SpeechSynthesis` free TTS backup |
| **LLM Hallucination / Extraction Accuracy** | LLM invented `"Mahila"` on 1/10 eval cases (`eval_09_hinglish_incomplete_pronoun`) | Verbatim span verification (`stated` vs `ai_interpreted`), confirmation gating blocks missing names, human review required before `confirmed` |
| **Worker & Beneficiary Consent** | Recording without consent or leaking PII | Explicit consent checkbox required (`400` server-side check); raw audio never stored permanently; non-PII memory rejects phone/ID/symptom strings |
| **Voice / Provider Failure** | Sarvam TTS transient `503` or offline network | Automatic retry once with backoff → OpenAI TTS → visible browser `SpeechSynthesis` banner; offline transcript queue with idempotent retry |
| **Storage / Ephemeral Filesystem** | Silent data loss if DB fails | Fail-loud PostgreSQL store when `DATABASE_URL` is set (JSON store is explicit opt-in via `STORAGE=json` for local dev only) |

### What We Don't Know Yet
- Real-world Word Error Rate (WER) across noisy rural clinics, background children, and low-end Android microphones in all 6 languages.
- Regional dialect comprehension outside standard `hi/kn/ta/te/ml/en` phrasing during rapid code-switching.
- Exact ASHA/ANM ergonomic preference on spoken read-back length after a 3+ minute debrief.
- Long-term database growth and archival policy beyond the 30-day draft TTL (`DRAFT_TTL_DAYS`).

---

## 10. Safety & Privacy

- **Administrative Documentation Only:** BolBahi explicitly never diagnoses illness or recommends treatment. Danger-sign alerts cite static **MoHFW ASHA Module / IMNCI** guidelines (`packages/core/src/danger-rules.ts`), display attribution, and require human escalation ("ANM Informed").
- **Drafts vs. Official Records:** Every newly extracted visit is saved as a draft (`captured` / `incomplete` / `awaiting_review` / `ready_for_confirmation`). Only an explicit human confirmation action moves a record to `Officially Confirmed`.
- **Consent & Ephemeral Audio:** Audio capture/processing requires explicit consent (`consentGiven: true`). Uploaded audio chunks are processed in memory and discarded — raw audio is **never** persisted to PostgreSQL or disk.
- **Synthetic Data Only:** All seeded records, evals (`eval/`), and screenshots use 100% synthetic beneficiary names and scenarios. `.env` and `.env.local` are gitignored; zero API secrets are stored in code or frontend bundles.

---

## 11. Setup & Run (Local)

### Prerequisites
- **Node.js >= 20**, **npm >= 10**
- **PostgreSQL 16 + `pgvector`** (local Docker container `pgvector/pgvector:pg16` or local Postgres on `127.0.0.1:5432`, OR set `STORAGE=json` explicitly for local file-mode testing)

### Environment Variables (`.env.example` — Names Only)
Copy `.env.example` to `.env` or `.env.local` and supply local values:
- **App & Auth:** `PORT`, `NODE_ENV`, `BOLBAHI_ACCESS_CODE`, `BOLBAHI_AUTH_SECRET`, `DATA_DIR`, `DRAFT_TTL_DAYS`
- **Database & Embeddings:** `DATABASE_URL`, `STORAGE`, `DATABASE_SSL`, `DATABASE_CONNECT_TIMEOUT_MS`, `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`
- **Speech (Sarvam):** `STT_PROVIDER`, `SARVAM_API_KEY`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER`, `DEFAULT_LANGUAGE`
- **LLM Extraction:** `EXTRACTOR`, `LLM_PROVIDER`, `GEMINI_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`
- **Localization & Security Limits:** `SUPPORTED_LANGUAGES`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `MAX_AUDIO_SIZE_MB`, `MAX_REQUEST_BODY_MB`

### Real Commands (from `package.json`)
```bash
# 1. Install workspace dependencies
npm install

# 2. Seed synthetic demo visits into local Postgres (or clear via demo:reset)
npm run demo:reset && npm run demo:seed

# 3. Start backend + frontend together locally (or `npm run start:all`)
npm run dev

# 4. Run typecheck, lint, unit/integration tests, and production build
npm run typecheck
npm run lint
npm test
npm run build
```

---

## 12. 2.5-Minute Live Demo Script

1. **0:00–0:25 — Problem & Language Onboarding:** Open BolBahi in the browser, pick a native language (`हिन्दी`, `ಕನ್ನಡ`, etc.) on the unlock screen, tap **Read Aloud** to hear spoken guidance, and unlock workspace.
2. **0:25–0:55 — Home & Aaj Ka Hisaab (`Dashboard`):** Show synthetic seeded visits, confirmation ring, time-saved estimate, today's follow-up reminder card, and **Aaj Ka Hisaab** overview.
3. **0:55–1:40 — Voice-First Multi-Visit Debrief (`Speak`):** Show Bahi mascot + consent toggle, press **Speak** (or run the 3-visit debrief), let BolBahi transcribe, extract multiple visits separately, announce Mentioned/Saved counts aloud, and ask ONE short question for the missing village/detail.
4. **1:40–2:10 — Spoken Correction & Evidence (`Review`):** Reply *"Correction, Meena lives in Rampur"*, inspect updated evidence quote + status, acknowledge MoHFW danger-sign notice, and confirm eligible record.
5. **2:10–2:30 — Register, Localized Export & Privacy:** Switch Register from **All Records** to **Officially Confirmed Records**, export localized PDF/CSV, and toggle **Hide beneficiary names** when sharing **Aaj Ka Hisaab**.

---

## 13. Limitations & Next Steps

### Current Limitations
- Native-speaker validation has not been performed yet for regional UI strings (`hi`, `kn`, `ta`, `te`, `ml`).
- Far-field / noisy-clinic microphone performance depends heavily on device hardware (software gain helps, but a lapel/headset mic remains much more reliable).
- Push notifications and real production Android PWA background sync need HTTPS field trials.
- Prompt-level extraction edge cases (e.g., unnamed pronouns getting generic placeholders) need tighter negative constraints.

### Next Steps
1. Native-speaker review & refinement of all 5 Indic UI & PDF dictionaries with practicing ASHA/ANM workers.
2. Field pilot with lapel microphones across 2–3 PHCs to measure real-world WER and time saved vs paper registers.
3. Add explicit schema guardrails rejecting placeholder nouns (`"Mahila"`, `"Woman"`) when beneficiary name was not stated.
4. Integrate ABDM / NHM-compatible structured export templates behind an administrative supervisor workflow.
