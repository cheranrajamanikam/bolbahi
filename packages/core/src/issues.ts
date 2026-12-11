/**
 * Issue detection: identifies missing mandatory fields, implausible values,
 * pronoun-only references, and similar names across records.
 * Issues are categorized as 'blocking' (prevents confirmation) or 'warning'.
 */

import { BeneficiaryRecord, RecordIssue, RecordStatus } from './types.js';

/**
 * Compute lifecycle status for a record without overwriting 'confirmed'.
 */
export function computeRecordLifecycleStatus(record: BeneficiaryRecord): RecordStatus {
  if (record.status === 'confirmed') return 'confirmed';
  const blocking = record.issues.some(i => i.severity === 'blocking');
  const warnings = record.issues.some(i => i.severity === 'warning');
  const hasAnyField = Boolean(
    record.fields.name ||
    record.fields.beneficiaryType ||
    record.fields.age ||
    record.fields.gestation ||
    record.fields.symptoms.length > 0 ||
    record.fields.followUp ||
    record.fields.place
  );
  if (!hasAnyField) return 'captured';
  if (blocking) return 'incomplete';
  if (warnings || record.dangerFlags.some(f => !f.acknowledged)) return 'awaiting_review';
  return 'ready_for_confirmation';
}

/**
 * Plain-language missing/issue prompt for ASHA/ANM/Anganwadi workers.
 */
export function formatFriendlyIssue(issue: RecordIssue): string {
  switch (issue.code) {
    case 'MISSING_NAME':
      return 'Beneficiary name has not been added yet.';
    case 'PRONOUN_ONLY':
      return 'A pronoun was used instead of the beneficiary’s name. Please add their name.';
    case 'MISSING_TYPE':
      return 'Please select whether this visit was for a pregnant woman, newborn, or child.';
    case 'MISSING_AGE_OR_GESTATION':
      return issue.field === 'gestation'
        ? 'Pregnancy month or week has not been added yet.'
        : 'Age has not been added yet.';
    case 'MISSING_LOCATION':
      return 'Village name is missing. Would you like to add it now?';
    case 'IMPLAUSIBLE_GESTATION':
      return 'The pregnancy duration looks unusually high. Please double-check the months or weeks.';
    case 'IMPLAUSIBLE_AGE':
      return 'The age is over 28 days — please check if this should be recorded as a child.';
    case 'SIMILAR_NAME':
      return issue.message;
    case 'CONFLICTING_FIELDS':
    case 'DUPLICATE_ENTRY':
      return issue.message;
    default:
      return issue.message;
  }
}

