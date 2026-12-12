export type Language = 'hi' | 'kn' | 'ta' | 'te' | 'ml' | 'en';

export interface NativeLanguageOption {
  code: Language;
  nativeLabel: string;
  englishName: string;
  bcp47: string;
  uiVerifiedByNativeSpeaker: boolean;
}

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

  // Login / Unlock Screen (Feature 1)
  unlockTitle: string;
  unlockSubtitle: string;
  unlockBtn: string;
  unlockBusy: string;
  unlockReadAloud: string;
  unlockStopAudio: string;
  unlockSpokenInstructions: string;
  unlockNativeNotice: string;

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
