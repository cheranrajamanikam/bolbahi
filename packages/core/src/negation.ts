/**
 * Negation handling and scoping.
 * Critical safety rule: "bukhar nahi hai" must NOT create a fever symptom.
 * Innate negation phrases ("doodh nahi pi raha") represent a positive danger sign (refusal to feed).
 */

export interface NegationCheck {
  isNegated: boolean;
  isInnateNegativeSymptom: boolean;
  quote?: string;
  matchedNegativeRule?: string;
}

// Phrases where negation actually asserts a danger sign / symptom
export const INNATE_NEGATIVE_SYMPTOMS: { phrase: string; ruleId: string; title: string }[] = [
  { phrase: 'doodh nahi pi raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi pee raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi pi rahi', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi pee rahi', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi le raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi le rahi', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'feed nahi kar raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'feed nahi le raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'not able to feed', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'not feeding', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'ro nahi raha', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'ro nahi rahi', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'cry nahi kar raha', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'not crying', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'hath pair nahi chala raha', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' },
  { phrase: 'koi harkat nahi hai', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' },
  { phrase: 'movement nahi hai', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' }
];

// Common Hindi/English negation markers
export const NEGATION_MARKERS = [
  'nahi', 'nahin', 'nhi', 'nahi hai', 'nahin hai', 'nhi hai',
  'koi nahi', 'kuch nahi', 'bilkul nahi',
  'no', 'not', 'none', 'neither', 'without', 'absent', 'denies'
];

/**
 * Checks if a symptom mention within a sentence or clause is negated.
 * Returns whether it is negated, or if it is an innate negative symptom.
 */
export function checkSymptomNegation(text: string, symptomKeyword: string): NegationCheck {
  const lowerText = text.toLowerCase();
  const lowerKeyword = symptomKeyword.toLowerCase();

  // 1. First check if it matches an innate negative danger sign
  for (const item of INNATE_NEGATIVE_SYMPTOMS) {
    if (lowerText.includes(item.phrase)) {
      return {
        isNegated: false,
        isInnateNegativeSymptom: true,
        quote: item.phrase,
        matchedNegativeRule: item.ruleId
      };
    }
  }

  // 2. Check for local negation around the symptom keyword
  const keywordIdx = lowerText.indexOf(lowerKeyword);
  if (keywordIdx === -1) {
    return { isNegated: false, isInnateNegativeSymptom: false };
  }

  // Look up to 35 characters before and after the keyword
  const windowStart = Math.max(0, keywordIdx - 35);
  const windowEnd = Math.min(lowerText.length, keywordIdx + lowerKeyword.length + 35);
  const windowText = lowerText.substring(windowStart, windowEnd);

  // Check patterns like:
  // "bukhar nahi hai", "bukhar bilkul nahi hai", "nahi hai bukhar", "no fever", "fever absent"
  const negationPatterns = [
    new RegExp(`${lowerKeyword}\\s+(bhi\\s+)?(nahi|nahin|nhi|kuch\\s+nahi)`, 'i'),
    new RegExp(`(nahi|nahin|nhi|koi|no|without|denies)\\s+(bhi\\s+)?${lowerKeyword}`, 'i'),
    new RegExp(`${lowerKeyword}\\s+hai\\s+nahi`, 'i'),
    new RegExp(`${lowerKeyword}\\s+nahi\\s+hai`, 'i')
  ];

  for (const pattern of negationPatterns) {
    const match = windowText.match(pattern);
    if (match) {
      return {
        isNegated: true,
        isInnateNegativeSymptom: false,
        quote: match[0]
      };
    }
  }

  return { isNegated: false, isInnateNegativeSymptom: false };
}
