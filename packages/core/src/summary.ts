/**
 * Multilingual Day-close summary ("Aaj ka hisaab") across:
 * Hindi, Kannada, Tamil, Telugu, Malayalam, and English.
 */

import { BeneficiaryRecord, DayCloseSummary, FollowUpItem, SupportedLanguage } from './types.js';
import { formatNumberWithSpokenHindi } from './numbers.js';

export function generateDayCloseSummary(
  sessionId: string,
  records: BeneficiaryRecord[],
  visitsMentioned?: number,
  processingDurationMs?: number,
  lang: SupportedLanguage = 'hi'
): DayCloseSummary {
  const totalRecords = records.length;
  const confirmedCount = records.filter(r => r.status === 'confirmed').length;

  const openFlags = records.flatMap(r =>
    r.dangerFlags.filter(f => !f.acknowledged)
  );

  const followUpsDue: FollowUpItem[] = [];
  for (const r of records) {
    if (r.fields.followUp) {
      followUpsDue.push({
        recordId: r.id,
        beneficiaryName: r.fields.name?.value || 'Unknown',
        note: r.fields.followUp.value.text,
        dueText: r.fields.followUp.value.relativeTime || 'Next week'
      });
    }
  }

  // Multilingual spoken summary text
  const parts: string[] = [];

  if (lang === 'kn') {
    parts.push('ಇಂದಿನ ಲೆಕ್ಕಾಚಾರ:');
    if (visitsMentioned) parts.push(`ನೀವು ${formatNumberWithSpokenHindi(visitsMentioned, 'ಮನೆಗಳ', 'kn')} ಉಲ್ಲೇಖಿಸಿದ್ದೀರಿ`);
    parts.push(`ಒಟ್ಟು ${formatNumberWithSpokenHindi(totalRecords, 'ದಾಖಲೆಗಳು', 'kn')} ದಾಖಲಾಗಿವೆ`);
    parts.push(`${formatNumberWithSpokenHindi(confirmedCount, 'ದಾಖಲೆಗಳು', 'kn')} ಖಚಿತಪಟ್ಟಿವೆ`);
    if (openFlags.length > 0) parts.push(`ಗಮನಿಸಿ: ${formatNumberWithSpokenHindi(openFlags.length, 'ಅಪಾಯದ ಲಕ್ಷಣಗಳು', 'kn')} ಇವೆ`);
    else parts.push('ಯಾವುದೇ ಅಪಾಯದ ಲಕ್ಷಣಗಳಿಲ್ಲ');
  } else if (lang === 'ta') {
    parts.push('இன்றைய கணக்கு:');
    if (visitsMentioned) parts.push(`நீங்கள் ${formatNumberWithSpokenHindi(visitsMentioned, 'வீடுகளைக்', 'ta')} குறிப்பிட்டீர்கள்`);
    parts.push(`மொத்தம் ${formatNumberWithSpokenHindi(totalRecords, 'பதிவுகள்', 'ta')} உள்ளன`);
    parts.push(`${formatNumberWithSpokenHindi(confirmedCount, 'பதிவுகள்', 'ta')} உறுதிப்படுத்தப்பட்டுள்ளன`);
    if (openFlags.length > 0) parts.push(`கவனம்: ${formatNumberWithSpokenHindi(openFlags.length, 'ஆபத்து அறிகுறிகள்', 'ta')} உள்ளன`);
    else parts.push('ஆபத்து அறிகுறிகள் ஏதுமில்லை');
  } else if (lang === 'te') {
    parts.push('ఈరోజు లెక్క:');
    if (visitsMentioned) parts.push(`మీరు ${formatNumberWithSpokenHindi(visitsMentioned, 'ఇళ్లను', 'te')} పేర్కొన్నారు`);
    parts.push(`మొత్తం ${formatNumberWithSpokenHindi(totalRecords, 'రికార్డులు', 'te')} నమోదయ్యాయి`);
    parts.push(`${formatNumberWithSpokenHindi(confirmedCount, 'రికార్డులు', 'te')} ధృవీకరించబడ్డాయి`);
    if (openFlags.length > 0) parts.push(`గమనిక: ${formatNumberWithSpokenHindi(openFlags.length, 'ప్రమాద సూచనలు', 'te')} ఉన్నాయి`);
    else parts.push('ప్రమాద సూచనలు లేవు');
  } else if (lang === 'ml') {
    parts.push('ഇന്നത്തെ കണക്ക്:');
    if (visitsMentioned) parts.push(`നിങ്ങൾ ${formatNumberWithSpokenHindi(visitsMentioned, 'വീടുകൾ', 'ml')} സന്ദർശിച്ചു`);
    parts.push(`ആകെ ${formatNumberWithSpokenHindi(totalRecords, 'റെക്കോർഡുകൾ', 'ml')} രേഖപ്പെടുത്തി`);
    parts.push(`${formatNumberWithSpokenHindi(confirmedCount, 'റെക്കോർഡുകൾ', 'ml')} സ്ഥിരീകരിച്ചു`);
    if (openFlags.length > 0) parts.push(`ശ്രദ്ധിക്കുക: ${formatNumberWithSpokenHindi(openFlags.length, 'അപകട ലക്ഷണങ്ങൾ', 'ml')} ഉണ്ട്`);
    else parts.push('അപകട ലക്ഷണങ്ങൾ ഒന്നുമില്ല');
  } else if (lang === 'en') {
    parts.push("Today's Debrief Summary:");
    if (visitsMentioned) parts.push(`You mentioned visiting ${visitsMentioned} houses`);
    parts.push(`A total of ${totalRecords} beneficiary records were logged`);
    parts.push(`${confirmedCount} records have been confirmed`);
    if (openFlags.length > 0) parts.push(`Attention: ${openFlags.length} open danger signs requiring ANM action`);
    else parts.push('No open danger signs recorded');
  } else {
    // Hindi / Hinglish
    parts.push('Aaj ka hisaab:');
    if (visitsMentioned) parts.push(`Aapne ${formatNumberWithSpokenHindi(visitsMentioned, 'ghar')} ka zikr kiya tha`);
    parts.push(`Kul ${formatNumberWithSpokenHindi(totalRecords, 'records')} darj huye`);
    parts.push(`${formatNumberWithSpokenHindi(confirmedCount, 'records')} confirm ho chuke hain`);
    if (openFlags.length > 0) parts.push(`Dhyan dein: ${formatNumberWithSpokenHindi(openFlags.length, 'khatre ke nishan')} open hain`);
    else parts.push('Koi open khatre ka nishan nahi hai');
  }

  const spokenSummaryText = parts.join('. ') + '.';

  return {
    sessionId,
    date: new Date().toISOString().split('T')[0],
    totalVisitsMentioned: visitsMentioned,
    totalRecords,
    confirmedCount,
    openFlagsCount: openFlags.length,
    openFlags,
    followUpsDue,
    processingDurationMs,
    spokenSummaryText
  };
}
