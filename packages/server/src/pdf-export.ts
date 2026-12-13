import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import { BeneficiaryRecord } from '@bolbahi/core';
import { getExportStrings } from './export-i18n.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface RegisteredFontSet {
  latin: string;
  deva: string;
  kannada: string;
  tamil: string;
  telugu: string;
  malayalam: string;
}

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

function registerFonts(doc: PDFKit.PDFDocument): RegisteredFontSet {
  const fontSpecs: Array<{ key: keyof RegisteredFontSet; name: string; file: string }> = [
    { key: 'latin', name: 'NotoSans', file: 'NotoSans.ttf' },
    { key: 'deva', name: 'NotoSansDevanagari', file: 'NotoSansDevanagari.ttf' },
    { key: 'kannada', name: 'NotoSansKannada', file: 'NotoSansKannada.ttf' },
    { key: 'tamil', name: 'NotoSansTamil', file: 'NotoSansTamil.ttf' },
    { key: 'telugu', name: 'NotoSansTelugu', file: 'NotoSansTelugu.ttf' },
    { key: 'malayalam', name: 'NotoSansMalayalam', file: 'NotoSansMalayalam.ttf' }
  ];

  const resolved: Partial<RegisteredFontSet> = {};
  for (const spec of fontSpecs) {
    const filePath = findFontFile(spec.file);
    if (filePath) {
      doc.registerFont(spec.name, filePath);
      resolved[spec.key] = spec.name;
    }
  }

  const latin = resolved.latin || 'Helvetica';
  return {
    latin,
    deva: resolved.deva || latin,
    kannada: resolved.kannada || latin,
    tamil: resolved.tamil || latin,
    telugu: resolved.telugu || latin,
    malayalam: resolved.malayalam || latin
  };
}

function fontForSegment(segment: string, fonts: RegisteredFontSet): string {
  if (/[\u0900-\u097F]/.test(segment)) return fonts.deva;
  if (/[\u0B80-\u0BFF]/.test(segment)) return fonts.tamil;
  if (/[\u0C00-\u0C7F]/.test(segment)) return fonts.telugu;
  if (/[\u0C80-\u0CFF]/.test(segment)) return fonts.kannada;
  if (/[\u0D00-\u0D7F]/.test(segment)) return fonts.malayalam;
  return fonts.latin;
}

/**
 * Splits mixed Unicode lines into script runs so Devanagari, Kannada, Tamil, Telugu,
 * Malayalam, and Latin text render with the matching embedded Noto font (zero tofu boxes).
 */
