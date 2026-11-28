/**
 * Hindi and English number word parsing and conversion.
 */

export const HINDI_NUMBER_WORDS: Record<string, number> = {
  // 0 - 20
  'shunya': 0, 'zero': 0,
  'ek': 1, 'one': 1, 'pehla': 1, 'first': 1, '1st': 1,
  'do': 2, 'two': 2, 'doosra': 2, 'second': 2, '2nd': 2,
  'teen': 3, 'tin': 3, 'three': 3, 'teesra': 3, 'third': 3, '3rd': 3,
  'char': 4, 'chaar': 4, 'four': 4, 'chautha': 4, 'fourth': 4, '4th': 4,
  'paanch': 5, 'panch': 5, 'five': 5, 'paanchva': 5, 'fifth': 5, '5th': 5,
  'chhe': 6, 'che': 6, 'six': 6, 'chatha': 6, 'sixth': 6, '6th': 6,
  'saat': 7, 'sat': 7, 'seven': 7, 'saatva': 7, 'seventh': 7, '7th': 7,
  'aath': 8, 'ath': 8, 'eight': 8, 'aathva': 8, 'eighth': 8, '8th': 8,
  'nau': 9, 'nine': 9, 'nauva': 9, 'ninth': 9, '9th': 9,
  'das': 10, 'ten': 10, 'dasva': 10, 'tenth': 10, '10th': 10,
  'gyarah': 11, 'eleven': 11,
  'barah': 12, 'twelve': 12,
  'terah': 13, 'thirteen': 13,
  'chaudah': 14, 'choudah': 14, 'fourteen': 14,
  'pandrah': 15, 'fifteen': 15,
  'solah': 16, 'sixteen': 16,
  'satrah': 17, 'seventeen': 17,
  'atharah': 18, 'athara': 18, 'eighteen': 18,
  'unnees': 19, 'nineteen': 19,
  'bees': 20, 'twenty': 20,
  'ikkees': 21, 'twenty-one': 21,
  'baees': 22, 'twenty-two': 22,
  'teees': 23, 'twenty-three': 23,
  'chaubees': 24, 'twenty-four': 24,
  'pachchees': 25, 'pachis': 25, 'twenty-five': 25,
  'chhabbees': 26, 'twenty-six': 26,
  'sattaees': 27, 'twenty-seven': 27,
  'atthaees': 28, 'twenty-eight': 28,
  'untees': 29, 'twenty-nine': 29,
  'tees': 30, 'thirty': 30,
  'iktees': 31, 'thirty-one': 31,
  'battees': 32, 'thirty-two': 32,
  'tentees': 33, 'thirty-three': 33,
  'chauntees': 34, 'thirty-four': 34,
  'paintees': 35, 'thirty-five': 35,
  'chhattees': 36, 'thirty-six': 36,
  'saintees': 37, 'thirty-seven': 37,
  'adtees': 38, 'thirty-eight': 38,
  'untalees': 39, 'thirty-nine': 39,
  'chalees': 40, 'forty': 40,
  'pachaas': 50, 'fifty': 50,
  'saath': 60, 'sixty': 60,
  'sattar': 70, 'seventy': 70,
  'assee': 80, 'eighty': 80,
  'nabbe': 90, 'ninety': 90,
  'sau': 100, 'hundred': 100
};

export const NUMBER_WORD_TO_HINDI_NAME: Record<number, string> = {
  0: 'shunya', 1: 'ek', 2: 'do', 3: 'teen', 4: 'chaar', 5: 'paanch',
  6: 'chhe', 7: 'saat', 8: 'aath', 9: 'nau', 10: 'das',
  11: 'gyarah', 12: 'barah', 13: 'terah', 14: 'chaudah', 15: 'pandrah',
  16: 'solah', 17: 'satrah', 18: 'atharah', 19: 'unnees', 20: 'bees',
  21: 'ikkees', 22: 'baees', 24: 'chaubees', 25: 'pachchees',
  28: 'atthaees', 30: 'tees', 32: 'battees', 36: 'chhattees', 40: 'chalees'
};

export function parseNumberWordOrDigit(token: string): number | null {
  const clean = token.toLowerCase().trim().replace(/[.,!?;:]/g, '');
  if (/^\d+(\.\d+)?$/.test(clean)) {
    return parseFloat(clean);
  }
  if (HINDI_NUMBER_WORDS[clean] !== undefined) {
    return HINDI_NUMBER_WORDS[clean];
  }
  return null;
}

export function formatNumberWithSpokenHindi(num: number, unit?: string): string {
  const hindiName = NUMBER_WORD_TO_HINDI_NAME[num];
  const unitStr = unit ? ` ${unit}` : '';
  if (hindiName) {
    return `${num}${unitStr}, ${hindiName}${unitStr}`;
  }
  return `${num}${unitStr}`;
}
