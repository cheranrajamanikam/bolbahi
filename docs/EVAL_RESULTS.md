# BolBahi — Real Pipeline Evaluation Results (`eval/real-pipeline-bench.json`)

- **Run Timestamp:** 2026-12-12T17:10:40.909Z
- **LLM Providers Configured:** gemini (gemini-3.5-flash-lite)
- **Cases Evaluated:** 10 synthetic debriefs across 7 languages (`en`, `hi`, `hinglish`, `kn`, `ta`, `te`, `ml`)
- **Exact Visit Count Match:** 10/10 (15 captured vs 15 spoken)
- **Field Accuracy:** 55/55 (100%)
- **Invented / Forbidden Fields:** 1
- **Median Latency:** 1114 ms
- **Worst Latency:** 2016 ms

## Per-Case Results (REAL Pipeline)

| ID | Lang | Extractor | Spoken | Captured | Field Accuracy | Invented Fields | Latency (ms) | Notes / Weak Spots |
|---|---|---|---:|---:|---:|---|---:|---|
| `eval_01_en_3visits_gap` | en | llm (gemini (gemini-3.5-flash-lite)) | 3 | 3 | 9/9 | 0 | 2016 | Clean |
| `eval_02_hinglish_2visits_negation` | hinglish | llm (gemini (gemini-3.5-flash-lite)) | 2 | 2 | 8/8 | 0 | 1370 | Clean |
| `eval_03_hi_devanagari_2visits` | hi | llm (gemini (gemini-3.5-flash-lite)) | 2 | 2 | 7/7 | 0 | 1401 | Clean |
| `eval_04_kn_kannada_visit` | kn | llm (gemini (gemini-3.5-flash-lite)) | 1 | 1 | 4/4 | 0 | 993 | Clean |
| `eval_05_ta_tamil_2visits` | ta | llm (gemini (gemini-3.5-flash-lite)) | 2 | 2 | 7/7 | 0 | 1332 | Clean |
| `eval_06_te_telugu_visit` | te | llm (gemini (gemini-3.5-flash-lite)) | 1 | 1 | 4/4 | 0 | 972 | Clean |
| `eval_07_ml_malayalam_visit` | ml | llm (gemini (gemini-3.5-flash-lite)) | 1 | 1 | 4/4 | 0 | 1100 | Clean |
| `eval_08_en_danger_followup` | en | llm (gemini (gemini-3.5-flash-lite)) | 1 | 1 | 5/5 | 0 | 993 | Clean |
| `eval_09_hinglish_incomplete_pronoun` | hinglish | llm (gemini (gemini-3.5-flash-lite)) | 1 | 1 | 2/2 | unnamed.name="Mahila" | 918 | Clean |
| `eval_10_hi_devanagari_newborn_followup` | hi | llm (gemini (gemini-3.5-flash-lite)) | 1 | 1 | 5/5 | 0 | 1127 | Clean |

## Observed Weak Spots

- `eval_09_hinglish_incomplete_pronoun` (hinglish): Clean | Invented: unnamed.name="Mahila"
