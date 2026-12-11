export type Language = 'hi' | 'kn' | 'ta' | 'te' | 'ml' | 'en';

export interface TranslationDictionary {
  appTitle: string;
  appSubtitle: string;
  tagline: string;
  navSpeak: string;
  navReview: string;
  navDashboard: string;
  navRegister: string;
  navMemory: string;
  navAccuracy: string;
  largePrint: string;
  normalPrint: string;
  highContrast: string;
  accessCode: string;
  saveCode: string;
  codePlaceholder: string;

  // Speak Screen
  recordTitle: string;
  recordHint: string;
  recordStart: string;
  recordStop: string;
  recordingActive: string;
  typeInstead: string;
  pastePlaceholder: string;
  processTranscript: string;
  consentText: string;
  demoButton: string;
  demoDesc: string;
  chunksProgress: string;
  languageSelect: string;

  // Review Screen
  reviewTitle: string;
  reviewSubtitle: string;
  noRecords: string;
  beneficiaryName: string;
  type: string;
  gestation: string;
  age: string;
  symptoms: string;
  vaccinations: string;
  followUp: string;
  dangerSigns: string;
  readBack: string;
  readingBack: string;
  correctVoiceOrText: string;
  correctPlaceholder: string;
  applyCorrection: string;
  undoCorrection: string;
  confirmRecord: string;
  confirmedBadge: string;
  draftBadge: string;
  blockingReasonTitle: string;
  anmInformedBtn: string;
  anmInformedDone: string;

  // Dashboard Screen
  dashTitle: string;
  dashSubtitle: string;
  dailyOverview: string;
  reconciliationCard: string;
  visitsMentioned: string;
  recordsFound: string;
  recordsConfirmed: string;
  recordsIncomplete: string;
  reconciledMatch: string;
  priorityAttention: string;
  openDangerFlags: string;
  noOpenDanger: string;
  followUpsCard: string;
  spokenSummaryCard: string;
  playSummary: string;
  stopSummary: string;
  quickActions: string;
  newDebriefBtn: string;
  reviewIncompleteBtn: string;
  openRegisterBtn: string;
  viewActionsBtn: string;

  // Register Screen
  regTitle: string;
  regSubtitle: string;
  exportCsv: string;
  printView: string;
  noConfirmedRecords: string;

  // Memory Screen
  memTitle: string;
  memSubtitle: string;
  approvedTerms: string;
  deleteItem: string;
  deleteAllData: string;
  deleteConfirm: string;

  // Accuracy Screen
  accuracyTitle: string;
  accuracySubtitle: string;
  limitsWarningTitle: string;
  langCapabilitiesTitle: string;
}

