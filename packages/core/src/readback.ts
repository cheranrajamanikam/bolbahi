/**
 * Number and field readback formatting for speech synthesis and display.
 * Generates spoken-friendly Hindi/English phrases ("14 din, chaudah din").
 */

import { BeneficiaryRecord } from './types.js';
import { formatNumberWithSpokenHindi } from './numbers.js';

export function formatRecordForReadback(record: BeneficiaryRecord): string {
  const parts: string[] = [];

  const name = record.fields.name?.value || 'Naam anjaana hai';
  parts.push(`Laabharthi: ${name}`);

  if (record.fields.beneficiaryType) {
    const typeMap = {
      pregnant_woman: 'Garbhwati mahila',
      newborn: 'Navjaat shishu',
      child: 'Bachha'
    };
    parts.push(`Prakar: ${typeMap[record.fields.beneficiaryType.value] || record.fields.beneficiaryType.value}`);
  }

  if (record.fields.gestation) {
    const g = record.fields.gestation.value;
    const unitHindi = g.unit === 'months' ? 'mahine' : 'hafte';
    const spokenNum = formatNumberWithSpokenHindi(g.value, unitHindi);
    parts.push(`Garbhavastha: ${spokenNum}`);
  }

  if (record.fields.age) {
    const a = record.fields.age.value;
    const unitHindiMap = {
      days: 'din',
      weeks: 'hafte',
      months: 'mahine',
      years: 'saal'
    };
    const unitHindi = unitHindiMap[a.unit] || a.unit;
    const spokenNum = formatNumberWithSpokenHindi(a.value, unitHindi);
    parts.push(`Umar: ${spokenNum}`);
  }

  if (record.fields.symptoms.length > 0) {
    const syms = record.fields.symptoms.map(s => s.value).join(', ');
    parts.push(`Lakshan darj: ${syms}`);
  }

  if (record.dangerFlags.length > 0) {
    const flagNames = record.dangerFlags.map(f => f.title).join(', ');
    parts.push(`Khatre ke nishan: ${flagNames}`);
  }

  return parts.join('. ') + '.';
}
