import React, { useState } from 'react';
import { Language, translations } from '../i18n';
import { getAccessCode, setAccessCode } from '../api';

interface NavbarProps {
  currentScreen: 'speak' | 'review' | 'dashboard' | 'register' | 'memory' | 'accuracy';
  onSelectScreen: (screen: 'speak' | 'review' | 'dashboard' | 'register' | 'memory' | 'accuracy') => void;
  lang: Language;
  onToggleLang: () => void;
  isLargePrint: boolean;
  onToggleLargePrint: () => void;
  isHighContrast: boolean;
  onToggleHighContrast: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentScreen,
  onSelectScreen,
  lang,
  onToggleLang,
  isLargePrint,
  onToggleLargePrint,
  isHighContrast,
  onToggleHighContrast
}) => {
  const t = translations[lang];
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [tempCode, setTempCode] = useState(getAccessCode());

  const handleSaveCode = () => {
    setAccessCode(tempCode);
    setShowCodeModal(false);
  };

  return (
    <header style={{
      backgroundColor: 'var(--bg-card)',
      borderBottom: '2px solid var(--border-khata)',
      padding: '12px 18px',
      position: 'sticky',
      top: 0,
      zIndex: 100
    }}>
      <div style={{
        maxWidth: 1200,
        margin: '0 auto',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12
      }}>
        {/* Logo and Tagline */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 38,
            height: 38,
            borderRadius: 6,
            backgroundColor: 'var(--vermilion)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 'bold',
            fontSize: 20,
            fontFamily: 'var(--font-serif)'
          }}>
            ब
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', lineHeight: 1.1, color: 'var(--text-ink)' }}>
              {t.appTitle}
            </h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {t.appSubtitle}
            </p>
          </div>
        </div>

        {/* Accessibility & Settings Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            onClick={onToggleLang}
            className="btn-secondary"
            style={{ padding: '6px 12px', minHeight: 38, fontSize: '0.9rem' }}
            title="भाषा बदलें / Switch Language"
          >
            🌐 {t.langToggle}
          </button>

          <button
            onClick={onToggleLargePrint}
            className="btn-secondary"
            style={{ padding: '6px 12px', minHeight: 38, fontSize: '0.9rem' }}
            title="अक्षर का आकार / Font Size"
          >
            {isLargePrint ? t.normalPrint : t.largePrint}
          </button>

          <button
            onClick={onToggleHighContrast}
            className="btn-secondary"
            style={{ padding: '6px 12px', minHeight: 38, fontSize: '0.9rem' }}
            title="कंट्रास्ट बदलें / High Contrast"
          >
            👁️ {t.highContrast}
          </button>

          <button
            onClick={() => setShowCodeModal(true)}
            className="btn-secondary"
            style={{ padding: '6px 12px', minHeight: 38, fontSize: '0.9rem' }}
            title="सुरक्षा कोड / Security Access Code"
          >
            🔑 {t.accessCode}
          </button>
        </div>
      </div>

      {/* Screen Navigation Tabs */}
      <nav style={{
        maxWidth: 1200,
        margin: '12px auto 0 auto',
        display: 'flex',
        gap: 6,
        overflowX: 'auto',
        paddingBottom: 4
      }}>
        {[
          { id: 'speak', label: t.navSpeak },
          { id: 'review', label: t.navReview },
          { id: 'dashboard', label: t.navDashboard },
          { id: 'register', label: t.navRegister },
          { id: 'memory', label: t.navMemory },
          { id: 'accuracy', label: t.navAccuracy }
        ].map((tab) => {
          const isActive = currentScreen === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectScreen(tab.id as any)}
              style={{
                backgroundColor: isActive ? 'var(--vermilion)' : 'transparent',
                color: isActive ? '#FFFFFF' : 'var(--text-ink)',
                border: isActive ? '1px solid var(--vermilion-dark)' : '1px solid var(--border-khata)',
                borderRadius: 4,
                padding: '8px 14px',
                fontWeight: isActive ? 600 : 500,
                fontSize: '0.95rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Access Code Modal */}
      {showCodeModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 200,
          padding: 16
        }}>
          <div className="khata-card" style={{ maxWidth: 400, width: '100%', backgroundColor: '#FFFFFF' }}>
            <h3 style={{ marginBottom: 12 }}>{t.accessCode} (Security Pin)</h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: 16 }}>
              Default development code is <code>bolbahi2026</code>.
            </p>
            <input
              type="text"
              value={tempCode}
              onChange={(e) => setTempCode(e.target.value)}
              placeholder={t.codePlaceholder}
              style={{
                width: '100%',
                padding: '10px 12px',
                border: '1.5px solid var(--border-khata)',
                borderRadius: 4,
                marginBottom: 16
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setShowCodeModal(false)} className="btn-secondary">
                Cancel
              </button>
              <button onClick={handleSaveCode} className="btn-primary">
                {t.saveCode}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
