/**
 * Multilingual readback formatting for speech synthesis and display across:
 * Hindi, Kannada, Tamil, Telugu, Malayalam, and English.
 */

import { BeneficiaryRecord, SupportedLanguage } from './types.js';
import { formatNumberWithSpokenHindi } from './numbers.js';

export function formatRecordForReadback(record: BeneficiaryRecord, lang: SupportedLanguage = 'hi'): string {
  const parts: string[] = [];
  const name = record.fields.name?.value || 'Unknown Beneficiary';

  if (lang === 'kn') {
    parts.push(`ಫಲಾನುಭವಿ: ${name}`);
    if (record.fields.beneficiaryType) {
      const typeMap = { pregnant_woman: 'ಗರ್ಭಿಣಿ ಮಹಿಳೆ', newborn: 'ನವಜಾತ ಶಿಶು', child: 'ಮಗು' };
      parts.push(`ಪ್ರಕಾರ: ${typeMap[record.fields.beneficiaryType.value]}`);
    }
    if (record.fields.gestation) {
      const g = record.fields.gestation.value;
      const unitStr = g.unit === 'months' ? 'ತಿಂಗಳು' : 'ವಾರ';
      parts.push(`ಗರ್ಭಾವಸ್ಥೆ: ${formatNumberWithSpokenHindi(g.value, unitStr, 'kn')}`);
    }
    if (record.fields.age) {
      const a = record.fields.age.value;
      const unitMap = { days: 'ದಿನ', weeks: 'ವಾರ', months: 'ತಿಂಗಳು', years: 'ವರ್ಷ' };
      parts.push(`ವಯಸ್ಸು: ${formatNumberWithSpokenHindi(a.value, unitMap[a.unit], 'kn')}`);
    }
    if (record.dangerFlags.length > 0) {
      parts.push(`ಅಪಾಯದ ಲಕ್ಷಣ: ${record.dangerFlags.map(f => f.title).join(', ')}`);
    }
  } else if (lang === 'ta') {
    parts.push(`பயனாளி: ${name}`);
    if (record.fields.beneficiaryType) {
      const typeMap = { pregnant_woman: 'கர்ப்பிணிப் பெண்', newborn: 'பிறந்த குழந்தை', child: 'குழந்தை' };
      parts.push(`வகை: ${typeMap[record.fields.beneficiaryType.value]}`);
    }
    if (record.fields.gestation) {
      const g = record.fields.gestation.value;
      const unitStr = g.unit === 'months' ? 'மாதங்கள்' : 'வாரங்கள்';
      parts.push(`கர்ப்ப காலம்: ${formatNumberWithSpokenHindi(g.value, unitStr, 'ta')}`);
    }
    if (record.fields.age) {
      const a = record.fields.age.value;
      const unitMap = { days: 'நாட்கள்', weeks: 'வாரங்கள்', months: 'மாதங்கள்', years: 'வருடங்கள்' };
      parts.push(`வயது: ${formatNumberWithSpokenHindi(a.value, unitMap[a.unit], 'ta')}`);
    }
    if (record.dangerFlags.length > 0) {
      parts.push(`ஆபத்து அறிகுறிகள்: ${record.dangerFlags.map(f => f.title).join(', ')}`);
    }
  } else if (lang === 'te') {
    parts.push(`లబ్ధిదారు: ${name}`);
    if (record.fields.beneficiaryType) {
      const typeMap = { pregnant_woman: 'గర్భిణీ స్త్రీ', newborn: 'నవజాత శిశువు', child: 'పిల్లవాడు' };
      parts.push(`రకం: ${typeMap[record.fields.beneficiaryType.value]}`);
    }
    if (record.fields.gestation) {
      const g = record.fields.gestation.value;
      const unitStr = g.unit === 'months' ? 'నెలలు' : 'వారాలు';
      parts.push(`గర్భావస్థ: ${formatNumberWithSpokenHindi(g.value, unitStr, 'te')}`);
    }
    if (record.fields.age) {
      const a = record.fields.age.value;
      const unitMap = { days: 'రోజులు', weeks: 'వారాలు', months: 'నెలలు', years: 'సంవత్సరాలు' };
      parts.push(`వయస్సు: ${formatNumberWithSpokenHindi(a.value, unitMap[a.unit], 'te')}`);
    }
    if (record.dangerFlags.length > 0) {
      parts.push(`ప్రమాద సూచనలు: ${record.dangerFlags.map(f => f.title).join(', ')}`);
    }
  } else if (lang === 'ml') {
    parts.push(`ഗുണഭോക്താവ്: ${name}`);
    if (record.fields.beneficiaryType) {
      const typeMap = { pregnant_woman: 'ഗർഭിണി', newborn: 'നവജാത ശിശു', child: 'കുട്ടി' };
      parts.push(`വിഭാഗം: ${typeMap[record.fields.beneficiaryType.value]}`);
    }
    if (record.fields.gestation) {
      const g = record.fields.gestation.value;
      const unitStr = g.unit === 'months' ? 'മാസങ്ങൾ' : 'ആഴ്ചകൾ';
      parts.push(`ഗർഭകാലം: ${formatNumberWithSpokenHindi(g.value, unitStr, 'ml')}`);
    }
    if (record.fields.age) {
      const a = record.fields.age.value;
      const unitMap = { days: 'ദിവസങ്ങൾ', weeks: 'ആഴ്ചകൾ', months: 'മാസങ്ങൾ', years: 'വർഷങ്ങൾ' };
      parts.push(`പ്രായം: ${formatNumberWithSpokenHindi(a.value, unitMap[a.unit], 'ml')}`);
    }
    if (record.dangerFlags.length > 0) {
      parts.push(`അപകട ലക്ഷണങ്ങൾ: ${record.dangerFlags.map(f => f.title).join(', ')}`);
    }
  } else if (lang === 'en') {
    parts.push(`Beneficiary: ${name}`);
    if (record.fields.beneficiaryType) {
      const typeMap = { pregnant_woman: 'Pregnant Woman', newborn: 'Newborn', child: 'Child' };
      parts.push(`Type: ${typeMap[record.fields.beneficiaryType.value]}`);
    }
    if (record.fields.gestation) {
      const g = record.fields.gestation.value;
      parts.push(`Gestation: ${formatNumberWithSpokenHindi(g.value, g.unit, 'en')}`);
    }
    if (record.fields.age) {
      const a = record.fields.age.value;
      parts.push(`Age: ${formatNumberWithSpokenHindi(a.value, a.unit, 'en')}`);
    }
    if (record.dangerFlags.length > 0) {
      parts.push(`Danger signs: ${record.dangerFlags.map(f => f.title).join(', ')}`);
    }
  } else {
    // Default Hindi / Hinglish
    parts.push(`Laabharthi: ${name}`);
    if (record.fields.beneficiaryType) {
      const typeMap = { pregnant_woman: 'Garbhwati mahila', newborn: 'Navjaat shishu', child: 'Bachha' };
      parts.push(`Prakar: ${typeMap[record.fields.beneficiaryType.value] || record.fields.beneficiaryType.value}`);
    }
    if (record.fields.gestation) {
      const g = record.fields.gestation.value;
      const unitHindi = g.unit === 'months' ? 'mahine' : 'hafte';
      parts.push(`Garbhavastha: ${formatNumberWithSpokenHindi(g.value, unitHindi, 'hi')}`);
    }
    if (record.fields.age) {
      const a = record.fields.age.value;
      const unitHindiMap = { days: 'din', weeks: 'hafte', months: 'mahine', years: 'saal' };
      parts.push(`Umar: ${formatNumberWithSpokenHindi(a.value, unitHindiMap[a.unit] || a.unit, 'hi')}`);
    }
    if (record.dangerFlags.length > 0) {
      parts.push(`Khatre ke nishan: ${record.dangerFlags.map(f => f.title).join(', ')}`);
    }
  }

  return parts.join('. ') + '.';
}
