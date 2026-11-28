# Limits and Failure Modes of Bolbahi (LIMITS.md)

Bolbahi is an administrative debriefing and register-filing tool designed to assist frontline health workers (ASHAs, ANMs, Anganwadi workers) in documenting home visits. **It is NOT a diagnostic tool, symptom checker, treatment adviser, or clinical decision support system.**

## Known Limitations

1. **Synthetic Evaluation Context:**
   - All accuracy, latency, and recovery metrics reported in this project derive from synthetic test datasets created by the engineering team.
   - Real-world field testing with practicing ASHAs speaking in diverse rural dialectal environments (Bhojpuri, Maithili, Bundeli, regional variants of Hindi) has not yet been conducted.

2. **Language and Dialect Boundaries:**
   - Voice models (Sarvam and browser speech) perform best on standard Hindi, Indian English, and common urban/semi-urban Hinglish.
   - Non-standard colloquial slang, heavy background village noise (cattle, machinery, wind), or multi-speaker crosstalk can degrade transcription fidelity.

3. **Clinician Review Notice for Danger Phrasings:**
   - The danger sign definitions are drawn directly from official Government of India (MoHFW) documents:
     - *GoI Recommended Casesheets for Labour Room & Obstetric Register (Dakshata)*
     - *HBYC/HBNC Job Aid for ASHA*
   - However, the Hindi and Hinglish lexical match patterns were curated by engineers. **These phrasings require formal validation and clinical review by public health medical officers before any field deployment.**

4. **Speech Recognition Edge Cases:**
   - Phonetically ambiguous names (e.g., Sunita vs. Savita, Anita vs. Kavita) can be misrecognized by STT engines. Bolbahi detects similar names across records and flags them as issues, but requires worker confirmation.
   - Number homophones and colloquial counters ("dedh", "dhai", "paune") may require manual verification.

5. **No Medical Treatment or Prescriptions:**
   - Bolbahi intentionally does not provide medication advice, dosing schedules, or medical diagnosis. Any health concern flagged by the system advises only standard escalation: "Per MoHFW guidance, inform the ANM or refer."
