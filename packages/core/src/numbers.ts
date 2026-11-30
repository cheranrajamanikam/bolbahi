/**
 * Multilingual number word parsing and conversion across 5 Indian languages + English:
 * Hindi, Kannada, Tamil, Telugu, Malayalam, English.
 * Supports both Latin transliteration and native Indic scripts.
 */

import { SupportedLanguage } from './types.js';

export const MULTILINGUAL_NUMBER_WORDS: Record<string, number> = {
  // English
  'zero': 0, 'one': 1, 'first': 1, '1st': 1,
  'two': 2, 'second': 2, '2nd': 2,
  'three': 3, 'third': 3, '3rd': 3,
  'four': 4, 'fourth': 4, '4th': 4,
  'five': 5, 'fifth': 5, '5th': 5,
  'six': 6, 'sixth': 6, '6th': 6,
  'seven': 7, 'seventh': 7, '7th': 7,
  'eight': 8, 'eighth': 8, '8th': 8,
  'nine': 9, 'ninth': 9, '9th': 9,
  'ten': 10, 'tenth': 10, '10th': 10,
  'eleven': 11, 'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15,
  'sixteen': 16, 'seventeen': 17, 'eighteen': 18, 'nineteen': 19, 'twenty': 20,
  'twenty-one': 21, 'twenty-two': 22, 'twenty-eight': 28, 'thirty': 30,

  // Hindi (Transliterated & Devanagari)
  'shunya': 0, 'शून्य': 0,
  'ek': 1, 'pehla': 1, 'एक': 1, 'पहला': 1, 'पहली': 1,
  'do': 2, 'doosra': 2, 'दो': 2, 'दूसरा': 2, 'दूसरी': 2,
  'teen': 3, 'teesra': 3, 'tin': 3, 'तीन': 3, 'तीसरा': 3, 'तीसरी': 3,
  'char': 4, 'chaar': 4, 'chautha': 4, 'चार': 4, 'चौथा': 4,
  'paanch': 5, 'panch': 5, 'paanchva': 5, 'पांच': 5, 'पाँच': 5,
  'chhe': 6, 'che': 6, 'छह': 6, 'छः': 6,
  'saat': 7, 'sat': 7, 'सात': 7,
  'aath': 8, 'ath': 8, 'आठ': 8,
  'nau': 9, 'नौ': 9,
  'das': 10, 'दस': 10,
  'gyarah': 11, 'ग्यारह': 11,
  'barah': 12, 'बारह': 12,
  'terah': 13, 'तेरह': 13,
  'chaudah': 14, 'choudah': 14, 'चौदह': 14,
  'pandrah': 15, 'पंद्रह': 15,
  'solah': 16, 'सोलह': 16,
  'satrah': 17, 'सत्रह': 17,
  'atharah': 18, 'अट्ठारह': 18,
  'unnees': 19, 'उन्नीस': 19,
  'bees': 20, 'बीस': 20,
  'ikkees': 21, 'इक्कीस': 21,
  'baees': 22, 'बाईस': 22,
  'chaubees': 24, 'चौबीस': 24,
  'pachis': 25, 'पच्चीस': 25,
  'atthaees': 28, 'अट्ठाईस': 28,
  'tees': 30, 'तीस': 30,

  // Kannada (Transliterated & Kannada Script)
  'ondu': 1, 'modalu': 1, 'modalane': 1, 'ಒಂದು': 1, 'ಮೊದಲನೇ': 1, 'ಮೊದಲು': 1,
  'eradu': 2, 'eradane': 2, 'ಎರಡು': 2, 'ಎರಡನೇ': 2,
  'mooru': 3, 'moorane': 3, 'ಮೂರು': 3, 'ಮೂರನೇ': 3,
  'naalku': 4, 'naalkane': 4, 'ನಾಲ್ಕು': 4, 'ನಾಲ್ಕನೇ': 4,
  'aidu': 5, 'aidane': 5, 'ಐದು': 5, 'ಐದನೇ': 5,
  'aaru': 6, 'aarane': 6, 'ಆರು': 6, 'ಆರನೇ': 6,
  'eelu': 7, 'eelane': 7, 'ಏಳು': 7, 'ಏಳನೇ': 7,
  'entu': 8, 'entane': 8, 'ಎಂಟು': 8, 'ಎಂಟನೇ': 8,
  'ombattu': 9, 'ಒಂಬತ್ತು': 9,
  'hattu': 10, 'ಹತ್ತು': 10,
  'hadinondu': 11, 'ಹನ್ನೊಂದು': 11,
  'hadineradu': 12, 'ಹನ್ನೆರಡು': 12,
  'hadimooru': 13, 'ಹದಿಮೂರು': 13,
  'hadinaalku': 14, 'ಹದಿನಾಲ್ಕು': 14,
  'hadinaidu': 15, 'ಹದಿನೈದು': 15,
  'ippattu': 20, 'ಇಪ್ಪತ್ತು': 20,
  'ippattentu': 28, 'ಇಪ್ಪತ್ತೆಂಟು': 28,
  'moovattu': 30, 'ಮೂವತ್ತು': 30,

  // Tamil (Transliterated & Tamil Script)
  'ondru': 1, 'muthal': 1, 'ஒன்று': 1, 'முதல்': 1,
  'irandu': 2, 'irandavathu': 2, 'இரண்டு': 2, 'இரண்டாவது': 2,
  'moondru': 3, 'moonu': 3, 'moondravathu': 3, 'மூன்று': 3, 'மூன்றாவது': 3,
  'naangu': 4, 'naalu': 4, 'naangavathu': 4, 'நான்கு': 4, 'நான்காவது': 4,
  'ainthu': 5, 'anju': 5, 'ainthavathu': 5, 'ஐந்து': 5, 'ஐந்தாவது': 5,
  'aaravathu': 6, 'ஆறு': 6, 'ஆறாவது': 6,
  'eezha': 7, 'yezhu': 7, 'ஏழு': 7, 'ஏழாவது': 7,
  'ettu': 8, 'ettavathu': 8, 'எட்டு': 8, 'எட்டாவது': 8,
  'onbathu': 9, 'ஒன்பது': 9,
  'pathu': 10, 'பத்து': 10,
  'pathinondru': 11, 'பதினொன்று': 11,
  'pannirandu': 12, 'பன்னிரண்டு': 12,
  'pathimoondru': 13, 'pathinaangu': 14, 'பதினான்கு': 14,
  'pathinainthu': 15, 'பதினைந்து': 15,
  'irubathu': 20, 'இருபது': 20,
  'irubathettu': 28, 'இருபத்தெட்டு': 28,
  'muppathu': 30, 'முப்பது': 30,

  // Telugu (Transliterated & Telugu Script)
  'okati': 1, 'modati': 1, 'ఒకటి': 1, 'మొదటి': 1,
  'rendu': 2, 'rendava': 2, 'రెండు': 2, 'రెండవ': 2,
  'moodu': 3, 'moodava': 3, 'మూడు': 3, 'మూడవ': 3,
  'naalugu': 4, 'naalugava': 4, 'నాలుగు': 4, 'నాలుగవ': 4,
  'aidava': 5, 'ఐదు': 5, 'ఐదవ': 5,
  'aarava': 6, 'ఆరు': 6, 'ఆరవ': 6,
  'eedu': 7, 'yedu': 7, 'ఏడు': 7, 'ఏడవ': 7,
  'enimidi': 8, 'enimidava': 8, 'ఎనిమిది': 8, 'ఎనిమిదవ': 8,
  'tommidi': 9, 'తొమ్మిది': 9,
  'padi': 10, 'పది': 10,
  'padakandu': 11, 'పదకొండు': 11,
  'pannerendu': 12, 'పన్నెండు': 12,
  'padamoodu': 13, 'పదమూడు': 13,
  'padnaalugu': 14, 'పద్నాలుగు': 14,
  'padihenu': 15, 'పదిహేను': 15,
  'iravai': 20, 'ఇరవై': 20,
  'iravai enimidi': 28, 'ఇరవై ఎనిమిది': 28,
  'muppai': 30, 'ముప్పై': 30,

  // Malayalam (Transliterated & Malayalam Script)
  'onnu': 1, 'onnamathe': 1, 'ഒന്ന്': 1, 'ഒന്നാമത്തെ': 1,
  'randu': 2, 'randamathe': 2, 'രണ്ട്': 2, 'രണ്ടാമത്തെ': 2,
  'moonnu': 3, 'moonnamathe': 3, 'മൂന്ന്': 3, 'മൂന്നാമത്തെ': 3,
  'naalamathe': 4, 'നാല്': 4, 'നാലാമത്തെ': 4,
  'anchu': 5, 'anchamathe': 5, 'അഞ്ച്': 5, 'അഞ്ചാമത്തെ': 5,
  'aaramathe': 6, 'ആറ്': 6, 'ആറാമത്തെ': 6,
  'ezhu': 7, 'ezhamathe': 7, 'ഏഴ്': 7, 'ഏഴാമത്തെ': 7,
  'ettamathe': 8, 'എട്ട്': 8, 'എട്ടാമത്തെ': 8,
  'onpathu': 9, 'ഒമ്പത്': 9,
  'പത്ത്': 10,
  'pathinonnu': 11, 'പതിനൊന്ന്': 11,
  'pantrandu': 12, 'പന്ത്രണ്ട്': 12,
  'pathimoonnu': 13, 'പതിമൂന്ന്': 13,
  'pathinaalu': 14, 'പതിനാല്': 14,
  'pathinanchu': 15, 'പതിനഞ്ച്': 15,
  'irupathu': 20, 'ഇരുപത്': 20,
  'irupatheetu': 28, 'ഇരുപത്തെട്ട്': 28,
  'മുപ്പത്': 30
};

