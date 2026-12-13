export type ExportLanguage = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'ml';

export interface ExportStrings {
  lang: ExportLanguage;
  registerTitle: string;
  scopeAll: string;
  scopeConfirmed: string;
  scopeLabelPrefix: string;
  generatedLabel: string;
  recordsCountLabel: string;
  workerLabel: string;
  disclaimer: string;
  emptyRegister: string;
  typeLabel: string;
  detailLabel: string;
  locationLabel: string;
  symptomsLabel: string;
  followUpLabel: string;
  observationsLabel: string;
  evidenceLabel: string;
  noneRecorded: string;
  none: string;
  notSpecified: string;
  pending: string;
  unnamedEntry: string;
  anmInformed: string;
  reviewRequired: string;
  openFlag: string;
  statusConfirmed: string;
  statusUnconfirmedPrefix: string;
  statuses: Record<string, string>;
  beneficiaryTypes: Record<string, string>;
  csvHeaders: string[];
  hisaabTitlePrefix: string;
  privacyRedactedNote: string;
  privacyFullNote: string;
  visitsMentionedLabel: string;
  savedEntriesLabel: string;
  confirmedLabel: string;
  awaitingReviewLabel: string;
  incompleteDraftsLabel: string;
  pendingFollowUpsLabel: string;
  visitBreakdownTitle: string;
  noHisaabVisits: string;
  redactedBeneficiaryPrefix: string;
  privacyToggleSummarySuffix: string;
}

const EN_STRINGS: ExportStrings = {
  lang: 'en',
  registerTitle: 'BolBahi Fieldwork Register',
  scopeAll: 'ALL RECORDS (INCLUDES UNCONFIRMED DRAFTS)',
  scopeConfirmed: 'OFFICIALLY CONFIRMED RECORDS ONLY',
  scopeLabelPrefix: 'Export Scope',
  generatedLabel: 'Generated',
  recordsCountLabel: 'Records',
  workerLabel: 'Worker',
  disclaimer: 'Administrative documentation only; does not diagnose or prescribe medical treatment.',
  emptyRegister: 'No records match this export scope.',
  typeLabel: 'Type',
  detailLabel: 'Detail',
  locationLabel: 'Location',
  symptomsLabel: 'Symptoms',
  followUpLabel: 'Follow-up',
  observationsLabel: 'Observations',
  evidenceLabel: 'Transcript evidence',
  noneRecorded: 'None recorded',
  none: 'None',
  notSpecified: 'Not specified',
  pending: 'Pending',
  unnamedEntry: 'Unnamed Entry',
  anmInformed: 'ANM Informed',
  reviewRequired: 'Review Required',
  openFlag: 'Open',
  statusConfirmed: 'OFFICIALLY CONFIRMED',
  statusUnconfirmedPrefix: 'UNCONFIRMED',
  statuses: {
    captured: 'Captured',
    incomplete: 'Incomplete',
    awaiting_review: 'Awaiting Review',
    ready_for_confirmation: 'Ready for Confirmation',
    confirmed: 'Confirmed',
    draft: 'Draft'
  },
  beneficiaryTypes: {
    pregnant_woman: 'Pregnant Woman',
    newborn: 'Newborn',
    child: 'Child',
    general: 'General',
    unspecified: 'Unspecified'
  },
  csvHeaders: [
    'Export Scope',
    'Record ID',
    'Session ID',
    'Status',
    'Confirmed At',
    'Beneficiary Name',
    'Type',
    'Location',
    'Gestation',
    'Age',
    'Symptoms',
    'Danger Signs',
    'Vaccinations Given',
    'Vaccinations Planned',
    'Follow Up',
    'Evidence Quotes'
  ],
  hisaabTitlePrefix: 'BolBahi — Aaj Ka Hisaab',
  privacyRedactedNote: 'Privacy mode enabled: beneficiary names redacted.',
  privacyFullNote: 'Full administrative daily summary (includes beneficiary names; share only with authorized supervisors).',
  visitsMentionedLabel: 'Visits Mentioned',
  savedEntriesLabel: 'Saved Entries',
  confirmedLabel: 'Confirmed',
  awaitingReviewLabel: 'Awaiting Review',
  incompleteDraftsLabel: 'Incomplete Drafts',
  pendingFollowUpsLabel: 'Pending Follow-ups',
  visitBreakdownTitle: 'Visit Breakdown',
  noHisaabVisits: 'No visits recorded for this date.',
  redactedBeneficiaryPrefix: 'Beneficiary',
  privacyToggleSummarySuffix: 'Beneficiary names hidden per privacy toggle.'
};

