/**
 * Reconciliation engine:
 * Compares visits mentioned ("teen ghar gaye", "visited 4 houses", etc.)
 * against records found, confirmed, and incomplete.
 * Issues clear warnings if counts do not match.
 */

import { BeneficiaryRecord, Reconciliation } from './types.js';
import { parseNumberWordOrDigit } from './numbers.js';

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

  if (visitsMentioned !== undefined && visitsMentioned > 0) {
    if (visitsMentioned !== recordsFound) {
      matches = false;
      warning = `Visited ${visitsMentioned} houses mentioned, but ${recordsFound} beneficiary records were extracted.`;
    }
  }

  return {
    visitsMentioned,
    recordsFound,
    recordsConfirmed,
    recordsIncomplete,
    matches,
    warning
  };
}
