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

/**
 * Extract structured name correction candidates ("Savita, not Sunita", "name is Savita not Sunita", "nahi Savita, Sunita nahi").
 */
export function extractCorrectionNames(text: string): { newName?: string; oldName?: string } {
  const clean = text.trim();

  // English: "her name is Savita, not Sunita" / "name is Savita not Sunita" / "Savita, not Sunita" / "Savita not Sunita"
  const enNotMatch = clean.match(
    /(?:(?:her|his|patient|beneficiary)?\s*name\s+(?:is|should be)\s+)?([A-Za-z\u0900-\u097F]{2,})\s*,?\s+not\s+([A-Za-z\u0900-\u097F]{2,})/i
  );
  if (enNotMatch) {
    return { newName: enNotMatch[1], oldName: enNotMatch[2] };
  }

  // English: "not Sunita, her name is Savita" / "change Sunita to Savita"
  const enReplaceMatch = clean.match(
    /(?:change|replace|update)\s+([A-Za-z\u0900-\u097F]{2,})\s+(?:to|with)\s+([A-Za-z\u0900-\u097F]{2,})/i
  );
  if (enReplaceMatch) {
    return { oldName: enReplaceMatch[1], newName: enReplaceMatch[2] };
  }

  // Hindi: "naam Sunita nahi Savita hai" / "Sunita nahi Savita"
  const hiNahiMiddle = clean.match(
    /(?:naam\s+)?([A-Za-z\u0900-\u097F]{2,})\s+nahi\s*,?\s*([A-Za-z\u0900-\u097F]{2,})(?:\s+hai)?/i
  );
  if (hiNahiMiddle && !/^(nahi|hai|naam|name)$/i.test(hiNahiMiddle[2])) {
    return { oldName: hiNahiMiddle[1], newName: hiNahiMiddle[2] };
  }

  // Hindi: "nahi, Savita, Sunita nahi"
  const nameNegMatch = clean.match(/(?:nahi\s*,?\s*)?([A-Za-z\u0900-\u097F]{2,})(?:,\s*|\s+)(?:nahi\s*,?\s*)?([A-Za-z\u0900-\u097F]{2,})\s+nahi/i);
  if (nameNegMatch) {
    return { newName: nameNegMatch[1], oldName: nameNegMatch[2] };
  }

  // Direct: "name is Savita" / "change name to Savita" / "naam Savita hai"
  const direct = clean.match(/(?:naam\s+(?:hai\s+)?|name\s+(?:is|to)\s+)([A-Za-z\u0900-\u097F]{2,})/i);
  if (direct) {
    return { newName: direct[1] };
  }

  return {};
}

export function applyCorrection(
  record: BeneficiaryRecord,
  correctionText: string,
  method: 'voice' | 'text' = 'voice'
): { updatedRecord: BeneficiaryRecord; correction: Correction } {
  const text = correctionText.trim();
  let field = 'unknown';
  let oldValue: any = null;
  let newValue: any = null;

  // 1. Name correction patterns (English + Hindi/Hinglish)
  const { newName, oldName } = extractCorrectionNames(text);
  if (newName) {
    field = 'name';
    oldValue = record.fields.name?.value || null;
    const targetName =
      oldName && oldValue && newName.toLowerCase() === oldValue.toLowerCase()
        ? oldName
        : newName;
    newValue = targetName.charAt(0).toUpperCase() + targetName.slice(1).toLowerCase();

    record.fields.name = {
      value: newValue,
      offsets: record.fields.name?.offsets || [0, 0],
      quote: text,
      certainty: 'explicit',
      provenance: 'stated'
    };
  }

  // 2. Age correction: "umar 14 din hai", "age is 14 days", "age 2 years"
  const ageMatch = text.match(/(?:umar|age)\s*(?:is|hai)?\s*(\d+|ek|do|teen|chaar|paanch|chhe|saat|chaudah|pandrah)\s*(din|hafte|mahine|saal|days|weeks|months|years)?/i);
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
      certainty: 'explicit',
      provenance: 'stated'
    };
  }

  // 3. Gestation correction: "gestation is 7 months", "garbh 7 mahine", "7 months pregnant"
  const gestMatch = text.match(/(?:gestation|garbh|garbhavastha)\s*(?:is|hai)?\s*(\d+|ek|do|teen|chaar|paanch|chhe|saat|aath)\s*(mahine|hafte|months|weeks)?/i);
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
      certainty: 'explicit',
      provenance: 'stated'
    };
  }

  // 4. Place / village correction: "village is Ramnagar", "place is Kalyanpur", "gaon Ramnagar hai"
  if (field === 'unknown') {
    const placeMatch = text.match(/(?:village|place|location|gaon|kasba|ward)\s*(?:is|hai|to)?\s*([A-Za-z\u0900-\u097F][A-Za-z0-9\s\u0900-\u097F]{1,35}?)(?:\s*(?:,|\.|not\s|nahi|hai|$))/i);
    if (placeMatch) {
      field = 'place';
      oldValue = record.fields.place?.value || null;
      newValue = placeMatch[1].trim();
      record.fields.place = {
        value: newValue,
        offsets: record.fields.place?.offsets || [0, 0],
        quote: text,
        certainty: 'explicit',
        provenance: 'stated'
      };
    }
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
  } else if (field === 'place') {
    if (last.oldValue) {
      record.fields.place = {
        value: last.oldValue,
        offsets: record.fields.place?.offsets || [0, 0],
        quote: record.fields.place?.quote || '',
        certainty: 'explicit'
      };
    } else {
      delete record.fields.place;
    }
  }

  return record;
}
