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
