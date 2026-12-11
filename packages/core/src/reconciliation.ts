/**
 * Fieldwork Integrity & Reconciliation Engine:
 * - Compares visits mentioned ("teen ghar gaye", "visited 4 houses", etc.) against records found.
 * - Detects duplicates, unresolved visits, contradictions, and ungrounded fields.
 * - Classifies every field as Explicit / Uncertain / Missing / Conflicting / Human-confirmed.
 * - Never invents beneficiaries or fills values to make reconciliation look complete.
 */

import {
  BeneficiaryRecord,
  ContradictionItem,
  FieldEvidence,
  FieldIntegrityEntry,
  FieldIntegrityStatus,
  Reconciliation
} from './types.js';
import { parseNumberWordOrDigit } from './numbers.js';
import { formatFriendlyIssue } from './issues.js';

export function detectVisitsMentionedInTranscript(transcript: string): number | undefined {
  const m = transcript.match(/(\d+|ek|do|teen|chaar|char|paanch|chhe|che|saat|aath|nau|das)\s*(ghar|gharon|house|houses|visits|patients|cases|laabharthi)\s*(gaye|dekhe|kiya|visit|ki|pahunche)?/i);
  if (m) {
    const num = parseNumberWordOrDigit(m[1]);
    if (num !== null && num > 0 && num <= 20) {
      return num;
    }
  }
  return undefined;
}

function hasVerbatimEvidence(segmentTranscript: string, ev?: FieldEvidence<any>): boolean {
  if (!ev || !ev.quote) return false;
  const q = ev.quote.trim().toLowerCase();
  if (!q) return false;
  return segmentTranscript.toLowerCase().includes(q);
}

function classifyPresentField(
  record: BeneficiaryRecord,
  fieldKey: string,
  label: string,
  valueDisplay: string,
  ev: FieldEvidence<any>,
  contradictionReason?: string
): FieldIntegrityEntry {
  const wasHumanEdited = record.corrections.some((c) => c.field === fieldKey);
  const isConfirmed = record.status === 'confirmed' || wasHumanEdited;
  const grounded = hasVerbatimEvidence(record.segmentTranscript || '', ev);

  let status: FieldIntegrityStatus;
  let confirmationRequired = false;
  let reason: string | undefined;

  if (contradictionReason || ev.provenance === 'conflicting') {
    status = 'Conflicting';
    confirmationRequired = true;
    reason = contradictionReason || 'Conflicting value detected in transcript.';
  } else if (isConfirmed) {
    status = 'Human-confirmed';
    confirmationRequired = false;
  } else if (ev.provenance === 'ai_interpreted' || ev.certainty === 'uncertain' || !grounded) {
    status = 'Uncertain';
    confirmationRequired = true;
    reason = grounded ? 'Interpreted by AI — please verify.' : 'No exact verbatim match in segment — verify with worker.';
  } else {
    status = 'Explicit';
    confirmationRequired = false;
  }

  return {
    field: fieldKey,
    label,
    valueDisplay,
    status,
    quote: ev.quote,
    offsets: ev.offsets,
    confirmationRequired,
    reason
  };
}

