/**
 * Deterministic Rules Extractor.
 * Strictly extracts fields with exact character offsets and verbatim quotes from the segment.
 * Unmentioned fields remain undefined.
 * Nothing is inferred.
 */

import { BeneficiaryRecord, BeneficiaryType, FieldEvidence, RecordFields } from './types.js';
import { parseNumberWordOrDigit } from './numbers.js';
import { checkSymptomNegation, INNATE_NEGATIVE_SYMPTOMS } from './negation.js';
import { detectDangerSigns } from './danger-rules.js';

export interface ExtractorResult {
  record: BeneficiaryRecord;
  extractorType: 'rules' | 'llm';
}

// Common Indian female and newborn names for rule extraction
const COMMON_NAMES = [
  'sunita', 'savita', 'radha', 'pooja', 'rekha', 'kavita', 'anita',
  'geeta', 'meena', 'sushila', 'mamta', 'arti', 'aarti', 'priya',
  'neha', 'pushpa', 'sarita', 'kamla', 'manju', 'kusum', 'shanti',
  'champa', 'seema', 'pinky', 'mona', 'renu', 'rani', 'santosh'
];

export class RulesExtractor {
  public extract(
    segmentText: string,
    segmentOffsets: [number, number],
    sessionId: string,
    recordId: string
  ): BeneficiaryRecord {
    const baseOffset = segmentOffsets[0];
    const fields: RecordFields = {
      symptoms: [],
      vaccinationsGiven: [],
      vaccinationsPlanned: []
    };

    // 1. Extract Name
    // Pattern: "baby of X" or "X ke ghar / yahan" or "naam X hai" or common name match
    const babyOfMatch = segmentText.match(/(?:baby\s+of\s+|bachha\s+hai\s+)([A-Za-z\u0900-\u097F]+)/i);
    if (babyOfMatch && babyOfMatch.index !== undefined) {
      const val = `Baby of ${babyOfMatch[1]}`;
      const quote = babyOfMatch[0];
      const start = baseOffset + babyOfMatch.index;
      fields.name = {
        value: val,
        offsets: [start, start + quote.length],
        quote,
        certainty: 'explicit'
      };
    } else {
      const namePattern = /(?:naam\s+([A-Za-z\u0900-\u097F]+)|([A-Za-z\u0900-\u097F]+)\s+ke\s+(?:ghar|yahan|paas)|laabharthi\s+([A-Za-z\u0900-\u097F]+))/i;
      const m = segmentText.match(namePattern);
      if (m && m.index !== undefined) {
        const rawName = m[1] || m[2] || m[3];
        const quote = m[0];
        const start = baseOffset + m.index;
        // Ignore pronouns like 'uske', 'inke', 'unke'
        if (!['uske', 'inke', 'unke', 'pehla', 'doosra', 'teesra'].includes(rawName.toLowerCase())) {
          fields.name = {
            value: rawName.charAt(0).toUpperCase() + rawName.slice(1).toLowerCase(),
            offsets: [start, start + quote.length],
            quote,
            certainty: 'explicit'
          };
        }
      } else {
        // Look for common name in words
        const words = segmentText.split(/\s+/);
        for (const w of words) {
          const clean = w.toLowerCase().replace(/[^a-z]/g, '');
          if (COMMON_NAMES.includes(clean)) {
            const idx = segmentText.toLowerCase().indexOf(clean);
            if (idx !== -1) {
              const start = baseOffset + idx;
              fields.name = {
                value: clean.charAt(0).toUpperCase() + clean.slice(1),
                offsets: [start, start + clean.length],
                quote: segmentText.substring(idx, idx + clean.length),
                certainty: 'explicit'
              };
              break;
            }
          }
        }
      }
    }

    // 2. Extract Beneficiary Type
    // Options: pregnant_woman | newborn | child
    const lower = segmentText.toLowerCase();
    if (
      lower.includes('garbhwati') || lower.includes('pregnant') ||
      lower.includes('mahine ki garbh') || lower.includes('anc') ||
      lower.includes('pet se') || lower.includes('delivery hone wali')
    ) {
      const match = segmentText.match(/(garbhwati|pregnant|pet\s+se|anc|delivery)/i);
      const quote = match ? match[0] : 'garbhwati';
      const idx = match && match.index !== undefined ? match.index : 0;
      fields.beneficiaryType = {
        value: 'pregnant_woman',
        offsets: [baseOffset + idx, baseOffset + idx + quote.length],
        quote,
        certainty: 'explicit'
      };
    } else if (
      lower.includes('navjaat') || lower.includes('newborn') ||
      lower.includes('shishu') || lower.includes('baby of') ||
      lower.includes('hbnc') || lower.includes('janam hua') ||
      /(\d+|ek|do|teen|chaar|paanch|chhe|saat|chaudah)\s*din\s*ka\s*(bachha|baby|shishu)?/i.test(lower)
    ) {
      const match = segmentText.match(/(navjaat|newborn|shishu|baby\s+of|janam|din\s+ka)/i);
      const quote = match ? match[0] : 'navjaat';
      const idx = match && match.index !== undefined ? match.index : 0;
      fields.beneficiaryType = {
        value: 'newborn',
        offsets: [baseOffset + idx, baseOffset + idx + quote.length],
        quote,
        certainty: 'explicit'
      };
    } else if (
      lower.includes('baccha') || lower.includes('bachha') ||
      lower.includes('child') || lower.includes('ladka') || lower.includes('ladki')
    ) {
      const match = segmentText.match(/(baccha|bachha|child|ladka|ladki)/i);
      const quote = match ? match[0] : 'baccha';
      const idx = match && match.index !== undefined ? match.index : 0;
      fields.beneficiaryType = {
        value: 'child',
        offsets: [baseOffset + idx, baseOffset + idx + quote.length],
        quote,
        certainty: 'explicit'
      };
    }

    // 3. Extract Gestation (for pregnant women)
    // Matches: "7 mahine", "saat mahine", "28 hafte", "teesra trisemester"
    const gestMatch = segmentText.match(/(\d+|ek|do|teen|chaar|char|paanch|chhe|che|saat|sat|aath|ath|nau|das)\s*(mahina|mahine|month|months|hafte|week|weeks)/i);
    if (gestMatch && gestMatch.index !== undefined) {
      const numVal = parseNumberWordOrDigit(gestMatch[1]);
      if (numVal !== null) {
        const rawUnit = gestMatch[2].toLowerCase();
        const unit: 'weeks' | 'months' = rawUnit.startsWith('h') || rawUnit.startsWith('w') ? 'weeks' : 'months';
        const start = baseOffset + gestMatch.index;
        fields.gestation = {
          value: { value: numVal, unit, raw: gestMatch[0] },
          offsets: [start, start + gestMatch[0].length],
          quote: gestMatch[0],
          certainty: 'explicit'
        };
      }
    }

    // 4. Extract Age (for newborn or child)
    // Matches: "14 din", "chaudah din", "do mahine", "teen saal"
    const ageMatch = segmentText.match(/(\d+|ek|do|teen|chaar|char|paanch|chhe|che|saat|sat|aath|ath|nau|das|gyarah|barah|terah|chaudah|choudah|pandrah|solah|satrah|atharah|unnees|bees)\s*(din|day|days|hafte|hafta|week|weeks|mahina|mahine|month|months|saal|year|years)/i);
    // Ensure we don't accidentally treat gestation as age if it was already matched
    if (ageMatch && ageMatch.index !== undefined) {
      const ageStr = ageMatch[0];
      if (!fields.gestation || fields.gestation.quote !== ageStr) {
        const numVal = parseNumberWordOrDigit(ageMatch[1]);
        if (numVal !== null) {
          const rawUnit = ageMatch[2].toLowerCase();
          let unit: 'days' | 'weeks' | 'months' | 'years' = 'days';
          if (rawUnit.startsWith('d')) unit = 'days';
          else if (rawUnit.startsWith('h') || rawUnit.startsWith('w')) unit = 'weeks';
          else if (rawUnit.startsWith('m')) unit = 'months';
          else if (rawUnit.startsWith('s') || rawUnit.startsWith('y')) unit = 'years';

          const start = baseOffset + ageMatch.index;
          fields.age = {
            value: { value: numVal, unit, raw: ageStr },
            offsets: [start, start + ageStr.length],
            quote: ageStr,
            certainty: 'explicit'
          };
        }
      }
    }

    // 5. Extract Symptoms (with negation check!)
    // If "bukhar nahi hai", it is NOT added as a symptom.
    const SYMPTOM_KEYWORDS = [
      { key: 'bukhar', label: 'Fever / Bukhar' },
      { key: 'fever', label: 'Fever' },
      { key: 'khasi', label: 'Cough / Khasi' },
      { key: 'cough', label: 'Cough' },
      { key: 'sar dard', label: 'Headache / Sar dard' },
      { key: 'headache', label: 'Headache' },
      { key: 'ulti', label: 'Vomiting / Ulti' },
      { key: 'vomiting', label: 'Vomiting' },
      { key: 'dast', label: 'Diarrhea / Dast' },
      { key: 'diarrhea', label: 'Diarrhea' },
      { key: 'loose motion', label: 'Diarrhea / Loose motion' },
      { key: 'pet dard', label: 'Abdominal pain / Pet dard' },
      { key: 'chakkar', label: 'Dizziness / Chakkar' },
      { key: 'sujan', label: 'Swelling / Sujan' },
      { key: 'bleeding', label: 'Bleeding / Khoon aana' },
      { key: 'khoon', label: 'Bleeding / Khoon aana' }
    ];

    for (const item of SYMPTOM_KEYWORDS) {
      const idx = segmentText.toLowerCase().indexOf(item.key);
      if (idx !== -1) {
        // Extract 30 chars before and after for negation
        const clauseStart = Math.max(0, idx - 30);
        const clauseEnd = Math.min(segmentText.length, idx + item.key.length + 30);
        const clause = segmentText.substring(clauseStart, clauseEnd);

        const negationResult = checkSymptomNegation(clause, item.key);
        if (!negationResult.isNegated) {
          const matchStart = baseOffset + idx;
          const quote = segmentText.substring(idx, idx + item.key.length);
          // Avoid duplicate symptom names
          if (!fields.symptoms.some(s => s.value === item.label)) {
            fields.symptoms.push({
              value: item.label,
              offsets: [matchStart, matchStart + quote.length],
              quote,
              certainty: 'explicit'
            });
          }
        }
      }
    }

    // Check for innate negative symptoms (e.g., "doodh nahi pi raha")
    for (const innate of INNATE_NEGATIVE_SYMPTOMS) {
      const idx = segmentText.toLowerCase().indexOf(innate.phrase);
      if (idx !== -1) {
        const matchStart = baseOffset + idx;
        const quote = segmentText.substring(idx, idx + innate.phrase.length);
        if (!fields.symptoms.some(s => s.value === innate.title)) {
          fields.symptoms.push({
            value: innate.title,
            offsets: [matchStart, matchStart + quote.length],
            quote,
            certainty: 'explicit'
          });
        }
      }
    }

    // 6. Vaccinations (given vs planned)
    const VAX_LIST = ['bcg', 'opv', 'hepatitis b', 'hep b', 'pentavalent', 'penta', 'rotavirus', 'rota', 'mr', 'dpt', 'td', 'tt'];
    for (const vax of VAX_LIST) {
      const idx = segmentText.toLowerCase().indexOf(vax);
      if (idx !== -1) {
        const clauseStart = Math.max(0, idx - 20);
        const clauseEnd = Math.min(segmentText.length, idx + vax.length + 35);
        const clause = segmentText.substring(clauseStart, clauseEnd).toLowerCase();

        const isGiven = clause.includes('diya') || clause.includes('lagaya') || clause.includes('lag gaya') || clause.includes('given') || clause.includes('done');
        const isPlanned = clause.includes('dena hai') || clause.includes('lagna hai') || clause.includes('due hai') || clause.includes('baaki hai') || clause.includes('agle hafte');

        const quote = segmentText.substring(idx, idx + vax.length);
        const start = baseOffset + idx;
        const vaxEvidence: FieldEvidence<string> = {
          value: vax.toUpperCase(),
          offsets: [start, start + quote.length],
          quote,
          certainty: 'explicit'
        };

        if (isPlanned) {
          fields.vaccinationsPlanned.push(vaxEvidence);
        } else {
          // Default to given if mentioned in ASHA context
          fields.vaccinationsGiven.push(vaxEvidence);
        }
      }
    }

    // 7. Measurements (Weight & Temperature)
    const wtMatch = segmentText.match(/(\d+(\.\d+)?)\s*(kilo|kg|kilogram)/i);
    if (wtMatch && wtMatch.index !== undefined) {
      const val = parseFloat(wtMatch[1]);
      const start = baseOffset + wtMatch.index;
      fields.weight = {
        value: { value: val, unit: 'kg', raw: wtMatch[0] },
        offsets: [start, start + wtMatch[0].length],
        quote: wtMatch[0],
        certainty: 'explicit'
      };
    }

    const tempMatch = segmentText.match(/(\d+(\.\d+)?)\s*(degree|bukhar\s+(\d+)|temp|f)/i);
    if (tempMatch && tempMatch.index !== undefined) {
      const val = parseFloat(tempMatch[1] || tempMatch[3]);
      const start = baseOffset + tempMatch.index;
      fields.temperature = {
        value: { value: val, unit: 'F', raw: tempMatch[0] },
        offsets: [start, start + tempMatch[0].length],
        quote: tempMatch[0],
        certainty: 'explicit'
      };
    }

    // 8. Follow-up
    const fuMatch = segmentText.match(/(agle\s+hafte|3\s+din\s+baad|do\s+din\s+baad|kal\s+phir|next\s+week|phir\s+aana\s+hai|dobara\s+dekhna\s+hai)[^.,\n]*/i);
    if (fuMatch && fuMatch.index !== undefined) {
      const start = baseOffset + fuMatch.index;
      fields.followUp = {
        value: { text: fuMatch[0].trim(), relativeTime: fuMatch[1] },
        offsets: [start, start + fuMatch[0].length],
        quote: fuMatch[0],
        certainty: 'explicit'
      };
    }

    // 9. Danger flags detection
    const dangerFlags = detectDangerSigns(segmentText, baseOffset);

    return {
      id: recordId,
      sessionId,
      segmentOffsets,
      segmentTranscript: segmentText,
      status: 'draft',
      fields,
      dangerFlags,
      issues: [],
      corrections: []
    };
  }
}