// Spoken numbers in each language
const NUMBER_NAMES_BY_LANG: Record<SupportedLanguage, Record<number, string>> = {
  hi: {
    1: 'ek', 2: 'do', 3: 'teen', 4: 'chaar', 5: 'paanch',
    6: 'chhe', 7: 'saat', 8: 'aath', 9: 'nau', 10: 'das',
    14: 'chaudah', 15: 'pandrah', 20: 'bees', 28: 'atthaees'
  },
  kn: {
    1: 'ondu', 2: 'eradu', 3: 'mooru', 4: 'naalku', 5: 'aidu',
    6: 'aaru', 7: 'eelu', 8: 'entu', 9: 'ombattu', 10: 'hattu',
    14: 'hadinaalku', 15: 'hadinaidu', 20: 'ippattu', 28: 'ippattentu'
  },
  ta: {
    1: 'ondru', 2: 'irandu', 3: 'moondru', 4: 'naangu', 5: 'ainthu',
    6: 'aaru', 7: 'yezhu', 8: 'ettu', 9: 'onbathu', 10: 'pathu',
    14: 'pathinaangu', 15: 'pathinainthu', 20: 'irubathu', 28: 'irubathettu'
  },
  te: {
    1: 'okati', 2: 'rendu', 3: 'moodu', 4: 'naalugu', 5: 'aidu',
    6: 'aaru', 7: 'yedu', 8: 'enimidi', 9: 'tommidi', 10: 'padi',
    14: 'padnaalugu', 15: 'padihenu', 20: 'iravai', 28: 'iravai enimidi'
  },
  ml: {
    1: 'onnu', 2: 'randu', 3: 'moonnu', 4: 'naalu', 5: 'anchu',
    6: 'aaru', 7: 'ezhu', 8: 'ettu', 9: 'onpathu', 10: 'pathu',
    14: 'pathinaalu', 15: 'pathinanchu', 20: 'irupathu', 28: 'irupatheetu'
  },
  en: {
    1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five',
    6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten',
    14: 'fourteen', 15: 'fifteen', 20: 'twenty', 28: 'twenty-eight'
  },
  hinglish: {
    1: 'ek', 2: 'do', 3: 'teen', 4: 'chaar', 5: 'paanch',
    6: 'chhe', 7: 'saat', 8: 'aath', 9: 'nau', 10: 'das',
    14: 'chaudah', 15: 'pandrah', 20: 'bees', 28: 'atthaees'
  }
};

export function parseNumberWordOrDigit(token: string): number | null {
  const clean = token.toLowerCase().trim().replace(/[.,!?;:]/g, '');
  if (/^\d+(\.\d+)?$/.test(clean)) {
    return parseFloat(clean);
  }
  if (MULTILINGUAL_NUMBER_WORDS[clean] !== undefined) {
    return MULTILINGUAL_NUMBER_WORDS[clean];
  }
  return null;
}

export function formatNumberWithSpokenHindi(num: number, unit?: string, lang: SupportedLanguage = 'hi'): string {
  const langMap = NUMBER_NAMES_BY_LANG[lang] || NUMBER_NAMES_BY_LANG.hi;
  const wordName = langMap[num];
  const unitStr = unit ? ` ${unit}` : '';
  if (wordName) {
    return `${num}${unitStr}, ${wordName}${unitStr}`;
  }
  return `${num}${unitStr}`;
}
