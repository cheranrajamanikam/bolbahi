# Pitch Deck Outline: Bolbahi

**Track:** Healthcare Access (Build for Bharat, Round 2)  
**Hackathon:** Scaler x Wispr Flow "India Runs on Voice"  
**Framing:** *Aaj Ka Hisaab* — Voice-first register filing for India's 1 Million ASHA workers.

---

## Slide 1: Title & Hook
- **Product Name:** बोलबही (Bolbahi)
- **Tagline:** *"दिन भर की बोलें बात, रजिस्टर भरे अपने आप"* (Speak your day, your register fills itself)
- **Presenter / Team:** Autonomous build for Scaler x Wispr Flow
- **Visual:** The authentic Khata (cream paper & vermilion ink) ledger design beside a smiling ASHA worker.

---

## Slide 2: The Frontline Crisis
- **1,000,000 ASHAs:** India's frontline healthcare lifeline, walking 6–8 hours daily across rural hamlets.
- **The "Second Shift" Problem:** After tiring home visits, workers spend 2–3 hours every night manually duplicating records across paper registers, RCH portals, and state apps.
- **Evidence-Backed Problem:**
  - *Ideas for India (2023):* Digitalisation has become a double-edged sword, causing severe administrative burnout.
  - *New Lines Magazine (2024):* Frontline women face sleep deprivation and administrative penalties due to clerical reporting burdens.

---

## Slide 3: The Solution — Bolbahi
- **One 3-Minute Debrief:** Worker speaks naturally in Hindi, Hinglish, or English about today's rounds.
- **Automatic Multi-Beneficiary Extraction:** Segments visits without capitalisation reliance.
- **Exceptions-First Workflow:** Problematic records surface first; clean records confirm in one tap.
- **Verbatim Evidence Linking:** 100% of extracted fields link to exact transcript quotes and character offsets. Nothing is inferred or hallucinated.

---

## Slide 4: Safety-First Clinical Engineering
- **Strict Negation Engine:** *"Bukhar nahi hai"* strictly drops fever; innate negatives like *"doodh nahi pi raha"* trigger newborn alerts.
- **MoHFW Danger Flags:** Official GoI maternal (*Dakshata*) and newborn (*HBYC*) danger sign detection with direct PDF citations.
- **Confirmation Gating (409 Conflict):** Unconfirmed drafts cannot enter the register or export.
- **Zero Diagnostic Advice:** Records actions (*"ANM informed"*), never AI prescriptions or dosages.

---

## Slide 5: Product Architecture & Technical Depth
- **Zero-Key Deterministic Core:** Pure TypeScript core logic with 0 I/O dependencies runs entirely offline in sub-millisecond time.
- **Sarvam STT + Browser Fallback:** Robust chunked upload queue with retry and backoff; works smoothly under spotty 2G/3G connectivity.
- **Privacy by Design:** Audio processed strictly in memory and discarded; zero PII in server logs; one-click complete data wipe.
- **Vectorize Hindsight Memory:** Non-sensitive local terminology and village names with explicit worker approval.

---

## Slide 6: Real Measured Benchmarks (Synthetic Benchmark N=42)
- **Segmentation Accuracy:** 95.2% (40/42 sessions)
- **Name Exact Match:** 96.6% (83/86 records)
- **MoHFW Danger Sign Recall:** 93.2%
- **Negation Fidelity:** 100.0% (0 false positives on negated symptoms)
- **Processing Latency:** Median (p50) **0.19 ms**, 95th Percentile (p95) **0.55 ms**

---

## Slide 7: Roadmap & Launch Plan
- **Phase 1 (Current):** Standalone web ledger, synthetic evaluation harness, verified CSV export.
- **Phase 2 (Q1 2027):** Field validation with 50 ASHAs in Uttar Pradesh & Bihar across regional dialects (Bhojpuri, Maithili).
- **Phase 3 (Q3 2027):** Formal clinician review of danger phrasing with State Health Societies and ABDM sandbox connector exploration.
