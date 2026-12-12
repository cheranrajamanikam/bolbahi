import React, { useState } from 'react';
import { Language, translations } from '../i18n';
import { getAccessCode, setAccessCode, registerWorker, loginWorker, setWorkerToken } from '../api';
import { WorkerProfile, WorkerRole, SupportedLanguage } from '@bolbahi/core';
import {
  Globe,
  Key,
  Mic,
  ClipboardCheck,
  BarChart3,
  BookOpen,
  Database,
  ShieldAlert,
  Type,
  Eye,
  Check,
  Sun,
  Moon,
  Wifi,
  LayoutDashboard,
  UserCheck,
  LogOut
} from 'lucide-react';

export type Screen = 'dashboard' | 'speak' | 'review' | 'summary' | 'register' | 'supervisor' | 'memory' | 'accuracy' | 'health';

interface NavbarProps {
  currentScreen: Screen;
  onSelectScreen: (screen: Screen) => void;
  lang: Language;
  onSelectLang: (lang: Language) => void;
  isLargePrint: boolean;
  onToggleLargePrint: () => void;
  isHighContrast: boolean;
  onToggleHighContrast: () => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  worker: WorkerProfile | null;
  onWorkerChanged: (worker: WorkerProfile | null) => void;
}

const LANGUAGES: { code: Language; label: string; script: string }[] = [
  { code: 'hi', label: 'Hindi', script: 'हिन्दी' },
  { code: 'kn', label: 'Kannada', script: 'ಕನ್ನಡ' },
  { code: 'ta', label: 'Tamil', script: 'தமிழ்' },
  { code: 'te', label: 'Telugu', script: 'తెలుగు' },
  { code: 'ml', label: 'Malayalam', script: 'മലയാളം' },
  { code: 'en', label: 'English', script: 'English' }
];

