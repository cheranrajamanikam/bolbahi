import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import { BeneficiaryRecord } from '@bolbahi/core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function findFontFile(filename: string): string | null {
  const candidates = [
    path.resolve(__dirname, '../assets/fonts', filename),
    path.resolve(__dirname, '../../assets/fonts', filename),
    path.resolve(process.cwd(), 'packages/server/assets/fonts', filename),
    path.resolve(process.cwd(), 'assets/fonts', filename)
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function registerFonts(doc: PDFKit.PDFDocument): { latin: string; deva: string } {
  const latinPath = findFontFile('NotoSans.ttf');
  const devaPath = findFontFile('NotoSansDevanagari.ttf');

  const latin = latinPath ? 'NotoSans' : 'Helvetica';
  const deva = devaPath ? 'NotoSansDevanagari' : latin;

  if (latinPath) doc.registerFont('NotoSans', latinPath);
  if (devaPath) doc.registerFont('NotoSansDevanagari', devaPath);

  return { latin, deva };
}

/**
 * Renders text cleanly switching between NotoSansDevanagari and NotoSans per script run
 * so mixed Hindi + English strings render without tofu boxes.
 */
function writeMixedLine(
  doc: PDFKit.PDFDocument,
  text: string,
  fonts: { latin: string; deva: string },
  options: PDFKit.Mixins.TextOptions = {}
): void {
  const safe = text || '';
  const runs = safe.match(/[\u0900-\u097F]+|[^\u0900-\u097F]+/g) || [''];
  if (runs.length === 1) {
    const isDeva = /[\u0900-\u097F]/.test(runs[0]);
    doc.font(isDeva ? fonts.deva : fonts.latin).text(runs[0], options);
    return;
  }
  runs.forEach((run, idx) => {
    const isDeva = /[\u0900-\u097F]/.test(run);
    const isLast = idx === runs.length - 1;
    doc.font(isDeva ? fonts.deva : fonts.latin).text(run, {
      ...options,
      continued: !isLast
    });
  });
}

function collectPdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

export async function renderRegisterPdf(params: {
  records: BeneficiaryRecord[];
  view: 'all' | 'confirmed';
  generatedAtIso: string;
  workerName?: string;
}): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const bufferPromise = collectPdfBuffer(doc);
  const fonts = registerFonts(doc);

  const scopeTitle =
    params.view === 'confirmed'
      ? 'OFFICIALLY CONFIRMED RECORDS ONLY'
      : 'ALL RECORDS (INCLUDES UNCONFIRMED DRAFTS)';

  doc.fontSize(17);
  writeMixedLine(doc, 'BolBahi Fieldwork Register', fonts);
  doc.fontSize(10).fillColor('#b91c1c');
  writeMixedLine(doc, `Export Scope: ${scopeTitle}`, fonts);
  doc.fillColor('#475569').fontSize(9);
  writeMixedLine(
    doc,
    `Generated: ${params.generatedAtIso} · Records: ${params.records.length}${params.workerName ? ` · Worker: ${params.workerName}` : ''}`,
    fonts
  );
  writeMixedLine(
    doc,
    'Administrative documentation only; does not diagnose or prescribe medical treatment.',
    fonts
  );
  doc.moveDown(0.8);
  doc.fillColor('#0f172a');

  if (params.records.length === 0) {
    doc.fontSize(11);
    writeMixedLine(doc, 'No records match this export scope.', fonts);
    doc.end();
    return bufferPromise;
  }

  params.records.forEach((r, idx) => {
    if (doc.y > 720) doc.addPage();
    const statusLabel = r.status === 'confirmed' ? 'OFFICIALLY CONFIRMED' : `UNCONFIRMED (${r.status.toUpperCase()})`;
    const name = r.fields.name?.value || `Unnamed Entry ${idx + 1}`;
    const bType = r.fields.beneficiaryType?.value?.replace('_', ' ') || 'unspecified';
    const place = r.fields.place?.value || 'Not specified';
    const detail = r.fields.gestation?.value.raw || r.fields.age?.value.raw || 'Pending';
    const syms = r.fields.symptoms.map((s) => s.value).join(', ') || 'None recorded';
    const fu = r.fields.followUp?.value.text || 'None';
    const flags = r.dangerFlags.map((f) => `${f.title} (${f.acknowledged ? 'ANM Informed' : 'Review Required'})`).join(', ');

    doc.fontSize(11).fillColor('#111827');
    writeMixedLine(doc, `${idx + 1}. ${name}  [${statusLabel}]`, fonts);
    doc.fontSize(9).fillColor('#334155');
    writeMixedLine(doc, `   Type: ${bType} | Detail: ${detail} | Location: ${place}`, fonts);
    writeMixedLine(doc, `   Symptoms: ${syms} | Follow-up: ${fu}`, fonts);
    if (flags) {
      doc.fillColor('#b91c1c');
      writeMixedLine(doc, `   Observations: ${flags}`, fonts);
      doc.fillColor('#334155');
    }
    if (r.segmentTranscript) {
      doc.fillColor('#64748b').fontSize(8);
      writeMixedLine(doc, `   Transcript evidence: "${r.segmentTranscript.slice(0, 220)}"`, fonts);
    }
    doc.moveDown(0.5);
  });

  doc.end();
  return bufferPromise;
}

