import { en } from './en';
import { hi } from './hi';
import { kn } from './kn';
import { ta } from './ta';
import { te } from './te';
import { ml } from './ml';
import { Language, NativeLanguageOption, TranslationDictionary } from './types';

export type { Language, NativeLanguageOption, TranslationDictionary };

export const NATIVE_LANGUAGES: NativeLanguageOption[] = [
  { code: 'hi', nativeLabel: 'हिन्दी', englishName: 'Hindi', bcp47: 'hi-IN', uiVerifiedByNativeSpeaker: false },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ', englishName: 'Kannada', bcp47: 'kn-IN', uiVerifiedByNativeSpeaker: false },
  { code: 'ta', nativeLabel: 'தமிழ்', englishName: 'Tamil', bcp47: 'ta-IN', uiVerifiedByNativeSpeaker: false },
  { code: 'te', nativeLabel: 'తెలుగు', englishName: 'Telugu', bcp47: 'te-IN', uiVerifiedByNativeSpeaker: false },
  { code: 'ml', nativeLabel: 'മലയാളം', englishName: 'Malayalam', bcp47: 'ml-IN', uiVerifiedByNativeSpeaker: false },
  { code: 'en', nativeLabel: 'English', englishName: 'English', bcp47: 'en-IN', uiVerifiedByNativeSpeaker: true }
];

function withFallback(dict: Partial<TranslationDictionary>): TranslationDictionary {
  return { ...en, ...dict };
}

export const translations: Record<Language, TranslationDictionary> = {
  hi: withFallback(hi),
  kn: withFallback(kn),
  ta: withFallback(ta),
  te: withFallback(te),
  ml: withFallback(ml),
  en
};

export function getTranslation(lang: Language): TranslationDictionary {
  return translations[lang] || translations.en;
}

export function getLocaleForLanguage(lang: Language): string {
  return NATIVE_LANGUAGES.find((l) => l.code === lang)?.bcp47 || 'en-IN';
}

