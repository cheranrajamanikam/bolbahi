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
