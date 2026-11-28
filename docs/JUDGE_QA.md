# Likely Judge Questions & Honest Answers (JUDGE_QA.md)

Here are direct, transparent, and technically rigorous answers to the toughest questions judges may ask about **Bolbahi**.

---

### Q1: "How does Bolbahi differ from existing ASHA tools like Sakhi, SwasthyaSathi, or ASHABot?"
**Honest Answer:**  
Existing tools broadly fall into two categories:
1. **Chatbots / Question-Answering (e.g. ASHABot):** They answer health questions for workers. Bolbahi is not a chatbot and gives zero clinical advice.
2. **Form-filling single-patient tools (e.g. Sakhi, SwasthyaSathi):** They typically require opening a patient form, tapping a mic icon for each specific field (name, age, BP), and repeating this 15 times per patient.

**Bolbahi's innovation is the end-of-day continuous debrief:** an ASHA speaks one 3-minute story about 3 or 4 homes in mixed Hindi/Hinglish (*"aaj teen ghar gaye..."*). Bolbahi automatically segments the visits, extracts all fields with exact character-level verbatim evidence quotes, performs reconciliation against visits mentioned, and gates confirmation with an exceptions-first review.

---

### Q2: "What happens when an ASHA speaks in a rural dialect like Bhojpuri or Bundeli?"
**Honest Answer:**  
We state plainly in our documentation and UI limits page that our voice models (Sarvam AI and browser speech) are currently benchmarked against standard Hindi, Indian English, and common Hinglish. While Sarvam's acoustic models have strong phonetic coverage of Northern Indian speech, dialectal vocabulary in Bhojpuri or Bundeli has **not** yet been validated in the field. This is why Bolbahi includes a local memory engine (Hindsight) where workers can save custom local village names and colloquial terms with explicit worker approval.

---

### Q3: "Why use deterministic rules rather than relying 100% on a large language model like GPT-4?"
**Honest Answer:**  
For frontline healthcare documentation, deterministic rules provide three non-negotiable advantages:
1. **Zero Hallucination:** A rule can never invent a fever or imagine an unstated medication.
2. **Sub-Millisecond Latency & Zero Cost:** Our rule-based extraction runs in **0.19 ms** locally and costs $0.00.
3. **Strict Zero-Key Operation:** The entire app runs out-of-the-box without requiring API keys or expensive cloud inference. When an LLM is optionally enabled, its outputs are strictly filtered: any extracted field whose evidence quote does not appear verbatim in the original transcript is automatically dropped.

---

### Q4: "How do you ensure a patient isn't harmed if Bolbahi misunderstands a symptom?"
**Honest Answer:**  
Through multi-layered safety invariants:
1. **Confirmation Gating:** No record is ever finalized automatically. Records with issues or missing fields return HTTP 409 Conflict and cannot be confirmed.
2. **Evidence-Linked Inspection:** Clicking any field highlights the exact quote in the transcript.
3. **Spoken Read-Back with Digits & Hindi Words:** Numbers are vocalized as *"14 din, chaudah din"* to catch transcription errors.
4. **No Medical Treatment:** Bolbahi never gives dosing or treatment recommendations. Danger signs advise only: *"Per MoHFW guidance, inform the ANM or refer."*

---

### Q5: "What are your benchmark numbers, and can we trust them?"
**Honest Answer:**  
Every single number shown in Bolbahi comes from a real execution of our evaluation harness (`npm run eval`) across **42 hand-written synthetic transcripts** (representing 86 beneficiary visits). We achieved 95.2% segmentation accuracy, 96.6% name match, and 100% negation accuracy. However, we explicitly label these scores as **synthetic** in the app and documentation because builder-written test sets reflect clean grammar and give optimistic scores compared to noisy real-world village environments.
