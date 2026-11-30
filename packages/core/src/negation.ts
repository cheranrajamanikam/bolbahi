/**
 * Multilingual Negation handling and scoping across 5 Indian languages + English.
 * Critical safety rule: "bukhar nahi hai" / "jwara illa" / "kaichal illai" / "jwaram ledu" / "pani illa"
 * must NOT create a fever symptom.
 * Innate negation phrases ("doodh nahi pi raha", "haalu kudiyuttilla", "paal kudikkavillai", "paalu taagatam ledu", "paal kudikkunnilla")
 * represent an active newborn danger sign (inability to feed).
 */

export interface NegationCheck {
  isNegated: boolean;
  isInnateNegativeSymptom: boolean;
  quote?: string;
  matchedNegativeRule?: string;
}

// Innate negative symptoms across all 5 languages + English
export const INNATE_NEGATIVE_SYMPTOMS: { phrase: string; ruleId: string; title: string }[] = [
  // Hindi
  { phrase: 'doodh nahi pi raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi pee raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi pi rahi', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi pee rahi', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'doodh nahi le raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'feed nahi kar raha', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'ro nahi raha', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'hath pair nahi chala raha', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' },

  // Kannada
  { phrase: 'haalu kudiyuttilla', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'haalu kudiyala', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'ಹಾಲು ಕುಡಿಯುತ್ತಿಲ್ಲ', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'aluttilla', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'ಅಳುತ್ತಿಲ್ಲ', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'chalane illa', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' },

  // Tamil
  { phrase: 'paal kudikkavillai', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'paal kudippathillai', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'பால் குடிக்கவில்லை', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'azhavillai', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'அழவில்லை', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'asaivu illai', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' },

  // Telugu
  { phrase: 'paalu taagadam ledu', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'paalu taagatam ledu', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'పాలు తాగడం లేదు', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'edavadam ledu', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'ఏడవడం లేదు', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'kadalika ledu', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' },

  // Malayalam
  { phrase: 'paal kudikkunnilla', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'പാൽ കുടിക്കുന്നില്ല', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'karayunnilla', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'കരയുന്നില്ല', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'ananakkam illa', ruleId: 'NB_LIMP', title: 'Limp or reduced movement' },

  // English
  { phrase: 'not able to feed', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'unable to feed', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'not feeding', ruleId: 'NB_NOT_FEEDING', title: 'Not able to feed' },
  { phrase: 'weak cry', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' },
  { phrase: 'not crying', ruleId: 'NB_WEAK_CRY', title: 'Weak or absent cry' }
];

export function checkSymptomNegation(text: string, symptomKeyword: string): NegationCheck {
  const lowerText = text.toLowerCase();
  const lowerKeyword = symptomKeyword.toLowerCase();

  // 1. Check if the symptom keyword itself is part of an innate negative danger sign
  for (const item of INNATE_NEGATIVE_SYMPTOMS) {
    if (item.phrase.toLowerCase().includes(lowerKeyword) && lowerText.includes(item.phrase.toLowerCase())) {
      return {
        isNegated: false,
        isInnateNegativeSymptom: true,
        quote: item.phrase,
        matchedNegativeRule: item.ruleId
      };
    }
  }

  // 2. Check local negation window around symptom keyword
  const keywordIdx = lowerText.indexOf(lowerKeyword);
  if (keywordIdx === -1) {
    return { isNegated: false, isInnateNegativeSymptom: false };
  }

  const windowStart = Math.max(0, keywordIdx - 40);
  const windowEnd = Math.min(lowerText.length, keywordIdx + lowerKeyword.length + 40);
  const windowText = lowerText.substring(windowStart, windowEnd);

  // Multilingual negation patterns
  const negationPatterns = [
    // Hindi: "bukhar nahi hai", "nahi hai bukhar", "koi bukhar nahi"
    new RegExp(`${lowerKeyword}\\s+(bhi\\s+)?(nahi|nahin|nhi|kuch\\s+nahi|nahi\\s+hai|nahin\\s+hai|नहीं|नहीं\\s+है)`, 'i'),
    new RegExp(`(nahi|nahin|nhi|koi\\s+nahi|no|without|denies|नहीं)\\s+(bhi\\s+)?${lowerKeyword}`, 'i'),

    // Kannada: "jwara illa", "illa jwara", "rakthasrava illa"
    new RegExp(`${lowerKeyword}\\s+(bhi\\s+)?(illa|illave\\s+illa|ಇಲ್ಲ)`, 'i'),
    new RegExp(`(illa|illave\\s+illa|ಇಲ್ಲ)\\s+${lowerKeyword}`, 'i'),

    // Tamil: "kaichal illai", "illai kaichal", "rathapokku illai"
    new RegExp(`${lowerKeyword}\\s+(illai|kidayathu|இல்லை)`, 'i'),
    new RegExp(`(illai|kidayathu|இல்லை)\\s+${lowerKeyword}`, 'i'),

    // Telugu: "jwaram ledu", "ledu jwaram", "rakthasravam ledu"
    new RegExp(`${lowerKeyword}\\s+(ledu|kaadu|లేదు)`, 'i'),
    new RegExp(`(ledu|kaadu|లేదు)\\s+${lowerKeyword}`, 'i'),

    // Malayalam: "pani illa", "illa pani", "rakthasravam illa"
    new RegExp(`${lowerKeyword}\\s+(illa|illathe|ഇല്ല)`, 'i'),
    new RegExp(`(illa|illathe|ഇല്ല)\\s+${lowerKeyword}`, 'i'),

    // English: "no fever", "fever absent", "denies headache"
    new RegExp(`\\b(no|not|none|absent|denies|without)\\s+${lowerKeyword}\\b`, 'i'),
    new RegExp(`\\b${lowerKeyword}\\s+(is\\s+absent|not\\s+present|denied)\\b`, 'i')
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