export function classifyRecordFieldIntegrity(record: BeneficiaryRecord): FieldIntegrityEntry[] {
  const entries: FieldIntegrityEntry[] = [];
  const conflictByField = new Map<string, string>();
  for (const iss of record.issues || []) {
    if (iss.code === 'CONFLICTING_FIELDS' || iss.code === 'IMPLAUSIBLE_GESTATION' || iss.code === 'IMPLAUSIBLE_AGE') {
      conflictByField.set(iss.field, iss.message);
    }
  }

  // 1. Name
  if (record.fields.name?.value) {
    entries.push(
      classifyPresentField(record, 'name', 'Beneficiary Name', record.fields.name.value, record.fields.name, conflictByField.get('name'))
    );
  } else {
    entries.push({
      field: 'name',
      label: 'Beneficiary Name',
      valueDisplay: 'Not provided by worker',
      status: 'Missing',
      confirmationRequired: true,
      reason: 'Mandatory field missing.'
    });
  }

  // 2. Beneficiary Type
  if (record.fields.beneficiaryType?.value) {
    entries.push(
      classifyPresentField(
        record,
        'beneficiaryType',
        'Beneficiary Type',
        record.fields.beneficiaryType.value.replace('_', ' '),
        record.fields.beneficiaryType,
        conflictByField.get('beneficiaryType')
      )
    );
  } else {
    entries.push({
      field: 'beneficiaryType',
      label: 'Beneficiary Type',
      valueDisplay: 'Not provided by worker',
      status: 'Missing',
      confirmationRequired: true,
      reason: 'Mandatory field missing.'
    });
  }

  // 3. Gestation (if pregnant_woman or recorded)
  const bType = record.fields.beneficiaryType?.value;
  if (record.fields.gestation) {
    entries.push(
      classifyPresentField(
        record,
        'gestation',
        'Gestation',
        record.fields.gestation.value.raw,
        record.fields.gestation,
        conflictByField.get('gestation')
      )
    );
  } else if (bType === 'pregnant_woman') {
    entries.push({
      field: 'gestation',
      label: 'Gestation',
      valueDisplay: 'Not provided by worker',
      status: 'Missing',
      confirmationRequired: true,
      reason: 'Required for pregnant woman.'
    });
  }

  // 4. Age (if newborn/child or recorded)
  if (record.fields.age) {
    entries.push(
      classifyPresentField(
        record,
        'age',
        'Age',
        record.fields.age.value.raw,
        record.fields.age,
        conflictByField.get('age')
      )
    );
  } else if (bType === 'newborn' || bType === 'child') {
    entries.push({
      field: 'age',
      label: 'Age',
      valueDisplay: 'Not provided by worker',
      status: 'Missing',
      confirmationRequired: true,
      reason: `Required for ${bType}.`
    });
  }

  // 5. Location / Village
  if (record.fields.place?.value) {
    entries.push(
      classifyPresentField(record, 'place', 'Village / Location', record.fields.place.value, record.fields.place, conflictByField.get('place'))
    );
  } else {
    entries.push({
      field: 'place',
      label: 'Village / Location',
      valueDisplay: 'Not provided by worker',
      status: 'Missing',
      confirmationRequired: true,
      reason: 'Location helps disambiguate beneficiaries.'
    });
  }

  // 6. Follow-up (optional, include if present)
  if (record.fields.followUp) {
    entries.push(
      classifyPresentField(
        record,
        'followUp',
        'Follow-Up',
        record.fields.followUp.value.text,
        record.fields.followUp
      )
    );
  }

  return entries;
}

export function reconcileSession(
  records: BeneficiaryRecord[],
  visitsMentioned?: number
): Reconciliation {
  const recordsFound = records.length;
  const recordsConfirmed = records.filter(r => r.status === 'confirmed').length;
  const recordsIncomplete = records.filter(r =>
    r.status !== 'confirmed' && (
      r.status === 'incomplete' ||
      r.status === 'captured' ||
      r.status === 'draft' ||
      r.issues.some(i => i.severity === 'blocking')
    )
  ).length;

  let matches = true;
  let warning: string | undefined;
  const unresolvedVisitsCount =
    visitsMentioned !== undefined && visitsMentioned > recordsFound
      ? visitsMentioned - recordsFound
      : 0;

  if (visitsMentioned !== undefined && visitsMentioned > 0) {
    if (visitsMentioned !== recordsFound) {
      matches = false;
      warning = `Visited ${visitsMentioned} houses mentioned, but ${recordsFound} beneficiary records were extracted.`;
    }
  }

  // Duplicate detection within session (same normalized name + type)
  const seenKeys = new Map<string, string>();
  const duplicateRecordIds: string[] = [];
  for (const r of records) {
    const n = r.fields.name?.value?.trim().toLowerCase();
    const t = r.fields.beneficiaryType?.value || 'any';
    if (n) {
      const k = `${n}::${t}`;
      if (seenKeys.has(k)) {
        duplicateRecordIds.push(r.id);
      } else {
        seenKeys.set(k, r.id);
      }
    }
  }

  // Contradictions, ungrounded fields, missing required fields & targeted follow-ups
  const contradictions: ContradictionItem[] = [];
  let ungroundedFieldsCount = 0;
  let missingRequiredFieldsCount = 0;
  const targetedFollowUps: string[] = [];

  for (const r of records) {
    const integrity = classifyRecordFieldIntegrity(r);
    for (const entry of integrity) {
      if (entry.status === 'Conflicting') {
        contradictions.push({ recordId: r.id, field: entry.field, message: entry.reason || 'Conflicting field' });
      } else if (entry.status === 'Uncertain') {
        ungroundedFieldsCount++;
      } else if (entry.status === 'Missing' && ['name', 'beneficiaryType', 'gestation', 'age'].includes(entry.field)) {
        missingRequiredFieldsCount++;
      }
    }
    const label = r.fields.name?.value || 'Unnamed entry';
    for (const iss of r.issues || []) {
      const msg = `${label}: ${formatFriendlyIssue(iss)}`;
      if (!targetedFollowUps.includes(msg)) targetedFollowUps.push(msg);
    }
  }

  return {
    visitsMentioned,
    recordsFound,
    recordsConfirmed,
    recordsIncomplete,
    matches,
    warning,
    unresolvedVisitsCount,
    duplicateRecordIds,
    contradictions,
    ungroundedFieldsCount,
    missingRequiredFieldsCount,
    targetedFollowUps
  };
}
