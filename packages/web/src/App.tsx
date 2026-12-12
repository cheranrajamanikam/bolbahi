import React, { useState, useEffect, useCallback } from 'react';
import { getTranslation, Language, NATIVE_LANGUAGES } from './i18n';
import { Screen } from './components/Navbar';
import { speakSentenceQueue, stopQueuedSpeech, unlockBrowserAudio } from './ttsPlayer';
import { SpeakScreen } from './screens/SpeakScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { RegisterScreen } from './screens/RegisterScreen';
import { MemoryScreen } from './screens/MemoryScreen';
import { AccuracyScreen } from './screens/AccuracyScreen';
import { HealthDashboardScreen } from './screens/HealthDashboardScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { SupervisorScreen } from './screens/SupervisorScreen';
import { getBigButtonModeConfig, setBigButtonModeConfig } from './preferences';
import {
  BeneficiaryRecord,
  DayCloseSummary,
  Reconciliation,
  Session,
  SupportedLanguage,
  WorkerProfile,
  WorkerRole
} from '@bolbahi/core';
import { ApiError, getAuthSession, getCurrentWorker, listRecords, registerWorker, loginWorker, setWorkerToken, unlockWorkspace } from './api';
import {
  LayoutDashboard,
  Mic,
  ClipboardCheck,
  BarChart3,
  BookOpen,
  Database,
  ShieldAlert,
  Wifi,
  Settings,
  Bell,
  LogOut,
  UserCheck,
  Globe,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Type,
  Eye,
  Key,
  Volume2,
  Square
} from 'lucide-react';

// Extend Screen type to include settings and notifications
export type AppScreen = Screen | 'settings' | 'notifications';

