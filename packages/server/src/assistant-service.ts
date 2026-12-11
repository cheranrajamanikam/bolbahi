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
  SupportedLanguage,
  computeRecordLifecycleStatus,
  detectRecordIssues,
  detectVisitsMentionedInTranscript,
  formatFriendlyIssue,
  generateDayCloseSummary,
  reconcileSession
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
  const isConfirmingYes = session?.conversationState === 'CONFIRMING' && detectYesIntent(cleanMsg);

  let combinedRecords: BeneficiaryRecord[] = [...existingRecords];
  let extractorUsed: 'llm' | 'rules-fallback' | 'rules' = 'rules';
  let providerDetail: string | undefined;
  let fallbackReason: string | undefined;
  let visitsMentioned = session?.visitsMentioned;

  // Skip running extraction on pure "done" / "yes confirm" control phrases if records already exist
  if ((isDone || isConfirmingYes) && existingRecords.length > 0 && cleanMsg.split(/\s+/).length <= 5) {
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
  if (session?.currentQuestion) {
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

  // Save follow-ups for newly extracted/updated records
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

  // Collect plain-language missing prompts that have NOT already been asked
  const allMissingPrompts: string[] = [];
  for (const r of combinedRecords) {
    if (r.status === 'confirmed') continue;
    const label = r.fields.name?.value || 'this beneficiary';
    for (const issue of r.issues) {
      const prompt = `${label}: ${formatFriendlyIssue(issue)}`;
      allMissingPrompts.push(prompt);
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
  let conversationState: ConversationState;
  let shouldContinueListening = false;
  let shouldOpenReview = false;
  let currentQuestion: string | undefined;

  if (isConfirmingYes && combinedRecords.length > 0) {
    conversationState = 'COMPLETED';
    session.status = 'completed';
    shouldOpenReview = true;
    shouldContinueListening = false;
  } else if (isDone && combinedRecords.length > 0) {
    conversationState = 'CONFIRMING';
    shouldOpenReview = true;
    shouldContinueListening = false;
  } else if (unaskedPrompts.length > 0) {
    conversationState = 'GENERATING_FOLLOWUP';
    currentQuestion = unaskedPrompts[0];
    askedQuestions.push(currentQuestion);
    shouldContinueListening = true;
    shouldOpenReview = false;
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

  if (llmService.getConfiguredProviders().length > 0) {
    try {
      const systemPrompt = `You are BolBahi, a warm, respectful voice-first documentation assistant for India's frontline health workers (ASHA, ANM, Anganwadi).
Respond in language "${input.language}" using simple, conversational phrasing (1-3 short sentences, easy to listen to).
STRICT RULES:
1. Only reference facts from the extracted records below. NEVER invent names, ages, villages, symptoms, or dates.
2. NEVER give medical diagnoses or treatment recommendations.
3. Never repeat a question already in ASKED_QUESTIONS.
4. If state is CONFIRMING or COMPLETED: briefly read back what was saved and let the worker know Review is opening to confirm.
5. If state is GENERATING_FOLLOWUP: confirm partial save and ask ONE simple question for NEXT_MISSING_DETAIL.
${detectedLanguageSwitch ? `6. Note gently that you detected ${detectedLanguageSwitch} speech while keeping ${input.language}.` : ''}`;

      const recentHistory = history.slice(-6).map((h) => `${h.role}: ${h.text}`).join('\n');
      const contextPrompt = `STATE: ${conversationState}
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
      providerUsed = 'llm';
    } catch {
      // Deterministic fallback below
    }
  }

  if (!replyText) {
    if (conversationState === 'COMPLETED' || conversationState === 'CONFIRMING') {
      replyText = `${readbackParts.join(', ')} — saved! Opening Review so you can verify and confirm.`;
    } else if (currentQuestion && readbackParts.length > 0) {
      replyText = `${readbackParts.join(', ')} — saved partially. ${currentQuestion}`;
    } else if (currentQuestion) {
      replyText = currentQuestion;
    } else {
      replyText = 'I have noted your update. Please tell me the beneficiary name and visit details.';
    }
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

  const reply: AssistantMessage = {
    id: `msg_${Date.now()}`,
    role: 'assistant',
    text: replyText,
    language: input.language,
    timestamp: new Date().toISOString(),
    actions,
    readbackText,
    missingPrompts: allMissingPrompts.slice(0, 4)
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
    providerUsed,
    extractorUsed,
    providerDetail,
    fallbackReason
  };
}
