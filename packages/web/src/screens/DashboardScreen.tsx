import React, { useState, useEffect } from 'react';
import { Language, translations } from '../i18n';
import { BeneficiaryRecord, DayCloseSummary, FollowUpItem, Reconciliation, WorkerProfile } from '@bolbahi/core';
import {
  acknowledgeDangerFlag,
  completeFollowUp,
  confirmFollowUp,
  downloadAajKaHisaabPdf,
  getAajKaHisaab,
  getAiSummary,
  getHealthIntegrations,
  listRecords,
  snoozeFollowUp
} from '../api';
import {
  speakSentenceQueue,
  stopQueuedSpeech,
  unlockBrowserAudio
} from '../ttsPlayer';
import {
  Mic,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Volume2,
  Square,
  Users,
  FileSpreadsheet,
  AlertOctagon,
  Sparkles,
  Loader2,
  Copy,
  RefreshCw,
  Check,
  TrendingUp,
  CalendarDays,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  Activity,
  Bell,
  Share2,
  Download,
  ShieldAlert
} from 'lucide-react';
import { OdometerNumber } from '../components/OdometerNumber';
import { TiltCard } from '../components/TiltCard';
import {
  buildShareableHisaabText,
  computeEstimatedMinutesSaved,
  getMinutesPerVisitConfig,
  setMinutesPerVisitConfig
} from '../preferences';

interface DashboardScreenProps {
  lang: Language;
  mode?: 'home' | 'summary';
  worker: WorkerProfile | null;
  sessionId?: string | null;
  reconciliation: Reconciliation | null;
  summary: DayCloseSummary | null;
  records: BeneficiaryRecord[];
  onNavigate: (screen: 'dashboard' | 'speak' | 'review' | 'summary' | 'register' | 'memory' | 'accuracy' | 'health') => void;
  onRecordsUpdated?: (records: BeneficiaryRecord[]) => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Shubh Ratri';
  if (hour < 12) return 'Namaste';
  if (hour < 17) return 'Namaste';
  if (hour < 21) return 'Shubh Sandhya';
  return 'Shubh Ratri';
}

function getTodayISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function buildGenericReminderCountSpeech(count: number, lang: Language): string {
  if (count <= 0) {
    switch (lang) {
      case 'hi':
        return 'Aaj koi baaki follow-up reminder nahi hai.';
      case 'kn':
        return 'ಇಂದು ಯಾವುದೇ ಫಾಲೋ-ಅಪ್ ಜ್ಞಾಪನೆ ಬಾಕಿ ಇಲ್ಲ.';
      case 'ta':
        return 'இன்று நிலுவையில் உள்ள பின்தொடர்தல் பணிகள் எதுவும் இல்லை.';
      case 'te':
        return 'ఈ రోజు పెండింగ్ ఫాలో-అప్ రిమైండర్లు ఏవీ లేవు.';
      case 'ml':
        return 'ഇന്ന് തീർപ്പാക്കാത്ത ഫോളോ-അപ്പ് ഓർമ്മപ്പെടുത്തലുകളൊന്നുമില്ല.';
      default:
        return 'You have no pending follow-up reminders due today.';
    }
  }
  switch (lang) {
    case 'hi':
      return `Aapke ${count} follow-up reminder baaki hain. Kripya To-Do card dekhein.`;
    case 'kn':
      return `ನಿಮ್ಮ ಬಳಿ ${count} ಫಾಲೋ-ಅಪ್ ಜ್ಞಾಪನೆಗಳು ಬಾಕಿ ಇವೆ.`;
    case 'ta':
      return `உங்களுக்கு ${count} பின்தொடர்தல் பணிகள் நிலுவையில் உள்ளன.`;
    case 'te':
      return `మీకు ${count} ఫాలో-అప్ రిమైండర్లు పెండింగ్‌లో ఉన్నాయి.`;
    case 'ml':
      return `നിങ്ങൾക്ക് ${count} ഫോളോ-അപ്പ് ഓർമ്മപ്പെടുത്തലുകൾ ബാക്കിയുണ്ട്.`;
    default:
      return `You have ${count} fieldwork follow-up reminder${count === 1 ? '' : 's'} due. Check your reminders list when ready.`;
  }
}

