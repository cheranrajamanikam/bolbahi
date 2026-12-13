/**
 * Conversational Fieldwork Assistant (Listen -> Structure -> Verify -> Reconcile -> Act)
 * Server-side Conversation State Machine:
 *   IDLE -> GREETING -> SPEAKING -> LISTENING -> TRANSCRIBING -> ANALYZING
 *   -> GENERATING_FOLLOWUP -> SPEAKING -> LISTENING -> ... -> CONFIRMING -> COMPLETED
 *   (+ PAUSED, ERROR, RETRY)
 */

import {
  AssistantAction,
  AssistantMessage,
  BeneficiaryRecord,
  ConversationState,
  DueListItem,
  SupportedLanguage,
  VoiceSearchResultItem,
  applyCorrection,
  computeRecordLifecycleStatus,
  detectRecordIssues,
  detectVisitsMentionedInTranscript,
  extractCorrectionNames,
  formatFriendlyIssue,
  generateDayCloseSummary,
  reconcileSession,
  undoLastCorrection
} from '@bolbahi/core';
import { IDataStore } from './storage.js';
import { LLMService } from './llm-service.js';
import { runTranscriptPipeline } from './ai-pipeline.js';

export interface AssistantTurnInput {
  workerId: string;
  sessionId?: string;
  message: string;
  language: SupportedLanguage;
  consentGiven?: boolean;
  idempotencyKey?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export interface AssistantTurnOutput {
  sessionId: string;
  conversationState: ConversationState;
  shouldContinueListening: boolean;
  shouldOpenReview: boolean;
  currentQuestion?: string;
  detectedLanguageSwitch?: SupportedLanguage;
  reply: AssistantMessage;
  records: BeneficiaryRecord[];
  reconciliation: ReturnType<typeof reconcileSession>;
  summary: ReturnType<typeof generateDayCloseSummary>;
  dueList?: DueListItem[];
  searchResults?: VoiceSearchResultItem[];
  clientCommand?:
    | { type: 'slower'; speechRate: number }
    | { type: 'switch_language'; language: SupportedLanguage };
  providerUsed: 'llm' | 'deterministic';
  extractorUsed: 'llm' | 'rules-fallback' | 'rules';
  providerDetail?: string;
  fallbackReason?: string;
}

const GREETINGS: Record<SupportedLanguage, string> = {
  hi: 'नमस्ते! आज के दौरे के बारे में बताइए — आप किससे मिलीं और क्या हुआ?',
  hinglish: 'Namaste! Aaj ke daure ke baare mein bataiye — aap kinse mili aur kya hua?',
  kn: 'ನಮಸ್ಕಾರ! ಇಂದಿನ ಭೇಟಿಯ ಬಗ್ಗೆ ಹೇಳಿ — ನೀವು ಯಾರನ್ನು ಭೇಟಿಯಾದಿರಿ?',
  ta: 'வணக்கம்! இன்றைய வருகையைப் பற்றி சொல்லுங்கள் — யாரைச் சந்தித்தீர்கள்?',
  te: 'నమస్కారం! ఈరోజు సందర్శన గురించి చెప్పండి — మీరు ఎవరిని కలిశారు?',
  ml: 'നമസ്കാരം! ഇന്നത്തെ സന്ദർശനത്തെക്കുറിച്ച് പറയൂ — ആരെയൊക്കെയാണ് കണ്ടത്?',
  en: 'Namaste! Tell me about your field visits today — who did you meet and what happened?'
};

export function getGreetingForLanguage(lang: SupportedLanguage): string {
  return GREETINGS[lang] || GREETINGS.hi;
}

function detectDoneIntent(text: string): boolean {
  return /\b(done|finish|finished|complete|completed|bas|ho gaya|hogaya|khatam|confirm|open review|review|that'?s all|no more|nothing else)\b/i.test(text) ||
    /(हो गया|बस|खत्म|कन्फर्म|समीक्षा)/.test(text);
}

function detectYesIntent(text: string): boolean {
  return /^(yes|haan|ha|ji|ok|okay|theek|thik|confirm|sure|हाँ|जी|ठीक|कन्फर्म)\b/i.test(text.trim());
}

function detectNoIntent(text: string): boolean {
  return /^(no|nahi|nah|cancel|mat|keep|mat karo|नहीं|मत|रखो)\b/i.test(text.trim());
}

function detectRepeatIntent(text: string): boolean {
  return /^\s*(repeat|say again|pardon|repeat that|phir se|dobara|phir batao|दोहराओ|फिर से|फिर बताओ)\b/i.test(text);
}

function detectSlowerIntent(text: string): boolean {
  return /^\s*(slower|speak slower|slow down|thoda dheere|dheere bolo|aaram se bolo|धीरे बोलो|धीरे|आराम से बोलो)\b/i.test(text) ||
    /\b(speak\s+more\s+slowly|please\s+slow\s+down|thoda\s+dheere\s+bolo)\b/i.test(text);
}

function detectSpokenLanguageSwitchCommand(
  text: string
): { supported: true; language: SupportedLanguage } | { supported: false; requestedName: string } | null {
  const clean = text.trim();
  const checks: Array<{ lang: SupportedLanguage; re: RegExp }> = [
    { lang: 'kn', re: /\b(kannada\s+mein\s+bolo|kannada\s+me\s+bolo|speak\s+(?:in\s+)?kannada|switch\s+to\s+kannada)\b|(ಕನ್ನಡದಲ್ಲಿ\s*ಮಾತಾಡಿ|ಕನ್ನಡ\s*ಹೇಳಿ)/i },
    { lang: 'ta', re: /\b(tamil\s+mein\s+bolo|tamil\s+me\s+bolo|speak\s+(?:in\s+)?tamil|switch\s+to\s+tamil)\b|(தமிழில்\s*பேசுங்கள்)/i },
    { lang: 'te', re: /\b(telugu\s+mein\s+bolo|telugu\s+me\s+bolo|speak\s+(?:in\s+)?telugu|switch\s+to\s+telugu)\b|(తెలుగులో\s*మాట్లాడండి)/i },
    { lang: 'ml', re: /\b(malayalam\s+mein\s+bolo|malayalam\s+me\s+bolo|speak\s+(?:in\s+)?malayalam|switch\s+to\s+malayalam)\b|(മലയാളത്തിൽ\s*സംസാരിക്കൂ)/i },
    { lang: 'hinglish', re: /\b(hinglish\s+mein\s+bolo|hinglish\s+me\s+bolo|speak\s+(?:in\s+)?hinglish|switch\s+to\s+hinglish)\b/i },
    { lang: 'hi', re: /\b(hindi\s+mein\s+bolo|hindi\s+me\s+bolo|speak\s+(?:in\s+)?hindi|switch\s+to\s+hindi)\b|(हिंदी\s*में\s*बोलो|हिन्दी\s*में\s*बोलो)/i },
    { lang: 'en', re: /\b(english\s+mein\s+bolo|english\s+me\s+bolo|speak\s+(?:in\s+)?english|switch\s+to\s+english)\b/i }
  ];
  for (const c of checks) {
    if (c.re.test(clean)) return { supported: true, language: c.lang };
  }
  const unsupported =
    clean.match(/^([A-Za-z]+)\s+(?:mein|me)\s+bolo[!.]*$/i) ||
    clean.match(/^(?:speak\s+in|switch\s+to)\s+([A-Za-z]+)[!.]*$/i);
  if (unsupported && unsupported[1]) {
    return { supported: false, requestedName: unsupported[1] };
  }
  return null;
}

const LANGUAGE_SWITCH_CONFIRMATIONS: Record<SupportedLanguage, string> = {
  hi: 'ठीक है, अब मैं हिन्दी में बात करूँगी। कृपया आगे बताइए।',
  hinglish: 'Theek hai, ab main Hinglish mein baat karungi. Aage bataiye.',
  kn: 'ಸರಿ, ಈಗ ನಾನು ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡುತ್ತೇನೆ. ದಯವಿಟ್ಟು ಮುಂದೆ ಹೇಳಿ.',
  ta: 'சரி, இப்போது நான் தமிழில் பேசுகிறேன். தயவுசெய்து தொடருங்கள்.',
  te: 'సరే, ఇప్పుడు నేను తెలుగులో మాట్లాడతాను. దయచేసి చెప్పండి.',
  ml: 'ശരി, ഇനി ഞാൻ മലയാളത്തിൽ സംസാരിക്കാം. ദയവായി പറയൂ.',
  en: 'Okay, switching to English now. Please continue.'
};

function detectUndoIntent(text: string): boolean {
  return /^\s*(undo|undo that|revert|revert that|pichhla hatao|waapas karo|wapas karo|अंडू|वापस करो|पिछला हटाओ)\b/i.test(text);
}

function detectVoiceSearchIntent(text: string): string | null {
  const clean = text.trim();
  const stopWords = new Set(['kal', 'aaj', 'hisaab', 'hisab', 'summary', 'follow', 'follow-up', 'followup', 'due', 'all', 'my', 'today', 'tomorrow']);
  const patterns = [
    /^(?:show|find|search|lookup|get|list)\s+(?:all\s+)?(?:visits?|records?|details?|history)?\s*(?:for|of|about)?\s*([A-Za-z\u0900-\u0D7F]+(?:\s+[A-Za-z\u0900-\u0D7F]+)?)(?:'s|s')?\s*(?:visits?|records?|details?)?\s*[?!.]*$/i,
    /^([A-Za-z\u0900-\u0D7F]+)(?:'s|s')\s+(?:visits?|records?|history)\s*[?!.]*$/i,
    /^([A-Za-z\u0900-\u097F]+)\s+(?:ke|ki|ka)\s+(?:visits?|records?|daure|bhent|jaankari)\s*(?:dikhao|batao|show)?\s*[?!.]*$/i,
    /^(?:dikhao|batao)\s+([A-Za-z\u0900-\u097F]+)\s+(?:ke|ki|ka)\s+(?:visits?|records?|daure)\s*[?!.]*$/i
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m && m[1]) {
      const q = m[1].trim();
      if (q.length >= 2 && !stopWords.has(q.toLowerCase())) {
        return q;
      }
    }
  }
  return null;
}

function detectSkipOrLaterIntent(text: string): 'skip' | 'later' | null {
  const clean = text.trim();
  if (/^\s*(later|baad mein|abhi nahi|save for later|keep partial|बाद में|अभी नहीं)\b/i.test(clean)) return 'later';
  if (/^\s*(skip|skip that|next|chhodo|aage badho|छोड़ो|आगे बढ़ो)\b/i.test(clean)) return 'skip';
  return null;
}

function detectHisaabIntent(text: string): boolean {
  return /\b(aaj ka hisaab|aaj ka hisab|today'?s summary|daily summary|hisaab batao|summary batao|speak summary)\b/i.test(text) ||
    /(आज का हिसाब|हिसाब बताओ)/.test(text);
}

function detectDueListIntent(text: string): boolean {
  return /\b(kal|aaj|is hafte|agla|agle)\s+(kis|kiske|kahan|kaun|kisko)\b[\s\S]*\b(ghar|visit|jaana|jana|milna|milne|baaki|baki|due)\b/i.test(text) ||
    /\b(kiske|kis)\s+(ghar|yahan)\s+(jaana|jana|milna|milne)\b/i.test(text) ||
    /\b(due list|follow[- ]?up list|who do i (need to )?visit|whose (house|home|visit)|visits due|tomorrow'?s? (visits?|schedule|follow[- ]?ups?)|pending follow[- ]?ups?)\b/i.test(text) ||
    /(कल\s*किसके\s*घर|किसके\s*घर\s*जाना|आज\s*किसके\s*घर)/.test(text);
}

function buildDueListSpeech(items: DueListItem[], language: SupportedLanguage): string {
  if (items.length === 0) {
    switch (language) {
      case 'hi':
        return 'अभी कोई बाकी फॉलो-अप विज़िट पेंडिंग नहीं है।';
      case 'hinglish':
        return 'Abhi koi baaki follow-up ghar visit pending nahi hai.';
      case 'kn':
        return 'ಪ್ರಸ್ತುತ ಯಾವುದೇ ಬಾಕಿ ಫಾಲೋ-ಅಪ್ ಭೇಟಿಗಳಿಲ್ಲ.';
      case 'ta':
        return 'தற்போது நிலுவையில் உள்ள பின்தொடர்தல் வீட்டுப் பார்வைகள் எதுவும் இல்லை.';
      case 'te':
        return 'ప్రస్తుతం పెండింగ్‌లో ఉన్న ఫాలో-అప్ సందర్శనలు ఏవీ లేవు.';
      case 'ml':
        return 'നിലവിൽ തീർപ്പാക്കാത്ത ഫോളോ-അപ്പ് സന്ദർശനങ്ങളൊന്നുമില്ല.';
      default:
        return 'You have no follow-up home visits due right now.';
    }
  }
  const lines = items.slice(0, 4).map((d) => `${d.name} (${d.village}): ${d.reason}`);
  const extra = items.length > 4 ? ` (+${items.length - 4} more)` : '';
  switch (language) {
    case 'hi':
      return `कल और आने वाले फॉलो-अप के ${items.length} घर हैं: ${lines.join('; ')}${extra}.`;
    case 'hinglish':
      return `Aapke ${items.length} follow-up visits due hain: ${lines.join('; ')}${extra}.`;
    case 'kn':
      return `ನಿಮ್ಮ ${items.length} ಫಾಲೋ-ಅಪ್ ಭೇಟಿಗಳು ಬಾಕಿ ಇವೆ: ${lines.join('; ')}${extra}.`;
    case 'ta':
      return `உங்களுக்கு ${items.length} பின்தொடர்தல் பார்வைகள் உள்ளன: ${lines.join('; ')}${extra}.`;
    case 'te':
      return `మీకు ${items.length} ఫాలో-అప్ సందర్శనలు ఉన్నాయి: ${lines.join('; ')}${extra}.`;
    case 'ml':
      return `നിങ്ങൾക്ക് ${items.length} ഫോളോ-അപ്പ് സന്ദർശനങ്ങൾ ഉണ്ട്: ${lines.join('; ')}${extra}.`;
    default:
      return `You have ${items.length} follow-up visit${items.length === 1 ? '' : 's'} due: ${lines.join('; ')}${extra}.`;
  }
}

function detectCorrectionIntent(text: string): boolean {
  return /\b(correction|correct that|wrong|not\s+[A-Za-z]|change\s+[A-Za-z]+\s+to|sudharo|galat|badlo)\b/i.test(text) ||
    /(सुधारो|सही करो|गलत|बदलो|\b[A-Za-z\u0900-\u097F]+\s+nahi\b)/i.test(text);
}

function toIstDate(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

function buildMultilingualHisaabSpeech(params: {
  language: SupportedLanguage;
  total: number;
  confirmed: number;
  incomplete: number;
  followUps: number;
  mentions: number;
  names: string[];
}): string {
  const namesText = params.names.slice(0, 4).join(', ') || (params.language === 'en' ? 'none named yet' : 'koi naam nahi');
  switch (params.language) {
    case 'hi':
      return `आज का हिसाब: ${params.total} विजिट दर्ज हुए हैं (${namesText})। ${params.confirmed} पक्के कन्फर्म हैं, ${params.incomplete} अधूरे ड्राफ्ट हैं, और ${params.followUps} फॉलो-अप बाकी हैं।`;
    case 'hinglish':
      return `Aaj ka hisaab: ${params.total} visits record hue hain (${namesText}). ${params.confirmed} confirm ho chuke hain, ${params.incomplete} adhure drafts hain, aur ${params.followUps} follow-ups baaki hain.`;
    case 'kn':
      return `ಇಂದಿನ ಲೆಕ್ಕ: ${params.total} ಭೇಟಿಗಳು ದಾಖಲಾಗಿವೆ (${namesText}). ${params.confirmed} ದೃಢೀಕರಿಸಲಾಗಿದೆ, ${params.incomplete} ಅಪೂರ್ಣವಾಗಿದೆ, ಮತ್ತು ${params.followUps} ಫಾಲೋ-ಅಪ್ ಬಾಕಿ ಇದೆ.`;
    case 'ta':
      return `இன்றைய கணக்கு: ${params.total} வருகைகள் பதிவாகியுள்ளன (${namesText}). ${params.confirmed} உறுதிசெய்யப்பட்டன, ${params.incomplete} முழுமையடையாதவை, ${params.followUps} தொடர் பணிகள் உள்ளன.`;
    case 'te':
      return `ఈరోజు లెక్క: ${params.total} సందర్శనలు నమోదయ్యాయి (${namesText}). ${params.confirmed} నిర్ధారించబడ్డాయి, ${params.incomplete} అసంపూర్తిగా ఉన్నాయి, ${params.followUps} ఫాలో-అప్లు ఉన్నాయి.`;
    case 'ml':
      return `ഇന്നത്തെ കണക്ക്: ${params.total} സന്ദർശനങ്ങൾ രേഖപ്പെടുത്തി (${namesText}). ${params.confirmed} സ്ഥിരീകരിച്ചു, ${params.incomplete} അപൂർണ്ണമാണ്, ${params.followUps} ഫോളോ-അപ്പുകൾ ബാക്കിയുണ്ട്.`;
    default:
      return `Aaj Ka Hisaab: ${params.total} visit records captured across ${namesText}${params.mentions > params.total ? ` (${params.mentions} visits mentioned)` : ''}. ${params.confirmed} confirmed, ${params.incomplete} incomplete drafts, and ${params.followUps} pending follow-ups.`;
  }
}

function buildIntegrityCountLine(
  language: SupportedLanguage,
  mentioned: number,
  saved: number,
  needsDetail: number
): string {
  const gapPartEn = needsDetail > 0 ? `; ${needsDetail} ${needsDetail === 1 ? 'needs' : 'need'} a detail` : '';
  const mismatchEn = mentioned > saved ? ` (${mentioned - saved} visit not yet captured)` : '';
  switch (language) {
    case 'hi':
      return `मैंने ${mentioned} भेंट सुनी और ${saved} सहेजी${needsDetail > 0 ? `; ${needsDetail} में जानकारी बाकी है` : ''}।`;
    case 'hinglish':
      return `Maine ${mentioned} visits sune aur ${saved} save kiye${needsDetail > 0 ? `; ${needsDetail} mein jaankari baaki hai` : ''}.`;
    case 'kn':
      return `ನಾನು ${mentioned} ಭೇಟಿಗಳನ್ನು ಕೇಳಿದೆ ಮತ್ತು ${saved} ಉಳಿಸಿದೆ${needsDetail > 0 ? `; ${needsDetail} ವಿವರ ಬಾಕಿ ಇದೆ` : ''}.`;
    case 'ta':
      return `நான் ${mentioned} வருகைகளைக் கேட்டு ${saved} சேமித்தேன்${needsDetail > 0 ? `; ${needsDetail} விவரம் தேவை` : ''}.`;
    case 'te':
      return `నేను ${mentioned} సందర్శనలు విని ${saved} సేవ్ చేశాను${needsDetail > 0 ? `; ${needsDetail} వివరాలు కావాలి` : ''}.`;
    case 'ml':
      return `ഞാൻ ${mentioned} സന്ദർശനങ്ങൾ കേട്ടു, ${saved} സേവ് ചെയ്തു${needsDetail > 0 ? `; ${needsDetail} എണ്ണത്തിൽ വിവരം ബാക്കിയുണ്ട്` : ''}.`;
    default:
      return `I heard ${mentioned} ${mentioned === 1 ? 'visit' : 'visits'} and saved ${saved}${gapPartEn}${mismatchEn}.`;
  }
}

function buildMultilingualReplyFallback(params: {
  language: SupportedLanguage;
  state: ConversationState;
  readbackParts: string[];
  currentQuestion?: string;
  mentioned?: number;
  saved?: number;
  needsDetail?: number;
}): string {
  const { language, state, readbackParts, currentQuestion } = params;
  const summary = readbackParts.join(', ');
  const countPrefix =
    params.saved && params.saved > 0
      ? `${buildIntegrityCountLine(language, params.mentioned ?? params.saved, params.saved, params.needsDetail ?? 0)} `
      : '';
  if (state === 'COMPLETED' || state === 'CONFIRMING') {
    switch (language) {
      case 'hi':
        return `${countPrefix}${summary} — सुरक्षित कर लिया गया है। अब आप समीक्षा स्क्रीन में देखकर कन्फर्म कर सकती हैं।`;
      case 'hinglish':
        return `${countPrefix}${summary} — save ho gaya hai. Ab aap Review mein dekh kar confirm kar sakti hain.`;
      case 'kn':
        return `${countPrefix}${summary} — ಉಳಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಪರಿಶೀಲನೆ ಪರದೆಯಲ್ಲಿ ದೃಢೀಕರಿಸಿ.`;
      case 'ta':
        return `${countPrefix}${summary} — சேமிக்கப்பட்டது. இப்போது சரிபார்ப்பு திரையில் உறுதிப்படுத்தலாம்.`;
      case 'te':
        return `${countPrefix}${summary} — సేవ్ చేయబడింది. ఇప్పుడు రివ్యూ స్క్రీన్‌లో నిర్ధారించవచ్చు.`;
      case 'ml':
        return `${countPrefix}${summary} — സേവ് ചെയ്തു. ഇനി റിവ്യൂ സ്ക്രീനിൽ സ്ഥിരീകരിക്കാം.`;
      default:
        return `${countPrefix}${summary} — saved. Opening Review so you can verify and confirm.`;
    }
  }
  if (currentQuestion && readbackParts.length > 0) {
    switch (language) {
      case 'hi':
        return `${countPrefix}${summary} — ड्राफ्ट सुरक्षित है। एक बात बताइए: ${currentQuestion}`;
      case 'hinglish':
        return `${countPrefix}${summary} — draft save ho gaya hai. Ek baat aur: ${currentQuestion}`;
      case 'kn':
        return `${countPrefix}${summary} — ಕರಡು ಉಳಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಒಂದು ವಿವರ ಹೇಳಿ: ${currentQuestion}`;
      case 'ta':
        return `${countPrefix}${summary} — வரைவு சேமிக்கப்பட்டது. ஒரு விவரம் சொல்லுங்கள்: ${currentQuestion}`;
      case 'te':
        return `${countPrefix}${summary} — డ్రాఫ్ట్ సేవ్ అయింది. దయచేసి ఒక వివరం చెప్పండి: ${currentQuestion}`;
      case 'ml':
        return `${countPrefix}${summary} — ഡ്രാഫ്റ്റ് സേവ് ചെയ്തു. ദയവായി ഒരു വിവരം പറയൂ: ${currentQuestion}`;
      default:
        return `${countPrefix}${summary} — draft saved. One detail to clarify: ${currentQuestion}`;
    }
  }
  switch (language) {
    case 'hi':
      return currentQuestion || 'मैंने आपकी जानकारी लिख ली है। कृपया लाभार्थी का नाम और भेंट का विवरण बताइए।';
    case 'kn':
      return currentQuestion || 'ನಿಮ್ಮ ಮಾಹಿತಿಯನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಫಲಾನುಭವಿಯ ಹೆಸರು ಮತ್ತು ಭೇಟಿಯ ವಿವರ ಹೇಳಿ.';
    case 'ta':
      return currentQuestion || 'உங்கள் தகவலைப் பதிவு செய்துள்ளேன். பயனாளியின் பெயர் மற்றும் வருகை விவரத்தைச் சொல்லுங்கள்.';
    case 'te':
      return currentQuestion || 'మీ వివరాలు నమోదు చేశాను. దయచేసి లబ్ధిదారు పేరు మరియు సందర్శన వివరాలు చెప్పండి.';
    case 'ml':
      return currentQuestion || 'നിങ്ങളുടെ വിവരം രേഖപ്പെടുത്തി. ദയവായി ഗുണഭോക്താവിന്റെ പേരും സന്ദർശന വിവരങ്ങളും പറയൂ.';
    default:
      return currentQuestion || 'I have noted your update. Please tell me the beneficiary name and visit details.';
  }
}

function detectScriptLanguage(text: string): SupportedLanguage | undefined {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  return undefined;
}

/**
 * If the worker is replying to a specific follow-up question on an existing session
 * (e.g., answering "Kalyanpur" when asked for Lakshmi's missing village), merge the
 * extracted fields into the existing target record rather than spawning a blank duplicate.
 */
function mergeFollowUpAnswerIntoExisting(
  existingRecords: BeneficiaryRecord[],
  newRecords: BeneficiaryRecord[],
  currentQuestion?: string
): { merged: boolean; updatedExisting: BeneficiaryRecord[] } {
  if (existingRecords.length === 0 || newRecords.length !== 1 || !currentQuestion) {
    return { merged: false, updatedExisting: existingRecords };
  }
  const incoming = newRecords[0];
  // If incoming introduces a brand new distinct beneficiary name, do NOT merge
  const incomingName = incoming.fields.name?.value?.toLowerCase();
  if (incomingName && !existingRecords.some((r) => r.fields.name?.value?.toLowerCase() === incomingName)) {
    return { merged: false, updatedExisting: existingRecords };
  }

  // Find the target existing record referenced by the current question (or last incomplete one)
  let targetIdx = existingRecords.findIndex((r) => {
    const name = r.fields.name?.value;
    return name && currentQuestion.toLowerCase().includes(name.toLowerCase());
  });
  if (targetIdx < 0) {
    targetIdx = existingRecords.findIndex((r) => r.status !== 'confirmed' && r.issues.length > 0);
  }
  if (targetIdx < 0) return { merged: false, updatedExisting: existingRecords };

  const target = { ...existingRecords[targetIdx], fields: { ...existingRecords[targetIdx].fields } };
  let appliedAny = false;

  if (!target.fields.name && incoming.fields.name) { target.fields.name = incoming.fields.name; appliedAny = true; }
  if (!target.fields.place && incoming.fields.place) { target.fields.place = incoming.fields.place; appliedAny = true; }
  if (!target.fields.beneficiaryType && incoming.fields.beneficiaryType) { target.fields.beneficiaryType = incoming.fields.beneficiaryType; appliedAny = true; }
  if (!target.fields.gestation && incoming.fields.gestation) { target.fields.gestation = incoming.fields.gestation; appliedAny = true; }
  if (!target.fields.age && incoming.fields.age) { target.fields.age = incoming.fields.age; appliedAny = true; }
  if (!target.fields.followUp && incoming.fields.followUp) { target.fields.followUp = incoming.fields.followUp; appliedAny = true; }
  if (incoming.fields.symptoms.length > 0) {
    target.fields.symptoms = [...target.fields.symptoms, ...incoming.fields.symptoms];
    appliedAny = true;
  }

  // Fallback: if question asked for village/location and rules/LLM didn't tag place on a 1-3 word answer
  if (!appliedAny && /village|gaon|location|place/i.test(currentQuestion) && incoming.segmentTranscript.trim().split(/\s+/).length <= 4) {
    const val = incoming.segmentTranscript.replace(/[।.?!]/g, '').trim();
    if (val) {
      target.fields.place = {
        value: val,
        offsets: [0, val.length],
        quote: val,
        certainty: 'explicit',
        provenance: 'stated'
      };
      appliedAny = true;
    }
  }

  if (!appliedAny) return { merged: false, updatedExisting: existingRecords };

  const copy = [...existingRecords];
  copy[targetIdx] = target;
  return { merged: true, updatedExisting: copy };
}

export async function processAssistantTurn(
  input: AssistantTurnInput,
  store: IDataStore,
  llmService: LLMService
): Promise<AssistantTurnOutput> {
  const cleanMsg = input.message.trim();
  const actions: AssistantAction[] = [];

  let session = input.sessionId ? await store.getSession(input.sessionId) : null;
  if (session && (session.workerId || 'default') !== input.workerId) {
    const err: any = new Error('Forbidden: session belongs to another worker.');
    err.status = 403;
    err.code = 'FORBIDDEN';
    throw err;
  }
  if (!session && input.consentGiven === false) {
    const err: any = new Error('Explicit worker consent is required before starting a debrief session.');
    err.status = 400;
    err.code = 'CONSENT_REQUIRED';
    throw err;
  }
  const existingRecords: BeneficiaryRecord[] = session
    ? await store.getRecordsBySession(session.id)
    : [];

  const sessionId = session?.id || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const detectedScript = detectScriptLanguage(cleanMsg);
  const detectedLanguageSwitch =
    detectedScript && detectedScript !== input.language ? detectedScript : undefined;

  const isDone = detectDoneIntent(cleanMsg);
  const isConfirmingUndo =
    session?.conversationState === 'CONFIRMING' &&
    Boolean(session?.currentQuestion?.startsWith('Confirm undo:'));
  const isConfirmingYes = session?.conversationState === 'CONFIRMING' && !isConfirmingUndo && detectYesIntent(cleanMsg);
  const isRepeat = detectRepeatIntent(cleanMsg);
  const isSlower = detectSlowerIntent(cleanMsg);
  const langSwitchCmd = detectSpokenLanguageSwitchCommand(cleanMsg);
  const isUndoRequest = detectUndoIntent(cleanMsg);
  const skipOrLater = detectSkipOrLaterIntent(cleanMsg);
  const isDueListRequest = detectDueListIntent(cleanMsg);
  const isHisaabRequest = !isDueListRequest && detectHisaabIntent(cleanMsg);
  const voiceSearchQuery = !isDueListRequest && !isHisaabRequest ? detectVoiceSearchIntent(cleanMsg) : null;
  const isCorrectionRequest = existingRecords.length > 0 && !isDueListRequest && !voiceSearchQuery && detectCorrectionIntent(cleanMsg);

  let combinedRecords: BeneficiaryRecord[] = [...existingRecords];
  let extractorUsed: 'llm' | 'rules-fallback' | 'rules' = 'rules';
  let providerDetail: string | undefined;
  let fallbackReason: string | undefined;
  let visitsMentioned = session?.visitsMentioned;
  let immediateReplyOverride: string | undefined;
  let dueListItems: DueListItem[] | undefined;
  let searchResultItems: VoiceSearchResultItem[] | undefined;
  let forceStayInConversation = false;

  if (isRepeat) {
    const lastAsst = session?.history
      ? [...session.history].reverse().find((h) => h.role === 'assistant')
      : undefined;
    return {
      sessionId,
      conversationState: session?.conversationState || 'LISTENING',
      shouldContinueListening: true,
      shouldOpenReview: false,
      currentQuestion: session?.currentQuestion,
      reply: {
        id: `msg_${Date.now()}`,
        role: 'assistant',
        text: lastAsst
          ? lastAsst.text
          : 'Nothing spoken yet to repeat. Please tell me about your field visits.',
        language: input.language,
        timestamp: new Date().toISOString()
      },
      records: existingRecords,
      reconciliation: reconcileSession(existingRecords, session?.visitsMentioned),
      summary: generateDayCloseSummary(sessionId, existingRecords, session?.visitsMentioned, undefined, input.language),
      providerUsed: 'deterministic',
      extractorUsed: session?.extractorUsed || 'rules'
    };
  }

  if (langSwitchCmd) {
    if (!langSwitchCmd.supported) {
      const msg = `${langSwitchCmd.requestedName} is not supported yet. Supported languages are Hindi, Kannada, Tamil, Telugu, Malayalam, English, and Hinglish.`;
      return {
        sessionId,
        conversationState: session?.conversationState || 'LISTENING',
        shouldContinueListening: true,
        shouldOpenReview: false,
        currentQuestion: session?.currentQuestion,
        reply: {
          id: `msg_${Date.now()}`,
          role: 'assistant',
          text: msg,
          language: input.language,
          timestamp: new Date().toISOString()
        },
        records: existingRecords,
        reconciliation: reconcileSession(existingRecords, session?.visitsMentioned),
        summary: generateDayCloseSummary(sessionId, existingRecords, session?.visitsMentioned, undefined, input.language),
        providerUsed: 'deterministic',
        extractorUsed: session?.extractorUsed || 'rules'
      };
    }

    const nextLang = langSwitchCmd.language;
    const replyText = LANGUAGE_SWITCH_CONFIRMATIONS[nextLang] || LANGUAGE_SWITCH_CONFIRMATIONS.en;
    if (session) {
      session.language = nextLang;
      session.history = [
        ...(session.history || []),
        { role: 'user', text: cleanMsg, timestamp: new Date().toISOString() },
        { role: 'assistant', text: replyText, timestamp: new Date().toISOString() }
      ];
      await store.saveSession(session);
    }
    return {
      sessionId,
      conversationState: session?.conversationState || 'LISTENING',
      shouldContinueListening: true,
      shouldOpenReview: false,
      currentQuestion: session?.currentQuestion,
      clientCommand: { type: 'switch_language', language: nextLang },
      reply: {
        id: `msg_${Date.now()}`,
        role: 'assistant',
        text: replyText,
        language: nextLang,
        timestamp: new Date().toISOString()
      },
      records: existingRecords,
      reconciliation: reconcileSession(existingRecords, session?.visitsMentioned),
      summary: generateDayCloseSummary(sessionId, existingRecords, session?.visitsMentioned, undefined, nextLang),
      providerUsed: 'deterministic',
      extractorUsed: session?.extractorUsed || 'rules'
    };
  }

  if (isSlower) {
    const lastAsst = session?.history
      ? [...session.history].reverse().find((h) => h.role === 'assistant')
      : undefined;
    const slowerMap: Record<SupportedLanguage, string> = {
      hi: 'ठीक है, अब मैं थोड़ा धीरे बोलूँगी।',
      hinglish: 'Theek hai, ab main thoda dheere bolungi.',
      kn: 'ಸರಿ, ಈಗ ನಾನು ಸ್ವಲ್ಪ ನಿಧಾನವಾಗಿ ಮಾತನಾಡುತ್ತೇನೆ.',
      ta: 'சரி, இப்போது நான் சற்று மெதுவாகப் பேசுகிறேன்.',
      te: 'సరే, ఇప్పుడు నేను కొంచెం నెమ్మదిగా మాట్లాడతాను.',
      ml: 'ശരി, ഇനി ഞാൻ അല്പം പതുക്കെ സംസാരിക്കാം.',
      en: 'Okay, I will speak more slowly.'
    };
    const slowerIntro = slowerMap[input.language] || slowerMap.en;
    const slowerText = lastAsst ? `${slowerIntro} ${lastAsst.text}` : slowerIntro;
    return {
      sessionId,
      conversationState: session?.conversationState || 'LISTENING',
      shouldContinueListening: true,
      shouldOpenReview: false,
      currentQuestion: session?.currentQuestion,
      clientCommand: { type: 'slower', speechRate: 0.78 },
      reply: {
        id: `msg_${Date.now()}`,
        role: 'assistant',
        text: slowerText,
        language: input.language,
        timestamp: new Date().toISOString()
      },
      records: existingRecords,
      reconciliation: reconcileSession(existingRecords, session?.visitsMentioned),
      summary: generateDayCloseSummary(sessionId, existingRecords, session?.visitsMentioned, undefined, input.language),
      providerUsed: 'deterministic',
      extractorUsed: session?.extractorUsed || 'rules'
    };
  }

  if (isUndoRequest) {
    const unconfirmedCorrected = [...existingRecords]
      .reverse()
      .find((r) => r.status !== 'confirmed' && r.corrections.length > 0);
    const unconfirmedDraft = [...existingRecords]
      .reverse()
      .find((r) => r.status !== 'confirmed');
    const target = unconfirmedCorrected || unconfirmedDraft;

    if (!target) {
      const hasConfirmedOnly = existingRecords.some((r) => r.status === 'confirmed');
      const protectText = hasConfirmedOnly
        ? 'Officially confirmed records are protected and cannot be deleted or undone by voice.'
        : 'There is no recent unconfirmed change in this conversation to undo.';
      return {
        sessionId,
        conversationState: session?.conversationState || 'LISTENING',
        shouldContinueListening: true,
        shouldOpenReview: false,
        reply: {
          id: `msg_${Date.now()}`,
          role: 'assistant',
          text: protectText,
          language: input.language,
          timestamp: new Date().toISOString()
        },
        records: existingRecords,
        reconciliation: reconcileSession(existingRecords, session?.visitsMentioned),
        summary: generateDayCloseSummary(sessionId, existingRecords, session?.visitsMentioned, undefined, input.language),
        providerUsed: 'deterministic',
        extractorUsed: session?.extractorUsed || 'rules'
      };
    }

    const targetLabel = target.fields.name?.value || 'this draft';
    const lastCorr = target.corrections[target.corrections.length - 1];
    const promptQuestion = lastCorr
      ? `Confirm undo: revert the last change (${lastCorr.field}) on ${targetLabel}? Say yes to undo or no to keep it.`
      : `Confirm undo: remove the unconfirmed draft for ${targetLabel}? Say yes to undo or no to keep it.`;

    if (session) {
      session.conversationState = 'CONFIRMING';
      session.currentQuestion = promptQuestion;
      session.history = [
        ...(session.history || []),
        { role: 'user', text: cleanMsg, timestamp: new Date().toISOString() },
        { role: 'assistant', text: promptQuestion, timestamp: new Date().toISOString() }
      ];
      await store.saveSession(session);
    }

    return {
      sessionId,
      conversationState: 'CONFIRMING',
      shouldContinueListening: true,
      shouldOpenReview: false,
      currentQuestion: promptQuestion,
      reply: {
        id: `msg_${Date.now()}`,
        role: 'assistant',
        text: promptQuestion,
        language: input.language,
        timestamp: new Date().toISOString()
      },
      records: existingRecords,
      reconciliation: reconcileSession(existingRecords, session?.visitsMentioned),
      summary: generateDayCloseSummary(sessionId, existingRecords, session?.visitsMentioned, undefined, input.language),
      providerUsed: 'deterministic',
      extractorUsed: session?.extractorUsed || 'rules'
    };
  }

  if (isConfirmingUndo && session) {
    if (detectYesIntent(cleanMsg)) {
      const unconfirmedCorrected = [...existingRecords]
        .reverse()
        .find((r) => r.status !== 'confirmed' && r.corrections.length > 0);
      const unconfirmedDraft = [...existingRecords]
        .reverse()
        .find((r) => r.status !== 'confirmed');
      const target = unconfirmedCorrected || unconfirmedDraft;

      let nextRecords = [...existingRecords];
      let undoReply = 'Nothing unconfirmed left to undo; confirmed records were left untouched.';
      if (target && target.status !== 'confirmed') {
        if (target.corrections.length > 0) {
          const cloned: BeneficiaryRecord = {
            ...target,
            fields: { ...target.fields },
            corrections: [...target.corrections]
          };
          undoLastCorrection(cloned);
          cloned.issues = detectRecordIssues(cloned, nextRecords);
          cloned.status = computeRecordLifecycleStatus(cloned);
          nextRecords = nextRecords.map((r) => (r.id === cloned.id ? cloned : r));
          await store.saveRecord(cloned);
          undoReply = `Done — reverted the last correction on ${cloned.fields.name?.value || 'this draft'}.`;
        } else {
          if (store.deleteRecord) {
            await store.deleteRecord(target.id);
          }
          nextRecords = nextRecords.filter((r) => r.id !== target.id);
          undoReply = `Done — removed the unconfirmed draft for ${target.fields.name?.value || 'that visit'}.`;
        }
      }

      const activeSess = session;
      session.conversationState = 'GENERATING_FOLLOWUP';
      session.currentQuestion = (activeSess.askedQuestions || [])
        .filter((q) => !(activeSess.answeredQuestions || []).some((a) => a.question === q))
        .slice(-1)[0];
      session.history = [
        ...(session.history || []),
        { role: 'user', text: cleanMsg, timestamp: new Date().toISOString() },
        { role: 'assistant', text: undoReply, timestamp: new Date().toISOString() }
      ];
      await store.saveSession(session);

      return {
        sessionId: session.id,
        conversationState: 'GENERATING_FOLLOWUP',
        shouldContinueListening: true,
        shouldOpenReview: false,
        reply: {
          id: `msg_${Date.now()}`,
          role: 'assistant',
          text: undoReply,
          language: input.language,
          timestamp: new Date().toISOString()
        },
        records: nextRecords,
        reconciliation: reconcileSession(nextRecords, session.visitsMentioned),
        summary: generateDayCloseSummary(session.id, nextRecords, session.visitsMentioned, undefined, input.language),
        providerUsed: 'deterministic',
        extractorUsed: session.extractorUsed || 'rules'
      };
    }

    if (detectNoIntent(cleanMsg)) {
      const keepReply = 'Okay, kept your saved records as they are.';
      const activeSess = session;
      session.conversationState = 'GENERATING_FOLLOWUP';
      session.currentQuestion = (activeSess.askedQuestions || [])
        .filter((q) => !(activeSess.answeredQuestions || []).some((a) => a.question === q))
        .slice(-1)[0];
      session.history = [
        ...(session.history || []),
        { role: 'user', text: cleanMsg, timestamp: new Date().toISOString() },
        { role: 'assistant', text: keepReply, timestamp: new Date().toISOString() }
      ];
      await store.saveSession(session);
      return {
        sessionId: session.id,
        conversationState: 'GENERATING_FOLLOWUP',
        shouldContinueListening: true,
        shouldOpenReview: false,
        reply: {
          id: `msg_${Date.now()}`,
          role: 'assistant',
          text: keepReply,
          language: input.language,
          timestamp: new Date().toISOString()
        },
        records: existingRecords,
        reconciliation: reconcileSession(existingRecords, session.visitsMentioned),
        summary: generateDayCloseSummary(session.id, existingRecords, session.visitsMentioned, undefined, input.language),
        providerUsed: 'deterministic',
        extractorUsed: session.extractorUsed || 'rules'
      };
    }
  }

  if (isDueListRequest) {
    const [allWorkerRecords, allFollowUps] = await Promise.all([
      store.listAllRecords(input.workerId),
      store.listFollowUps(input.workerId)
    ]);
    const recMap = new Map(allWorkerRecords.map((r) => [r.id, r]));
    const pendingFollowUps = allFollowUps.filter((f) => f.status !== 'completed');
    const seenRecIds = new Set<string>();
    const items: DueListItem[] = [];

    for (const fu of pendingFollowUps) {
      seenRecIds.add(fu.recordId);
      const rec = recMap.get(fu.recordId);
      items.push({
        followUpId: fu.id || `fu_${fu.recordId}`,
        recordId: fu.recordId,
        name: rec?.fields.name?.value || fu.beneficiaryName || 'Unnamed beneficiary',
        village: rec?.fields.place?.value || 'Village not specified',
        reason: fu.note || rec?.fields.followUp?.value.text || 'Scheduled follow-up',
        dueText: fu.dueText || 'Scheduled',
        dueDateIso: fu.dueDateIso
      });
    }
    for (const rec of allWorkerRecords) {
      if (rec.fields.followUp?.value?.text && !seenRecIds.has(rec.id)) {
        const matchingCompleted = allFollowUps.some((f) => f.recordId === rec.id && f.status === 'completed');
        if (!matchingCompleted) {
          items.push({
            followUpId: `fu_${rec.id}`,
            recordId: rec.id,
            name: rec.fields.name?.value || 'Unnamed beneficiary',
            village: rec.fields.place?.value || 'Village not specified',
            reason: rec.fields.followUp.value.text,
            dueText: rec.fields.followUp.value.relativeTime || 'Next visit'
          });
        }
      }
    }

    items.sort((a, b) => (a.dueDateIso || '9999-12-31').localeCompare(b.dueDateIso || '9999-12-31'));
    dueListItems = items;
    extractorUsed = session?.extractorUsed || 'rules';
    actions.push({
      type: 'due_list',
      status: 'completed',
      description: items.length === 0 ? 'No follow-up visits due.' : `Found ${items.length} due follow-up visit(s).`
    });
    if (items.length === 0) {
      immediateReplyOverride = buildDueListSpeech([], input.language);
    }
    forceStayInConversation = true;
  } else if (isHisaabRequest) {
    const allWorkerRecords = await store.listAllRecords(input.workerId);
    const todayIso = toIstDate();
    const todayRecs = allWorkerRecords.filter((r) => !r.createdAt || toIstDate(new Date(r.createdAt)) === todayIso);
    const allSessions = await store.listSessions(input.workerId);
    const todayMentions = allSessions
      .filter((s) => !s.createdAt || toIstDate(new Date(s.createdAt)) === todayIso)
      .reduce((acc, s) => acc + (s.visitsMentioned || 0), 0);
    const followUps = (await store.listFollowUps(input.workerId)).filter((f) => f.status !== 'completed');
    const confirmed = todayRecs.filter((r) => r.status === 'confirmed').length;
    const incomplete = todayRecs.filter((r) => r.status === 'incomplete' || r.status === 'captured' || r.status === 'draft').length;
    const names = Array.from(new Set(todayRecs.map((r) => r.fields.name?.value).filter((v): v is string => Boolean(v))));
    immediateReplyOverride = buildMultilingualHisaabSpeech({
      language: input.language,
      total: todayRecs.length,
      confirmed,
      incomplete,
      followUps: followUps.length,
      mentions: Math.max(todayMentions, todayRecs.length),
      names
    });
    extractorUsed = session?.extractorUsed || 'rules';
    actions.push({
      type: 'speak_summary',
      status: 'completed',
      description: `Read out Aaj Ka Hisaab (${todayRecs.length} records, ${confirmed} confirmed).`
    });
    forceStayInConversation = true;
  } else if (voiceSearchQuery) {
    const allWorkerRecords = await store.listAllRecords(input.workerId);
    const qLower = voiceSearchQuery.toLowerCase();
    const matches = allWorkerRecords.filter((r) =>
      (r.fields.name?.value || '').toLowerCase().includes(qLower) ||
      (r.fields.place?.value || '').toLowerCase().includes(qLower) ||
      r.segmentTranscript.toLowerCase().includes(qLower)
    );
    searchResultItems = matches.slice(0, 8).map((r) => {
      const name = r.fields.name?.value || 'Unnamed';
      const detail = r.fields.gestation?.value.raw || r.fields.age?.value.raw;
      const place = r.fields.place?.value;
      const parts = [
        r.fields.beneficiaryType?.value?.replace('_', ' '),
        detail,
        place ? `Village: ${place}` : undefined,
        r.fields.followUp?.value.text ? `Follow-up: ${r.fields.followUp.value.text}` : undefined
      ].filter(Boolean);
      return {
        recordId: r.id,
        name,
        status: r.status,
        place,
        detail,
        createdAt: r.createdAt,
        summary: parts.join(' · ') || r.segmentTranscript.slice(0, 80)
      };
    });
    extractorUsed = session?.extractorUsed || 'rules';
    actions.push({
      type: 'voice_search',
      status: 'completed',
      description: `Found ${searchResultItems.length} visit record(s) matching "${voiceSearchQuery}".`
    });
    immediateReplyOverride =
      searchResultItems.length === 0
        ? `No saved visits found matching "${voiceSearchQuery}".`
        : `Found ${searchResultItems.length} saved visit${searchResultItems.length === 1 ? '' : 's'} for "${voiceSearchQuery}": ${searchResultItems
            .slice(0, 3)
            .map((m) => `${m.name} (${m.status}${m.place ? `, ${m.place}` : ''}${m.detail ? `, ${m.detail}` : ''})`)
            .join('; ')}.`;
    forceStayInConversation = true;
  } else if (skipOrLater && existingRecords.length > 0) {
    extractorUsed = session?.extractorUsed || 'rules';
    if (skipOrLater === 'later') {
      immediateReplyOverride = 'Kept these details as saved incomplete drafts for later. Opening Review whenever you are ready.';
    }
  } else if (isCorrectionRequest) {
    extractorUsed = session?.extractorUsed || 'rules';
    const { oldName, newName } = extractCorrectionNames(cleanMsg);
    let targetIdx = -1;
    if (oldName) {
      targetIdx = existingRecords.findIndex(
        (r) => r.fields.name?.value?.toLowerCase() === oldName.toLowerCase()
      );
    }
    if (targetIdx < 0 && existingRecords.length > 0) {
      targetIdx = existingRecords.length - 1;
    }
    if (targetIdx >= 0) {
      const targetCopy = {
        ...existingRecords[targetIdx],
        fields: { ...existingRecords[targetIdx].fields },
        corrections: [...existingRecords[targetIdx].corrections]
      };
      const { updatedRecord, correction } = applyCorrection(targetCopy, cleanMsg, 'voice');
      if (correction.field !== 'unknown') {
        combinedRecords[targetIdx] = updatedRecord;
        actions.push({
          type: 'correction_applied',
          status: 'completed',
          description: `Updated ${correction.field} to ${typeof correction.newValue === 'object' ? correction.newValue?.raw || JSON.stringify(correction.newValue) : correction.newValue}.`,
          recordId: updatedRecord.id
        });
        immediateReplyOverride = `Updated ${correction.field}${oldName ? ` from ${oldName}` : ''} to ${typeof correction.newValue === 'object' ? correction.newValue?.raw : correction.newValue} and saved.`;
      } else {
        immediateReplyOverride = `Sure, please say the exact correction — for example "name is ${newName || 'Savita'}, not Sunita" or "village is Ramnagar".`;
        forceStayInConversation = true;
      }
    }
  } else if ((isDone || isConfirmingYes) && existingRecords.length > 0 && cleanMsg.split(/\s+/).length <= 5) {
    extractorUsed = session?.extractorUsed || 'rules';
  } else {
    const pipelineRes = await runTranscriptPipeline({
      transcript: cleanMsg,
      sessionId,
      workerId: input.workerId,
      language: input.language,
      llmService,
      existingRecordCount: existingRecords.length
    });
    extractorUsed = pipelineRes.extractorUsed;
    providerDetail = pipelineRes.providerDetail;
    fallbackReason = pipelineRes.fallbackReason;
    visitsMentioned = pipelineRes.visitsMentioned ?? visitsMentioned;

    const mergeAttempt = mergeFollowUpAnswerIntoExisting(
      existingRecords,
      pipelineRes.records,
      session?.currentQuestion
    );
    if (mergeAttempt.merged) {
      combinedRecords = mergeAttempt.updatedExisting;
    } else {
      combinedRecords = [...existingRecords, ...pipelineRes.records];
    }
  }

  const nowIso = new Date().toISOString();
  const history = [
    ...(session?.history || input.history?.map((h) => ({ ...h, timestamp: nowIso })) || []),
    { role: 'user' as const, text: cleanMsg, timestamp: nowIso }
  ];

  const answeredQuestions = [...(session?.answeredQuestions || [])];
  if (session?.currentQuestion && !isHisaabRequest && !isDueListRequest && !voiceSearchQuery && !isCorrectionRequest) {
    answeredQuestions.push({ question: session.currentQuestion, answer: cleanMsg });
  }
  const askedQuestions = [...(session?.askedQuestions || [])];

  if (!session) {
    session = {
      id: sessionId,
      workerId: input.workerId,
      idempotencyKey: input.idempotencyKey,
      createdAt: nowIso,
      consentGiven: input.consentGiven !== false,
      language: input.language,
      transcript: cleanMsg,
      chunkStatus: { total: 1, processed: 1, failed: 0 },
      extractorUsed: extractorUsed === 'llm' ? 'llm' : 'rules',
      visitsMentioned: visitsMentioned ?? detectVisitsMentionedInTranscript(cleanMsg),
      status: 'active',
      conversationState: 'ANALYZING',
      history,
      askedQuestions,
      answeredQuestions
    };
  } else {
    session.transcript = session.transcript ? `${session.transcript}\n${cleanMsg}` : cleanMsg;
    session.visitsMentioned = detectVisitsMentionedInTranscript(session.transcript) ?? session.visitsMentioned;
    session.history = history;
    session.answeredQuestions = answeredQuestions;
  }

  for (const rec of combinedRecords) {
    rec.issues = detectRecordIssues(rec, combinedRecords);
    rec.status = computeRecordLifecycleStatus(rec);
  }

  // Record suggested follow-up actions (persisted in DB after session & records satisfy FK)
  for (const rec of combinedRecords) {
    if (rec.fields.followUp) {
      actions.push({
        type: 'schedule_followup',
        status: 'suggested',
        description: `Follow-up prepared for ${rec.fields.name?.value || 'beneficiary'}. Confirm date in Review or Aaj Ka Hisaab.`,
        recordId: rec.id
      });
    }
  }

  if (combinedRecords.length > 0) {
    actions.push({
      type: 'save_partial',
      status: 'completed',
      description: `Partially saved ${combinedRecords.length} visit ${combinedRecords.length === 1 ? 'entry' : 'entries'} (${extractorUsed}).`
    });
  }

  const reconciliation = reconcileSession(combinedRecords, session.visitsMentioned);
  const summary = generateDayCloseSummary(session.id, combinedRecords, session.visitsMentioned, undefined, input.language);

  // Collect combined, prioritized plain-language missing prompts (blocking gaps combined per beneficiary first)
  const allMissingPrompts: string[] = [];
  for (const r of combinedRecords) {
    if (r.status === 'confirmed') continue;
    const label = r.fields.name?.value || 'this beneficiary';
    const blockingIssues = r.issues.filter((i) => i.severity === 'blocking');
    if (blockingIssues.length > 1) {
      allMissingPrompts.push(`${label}: ${blockingIssues.map((i) => formatFriendlyIssue(i)).join(' & ')}`);
    } else if (blockingIssues.length === 1) {
      allMissingPrompts.push(`${label}: ${formatFriendlyIssue(blockingIssues[0])}`);
    } else {
      const warningIssue = r.issues.find((i) => i.severity === 'warning');
      if (warningIssue) {
        allMissingPrompts.push(`${label}: ${formatFriendlyIssue(warningIssue)}`);
      }
    }
  }
  const unaskedPrompts = allMissingPrompts.filter((p) => !askedQuestions.includes(p));

  const readbackParts = combinedRecords.map((r, idx) => {
    const name = r.fields.name?.value || `Entry ${idx + 1}`;
    const type = r.fields.beneficiaryType?.value?.replace('_', ' ') || 'visit';
    const detail = r.fields.gestation?.value.raw || r.fields.age?.value.raw || '';
    const place = r.fields.place?.value ? `, ${r.fields.place.value}` : '';
    return `${name} (${type}${detail ? `, ${detail}` : ''}${place})`;
  });
  const readbackText = readbackParts.length > 0 ? `Saved: ${readbackParts.join('; ')}.` : undefined;

  // Determine next conversation state
  const stillOpenQuestion =
    session?.currentQuestion && allMissingPrompts.includes(session.currentQuestion)
      ? session.currentQuestion
      : unaskedPrompts[0];

  let conversationState: ConversationState;
  let shouldContinueListening = false;
  let shouldOpenReview = false;
  let currentQuestion: string | undefined;

  if (forceStayInConversation) {
    conversationState = 'GENERATING_FOLLOWUP';
    currentQuestion = stillOpenQuestion;
    shouldContinueListening = true;
    shouldOpenReview = false;
  } else if (skipOrLater === 'later') {
    conversationState = 'CONFIRMING';
    shouldOpenReview = true;
    shouldContinueListening = false;
  } else if (isConfirmingYes && combinedRecords.length > 0) {
    conversationState = 'COMPLETED';
    session.status = 'completed';
    shouldOpenReview = true;
    shouldContinueListening = false;
  } else if (isDone && combinedRecords.length > 0) {
    conversationState = 'CONFIRMING';
    shouldOpenReview = true;
    shouldContinueListening = false;
  } else if (isCorrectionRequest && stillOpenQuestion) {
    conversationState = 'GENERATING_FOLLOWUP';
    currentQuestion = stillOpenQuestion;
    if (!askedQuestions.includes(currentQuestion)) askedQuestions.push(currentQuestion);
    shouldContinueListening = true;
    shouldOpenReview = false;
  } else if (unaskedPrompts.length > 0) {
    conversationState = 'GENERATING_FOLLOWUP';
    currentQuestion = unaskedPrompts[0];
    askedQuestions.push(currentQuestion);
    shouldContinueListening = true;
    shouldOpenReview = false;
  } else if ((reconciliation.visitsMentioned || 0) > reconciliation.recordsFound && !askedQuestions.some((q) => q.includes('remaining visit'))) {
    conversationState = 'GENERATING_FOLLOWUP';
    currentQuestion = `You mentioned ${reconciliation.visitsMentioned} visits, and ${reconciliation.recordsFound} are saved. Who was the remaining visit for?`;
    askedQuestions.push(currentQuestion);
    shouldContinueListening = true;
    shouldOpenReview = false;
  } else if (forceStayInConversation) {
    conversationState = 'GENERATING_FOLLOWUP';
    shouldOpenReview = false;
    shouldContinueListening = true;
  } else if (combinedRecords.length > 0) {
    conversationState = 'CONFIRMING';
    shouldOpenReview = true;
    shouldContinueListening = false;
  } else {
    conversationState = 'GENERATING_FOLLOWUP';
    currentQuestion = 'Please tell me the beneficiary name and village or visit details.';
    shouldContinueListening = true;
  }

  let replyText = '';
  let providerUsed: 'llm' | 'deterministic' = 'deterministic';

  if (immediateReplyOverride) {
    replyText = currentQuestion && !forceStayInConversation
      ? `${immediateReplyOverride} One detail to clarify: ${currentQuestion}`
      : immediateReplyOverride;
    providerUsed = 'deterministic';
  } else if (dueListItems && dueListItems.length > 0) {
    const fallbackDueSpeech = buildDueListSpeech(dueListItems, input.language);
    if (llmService.getConfiguredProviders().length > 0) {
      try {
        const completion = await llmService.complete({
          messages: [
            {
              role: 'system',
              content: `You are BolBahi. Phrase ONLY the visits listed in DUE_LIST_JSON naturally in "${input.language}" (1-3 short spoken sentences for TTS).
Include every beneficiary's name, village, and reason from DUE_LIST_JSON. NEVER invent extra people, villages, or medical advice.`
            },
            { role: 'user', content: `DUE_LIST_JSON=${JSON.stringify(dueListItems)}` }
          ],
          maxTokens: 200,
          temperature: 0.1
        });
        const candidate = completion.content.trim();
        const allNamesPresent = dueListItems.slice(0, 4).every((item) =>
          candidate.toLowerCase().includes(item.name.toLowerCase())
        );
        if (allNamesPresent) {
          replyText = candidate;
          providerUsed = 'llm';
        } else {
          replyText = fallbackDueSpeech;
        }
      } catch {
        replyText = fallbackDueSpeech;
      }
    } else {
      replyText = fallbackDueSpeech;
    }
  } else if (llmService.getConfiguredProviders().length > 0) {
    try {
      const systemPrompt = `You are BolBahi, a warm, respectful voice-first documentation assistant for India's frontline health workers (ASHA, ANM, Anganwadi).
Respond ONLY in language "${input.language}" using concise, natural spoken phrasing (1-3 short sentences suitable for text-to-speech playback).
STRICT RULES:
1. Only reference facts from SAVED_SUMMARY below. NEVER invent names, ages, villages, symptoms, or dates.
2. NEVER give medical diagnoses or treatment recommendations.
3. Never repeat a question already in ASKED_QUESTIONS.
4. If state is CONFIRMING or COMPLETED: confirm concisely what was saved and let the worker know Review is opening.
5. If state is GENERATING_FOLLOWUP: acknowledge the saved visits briefly (e.g. "I've captured 2 visits. Sunita's details are saved.") and ask ONE short clarifying question for NEXT_MISSING_DETAIL.
${detectedLanguageSwitch ? `6. Note gently that you detected ${detectedLanguageSwitch} speech while keeping ${input.language}.` : ''}`;

      const mentionedNum = reconciliation.visitsMentioned ?? reconciliation.recordsFound;
      const recentHistory = history.slice(-6).map((h) => `${h.role}: ${h.text}`).join('\n');
      const contextPrompt = `STATE: ${conversationState}
INTEGRITY_COUNTS: Mentioned=${mentionedNum}, Saved=${reconciliation.recordsFound}, NeedsDetail=${reconciliation.recordsIncomplete}
CONVERSATION_HISTORY:
${recentHistory}
SAVED_SUMMARY: ${readbackText || 'General note'}
ASKED_QUESTIONS: ${askedQuestions.slice(0, -1).join(' | ') || 'None'}
NEXT_MISSING_DETAIL: ${currentQuestion || 'None'}
DANGER_FLAGS: ${combinedRecords.flatMap((r) => r.dangerFlags.map((f) => f.title)).join(', ') || 'None'}`;

      const completion = await llmService.complete({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contextPrompt }
        ],
        maxTokens: 220,
        temperature: 0.2
      });
      replyText = completion.content;
      // Ensure explicit integrity counts are stated aloud when records were saved
      if (reconciliation.recordsFound > 0 && !String(replyText).includes(String(reconciliation.recordsFound))) {
        const prefix = buildIntegrityCountLine(input.language, mentionedNum, reconciliation.recordsFound, reconciliation.recordsIncomplete);
        replyText = `${prefix} ${replyText}`;
      }
      providerUsed = 'llm';
    } catch {
      // Deterministic fallback below
    }
  }

  if (!replyText) {
    replyText = buildMultilingualReplyFallback({
      language: input.language,
      state: conversationState,
      readbackParts,
      currentQuestion,
      mentioned: reconciliation.visitsMentioned ?? reconciliation.recordsFound,
      saved: reconciliation.recordsFound,
      needsDetail: reconciliation.recordsIncomplete
    });
    if (detectedLanguageSwitch) {
      replyText = `[Detected ${detectedLanguageSwitch}] ${replyText}`;
    }
  }

  session.conversationState = conversationState;
  session.currentQuestion = currentQuestion;
  session.askedQuestions = askedQuestions;
  session.missingFieldsSummary = allMissingPrompts;
  session.history = [...history, { role: 'assistant', text: replyText, timestamp: new Date().toISOString() }];

  await store.saveSession(session);
  await store.saveRecords(combinedRecords);
  for (const rec of combinedRecords) {
    if (rec.fields.followUp) {
      await store.saveFollowUp({
        id: `fu_${rec.id}`,
        recordId: rec.id,
        sessionId: session.id,
        workerId: input.workerId,
        beneficiaryName: rec.fields.name?.value || 'Unnamed beneficiary',
        note: rec.fields.followUp.value.text,
        dueText: rec.fields.followUp.value.relativeTime || 'Next visit',
        status: 'pending',
        confirmedByWorker: false
      });
    }
  }

  const reply: AssistantMessage = {
    id: `msg_${Date.now()}`,
    role: 'assistant',
    text: replyText,
    language: input.language,
    timestamp: new Date().toISOString(),
    actions,
    readbackText,
    missingPrompts: allMissingPrompts.slice(0, 4),
    dueList: dueListItems,
    searchResults: searchResultItems
  };

  return {
    sessionId: session.id,
    conversationState,
    shouldContinueListening,
    shouldOpenReview,
    currentQuestion,
    detectedLanguageSwitch,
    reply,
    records: combinedRecords,
    reconciliation,
    summary,
    dueList: dueListItems,
    searchResults: searchResultItems,
    providerUsed,
    extractorUsed,
    providerDetail,
    fallbackReason
  };
}
