/**
 * Multilingual Rule-based danger sign detection from official MoHFW documents:
 * 1. Maternal: GoI Recommended Casesheets for Labour Room & Obstetric Register (Dakshata)
 *    Source: https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf
 * 2. Newborn: MoHFW Home Based Care for Young Child (HBYC/HBNC) Job Aid for ASHA
 *    Source: https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf
 *
 * Rules only across 5 Indian languages + English: Hindi, Kannada, Tamil, Telugu, Malayalam, English.
 * Strictly checks negation (e.g. "bukhar nahi hai" / "jwara illa" will NOT trigger fever).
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
    title: 'Vaginal bleeding / Khoon aana / Rakthasrava',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['bleeding', 'khoon', 'raktasrav', 'rakthasrava', 'rathapokku', 'రక్తస్రావం', 'இரத்தப்போக்கு', 'രക്തസ്രാവം'],
    patterns: [
      /(vaginal\s+bleeding|heavy\s+bleeding|bleeding\s+ho\s+rahi|khoon\s+aa\s+raha|khoon\s+gir|raktasrav|खून\s+(?:आ|गिर|बह))/i,
      /(rakthasrava|raktha\s+hoguttide|ರಕ್ತಸ್ರಾವ|రక్తస్రావం|rathapokku|ratham\s+varugirathu|இரத்தப்போக்கு|rakthasravam|രക്തസ്രാവം)/i,
      /(?<!nose\s)(?<!gum\s)\bbleeding\b(?!\s+(?:gums?|nose))/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for maternal hemorrhage risk.'
  },
  {
    id: 'MAT_HIGH_FEVER',
    category: 'maternal',
    title: 'High fever / Tez bukhar / Tivra jwara',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['high fever', 'tez bukhar', 'tivra jwara', 'adhiga kaichal', 'teevra jwaram', 'theevra pani'],
    patterns: [
      /(tez\s+bukhar|high\s+fever|bahut\s+tez\s+bukhar|तेज़\s+बुखार|10[2-5](\.\d+)?\s*(degree|f)?)/i,
      /(tivra\s+jwara|tumba\s+jwara|ತೀವ್ರ\s+ಜ್ವರ|athi\s+kaichal|adhiga\s+kaichal|அதிக\s+காய்ச்சல்)/i,
      /(teevra\s+jwaram|ekkuva\s+jwaram|తీవ్ర\s+జ్వరం|kaduutha\s+pani|theevra\s+pani|കടുത്ത\s+പനി)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for suspected maternal infection or sepsis.'
  },
  {
    id: 'MAT_SEVERE_HEADACHE_BLURRED_VISION',
    category: 'maternal',
    title: 'Severe headache or blurred vision',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['headache', 'sar dard', 'blurred vision', 'tale novu', 'thalaivali', 'tala noppi'],
    patterns: [
      /(tez\s+sar\s+dard|severe\s+headache|dhundhla\s+dikh|blurred\s+vision|सिर\s+दर्द)/i,
      /(tivra\s+tale\s+novu|tale\s+novu|ತಲೆನೋವು|kaduina\s+thalaivali|பார்வை\s+மங்கல்)/i,
      /(teevra\s+tala\s+noppi|తలనొప్పి|kaduutha\s+thalavedana|തലവേദന)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for suspected severe pre-eclampsia.'
  },
  {
    id: 'MAT_CONVULSIONS',
    category: 'maternal',
    title: 'Convulsions or fits / Daure / Jhatke',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['daura', 'daure', 'fits', 'convulsions', 'jhatka', 'valippu', 'moorcha'],
    patterns: [
      /(daura|daure|fits|convulsions|jhatke|jhatka|दौरे|ಫಿಟ್ಸ್|valippu|வலிப்பு|moorcha|మూర్ఛ|ഫിറ്റ്സ്)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for eclampsia emergency.'
  },
  {
    id: 'MAT_PROM_PRETERM',
    category: 'maternal',
    title: 'Premature rupture of membranes / Paani chhootna',
    sourceUrl: 'https://nhm.gov.in/images/pdf/Dakshata_Implementation/GoI_Recommended_Casesheets_LR_Register_Reporting_Tool/Case-sheet-L2.pdf',
    keywords: ['water broke', 'paani chhoota', 'fluid leak', 'panikkudam', 'neellu povadam'],
    patterns: [
      /(paani\s+chhoot|water\s+broke|fluid\s+leak|पानी\s+छूटना|neeru\s+hoguttide|ನೀರು\s+ಸೋರುವಿಕೆ)/i,
      /(panikkudam|பனிக்குடம்|neellu\s+povadam|నీళ్లు\s+పోవడం|vellam\s+pokal|വെള്ളം\s+പോകൽ)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for premature membrane rupture.'
  },

  // --- NEWBORN DANGER SIGNS (HBYC / HBNC) ---
  {
    id: 'NB_NOT_FEEDING',
    category: 'newborn',
    title: 'Not able to feed / Doodh nahi pee raha',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['not feeding', 'doodh nahi pi raha', 'haalu kudiyuttilla', 'paal kudikkavillai', 'paalu taagadam ledu', 'paal kudikkunnilla'],
    patterns: [
      /(doodh\s+nahi\s+p[ie]|feed\s+nahi|not\s+able\s+to\s+feed|not\s+feeding|दूध\s+नहीं\s+पी\s+रहा)/i,
      /(haalu\s+kudiyuttilla|haalu\s+kudiyala|ಹಾಲು\s+ಕುಡಿಯುತ್ತಿಲ್ಲ)/i,
      /(paal\s+kudikkavillai|paal\s+kudippathillai|பால்\s+குடிக்கவில்லை)/i,
      /(paalu\s+taagadam\s+ledu|paalu\s+taagatam\s+ledu|పాలు\s+తాగడం\s+లేదు)/i,
      /(paal\s+kudikkunnilla|പാൽ\s+കുടിക്കുന്നില്ല)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for inability to feed in newborn.'
  },
  {
    id: 'NB_WEAK_CRY',
    category: 'newborn',
    title: 'Weak cry or limp / Kamzor rona',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['weak cry', 'kamzor ro raha', 'aluttilla', 'azhavillai', 'edavadam ledu', 'karayunnilla'],
    patterns: [
      /(kamzor\s+ro|weak\s+cry|dheela\s+pad|limp|no\s+cry|bahut\s+sust|कमज़ोर\s+रोना)/i,
      /(aluttilla|susthu|ಅಳುತ್ತಿಲ್ಲ|azhavillai|soorvu|அழவில்லை)/i,
      /(edavadam\s+ledu|neerasam|ఏడవడం\s+లేదు|karayunnilla|thalarnnu|കരയുന്നില്ല)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for severe newborn lethargy or weak cry.'
  },
  {
    id: 'NB_FAST_BREATHING',
    category: 'newborn',
    title: 'Fast or difficult breathing / Pasli chalna',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['fast breathing', 'tez saans', 'veegada usirata', 'vegamana moochu', 'veeganga shvasa'],
    patterns: [
      /(tez\s+saans|fast\s+breathing|pasli\s+chal|chest\s+indrawing|तेज़\s+सांस)/i,
      /(veegada\s+usirata|ವೇಗದ\s+ಉಸಿರಾಟ|vegamana\s+moochu|வேகமான\s+மூச்சு)/i,
      /(veeganga\s+shvasa|వేగంగా\s+శ్వాస|veegathilulla\s+shwasam|വേഗത്തിലുള്ള\s+ശ്വാസം)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer immediately for acute respiratory distress.'
  },
  {
    id: 'NB_TEMP_ABNORMAL',
    category: 'newborn',
    title: 'Feels abnormally hot or cold / Sharir thanda',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['body cold', 'sharir thanda', 'deha thannagide', 'udal kulirnthu', 'shareeram challaga'],
    patterns: [
      /(sharir\s+thanda|body\s+cold|feels\s+cold|thanda\s+pad|शरीर\s+ठंडा)/i,
      /(deha\s+thannagide|ದೇಹ\s+ತಣ್ಣಗಾಗಿದೆ|udal\s+kulirnthu|உடல்\s+குளிர்ந்து)/i,
      /(shareeram\s+challaga|శరీరం\s+చల్లగా|shareeram\s+thanuthu|ശരീരം\s+തണുത്തു)/i
    ],
    guidanceText: 'Per MoHFW guidance, warm the newborn skin-to-skin (KMC) and inform the ANM or refer.'
  },
  {
    id: 'NB_JAUNDICE_DEEP',
    category: 'newborn',
    title: 'Yellow palms or soles / Hatheli aur talwe peele',
    sourceUrl: 'https://hbnc-hbyc.mohfw.gov.in/assets/document/English-Job%20Aid%20for%20ASHA%20on%20HBYC.pdf',
    keywords: ['yellow palms', 'yellow soles', 'peele talwe', 'haladi', 'manjal', 'pasupu'],
    patterns: [
      /(hatheli.*peel|talw.*peel|yellow\s+palm|yellow\s+sole|deep\s+jaundice|हथेली\s+पीली)/i,
      /(haladi|ಅಂಗೈ\s+ಹಳದಿ|manjal|உள்ளங்கை\s+மஞ்சள்|pasupu|అరచేయి\s+పసుపు|manja|ഉള്ളംകൈ\s+മഞ്ഞ)/i
    ],
    guidanceText: 'Per MoHFW guidance, inform the ANM or refer for severe pathological neonatal jaundice.'
  }
];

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

        // Check surrounding negation
        const clauseStart = Math.max(0, match.index - 40);
        const clauseEnd = Math.min(segmentText.length, match.index + matchedStr.length + 40);
        const clause = segmentText.substring(clauseStart, clauseEnd);

        const negationResult = checkSymptomNegation(clause, matchedStr);

        // If negated and NOT an innate negative symptom, do NOT flag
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
        break;
      }
    }
  }

  return flags;
}
