/**
 * Day-close summary ("Aaj ka hisaab"):
 * Compiles a concise overview of records, confirmed count, open danger flags, and follow-ups due.
 * Generates spoken summary text in simple Hindi/Hinglish.
 */

import { BeneficiaryRecord, DayCloseSummary, FollowUpItem } from './types.js';
import { formatNumberWithSpokenHindi } from './numbers.js';

export function generateDayCloseSummary(
  sessionId: string,
  records: BeneficiaryRecord[],
  visitsMentioned?: number,
  processingDurationMs?: number
): DayCloseSummary {
  const totalRecords = records.length;
  const confirmedCount = records.filter(r => r.status === 'confirmed').length;

  // Gather open (unacknowledged) danger flags
  const openFlags = records.flatMap(r =>
    r.dangerFlags.filter(f => !f.acknowledged)
  );

  // Gather follow-ups
  const followUpsDue: FollowUpItem[] = [];
  for (const r of records) {
    if (r.fields.followUp) {
      followUpsDue.push({
        recordId: r.id,
        beneficiaryName: r.fields.name?.value || 'Unknown',
        note: r.fields.followUp.value.text,
        dueText: r.fields.followUp.value.relativeTime || 'Agle hafte'
      });
    }
  }

  // Generate spoken summary text
  const parts: string[] = [];
  parts.push('Aaj ka hisaab:');

  if (visitsMentioned) {
    parts.push(`Aapne ${formatNumberWithSpokenHindi(visitsMentioned, 'ghar')} ka zikr kiya tha`);
  }

  parts.push(`Kul ${formatNumberWithSpokenHindi(totalRecords, 'records')} darj huye`);
  parts.push(`${formatNumberWithSpokenHindi(confirmedCount, 'records')} confirm ho chuke hain`);

  if (openFlags.length > 0) {
    parts.push(`Dhyan dein: ${formatNumberWithSpokenHindi(openFlags.length, 'khatre ke nishan')} open hain, jinhe ANM ko suchit karna zaroori hai`);
  } else {
    parts.push('Koi open khatre ka nishan nahi hai');
  }

  if (followUpsDue.length > 0) {
    parts.push(`${formatNumberWithSpokenHindi(followUpsDue.length, 'follow-ups')} aane wale dino me due hain`);
  }

  const spokenSummaryText = parts.join('. ') + '.';

  return {
    sessionId,
    date: new Date().toISOString().split('T')[0],
    totalVisitsMentioned: visitsMentioned,
    totalRecords,
    confirmedCount,
    openFlagsCount: openFlags.length,
    openFlags,
    followUpsDue,
    processingDurationMs,
    spokenSummaryText
  };
}