function writeMixedLine(
  doc: PDFKit.PDFDocument,
  text: string,
  fonts: RegisteredFontSet,
  options: PDFKit.Mixins.TextOptions = {}
): void {
  const safe = text || '';
  const runs =
    safe.match(
      /[\u0900-\u097F]+|[\u0B80-\u0BFF]+|[\u0C00-\u0C7F]+|[\u0C80-\u0CFF]+|[\u0D00-\u0D7F]+|[^\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]+/g
    ) || [''];

  if (runs.length === 1) {
    doc.font(fontForSegment(runs[0], fonts)).text(runs[0], options);
    return;
  }

  runs.forEach((run, idx) => {
    const isLast = idx === runs.length - 1;
    doc.font(fontForSegment(run, fonts)).text(run, {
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
  lang?: string;
}): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const bufferPromise = collectPdfBuffer(doc);
  const fonts = registerFonts(doc);
  const s = getExportStrings(params.lang);

  const scopeTitle = params.view === 'confirmed' ? s.scopeConfirmed : s.scopeAll;

  doc.fontSize(17);
  writeMixedLine(doc, s.registerTitle, fonts);
  doc.fontSize(10).fillColor('#b91c1c');
  writeMixedLine(doc, `${s.scopeLabelPrefix}: ${scopeTitle}`, fonts);
  doc.fillColor('#475569').fontSize(9);
  writeMixedLine(
    doc,
    `${s.generatedLabel}: ${params.generatedAtIso} · ${s.recordsCountLabel}: ${params.records.length}${params.workerName ? ` · ${s.workerLabel}: ${params.workerName}` : ''}`,
    fonts
  );
  writeMixedLine(doc, s.disclaimer, fonts);
  doc.moveDown(0.8);
  doc.fillColor('#0f172a');

  if (params.records.length === 0) {
    doc.fontSize(11);
    writeMixedLine(doc, s.emptyRegister, fonts);
    doc.end();
    return bufferPromise;
  }

  params.records.forEach((r, idx) => {
    if (doc.y > 720) doc.addPage();
    const localizedStatus = s.statuses[r.status] || r.status;
    const statusLabel =
      r.status === 'confirmed' ? s.statusConfirmed : `${s.statusUnconfirmedPrefix} (${localizedStatus})`;
    const name = r.fields.name?.value || `${s.unnamedEntry} ${idx + 1}`;
    const rawType = r.fields.beneficiaryType?.value || 'unspecified';
    const bType = s.beneficiaryTypes[rawType] || rawType.replace('_', ' ');
    const place = r.fields.place?.value || s.notSpecified;
    const detail = r.fields.gestation?.value.raw || r.fields.age?.value.raw || s.pending;
    const syms = r.fields.symptoms.map((sym) => sym.value).join(', ') || s.noneRecorded;
    const fu = r.fields.followUp?.value.text || s.none;
    const flags = r.dangerFlags
      .map((f) => `${f.title} (${f.acknowledged ? s.anmInformed : s.reviewRequired})`)
      .join(', ');

    doc.fontSize(11).fillColor('#111827');
    writeMixedLine(doc, `${idx + 1}. ${name}  [${statusLabel}]`, fonts);
    doc.fontSize(9).fillColor('#334155');
    writeMixedLine(doc, `   ${s.typeLabel}: ${bType} | ${s.detailLabel}: ${detail} | ${s.locationLabel}: ${place}`, fonts);
    writeMixedLine(doc, `   ${s.symptomsLabel}: ${syms} | ${s.followUpLabel}: ${fu}`, fonts);
    if (flags) {
      doc.fillColor('#b91c1c');
      writeMixedLine(doc, `   ${s.observationsLabel}: ${flags}`, fonts);
      doc.fillColor('#334155');
    }
    if (r.segmentTranscript) {
      doc.fillColor('#64748b').fontSize(8);
      writeMixedLine(doc, `   ${s.evidenceLabel}: "${r.segmentTranscript.slice(0, 220)}"`, fonts);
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
  lang?: string;
}): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const bufferPromise = collectPdfBuffer(doc);
  const fonts = registerFonts(doc);
  const s = getExportStrings(params.lang);

  doc.fontSize(17).fillColor('#111827');
  writeMixedLine(doc, `${s.hisaabTitlePrefix} (${params.date})`, fonts);
  doc.fontSize(9).fillColor('#475569');
  writeMixedLine(
    doc,
    params.hideNames ? s.privacyRedactedNote : s.privacyFullNote,
    fonts
  );
  doc.moveDown(0.6);

  doc.fontSize(10).fillColor('#0f172a');
  writeMixedLine(
    doc,
    `${s.visitsMentionedLabel}: ${params.visitsMentioned} | ${s.savedEntriesLabel}: ${params.totalVisitEntries} | ${s.confirmedLabel}: ${params.confirmedCount} | ${s.awaitingReviewLabel}: ${params.awaitingReviewCount} | ${s.incompleteDraftsLabel}: ${params.incompleteCount} | ${s.pendingFollowUpsLabel}: ${params.pendingFollowUpsCount}`,
    fonts
  );
  doc.moveDown(0.5);

  doc.fontSize(10).fillColor('#1e293b');
  writeMixedLine(doc, params.summaryText, fonts);
  doc.moveDown(0.7);

  doc.fontSize(11).fillColor('#111827');
  writeMixedLine(doc, s.visitBreakdownTitle, fonts);
  doc.moveDown(0.3);

  if (params.beneficiarySummaries.length === 0) {
    doc.fontSize(9).fillColor('#475569');
    writeMixedLine(doc, s.noHisaabVisits, fonts);
  } else {
    params.beneficiarySummaries.forEach((b, idx) => {
      if (doc.y > 730) doc.addPage();
      const label = params.hideNames ? `${s.redactedBeneficiaryPrefix} #${idx + 1}` : b.name;
      const localizedStatus = s.statuses[b.status] || b.status;
      doc.fontSize(9.5).fillColor('#111827');
      writeMixedLine(doc, `• ${label} [${localizedStatus}]`, fonts);
      doc.fontSize(8.5).fillColor('#475569');
      writeMixedLine(doc, `  ${b.summary}`, fonts);
      doc.moveDown(0.25);
    });
  }

  doc.end();
  return bufferPromise;
}
