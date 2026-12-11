/**
 * Multilingual Deterministic Rules Extractor.
 * Extracts fields with exact character offsets and verbatim quotes across:
 * Hindi, Kannada, Tamil, Telugu, Malayalam, and English.
 */

import { BeneficiaryRecord, BeneficiaryType, FieldEvidence, RecordFields } from './types.js';
import { parseNumberWordOrDigit } from './numbers.js';
import { checkSymptomNegation, INNATE_NEGATIVE_SYMPTOMS } from './negation.js';
import { detectDangerSigns } from './danger-rules.js';

const COMMON_NAMES = [
  // Hindi / North Indian
  'sunita', 'savita', 'radha', 'pooja', 'rekha', 'kavita', 'anita',
  'geeta', 'meena', 'sushila', 'mamta', 'arti', 'aarti', 'priya',
  'neha', 'pushpa', 'sarita', 'kamla', 'manju', 'kusum', 'shanti',
  'champa', 'seema', 'pinky', 'mona', 'renu', 'rani', 'santosh',
  // Kannada / South Indian
  'lakshmi', 'gowri', 'bhavani', 'shruthi', 'roopa', 'shobha', 'suma',
  'deepa', 'vidya', 'ananya', 'parvathi', 'kavya', 'chaitra', 'swathi',
  // Tamil
  'selvi', 'priyadharshini', 'kalpana', 'revathi', 'deivanai', 'karpagam',
  'meenakshi', 'valli', 'banu', 'kamala', 'thenmozhi', 'malar',
  // Telugu
  'anuradha', 'padma', 'saraswathi', 'swapna', 'sandhya', 'srilatha',
  'vani', 'madhavi', 'lavanya', 'bhanu', 'sravani', 'sailaja',
  // Malayalam
  'resmi', 'athira', 'remya', 'soumya', 'anjali', 'archana', 'divya',
  'dhanya', 'saranya', 'surabhi', 'deepthi', 'bindu', 'suja'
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
    const babyOfMatch = segmentText.match(/(?:baby\s+of\s+|bachha\s+hai\s+|magu\s+|kuzhanthai\s+|bidda\s+|kunj\s+)([A-Za-z\u0900-\u0D7F]+)/i);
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
      const namePattern = /(?:(?:naam|name|नाम|hesaru|peyar|peru|per)\s+(?:hai\s+|है\s+|is\s+|aagide\s+|aagum\s+|undi\s+|aanu\s+)?([A-Za-z\u0900-\u0D7F]+)|([A-Za-z\u0900-\u0D7F]+)\s+(?:ke\s+(?:ghar|yahan|paas)|के\s+(?:घर|यहाँ|पास)|avara\s+mane|veettukku|veettil|intiki|intilo))/i;
      const m = segmentText.match(namePattern);
      if (m && m.index !== undefined) {
        const rawName = m[1] || m[2];
        const quote = m[0];
        const start = baseOffset + m.index;
        const lowerRaw = rawName.toLowerCase();
        if (!['uske', 'inke', 'unke', 'avara', 'avargal', 'atanu', 'aame', 'avaru', 'pehla', 'doosra', 'पहला', 'दूसरा', 'modala', 'muthal'].includes(lowerRaw)) {
          fields.name = {
            value: rawName.charAt(0).toUpperCase() + rawName.slice(1).toLowerCase(),
            offsets: [start, start + quote.length],
            quote,
            certainty: 'explicit'
          };
        }
      } else {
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

    // 2. Beneficiary Type (Multilingual)
    const lower = segmentText.toLowerCase();
    if (
      lower.includes('garbhwati') || lower.includes('गर्भवती') || lower.includes('pregnant') || lower.includes('pregnancy') ||
      lower.includes('garbhini') || lower.includes('basuri') || lower.includes('karppini') ||
      lower.includes('karbham') || lower.includes('గర్భిణి') || lower.includes('ಗರ್ಭಿಣಿ') ||
      lower.includes('கர்ப்பிணி') || lower.includes('ഗർഭിണി') || lower.includes('anc')
    ) {
      const match = segmentText.match(/(garbhwati|गर्भवती|pregnant|pregnancy|garbhini|basuri|karppini|karbham|గర్భిణి|ಗರ್ಭಿಣಿ|கர்ப்பிணி|ഗർഭിണി|anc)/i);
      const quote = match ? match[0] : 'garbhwati';
      const idx = match && match.index !== undefined ? match.index : 0;
      fields.beneficiaryType = {
        value: 'pregnant_woman',
        offsets: [baseOffset + idx, baseOffset + idx + quote.length],
        quote,
        certainty: 'explicit'
      };
    } else if (
      lower.includes('navjaat') || lower.includes('नवजात') || lower.includes('शिशु') || lower.includes('newborn') || lower.includes('shishu') ||
      lower.includes('navajatha') || lower.includes('paslam') || lower.includes('puttina bidda') ||
      lower.includes('navajathan') || lower.includes('ನವಜಾತ') || lower.includes('பிறந்த குழந்தை') ||
      lower.includes('నవజాత') || lower.includes('നവജാത') || lower.includes('baby of') ||
      /(\d+|ondu|eradu|ondru|irandu|okati|rendu|onnu|randu|ek|do|teen)\s*(?:din|दिन|day|days|dina|நாட்கள்|రోజులు|ദിവസങ്ങൾ)/i.test(lower)
    ) {
      const match = segmentText.match(/(navjaat|नवजात|शिशु|newborn|shishu|navajatha|paslam|puttina|navajathan|ನವಜಾತ|பிறந்த|నవజాత|നവജാത|baby\s+of)/i);
      const quote = match ? match[0] : 'newborn';
      const idx = match && match.index !== undefined ? match.index : 0;
      fields.beneficiaryType = {
        value: 'newborn',
        offsets: [baseOffset + idx, baseOffset + idx + quote.length],
        quote,
        certainty: 'explicit'
      };
    } else if (
      lower.includes('baccha') || lower.includes('bachha') || lower.includes('बच्चा') || lower.includes('बच्ची') || lower.includes('child') ||
      lower.includes('magu') || lower.includes('kuzhanthai') || lower.includes('pilla') ||
      lower.includes('kutti') || lower.includes('ಮಗು') || lower.includes('குழந்தை') ||
      lower.includes('పిల్ల') || lower.includes('കുട്ടി')
    ) {
      const match = segmentText.match(/(baccha|bachha|बच्चा|बच्ची|child|magu|kuzhanthai|pilla|kutti|ಮಗು|குழந்தை|పిల్ల|കുട്ടി)/i);
      const quote = match ? match[0] : 'child';
      const idx = match && match.index !== undefined ? match.index : 0;
      fields.beneficiaryType = {
        value: 'child',
        offsets: [baseOffset + idx, baseOffset + idx + quote.length],
        quote,
        certainty: 'explicit'
      };
    }

    // 3. Gestation (Multilingual)
    const gestMatch = segmentText.match(/(\d+|[A-Za-z\u0900-\u0D7F]+)\s*(?:mahina|mahine|महीना|महीने|month|months|hafte|हफ्ते|week|weeks|tingalu|ತಿಂಗಳು|ವಾರ|vaara|மாதங்கள்|மாதம்|வாரங்கள்|నెలలు|వారం|മാസങ്ങൾ|ആഴ്ചകൾ)/i);
    if (gestMatch && gestMatch.index !== undefined) {
      const numVal = parseNumberWordOrDigit(gestMatch[1]);
      if (numVal !== null) {
        const rawUnit = gestMatch[0].toLowerCase();
        const isWeeks = rawUnit.includes('haft') || rawUnit.includes('हफ्त') || rawUnit.includes('week') || rawUnit.includes('vaara') || rawUnit.includes('ವಾರ') || rawUnit.includes('வார') || rawUnit.includes('వారం') || rawUnit.includes('ആഴ്ച');
        const unit: 'weeks' | 'months' = isWeeks ? 'weeks' : 'months';
        const start = baseOffset + gestMatch.index;
        fields.gestation = {
          value: { value: numVal, unit, raw: gestMatch[0] },
          offsets: [start, start + gestMatch[0].length],
          quote: gestMatch[0],
          certainty: 'explicit'
        };
      }
    }

    // 4. Age (Multilingual)
    const ageMatch = segmentText.match(/(\d+|[A-Za-z\u0900-\u0D7F]+)\s*(?:din|दिन|day|days|hafte|हफ्ते|week|weeks|mahina|mahine|महीने|month|months|saal|साल|year|years|dina|ತಿಂಗಳು|ವರ್ಷ|varsha|நாட்கள்|மாதங்கள்|வருடங்கள்|రోజులు|నెలలు|సంవత్సరాలు|ദിവസങ്ങൾ|മാസങ്ങൾ|വർഷങ്ങൾ)/i);
    if (ageMatch && ageMatch.index !== undefined) {
      const ageStr = ageMatch[0];
      if (!fields.gestation || fields.gestation.quote !== ageStr) {
        const numVal = parseNumberWordOrDigit(ageMatch[1]);
        if (numVal !== null) {
          const rawUnit = ageStr.toLowerCase();
          let unit: 'days' | 'weeks' | 'months' | 'years' = 'days';
          if (rawUnit.includes('din') || rawUnit.includes('दिन') || rawUnit.includes('day') || rawUnit.includes('dina') || rawUnit.includes('நாட்') || rawUnit.includes('రోజు') || rawUnit.includes('ദിവ')) unit = 'days';
          else if (rawUnit.includes('haft') || rawUnit.includes('हफ्त') || rawUnit.includes('week') || rawUnit.includes('vaara') || rawUnit.includes('ವಾರ') || rawUnit.includes('வார') || rawUnit.includes('వారం')) unit = 'weeks';
          else if (rawUnit.includes('mahin') || rawUnit.includes('महीन') || rawUnit.includes('month') || rawUnit.includes('tingal') || rawUnit.includes('ತಿಂಗಳು') || rawUnit.includes('மாத') || rawUnit.includes('నెల') || rawUnit.includes('മാസ')) unit = 'months';
          else if (rawUnit.includes('saal') || rawUnit.includes('साल') || rawUnit.includes('year') || rawUnit.includes('varsh') || rawUnit.includes('ವರ್ಷ') || rawUnit.includes('வருட') || rawUnit.includes('సంవత్స') || rawUnit.includes('വർഷ')) unit = 'years';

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

    // 5. Symptoms (Multilingual with strict negation checks)
    const MULTILINGUAL_SYMPTOMS = [
      // Fever
      { key: 'bukhar', label: 'Fever / Bukhar' },
      { key: 'fever', label: 'Fever' },
      { key: 'jwara', label: 'Fever / Jwara' },
      { key: 'kaichal', label: 'Fever / Kaichal' },
      { key: 'jwaram', label: 'Fever / Jwaram' },
      { key: 'pani', label: 'Fever / Pani' },
      { key: 'ಜ್ವರ', label: 'Fever / Jwara' },
      { key: 'காய்ச்சல்', label: 'Fever / Kaichal' },
      { key: 'జ్వరం', label: 'Fever / Jwaram' },
      { key: 'പനി', label: 'Fever / Pani' },

      // Cough
      { key: 'khasi', label: 'Cough / Khasi' },
      { key: 'cough', label: 'Cough' },
      { key: 'kheggu', label: 'Cough / Kheggu' },
      { key: 'irumal', label: 'Cough / Irumal' },
      { key: 'daggulu', label: 'Cough / Daggulu' },
      { key: 'chuma', label: 'Cough / Chuma' },

      // Headache
      { key: 'sar dard', label: 'Headache / Sar dard' },
      { key: 'headache', label: 'Headache' },
      { key: 'tale novu', label: 'Headache / Tale novu' },
      { key: 'thalaivali', label: 'Headache / Thalaivali' },
      { key: 'tala noppi', label: 'Headache / Tala noppi' },
      { key: 'thalavedana', label: 'Headache / Thalavedana' },

      // Vomiting
      { key: 'ulti', label: 'Vomiting / Ulti' },
      { key: 'vomiting', label: 'Vomiting' },
      { key: 'vaanthi', label: 'Vomiting / Vaanthi' },
      { key: 'vanti', label: 'Vomiting / Vanti' },

      // Diarrhea
      { key: 'dast', label: 'Diarrhea / Dast' },
      { key: 'loose motion', label: 'Diarrhea / Loose motion' },
      { key: 'bedhi', label: 'Diarrhea / Bedhi' },
      { key: 'vayitrupokku', label: 'Diarrhea / Vayitrupokku' },
      { key: 'virochanalu', label: 'Diarrhea / Virochanalu' }
    ];

    for (const item of MULTILINGUAL_SYMPTOMS) {
      const idx = segmentText.toLowerCase().indexOf(item.key.toLowerCase());
      if (idx !== -1) {
        const clauseStart = Math.max(0, idx - 35);
        const clauseEnd = Math.min(segmentText.length, idx + item.key.length + 35);
        const clause = segmentText.substring(clauseStart, clauseEnd);

        const negationResult = checkSymptomNegation(clause, item.key);
        if (!negationResult.isNegated) {
          const matchStart = baseOffset + idx;
          const quote = segmentText.substring(idx, idx + item.key.length);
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

    // Check innate negative symptoms (e.g. "doodh nahi pi raha", "haalu kudiyuttilla")
    for (const innate of INNATE_NEGATIVE_SYMPTOMS) {
      const idx = segmentText.toLowerCase().indexOf(innate.phrase.toLowerCase());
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

    // 6. Vaccinations
    const VAX_LIST = ['bcg', 'opv', 'hepatitis b', 'hep b', 'pentavalent', 'penta', 'rotavirus', 'rota', 'mr', 'dpt', 'td', 'tt'];
    for (const vax of VAX_LIST) {
      const idx = segmentText.toLowerCase().indexOf(vax);
      if (idx !== -1) {
        const clauseStart = Math.max(0, idx - 20);
        const clauseEnd = Math.min(segmentText.length, idx + vax.length + 35);
        const clause = segmentText.substring(clauseStart, clauseEnd).toLowerCase();

        const isPlanned = clause.includes('dena hai') || clause.includes('lagna') || clause.includes('kodabeku') || clause.includes('thara vendum') || clause.includes('ivvali') || clause.includes('kodukkanam') || clause.includes('due');
        const _isGiven = clause.includes('diya') || clause.includes('lagaya') || clause.includes('kottu') || clause.includes('kuduthathu') || clause.includes('ichamu') || clause.includes('nalki') || clause.includes('given');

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
          fields.vaccinationsGiven.push(vaxEvidence);
        }
      }
    }

    // 7. Measurements
    const wtMatch = segmentText.match(/(\d+(\.\d+)?)\s*(kilo|kg|kilogram|ಕೆಜಿ|கிலோ|కిలో|കിലോ)/i);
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

    // 8. Follow-up
    const fuMatch = segmentText.match(/(agle\s+hafte|mundina\s+vaara|adutha\s+vaaram|vache\s+vaaram|adutha\s+aazhcha|next\s+week|\d+\s*(?:din|dina|naal|rojulu|divasam)\s*(?:baad|nantara|kazhinju|taruvatha))[^\n.,]*/i);
    if (fuMatch && fuMatch.index !== undefined) {
      const start = baseOffset + fuMatch.index;
      fields.followUp = {
        value: { text: fuMatch[0].trim(), relativeTime: fuMatch[1] },
        offsets: [start, start + fuMatch[0].length],
        quote: fuMatch[0],
        certainty: 'explicit',
        provenance: 'stated'
      };
    }

    // 8b. Village / Location (only when explicitly mentioned)
    const placeMatch = segmentText.match(/(?:village|gaon|gram|halli|ooru|gramam|गांव|ಗ್ರಾಮ|கிராமம்|గ్రామం|ഗ്രാമം|sub-?centre|phc|awc)\s+([A-Za-z\u0900-\u0D7F]+)|([A-Za-z\u0900-\u0D7F]+)\s+(?:gaon|village|halli|gramam|गांव|ಗ್ರಾಮ|கிராமம்|గ్రామం|ഗ്രാമം|sub-?centre)/i);
    if (placeMatch && placeMatch.index !== undefined) {
      const rawPlace = placeMatch[1] || placeMatch[2];
      if (rawPlace && !['mein', 'me', 'ka', 'ki', 'ke', 'the', 'this', 'that'].includes(rawPlace.toLowerCase())) {
        const start = baseOffset + placeMatch.index;
        fields.place = {
          value: rawPlace.charAt(0).toUpperCase() + rawPlace.slice(1),
          offsets: [start, start + placeMatch[0].length],
          quote: placeMatch[0],
          certainty: 'explicit',
          provenance: 'stated'
        };
      }
    }

    // 8c. Medicines / Supplements (only when explicitly stated)
    const MED_LIST = ['ifa', 'iron', 'folic acid', 'calcium', 'ors', 'zinc', 'paracetamol', 'vitamin a', 'albendazole'];
    const meds: FieldEvidence<string>[] = [];
    for (const med of MED_LIST) {
      const mIdx = segmentText.toLowerCase().indexOf(med);
      if (mIdx !== -1) {
        const quote = segmentText.substring(mIdx, mIdx + med.length);
        meds.push({
          value: med.toUpperCase(),
          offsets: [baseOffset + mIdx, baseOffset + mIdx + quote.length],
          quote,
          certainty: 'explicit',
          provenance: 'stated'
        });
      }
    }
    if (meds.length > 0) fields.medicineOrSupplement = meds;

    // 8d. Visit Purpose
    if (fields.beneficiaryType) {
      const purposeMap: Record<BeneficiaryType, string> = {
        pregnant_woman: 'ANC / Maternal Visit',
        newborn: 'HBNC / Newborn Visit',
        child: 'Child Health / Immunization Visit'
      };
      fields.visitPurpose = {
        value: purposeMap[fields.beneficiaryType.value],
        offsets: fields.beneficiaryType.offsets,
        quote: fields.beneficiaryType.quote,
        certainty: 'explicit',
        provenance: 'stated'
      };
    }

    // 9. Danger flags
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
