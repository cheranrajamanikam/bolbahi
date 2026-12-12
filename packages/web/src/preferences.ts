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

export type RoleTemplateId = 'ASHA' | 'ANM' | 'Anganwadi';

export interface RoleTemplateField {
  key: 'name' | 'beneficiaryType' | 'place' | 'gestation' | 'age' | 'symptoms' | 'vaccinationsGiven' | 'vaccinationsPlanned' | 'serviceProvided' | 'medicineOrSupplement' | 'followUp';
  label: string;
}

export interface RoleTemplateConfig {
  id: RoleTemplateId;
  title: string;
  description: string;
  trackedFields: RoleTemplateField[];
}

export const ROLE_TEMPLATES: Record<RoleTemplateId, RoleTemplateConfig> = {
  ASHA: {
    id: 'ASHA',
    title: 'ASHA Home Visits (Default)',
    description: 'Home visits, maternal pregnancy gestation, newborn checks, symptoms, and follow-ups.',
    trackedFields: [
      { key: 'name', label: 'Beneficiary Name' },
      { key: 'beneficiaryType', label: 'Beneficiary Type' },
      { key: 'place', label: 'Village / Place' },
      { key: 'gestation', label: 'Gestation' },
      { key: 'age', label: 'Child / Newborn Age' },
      { key: 'symptoms', label: 'Symptoms' },
      { key: 'serviceProvided', label: 'Service Provided' },
      { key: 'followUp', label: 'Follow-Up' }
    ]
  },
  ANM: {
    id: 'ANM',
    title: 'ANM Immunization & ANC Clinic',
    description: 'Immunizations given & planned, ANC gestation, medicines/supplements (IFA/ORS), and follow-ups.',
    trackedFields: [
      { key: 'name', label: 'Beneficiary Name' },
      { key: 'beneficiaryType', label: 'Beneficiary Type' },
      { key: 'gestation', label: 'Gestation (ANC)' },
      { key: 'vaccinationsGiven', label: 'Vaccinations Given' },
      { key: 'vaccinationsPlanned', label: 'Vaccinations Planned' },
      { key: 'medicineOrSupplement', label: 'Medicines / Supplements' },
      { key: 'followUp', label: 'Follow-Up' }
    ]
  },
  Anganwadi: {
    id: 'Anganwadi',
    title: 'Anganwadi Child & Nutrition',
    description: 'Child age tracking, nutrition/services provided, supplements, immunizations, and village.',
    trackedFields: [
      { key: 'name', label: 'Beneficiary Name' },
      { key: 'age', label: 'Child Age' },
      { key: 'place', label: 'Anganwadi / Village' },
      { key: 'serviceProvided', label: 'Nutrition / Service' },
      { key: 'medicineOrSupplement', label: 'Supplements' },
      { key: 'vaccinationsGiven', label: 'Immunizations' },
      { key: 'followUp', label: 'Follow-Up' }
    ]
  }
};

const ROLE_TEMPLATE_KEY = 'bolbahi_role_template';

export function getRoleTemplateConfig(): RoleTemplateId {
  if (typeof localStorage === 'undefined') return 'ASHA';
  const val = localStorage.getItem(ROLE_TEMPLATE_KEY);
  if (val === 'ANM' || val === 'Anganwadi' || val === 'ASHA') return val;
  return 'ASHA';
}

export function setRoleTemplateConfig(role: RoleTemplateId): RoleTemplateId {
  const safe: RoleTemplateId = role === 'ANM' || role === 'Anganwadi' ? role : 'ASHA';
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(ROLE_TEMPLATE_KEY, safe);
  }
  return safe;
}

const BIG_BUTTON_MODE_KEY = 'bolbahi_big_button_mode';

export function getBigButtonModeConfig(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(BIG_BUTTON_MODE_KEY) === 'true';
}

export function setBigButtonModeConfig(enabled: boolean): boolean {
  const val = Boolean(enabled);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(BIG_BUTTON_MODE_KEY, val ? 'true' : 'false');
  }
  if (typeof document !== 'undefined') {
    if (val) document.documentElement.setAttribute('data-low-text', 'true');
    else document.documentElement.removeAttribute('data-low-text');
  }
  return val;
}