function getInitialTheme(): boolean {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('bolbahi_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

function applyTheme(dark: boolean) {
  const root = document.documentElement;
  if (dark) {
    root.setAttribute('data-theme', 'dark');
  } else {
    root.removeAttribute('data-theme');
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('bolbahi_theme', dark ? 'dark' : 'light');
  }
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Shubh Ratri';
  if (hour < 12) return 'Namaste';
  if (hour < 17) return 'Namaste';
  if (hour < 21) return 'Shubh Sandhya';
  return 'Shubh Ratri';
}

function formatTodayDate(): string {
  return new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

function getInitialLanguage(): Language {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('bolbahi_language') as Language | null;
    if (saved && ['hi', 'kn', 'ta', 'te', 'ml', 'en'].includes(saved)) {
      return saved;
    }
  }
  return 'hi';
}

const LANGUAGES = NATIVE_LANGUAGES.map((l) => ({ code: l.code, label: l.englishName, script: l.nativeLabel, bcp47: l.bcp47 }));

interface DockItem {
  id: AppScreen;
  label: string;
  icon: React.FC<any>;
  badge?: number;
  section: 'main' | 'workspace' | 'system';
}

export const App: React.FC = () => {
  const [currentScreen, setCurrentScreen] = useState<AppScreen>('dashboard');
  const [lang, setLangState] = useState<Language>(() => getInitialLanguage());
  const setLang = useCallback((next: Language) => {
    setLangState(next);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('bolbahi_language', next);
    }
  }, []);
  const t = getTranslation(lang);
  const [unlockSpeaking, setUnlockSpeaking] = useState(false);
  const [unlockTtsNotice, setUnlockTtsNotice] = useState<string | null>(null);
  const [isLargePrint, setIsLargePrint] = useState(false);
  const [isHighContrast, setIsHighContrast] = useState(false);
  const [isLowTextMode, setIsLowTextMode] = useState(() => getBigButtonModeConfig());
  const [isDarkMode, setIsDarkMode] = useState(() => getInitialTheme());
  const [worker, setWorker] = useState<WorkerProfile | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);

  const [session, setSession] = useState<Session | null>(null);
  const [records, setRecords] = useState<BeneficiaryRecord[]>([]);
  const [reconciliation, setReconciliation] = useState<Reconciliation | null>(null);
  const [summary, setSummary] = useState<DayCloseSummary | null>(null);
  const [transcript, setTranscript] = useState('');
  const [pendingReviewCount, setPendingReviewCount] = useState(0);
  const [needsAccessCode, setNeedsAccessCode] = useState(false);
  const [accessPromptInput, setAccessPromptInput] = useState('');
  const [accessError, setAccessError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);

  useEffect(() => { applyTheme(isDarkMode); }, [isDarkMode]);
  useEffect(() => { document.body.classList.toggle('large-print', isLargePrint); }, [isLargePrint]);
  useEffect(() => { document.body.classList.toggle('high-contrast', isHighContrast); }, [isHighContrast]);
  useEffect(() => { setBigButtonModeConfig(isLowTextMode); }, [isLowTextMode]);

  useEffect(() => {
    getCurrentWorker().then((w) => { if (w) setWorker(w); }).catch(() => {});
  }, []);

  const countPendingRecords = (list: BeneficiaryRecord[]) =>
    list.filter(
      (r) =>
        r.status === 'awaiting_review' ||
        r.status === 'ready_for_confirmation' ||
        r.status === 'incomplete' ||
        r.status === 'captured'
    ).length;

  const refreshRecordsFromServer = useCallback(async () => {
    try {
      const sess = await getAuthSession().catch(() => ({ authenticated: true, authRequired: false }));
      if (sess.authRequired && !sess.authenticated) {
        setNeedsAccessCode(true);
        return;
      }
      const persisted = await listRecords({ view: 'all' });
      setNeedsAccessCode(false);
      setAccessError(null);
      setRecords(persisted);
      setPendingReviewCount(countPendingRecords(persisted));
      if (persisted.length > 0) {
        setTranscript(persisted.map((r) => r.segmentTranscript).join('\n'));
      } else {
        setTranscript('');
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        setNeedsAccessCode(true);
      }
    }
  }, []);

  useEffect(() => {
    const onAuthReq = () => setNeedsAccessCode(true);
    const onAuthUnlocked = () => {
      setNeedsAccessCode(false);
      setAccessError(null);
      refreshRecordsFromServer();
    };
    window.addEventListener('bolbahi:auth-required', onAuthReq);
    window.addEventListener('bolbahi:auth-unlocked', onAuthUnlocked);
    return () => {
      window.removeEventListener('bolbahi:auth-required', onAuthReq);
      window.removeEventListener('bolbahi:auth-unlocked', onAuthUnlocked);
    };
  }, [refreshRecordsFromServer]);

  useEffect(() => {
    refreshRecordsFromServer();
  }, [worker, refreshRecordsFromServer]);

  const handleSessionReady = (data: {
    session: Session;
    records: BeneficiaryRecord[];
    reconciliation: Reconciliation;
    summary: DayCloseSummary;
  }) => {
    setSession(data.session);
    setRecords(data.records);
    setReconciliation(data.reconciliation);
    setSummary(data.summary);
    setTranscript(data.session.transcript);
    setPendingReviewCount(countPendingRecords(data.records));
    setCurrentScreen('review');
  };

  const handleRecordsLiveUpdate = (updatedRecords: BeneficiaryRecord[], sessionId: string) => {
    setRecords(updatedRecords);
    setPendingReviewCount(countPendingRecords(updatedRecords));
    setSession((prev) =>
      prev && prev.id === sessionId
        ? prev
        : {
            id: sessionId,
            createdAt: new Date().toISOString(),
            consentGiven: true,
            language: lang,
            transcript: updatedRecords.map((r) => r.segmentTranscript).join(' '),
            chunkStatus: { total: 1, processed: 1, failed: 0 },
            extractorUsed: 'rules',
            status: 'active'
          }
    );
    setTranscript(updatedRecords.map((r) => r.segmentTranscript).join('\n'));
  };

  const handleDataReset = () => {
    setSession(null);
    setRecords([]);
    setReconciliation(null);
    setSummary(null);
    setTranscript('');
    setPendingReviewCount(0);
    setCurrentScreen('speak');
  };

  const navigate = useCallback((screen: AppScreen) => {
    setCurrentScreen(screen);
  }, []);

  const dockItems: DockItem[] = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard, section: 'main' },
    { id: 'speak', label: t.navSpeak, icon: Mic, section: 'main' },
    { id: 'review', label: t.navReview, icon: ClipboardCheck, badge: pendingReviewCount || undefined, section: 'main' },
    { id: 'summary', label: t.navDashboard, icon: BarChart3, section: 'main' },
    { id: 'register', label: t.navRegister, icon: BookOpen, section: 'main' },
    { id: 'supervisor', label: 'Supervisor', icon: UserCheck, section: 'workspace' },
    { id: 'memory', label: t.navMemory, icon: Database, section: 'workspace' },
    { id: 'accuracy', label: t.navAccuracy, icon: ShieldAlert, section: 'workspace' },
    { id: 'health', label: 'API Health', icon: Wifi, section: 'workspace' },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: pendingReviewCount || undefined, section: 'system' },
    { id: 'settings', label: 'Settings', icon: Settings, section: 'system' },
  ];

  const mainItems = dockItems.filter(d => d.section === 'main');
  const workspaceItems = dockItems.filter(d => d.section === 'workspace');
  const systemItems = dockItems.filter(d => d.section === 'system');

  const workerInitial = worker?.name ? worker.name[0].toUpperCase() : '?';
  const greeting = getTimeGreeting();

  // Navbar still handles auth modals — render it hidden to keep modal logic
  const [showNavbarAuthModal, setShowNavbarAuthModal] = useState(false);
  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authRole, setAuthRole] = useState<WorkerRole>('ASHA');
  const [authVillage, setAuthVillage] = useState('');
  const [authPin, setAuthPin] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const handleWorkerAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authTab === 'register') {
        const res = await registerWorker({
          name: authName,
          phone: authPhone,
          role: authRole,
          village: authVillage || undefined,
          preferredLanguage: lang as SupportedLanguage,
          pin: authPin
        });
        setWorker(res.worker);
      } else {
        const res = await loginWorker(authPhone, authPin);
        setWorker(res.worker);
      }
      setShowNavbarAuthModal(false);
      setAuthPin('');
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div
      className="studio-shell"
      data-theme={isDarkMode ? 'dark' : undefined}
      style={{ position: 'relative' }}
    >
      {/* ========== DOCK SIDEBAR ========== */}
      <aside className={`studio-dock${dockCollapsed ? ' collapsed' : ''}`} aria-label="Navigation sidebar">
        {/* Logo */}
        <div
          className="dock-logo"
          onClick={() => navigate('dashboard')}
          style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, padding: '18px 16px 12px', borderBottom: '1px solid var(--glass-border)' }}
        >
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: 'linear-gradient(135deg, #E2573F 0%, #B03A25 100%)',
            color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 800, fontSize: 20, fontFamily: 'var(--font-serif)', flexShrink: 0,
            boxShadow: '0 3px 10px rgba(226,87,63,0.4)'
          }}>
            ब
          </div>
          {!dockCollapsed && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '1rem', letterSpacing: '-0.02em', color: 'var(--text-primary)', lineHeight: 1.2 }}>BolBahi</div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 500 }}>v1.2 · Field Assistant</div>
            </div>
          )}
        </div>

        {/* Collapse toggle */}
        <button
          onClick={() => setDockCollapsed(c => !c)}
          aria-label={dockCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          style={{
            position: 'absolute', top: 60, right: -14,
            width: 28, height: 28, borderRadius: '50%',
            background: 'var(--glass-bg-strong)', border: '1px solid var(--glass-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', zIndex: 10, boxShadow: '0 2px 8px rgba(0,0,0,0.12)'
          }}
        >
          {dockCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        {/* Greeting bar removed – greeting is shown in the page-header on the dashboard */}

        {/* Nav items */}
        <nav style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
          {/* MAIN */}
          {!dockCollapsed && <div className="dock-section-label">MAIN</div>}
          {mainItems.map(item => {
            const isActive = currentScreen === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                data-nav={item.id}
                className={`dock-item${isActive ? ' active' : ''}`}
                onClick={() => navigate(item.id as AppScreen)}
                title={dockCollapsed ? item.label : undefined}
                style={{ position: 'relative' }}
              >
                <Icon size={18} />
                {!dockCollapsed && <span style={{ flex: 1 }}>{item.label}</span>}
                {item.badge && item.badge > 0 && (
                  <span style={{
                    minWidth: 18, height: 18, borderRadius: 9,
                    background: '#E2573F', color: '#FFF',
                    fontSize: '0.65rem', fontWeight: 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    padding: '0 4px',
                    position: dockCollapsed ? 'absolute' : 'static',
                    top: dockCollapsed ? 4 : undefined,
                    right: dockCollapsed ? 4 : undefined
                  }}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* WORKSPACE */}
          {!dockCollapsed && <div className="dock-section-label" style={{ marginTop: 10 }}>WORKSPACE</div>}
          {dockCollapsed && <div style={{ height: 1, background: 'var(--glass-border)', margin: '10px 0' }} />}
          {workspaceItems.map(item => {
            const isActive = currentScreen === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                data-nav={item.id}
                className={`dock-item${isActive ? ' active' : ''}`}
                onClick={() => navigate(item.id as AppScreen)}
                title={dockCollapsed ? item.label : undefined}
              >
                <Icon size={18} />
                {!dockCollapsed && <span style={{ flex: 1 }}>{item.label}</span>}
              </button>
            );
          })}

          {/* SYSTEM */}
          {!dockCollapsed && <div className="dock-section-label" style={{ marginTop: 10 }}>SYSTEM</div>}
          {dockCollapsed && <div style={{ height: 1, background: 'var(--glass-border)', margin: '10px 0' }} />}
          {systemItems.map(item => {
            const isActive = currentScreen === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                data-nav={item.id}
                className={`dock-item${isActive ? ' active' : ''}`}
                onClick={() => navigate(item.id as AppScreen)}
                title={dockCollapsed ? item.label : undefined}
              >
                <Icon size={18} />
                {!dockCollapsed && <span style={{ flex: 1 }}>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Worker card at bottom */}
        <div style={{
          borderTop: '1px solid var(--glass-border)',
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 10
        }}>
          <div
            onClick={() => setShowNavbarAuthModal(true)}
            style={{
              width: 32, height: 32, borderRadius: '50%',
              background: worker ? 'linear-gradient(135deg, #E2573F, #B03A25)' : 'var(--bg-subtle)',
              color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 700, fontSize: 14, cursor: 'pointer', flexShrink: 0,
              border: '2px solid var(--glass-border)'
            }}
            title={worker ? `${worker.name} · ${worker.role}` : 'Sign in'}
          >
            {worker ? workerInitial : <UserCheck size={14} />}
          </div>
          {!dockCollapsed && (
            <div style={{ flex: 1, minWidth: 0 }}>
              {worker ? (
                <>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {worker.name}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{worker.role}</div>
                </>
              ) : (
                <button
                  onClick={() => setShowNavbarAuthModal(true)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  Sign in / Register
                </button>
              )}
            </div>
          )}
          {/* Quick controls */}
          {!dockCollapsed && (
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                onClick={() => setIsLargePrint(p => !p)}
                style={{ background: isLargePrint ? 'rgba(226,87,63,0.16)' : 'none', border: 'none', cursor: 'pointer', color: isLargePrint ? '#E2573F' : 'var(--text-muted)', padding: 4, borderRadius: 6, minWidth: 28, minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title={isLargePrint ? 'Normal print' : 'Large print (A+)'}
                aria-label="Toggle large print"
              >
                <Type size={14} />
              </button>
              <button
                onClick={() => setIsHighContrast(c => !c)}
                style={{ background: isHighContrast ? 'rgba(226,87,63,0.16)' : 'none', border: 'none', cursor: 'pointer', color: isHighContrast ? '#E2573F' : 'var(--text-muted)', padding: 4, borderRadius: 6, minWidth: 28, minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title={isHighContrast ? 'Standard contrast' : 'High contrast'}
                aria-label="Toggle high contrast"
              >
                <Eye size={14} />
              </button>
              <button
                type="button"
                data-testid="low-text-mode-toggle"
                aria-pressed={isLowTextMode}
                onClick={() => setIsLowTextMode((v) => !v)}
                style={{ background: isLowTextMode ? 'rgba(226,87,63,0.16)' : 'none', border: 'none', cursor: 'pointer', color: isLowTextMode ? '#E2573F' : 'var(--text-muted)', padding: 4, borderRadius: 6, minWidth: 28, minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.68rem', fontWeight: 800 }}
                title="Big-Button Low-Text Mode"
                aria-label="Toggle Big-Button Low-Text Mode"
              >
                BIG
              </button>
              <button
                onClick={() => setIsDarkMode(d => !d)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, borderRadius: 6, minWidth: 28, minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title={isDarkMode ? 'Light mode' : 'Dark mode'}
                aria-label="Toggle dark mode"
              >
                {isDarkMode ? <Sun size={14} /> : <Moon size={14} />}
              </button>
              <div style={{ position: 'relative' }}>
                <button
                  onClick={() => setShowLangMenu(m => !m)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, borderRadius: 6, minWidth: 28, minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', fontWeight: 700 }}
                  title="Change language"
                >
                  <Globe size={14} />
                </button>
                {showLangMenu && (
                  <div
                    style={{
                      position: 'absolute', bottom: 'calc(100% + 4px)', left: 0,
                      background: 'var(--glass-bg-strong)', backdropFilter: 'blur(20px)',
                      border: '1px solid var(--glass-border)', borderRadius: 12,
                      padding: 6, minWidth: 150, zIndex: 999,
                      boxShadow: 'var(--glass-shadow)'
                    }}
                    onMouseLeave={() => setShowLangMenu(false)}
                  >
                    {LANGUAGES.map(item => (
                      <button
                        key={item.code}
                        onClick={() => { setLang(item.code); setShowLangMenu(false); }}
                        style={{
                          display: 'block', width: '100%', textAlign: 'left',
                          padding: '7px 10px', border: 'none', borderRadius: 8,
                          background: lang === item.code ? 'rgba(226,87,63,0.15)' : 'transparent',
                          color: lang === item.code ? '#E2573F' : 'var(--text-primary)',
                          fontWeight: lang === item.code ? 700 : 500,
                          fontSize: '0.82rem', cursor: 'pointer'
                        }}
                      >
                        {item.script}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* ========== MAIN CONTENT ========== */}
      <main className="studio-main">
        {/* Top bar on mobile */}
        <div className="studio-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 30, height: 30, borderRadius: 8,
              background: 'linear-gradient(135deg, #E2573F, #B03A25)',
              color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 800, fontSize: 17, fontFamily: 'var(--font-serif)'
            }}>ब</div>
            <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>BolBahi</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setIsDarkMode(d => !d)} style={{ background: 'none', border: '1px solid var(--glass-border)', borderRadius: 8, padding: '5px 8px', cursor: 'pointer', color: 'var(--text-secondary)' }}>
              {isDarkMode ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button onClick={() => setShowNavbarAuthModal(true)} style={{ background: 'none', border: '1px solid var(--glass-border)', borderRadius: 8, padding: '5px 8px', cursor: 'pointer', color: 'var(--text-secondary)' }}>
              <UserCheck size={15} />
            </button>
          </div>
        </div>

        {/* Access code unlock gate if server requires BOLBAHI_ACCESS_CODE */}
        {needsAccessCode && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Unlock BolBahi Workspace"
            data-testid="unlock-dialog"
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15,23,42,0.62)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 600,
              padding: 16
            }}
          >
            <div className="glass-panel-strong" style={{ maxWidth: 480, width: '100%', padding: 26, borderRadius: 20 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(226,87,63,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Key size={19} color="#E2573F" />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>{t.unlockTitle}</h2>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      {t.unlockSubtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="unlock-speaker-btn"
                  aria-label={unlockSpeaking ? t.unlockStopAudio : t.unlockReadAloud}
                  title={unlockSpeaking ? t.unlockStopAudio : t.unlockReadAloud}
                  onClick={() => {
                    if (unlockSpeaking) {
                      stopQueuedSpeech();
                      setUnlockSpeaking(false);
                      return;
                    }
                    unlockBrowserAudio();
                    const bcp47 = LANGUAGES.find((l) => l.code === lang)?.bcp47 || 'hi-IN';
                    speakSentenceQueue(t.unlockSpokenInstructions, {
                      languageCode: bcp47,
                      pace: 1.0,
                      suppressAuthPrompt: true,
                      onNotice: (n) => setUnlockTtsNotice(n),
                      onPlayingChange: (playing) => setUnlockSpeaking(playing)
                    });
                  }}
                  className="btn-secondary"
                  style={{ minHeight: 44, minWidth: 44, padding: '8px 12px', flexShrink: 0 }}
                >
                  {unlockSpeaking ? <Square size={16} /> : <Volume2 size={16} />}
                  <span style={{ fontSize: '0.78rem' }}>{unlockSpeaking ? t.unlockStopAudio : t.unlockReadAloud}</span>
                </button>
              </div>

              {/* Native-script Language Picker (Feature 1) */}
              <div role="group" aria-label="Select interface language" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
                {NATIVE_LANGUAGES.map((opt) => {
                  const selected = lang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      data-testid={`login-lang-${opt.code}`}
                      aria-pressed={selected}
                      onClick={() => {
                        stopQueuedSpeech();
                        setUnlockSpeaking(false);
                        setUnlockTtsNotice(null);
                        setLang(opt.code);
                      }}
                      className={selected ? 'btn-primary' : 'btn-secondary'}
                      style={{
                        minHeight: 44,
                        padding: '6px 8px',
                        fontSize: '0.84rem',
                        fontWeight: selected ? 700 : 600,
                        background: selected ? 'var(--terracotta-gradient)' : undefined,
                        borderColor: selected ? 'transparent' : undefined
                      }}
                    >
                      {opt.nativeLabel}
                    </button>
                  );
                })}
              </div>

              {unlockTtsNotice && (
                <div className="badge badge-info" style={{ width: '100%', marginBottom: 10, padding: '6px 10px' }}>
                  {unlockTtsNotice}
                </div>
              )}

              {accessError && (
                <div className="badge badge-danger gentle-shake-error" style={{ width: '100%', padding: '8px 12px', borderRadius: 8, marginBottom: 12 }}>
                  {accessError}
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const code = accessPromptInput.trim();
                  if (!code) return;
                  setUnlockBusy(true);
                  setAccessError(null);
                  try {
                    await unlockWorkspace(code);
                    stopQueuedSpeech();
                    setUnlockSpeaking(false);
                    setAccessPromptInput('');
                    setNeedsAccessCode(false);
                    await refreshRecordsFromServer();
                  } catch (err: any) {
                    setAccessError(err?.message || 'Invalid workspace access code');
                  } finally {
                    setUnlockBusy(false);
                  }
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <input
                  type="password"
                  autoFocus
                  data-testid="access-code-input"
                  value={accessPromptInput}
                  onChange={(e) => setAccessPromptInput(e.target.value)}
                  placeholder={t.codePlaceholder}
                  aria-label="Workspace access code"
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="submit" data-testid="unlock-submit-btn" disabled={unlockBusy || !accessPromptInput.trim()} className="btn-primary" style={{ background: 'var(--terracotta-gradient)', border: 'none', minHeight: 44, width: '100%' }}>
                    {unlockBusy ? t.unlockBusy : t.unlockBtn}
                  </button>
                </div>
              </form>

              <p style={{ margin: '10px 0 0', fontSize: '0.74rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                {t.unlockNativeNotice}
              </p>
            </div>
          </div>
        )}

        {/* Screens */}
        {currentScreen === 'dashboard' && (
          <DashboardScreen
            lang={lang}
            mode="home"
            worker={worker}
            sessionId={session?.id ?? null}
            reconciliation={reconciliation}
            summary={summary}
            records={records}
            onNavigate={(s) => navigate(s as AppScreen)}
            onRecordsUpdated={setRecords}
          />
        )}

        {currentScreen === 'speak' && (
          <SpeakScreen
            lang={lang}
            onLanguageChange={setLang}
            onSessionReady={handleSessionReady}
            onRecordsLiveUpdate={handleRecordsLiveUpdate}
          />
        )}

        {currentScreen === 'review' && (
          <ReviewScreen
            lang={lang}
            transcript={transcript}
            records={records}
            reconciliation={reconciliation}
            onRecordsUpdated={setRecords}
            onGoToDashboard={() => navigate('summary')}
            onAskAssistant={() => navigate('speak')}
          />
        )}

        {currentScreen === 'summary' && (
          <DashboardScreen
            lang={lang}
            mode="summary"
            worker={worker}
            sessionId={session?.id ?? null}
            reconciliation={reconciliation}
            summary={summary}
            records={records}
            onNavigate={(s) => navigate(s as AppScreen)}
            onRecordsUpdated={setRecords}
          />
        )}

        {currentScreen === 'register' && (
          <RegisterScreen
            lang={lang}
            records={records}
            onRecordsUpdated={setRecords}
          />
        )}

        {currentScreen === 'supervisor' && (
          <SupervisorScreen
            worker={worker}
            onOpenAuthModal={() => setShowNavbarAuthModal(true)}
          />
        )}

        {currentScreen === 'memory' && (
          <MemoryScreen lang={lang} onDataReset={handleDataReset} />
        )}

        {currentScreen === 'accuracy' && (
          <AccuracyScreen lang={lang} />
        )}

        {currentScreen === 'health' && (
          <HealthDashboardScreen lang={lang} />
        )}

        {currentScreen === 'settings' && (
          <SettingsScreen
            lang={lang}
            worker={worker}
            onLanguageChange={setLang}
            isLowTextMode={isLowTextMode}
            onLowTextModeChange={setIsLowTextMode}
            onDataChanged={refreshRecordsFromServer}
            onOpenAuthModal={() => setShowNavbarAuthModal(true)}
          />
        )}

        {currentScreen === 'notifications' && (
          <NotificationsScreen
            records={records}
            onNavigate={(s) => navigate(s)}
            onRecordsRefresh={refreshRecordsFromServer}
          />
        )}
      </main>

      {/* Mobile bottom dock */}
      <nav className="mobile-bottom-dock" aria-label="Mobile navigation">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
          { id: 'speak', label: 'Speak', icon: Mic },
          { id: 'review', label: 'Review', icon: ClipboardCheck },
          { id: 'register', label: 'Register', icon: BookOpen },
          { id: 'settings', label: 'More', icon: Settings },
        ].map(item => {
          const isActive = currentScreen === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={`mobile-dock-btn${isActive ? ' active' : ''}`}
              onClick={() => navigate(item.id as AppScreen)}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Auth modal overlay — triggered by showNavbarAuthModal state */}
      {showNavbarAuthModal && (
        <div
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.6)',
            backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center',
            justifyContent: 'center', zIndex: 500, padding: 16
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowNavbarAuthModal(false); }}
        >
          <div className="glass-panel-strong" style={{ maxWidth: 420, width: '100%', padding: 28, borderRadius: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Worker Account</h2>
              <button onClick={() => setShowNavbarAuthModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.3rem', color: 'var(--text-muted)' }}>×</button>
            </div>
            {worker ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', borderBottom: '1px solid var(--glass-border)', marginBottom: 16 }}>
                  <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'linear-gradient(135deg,#E2573F,#B03A25)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 22 }}>
                    {workerInitial}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1rem' }}>{worker.name}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{worker.role}{worker.village ? ` · ${worker.village}` : ''}</div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setWorkerToken('');
                    setWorker(null);
                    setSession(null);
                    setReconciliation(null);
                    setSummary(null);
                    setShowNavbarAuthModal(false);
                  }}
                  style={{ width: '100%', padding: '10px 0', borderRadius: 10, background: 'rgba(220,38,38,0.1)', border: '1px solid rgba(220,38,38,0.3)', color: '#dc2626', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                >
                  <LogOut size={16} /> Sign Out
                </button>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                  <button
                    type="button"
                    onClick={() => { setAuthTab('register'); setAuthError(null); }}
                    className={authTab === 'register' ? 'btn-primary' : 'btn-secondary'}
                    style={{ flex: 1, minHeight: 38, background: authTab === 'register' ? 'var(--terracotta-gradient)' : undefined, border: authTab === 'register' ? 'none' : undefined }}
                  >
                    Register Worker
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAuthTab('login'); setAuthError(null); }}
                    className={authTab === 'login' ? 'btn-primary' : 'btn-secondary'}
                    style={{ flex: 1, minHeight: 38, background: authTab === 'login' ? 'var(--terracotta-gradient)' : undefined, border: authTab === 'login' ? 'none' : undefined }}
                  >
                    Sign In
                  </button>
                </div>

                {authError && (
                  <div className="badge badge-danger" style={{ width: '100%', padding: '8px 12px', borderRadius: 8, marginBottom: 12 }}>
                    {authError}
                  </div>
                )}

                <form onSubmit={handleWorkerAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {authTab === 'register' && (
                    <>
                      <div>
                        <label style={{ fontSize: '0.82rem', fontWeight: 600, display: 'block', marginBottom: 4 }}>Full Name *</label>
                        <input type="text" required value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="e.g. Meena Devi" />
                      </div>
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.82rem', fontWeight: 600, display: 'block', marginBottom: 4 }}>Role</label>
                          <select value={authRole} onChange={(e) => setAuthRole(e.target.value as WorkerRole)}>
                            <option value="ASHA">ASHA Worker</option>
                            <option value="ANM">ANM</option>
                            <option value="Anganwadi">Anganwadi Worker</option>
                            <option value="Supervisor">Supervisor / Block Coordinator</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '0.82rem', fontWeight: 600, display: 'block', marginBottom: 4 }}>Village / Area</label>
                          <input type="text" value={authVillage} onChange={(e) => setAuthVillage(e.target.value)} placeholder="e.g. Kalyanpur" />
                        </div>
                      </div>
                    </>
                  )}
                  <div>
                    <label style={{ fontSize: '0.82rem', fontWeight: 600, display: 'block', marginBottom: 4 }}>Phone Number *</label>
                    <input type="tel" required value={authPhone} onChange={(e) => setAuthPhone(e.target.value)} placeholder="10-digit mobile number" />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.82rem', fontWeight: 600, display: 'block', marginBottom: 4 }}>4+ Digit PIN *</label>
                    <input type="password" required minLength={4} value={authPin} onChange={(e) => setAuthPin(e.target.value)} placeholder="Create or enter PIN" />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                    <button type="button" onClick={() => setShowNavbarAuthModal(false)} className="btn-secondary">Cancel</button>
                    <button type="submit" disabled={authBusy} className="btn-primary" style={{ background: 'var(--terracotta-gradient)', border: 'none' }}>
                      {authBusy ? 'Saving...' : (authTab === 'register' ? 'Create Account' : 'Sign In')}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
