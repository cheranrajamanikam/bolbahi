/**
 * Rule-based danger sign detection from official MoHFW documents:
 * 1. Maternal: GoI Recommended Casesheets for Labour Room & Obstetric Register (Dakshata)
 *    Source: https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf
 * 2. Newborn: MoHFW Home Based Care for Young Child (HBYC/HBNC) Job Aid for ASHA
 *    Source: https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf
 *
 * Rules only - never AI diagnosis, never medication or treatment advice.
 */

import { DangerFlag } from './types.js';
import { checkSymptomNegation } from './negation.js';

export interface DangerSignRule {
  id: string;
  category: 'maternal' | 'newborn';
  title: string;
  sourceUrl: string;
  keywords: string[];
  patterns: RegExp[];
  guidanceText: string;
}

export const DANGER_RULES: DangerSignRule[] = [
  // --- MATERNAL DANGER SIGNS (Dakshata) ---
  {
    id: 'MAT_VAGINAL_BLEEDING',
    category: 'maternal',
    title: 'Vaginal bleeding / Khoon aana',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['bleeding', 'khoon', 'raktasrav', 'blood flow', 'spotting'],
    patterns: [
      /(vaginal\s+bleeding|khoon\s+aa\s+raha|khoon\s+gir\s+raha|heavy\s+bleeding|bleeding\s+ho\s+rahi|raktasrav)/i,
      /(bleeding|khoon\s+ka\s+bahav)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for maternal hemorrhage risk.'
  },
  {
    id: 'MAT_HIGH_FEVER',
    category: 'maternal',
    title: 'High fever / Tez bukhar',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['tez bukhar', 'high fever', 'bahut bukhar', '102 fever', '103 fever', 'chills'],
    patterns: [
      /(tez\s+bukhar|high\s+fever|bahut\s+tez\s+bukhar|10[2-5](\.\d+)?\s*(degree|f)?)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for suspected maternal infection or sepsis.'
  },
  {
    id: 'MAT_SEVERE_HEADACHE_BLURRED_VISION',
    category: 'maternal',
    title: 'Severe headache or blurred vision / Tez sar dard, dhundhla dikhna',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['sar dard', 'headache', 'dhundhla', 'blurred vision', 'aankhon ke aage andhera'],
    patterns: [
      /(tez\s+sar\s+dard|severe\s+headache|bahut\s+sar\s+dard|dhundhla\s+dikh|blurred\s+vision|andhera\s+chha\s+raha)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for suspected severe pre-eclampsia.'
  },
  {
    id: 'MAT_CONVULSIONS',
    category: 'maternal',
    title: 'Convulsions or fits / Daure ya jhatke aana',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['daura', 'daure', 'fits', 'convulsions', 'jhatka', 'jhatke', 'seizure'],
    patterns: [
      /(daura|daure|fits|convulsions|jhatke|jhatka|mirgi|seizures)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for eclampsia emergency.'
  },
  {
    id: 'MAT_PROM_PRETERM',
    category: 'maternal',
    title: 'Premature rupture of membranes / Paani chhootna',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['paani chhoota', 'water broken', 'fluid leaking', 'paani nikal raha'],
    patterns: [
      /(paani\s+chhoot|water\s+broke|fluid\s+leak|leaking\s+fluid|paani\s+nikal\s+raha)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for premature membrane rupture.'
  },

  // --- NEWBORN DANGER SIGNS (HBYC / HBNC) ---
  {
    id: 'NB_NOT_FEEDING',
    category: 'newborn',
    title: 'Not able to feed / Doodh nahi pee raha',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['doodh nahi pi raha', 'not feeding', 'unable to feed', 'feed nahi le raha', 'doodh nahi chhod'],
    patterns: [
      /(doodh\s+nahi\s+p[ie]|feed\s+nahi|not\s+able\s+to\s+feed|not\s+feeding|unable\s+to\s+suck)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for inability to feed in newborn.'
  },
  {
    id: 'NB_WEAK_CRY',
    category: 'newborn',
    title: 'Weak cry or limp / Kamzor rona ya dheela padna',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['kamzor ro raha', 'weak cry', 'dheela', 'limp', 'koi harkat nahi', 'sust'],
    patterns: [
      /(kamzor\s+ro|weak\s+cry|dheela\s+pad|limp|no\s+cry|harkat\s+kam|bahut\s+sust|lethargic)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for severe newborn lethargy or weak cry.'
  },
  {
    id: 'NB_FAST_BREATHING',
    category: 'newborn',
    title: 'Fast or difficult breathing / Tez saans chalna ya pasli chalna',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['tez saans', 'fast breathing', 'pasli chal rahi', 'chest indrawing', 'saans lene me takleef'],
    patterns: [
      /(tez\s+saans|fast\s+breathing|pasli\s+chal|chest\s+indrawing|grunting|saans\s+phool)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for acute respiratory distress.'
  },
  {
    id: 'NB_TEMP_ABNORMAL',
    category: 'newborn',
    title: 'Feels abnormally hot or cold / Sharir thanda ya bahut garm',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['sharir thanda', 'cold body', 'hypothermia', 'bahut garm', 'high fever'],
    patterns: [
      /(sharir\s+thanda|body\s+cold|feels\s+cold|thanda\s+pad\s+gaya|bahut\s+garm|hyperthermia)/i
    ],
    guidanceText: 'Per MoHFW guidance, warm the newborn skin-to-skin (KMC) and inform the ANM or refer.'
  },
  {
    id: 'NB_JAUNDICE_DEEP',
    category: 'newborn',
    title: 'Yellow palms or soles / Hatheli aur talwe peele',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['hatheli peeli', 'yellow palms', 'yellow soles', 'talwe peele', 'peeliya gehra'],
    patterns: [
      /(hatheli.*peel|talw.*peel|yellow\s+palm|yellow\s+sole|deep\s+jaundice|peeliya\s+bahut\s+zyada)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for severe pathological neonatal jaundice.'
  }
];

/**
 * Scan a transcript segment for danger signs.
 * Strictly respects negation: e.g. "bukhar nahi hai" will NOT trigger high fever.
 * Innate negatives like "doodh nahi pi raha" WILL trigger not feeding.
 */
export function detectDangerSigns(segmentText: string, baseOffset: number = 0): DangerFlag[] {
  const flags: DangerFlag[] = [];
  let flagCounter = 1;

  for (const rule of DANGER_RULES) {
    for (const pattern of rule.patterns) {
      const match = segmentText.match(pattern);
      if (match && match.index !== undefined) {
        const matchedStr = match[0];
        const matchStart = baseOffset + match.index;
        const matchEnd = matchStart + matchedStr.length;

        // Check negation in the surrounding clause
        const clauseStart = Math.max(0, match.index - 40);
        const clauseEnd = Math.min(segmentText.length, match.index + matchedStr.length + 40);
        const clause = segmentText.substring(clauseStart, clauseEnd);

        const negationResult = checkSymptomNegation(clause, matchedStr);

        // If negated and NOT an innate negative symptom, do NOT flag!
        if (negationResult.isNegated && !negationResult.isInnateNegativeSymptom) {
          continue;
        }

        flags.push({
          id: `flag_${rule.id}_${flagCounter++}`,
          ruleId: rule.id,
          category: rule.category,
          title: rule.title,
          quote: matchedStr,
          offsets: [matchStart, matchEnd],
          sourceUrl: rule.sourceUrl,
          guidance: `Mentioned: "${matchedStr}". ${rule.guidanceText}`,
          acknowledged: false
        });
        break; // matched this rule once for the segment
      }
    }
  }

  return flags;
}
