const MINUTES_PER_VISIT_KEY = 'bolbahi_minutes_per_visit';
export const DEFAULT_MINUTES_PER_VISIT = 6;

export function clampMinutesPerVisit(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_MINUTES_PER_VISIT;
  return Math.min(60, Math.max(1, Math.round(val)));
}

export function getMinutesPerVisitConfig(): number {
  if (typeof localStorage === 'undefined') return DEFAULT_MINUTES_PER_VISIT;
  const raw = Number(localStorage.getItem(MINUTES_PER_VISIT_KEY));
  return raw > 0 ? clampMinutesPerVisit(raw) : DEFAULT_MINUTES_PER_VISIT;
}

export function setMinutesPerVisitConfig(minutes: number): number {
  const clamped = clampMinutesPerVisit(minutes);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(MINUTES_PER_VISIT_KEY, String(clamped));
  }
  return clamped;
}

export function computeEstimatedMinutesSaved(visitCount: number, minutesPerVisit = getMinutesPerVisitConfig()): number {
  const safeCount = Math.max(0, Math.floor(visitCount || 0));
  return safeCount * clampMinutesPerVisit(minutesPerVisit);
}

export function buildShareableHisaabText(
  hisaab: {
    date: string;
    visitsMentioned?: number;
    totalVisitEntries: number;
    uniqueBeneficiariesCount: number;
    confirmedCount: number;
    incompleteCount: number;
    awaitingReviewCount: number;
    pendingFollowUps: Array<unknown>;
    beneficiarySummaries?: Array<{ name: string; status: string; summary: string }>;
  },
  hideNames: boolean
): string {
  const header = `BolBahi — Aaj Ka Hisaab (${hisaab.date})`;
  const counts = `Visits mentioned: ${hisaab.visitsMentioned ?? hisaab.totalVisitEntries} | Saved entries: ${hisaab.totalVisitEntries} | Confirmed: ${hisaab.confirmedCount} | Awaiting review: ${hisaab.awaitingReviewCount} | Incomplete drafts: ${hisaab.incompleteCount} | Pending follow-ups: ${hisaab.pendingFollowUps.length}`;
  if (hideNames) {
    return `${header}\n${counts}\n[Beneficiary names hidden for privacy]`;
  }
  const lines = (hisaab.beneficiarySummaries || []).slice(0, 12).map(
    (b, idx) => `${idx + 1}. ${b.name} (${b.status}): ${b.summary}`
  );
  return lines.length > 0 ? `${header}\n${counts}\n\n${lines.join('\n')}` : `${header}\n${counts}`;
}