export const translations: Record<Language, TranslationDictionary> = {
  hi: {
    appTitle: 'बोलबही',
    appSubtitle: 'आशा और एएनएम का डिजिटल खाता',
    tagline: 'दिन भर की बोलें बात, रजिस्टर भरे अपने आप',
    navSpeak: 'बोलें',
    navReview: 'समीक्षा',
    navDashboard: 'आज का हिसाब',
    navRegister: 'पक्का रजिस्टर',
    navMemory: 'मेमोरी',
    navAccuracy: 'सटीकता व सीमाएं',
    largePrint: 'बड़े अक्षर (A+)',
    normalPrint: 'सामान्य अक्षर (A)',
    highContrast: 'उच्च कंट्रास्ट',
    accessCode: 'एक्सेस कोड',
    saveCode: 'कोड सुरक्षित करें',
    codePlaceholder: 'Enter access code',

    recordTitle: 'अपनी गृह-भेंट का हिसाब बोलें',
    recordHint: '2 से 4 मिनट में सभी घरों की जानकारी हिंदी या हिंग्लिश में बताएं।',
    recordStart: 'माइक चालू करें',
    recordStop: 'रिकॉर्डिंग समाप्त करें',
    recordingActive: 'रिकॉर्डिंग जारी है...',
    typeInstead: 'टाइप करके दर्ज करें',
    pastePlaceholder: 'यहाँ आज की भेंट का विवरण लिखें या पेस्ट करें...',
    processTranscript: 'हिसाब दर्ज करें',
    consentText: 'सहमति: मैं समझती हूँ कि यह एक प्रशासनिक टूल है और यहाँ केवल परीक्षण (सिंथेटिक) डेटा प्रयुक्त हो रहा है।',
    demoButton: 'सिंथेटिक डेमो चलाएं',
    demoDesc: 'बिना माइक के 3 घरों का वास्तविक सिंथेटिक विवरण प्रोसेस करें',
    chunksProgress: 'ऑडियो चंक:',
    languageSelect: 'भाषा:',

    reviewTitle: 'गृह-भेंट समीक्षा (Exceptions First)',
    reviewSubtitle: 'जिन रिकॉर्ड में कमी है वे ऊपर दिख रहे हैं। सही होने पर ही पक्का करें।',
    noRecords: 'अभी कोई रिकॉर्ड नहीं है। कृपया "बोलें" स्क्रीन से विवरण दर्ज करें।',
    beneficiaryName: 'लाभार्थी का नाम:',
    type: 'प्रकार:',
    gestation: 'गर्भावस्था:',
    age: 'उम्र:',
    symptoms: 'लक्षण:',
    vaccinations: 'टीकाकरण:',
    followUp: 'अगली भेंट:',
    dangerSigns: 'खतरे के निशान (MoHFW):',
    readBack: 'सुनें (Read Back)',
    readingBack: 'पढ़ा जा रहा है...',
    correctVoiceOrText: 'सुधारें (बोलकर या लिखकर):',
    correctPlaceholder: 'उदा: "नहीं, सविता, सुनीता नहीं" या "उम्र 14 दिन है"',
    applyCorrection: 'सुधार लागू करें',
    undoCorrection: 'पूर्ववत करें (Undo)',
    confirmRecord: 'पक्का करें (Confirm)',
    confirmedBadge: 'पक्का (Confirmed)',
    draftBadge: 'अपूर्ण ड्राफ्ट (Draft)',
    blockingReasonTitle: 'पक्का करने के लिए यह सुधार जरूरी है:',
    anmInformedBtn: 'ANM को सूचित किया गया',
    anmInformedDone: 'ANM सूचित',

    dashTitle: 'आज का हिसाब (Day-Close Summary)',
    dashSubtitle: 'आज के कार्य का सम्पूर्ण लेखा-जोखा और मिलान',
    dailyOverview: 'दैनिक अवलोकन',
    reconciliationCard: 'भेंट मिलान (Reconciliation)',
    visitsMentioned: 'बताए गए घर',
    recordsFound: 'मिले रिकॉर्ड',
    recordsConfirmed: 'पक्के रिकॉर्ड',
    recordsIncomplete: 'अपूर्ण रिकॉर्ड',
    reconciledMatch: 'घर और रिकॉर्ड की गिनती सही मिल रही है।',
    priorityAttention: 'प्राथमिकता कार्य (Immediate Attention)',
    openDangerFlags: 'खुले खतरे के निशान',
    noOpenDanger: 'कोई अनसुलझा खतरे का निशान नहीं है। सब सुरक्षित है।',
    followUpsCard: 'आगामी फॉलो-अप भेंटें',
    spokenSummaryCard: 'बोलकर सारांश सुनें',
    playSummary: 'सारांश सुनें',
    stopSummary: 'रोकें',
    quickActions: 'त्वरित कार्य',
    newDebriefBtn: 'नया हिसाब बोलें',
    reviewIncompleteBtn: 'अपूर्ण रिकॉर्ड सुधारें',
    openRegisterBtn: 'रजिस्टर देखें',
    viewActionsBtn: 'कार्य सूची देखें',

    regTitle: 'पक्का रजिस्टर (Official Confirmed Register)',
    regSubtitle: 'केवल पुष्ट और पक्के रिकॉर्ड ही यहाँ दिखते हैं और एक्सपोर्ट होते हैं।',
    exportCsv: 'CSV डाउनलोड करें',
    printView: 'प्रिंट / PDF सेव करें',
    noConfirmedRecords: 'अभी कोई रिकॉर्ड पक्का नहीं हुआ है। समीक्षा में जाकर पक्का करें।',

    memTitle: 'स्थानीय शब्दावली व मेमोरी',
    memSubtitle: 'कार्यकर्ता द्वारा स्वीकृत स्थानीय शब्द व स्थान। कोई मरीज डेटा कभी सेव नहीं होता।',
    approvedTerms: 'स्वीकृत शब्द व स्थान:',
    deleteItem: 'हटाएं',
    deleteAllData: 'सभी डेटा मिटाएं (Delete All)',
    deleteConfirm: 'क्या आप सचमुच सारा डेटा मिटाना चाहते हैं?',

    accuracyTitle: 'सटीकता और सीमाएं (Accuracy & Limits)',
    accuracySubtitle: 'सिंथेटिक परीक्षण परिणाम और गैर-नैदानिक अस्वीकरण',
    limitsWarningTitle: 'बोलबही की सीमाएं और विफलता के प्रकार',
    langCapabilitiesTitle: 'बहुभाषी क्षमता और सत्यापन स्थिति'
  },

  kn: {
    appTitle: 'ಬೋಲ್‌ಬಹಿ',
    appSubtitle: 'ಆಶಾ ಮತ್ತು ಎಎನ್‌ಎಂ ಅವರ ಡಿಜಿಟಲ್ ಖಾತೆ',
    tagline: 'ದಿನದ ಕಾರ್ಯವನ್ನು ಮಾತನಾಡಿ, ರಿಜಿಸ್ಟರ್ ತಾನಾಗಿಯೇ ಭರ್ತಿಯಾಗುತ್ತದೆ',
    navSpeak: 'ಮಾತನಾಡಿ',
    navReview: 'ಪರಿಶೀಲನೆ',
    navDashboard: 'ಇಂದಿನ ಲೆಕ್ಕ',
    navRegister: 'ಖಚಿತ ರಿಜಿಸ್ಟರ್',
    navMemory: 'ಮೆಮೊರಿ',
    navAccuracy: 'ನಿಖರತೆ & ಮಿತಿಗಳು',
    largePrint: 'ದೊಡ್ಡ ಅಕ್ಷರ (A+)',
    normalPrint: 'ಸಾಮಾನ್ಯ ಅಕ್ಷರ (A)',
    highContrast: 'ಹೆಚ್ಚಿನ ಕಾಂಟ್ರಾಸ್ಟ್',
    accessCode: 'ಪ್ರವೇಶ ಕೋಡ್',
    saveCode: 'ಕೋಡ್ ಉಳಿಸಿ',
    codePlaceholder: 'Enter access code',

    recordTitle: 'ಇಂದಿನ ಮನೆ ಭೇಟಿಗಳ ಲೆಕ್ಕವನ್ನು ಮಾತನಾಡಿ',
    recordHint: '2 ರಿಂದ 4 ನಿಮಿಷಗಳಲ್ಲಿ ಎಲ್ಲಾ ಮನೆಗಳ ವಿವರಗಳನ್ನು ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡಿ.',
    recordStart: 'ರೆಕಾರ್ಡ್ ಪ್ರಾರಂಭಿಸಿ',
    recordStop: 'ರೆಕಾರ್ಡಿಂಗ್ ಮುಗಿಸಿ',
    recordingActive: 'ರೆಕಾರ್ಡಿಂಗ್ ನಡೆಯುತ್ತಿದೆ...',
    typeInstead: 'ಟೈಪ್ ಮಾಡಿ ದಾಖಲಿಸಿ',
    pastePlaceholder: 'ಇಲ್ಲಿ ಇಂದಿನ ಭೇಟಿಯ ವಿವರಗಳನ್ನು ಬರೆಯಿರಿ ಅಥವಾ ಪೇಸ್ಟ್ ಮಾಡಿ...',
    processTranscript: 'ವಿವರ ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಿ',
    consentText: 'ಸಮ್ಮತಿ: ಇದು ಕೇವಲ ಆಡಳಿತಾತ್ಮಕ ಸಾಧನವಾಗಿದ್ದು, ಪರೀಕ್ಷಾರ್ಥ (ಸಿಂಥೆಟಿಕ್) ಡೇಟಾವನ್ನು ಬಳಸಲಾಗುತ್ತಿದೆ.',
    demoButton: 'ಡೆಮೊ ರನ್ ಮಾಡಿ',
    demoDesc: 'ಮೈಕ್ ಇಲ್ಲದೆ 3 ಮನೆಗಳ ನೈಜ ಪರೀಕ್ಷಾರ್ಥ ವಿವರಗಳನ್ನು ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಿ',
    chunksProgress: 'ಆಡಿಯೋ ತುಣುಕು:',
    languageSelect: 'ಭಾಷೆ:',

    reviewTitle: 'ಭೇಟಿಗಳ ಪರಿಶೀಲನೆ (Exceptions First)',
    reviewSubtitle: 'ದೋಷವಿರುವ ದಾಖಲೆಗಳು ಮೊದಲು ಕಾಣುತ್ತವೆ. ಸರಿಯಾದ ನಂತರವೇ ಖಚಿತಪಡಿಸಿ.',
    noRecords: 'ಯಾವುದೇ ದಾಖಲೆಗಳಿಲ್ಲ. ದಯವಿಟ್ಟು "ಮಾತನಾಡಿ" ಪರದೆಯಿಂದ ವಿವರಗಳನ್ನು ನಮೂದಿಸಿ.',
    beneficiaryName: 'ಫಲಾನುಭವಿಯ ಹೆಸರು:',
    type: 'ಪ್ರಕಾರ:',
    gestation: 'ಗರ್ಭಾವಸ್ಥೆ:',
    age: 'ವಯಸ್ಸು:',
    symptoms: 'ಲಕ್ಷಣಗಳು:',
    vaccinations: 'ಲಸಿಕೆಗಳು:',
    followUp: 'ಮುಂದಿನ ಭೇಟಿ:',
    dangerSigns: 'ಅಪಾಯದ ಲಕ್ಷಣಗಳು (MoHFW):',
    readBack: 'ಆಡಿಯೋ ಕೇಳಿ (Read Back)',
    readingBack: 'ಓದಲಾಗುತ್ತಿದೆ...',
    correctVoiceOrText: 'ತಿದ್ದುಪಡಿ ಮಾಡಿ (ಮಾತನಾಡಿ ಅಥವಾ ಬರೆದು):',
    correctPlaceholder: 'ಉದಾ: "ಸವಿತಾ, ಸುನೀತಾ ಅಲ್ಲ" ಅಥವಾ "ವಯಸ್ಸು 14 ದಿನ"',
    applyCorrection: 'ತಿದ್ದುಪಡಿ ಅನ್ವಯಿಸಿ',
    undoCorrection: 'ಹಿಂದಕ್ಕೆ ಪಡೆಯಿರಿ (Undo)',
    confirmRecord: 'ಖಚಿತಪಡಿಸಿ (Confirm)',
    confirmedBadge: 'ಖಚಿತಗೊಂಡಿದೆ',
    draftBadge: 'ಅಪೂರ್ಣ ಡ್ರಾಫ್ಟ್',
    blockingReasonTitle: 'ಖಚಿತಪಡಿಸಲು ಈ ಮಾಹಿತಿ ಅಗತ್ಯವಿದೆ:',
    anmInformedBtn: 'ANM ಗೆ ಮಾಹಿತಿ ನೀಡಲಾಗಿದೆ',
    anmInformedDone: 'ANM ಮಾಹಿತಿ ನೀಡಲಾಗಿದೆ',

    dashTitle: 'ಇಂದಿನ ಲೆಕ್ಕಾಚಾರ (Day-Close Summary)',
    dashSubtitle: 'ಇಂದಿನ ಕಾರ್ಯದ ಸಮಗ್ರ ವಿವರ ಮತ್ತು ತಾಳೆ',
    dailyOverview: 'ದೈನಂದಿನ ಅವಲೋಕನ',
    reconciliationCard: 'ಭೇಟಿಗಳ ತಾಳೆ (Reconciliation)',
    visitsMentioned: 'ತಿಳಿಸಿದ ಮನೆಗಳು',
    recordsFound: 'ಪತ್ತೆಯಾದ ದಾಖಲೆಗಳು',
    recordsConfirmed: 'ಖಚಿತ ದಾಖಲೆಗಳು',
    recordsIncomplete: 'ಅಪೂರ್ಣ ದಾಖಲೆಗಳು',
    reconciledMatch: 'ಮನೆಗಳ ಸಂಖ್ಯೆ ಮತ್ತು ದಾಖಲೆಗಳ ತಾಳೆ ಸರಿಯಾಗಿದೆ.',
    priorityAttention: 'ತುರ್ತು ಗಮನ (Priority Attention)',
    openDangerFlags: 'ತೆರೆದ ಅಪಾಯದ ಲಕ್ಷಣಗಳು',
    noOpenDanger: 'ಯಾವುದೇ ಅಪಾಯದ ಲಕ್ಷಣಗಳಿಲ್ಲ. ಸುರಕ್ಷಿತವಾಗಿದೆ.',
    followUpsCard: 'ಮುಂದಿನ ಫಾಲೋ-ಅಪ್ ಭೇಟಿಗಳು',
    spokenSummaryCard: 'ಧ್ವನಿ ಸಾರಾಂಶ ಆಲಿಸಿ',
    playSummary: 'ಸಾರಾಂಶ ಪ್ಲೇ ಮಾಡಿ',
    stopSummary: 'ನಿಲ್ಲಿಸಿ',
    quickActions: 'ತ್ವರಿತ ಕ್ರಿಯೆಗಳು',
    newDebriefBtn: 'ಹೊಸ ವಿವರ ಮಾತನಾಡಿ',
    reviewIncompleteBtn: 'ಅಪೂರ್ಣ ದಾಖಲೆ ಪರಿಶೀಲಿಸಿ',
    openRegisterBtn: 'ರಿಜಿಸ್ಟರ್ ವೀಕ್ಷಿಸಿ',
    viewActionsBtn: 'ಕ್ರಿಯಾ ಪಟ್ಟಿ ವೀಕ್ಷಿಸಿ',

    regTitle: 'ಅಧಿಕೃತ ಖಚಿತ ರಿಜಿಸ್ಟರ್ (Confirmed Register)',
    regSubtitle: 'ಕೇವಲ ದೃಢೀಕರಿಸಿದ ದಾಖಲೆಗಳು ಮಾತ್ರ ಇಲ್ಲಿ ಕಾಣುತ್ತವೆ ಮತ್ತು ರಫ್ತಾಗುತ್ತವೆ.',
    exportCsv: 'CSV ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ',
    printView: 'ಪ್ರಿಂಟ್ / PDF ಉಳಿಸಿ',
    noConfirmedRecords: 'ಇನ್ನೂ ಯಾವುದೇ ದಾಖಲೆಗಳು ಖಚಿತಗೊಂಡಿಲ್ಲ.',

    memTitle: 'ಸ್ಥಳೀಯ ಮೆಮೊರಿ ಮತ್ತು ಪದಕೋಶ',
    memSubtitle: 'ಕಾರ್ಯಕರ್ತೆಯರು ಅನುಮೋದಿಸಿದ ಸ್ಥಳೀಯ ಪದಗಳು. ರೋಗಿಯ ವಿವರಗಳು ಉಳಿಯುವುದಿಲ್ಲ.',
    approvedTerms: 'ಅನುಮೋದಿತ ಪದಗಳು ಮತ್ತು ಸ್ಥಳಗಳು:',
    deleteItem: 'ಅಳಿಸಿ',
    deleteAllData: 'ಎಲ್ಲಾ ಡೇಟಾ ಅಳಿಸಿ (Delete All)',
    deleteConfirm: 'ನೀವು ನಿಜವಾಗಿಯೂ ಎಲ್ಲಾ ಡೇಟಾವನ್ನು ಅಳಿಸಲು ಬಯಸುವಿರಾ?',

    accuracyTitle: 'ನಿಖರತೆ & ಮಿತಿಗಳು (Accuracy & Limits)',
    accuracySubtitle: 'ಸಿಂಥೆಟಿಕ್ ಪರೀಕ್ಷಾ ಫಲಿತಾಂಶಗಳು ಮತ್ತು ಮಿತಿಗಳು',
    limitsWarningTitle: 'ಬೋಲ್‌ಬಹಿಯ ಮಿತಿಗಳು ಮತ್ತು ವೈಫಲ್ಯದ ವಿಧಾನಗಳು',
    langCapabilitiesTitle: 'ಬಹುಭಾಷಾ ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಮೌಲ್ಯೀಕರಣ ಸ್ಥಿತಿ'
  },

  ta: {
    appTitle: 'போல்பஹி',
    appSubtitle: 'ஆஷா மற்றும் விஏஓ-வின் டிஜிட்டல் பதிவேடு',
    tagline: 'நாளின் பணிகளைப் பேசுங்கள், பதிவேடு தானாக நிறையும்',
    navSpeak: 'பேசுங்கள்',
    navReview: 'மதிப்பாய்வு',
    navDashboard: 'இன்றைய கணக்கு',
    navRegister: 'உறுதிப் பதிவேடு',
    navMemory: 'நினைவகம்',
    navAccuracy: 'துல்லியம் & வரம்புகள்',
    largePrint: 'பெரிய எழுத்து (A+)',
    normalPrint: 'வழக்கமான எழுத்து (A)',
    highContrast: 'உயர் மாறுபாடு',
    accessCode: 'அணுகல் குறியீடு',
    saveCode: 'குறியீட்டைச் சேமி',
    codePlaceholder: 'Enter access code',

    recordTitle: 'இன்றைய வீட்டுப் பார்வைகளைப் பேசுங்கள்',
    recordHint: '2 முதல் 4 நிமிடங்களில் அனைத்து வீடுகளின் தகவல்களையும் தமிழில் பேசுங்கள்.',
    recordStart: 'பதிவைத் தொடங்கு',
    recordStop: 'பதிவை முடி',
    recordingActive: 'பதிவு செய்யப்படுகிறது...',
    typeInstead: 'தட்டச்சு செய்து பதிவு செய்',
    pastePlaceholder: 'இன்றைய களப்பணி விவரங்களை இங்கே தட்டச்சு செய்யவும்...',
    processTranscript: 'விவரங்களைச் செயலாக்கு',
    consentText: 'ஒப்புதல்: இது நிர்வாகப் பயன்பாட்டிற்கானது மட்டுமே, மாதிரி தரவு பயன்படுத்தப்படுகிறது.',
    demoButton: 'டெமோவை இயக்கு',
    demoDesc: 'மைக் இல்லாமல் 3 வீடுகளின் மாதிரித் தரவைச் செயலாக்குங்கள்',
    chunksProgress: 'ஆடியோ பகுதி:',
    languageSelect: 'மொழி:',

    reviewTitle: 'பார்வைகள் மதிப்பாய்வு (Exceptions First)',
    reviewSubtitle: 'குறைபாடுள்ள பதிவுகள் முதலில் காட்டப்படுகின்றன. சரிபார்த்து உறுதிப்படுத்தவும்.',
    noRecords: 'பதிவுகள் எதுவும் இல்லை. "பேசுங்கள்" திரையில் இருந்து விவரங்களைப் பதிவு செய்யவும்.',
    beneficiaryName: 'பயனாளி பெயர்:',
    type: 'வகை:',
    gestation: 'கர்ப்ப காலம்:',
    age: 'வயது:',
    symptoms: 'அறிகுறிகள்:',
    vaccinations: 'தடுப்பூசிகள்:',
    followUp: 'அடுத்த பார்வை:',
    dangerSigns: 'ஆபத்து அறிகுறிகள் (MoHFW):',
    readBack: 'கேளுங்கள் (Read Back)',
    readingBack: 'வாசிக்கப்படுகிறது...',
    correctVoiceOrText: 'திருத்தம் செய் (பேசியோ எழுதியோ):',
    correctPlaceholder: 'எ.கா: "சவிதா, சுனிதா இல்லை" அல்லது "வயது 14 நாட்கள்"',
    applyCorrection: 'திருத்தம் செய்',
    undoCorrection: 'முந்தைய நிலைக்கு (Undo)',
    confirmRecord: 'உறுதி செய் (Confirm)',
    confirmedBadge: 'உறுதியானது',
    draftBadge: 'முழுமையற்ற வரைவு',
    blockingReasonTitle: 'உறுதிப்படுத்த இந்தத் தகவல் தேவைப்படுகிறது:',
    anmInformedBtn: 'ANM-க்கு தகவல் தெரிவிக்கப்பட்டது',
    anmInformedDone: 'ANM தகவல் தெரிவிக்கப்பட்டது',

    dashTitle: 'இன்றைய கணக்கு (Day-Close Summary)',
    dashSubtitle: 'இன்றைய பணியின் முழுமையான கணக்கு மற்றும் சரிபார்ப்பு',
    dailyOverview: 'தினசரி கண்ணோட்டம்',
    reconciliationCard: 'பார்வைகள் சரிபார்ப்பு (Reconciliation)',
    visitsMentioned: 'குறிப்பிடப்பட்ட வீடுகள்',
    recordsFound: 'கண்டறியப்பட்ட பதிவுகள்',
    recordsConfirmed: 'உறுதிப்படுத்தப்பட்டவை',
    recordsIncomplete: 'முழுமையற்ற பதிவுகள்',
    reconciledMatch: 'வீடுகளின் எண்ணிக்கையும் பதிவுகளும் சரியாகப் பொருந்துகின்றன.',
    priorityAttention: 'முன்னுரிமைக் கவனம் (Priority Attention)',
    openDangerFlags: 'தீர்வு காணப்படாத ஆபத்து அறிகுறிகள்',
    noOpenDanger: 'ஆபத்து அறிகுறிகள் எதுவும் இல்லை. அனைத்தும் பாதுகாப்பானது.',
    followUpsCard: 'வரவிருக்கும் பின்தொடர் பார்வைகள்',
    spokenSummaryCard: 'குரல் சுருக்கம் கேளுங்கள்',
    playSummary: 'சுருக்கத்தைக் கேள்',
    stopSummary: 'நிறுத்து',
    quickActions: 'விரைவுச் செயல்கள்',
    newDebriefBtn: 'புதிய விவரம் பேசு',
    reviewIncompleteBtn: 'முழுமையற்ற பதிவுகள்',
    openRegisterBtn: 'பதிவேடு பார்க்க',
    viewActionsBtn: 'செயல் பட்டியல்',

    regTitle: 'உத்தியோகபூர்வ உறுதிப் பதிவேடு',
    regSubtitle: 'உறுதிப்படுத்தப்பட்ட பதிவுகள் மட்டுமே இங்கே காட்டப்பட்டு ஏற்றுமதியாகும்.',
    exportCsv: 'CSV பதிவிறக்கம் செய்',
    printView: 'அச்சிடு / PDF சேமி',
    noConfirmedRecords: 'இன்னும் எந்தப் பதிவும் உறுதிப்படுத்தப்படவில்லை.',

    memTitle: 'உள்ளூர் நினைவகம் மற்றும் சொற்கள்',
    memSubtitle: 'பணியாளரால் அங்கீகரிக்கப்பட்ட உள்ளூர் சொற்கள். நோயாளி விவரங்கள் சேமிக்கப்படாது.',
    approvedTerms: 'அங்கீகரிக்கப்பட்ட சொற்கள்:',
    deleteItem: 'நீக்கு',
    deleteAllData: 'அனைத்து தரவையும் நீக்கு',
    deleteConfirm: 'நிச்சயமாக அனைத்துத் தரவையும் நீக்க விரும்புகிறீர்களா?',

    accuracyTitle: 'துல்லியம் & வரம்புகள்',
    accuracySubtitle: 'மாதிரி மதிப்பீட்டு முடிவுகள் மற்றும் மறுப்பு',
    limitsWarningTitle: 'போல்பஹியின் வரம்புகள் மற்றும் கட்டுப்பாடுகள்',
    langCapabilitiesTitle: 'பன்மொழி ஆதரவு மற்றும் நிலை'
  },

  te: {
    appTitle: 'బోల్‌బహీ',
    appSubtitle: 'ఆశా & ఏఎన్‌ఎమ్ డిజిటల్ లెక్కల పుస్తకం',
    tagline: 'రోజంతా మాట్లాడండి, రిజిస్టర్ దానంతట అదే నిండుతుంది',
    navSpeak: 'మాట్లాడండి',
    navReview: 'సమీక్ష',
    navDashboard: 'ఈరోజు లెక్క',
    navRegister: 'ధృవీకరించిన రిజిస్టర్',
    navMemory: 'మెమరీ',
    navAccuracy: 'ఖచ్చితత్వం & పరిమితులు',
    largePrint: 'పెద్ద అక్షరాలు (A+)',
    normalPrint: 'సాధారణ అక్షరాలు (A)',
    highContrast: 'హై కాంట్రాస్ట్',
    accessCode: 'యాక్సెస్ కోడ్',
    saveCode: 'కోడ్ భద్రపరచు',
    codePlaceholder: 'Enter access code',

    recordTitle: 'ఈరోజు గృహ సందర్శనల వివరాలు మాట్లాడండి',
    recordHint: '2 నుండి 4 నిమిషాల్లో అన్ని ఇళ్ల వివరాలను తెలుగులో చెప్పండి.',
    recordStart: 'రికార్డింగ్ ప్రారంభించు',
    recordStop: 'రికార్డింగ్ ముగించు',
    recordingActive: 'రికార్డింగ్ కొనసాగుతోంది...',
    typeInstead: 'టైప్ చేసి నమోదు చేయండి',
    pastePlaceholder: 'ఇక్కడ సందర్శనల వివరాలను రాయండి లేదా పేస్ట్ చేయండి...',
    processTranscript: 'వివరాలు నమోదు చేయండి',
    consentText: 'సమ్మతి: ఇది కేవలం పరిపాలనా సాధనం మాత్రమే, పరీక్షార్థ (సింథటిక్) డేటా ఉపయోగించబడుతుంది.',
    demoButton: 'డెమో రన్ చేయండి',
    demoDesc: 'మైక్ లేకుండా 3 ఇళ్ల నమూనా డేటాను ప్రాసెస్ చేయండి',
    chunksProgress: 'ఆడియో భాగం:',
    languageSelect: 'భాష:',

    reviewTitle: 'సందర్శనల సమీక్ష (Exceptions First)',
    reviewSubtitle: 'సమస్యలు ఉన్న రికార్డులు ముందు కనిపిస్తాయి. సరిచూసి ధృవీకరించండి.',
    noRecords: 'ఇంకా రికార్డులు లేవు. "మాట్లాడండి" స్క్రీన్ నుండి వివరాలు నమోదు చేయండి.',
    beneficiaryName: 'లబ్ధిదారు పేరు:',
    type: 'రకం:',
    gestation: 'గర్భావస్థ:',
    age: 'వయస్సు:',
    symptoms: 'లక్షణాలు:',
    vaccinations: 'టీకాలు:',
    followUp: 'తదుపరి సందర్శన:',
    dangerSigns: 'ప్రమాద సూచనలు (MoHFW):',
    readBack: 'వినండి (Read Back)',
    readingBack: 'చదువుతోంది...',
    correctVoiceOrText: 'సరిదిద్దండి (మాట్లాడి లేదా రాసి):',
    correctPlaceholder: 'ఉదా: "సవిత, సునీత కాదు" లేదా "వయస్సు 14 రోజులు"',
    applyCorrection: 'సవరణ అమలు చేయి',
    undoCorrection: 'రద్దు చేయి (Undo)',
    confirmRecord: 'ధృవీకరించు (Confirm)',
    confirmedBadge: 'ధృవీకరించబడింది',
    draftBadge: 'అసంపూర్ణ డ్రాఫ్ట్',
    blockingReasonTitle: 'ధృవీకరించడానికి ఈ వివరాలు అవసరం:',
    anmInformedBtn: 'ANM కి తెలియజేయబడింది',
    anmInformedDone: 'ANM సమాచారం పూర్తయింది',

    dashTitle: 'ఈరోజు లెక్కాచారం (Day-Close Summary)',
    dashSubtitle: 'నేటి పని పూర్తి వివరాలు మరియు సరిపోల్చడం',
    dailyOverview: 'రోజువారీ సమీక్ష',
    reconciliationCard: 'సందర్శనల సరిపోలిక (Reconciliation)',
    visitsMentioned: 'పేర్కొన్న ఇళ్లు',
    recordsFound: 'నమోదైన రికార్డులు',
    recordsConfirmed: 'ధృవీకరించిన రికార్డులు',
    recordsIncomplete: 'అసంపూర్ణ రికార్డులు',
    reconciledMatch: 'ఇళ్ల సంఖ్య మరియు రికార్డులు సరిగ్గా సరిపోయాయి.',
    priorityAttention: 'అత్యవసర శ్రద్ధ (Priority Attention)',
    openDangerFlags: 'పరిష్కారం కాని ప్రమాద సూచనలు',
    noOpenDanger: 'ప్రమాద సూచనలు ఏవీ లేవు. అంతా సురక్షితం.',
    followUpsCard: 'రాబోయే తదుపరి సందర్శనలు',
    spokenSummaryCard: 'సారాంశం వినండి',
    playSummary: 'సారాంశం ప్లే చేయి',
    stopSummary: 'ఆపు',
    quickActions: 'త్వరిత చర్యలు',
    newDebriefBtn: 'కొత్త వివరాలు మాట్లాడు',
    reviewIncompleteBtn: 'అసంపూర్ణ రికార్డులు',
    openRegisterBtn: 'రిజిస్టర్ చూడు',
    viewActionsBtn: 'చర్యల జాబితా',

    regTitle: 'అధికారిక ధృవీకరించిన రిజిస్టర్',
    regSubtitle: 'ధృవీకరించిన రికార్డులు మాత్రమే ఇక్కడ కనిపిస్తాయి మరియు ఎగుమతి అవుతాయి.',
    exportCsv: 'CSV డౌన్‌లోడ్ చేయి',
    printView: 'ప్రింట్ / PDF భద్రపరచు',
    noConfirmedRecords: 'ఇంకా ఏ రికార్డు ధృవీకరించబడలేదు.',

    memTitle: 'స్థానిక మెమరీ మరియు పదాలు',
    memSubtitle: 'సిబ్బంది ఆమోదించిన స్థానిక పదాలు. రోగి వివరాలు నిల్వ చేయబడవు.',
    approvedTerms: 'ఆమోదించిన పదాలు:',
    deleteItem: 'తొలగించు',
    deleteAllData: 'మొత్తం డేటాను తొలగించు',
    deleteConfirm: 'నిజంగా మొత్తం డేటాను తొలగించాలనుకుంటున్నారా?',

    accuracyTitle: 'ఖచ్చితత్వం & పరిమితులు',
    accuracySubtitle: 'నమూనా మూల్యాంకన ఫలితాలు',
    limitsWarningTitle: 'బోల్‌బహీ పరిమితులు మరియు హెచ్చరికలు',
    langCapabilitiesTitle: 'బహుభాషా సామర్థ్యం మరియు స్థితి'
  },

  ml: {
    appTitle: 'ബോൽബഹി',
    appSubtitle: 'ആശ & എഎൻഎം ഡിജിറ്റൽ രജിസ്റ്റർ',
    tagline: 'ദിവസത്തെ വിശേഷങ്ങൾ പറയൂ, രജിസ്റ്റർ താനേ നിറയും',
    navSpeak: 'സംസാരിക്കൂ',
    navReview: 'പരിശോധന',
    navDashboard: 'ഇന്നത്തെ കണക്ക്',
    navRegister: 'സ്ഥിരീകരിച്ച രജിസ്റ്റർ',
    navMemory: 'മെമ്മറി',
    navAccuracy: 'കൃത്യതയും പരിമിതികളും',
    largePrint: 'വലിയ അക്ഷരം (A+)',
    normalPrint: 'സാധാരണ അക്ഷരം (A)',
    highContrast: 'ഹൈ കോൺട്രാസ്റ്റ്',
    accessCode: 'ആക്സസ് കോഡ്',
    saveCode: 'കോഡ് സൂക്ഷിക്കുക',
    codePlaceholder: 'Enter access code',

    recordTitle: 'ഇന്നത്തെ ഭവന സന്ദർശനങ്ങൾ പറയൂ',
    recordHint: '2 മുതൽ 4 മിനിറ്റിൽ എല്ലാ വീടുകളുടെയും വിവരങ്ങൾ മലയാളത്തിൽ പറയുക.',
    recordStart: 'റെക്കോർഡിംഗ് തുടങ്ങൂ',
    recordStop: 'റെക്കോർഡിംഗ് അവസാനിപ്പിക്കൂ',
    recordingActive: 'റെക്കോർഡിംഗ് പുരോഗമിക്കുന്നു...',
    typeInstead: 'ടൈപ്പ് ചെയ്ത് നൽകൂ',
    pastePlaceholder: 'ഇവിടെ ഇന്നത്തെ സന്ദർശന വിവരങ്ങൾ ടൈപ്പ് ചെയ്യുക...',
    processTranscript: 'വിവരങ്ങൾ രേഖപ്പെടുത്തൂ',
    consentText: 'സമ്മതം: ഇതൊരു ഭരണപരമായ ടൂൾ മാത്രമാണ്, കൃത്രിമ (സിന്തറ്റിക്) വിവരങ്ങൾ മാത്രമാണ് ഉപയോഗിക്കുന്നത്.',
    demoButton: 'ഡെമോ പ്രവർത്തിപ്പിക്കൂ',
    demoDesc: 'മൈക്ക് ഇല്ലാതെ 3 വീടുകളുടെ മാതൃകാ വിവരങ്ങൾ പരിശോധിക്കുക',
    chunksProgress: 'ഓഡിയോ ഭാഗം:',
    languageSelect: 'ഭാഷ:',

    reviewTitle: 'സന്ദർശന അവലോകനം (Exceptions First)',
    reviewSubtitle: 'പ്രശ്നങ്ങളുള്ള രേഖകൾ ആദ്യം കാണാം. ശരിയാക്കിയ ശേഷം മാത്രം സ്ഥിരീകരിക്കുക.',
    noRecords: 'വിവരങ്ങൾ ഒന്നും ലഭ്യമല്ല. "സംസാരിക്കൂ" സ്ക്രീനിൽ നിന്ന് നൽകുക.',
    beneficiaryName: 'ഗുണഭോക്താവിന്റെ പേര്:',
    type: 'വിഭാഗം:',
    gestation: 'ഗർഭകാലം:',
    age: 'പ്രായം:',
    symptoms: 'ലക്ഷണങ്ങൾ:',
    vaccinations: 'പ്രതിരോധ കുത്തിവയ്പ്പുകൾ:',
    followUp: 'അടുത്ത സന്ദർശനം:',
    dangerSigns: 'അപകട ലക്ഷണങ്ങൾ (MoHFW):',
    readBack: 'കേൾക്കൂ (Read Back)',
    readingBack: 'വായിക്കുന്നു...',
    correctVoiceOrText: 'തിരുത്തുക (സംസാരിച്ചോ എഴുതിയോ):',
    correctPlaceholder: 'ഉദാ: "സവിത, സുനിത അല്ല" അല്ലെങ്കിൽ "പ്രായം 14 ദിവസം"',
    applyCorrection: 'തിരുത്തൽ വരുത്തുക',
    undoCorrection: 'റദ്ദാക്കുക (Undo)',
    confirmRecord: 'സ്ഥിരീകരിക്കുക (Confirm)',
    confirmedBadge: 'സ്ഥിരീകരിച്ചു',
    draftBadge: 'അപൂർണ്ണ ഡ്രാഫ്റ്റ്',
    blockingReasonTitle: 'സ്ഥിരീകരിക്കാൻ ഈ വിവരങ്ങൾ ആവശ്യമാണ്:',
    anmInformedBtn: 'ANM-നെ അറിയിച്ചു',
    anmInformedDone: 'ANM അറിയിപ്പ് പൂർത്തിയായി',

    dashTitle: 'ഇന്നത്തെ കണക്ക് (Day-Close Summary)',
    dashSubtitle: 'ഇന്നത്തെ ജോലിയുടെ പൂർണ്ണമായ കണക്കും വിവരങ്ങളും',
    dailyOverview: 'ദൈനംദിന അവലോകനം',
    reconciliationCard: 'സന്ദർശന വിവരങ്ങൾ ഒത്തുനോക്കൽ (Reconciliation)',
    visitsMentioned: 'പറഞ്ഞ വീടുകൾ',
    recordsFound: 'രേഖപ്പെടുത്തിയവ',
    recordsConfirmed: 'സ്ഥിരീകരിച്ചവ',
    recordsIncomplete: 'അപൂർണ്ണമായവ',
    reconciledMatch: 'വീടുകളുടെ എണ്ണവും രേഖകളും കൃത്യമായി ഒത്തുപോകുന്നു.',
    priorityAttention: 'മുൻഗണന നൽകേണ്ടവ (Priority Attention)',
    openDangerFlags: 'പരിഹരിക്കാത്ത അപകട ലക്ഷണങ്ങൾ',
    noOpenDanger: 'അപകട ലക്ഷണങ്ങൾ ഒന്നും തന്നെയില്ല. എല്ലാം സുരക്ഷിതം.',
    followUpsCard: 'വരാനിരിക്കുന്ന ഫോളോ-അപ്പ് സന്ദർശനങ്ങൾ',
    spokenSummaryCard: 'ശബ്ദ സംഗ്രഹം കേൾക്കൂ',
    playSummary: 'സംഗ്രഹം പ്ലേ ചെയ്യൂ',
    stopSummary: 'നിർത്തൂ',
    quickActions: 'ദ്രുത നടപടികൾ',
    newDebriefBtn: 'പുതിയ വിവരങ്ങൾ നൽകൂ',
    reviewIncompleteBtn: 'അപൂർണ്ണ രേഖകൾ പരിശോധിക്കൂ',
    openRegisterBtn: 'രജിസ്റ്റർ കാണൂ',
    viewActionsBtn: 'നടപടി പട്ടിക',

    regTitle: 'ഔദ്യോഗിക സ്ഥിരീകരിച്ച രജിസ്റ്റർ',
    regSubtitle: 'സ്ഥിരീകരിച്ച വിവരങ്ങൾ മാത്രമേ ഇവിടെ കാണിക്കുകയും എക്സ്പോർട്ട് ചെയ്യുകയും ഉള്ളൂ.',
    exportCsv: 'CSV ഡൗൺലോഡ് ചെയ്യൂ',
    printView: 'പ്രിന്റ് / PDF സൂക്ഷിക്കൂ',
    noConfirmedRecords: 'ഇതുവരെ വിവരങ്ങൾ ഒന്നും സ്ഥിരീകരിച്ചിട്ടില്ല.',

    memTitle: 'പ്രാദേശിക മെമ്മറിയും പദാവലിയും',
    memSubtitle: 'ആരോഗ്യ പ്രവർത്തകർ അംഗീകരിച്ച വാക്കുകൾ. രോഗികളുടെ വിവരങ്ങൾ സൂക്ഷിക്കില്ല.',
    approvedTerms: 'അംഗീകരിച്ച വാക്കുകൾ:',
    deleteItem: 'നീക്കം ചെയ്യൂ',
    deleteAllData: 'എല്ലാ വിവരങ്ങളും മായ്ക്കുക',
    deleteConfirm: 'തീർച്ചയായും എല്ലാ വിവരങ്ങളും നീക്കം ചെയ്യണമെന്നുണ്ടോ?',

    accuracyTitle: 'കൃത്യതയും പരിമിതികളും',
    accuracySubtitle: 'മൂല്യനിർണ്ണയ ഫലങ്ങളും നിർദ്ദേശങ്ങളും',
    limitsWarningTitle: 'ബോൽബഹിയുടെ പരിമിതികളും ശ്രദ്ധിക്കേണ്ട കാര്യങ്ങളും',
    langCapabilitiesTitle: 'ഭാഷാ പിന്തുണയും പരിശോധനയും'
  },

  en: {
    appTitle: 'Bolbahi',
    appSubtitle: 'Digital Ledger for ASHA & ANM Workers',
    tagline: 'Speak your day, your register fills itself',
    navSpeak: 'Speak',
    navReview: 'Review',
    navDashboard: 'Summary',
    navRegister: 'Register',
    navMemory: 'Memory',
    navAccuracy: 'Accuracy & Limits',
    largePrint: 'Large Print (A+)',
    normalPrint: 'Normal Print (A)',
    highContrast: 'High Contrast',
    accessCode: 'Access Code',
    saveCode: 'Save Code',
    codePlaceholder: 'Enter access code',

    recordTitle: 'Debrief Today’s Home Visits',
    recordHint: 'Speak for 2 to 4 minutes about your visits in Hindi, English, Kannada, Tamil, Telugu, or Malayalam.',
    recordStart: 'Start Recording',
    recordStop: 'Finish Recording',
    recordingActive: 'Recording in progress...',
    typeInstead: 'Type or Paste Instead',
    pastePlaceholder: 'Type or paste today’s visit debrief here...',
    processTranscript: 'Process Debrief',
    consentText: 'Consent: I understand this is an administrative tool and all demonstration data is synthetic.',
    demoButton: 'Run Synthetic Demo',
    demoDesc: 'Processes a real 3-visit synthetic debrief through the pipeline without mic',
    chunksProgress: 'Audio Chunk:',
    languageSelect: 'Language:',

    reviewTitle: 'Visit Review (Exceptions First)',
    reviewSubtitle: 'Records with issues appear first. Only confirmed records enter the official register.',
    noRecords: 'No records yet. Please debrief a session on the Speak screen.',
    beneficiaryName: 'Beneficiary Name:',
    type: 'Type:',
    gestation: 'Gestation:',
    age: 'Age:',
    symptoms: 'Symptoms:',
    vaccinations: 'Vaccinations:',
    followUp: 'Next Visit:',
    dangerSigns: 'Danger Signs (MoHFW):',
    readBack: 'Read Back',
    readingBack: 'Reading back...',
    correctVoiceOrText: 'Correct (Spoken or Typed):',
    correctPlaceholder: 'e.g., "Savita, not Sunita" or "age is 14 days"',
    applyCorrection: 'Apply Correction',
    undoCorrection: 'Undo Last Correction',
    confirmRecord: 'Confirm Record',
    confirmedBadge: 'Confirmed',
    draftBadge: 'Draft',
    blockingReasonTitle: 'Cannot confirm until resolved:',
    anmInformedBtn: 'Mark ANM Informed',
    anmInformedDone: 'ANM Informed',

    dashTitle: 'Day-Close Summary ("Aaj Ka Hisaab")',
    dashSubtitle: 'Complete accounting and reconciliation of today’s debrief session',
    dailyOverview: 'Daily Overview',
    reconciliationCard: 'Activity Reconciliation',
    visitsMentioned: 'Visits Mentioned',
    recordsFound: 'Records Found',
    recordsConfirmed: 'Records Confirmed',
    recordsIncomplete: 'Records Requiring Attention',
    reconciledMatch: 'Visits mentioned matches records found.',
    priorityAttention: 'Priority Attention Required',
    openDangerFlags: 'Open Danger Flags',
    noOpenDanger: 'No open danger signs. All acknowledged or clear.',
    followUpsCard: 'Upcoming Follow-ups Due',
    spokenSummaryCard: 'Spoken Day-Close Summary',
    playSummary: 'Listen to Summary',
    stopSummary: 'Stop',
    quickActions: 'Quick Navigation',
    newDebriefBtn: 'Start New Debrief',
    reviewIncompleteBtn: 'Review Incomplete Records',
    openRegisterBtn: 'Open Confirmed Register',
    viewActionsBtn: 'View Action Items',

    regTitle: 'Official Confirmed Register',
    regSubtitle: 'Only confirmed records appear here and in the official CSV export.',
    exportCsv: 'Export CSV (with Evidence Quotes)',
    printView: 'Print / Save PDF',
    noConfirmedRecords: 'No confirmed records yet. Please review and confirm records.',

    memTitle: 'Local Memory & Terms',
    memSubtitle: 'Worker-approved local places and terms. Identifiable patient data is never stored.',
    approvedTerms: 'Approved Terms & Places:',
    deleteItem: 'Delete',
    deleteAllData: 'Delete All Data (One-Click Wipe)',
    deleteConfirm: 'Are you sure you want to permanently wipe all stored sessions and records?',

    accuracyTitle: 'Accuracy & Clinical Limits',
    accuracySubtitle: 'Real measured benchmark performance and non-diagnostic disclaimers',
    limitsWarningTitle: 'How Bolbahi Can Be Wrong & Limits of Use',
    langCapabilitiesTitle: 'Multilingual Validation Matrix'
  }
};