export const Navbar: React.FC<NavbarProps> = ({
  currentScreen,
  onSelectScreen,
  lang,
  onSelectLang,
  isLargePrint,
  onToggleLargePrint,
  isHighContrast,
  onToggleHighContrast,
  isDarkMode,
  onToggleDarkMode,
  worker,
  onWorkerChanged
}) => {
  const t = translations[lang] || translations.hi;
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [showLangDropdown, setShowLangDropdown] = useState(false);
  const [tempCode, setTempCode] = useState(getAccessCode());

  // Worker auth form state
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authRole, setAuthRole] = useState<WorkerRole>('ASHA');
  const [authVillage, setAuthVillage] = useState('');
  const [authPin, setAuthPin] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const handleSaveCode = () => {
    setAccessCode(tempCode);
    setShowCodeModal(false);
  };

  const handleWorkerSubmit = async (e: React.FormEvent) => {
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
        onWorkerChanged(res.worker);
      } else {
        const res = await loginWorker(authPhone, authPin);
        onWorkerChanged(res.worker);
      }
      setShowAuthModal(false);
      setAuthPin('');
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    setWorkerToken('');
    onWorkerChanged(null);
  };

  const navItems: { id: Screen; label: string; icon: React.FC<any>; priority?: boolean }[] = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'speak', label: t.navSpeak, icon: Mic, priority: true },
    { id: 'review', label: t.navReview, icon: ClipboardCheck, priority: true },
    { id: 'summary', label: 'Aaj Ka Hisaab', icon: BarChart3 },
    { id: 'register', label: t.navRegister, icon: BookOpen, priority: true },
    { id: 'memory', label: t.navMemory, icon: Database },
    { id: 'accuracy', label: t.navAccuracy, icon: ShieldAlert },
    { id: 'health', label: 'API Health', icon: Wifi }
  ];

  const controlStyle: React.CSSProperties = {
    padding: '6px 10px',
    minHeight: 36,
    fontSize: '0.84rem',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'var(--bg-subtle)',
    color: 'var(--text-secondary)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    fontWeight: 500
  };

  return (
    <>
      <header style={{
        backgroundColor: 'var(--nav-bg)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--nav-border)',
        position: 'sticky',
        top: 0,
        zIndex: 100
      }}>
        <div style={{
          maxWidth: 'var(--container-max)',
          margin: '0 auto',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12
        }}>
          {/* Brand */}
          <div
            onClick={() => onSelectScreen('dashboard')}
            style={{ display: 'flex', alignItems: 'center', gap: 11, cursor: 'pointer', flexShrink: 0 }}
          >
            <div style={{
              width: 38,
              height: 38,
              borderRadius: '10px',
              background: 'linear-gradient(135deg, var(--brand-blue) 0%, var(--vermilion) 100%)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 20,
              fontFamily: 'var(--font-serif)',
              boxShadow: 'var(--shadow-sm)'
            }}>
              ब
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                  {t.appTitle}
                </span>
                <span className="badge badge-info" style={{ fontSize: '0.66rem', padding: '1px 7px' }}>
                  v1.2
                </span>
              </div>
              <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', margin: 0 }}>
                {t.appSubtitle}
              </p>
            </div>
          </div>

          {/* Right Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {/* Worker Profile / Register */}
            {worker ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="badge badge-success" style={{ padding: '5px 10px', fontSize: '0.78rem' }}>
                  <UserCheck size={13} />
                  {worker.name} · {worker.role}
                </span>
                <button onClick={handleLogout} style={controlStyle} title="Sign out">
                  <LogOut size={14} />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowAuthModal(true)}
                style={{ ...controlStyle, borderColor: 'var(--brand-blue-border)', color: 'var(--brand-blue)', backgroundColor: 'var(--brand-blue-light)' }}
              >
                <UserCheck size={14} />
                <span>Worker ID</span>
              </button>
            )}

            {/* Language Selector */}
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setShowLangDropdown(!showLangDropdown)}
                style={controlStyle}
                title="Change Language"
              >
                <Globe size={14} style={{ color: 'var(--vermilion)' }} />
                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                  {LANGUAGES.find((l) => l.code === lang)?.script || 'Lang'}
                </span>
              </button>

              {showLangDropdown && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    boxShadow: 'var(--shadow-lg)',
                    zIndex: 200,
                    minWidth: 180,
                    overflow: 'hidden'
                  }}
                  onMouseLeave={() => setShowLangDropdown(false)}
                >
                  {LANGUAGES.map((item) => (
                    <button
                      key={item.code}
                      onClick={() => { onSelectLang(item.code); setShowLangDropdown(false); }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        border: 'none',
                        borderBottom: '1px solid var(--border-rule)',
                        backgroundColor: lang === item.code ? 'var(--brand-blue-light)' : 'transparent',
                        color: lang === item.code ? 'var(--brand-blue)' : 'var(--text-primary)',
                        fontWeight: lang === item.code ? 700 : 500,
                        fontSize: '0.88rem',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <span>
                        {item.script}{' '}
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>({item.label})</span>
                      </span>
                      {lang === item.code && <Check size={14} />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button onClick={onToggleDarkMode} style={controlStyle} aria-label="Toggle dark mode">
              {isDarkMode ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button onClick={onToggleLargePrint} style={{ ...controlStyle, fontWeight: isLargePrint ? 700 : 500 }} title="Large Print">
              <Type size={14} />
              <span>{isLargePrint ? 'A' : 'A+'}</span>
            </button>
            <button
              onClick={onToggleHighContrast}
              style={{ ...controlStyle, backgroundColor: isHighContrast ? 'var(--vermilion-light)' : 'var(--bg-subtle)' }}
              title="High Contrast"
            >
              <Eye size={14} />
            </button>
            <button onClick={() => setShowCodeModal(true)} style={controlStyle} title="Server Access PIN">
              <Key size={14} />
              <span>PIN</span>
            </button>
          </div>
        </div>

        {/* Desktop / Tablet Navigation Tabs */}
        <nav
          className="desktop-nav-tabs"
          style={{
            maxWidth: 'var(--container-max)',
            margin: '0 auto',
            padding: '0 20px 10px',
            display: 'flex',
            gap: 6,
            overflowX: 'auto'
          }}
        >
          {navItems.map((item) => {
            const isActive = currentScreen === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onSelectScreen(item.id)}
                style={{
                  backgroundColor: isActive
                    ? (item.priority ? 'var(--vermilion)' : 'var(--brand-blue)')
                    : 'transparent',
                  color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                  border: isActive ? '1px solid transparent' : '1px solid transparent',
                  borderRadius: 'var(--radius-sm)',
                  padding: '7px 13px',
                  fontWeight: isActive ? 600 : 500,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                  minHeight: 36
                }}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav no-print" aria-label="Mobile Navigation">
        {navItems.slice(0, 5).map((item) => {
          const isActive = currentScreen === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => onSelectScreen(item.id)}
              style={{
                background: 'none',
                border: 'none',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 3,
                color: isActive ? 'var(--vermilion)' : 'var(--text-muted)',
                fontWeight: isActive ? 700 : 500,
                fontSize: '0.7rem',
                cursor: 'pointer',
                padding: '4px 6px'
              }}
            >
              <Icon size={19} />
              <span>{item.id === 'summary' ? 'Hisaab' : item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Server Access Code Modal */}
      {showCodeModal && (
        <div
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: 16
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowCodeModal(false); }}
        >
          <div className="surface-card" style={{ maxWidth: 400, width: '100%', boxShadow: 'var(--shadow-lg)' }}>
            <h3 style={{ fontSize: '1.1rem', marginBottom: 8 }}>{t.accessCode}</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
              Enter your server access code (<code style={{ fontFamily: 'var(--font-mono)' }}>BOLBAHI_ACCESS_CODE</code>).
            </p>
            <input
              type="password"
              value={tempCode}
              onChange={(e) => setTempCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveCode()}
              placeholder={t.codePlaceholder}
              style={{ marginBottom: 16 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setShowCodeModal(false)} className="btn-secondary">Cancel</button>
              <button onClick={handleSaveCode} className="btn-primary">{t.saveCode}</button>
            </div>
          </div>
        </div>
      )}

      {/* Worker Registration & Login Modal */}
      {showAuthModal && (
        <div
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: 16
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowAuthModal(false); }}
        >
          <div className="surface-card" style={{ maxWidth: 440, width: '100%', boxShadow: 'var(--shadow-lg)' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => { setAuthTab('register'); setAuthError(null); }}
                className={authTab === 'register' ? 'btn-blue' : 'btn-secondary'}
                style={{ flex: 1, minHeight: 38 }}
              >
                Register Worker
              </button>
              <button
                type="button"
                onClick={() => { setAuthTab('login'); setAuthError(null); }}
                className={authTab === 'login' ? 'btn-blue' : 'btn-secondary'}
                style={{ flex: 1, minHeight: 38 }}
              >
                Sign In
              </button>
            </div>

            {authError && (
              <div className="badge badge-danger" style={{ width: '100%', padding: '8px 12px', borderRadius: 8, marginBottom: 12 }}>
                {authError}
              </div>
            )}

            <form onSubmit={handleWorkerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 600, display: 'block', marginBottom: 4 }}>Village / Area (Optional)</label>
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
                <button type="button" onClick={() => setShowAuthModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={authBusy} className="btn-primary">
                  {authBusy ? 'Saving...' : (authTab === 'register' ? 'Create Account' : 'Sign In')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