export function detectRecordIssues(
  record: BeneficiaryRecord,
  allSessionRecords: BeneficiaryRecord[] = []
): RecordIssue[] {
  const issues: RecordIssue[] = [];

  // 1. Mandatory Name check
  if (!record.fields.name || !record.fields.name.value.trim()) {
    issues.push({
      code: 'MISSING_NAME',
      severity: 'blocking',
      field: 'name',
      message: 'Beneficiary name is missing. Please provide the name.'
    });
  } else {
    // Check if name is purely a pronoun
    const lowerName = record.fields.name.value.toLowerCase().trim();
    if (['uske', 'unke', 'inke', 'iski', 'unki', 'she', 'her', 'patient'].includes(lowerName)) {
      issues.push({
        code: 'PRONOUN_ONLY',
        severity: 'blocking',
        field: 'name',
        message: 'Name is a pronoun only. Please specify the actual beneficiary name.'
      });
    }
  }

  // 2. Mandatory Beneficiary Type check
  if (!record.fields.beneficiaryType) {
    issues.push({
      code: 'MISSING_TYPE',
      severity: 'blocking',
      field: 'beneficiaryType',
      message: 'Beneficiary type (Pregnant Woman, Newborn, or Child) is missing.'
    });
  }

  // 3. Mandatory Age / Gestation check depending on type
  if (record.fields.beneficiaryType) {
    const type = record.fields.beneficiaryType.value;
    if (type === 'pregnant_woman') {
      if (!record.fields.gestation) {
        issues.push({
          code: 'MISSING_AGE_OR_GESTATION',
          severity: 'blocking',
          field: 'gestation',
          message: 'Gestation period (weeks or months) is required for pregnant women.'
        });
      } else {
        // Implausible gestation check: > 10 months or > 44 weeks
        const g = record.fields.gestation.value;
        if ((g.unit === 'months' && g.value > 10) || (g.unit === 'weeks' && g.value > 44)) {
          issues.push({
            code: 'IMPLAUSIBLE_GESTATION',
            severity: 'blocking',
            field: 'gestation',
            message: `Implausible gestation period: ${g.value} ${g.unit}. Maximum normal is 10 months / 42 weeks.`
          });
        }
      }
    } else if (type === 'newborn') {
      if (!record.fields.age) {
        issues.push({
          code: 'MISSING_AGE_OR_GESTATION',
          severity: 'blocking',
          field: 'age',
          message: 'Age (in days) is required for newborn records.'
        });
      } else {
        // Newborn age check: if > 28 days or > 1 month, should be categorized as Child
        const a = record.fields.age.value;
        if ((a.unit === 'days' && a.value > 28) || (a.unit === 'months' && a.value > 1) || a.unit === 'years') {
          issues.push({
            code: 'IMPLAUSIBLE_AGE',
            severity: 'warning',
            field: 'age',
            message: `Age of ${a.value} ${a.unit} exceeds typical newborn window (28 days). Verify if beneficiary is a child.`
          });
        }
      }
    } else if (type === 'child') {
      if (!record.fields.age) {
        issues.push({
          code: 'MISSING_AGE_OR_GESTATION',
          severity: 'blocking',
          field: 'age',
          message: 'Age (in months or years) is required for child records.'
        });
      }
    }
  }

  // 4. Duplicate & similar names check across other records in the session
  if (record.fields.name && allSessionRecords.length > 1) {
    const currentName = record.fields.name.value.toLowerCase().trim();
    const currentType = record.fields.beneficiaryType?.value;
    for (const other of allSessionRecords) {
      if (other.id !== record.id && other.fields.name) {
        const otherName = other.fields.name.value.toLowerCase().trim();
        if (currentName === otherName && (!currentType || !other.fields.beneficiaryType?.value || currentType === other.fields.beneficiaryType.value)) {
          issues.push({
            code: 'DUPLICATE_ENTRY',
            severity: 'warning',
            field: 'name',
            message: `Possible duplicate entry for "${record.fields.name.value}" in this session. Please verify or merge.`
          });
          break;
        }
        if (currentName !== otherName && calculateLevenshteinDistance(currentName, otherName) <= 2) {
          issues.push({
            code: 'SIMILAR_NAME',
            severity: 'warning',
            field: 'name',
            message: `Name "${record.fields.name.value}" is very similar to "${other.fields.name.value}" in another visit. Please verify.`
          });
          break;
        }
      }
    }
  }

  // 4b. Contradictory fields check (e.g. newborn/child with gestation, or pregnant_woman with infant age)
  if (record.fields.beneficiaryType?.value && record.fields.gestation) {
    const bType = record.fields.beneficiaryType.value;
    if (bType === 'newborn' || bType === 'child') {
      issues.push({
        code: 'CONFLICTING_FIELDS',
        severity: 'blocking',
        field: 'gestation',
        message: `Conflicting fields: beneficiary type is "${bType.replace('_', ' ')}" but gestation (${record.fields.gestation.value.raw}) was recorded.`
      });
    }
  }
  if (record.fields.beneficiaryType?.value === 'pregnant_woman' && record.fields.age) {
    const a = record.fields.age.value;
    if (a.unit === 'days' || a.unit === 'weeks' || a.unit === 'months' || (a.unit === 'years' && a.value < 12)) {
      issues.push({
        code: 'CONFLICTING_FIELDS',
        severity: 'blocking',
        field: 'age',
        message: `Conflicting fields: pregnant woman has age ${a.value} ${a.unit}. Check if age belongs to a child/newborn.`
      });
    }
  }

  // 5. Location / village check (non-blocking warning so partial saves & standard confirmation still work,
  // while clearly prompting the worker in Review)
  if (!record.fields.place || !record.fields.place.value.trim()) {
    issues.push({
      code: 'MISSING_LOCATION',
      severity: 'warning',
      field: 'place',
      message: 'Village name is missing. Would you like to add it now?'
    });
  }

  return issues;
}

function calculateLevenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,    // deletion
          dp[i][j - 1] + 1,    // insertion
          dp[i - 1][j - 1] + 1 // substitution
        );
      }
    }
  }

  return dp[m][n];
}
