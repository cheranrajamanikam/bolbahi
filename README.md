# बोलबही (Bolbahi)
> *"दिन भर की बोलें बात, रजिस्टर भरे अपने आप"* ("Speak your day, your register fills itself")

**Bolbahi** is an accessible, voice-first administrative ledger application designed specifically for India's frontline healthcare workers (ASHA, ANM, and Anganwadi workers), built for the **Scaler x Wispr Flow "India Runs on Voice" Hackathon (Build for Bharat, Round 2, Healthcare Access Track)**.

---

## The Problem

India has nearly **one million ASHA workers** ([arXiv:2409.10913](https://arxiv.org/html/2409.10913v1)) who deliver primary maternal and newborn care in rural villages. After spending 6 to 8 hours visiting homes, they face a grueling digital and administrative reporting burden late at night across multiple fragmented mobile apps and paper registers ([Ideas for India](https://www.ideasforindia.in/topics/productivity-innovation/is-digitalisation-a-double-edged-sword-for-workers-in-indias-public-healthcare-system) · [New Lines Magazine](https://newlinesmag.com/reportage/indias-digital-health-push-is-overworking-its-front-line-women/)).

## The Solution: Aaj Ka Hisaab (Today's Accounts)

Instead of typing tiny forms or wrestling with complex dropdowns after a tiring day:
1. **Speak Once:** The worker speaks a single 2 to 4 minute spoken debrief of all home visits in natural Hindi, Hinglish, or English.
2. **Multi-Beneficiary Segmentation:** Bolbahi segments the debrief into individual patient records without capitalisation reliance.
3. **Verbatim Evidence Linking:** Every extracted field (name, gestation, age, symptoms, vaccinations) is strictly linked to character offsets and verbatim quotes in the transcript.
4. **Safety-Critical Negation Handling:** Phrases like *"bukhar nahi hai"* strictly do not record a fever, while innate negative danger signs like *"doodh nahi pi raha"* trigger high-priority alerts.
5. **Exceptions-First Review & Gating:** Records with missing mandatory fields or implausible values block confirmation until resolved. Unconfirmed drafts **never** reach the official register or export.
6. **Spoken Corrections & Read-Back:** Workers can speak or type corrections (*"nahi, Savita, Sunita nahi"* or *"umar 14 din hai"*), listen to numbers read back in words and digits (*"14 din, chaudah din"*), and undo mistakes.
7. **MoHFW Danger Flags:** Flags maternal and neonatal danger signs with verbatim quotes and official Government of India guidelines (*Dakshata* & *HBYC*), recording action when marked *"ANM informed"*.
8. **Reconciliation & Day-Close Summary:** Automatically reconciles visits mentioned (*"teen ghar gaye"*) against extracted records and reads aloud the day-close summary.

---

## Visual Identity: The "Khata" (Ledger) Aesthetic

Bolbahi intentionally rejects generic purple SaaS gradients and default AI card grids. It uses an authentic physical register design:
- **Cream Paper Canvas:** `#FAF7F0`
- **Deep Ink Typography:** `#1C1917` with **Noto Serif Devanagari** and **Mukta**
- **Restrained Vermilion Accent:** `#C2410C`
- **Ruled-Line Texture & 48px+ Touch Targets:** Built for tired eyes and mid-range smartphones in dim rural lighting.
- **Accessibility:** Full WCAG AA contrast, High-Contrast toggle, Large-Print mode, Hindi & English toggle.

---

## Architecture & Monorepo Structure

```
Bolbahi/
├── packages/
│   ├── core/      # Pure TypeScript logic: segmentation, extraction, negation,
│   │              # danger rules, corrections, gating, reconciliation, metrics.
│   │              # Zero I/O, 100% deterministic, 20 unit tests.
│   ├── server/    # Node 22 + Express: Helmet, in-memory rate limiting,
│   │              # JSON file store, STT interface, confirmation gating API.
│   └── web/       # Vite + React 18 + TypeScript: Khata ledger UI, progressive
│                  # transcript, audio meter, readback, responsive desktop/mobile.
├── eval/          # 42 synthetic debrief transcripts (86 visits) + gold labels
├── docs/          # DECISIONS.md, LIMITS.md, DEPLOY.md, DEMO_VIDEO_SCRIPT.md
├── Dockerfile     # Single multi-stage deployable container (Node 22)
└── docker-compose.yml
```

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 22+
- npm 10+

### 1. Clone and Install
```bash
git clone https://github.com/<your-username>/Bolbahi.git
cd Bolbahi
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
# Default development access code: bolbahi2026
```

### 3. Run the Monorepo
```bash
# Terminal 1: Start Server (Port 3000)
npm run dev -w @bolbahi/server

# Terminal 2: Start Web UI (Port 5173 with proxy to 3000)
npm run dev -w @bolbahi/web
```
Open `http://localhost:5173` in your browser.

---

## Testing & Evaluation

```bash
# Run unit tests across all workspaces (32 tests passing)
npm test

# Run synthetic evaluation harness across 42 test debriefs
npm run eval
```

### Real Measured Benchmark Results (`eval/results/report.md`):
- **Segmentation Accuracy:** 95.2% (40/42 sessions)
- **Name Exact Match:** 96.6% (83/86 records)
- **MoHFW Danger Flag Recall:** 93.2% (41/44 danger signs)
- **Negation Handling:** 100.0% (0 false positives on negated symptoms)
- **Processing Latency:** Median (p50) **0.19 ms**, 95th Percentile (p95) **0.55 ms**

---

## Deployment & Live Access

- **Live URL:** Provide deployment link (e.g. Render / Railway / Fly.io)
- **Health Check:** `/api/health`
- **Default Access Code:** `bolbahi2026`
- See [docs/DEPLOY.md](file:///c:/Users/chera/Bolbahi/docs/DEPLOY.md) for complete cloud deployment instructions.

---

## Safety & Legal Disclaimer

Bolbahi is strictly an administrative debriefing and register-filing tool. **It is NOT a diagnostic tool, symptom checker, treatment adviser, or clinical decision support system.** It does not prescribe medication, dosages, or medical diagnosis. All danger sign notifications strictly advise standard escalation: *"Per MoHFW guidance, inform the ANM or refer."*
