import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import dotenv from 'dotenv';
import { LLMService } from '../packages/server/dist/llm-service.js';
import { runTranscriptPipeline } from '../packages/server/dist/ai-pipeline.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function norm(s) {
  return (s || '').trim().toLowerCase();
}

function matchesStr(actual, expected, alt) {
  if (expected === null) return !actual;
  if (!actual) return false;
  const a = norm(actual);
  if (a.includes(norm(expected)) || norm(expected).includes(a)) return true;
  if (alt && (a.includes(norm(alt)) || norm(alt).includes(a))) return true;
  return false;
}

function median(nums) {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

async function main() {
  const benchPath = path.resolve(process.cwd(), 'eval/real-pipeline-bench.json');
  const cases = JSON.parse(fs.readFileSync(benchPath, 'utf-8'));
  const llm = new LLMService();
  const providers = llm.getConfiguredProviders();
  const providerListText = providers.map((p) => `${p.provider} (${p.model})`).join(', ') || 'NONE (rules only)';
  console.log(`Configured LLM providers: ${providerListText}`);

  const rows = [];
  let totalFields = 0;
  let totalMatched = 0;
  let totalExpectedVisits = 0;
  let totalCapturedVisits = 0;
  let totalInvented = 0;

  for (const c of cases) {
    const t0 = performance.now();
    const res = await runTranscriptPipeline({
      transcript: c.transcript,
      sessionId: `eval_${c.id}`,
      workerId: 'eval_runner',
      language: c.language,
      llmService: llm
    });
    const latencyMs = Math.round(performance.now() - t0);

    totalExpectedVisits += c.expectedVisits;
    totalCapturedVisits += res.records.length;

    let fieldsMatched = 0;
    let fieldsTotal = 0;
    const inventedFields = [];
    const notes = [];

    for (let i = 0; i < c.expectedRecords.length; i++) {
      const gold = c.expectedRecords[i];
      const rec =
        res.records.find((r) => gold.name && matchesStr(r.fields.name?.value, gold.name, gold.nameAlt)) ||
        res.records[i];

      if (!rec) {
        notes.push(`Missing record #${i + 1} (${gold.name || 'unnamed'})`);
        continue;
      }

      if (gold.name !== null) {
        fieldsTotal++;
        if (matchesStr(rec.fields.name?.value, gold.name, gold.nameAlt)) fieldsMatched++;
        else notes.push(`Name mismatch: got "${rec.fields.name?.value || ''}" vs "${gold.name}"`);
      }

      if (gold.type !== null) {
        fieldsTotal++;
        if (rec.fields.beneficiaryType?.value === gold.type) fieldsMatched++;
        else notes.push(`Type mismatch for ${gold.name || 'unnamed'}: got "${rec.fields.beneficiaryType?.value || ''}" vs "${gold.type}"`);
      }

      if (gold.place) {
        fieldsTotal++;
        if (matchesStr(rec.fields.place?.value, gold.place, gold.placeAlt)) fieldsMatched++;
        else notes.push(`Place mismatch: got "${rec.fields.place?.value || ''}" vs "${gold.place}"`);
      }

      if (gold.gestation) {
        fieldsTotal++;
        if (
          rec.fields.gestation?.value.value === gold.gestation.value &&
          rec.fields.gestation?.value.unit === gold.gestation.unit
        ) {
          fieldsMatched++;
        } else {
          notes.push(`Gestation mismatch: got "${rec.fields.gestation?.value.raw || ''}"`);
        }
      }

      if (gold.age) {
        fieldsTotal++;
        if (
          rec.fields.age?.value.value === gold.age.value &&
          rec.fields.age?.value.unit === gold.age.unit
        ) {
          fieldsMatched++;
        } else {
          notes.push(`Age mismatch: got "${rec.fields.age?.value.raw || ''}"`);
        }
      }

      if (gold.expectFollowUp) {
        fieldsTotal++;
        if (rec.fields.followUp?.value.text) fieldsMatched++;
        else notes.push('Follow-up missed');
      }

      for (const f of gold.forbiddenFields || []) {
        const val = rec.fields[f];
        if (val && (typeof val.value === 'string' ? val.value.trim() : Boolean(val.value))) {
          inventedFields.push(`${gold.name || 'unnamed'}.${f}=${JSON.stringify(val.value)}`);
        }
      }
    }

    totalFields += fieldsTotal;
    totalMatched += fieldsMatched;
    totalInvented += inventedFields.length;

    rows.push({
      id: c.id,
      language: c.language,
      extractorUsed: res.extractorUsed,
      providerDetail: res.providerDetail || res.fallbackReason || 'rules',
      expectedVisits: c.expectedVisits,
      capturedVisits: res.records.length,
      fieldsMatched,
      fieldsTotal,
      inventedFields,
      latencyMs,
      notes: notes.join('; ') || 'Clean'
    });
  }

  const latencies = rows.map((r) => r.latencyMs);
  const medMs = median(latencies);
  const worstMs = latencies.length > 0 ? Math.max(...latencies) : 0;
  const fieldPct = totalFields > 0 ? Math.round((totalMatched / totalFields) * 1000) / 10 : 0;
  const exactSegCount = rows.filter((r) => r.capturedVisits === r.expectedVisits).length;

  const md = [
    '# BolBahi — Real Pipeline Evaluation Results (`eval/real-pipeline-bench.json`)',
    '',
    `- **Run Timestamp:** ${new Date().toISOString()}`,
    `- **LLM Providers Configured:** ${providerListText}`,
    `- **Cases Evaluated:** ${rows.length} synthetic debriefs across 7 languages (\`en\`, \`hi\`, \`hinglish\`, \`kn\`, \`ta\`, \`te\`, \`ml\`)`,
    `- **Exact Visit Count Match:** ${exactSegCount}/${rows.length} (${totalCapturedVisits} captured vs ${totalExpectedVisits} spoken)`,
    `- **Field Accuracy:** ${totalMatched}/${totalFields} (${fieldPct}%)`,
    `- **Invented / Forbidden Fields:** ${totalInvented}`,
    `- **Median Latency:** ${medMs} ms`,
    `- **Worst Latency:** ${worstMs} ms`,
    '',
    '## Per-Case Results (REAL Pipeline)',
    '',
    '| ID | Lang | Extractor | Spoken | Captured | Field Accuracy | Invented Fields | Latency (ms) | Notes / Weak Spots |',
    '|---|---|---|---:|---:|---:|---|---:|---|',
    ...rows.map(
      (r) =>
        `| \`${r.id}\` | ${r.language} | ${r.extractorUsed} (${r.providerDetail}) | ${r.expectedVisits} | ${r.capturedVisits} | ${r.fieldsMatched}/${r.fieldsTotal} | ${r.inventedFields.length ? r.inventedFields.join(', ') : '0'} | ${r.latencyMs} | ${r.notes} |`
    ),
    '',
    '## Observed Weak Spots',
    '',
    ...rows
      .filter((r) => r.notes !== 'Clean' || r.inventedFields.length > 0 || r.capturedVisits !== r.expectedVisits)
      .map((r) => `- \`${r.id}\` (${r.language}): ${r.notes}${r.inventedFields.length ? ` | Invented: ${r.inventedFields.join(', ')}` : ''}`),
    rows.every((r) => r.notes === 'Clean' && r.inventedFields.length === 0 && r.capturedVisits === r.expectedVisits)
      ? '- No extraction weak spots observed across the 10 synthetic benchmark cases; noisy live-mic Indic speech still requires human manual validation.'
      : ''
  ].join('\n');

  fs.mkdirSync(path.resolve(process.cwd(), 'eval/results'), { recursive: true });
  fs.writeFileSync(path.resolve(process.cwd(), 'docs/EVAL_RESULTS.md'), md, 'utf-8');
  fs.writeFileSync(
    path.resolve(process.cwd(), 'eval/results/latest-real-eval.json'),
    JSON.stringify({ summary: { exactSegCount, totalCases: rows.length, totalExpectedVisits, totalCapturedVisits, totalMatched, totalFields, fieldPct, totalInvented, medMs, worstMs }, rows }, null, 2),
    'utf-8'
  );
  console.log(JSON.stringify({ exactSegCount, totalCases: rows.length, totalExpectedVisits, totalCapturedVisits, totalMatched, totalFields, fieldPct, totalInvented, medMs, worstMs }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