export async function renderHisaabPdf(params: {
  date: string;
  summaryText: string;
  visitsMentioned: number;
  totalVisitEntries: number;
  confirmedCount: number;
  incompleteCount: number;
  awaitingReviewCount: number;
  pendingFollowUpsCount: number;
  beneficiarySummaries: Array<{ name: string; status: string; summary: string }>;
  hideNames: boolean;
}): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const bufferPromise = collectPdfBuffer(doc);
  const fonts = registerFonts(doc);

  doc.fontSize(17).fillColor('#111827');
  writeMixedLine(doc, `BolBahi — Aaj Ka Hisaab (${params.date})`, fonts);
  doc.fontSize(9).fillColor('#475569');
  writeMixedLine(
    doc,
    params.hideNames
      ? 'Privacy mode enabled: beneficiary names redacted.'
      : 'Full administrative daily summary (includes beneficiary names; share only with authorized supervisors).',
    fonts
  );
  doc.moveDown(0.6);

  doc.fontSize(10).fillColor('#0f172a');
  writeMixedLine(
    doc,
    `Visits Mentioned: ${params.visitsMentioned} | Saved Entries: ${params.totalVisitEntries} | Confirmed: ${params.confirmedCount} | Awaiting Review: ${params.awaitingReviewCount} | Incomplete Drafts: ${params.incompleteCount} | Pending Follow-ups: ${params.pendingFollowUpsCount}`,
    fonts
  );
  doc.moveDown(0.5);

  doc.fontSize(10).fillColor('#1e293b');
  writeMixedLine(doc, params.summaryText, fonts);
  doc.moveDown(0.7);

  doc.fontSize(11).fillColor('#111827');
  writeMixedLine(doc, 'Visit Breakdown', fonts);
  doc.moveDown(0.3);

  if (params.beneficiarySummaries.length === 0) {
    doc.fontSize(9).fillColor('#475569');
    writeMixedLine(doc, 'No visits recorded for this date.', fonts);
  } else {
    params.beneficiarySummaries.forEach((b, idx) => {
      if (doc.y > 730) doc.addPage();
      const label = params.hideNames ? `Beneficiary #${idx + 1}` : b.name;
      doc.fontSize(9.5).fillColor('#111827');
      writeMixedLine(doc, `• ${label} [${b.status}]`, fonts);
      doc.fontSize(8.5).fillColor('#475569');
      writeMixedLine(doc, `  ${b.summary}`, fonts);
      doc.moveDown(0.25);
    });
  }

  doc.end();
  return bufferPromise;
}
