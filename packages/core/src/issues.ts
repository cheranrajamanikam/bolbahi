/**
 * Issue detection: identifies missing mandatory fields, implausible values,
 * pronoun-only references, and similar names across records.
 * Issues are categorized as 'blocking' (prevents confirmation) or 'warning'.
 */

import { BeneficiaryRecord, RecordIssue } from './types.js';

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

  // 4. Similar names check across other records in the session
  if (record.fields.name && allSessionRecords.length > 1) {
    const currentName = record.fields.name.value.toLowerCase().trim();
    for (const other of allSessionRecords) {
      if (other.id !== record.id && other.fields.name) {
        const otherName = other.fields.name.value.toLowerCase().trim();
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