const DICTIONARIES: Record<ExportLanguage, ExportStrings> = {
  en: EN_STRINGS,
  hi: {
    lang: 'hi',
    registerTitle: 'बोलबही फील्डवर्क रजिस्टर',
    scopeAll: 'सभी रिकॉर्ड (अपुष्ट ड्राफ्ट सहित)',
    scopeConfirmed: 'केवल आधिकारिक रूप से पुष्ट रिकॉर्ड',
    scopeLabelPrefix: 'निर्यात दायरा',
    generatedLabel: 'तैयार किया गया',
    recordsCountLabel: 'रिकॉर्ड',
    workerLabel: 'कार्यकर्ता',
    disclaimer: 'केवल प्रशासनिक दस्तावेज़ीकरण; चिकित्सा निदान या उपचार की सलाह नहीं देता।',
    emptyRegister: 'इस निर्यात दायरे में कोई रिकॉर्ड नहीं है।',
    typeLabel: 'श्रेणी',
    detailLabel: 'विवरण',
    locationLabel: 'गाँव / स्थान',
    symptomsLabel: 'लक्षण',
    followUpLabel: 'फॉलो-अप',
    observationsLabel: 'चेतावनी संकेत',
    evidenceLabel: 'प्रतिलेख प्रमाण',
    noneRecorded: 'कोई दर्ज नहीं',
    none: 'कोई नहीं',
    notSpecified: 'उल्लेखित नहीं',
    pending: 'बकाया',
    unnamedEntry: 'बिना नाम प्रविष्टि',
    anmInformed: 'ANM को सूचित',
    reviewRequired: 'समीक्षा आवश्यक',
    openFlag: 'खुला',
    statusConfirmed: 'आधिकारिक रूप से पुष्ट',
    statusUnconfirmedPrefix: 'अपुष्ट',
    statuses: {
      captured: 'दर्ज',
      incomplete: 'अधूरा',
      awaiting_review: 'समीक्षा बाकी',
      ready_for_confirmation: 'पुष्टि के लिए तैयार',
      confirmed: 'पुष्ट',
      draft: 'ड्राफ्ट'
    },
    beneficiaryTypes: {
      pregnant_woman: 'गर्भवती महिला',
      newborn: 'नवजात शिशु',
      child: 'बच्चा',
      general: 'सामान्य',
      unspecified: 'अनिर्दिष्ट'
    },
    csvHeaders: [
      'निर्यात दायरा',
      'रिकॉर्ड आईडी',
      'सत्र आईडी',
      'स्थिति',
      'पुष्टि समय',
      'लाभार्थी नाम',
      'श्रेणी',
      'स्थान / गाँव',
      'गर्भावस्था अवधि',
      'आयु',
      'लक्षण',
      'खतरे के संकेत',
      'दिए गए टीके',
      'नियोजित टीके',
      'फॉलो-अप',
      'प्रतिलेख प्रमाण'
    ],
    hisaabTitlePrefix: 'बोलबही — आज का हिसाब',
    privacyRedactedNote: 'गोपनीयता मोड सक्रिय: लाभार्थियों के नाम छिपाए गए हैं।',
    privacyFullNote: 'पूर्ण प्रशासनिक दैनिक सारांश (लाभार्थी नाम सहित; केवल अधिकृत पर्यवेक्षकों के साथ साझा करें)।',
    visitsMentionedLabel: 'उल्लेखित भेंट',
    savedEntriesLabel: 'सहेजी गई प्रविष्टियाँ',
    confirmedLabel: 'पुष्ट',
    awaitingReviewLabel: 'समीक्षा बाकी',
    incompleteDraftsLabel: 'अधूरे ड्राफ्ट',
    pendingFollowUpsLabel: 'बकाया फॉलो-अप',
    visitBreakdownTitle: 'भेंट विवरण',
    noHisaabVisits: 'इस तिथि के लिए कोई भेंट दर्ज नहीं है।',
    redactedBeneficiaryPrefix: 'लाभार्थी',
    privacyToggleSummarySuffix: 'गोपनीयता विकल्प के अनुसार लाभार्थी नाम छिपाए गए हैं।'
  },
  kn: {
    lang: 'kn',
    registerTitle: 'ಬೋಲ್‌ಬಹೀ ಕ್ಷೇತ್ರಕಾರ್ಯ ನೋಂದಣಿ',
    scopeAll: 'ಎಲ್ಲಾ ದಾಖಲೆಗಳು (ದೃಢೀಕರಿಸದ ಕರಡುಗಳು ಸೇರಿ)',
    scopeConfirmed: 'ಅಧಿಕೃತವಾಗಿ ದೃಢೀಕರಿಸಿದ ದಾಖಲೆಗಳು ಮಾತ್ರ',
    scopeLabelPrefix: 'ರಫ್ತು ವ್ಯಾಪ್ತಿ',
    generatedLabel: 'ರಚಿಸಿದ ದಿನಾಂಕ',
    recordsCountLabel: 'ದಾಖಲೆಗಳು',
    workerLabel: 'ಕಾರ್ಯಕರ್ತೆ',
    disclaimer: 'ಇದು ಆಡಳಿತಾತ್ಮಕ ದಾಖಲಾತಿ ಮಾತ್ರ; ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯ ಅಥವಾ ಚಿಕಿತ್ಸೆಯಲ್ಲ.',
    emptyRegister: 'ಈ ವ್ಯಾಪ್ತಿಗೆ ಯಾವುದೇ ದಾಖಲೆಗಳಿಲ್ಲ.',
    typeLabel: 'ವರ್ಗ',
    detailLabel: 'ವಿವರ',
    locationLabel: 'ಗ್ರಾಮ / ಸ್ಥಳ',
    symptomsLabel: 'ಲಕ್ಷಣಗಳು',
    followUpLabel: 'ಫಾಲೋ-ಅಪ್',
    observationsLabel: 'ಎಚ್ಚರಿಕೆ ಚಿಹ್ನೆಗಳು',
    evidenceLabel: 'ಧ್ವನಿ ಲಿಪಿ ಸಾಕ್ಷ್ಯ',
    noneRecorded: 'ದಾಖಲಾಗಿಲ್ಲ',
    none: 'ಯಾವುದೂ ಇಲ್ಲ',
    notSpecified: 'ತಿಳಿಸಿಲ್ಲ',
    pending: 'ಬಾಕಿ ಇದೆ',
    unnamedEntry: 'ಹೆಸರಿಲ್ಲದ ನಮೂದು',
    anmInformed: 'ANM ಗೆ ತಿಳಿಸಲಾಗಿದೆ',
    reviewRequired: 'ಪರಿಶೀಲನೆ ಅಗತ್ಯ',
    openFlag: 'ತೆರೆದಿದೆ',
    statusConfirmed: 'ಅಧಿಕೃತವಾಗಿ ದೃಢೀಕೃತ',
    statusUnconfirmedPrefix: 'ದೃಢೀಕರಿಸದ',
    statuses: {
      captured: 'ದಾಖಲಾಗಿದೆ',
      incomplete: 'ಅಪೂರ್ಣ',
      awaiting_review: 'ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ',
      ready_for_confirmation: 'ದೃಢೀಕರಣಕ್ಕೆ ಸಿದ್ಧ',
      confirmed: 'ದೃಢೀಕೃತ',
      draft: 'ಕರಡು'
    },
    beneficiaryTypes: {
      pregnant_woman: 'ಗರ್ಭಿಣಿ ಮಹಿಳೆ',
      newborn: 'ನವಜಾತ ಶಿಶು',
      child: 'ಮಗು',
      general: 'ಸಾಮಾನ್ಯ',
      unspecified: 'ತಿಳಿಸಿಲ್ಲ'
    },
    csvHeaders: [
      'ರಫ್ತು ವ್ಯಾಪ್ತಿ',
      'ದಾಖಲೆ ಐಡಿ',
      'ಸೆಷನ್ ಐಡಿ',
      'ಸ್ಥಿತಿ',
      'ದೃಢೀಕರಿಸಿದ ಸಮಯ',
      'ಫಲಾನುಭವಿ ಹೆಸರು',
      'ವರ್ಗ',
      'ಸ್ಥಳ',
      'ಗರ್ಭಾವಸ್ಥೆ',
      'ವಯಸ್ಸು',
      'ಲಕ್ಷಣಗಳು',
      'ಅಪಾಯದ ಚಿಹ್ನೆಗಳು',
      'ನೀಡಿದ ಲಸಿಕೆಗಳು',
      'ಯೋಜಿತ ಲಸಿಕೆಗಳು',
      'ಫಾಲೋ-ಅಪ್',
      'ಸಾಕ್ಷ್ಯ ಉಲ್ಲೇಖಗಳು'
    ],
    hisaabTitlePrefix: 'ಬೋಲ್‌ಬಹೀ — ಇಂದಿನ ಲೆಕ್ಕ (Aaj Ka Hisaab)',
    privacyRedactedNote: 'ಗೌಪ್ಯತೆ ಮೋಡ್ ಸಕ್ರಿಯವಾಗಿದೆ: ಫಲಾನುಭವಿಗಳ ಹೆಸರು ಮರೆಮಾಡಲಾಗಿದೆ.',
    privacyFullNote: 'ಪೂರ್ಣ ಆಡಳಿತಾತ್ಮಕ ದೈನಂದಿನ ಸಾರಾಂಶ (ಹೆಸರುಗಳು ಸೇರಿವೆ; ಅಧಿಕೃತ ಮೇಲ್ವಿಚಾರಕರೊಂದಿಗೆ ಮಾತ್ರ ಹಂಚಿಕೊಳ್ಳಿ).',
    visitsMentionedLabel: 'ತಿಳಿಸಿದ ಭೇಟಿಗಳು',
    savedEntriesLabel: 'ಉಳಿಸಿದ ನಮೂದುಗಳು',
    confirmedLabel: 'ದೃಢೀಕೃತ',
    awaitingReviewLabel: 'ಪರಿಶೀಲನೆ ಬಾಕಿ',
    incompleteDraftsLabel: 'ಅಪೂರ್ಣ ಕರಡುಗಳು',
    pendingFollowUpsLabel: 'ಬಾಕಿ ಫಾಲೋ-ಅಪ್‌ಗಳು',
    visitBreakdownTitle: 'ಭೇಟಿ ವಿವರಗಳು',
    noHisaabVisits: 'ಈ ದಿನಾಂಕಕ್ಕೆ ಯಾವುದೇ ಭೇಟಿಗಳು ದಾಖಲಾಗಿಲ್ಲ.',
    redactedBeneficiaryPrefix: 'ಫಲಾನುಭವಿ',
    privacyToggleSummarySuffix: 'ಗೌಪ್ಯತೆ ಆಯ್ಕೆಯಂತೆ ಫಲಾನುಭವಿಗಳ ಹೆಸರು ಮರೆಮಾಡಲಾಗಿದೆ.'
  },
  ta: {
    lang: 'ta',
    registerTitle: 'போல்பஹி களப்பணி பதிவேடு',
    scopeAll: 'அனைத்து பதிவுகளும் (உறுதிப்படுத்தாத வரைவுகள் உட்பட)',
    scopeConfirmed: 'அதிகாரப்பூர்வமாக உறுதிப்படுத்தப்பட்டவை மட்டும்',
    scopeLabelPrefix: 'ஏற்றுமதி வரம்பு',
    generatedLabel: 'உருவாக்கப்பட்டது',
    recordsCountLabel: 'பதிவுகள்',
    workerLabel: 'பணியாளர்',
    disclaimer: 'நிர்வாக ஆவணப்படுத்தல் மட்டுமே; மருத்துவ நோய் கண்டறிதல் அல்லது சிகிச்சை அல்ல.',
    emptyRegister: 'இந்த வரம்பில் பதிவுகள் இல்லை.',
    typeLabel: 'வகை',
    detailLabel: 'விவரம்',
    locationLabel: 'கிராமம் / இடம்',
    symptomsLabel: 'அறிகுறிகள்',
    followUpLabel: 'பின்தொடர்தல்',
    observationsLabel: 'கவனிப்புகள்',
    evidenceLabel: 'உரைச் சான்று',
    noneRecorded: 'பதிவு இல்லை',
    none: 'இல்லை',
    notSpecified: 'குறிப்பிடப்படவில்லை',
    pending: 'நிலுவையில்',
    unnamedEntry: 'பெயரில்லாத பதிவு',
    anmInformed: 'ANM-க்கு தெரிவிக்கப்பட்டது',
    reviewRequired: 'மறுஆய்வு தேவை',
    openFlag: 'திறந்த நிலை',
    statusConfirmed: 'அதிகாரப்பூர்வமாக உறுதிப்படுத்தப்பட்டது',
    statusUnconfirmedPrefix: 'உறுதிப்படுத்தப்படாதது',
    statuses: {
      captured: 'சேகரிக்கப்பட்டது',
      incomplete: 'முழுமையற்றது',
      awaiting_review: 'மறுஆய்வு நிலுவை',
      ready_for_confirmation: 'உறுதிப்படுத்த தயார்',
      confirmed: 'உறுதிப்படுத்தப்பட்டது',
      draft: 'வரைவு'
    },
    beneficiaryTypes: {
      pregnant_woman: 'கர்ப்பிணிப் பெண்',
      newborn: 'பிறந்த குழந்தை',
      child: 'குழந்தை',
      general: 'பொது',
      unspecified: 'குறிப்பிடப்படவில்லை'
    },
    csvHeaders: [
      'ஏற்றுமதி வரம்பு',
      'பதிவு ஐடி',
      'அமர்வு ஐடி',
      'நிலை',
      'உறுதி செய்த நேரம்',
      'பயனாளர் பெயர்',
      'வகை',
      'இடம்',
      'கர்ப்ப காலம்',
      'வயது',
      'அறிகுறிகள்',
      'அபாய அறிகுறிகள்',
      'வழங்கிய தடுப்பூசிகள்',
      'திட்டமிட்ட தடுப்பூசிகள்',
      'பின்தொடர்தல்',
      'சான்று மேற்கோள்கள்'
    ],
    hisaabTitlePrefix: 'போல்பஹி — இன்றைய கணக்கு',
    privacyRedactedNote: 'தனியுரிமை முறை: பயனாளர் பெயர்கள் மறைக்கப்பட்டுள்ளன.',
    privacyFullNote: 'முழு நிர்வாக தினசரி சுருக்கம் (பெயர்கள் உட்பட; அங்கீகரிக்கப்பட்ட மேற்பார்வையாளர்களுடன் மட்டும் பகிரவும்).',
    visitsMentionedLabel: 'குறிப்பிட்ட வருகைகள்',
    savedEntriesLabel: 'சேமித்த பதிவுகள்',
    confirmedLabel: 'உறுதிப்படுத்தியது',
    awaitingReviewLabel: 'மறுஆய்வு நிலுவை',
    incompleteDraftsLabel: 'முழுமையற்ற வரைவுகள்',
    pendingFollowUpsLabel: 'நிலுவை பின்தொடர்தல்கள்',
    visitBreakdownTitle: 'வருகை விவரம்',
    noHisaabVisits: 'இந்த தேதிக்கு வருகைகள் எதுவும் பதிவாகவில்லை.',
    redactedBeneficiaryPrefix: 'பயனாளர்',
    privacyToggleSummarySuffix: 'தனியுரிமை அமைப்பின்படி பெயர்கள் மறைக்கப்பட்டுள்ளன.'
  },
  te: {
    lang: 'te',
    registerTitle: 'బోల్‌బహీ ఫీల్డ్‌వర్క్ రిజిస్టర్',
    scopeAll: 'అన్ని రికార్డులు (నిర్ధారించని డ్రాఫ్ట్‌లతో సహా)',
    scopeConfirmed: 'అధికారికంగా నిర్ధారించిన రికార్డులు మాత్రమే',
    scopeLabelPrefix: 'ఎగుమతి పరిధి',
    generatedLabel: 'తయారు చేసిన తేదీ',
    recordsCountLabel: 'రికార్డులు',
    workerLabel: 'కార్యకర్త',
    disclaimer: 'పరిపాలనా నమోదు కోసం మాత్రమే; వైద్య నిర్ధారణ లేదా చికిత్స సలహా ఇవ్వదు.',
    emptyRegister: 'ఈ పరిధిలో రికార్డులు లేవు.',
    typeLabel: 'రకం',
    detailLabel: 'వివరం',
    locationLabel: 'గ్రామం / ప్రదేశం',
    symptomsLabel: 'లక్షణాలు',
    followUpLabel: 'ఫాలో-అప్',
    observationsLabel: 'పరిశీలనలు',
    evidenceLabel: 'సంభాషణ సాక్ష్యం',
    noneRecorded: 'నమోదు కాలేదు',
    none: 'ఏదీ లేదు',
    notSpecified: 'పేర్కొనలేదు',
    pending: 'పెండింగ్',
    unnamedEntry: 'పేరు లేని నమోదు',
    anmInformed: 'ANM కు తెలియజేయబడింది',
    reviewRequired: 'సమీక్ష అవసరం',
    openFlag: 'తెరిచి ఉంది',
    statusConfirmed: 'అధికారికంగా నిర్ధారించబడింది',
    statusUnconfirmedPrefix: 'నిర్ధారించబడలేదు',
    statuses: {
      captured: 'సేకరించబడింది',
      incomplete: 'అసంపూర్తి',
      awaiting_review: 'సమీక్షలో ఉంది',
      ready_for_confirmation: 'నిర్ధారణకు సిద్ధం',
      confirmed: 'నిర్ధారించబడింది',
      draft: 'డ్రాఫ్ట్'
    },
    beneficiaryTypes: {
      pregnant_woman: 'గర్భిణీ స్త్రీ',
      newborn: 'నవజాత శిశువు',
      child: 'పిల్లలు',
      general: 'సాధారణం',
      unspecified: 'పేర్కొనలేదు'
    },
    csvHeaders: [
      'ఎగుమతి పరిధి',
      'రికార్డ్ ఐడి',
      'సెషన్ ఐడి',
      'స్థితి',
      'నిర్ధారించిన సమయం',
      'లబ్ధిదారు పేరు',
      'రకం',
      'ప్రదేశం',
      'గర్భధారణ కాలం',
      'వయసు',
      'లక్షణాలు',
      'ప్రమాద సంకేతాలు',
      'ఇచ్చిన టీకాలు',
      'ప్రణాళిక చేసిన టీకాలు',
      'ఫాలో-అప్',
      'సాక్ష్య వాక్యాలు'
    ],
    hisaabTitlePrefix: 'బోల్‌బహీ — నేటి లెక్క',
    privacyRedactedNote: 'గోప్యతా మోడ్: లబ్ధిదారుల పేర్లు దాచబడ్డాయి.',
    privacyFullNote: 'పూర్తి పరిపాలనా రోజువారీ సారాంశం (పేర్లతో సహా; అధికారికులతో మాత్రమే పంచుకోండి).',
    visitsMentionedLabel: 'పేర్కొన్న సందర్శనలు',
    savedEntriesLabel: 'సేవ్ చేసినవి',
    confirmedLabel: 'నిర్ధారించినవి',
    awaitingReviewLabel: 'సమీక్షలో ఉన్నవి',
    incompleteDraftsLabel: 'అసంపూర్తి డ్రాఫ్ట్‌లు',
    pendingFollowUpsLabel: 'పెండింగ్ ఫాలో-అప్‌లు',
    visitBreakdownTitle: 'సందర్శనల వివరాలు',
    noHisaabVisits: 'ఈ తేదీకి సందర్శనలు నమోదు కాలేదు.',
    redactedBeneficiaryPrefix: 'లబ్ధిదారు',
    privacyToggleSummarySuffix: 'గోప్యతా ఎంపిక ప్రకారం పేర్లు దాచబడ్డాయి.'
  },
  ml: {
    lang: 'ml',
    registerTitle: 'ബോൾബഹി ഫീൽഡ്‌വർക്ക് രജിസ്റ്റർ',
    scopeAll: 'എല്ലാ രേഖകളും (സ്ഥിരീകരിക്കാത്ത ഡ്രാഫ്റ്റുകൾ ഉൾപ്പെടെ)',
    scopeConfirmed: 'ഔദ്യോഗികമായി സ്ഥിരീകരിച്ച രേഖകൾ മാത്രം',
    scopeLabelPrefix: 'കയറ്റുമതി പരിധി',
    generatedLabel: 'തയ്യാറാക്കിയത്',
    recordsCountLabel: 'രേഖകൾ',
    workerLabel: 'പ്രവർത്തക',
    disclaimer: 'ഭരണപരമായ രേഖപ്പെടുത്തലിന് മാത്രം; രോഗനിർണയമോ ചികിത്സാ നിർദേശമോ അല്ല.',
    emptyRegister: 'ഈ വിഭാഗത്തിൽ രേഖകളൊന്നുമില്ല.',
    typeLabel: 'വിഭാഗം',
    detailLabel: 'വിവരം',
    locationLabel: 'ഗ്രാമം / സ്ഥലം',
    symptomsLabel: 'ലക്ഷണങ്ങൾ',
    followUpLabel: 'ഫോളോ-അപ്പ്',
    observationsLabel: 'നിരീക്ഷണങ്ങൾ',
    evidenceLabel: 'സംഭാഷണ തെളിവ്',
    noneRecorded: 'രേഖപ്പെടുത്തിയിട്ടില്ല',
    none: 'ഒന്നുമില്ല',
    notSpecified: 'വ്യക്തമാക്കിയിട്ടില്ല',
    pending: 'ബാക്കിയുണ്ട്',
    unnamedEntry: 'പേരില്ലാത്ത രേഖ',
    anmInformed: 'ANM-നെ അറിയിച്ചു',
    reviewRequired: 'പരിശോധന ആവശ്യമാണ്',
    openFlag: 'തുറന്നിരിക്കുന്നു',
    statusConfirmed: 'ഔദ്യോഗികമായി സ്ഥിരീകരിച്ചു',
    statusUnconfirmedPrefix: 'സ്ഥിരീകരിക്കാത്തത്',
    statuses: {
      captured: 'ശേഖരിച്ചു',
      incomplete: 'അപൂർണ്ണം',
      awaiting_review: 'പരിശോധന കാത്തിരിക്കുന്നു',
      ready_for_confirmation: 'സ്ഥിരീകരണത്തിന് തയ്യാർ',
      confirmed: 'സ്ഥിരീകരിച്ചു',
      draft: 'ഡ്രാഫ്റ്റ്'
    },
    beneficiaryTypes: {
      pregnant_woman: 'ഗർഭിണി',
      newborn: 'നവജാത ശിശു',
      child: 'കുട്ടി',
      general: 'പൊതുവായത്',
      unspecified: 'വ്യക്തമാക്കിയിട്ടില്ല'
    },
    csvHeaders: [
      'കയറ്റുമതി പരിധി',
      'രേഖ ഐഡി',
      'സെഷൻ ഐഡി',
      'നില',
      'സ്ഥിരീകരിച്ച സമയം',
      'ഗുണഭോക്താവിന്റെ പേര്',
      'വിഭാഗം',
      'സ്ഥലം',
      'ഗർഭകാലം',
      'പ്രായം',
      'ലക്ഷണങ്ങൾ',
      'അപകട സൂചനകൾ',
      'നൽകിയ വാക്സിനുകൾ',
      'നിശ്ചയിച്ച വാക്സിനുകൾ',
      'ഫോളോ-അപ്പ്',
      'തെളിവ് ഉദ്ധരണികൾ'
    ],
    hisaabTitlePrefix: 'ബോൾബഹി — ഇന്നത്തെ കണക്ക്',
    privacyRedactedNote: 'സ്വകാര്യത മോഡ്: ഗുണഭോക്താക്കളുടെ പേരുകൾ മറച്ചിരിക്കുന്നു.',
    privacyFullNote: 'പൂർണ്ണ പ്രതിദിന സംഗ്രഹം (പേരുകൾ ഉൾപ്പെടെ; അംഗീകൃത സൂപ്പർവൈസർമാർക്ക് മാത്രം പങ്കിടുക).',
    visitsMentionedLabel: 'പരാമർശിച്ച സന്ദർശനങ്ങൾ',
    savedEntriesLabel: 'സേവ് ചെയ്തവ',
    confirmedLabel: 'സ്ഥിരീകരിച്ചവ',
    awaitingReviewLabel: 'പരിശോധന ബാക്കി',
    incompleteDraftsLabel: 'അപൂർണ്ണ ഡ്രാഫ്റ്റുകൾ',
    pendingFollowUpsLabel: 'ബാക്കിയുള്ള ഫോളോ-അപ്പുകൾ',
    visitBreakdownTitle: 'സന്ദർശന വിവരങ്ങൾ',
    noHisaabVisits: 'ഈ തീയതിയിൽ സന്ദർശനങ്ങളൊന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.',
    redactedBeneficiaryPrefix: 'ഗുണഭോക്താവ്',
    privacyToggleSummarySuffix: 'സ്വകാര്യത ക്രമീകരണം അനുസരിച്ച് പേരുകൾ മറച്ചിരിക്കുന്നു.'
  }
};

export function normalizeExportLanguage(raw?: string): ExportLanguage {
  const clean = (raw || 'en').trim().toLowerCase().split('-')[0];
  if (clean === 'hi' || clean === 'kn' || clean === 'ta' || clean === 'te' || clean === 'ml') {
    return clean;
  }
  return 'en';
}

export function getExportStrings(lang?: string): ExportStrings {
  return DICTIONARIES[normalizeExportLanguage(lang)];
}
