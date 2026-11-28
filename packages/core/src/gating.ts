/**
 * Confirmation gating:
 * A record can only be confirmed by explicit user action and ONLY if there are NO blocking issues.
 * Returns confirmation status or an array of blocking reasons.
 */

import { BeneficiaryRecord, RecordIssue } from './types.js';
import { detectRecordIssues } from './issues.js';

export interface ConfirmationResult {
  success: boolean;
  record?: BeneficiaryRecord;
  blockingReasons?: string[];
  issues?: RecordIssue[];
}

export function confirmRecord(
  record: BeneficiaryRecord,
  allSessionRecords: BeneficiaryRecord[] = []
): ConfirmationResult {
  // Re-evaluate issues
  const currentIssues = detectRecordIssues(record, allSessionRecords);
  record.issues = currentIssues;

  const blockingIssues = currentIssues.filter(i => i.severity === 'blocking');

  if (blockingIssues.length > 0) {
    return {
      success: false,
      blockingReasons: blockingIssues.map(i => `${i.field}: ${i.message}`),
      issues: currentIssues
    };
  }

  record.status = 'confirmed';
  record.confirmedAt = new Date().toISOString();

  return {
    success: true,
    record,
    issues: currentIssues
  };
}