function getWeekDays() {
  const today = new Date();
  const days = [];
  for (let i = -3; i <= 3; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    days.push({
      label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      date: d.getDate(),
      isToday: i === 0
    });
  }
  return days;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  lang,
  mode = 'home',
  worker,
  sessionId,
  summary,
  records,
  onNavigate,
  onRecordsUpdated
}) => {
  const t = translations[lang] || translations.hi;
  const [allRecords, setAllRecords] = useState<BeneficiaryRecord[]>([]);
  const [hasLoadedRecords, setHasLoadedRecords] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [hisaab, setHisaab] = useState<{
    date: string;
    visitsMentioned?: number;
    latestSessionId?: string;
    totalVisitEntries: number;
    uniqueBeneficiariesCount: number;
    unnamedEntriesCount: number;
    confirmedCount: number;
    incompleteCount: number;
    awaitingReviewCount: number;
    servicesRecorded: string[];
    openDangerFlags: any[];
    pendingFollowUps: FollowUpItem[];
    beneficiarySummaries?: Array<{
      recordId: string;
      name: string;
      status: string;
      type?: string;
      place?: string;
      summary: string;
    }>;
    areaSummary?: Array<{ area: string; totalCount: number; confirmedCount: number }>;
    deterministicDailySummary?: string;
  } | null>(null);
  const [readinessState, setReadinessState] = useState<'checking' | 'ready' | 'db_unavailable' | 'offline'>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'checking'
  );
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioFallbackNotice, setAudioFallbackNotice] = useState<string | null>(null);
  const [minutesPerVisit, setMinutesPerVisit] = useState<number>(() => getMinutesPerVisitConfig());
  const [editingMinutes, setEditingMinutes] = useState(false);
  const [hideNamesOnShare, setHideNamesOnShare] = useState(true);
  const [aiSummaryState, setAiSummaryState] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'done'; source: string; markdown?: string; message: string }
    | { status: 'error'; message: string }
  >({ status: 'idle' });

  const loadDashboardData = async () => {
    try {
      const [recs, today] = await Promise.all([
        listRecords({ view: 'all' }),
        getAajKaHisaab()
      ]);
      setAllRecords(recs);
      setHasLoadedRecords(true);
      setHisaab(today);
    } catch {
      // Ignored if offline
    }
  };

  const checkReadiness = () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setReadinessState('offline');
      return;
    }
    getHealthIntegrations()
      .then((res) => {
        const db = res.integrations.postgres?.status;
        const backendOk = res.integrations.backend?.status !== 'UNAVAILABLE';
        if (!backendOk) {
          setReadinessState('offline');
        } else if (db === 'UNAVAILABLE') {
          setReadinessState('db_unavailable');
        } else {
          setReadinessState('ready');
        }
      })
      .catch(() => setReadinessState('offline'));
  };

  useEffect(() => {
    loadDashboardData();
    checkReadiness();
  }, [records]);

  useEffect(() => {
    const onOnline = () => checkReadiness();
    const onOffline = () => setReadinessState('offline');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const effectiveSessionId = sessionId || hisaab?.latestSessionId || null;

  const handleGenerateAiSummary = async () => {
    if (!effectiveSessionId) return;
    setAiSummaryState({ status: 'loading' });
    try {
      const result = await getAiSummary(effectiveSessionId);
      setAiSummaryState({
        status: 'done',
        source: result.source,
        markdown: result.aiSummaryMarkdown,
        message: result.message
      });
    } catch (e: any) {
      setAiSummaryState({ status: 'error', message: e.message || 'Summary request failed' });
    }
  };

  const handlePlaySummary = async (textToSpeak: string) => {
    if (!textToSpeak) return;
    if (isPlayingAudio) {
      stopQueuedSpeech();
      setIsPlayingAudio(false);
      return;
    }
    unlockBrowserAudio();
    setAudioFallbackNotice(null);
    const map: Record<Language, string> = { hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', en: 'en-IN' };
    const bcp47 = map[lang] || 'hi-IN';
    await speakSentenceQueue(textToSpeak, {
      languageCode: bcp47,
      pace: 1.0,
      onNotice: (n) => setAudioFallbackNotice(n),
      onPlayingChange: (playing) => setIsPlayingAudio(playing)
    });
  };

  const handleCopySummary = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2000);
  };

  const handleConfirmFollowUp = async (id: string) => {
    setActionError(null);
    try {
      await confirmFollowUp(id);
      loadDashboardData();
    } catch (e: any) {
      setActionError(e.message || 'Could not confirm follow-up');
    }
  };

  const handleCompleteFollowUp = async (id: string) => {
    setActionError(null);
    try {
      await completeFollowUp(id);
      loadDashboardData();
    } catch (e: any) {
      setActionError(e.message || 'Could not complete follow-up');
    }
  };

  const handleSnoozeFollowUp = async (id: string, snoozeDays = 1) => {
    setActionError(null);
    try {
      await snoozeFollowUp(id, snoozeDays);
      loadDashboardData();
    } catch (e: any) {
      setActionError(e.message || 'Could not snooze follow-up');
    }
  };

  const handleAcknowledgeFlag = async (flagId: string) => {
    setActionError(null);
    try {
      const res = await acknowledgeDangerFlag(flagId);
      if (onRecordsUpdated) {
        onRecordsUpdated(records.map((r) => (r.id === res.record.id ? res.record : r)));
      }
      loadDashboardData();
    } catch (e: any) {
      setActionError(e.message || 'Could not acknowledge alert');
    }
  };

  const effectiveRecords = hasLoadedRecords ? allRecords : records;
  const totalCaptured = effectiveRecords.length;
  const incompleteTotal = effectiveRecords.filter((r) => r.status === 'incomplete' || r.status === 'captured' || r.status === 'draft').length;
  const awaitingTotal = effectiveRecords.filter((r) => r.status === 'awaiting_review' || r.status === 'ready_for_confirmation').length;
  const confirmedTotal = effectiveRecords.filter((r) => r.status === 'confirmed').length;
  const todayIso = hisaab?.date || getTodayISO();
  const sortedPendingFollowUps = [...(hisaab?.pendingFollowUps ?? [])].sort((a, b) => {
    const da = a.dueDateIso || '9999-12-31';
    const db = b.dueDateIso || '9999-12-31';
    return da.localeCompare(db);
  });
  const activeReminders = sortedPendingFollowUps.filter((f) => !f.dueDateIso || f.dueDateIso <= todayIso);
  const snoozedReminders = sortedPendingFollowUps.filter((f) => Boolean(f.dueDateIso && f.dueDateIso > todayIso));
  const pendingFollowUpCount = activeReminders.length;
  const dangerCount = hisaab?.openDangerFlags.length ?? 0;
  const todayVisitCount = hisaab?.totalVisitEntries ?? totalCaptured;
  const estimatedMinutesSaved = computeEstimatedMinutesSaved(todayVisitCount, minutesPerVisit);

  // Progress %: confirmed / total
  const progressPct = totalCaptured > 0 ? Math.round((confirmedTotal / totalCaptured) * 100) : 0;

  const hisaabSpokenText = hisaab
    ? `Aaj Ka Hisaab for ${hisaab.date}. ${hisaab.visitsMentioned ?? hisaab.totalVisitEntries} visits mentioned, ${hisaab.totalVisitEntries} saved across ${hisaab.uniqueBeneficiariesCount} named beneficiaries. ${hisaab.confirmedCount} confirmed, ${hisaab.awaitingReviewCount} awaiting review, ${hisaab.incompleteCount} incomplete drafts, and ${hisaab.pendingFollowUps.length} pending follow-ups.`
    : '';

  const shareText = hisaab ? buildShareableHisaabText(hisaab, hideNamesOnShare) : '';
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const handleDownloadHisaabPdf = async () => {
    setActionError(null);
    try {
      await downloadAajKaHisaabPdf(hideNamesOnShare, hisaab?.date);
    } catch (e: any) {
      setActionError(e.message || 'Could not export Aaj Ka Hisaab PDF');
    }
  };

  const weekDays = getWeekDays();
  const todayDate = new Date().getDate();
  const todayMonth = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const greeting = getTimeGreeting();
  const statusDotColor =
    readinessState === 'ready'
      ? '#22c55e'
      : readinessState === 'db_unavailable' || readinessState === 'offline'
        ? '#ef4444'
        : '#f59e0b';
  const statusText =
    readinessState === 'ready'
      ? 'Ready'
      : readinessState === 'db_unavailable'
        ? 'Database unavailable'
        : readinessState === 'offline'
          ? 'Offline'
          : 'Checking...';

  return (
    <div className="page-container" style={{ maxWidth: 1100, margin: '0 auto' }}>

      {/* ======= HOME MODE: GLASSY STUDIO HERO ======= */}
      {mode === 'home' && (
        <>
          {/* Greeting row */}
          <div style={{ marginBottom: 20, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h1 style={{ fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.03em', margin: 0, color: 'var(--text-primary)' }}>
                {greeting}{worker ? `, ${worker.name.split(' ')[0]}` : ''} 🙏
              </h1>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                {dangerCount > 0 && (
                  <span style={{ marginLeft: 12, color: '#E2573F', fontWeight: 700 }}>
                    · {dangerCount} thing{dangerCount > 1 ? 's' : ''} need{dangerCount === 1 ? 's' : ''} attention
                  </span>
                )}
              </p>
            </div>
            <span
              data-testid="home-status-badge"
              aria-live="polite"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)',
                background: 'var(--glass-bg)', border: '1px solid var(--glass-border)',
                borderRadius: 20, padding: '5px 12px', backdropFilter: 'blur(12px)'
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusDotColor, display: 'inline-block' }} />
              {statusText}
            </span>
          </div>

          {/* Main 2-column grid */}
          <div className="studio-home-grid" style={{ marginBottom: 20 }}>

            {/* ---- HERO TERRACOTTA CARD ---- */}
            <TiltCard maxTiltDeg={5.5} className="hero-terracotta-card" style={{ position: 'relative', overflow: 'hidden', padding: 28 }}>
              {/* Decorative background rings – z-index 0, pointer-events none */}
              <div style={{
                position: 'absolute', right: -60, top: -60,
                width: 260, height: 260, borderRadius: '50%',
                border: '36px solid rgba(255,255,255,0.09)',
                pointerEvents: 'none', zIndex: 0
              }} />
              <div style={{
                position: 'absolute', right: -120, top: -120,
                width: 380, height: 380, borderRadius: '50%',
                border: '1px solid rgba(255,255,255,0.07)',
                pointerEvents: 'none', zIndex: 0
              }} />

              {/* Two-column flex: left content + right progress ring */}
              <div style={{
                position: 'relative', zIndex: 1,
                display: 'flex', alignItems: 'center', gap: 24
              }}>
                {/* ---- LEFT COLUMN ---- */}
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  {/* Pill */}
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    background: 'rgba(255,255,255,0.18)', borderRadius: 20,
                    padding: '4px 12px', fontSize: '0.74rem', fontWeight: 700,
                    color: 'rgba(255,255,255,0.9)', alignSelf: 'flex-start',
                    backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.2)'
                  }}>
                    <Activity size={12} /> Today's fieldwork
                  </span>

                  {/* Headline */}
                  <h2 style={{
                    fontSize: '1.9rem', fontWeight: 800, letterSpacing: '-0.03em',
                    color: '#FFF', lineHeight: 1.2, margin: '12px 0 0'
                  }}>
                    Your day is on a{' '}
                    <span style={{ fontFamily: 'var(--font-serif-editorial, "Instrument Serif", serif)', fontStyle: 'italic' }}>roll</span>
                  </h2>

                  {/* Subtitle */}
                  <p style={{
                    fontSize: '0.88rem', color: 'rgba(255,255,255,0.78)',
                    margin: '8px 0 0', maxWidth: '40ch', textWrap: 'balance' as any
                  }}>
                    {totalCaptured === 0
                      ? 'No visits yet. Press Speak to start your first entry.'
                      : `${progressPct}% of today's captured records confirmed · ${awaitingTotal} ready for review`}
                  </p>

                  {/* Stats row */}
                  <div style={{ display: 'flex', gap: 28, marginTop: 20, alignItems: 'flex-start' }}>
                    {[
                      { label: 'Visits', value: hisaab?.totalVisitEntries ?? totalCaptured },
                      { label: 'Follow-ups', value: pendingFollowUpCount },
                      { label: 'Pending review', value: awaitingTotal },
                    ].map(stat => (
                      <div key={stat.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                        <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#FFF', lineHeight: 1 }}>
                          <OdometerNumber value={stat.value} />
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.7)', marginTop: 4, lineHeight: 1.3 }}>{stat.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Buttons row */}
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 20 }}>
                    <button
                      onClick={() => onNavigate('speak')}
                      style={{
                        background: '#FFF', color: '#B03A25', border: 'none',
                        borderRadius: 12, padding: '0 20px', height: 44, fontWeight: 800, fontSize: '0.9rem',
                        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8,
                        boxShadow: '0 4px 14px rgba(0,0,0,0.2)', flexShrink: 0
                      }}
                    >
                      <Mic size={16} /> Start speaking
                    </button>
                    <button
                      onClick={() => onNavigate('register')}
                      style={{
                        background: 'rgba(255,255,255,0.18)', color: '#FFF',
                        border: '1px solid rgba(255,255,255,0.3)', backdropFilter: 'blur(8px)',
                        borderRadius: 12, padding: '0 20px', height: 44, fontWeight: 700, fontSize: '0.9rem',
                        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0
                      }}
                    >
                      <BookOpen size={16} /> View register
                    </button>
                  </div>
                </div>

                {/* ---- RIGHT COLUMN: Progress ring ---- */}
                <div style={{
                  flexShrink: 0,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8
                }}>
                  {/* Ring wrapper – text absolutely centered inside */}
                  <div style={{ position: 'relative', width: 96, height: 96 }}>
                    <svg width={96} height={96} viewBox="0 0 96 96">
                      <circle cx="48" cy="48" r="40" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="9" />
                      <circle
                        cx="48" cy="48" r="40" fill="none"
                        stroke="rgba(255,255,255,0.85)" strokeWidth="9"
                        strokeLinecap="round"
                        strokeDasharray={`${2 * Math.PI * 40}`}
                        strokeDashoffset={`${2 * Math.PI * 40 * (1 - progressPct / 100)}`}
                        transform="rotate(-90 48 48)"
                        style={{ transition: 'stroke-dashoffset 520ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                      />
                    </svg>
                    {/* Percentage text – absolutely centered over the ring */}
                    <div style={{
                      position: 'absolute', inset: 0,
                      display: 'grid', placeItems: 'center',
                      color: '#FFF', fontSize: '1.05rem', fontWeight: 800, lineHeight: 1
                    }}>
                      <OdometerNumber value={progressPct} suffix="%" />
                    </div>
                  </div>
                  <span style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.7)', textAlign: 'center' }}>confirmed</span>
                </div>
              </div>
            </TiltCard>

            {/* ---- CALENDAR CARD ---- */}
            <TiltCard maxTiltDeg={5.5} className="glass-panel" style={{ padding: 22 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    {todayMonth}
                  </div>
                  <div style={{ fontSize: '3.2rem', fontWeight: 900, lineHeight: 1, color: 'var(--text-primary)', letterSpacing: '-0.04em' }}>
                    {todayDate}
                  </div>
                </div>
                <CalendarDays size={20} style={{ color: 'var(--text-muted)', marginTop: 4 }} />
              </div>

              {/* Week strip */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 18 }}>
                {weekDays.map((d, i) => (
                  <div key={i} style={{
                    flex: 1, textAlign: 'center', borderRadius: 10,
                    padding: '6px 2px',
                    background: d.isToday ? '#E2573F' : 'var(--glass-bg)',
                    border: d.isToday ? '1px solid #E2573F' : '1px solid var(--glass-border)'
                  }}>
                    <div style={{ fontSize: '0.62rem', fontWeight: 600, color: d.isToday ? 'rgba(255,255,255,0.8)' : 'var(--text-muted)' }}>{d.label}</div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: d.isToday ? '#FFF' : 'var(--text-primary)' }}>{d.date}</div>
                  </div>
                ))}
              </div>

              {/* Today's follow-ups */}
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                Today's follow-ups
              </div>
              {pendingFollowUpCount === 0 ? (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} style={{ color: '#22c55e' }} /> All clear for today
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(hisaab?.pendingFollowUps ?? []).slice(0, 3).map((f, i) => (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '7px 10px', borderRadius: 8,
                      background: 'var(--glass-bg)', border: '1px solid var(--glass-border)',
                      fontSize: '0.8rem'
                    }}>
                      <Clock size={12} style={{ color: '#E2573F', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 700 }}>{f.beneficiaryName}</span>
                        <span style={{ color: 'var(--text-muted)', marginLeft: 4 }}>· {f.dueText}</span>
                      </div>
                    </div>
                  ))}
                  {pendingFollowUpCount > 3 && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                      +{pendingFollowUpCount - 3} more
                    </div>
                  )}
                </div>
              )}
            </TiltCard>
          </div>

          {/* ---- STATS ROW (4 glass cards) ---- */}
          <div className="studio-stats-grid" style={{ marginBottom: 20 }}>
            {[
              { label: 'Total visits', value: hisaab?.totalVisitEntries ?? totalCaptured, sub: 'All entries today', color: 'var(--text-primary)', icon: Users },
              { label: 'Named beneficiaries', value: hisaab?.uniqueBeneficiariesCount ?? 0, sub: 'Distinct individuals', color: '#6366f1', icon: Users },
              { label: 'Follow-ups pending', value: pendingFollowUpCount, sub: 'Needs scheduling', color: '#E2573F', icon: Clock },
              { label: 'Awaiting review', value: awaitingTotal, sub: 'Ready for confirm', color: '#f59e0b', icon: ClipboardCheck },
            ].map((stat, idx) => {
              const Icon = stat.icon;
              return (
                <TiltCard
                  key={stat.label}
                  maxTiltDeg={6.5}
                  className="glass-panel stagger-enter"
                  style={{ padding: '18px 20px', ['--stagger-idx' as any]: idx }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                      {stat.label}
                    </span>
                    <Icon size={16} style={{ color: stat.color, opacity: 0.6 }} />
                  </div>
                  <div style={{ fontSize: '2.1rem', fontWeight: 900, color: stat.color, lineHeight: 1, letterSpacing: '-0.03em' }}>
                    <OdometerNumber value={stat.value} />
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>{stat.sub}</div>
                </TiltCard>
              );
            })}
          </div>

          {/* ---- ESTIMATED TIME SAVED COUNTER (Feature 6) ---- */}
          <div
            className="glass-panel"
            data-testid="time-saved-card"
            style={{
              padding: '14px 20px',
              marginBottom: 20,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12
            }}
          >
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                Estimated paperwork time saved
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#059669' }}>
                ~{estimatedMinutesSaved} min today{' '}
                <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                  ({todayVisitCount} visit{todayVisitCount === 1 ? '' : 's'} × {minutesPerVisit} min/visit estimate)
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {editingMinutes ? (
                <>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    min/visit:
                    <input
                      type="number"
                      min={1}
                      max={60}
                      data-testid="home-minutes-per-visit-input"
                      value={minutesPerVisit}
                      onChange={(e) => setMinutesPerVisit(setMinutesPerVisitConfig(Number(e.target.value)))}
                      style={{ width: 68, padding: '6px 8px' }}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 38, padding: '4px 12px', fontSize: '0.8rem' }}
                    onClick={() => setEditingMinutes(false)}
                  >
                    Done
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="edit-time-saved-btn"
                  className="btn-secondary"
                  style={{ minHeight: 44, fontSize: '0.82rem' }}
                  onClick={() => setEditingMinutes(true)}
                >
                  Configure ({minutesPerVisit} min/visit)
                </button>
              )}
            </div>
          </div>

          {/* ---- QUICK ACTION TILES ---- */}
          <div className="studio-actions-grid" style={{ marginBottom: 24 }}>
            {[
              { label: 'Start a conversation', sub: 'Speak to capture visits', icon: Mic, screen: 'speak', accent: '#E2573F' },
              { label: 'Review pending records', sub: `${awaitingTotal + incompleteTotal} records need attention`, icon: ClipboardCheck, screen: 'review', accent: '#6366f1' },
              { label: "Today's summary", sub: 'Listen to Aaj Ka Hisaab', icon: Volume2, screen: 'summary', accent: '#059669' },
              { label: 'Export Register', sub: 'View all beneficiary records', icon: BookOpen, screen: 'register', accent: '#f59e0b' },
            ].map((action, idx) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.screen}
                  onClick={() => onNavigate(action.screen as any)}
                  className="stagger-enter"
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8,
                    padding: 20, borderRadius: 18, cursor: 'pointer', textAlign: 'left',
                    background: 'var(--glass-bg)', backdropFilter: 'blur(18px)',
                    border: '1px solid var(--glass-border)',
                    boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
                    transition: 'transform 0.15s, box-shadow 0.15s',
                    ['--stagger-idx' as any]: idx
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(-2px)'; (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 6px 24px rgba(0,0,0,0.12)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.transform = ''; (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 2px 12px rgba(0,0,0,0.06)'; }}
                >
                  <div style={{ width: 40, height: 40, borderRadius: 12, background: `${action.accent}18`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={20} style={{ color: action.accent }} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', marginBottom: 2 }}>{action.label}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{action.sub}</div>
                  </div>
                  <ArrowRight size={14} style={{ color: 'var(--text-muted)', marginTop: 'auto', alignSelf: 'flex-end' }} />
                </button>
              );
            })}
          </div>

          {/* ---- DETERMINISTIC TO-DO & PRIVACY-SAFE REMINDER CARDS ---- */}
          <div className="glass-panel" data-testid="todo-reminders-panel" style={{ padding: 20, marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Bell size={18} color="#E2573F" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                  To-Do &amp; Fieldwork Reminders
                </h3>
                <span className="badge badge-warning">{activeReminders.length} due</span>
                {snoozedReminders.length > 0 && (
                  <span className="badge badge-info" data-testid="snoozed-reminders-badge">{snoozedReminders.length} snoozed</span>
                )}
              </div>
              <button
                type="button"
                data-testid="speak-reminders-btn"
                onClick={() => handlePlaySummary(buildGenericReminderCountSpeech(activeReminders.length, lang))}
                className="btn-secondary"
                style={{ minHeight: 44 }}
              >
                <Volume2 size={15} />
                <span>Speak Count</span>
              </button>
            </div>
            {activeReminders.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                {snoozedReminders.length > 0
                  ? `No reminders due right now (${snoozedReminders.length} snoozed for later).`
                  : 'No follow-up reminders due right now.'}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {activeReminders.map((f, idx) => {
                  const fid = f.id || f.recordId;
                  const isOverdue = Boolean(f.dueDateIso && f.dueDateIso < todayIso);
                  return (
                    <div
                      key={fid}
                      data-testid="reminder-card"
                      className="reminder-slide-in"
                      style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        background: 'var(--glass-bg)',
                        border: isOverdue ? '1px solid var(--color-danger-border)' : '1px solid var(--glass-border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 10,
                        ['--stagger-idx' as any]: idx
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                          {isOverdue ? 'Overdue fieldwork follow-up due' : 'Scheduled fieldwork follow-up due'}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {f.dueDateIso ? `Due: ${f.dueDateIso}` : `Timing: ${f.dueText || 'Next visit'}`} · Open Review or Register for beneficiary details
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-testid="reminder-snooze-btn"
                          onClick={() => handleSnoozeFollowUp(fid, 1)}
                          className="btn-secondary"
                          style={{ minHeight: 44, padding: '6px 14px', fontSize: '0.82rem' }}
                        >
                          Snooze 1d
                        </button>
                        <button
                          type="button"
                          data-testid="reminder-done-btn"
                          onClick={() => handleCompleteFollowUp(fid)}
                          className="btn-primary"
                          style={{ minHeight: 44, padding: '6px 14px', fontSize: '0.82rem', background: '#E2573F', border: 'none' }}
                        >
                          <Check size={14} /> Done
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ======= BOTH MODES: Aaj Ka Hisaab ======= */}
      <div className="glass-panel" style={{ padding: 24, marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
          <div>
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              background: 'rgba(226,87,63,0.12)', color: '#E2573F',
              borderRadius: 20, padding: '3px 10px', fontSize: '0.72rem', fontWeight: 700, marginBottom: 8
            }}>
              Daily Account
            </span>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>
              Aaj Ka Hisaab — Today's Work Summary{' '}
              <span style={{ fontWeight: 500, fontSize: '1rem', color: 'var(--text-muted)' }}>
                ({hisaab?.date || getTodayISO()})
              </span>
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 4, margin: 0 }}>
              Calculated directly from saved records. Visit entry counts and unique named beneficiaries shown separately.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => handlePlaySummary(hisaabSpokenText)} className="btn-secondary" style={{ minHeight: 44 }}>
              {isPlayingAudio ? <Square size={14} /> : <Volume2 size={14} />}
              <span>{isPlayingAudio ? 'Stop' : 'Listen'}</span>
            </button>
            <button onClick={() => handleCopySummary(shareText || hisaabSpokenText)} className="btn-secondary" style={{ minHeight: 44 }}>
              <Copy size={14} /> {copiedMsg ? 'Copied' : 'Copy'}
            </button>
            <button type="button" data-testid="hisaab-pdf-btn" onClick={handleDownloadHisaabPdf} className="btn-secondary" style={{ minHeight: 44 }}>
              <Download size={14} /> PDF
            </button>
            {hisaab && (
              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="hisaab-wa-link"
                className="btn-secondary"
                style={{ minHeight: 44, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Share2 size={14} /> WhatsApp
              </a>
            )}
            <button onClick={() => onNavigate('register')} className="btn-primary" style={{ minHeight: 44, background: '#E2573F', border: 'none' }}>
              <FileSpreadsheet size={14} /> Open Register
            </button>
          </div>
          <div
            data-testid="hisaab-privacy-notice"
            style={{
              width: '100%',
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--glass-bg)',
              border: '1px solid var(--glass-border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: '0.8rem'
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
              <ShieldAlert size={14} color="#E2573F" />
              Privacy Notice: Share beneficiary names only with authorized health supervisors over trusted channels.
            </span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, cursor: 'pointer' }}>
              <input
                type="checkbox"
                data-testid="hisaab-hide-names-toggle"
                checked={hideNamesOnShare}
                onChange={(e) => setHideNamesOnShare(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: '#E2573F' }}
              />
              Hide beneficiary names when sharing
            </label>
          </div>
          {audioFallbackNotice && (
            <div style={{ width: '100%' }}>
              <span className="badge badge-info">{audioFallbackNotice}</span>
            </div>
          )}
        </div>

        {hisaab ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            <TiltCard maxTiltDeg={6.0} style={{ padding: 16, borderRadius: 14, background: 'var(--glass-bg)', border: '1px solid var(--glass-border)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Today's Counts</div>
              <div style={{ fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: 5 }}>
                {hisaab.visitsMentioned !== undefined && (
                  <div><strong style={{ fontSize: '1.2rem' }}><OdometerNumber value={hisaab.visitsMentioned} /></strong> <span style={{ color: 'var(--text-muted)' }}>visits mentioned</span></div>
                )}
                <div><strong style={{ fontSize: '1.2rem' }}><OdometerNumber value={hisaab.totalVisitEntries} /></strong> <span style={{ color: 'var(--text-muted)' }}>saved entries (<OdometerNumber value={hisaab.uniqueBeneficiariesCount} /> named)</span></div>
                <div><strong style={{ fontSize: '1.05rem', color: '#22c55e' }}><OdometerNumber value={hisaab.confirmedCount} /></strong> <span style={{ color: 'var(--text-muted)' }}>confirmed</span> · <strong style={{ color: '#6366f1' }}><OdometerNumber value={hisaab.awaitingReviewCount} /></strong> <span style={{ color: 'var(--text-muted)' }}>pending review</span></div>
                {hisaab.unnamedEntriesCount > 0 && (
                  <div style={{ color: '#f59e0b', fontWeight: 600 }}>{hisaab.unnamedEntriesCount} missing name</div>
                )}
              </div>
            </TiltCard>

            <TiltCard maxTiltDeg={6.0} style={{ padding: 16, borderRadius: 14, background: 'var(--glass-bg)', border: '1px solid var(--glass-border)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Services & Activities</div>
              {hisaab.servicesRecorded.length > 0 ? (
                <ul style={{ paddingLeft: 18, margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  {hisaab.servicesRecorded.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              ) : (
                <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No services recorded today.</span>
              )}
            </TiltCard>

            <TiltCard maxTiltDeg={6.0} style={{ padding: 16, borderRadius: 14, background: 'var(--glass-bg)', border: '1px solid var(--glass-border)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Needs Attention</div>
              <div style={{ fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div><strong style={{ color: '#f59e0b' }}><OdometerNumber value={hisaab.incompleteCount} /></strong> <span style={{ color: 'var(--text-muted)' }}>incomplete records</span></div>
                <div><strong style={{ color: '#E2573F' }}><OdometerNumber value={hisaab.openDangerFlags.length} /></strong> <span style={{ color: 'var(--text-muted)' }}>open danger alerts</span></div>
                <div><strong style={{ color: '#6366f1' }}><OdometerNumber value={hisaab.pendingFollowUps.length} /></strong> <span style={{ color: 'var(--text-muted)' }}>pending follow-ups</span></div>
              </div>
            </TiltCard>

            <TiltCard maxTiltDeg={6.0} data-testid="hisaab-area-summary" style={{ padding: 16, borderRadius: 14, background: 'var(--glass-bg)', border: '1px solid var(--glass-border)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Village / Area Counts</div>
              {hisaab.areaSummary && hisaab.areaSummary.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.86rem' }}>
                  {hisaab.areaSummary.slice(0, 6).map((a) => (
                    <div key={a.area} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span>{a.area}</span>
                      <strong>{a.totalCount} ({a.confirmedCount} conf.)</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No locations recorded yet.</span>
              )}
            </TiltCard>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)', padding: '12px 0' }}>
            <Loader2 size={16} className="spin" /> Loading today's records...
          </div>
        )}
      </div>

      {/* Follow-Up Tracker & Danger Flags */}
      {actionError && (
        <div className="badge badge-danger" style={{ width: '100%', padding: '10px 14px', borderRadius: 10, marginBottom: 14 }}>
          {actionError}
        </div>
      )}
      <div className="grid-2" style={{ marginBottom: 22 }}>
        <div className="glass-panel" style={{ padding: 20 }}>
          <h3 style={{ fontSize: '1rem', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Clock size={17} color="#6366f1" />
            Follow-Up Tracker <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({pendingFollowUpCount})</span>
          </h3>
          {!hisaab || hisaab.pendingFollowUps.length === 0 ? (
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>No pending follow-ups right now.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {hisaab.pendingFollowUps.map((f) => (
                <div key={f.id || f.recordId} style={{
                  padding: '10px 12px', borderRadius: 10,
                  background: 'var(--glass-bg)', border: '1px solid var(--glass-border)',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap'
                }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{f.beneficiaryName}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{f.note} · Due: {f.dueText}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {!f.confirmedByWorker && (
                      <button onClick={() => handleConfirmFollowUp(f.id || f.recordId)} className="btn-secondary" style={{ minHeight: 30, padding: '3px 10px', fontSize: '0.75rem' }}>
                        Confirm Date
                      </button>
                    )}
                    <button onClick={() => handleSnoozeFollowUp(f.id || f.recordId, 1)} className="btn-secondary" style={{ minHeight: 30, padding: '3px 10px', fontSize: '0.75rem' }}>
                      Snooze
                    </button>
                    <button onClick={() => handleCompleteFollowUp(f.id || f.recordId)} className="btn-primary" style={{ minHeight: 30, padding: '3px 10px', fontSize: '0.75rem', background: '#E2573F', border: 'none' }}>
                      <Check size={12} /> Done
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel" style={{ padding: 20 }}>
          <h3 style={{ fontSize: '1rem', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <AlertOctagon size={17} color="#E2573F" />
            Observations Requiring Attention <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({dangerCount})</span>
          </h3>
          {!hisaab || hisaab.openDangerFlags.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#22c55e', fontSize: '0.88rem' }}>
              <CheckCircle2 size={16} /> {t.noOpenDanger}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {hisaab.openDangerFlags.map((flag: any) => (
                <div key={flag.id} style={{
                  padding: '10px 12px', borderRadius: 10,
                  background: 'rgba(220,38,38,0.06)', border: '1px solid rgba(220,38,38,0.2)',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap'
                }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#dc2626' }}>
                      {flag.beneficiaryName} — {flag.title}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{flag.guidance}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      Administrative reminder only — not a medical diagnosis.{' '}
                      {flag.sourceUrl && (
                        <a href={flag.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand-blue)' }}>
                          Official MoHFW Source
                        </a>
                      )}
                    </div>
                  </div>
                  <button onClick={() => handleAcknowledgeFlag(flag.id)} className="btn-secondary" style={{ minHeight: 30, padding: '3px 10px', fontSize: '0.75rem' }}>
                    {t.anmInformedBtn}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {hisaab && hisaab.beneficiarySummaries && hisaab.beneficiarySummaries.length > 0 && (
        <div className="glass-panel" style={{ padding: 20, marginBottom: 22 }}>
          <h3 style={{ fontSize: '1rem', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Users size={17} color="#E2573F" />
            Beneficiary-Wise Summary ({hisaab.beneficiarySummaries.length})
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
            {hisaab.beneficiarySummaries.map((b) => (
              <div key={b.recordId} style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--glass-bg)', border: '1px solid var(--glass-border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <strong style={{ fontSize: '0.88rem' }}>{b.name}</strong>
                  <span className={`badge ${b.status === 'confirmed' ? 'badge-success' : 'badge-warning'}`}>
                    {b.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{b.summary || 'Visit captured'}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Session / Daily Structured Summary */}
      {(effectiveSessionId || hisaab?.deterministicDailySummary || summary) && (
        <div className="glass-panel" style={{ padding: 24, marginBottom: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, margin: 0 }}>
                <Sparkles size={18} color="#E2573F" /> Session Structured Summary
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4, margin: 0 }}>
                {aiSummaryState.status === 'done'
                  ? `Source: ${aiSummaryState.source.toUpperCase()} — ${aiSummaryState.message}`
                  : 'AI-formatted or deterministic summary for this session.'}
              </p>
            </div>
            <button
              onClick={handleGenerateAiSummary}
              disabled={aiSummaryState.status === 'loading'}
              className="btn-secondary"
              style={{ minHeight: 36 }}
            >
              {aiSummaryState.status === 'loading' ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
              <span>{aiSummaryState.status === 'done' ? 'Regenerate' : 'Generate AI Summary'}</span>
            </button>
          </div>

          {aiSummaryState.status === 'done' && (
            <div style={{ marginBottom: 10 }}>
              <span className={`badge ${aiSummaryState.source === 'rules' || aiSummaryState.source === 'rules-fallback' ? 'badge-warning' : 'badge-success'}`}>
                {aiSummaryState.source === 'rules' || aiSummaryState.source === 'rules-fallback'
                  ? '⚠ Basic mode (AI unavailable) — Deterministic fallback'
                  : `✓ AI-Generated (${aiSummaryState.source})`}
              </span>
            </div>
          )}

          {aiSummaryState.status === 'done' && aiSummaryState.markdown ? (
            <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem', color: 'var(--text-secondary)', background: 'var(--glass-bg)', borderRadius: 10, padding: 14 }}>
              {aiSummaryState.markdown}
            </div>
          ) : summary || hisaab?.deterministicDailySummary ? (
            <div style={{ padding: 14, borderRadius: 10, background: 'var(--glass-bg)', border: '1px solid var(--glass-border)' }}>
              <span className="badge badge-neutral" style={{ marginBottom: 8 }}>Deterministic Summary</span>
              <p style={{ fontSize: '0.9rem', margin: 0, color: 'var(--text-secondary)' }}>
                {summary?.spokenSummaryText || hisaab?.deterministicDailySummary}
              </p>
            </div>
          ) : null}

          {aiSummaryState.status === 'error' && (
            <div style={{ color: '#dc2626', fontSize: '0.88rem', display: 'flex', gap: 8, alignItems: 'center' }}>
              <AlertTriangle size={15} /> {aiSummaryState.message}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
