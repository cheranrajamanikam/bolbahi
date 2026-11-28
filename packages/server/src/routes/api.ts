import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  segmentTranscript,
  RulesExtractor,
  LLMExtractor,
  detectRecordIssues,
  applyCorrection,
  undoLastCorrection,
  confirmRecord,
  reconcileSession,
  generateDayCloseSummary,
  detectVisitsMentionedInTranscript,
  BeneficiaryRecord,
  Session
} from '@bolbahi/core';
import { IDataStore } from '../storage.js';
import { STTProvider } from '../stt-service.js';
import { HindsightService } from '../hindsight-service.js';

function extractParamId(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0];
  return param || '';
}

export function createApiRouter(
  store: IDataStore,
  sttProvider: STTProvider,
  hindsightService: HindsightService = new HindsightService()
): Router {
  const router = Router();
  const rulesExtractor = new RulesExtractor();
  const llmExtractor = new LLMExtractor({
    baseUrl: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY,
    model: process.env.LLM_MODEL
  });

  // GET /api/health
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'bolbahi-server',
      version: '1.0.0',
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    });
  });

  // POST /api/transcribe
  router.post('/transcribe', async (req: Request, res: Response) => {
    try {
      // Audio is processed purely in memory, never written to disk
      const audioBuffer = req.body instanceof Buffer ? req.body : Buffer.from(req.body?.audio || '', 'base64');
      const mimeType = (req.headers['content-type'] as string) || 'audio/wav';
      const lang = (req.query.lang as string) || 'hi-IN';

      const result = await sttProvider.transcribeChunk(audioBuffer, mimeType, lang);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({
        error: {
          code: 'TRANSCRIPTION_FAILED',
          message: err.message || 'Speech to text transcription failed'
        }
      });
    }
  });

  // POST /api/sessions
  const createSessionSchema = z.object({
    consentGiven: z.boolean(),
    language: z.enum(['hi', 'en', 'hinglish']).default('hinglish'),
    transcript: z.string().min(1),
    visitsMentioned: z.number().optional()
  });

  router.post('/sessions', async (req: Request, res: Response) => {
    try {
      const parsed = createSessionSchema.parse(req.body);
      const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      const visitsMentioned = parsed.visitsMentioned ?? detectVisitsMentionedInTranscript(parsed.transcript);

      const session: Session = {
        id: sessionId,
        createdAt: new Date().toISOString(),
        consentGiven: parsed.consentGiven,
        language: parsed.language,
        transcript: parsed.transcript,
        chunkStatus: { total: 1, processed: 1, failed: 0 },
        extractorUsed: process.env.EXTRACTOR === 'llm' ? 'llm' : 'rules',
        visitsMentioned,
        status: 'active'
      };

      // 1. Segmentation
      const segments = segmentTranscript(parsed.transcript);

      // 2. Extraction
      const records: BeneficiaryRecord[] = [];
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const recordId = `rec_${sessionId}_${i + 1}`;

        let rec: BeneficiaryRecord;
        if (process.env.EXTRACTOR === 'llm') {
          const llmRes = await llmExtractor.extract(seg.text, seg.offsets, sessionId, recordId);
          rec = llmRes.record;
        } else {
          rec = rulesExtractor.extract(seg.text, seg.offsets, sessionId, recordId);
        }

        records.push(rec);
      }

      // 3. Issue detection across all records
      for (const rec of records) {
        rec.issues = detectRecordIssues(rec, records);
      }

      // 4. Reconciliation & Summary
      const reconciliation = reconcileSession(records, visitsMentioned);
      const summary = generateDayCloseSummary(sessionId, records, visitsMentioned);

      // 5. Store session and records
      await store.saveSession(session);
      await store.saveRecords(records);

      res.status(201).json({
        session,
        records,
        reconciliation,
        summary
      });
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: err.errors } });
      }
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: err.message } });
    }
  });

  // GET /api/sessions
  router.get('/sessions', async (_req: Request, res: Response) => {
    const list = await store.listSessions();
    res.json(list);
  });

  // GET /api/sessions/:id
  router.get('/sessions/:id', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const session = await store.getSession(id);
    if (!session) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
    }
    const records = await store.getRecordsBySession(session.id);
    const reconciliation = reconcileSession(records, session.visitsMentioned);
    const summary = generateDayCloseSummary(session.id, records, session.visitsMentioned);

    res.json({ session, records, reconciliation, summary });
  });

  // DELETE /api/sessions/:id
  router.delete('/sessions/:id', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const deleted = await store.deleteSession(id);
    if (!deleted) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
    }
    res.json({ success: true, message: 'Session and its records deleted.' });
  });

  // DELETE /api/data (Delete all data)
  router.delete('/data', async (_req: Request, res: Response) => {
    await store.deleteAllData();
    res.json({ success: true, message: 'All Bolbahi data wiped completely.' });
  });

  // POST /api/records/:id/correct
  router.post('/records/:id/correct', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }

    const text = req.body?.text;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Correction text is required' } });
    }

    const method = req.body?.method === 'text' ? 'text' : 'voice';
    const { updatedRecord, correction } = applyCorrection(record, text, method);

    // Re-evaluate issues
    const allRecords = await store.getRecordsBySession(record.sessionId);
    updatedRecord.issues = detectRecordIssues(updatedRecord, allRecords);

    await store.saveRecord(updatedRecord);
    res.json({ record: updatedRecord, correction });
  });

  // POST /api/records/:id/answer (answer a missing mandatory field)
  router.post('/records/:id/answer', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }

    const { field, value } = req.body;
    if (!field || value === undefined) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Field and value are required' } });
    }

    if (field === 'name') {
      record.fields.name = {
        value: String(value),
        offsets: [0, 0],
        quote: String(value),
        certainty: 'explicit'
      };
    } else if (field === 'beneficiaryType') {
      record.fields.beneficiaryType = {
        value,
        offsets: [0, 0],
        quote: String(value),
        certainty: 'explicit'
      };
    } else if (field === 'gestation') {
      record.fields.gestation = {
        value,
        offsets: [0, 0],
        quote: `${value.value} ${value.unit}`,
        certainty: 'explicit'
      };
    } else if (field === 'age') {
      record.fields.age = {
        value,
        offsets: [0, 0],
        quote: `${value.value} ${value.unit}`,
        certainty: 'explicit'
      };
    }

    const allRecords = await store.getRecordsBySession(record.sessionId);
    record.issues = detectRecordIssues(record, allRecords);

    await store.saveRecord(record);
    res.json({ record });
  });

  // POST /api/records/:id/confirm (Confirmation gating: 409 if blocked!)
  router.post('/records/:id/confirm', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }

    const allRecords = await store.getRecordsBySession(record.sessionId);
    const confirmRes = confirmRecord(record, allRecords);

    if (!confirmRes.success) {
      return res.status(409).json({
        error: {
          code: 'RECORD_CONFIRMATION_BLOCKED',
          message: 'Cannot confirm record due to unresolved blocking issues.',
          blockingReasons: confirmRes.blockingReasons
        },
        record,
        issues: confirmRes.issues
      });
    }

    await store.saveRecord(record);
    res.json({ success: true, record });
  });

  // POST /api/records/:id/undo
  router.post('/records/:id/undo', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const record = await store.getRecord(id);
    if (!record) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }

    const reverted = undoLastCorrection(record);
    const allRecords = await store.getRecordsBySession(record.sessionId);
    reverted.issues = detectRecordIssues(reverted, allRecords);

    await store.saveRecord(reverted);
    res.json({ success: true, record: reverted });
  });

  // POST /api/flags/:id/acknowledge ("ANM informed")
  router.post('/flags/:id/acknowledge', async (req: Request, res: Response) => {
    const flagId = extractParamId(req.params.id);
    const allRecords = await store.listAllRecords();

    let foundRecord: BeneficiaryRecord | null = null;
    for (const r of allRecords) {
      const flag = r.dangerFlags.find(f => f.id === flagId);
      if (flag) {
        flag.acknowledged = true;
        flag.acknowledgedAt = new Date().toISOString();
        foundRecord = r;
        break;
      }
    }

    if (!foundRecord) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Danger flag not found' } });
    }

    await store.saveRecord(foundRecord);
    res.json({ success: true, record: foundRecord });
  });

  // GET /api/sessions/:id/reconciliation
  router.get('/sessions/:id/reconciliation', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const session = await store.getSession(id);
    if (!session) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found' } });
    }
    const records = await store.getRecordsBySession(session.id);
    const recon = reconcileSession(records, session.visitsMentioned);
    res.json(recon);
  });

  // GET /api/actions
  router.get('/actions', async (_req: Request, res: Response) => {
    const records = await store.listAllRecords();
    const openDangerFlags: Array<any> = [];
    const followUps: Array<any> = [];

    for (const r of records) {
      for (const flag of r.dangerFlags) {
        if (!flag.acknowledged) {
          openDangerFlags.push({
            ...flag,
            recordId: r.id,
            sessionId: r.sessionId,
            beneficiaryName: r.fields.name?.value || 'Unknown'
          });
        }
      }
      if (r.fields.followUp) {
        followUps.push({
          recordId: r.id,
          sessionId: r.sessionId,
          beneficiaryName: r.fields.name?.value || 'Unknown',
          note: r.fields.followUp.value.text,
          dueText: r.fields.followUp.value.relativeTime || 'Agle hafte'
        });
      }
    }

    res.json({ openDangerFlags, followUps });
  });

  // GET /api/export.csv (Confirmed records only with evidence quote column!)
  router.get('/export.csv', async (req: Request, res: Response) => {
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
    let records = await store.listAllRecords();

    // STRICT SAFETY RULE: Only confirmed records appear in the export
    records = records.filter(r => r.status === 'confirmed');

    if (sessionId) {
      records = records.filter(r => r.sessionId === sessionId);
    }

    const headers = [
      'Record ID',
      'Session ID',
      'Confirmed At',
      'Beneficiary Name',
      'Type',
      'Gestation',
      'Age',
      'Symptoms',
      'Danger Signs',
      'Vaccinations Given',
      'Vaccinations Planned',
      'Follow Up',
      'Evidence Quotes'
    ];

    const rows = records.map(r => {
      const name = r.fields.name?.value || '';
      const type = r.fields.beneficiaryType?.value || '';
      const gest = r.fields.gestation ? `${r.fields.gestation.value.value} ${r.fields.gestation.value.unit}` : '';
      const age = r.fields.age ? `${r.fields.age.value.value} ${r.fields.age.value.unit}` : '';
      const syms = r.fields.symptoms.map(s => s.value).join('; ');
      const flags = r.dangerFlags.map(f => `${f.title} (${f.acknowledged ? 'ANM Informed' : 'Open'})`).join('; ');
      const vaxGiven = r.fields.vaccinationsGiven.map(v => v.value).join('; ');
      const vaxPlanned = r.fields.vaccinationsPlanned.map(v => v.value).join('; ');
      const fu = r.fields.followUp ? `${r.fields.followUp.value.text}` : '';

      // Compile evidence quotes
      const quotes: string[] = [];
      if (r.fields.name?.quote) quotes.push(`Name: "${r.fields.name.quote}"`);
      if (r.fields.gestation?.quote) quotes.push(`Gestation: "${r.fields.gestation.quote}"`);
      if (r.fields.age?.quote) quotes.push(`Age: "${r.fields.age.quote}"`);
      for (const s of r.fields.symptoms) quotes.push(`Symptom: "${s.quote}"`);
      for (const f of r.dangerFlags) quotes.push(`Danger: "${f.quote}"`);
      const evidenceStr = quotes.join(' | ');

      const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

      return [
        escapeCsv(r.id),
        escapeCsv(r.sessionId),
        escapeCsv(r.confirmedAt || ''),
        escapeCsv(name),
        escapeCsv(type),
        escapeCsv(gest),
        escapeCsv(age),
        escapeCsv(syms),
        escapeCsv(flags),
        escapeCsv(vaxGiven),
        escapeCsv(vaxPlanned),
        escapeCsv(fu),
        escapeCsv(evidenceStr)
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bolbahi_confirmed_register.csv"');
    res.send(csvContent);
  });

  // GET /api/memory
  router.get('/memory', async (_req: Request, res: Response) => {
    const items = await store.listMemoryItems();
    res.json(items);
  });

  // POST /api/memory
  router.post('/memory', async (req: Request, res: Response) => {
    const { kind, text, approved } = req.body;
    if (!text || !kind) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'text and kind are required' } });
    }

    const item = {
      id: `mem_${Date.now()}`,
      kind,
      text: String(text).trim(),
      source: 'worker-approved' as const,
      createdAt: new Date().toISOString(),
      approved: approved !== false
    };

    await store.saveMemoryItem(item);
    res.status(201).json(item);
  });

  // DELETE /api/memory/:id
  router.delete('/memory/:id', async (req: Request, res: Response) => {
    const id = extractParamId(req.params.id);
    const deleted = await store.deleteMemoryItem(id);
    if (!deleted) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Memory item not found' } });
    }
    res.json({ success: true });
  });

  // GET /api/memory/suggestions
  router.get('/memory/suggestions', async (_req: Request, res: Response) => {
    // Non-sensitive suggestions (e.g. local terms, place names)
    const result = await hindsightService.fetchSuggestions();
    res.json(result);
  });

  // GET /api/eval/report
  router.get('/eval/report', async (_req: Request, res: Response) => {
    try {
      const fs = await import('fs');
      const path = await import('path');
      const p1 = path.resolve('../../eval/results/report.md');
      const p2 = path.resolve('./eval/results/report.md');
      const reportPath = fs.existsSync(p1) ? p1 : (fs.existsSync(p2) ? p2 : null);

      if (reportPath) {
        const md = fs.readFileSync(reportPath, 'utf-8');
        return res.json({ markdown: md });
      }
      res.json({
        markdown: '# Bolbahi Evaluation Report\n\nRun `npm run eval` to generate report.'
      });
    } catch (err: any) {
      res.status(500).json({ error: { code: 'REPORT_ERROR', message: err.message } });
    }
  });

  return router;
}
