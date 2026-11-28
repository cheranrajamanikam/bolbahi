/**
 * Correction engine: applies spoken or typed corrections to a record.
 * Supports patterns like:
 * - "nahi, Savita, Sunita nahi" -> replaces Sunita with Savita
 * - "naam Sunita nahi Savita hai"
 * - "umar 14 din hai", "age is 14 days"
 * - "gestation 7 mahine hai"
 *
 * Maintains full audit trail with undo support.
 */

import { BeneficiaryRecord, Correction } from './types.js';
import { parseNumberWordOrDigit } from './numbers.js';

export function applyCorrection(
  record: BeneficiaryRecord,
  correctionText: string,
  method: 'voice' | 'text' = 'voice'
): { updatedRecord: BeneficiaryRecord; correction: Correction } {
  const text = correctionText.trim();
  let field = 'unknown';
  let oldValue: any = null;
  let newValue: any = null;

  // 1. Name correction pattern:
  // "nahi, Savita, Sunita nahi", "Sunita nahi Savita", "naam Savita hai"
  const nameNegMatch = text.match(/(?:nahi\s*,?\s*)?([A-Za-z\u0900-\u097F]+)(?:,\s*|\s+)(?:nahi\s*,?\s*)?([A-Za-z\u0900-\u097F]+)\s+nahi/i);
  const nameDirectMatch = text.match(/(?:naam|name)\s+(?:hai\s+)?([A-Za-z\u0900-\u097F]+)/i);

  if (nameNegMatch) {
    field = 'name';
    oldValue = record.fields.name?.value || null;
    const candidate1 = nameNegMatch[1];
    const candidate2 = nameNegMatch[2];
    // In "Savita, Sunita nahi", candidate1 is the correct one, candidate2 is negated
    const targetName = candidate1.toLowerCase() === (oldValue || '').toLowerCase() ? candidate2 : candidate1;
    newValue = targetName.charAt(0).toUpperCase() + targetName.slice(1).toLowerCase();

    record.fields.name = {
      value: newValue,
      offsets: record.fields.name?.offsets || [0, 0],
      quote: text,
      certainty: 'explicit'
    };
  } else if (nameDirectMatch) {
    field = 'name';
    oldValue = record.fields.name?.value || null;
    const raw = nameDirectMatch[1];
    newValue = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();

    record.fields.name = {
      value: newValue,
      offsets: record.fields.name?.offsets || [0, 0],
      quote: text,
      certainty: 'explicit'
    };
  }

  // 2. Age correction: "umar 14 din hai", "age 14 days", "14 din umar hai"
  const ageMatch = text.match(/(?:umar|age)\s*(?:hai\s*)?(\d+|ek|do|teen|chaar|paanch|chhe|saat|chaudah|pandrah)\s*(din|hafte|mahine|saal|days|weeks|months|years)?/i);
  if (ageMatch) {
    field = 'age';
    oldValue = record.fields.age?.value || null;
    const num = parseNumberWordOrDigit(ageMatch[1]) || 1;
    const rawUnit = (ageMatch[2] || 'din').toLowerCase();
    let unit: 'days' | 'weeks' | 'months' | 'years' = 'days';
    if (rawUnit.startsWith('d')) unit = 'days';
    else if (rawUnit.startsWith('h') || rawUnit.startsWith('w')) unit = 'weeks';
    else if (rawUnit.startsWith('m')) unit = 'months';
    else if (rawUnit.startsWith('s') || rawUnit.startsWith('y')) unit = 'years';

    newValue = { value: num, unit, raw: `${num} ${unit}` };
    record.fields.age = {
      value: newValue,
      offsets: record.fields.age?.offsets || [0, 0],
      quote: text,
      certainty: 'explicit'
    };
  }

  // 3. Gestation correction: "gestation 7 mahine", "garbh 7 mahine", "28 hafte"
  const gestMatch = text.match(/(?:gestation|garbh|garbhavastha)\s*(?:hai\s*)?(\d+|ek|do|teen|chaar|paanch|chhe|saat|aath)\s*(mahine|hafte|months|weeks)?/i);
  if (gestMatch) {
    field = 'gestation';
    oldValue = record.fields.gestation?.value || null;
    const num = parseNumberWordOrDigit(gestMatch[1]) || 1;
    const rawUnit = (gestMatch[2] || 'mahine').toLowerCase();
    const unit: 'weeks' | 'months' = rawUnit.startsWith('h') || rawUnit.startsWith('w') ? 'weeks' : 'months';

    newValue = { value: num, unit, raw: `${num} ${unit}` };
    record.fields.gestation = {
      value: newValue,
      offsets: record.fields.gestation?.offsets || [0, 0],
      quote: text,
      certainty: 'explicit'
    };
  }

  const correction: Correction = {
    id: `corr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    field,
    oldValue,
    newValue,
    method,
    quote: text,
    timestamp: new Date().toISOString()
  };

  record.corrections.push(correction);
  return { updatedRecord: record, correction };
}

export function undoLastCorrection(record: BeneficiaryRecord): BeneficiaryRecord {
  if (record.corrections.length === 0) {
    return record;
  }

  const last = record.corrections.pop()!;
  const field = last.field as keyof BeneficiaryRecord['fields'];

  if (field === 'name') {
    if (last.oldValue) {
      record.fields.name = {
        value: last.oldValue,
        offsets: record.fields.name?.offsets || [0, 0],
        quote: record.fields.name?.quote || '',
        certainty: 'explicit'
      };
    } else {
      delete record.fields.name;
    }
  } else if (field === 'age') {
    if (last.oldValue) {
      record.fields.age = {
        value: last.oldValue,
        offsets: record.fields.age?.offsets || [0, 0],
        quote: record.fields.age?.quote || '',
        certainty: 'explicit'
      };
    } else {
      delete record.fields.age;
    }
  } else if (field === 'gestation') {
    if (last.oldValue) {
      record.fields.gestation = {
        value: last.oldValue,
        offsets: record.fields.gestation?.offsets || [0, 0],
        quote: record.fields.gestation?.quote || '',
        certainty: 'explicit'
      };
    } else {
      delete record.fields.gestation;
    }
  }

  return record;
}