export function formatLocalizedNumber(value: number, lang: Language): string {
  try {
    return new Intl.NumberFormat(getLocaleForLanguage(lang)).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocalizedDate(
  dateInput: string | Date,
  lang: Language,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
): string {
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (Number.isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat(getLocaleForLanguage(lang), options).format(d);
  } catch {
    return String(dateInput);
  }
}

export function getLocalizedTimeGreeting(lang: Language): string {
  const t = getTranslation(lang);
  const hour = new Date().getHours();
  if (hour < 5) return t.greetingNight;
  if (hour < 12) return t.greetingMorning;
  if (hour < 17) return t.greetingAfternoon;
  if (hour < 21) return t.greetingEvening;
  return t.greetingNight;
}

export function getLocalizedStatusLabel(status: string, lang: Language): string {
  const t = getTranslation(lang);
  switch (status) {
    case 'captured':
      return t.statusCaptured;
    case 'incomplete':
      return t.statusIncomplete;
    case 'awaiting_review':
      return t.statusAwaitingReview;
    case 'ready_for_confirmation':
      return t.statusReadyForConfirmation;
    case 'confirmed':
      return t.statusConfirmed;
    case 'draft':
      return t.statusDraft;
    default:
      return status.replace(/_/g, ' ');
  }
}

export function getLocalizedBeneficiaryTypeLabel(type: string | undefined, lang: Language): string {
  const t = getTranslation(lang);
  switch (type) {
    case 'pregnant_woman':
      return t.typePregnantWoman;
    case 'newborn':
      return t.typeNewborn;
    case 'child':
      return t.typeChild;
    case 'general':
      return t.typeGeneral;
    default:
      return t.typeUnspecified;
  }
}

export function getLocalizedCertaintyLabel(certainty: string, lang: Language): string {
  const t = getTranslation(lang);
  switch (certainty) {
    case 'Explicit':
      return t.certaintyExplicit;
    case 'Uncertain':
      return t.certaintyUncertain;
    case 'Missing':
      return t.certaintyMissing;
    case 'Conflicting':
      return t.certaintyConflicting;
    case 'Human-confirmed':
      return t.certaintyHumanConfirmed;
    default:
      return certainty;
  }
}

export function getLocalizedFieldLabel(field: string, lang: Language, fallback?: string): string {
  const t = getTranslation(lang);
  switch (field) {
    case 'name':
      return t.editNameLabel;
    case 'beneficiaryType':
      return t.editTypeLabel;
    case 'place':
      return t.editLocationLabel;
    case 'gestation':
      return t.editGestationLabel;
    case 'age':
      return t.editAgeLabel;
    case 'symptoms':
      return t.symptoms.replace(/[:：]$/, '');
    case 'vaccinationsGiven':
    case 'vaccinationsPlanned':
      return t.vaccinations.replace(/[:：]$/, '');
    case 'followUp':
      return t.editFollowUpLabel;
    default:
      return fallback || field;
  }
}

export function getLocalizedIssueMessage(code: string, fallback: string, lang: Language): string {
  if (lang === 'en') return fallback;
  const map: Record<string, Partial<Record<Language, string>>> = {
    MISSING_NAME: {
      hi: 'लाभार्थी का नाम नहीं बताया गया है।',
      kn: 'ಫಲಾನುಭವಿಯ ಹೆಸರು ಇನ್ನೂ ತಿಳಿಸಲಾಗಿಲ್ಲ.',
      ta: 'பயனாளியின் பெயர் இன்னும் சொல்லப்படவில்லை.',
      te: 'లబ్ధిదారు పేరు ఇంకా చెప్పలేదు.',
      ml: 'ഗുണഭോക്താവിന്റെ പേര് ഇതുവരെ പറഞ്ഞിട്ടില്ല.'
    },
    MISSING_LOCATION: {
      hi: 'गाँव या स्थान का नाम अभी नहीं बताया गया है।',
      kn: 'ಗ್ರಾಮ ಅಥವಾ ಸ್ಥಳ ಇನ್ನೂ ತಿಳಿಸಲಾಗಿಲ್ಲ.',
      ta: 'கிராமம் அல்லது இடம் இன்னும் குறிப்பிடப்படவில்லை.',
      te: 'గ్రామం లేదా ప్రదేశం ఇంకా పేర్కొనలేదు.',
      ml: 'ഗ്രാമം അല്ലെങ്കിൽ സ്ഥലം ഇതുവരെ പറഞ്ഞിട്ടില്ല.'
    },
    MISSING_PLACE: {
      hi: 'गाँव या स्थान का नाम अभी नहीं बताया गया है।',
      kn: 'ಗ್ರಾಮ ಅಥವಾ ಸ್ಥಳ ಇನ್ನೂ ತಿಳಿಸಲಾಗಿಲ್ಲ.',
      ta: 'கிராமம் அல்லது இடம் இன்னும் குறிப்பிடப்படவில்லை.',
      te: 'గ్రామం లేదా ప్రదేశం ఇంకా పేర్కొనలేదు.',
      ml: 'ഗ്രാമം അല്ലെങ്കിൽ സ്ഥലം ഇതുവരെ പറഞ്ഞിട്ടില്ല.'
    },
    MISSING_GESTATION_OR_AGE: {
      hi: 'गर्भावस्था अवधि या बच्चे की आयु अभी नहीं बताई गई है।',
      kn: 'ಗರ್ಭಾವಸ್ಥೆ ಅಥವಾ ಮಗುವಿನ ವಯಸ್ಸು ಇನ್ನೂ ತಿಳಿಸಲಾಗಿಲ್ಲ.',
      ta: 'கர்ப்ப காலம் அல்லது குழந்தை வயது இன்னும் சொல்லப்படவில்லை.',
      te: 'గర్భధారణ కాలం లేదా పిల్లల వయసు ఇంకా చెప్పలేదు.',
      ml: 'ഗർഭകാലം അല്ലെങ്കിൽ കുട്ടിയുടെ പ്രായം ഇതുവരെ പറഞ്ഞിട്ടില്ല.'
    }
  };
  return map[code]?.[lang] || fallback;
}
