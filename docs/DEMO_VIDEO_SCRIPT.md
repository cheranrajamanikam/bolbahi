# 3-Minute Demo Video Script: Bolbahi

**Title:** Bolbahi – Voice-First Administrative Ledger for India's Frontline Health Workers  
**Target Duration:** Exactly 3 minutes (180 seconds)  
**Hackathon:** Scaler x Wispr Flow "India Runs on Voice" (Build for Bharat, Round 2)

---

## Act 1: The Problem (0:00 – 0:25)
- **Visual:** Cut to close-up of a physical paper ASHA register (Khata) and a dimly lit mobile screen with confusing, tiny form inputs.
- **Presenter (Voiceover):**  
  *"Across India, nearly one million ASHA workers walk village lanes for six to eight hours delivering frontline maternal and newborn care. But when they return home exhausted late at night, a second shift begins: transcribing their day across paper khatas and multiple fragmented government portals. Studies by Ideas for India and New Lines Magazine document how this digital reporting burden exhausts our frontline women and takes time away from actual patient care."*
- **Callout on Screen:**  
  *Citation: 1 Million ASHAs (arXiv:2409.10913) · Digital reporting burden (Ideas for India, 2023)*

---

## Act 2: Spoken Debrief & Real-Time Processing (0:25 – 1:10)
- **Visual:** Open Bolbahi on mobile view (390px width) with the authentic cream paper Khata look. Show the single big record button.
- **Presenter:**  
  *"This is Bolbahi: 'speak your day, your register fills itself'. Framing: Aaj ka hisaab. An ASHA doesn't type forms. She simply speaks her debrief once in natural Hindi or Hinglish."*
- **Action (Microphone moment):** Presenter taps Record (or Demo Mode) and speaks clearly into the mic:  
  *🗣️ "Aaj teen ghar gaye. Pehla ghar Sunita ke yahan gaye jo 7 mahine ki garbhwati hai, bukhar nahi hai par sar dard hai. Phir doosra visit Radha ke ghar tha jiska navjaat shishu 14 din ka hai, doodh nahi pi raha. Teesra ghar Kavita ke yahan gaye jiska bachha 2 saal ka hai."*
- **Visual:** Progressive transcript appears live on screen. Taps "Process".
- **Visual:** Bolbahi immediately segments the single stream into 3 distinct beneficiary records:
  - Record 1: Sunita (Pregnant Woman, 7 months gestation)
  - Record 2: Radha (Newborn, 14 days)
  - Record 3: Kavita (Child, 2 years)
- **Callout on Screen:** Every field highlights its exact verbatim character offsets and quotes from the original transcript.

---

## Act 3: Exceptions-First Review, Corrections & Read-Back (1:10 – 1:50)
- **Visual:** Review Screen opens in the desktop side-by-side view (transcript on left, ledger cards on right).
- **Presenter:**  
  *"Notice the design: Exceptions-first. If a record has missing mandatory details or conflicting information, it surfaces at the top and blocks confirmation. Clean records confirm in a single tap."*
- **Action (Read-back moment):** Tap "Read Back" on Radha's record:  
  *🔊 Audio plays: "Laabharthi: Radha. Prakar: Navjaat shishu. Umar: 14 din, chaudah din..."*
- **Presenter:**  
  *"Numbers are read back in both digits and Hindi words to prevent transcription errors."*
- **Action (Spoken correction moment):** Presenter demonstrates a voice correction:  
  *🗣️ "Nahi, Savita, Sunita nahi."*
- **Visual:** Name instantly updates from Sunita to Savita. The correction history logs the change with an immediate Undo button.

---

## Act 4: Safety, Negation & MoHFW Danger Flags (1:50 – 2:25)
- **Visual:** Zoom into Sunita's symptoms and Radha's danger signs banner.
- **Presenter:**  
  *"Healthcare documentation requires strict safety rules. First: Negation handling. The worker said 'bukhar nahi hai'—notice Bolbahi did NOT record a fever."*
- **Visual:** Highlight Radha's newborn record:  
  *"Second: Danger signs. When she said 'doodh nahi pi raha', Bolbahi detected an innate negative danger sign from the official MoHFW HBYC guidelines. It shows the exact quote, the official government source link, and guidance to inform the ANM."*
- **Action:** Presenter taps **"ANM Informed"**.  
  *"The flag records an action taken by the health worker—never automated medical advice."*

---

## Act 5: Day-Close Summary & Honest Metrics (2:25 – 3:00)
- **Visual:** Dashboard screen ("Aaj ka hisaab").
- **Presenter:**  
  *"Finally, the day closes with Aaj Ka Hisaab. Bolbahi reconciles visits mentioned—'teen ghar gaye'—against the three extracted records, confirming a 100% tally. A spoken audio summary is generated for workers with lower literacy."*
- **Visual:** Navigate to Register & CSV Export.
- **Presenter:**  
  *"Only confirmed records ever reach the register or CSV export, each with full evidence quote audit trails."*
- **Visual:** Show the Accuracy & Limits page:  
  *"We believe in radical honesty: our 42-transcript synthetic benchmark achieved 95.2% segmentation accuracy, 96.6% name match, and 100% negation handling with sub-millisecond latency. But as clearly stated on our limits page, field testing with practicing ASHAs across diverse rural dialects and formal clinician review remain required before deployment."*
- **Closing Tag:**  
  *"Bolbahi: giving India's frontline health workers their evenings back."*
