import React, { useState, useEffect } from 'react';
import { Language } from './i18n';
import { Navbar } from './components/Navbar';
import { SpeakScreen } from './screens/SpeakScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { RegisterScreen } from './screens/RegisterScreen';
import { MemoryScreen } from './screens/MemoryScreen';
import { AccuracyScreen } from './screens/AccuracyScreen';
import { BeneficiaryRecord, DayCloseSummary, Reconciliation, Session } from '@bolbahi/core';

export const App: React.FC = () => {
  const [currentScreen, setCurrentScreen] = useState<'speak' | 'review' | 'dashboard' | 'register' | 'memory' | 'accuracy'>('speak');
  const [lang, setLang] = useState<Language>('hi');
  const [isLargePrint, setIsLargePrint] = useState(false);
  const [isHighContrast, setIsHighContrast] = useState(false);

  const [session, setSession] = useState<Session | null>(null);
  const [records, setRecords] = useState<BeneficiaryRecord[]>([]);
  const [reconciliation, setReconciliation] = useState<Reconciliation | null>(null);
  const [summary, setSummary] = useState<DayCloseSummary | null>(null);
  const [transcript, setTranscript] = useState('');

  // Apply accessibility classes to body
  useEffect(() => {
    if (isLargePrint) {
      document.body.classList.add('large-print');
    } else {
      document.body.classList.remove('large-print');
    }
  }, [isLargePrint]);

  useEffect(() => {
    if (isHighContrast) {
      document.body.classList.add('high-contrast');
    } else {
      document.body.classList.remove('high-contrast');
    }
  }, [isHighContrast]);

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
    setCurrentScreen('review');
  };

  const handleDataReset = () => {
    setSession(null);
    setRecords([]);
    setReconciliation(null);
    setSummary(null);
    setTranscript('');
    setCurrentScreen('speak');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <Navbar
        currentScreen={currentScreen}
        onSelectScreen={setCurrentScreen}
        lang={lang}
        onToggleLang={() => setLang(l => l === 'hi' ? 'en' : 'hi')}
        isLargePrint={isLargePrint}
        onToggleLargePrint={() => setIsLargePrint(p => !p)}
        isHighContrast={isHighContrast}
        onToggleHighContrast={() => setIsHighContrast(c => !c)}
      />

      <main style={{ flex: 1, paddingBottom: 40 }}>
        {currentScreen === 'speak' && (
          <SpeakScreen lang={lang} onSessionReady={handleSessionReady} />
        )}

        {currentScreen === 'review' && (
          <ReviewScreen
            lang={lang}
            transcript={transcript}
            records={records}
            onRecordsUpdated={(updated) => setRecords(updated)}
            onGoToDashboard={() => setCurrentScreen('dashboard')}
          />
        )}

        {currentScreen === 'dashboard' && (
          <DashboardScreen
            lang={lang}
            reconciliation={reconciliation}
            summary={summary}
            records={records}
            onGoToRegister={() => setCurrentScreen('register')}
          />
        )}

        {currentScreen === 'register' && (
          <RegisterScreen
            lang={lang}
            records={records}
            onRecordsUpdated={(updated) => setRecords(updated)}
          />
        )}

        {currentScreen === 'memory' && (
          <MemoryScreen lang={lang} onDataReset={handleDataReset} />
        )}

        {currentScreen === 'accuracy' && (
          <AccuracyScreen lang={lang} />
        )}
      </main>

      {/* Trust & Safety Khata Footer */}
      <footer className="no-print" style={{
        borderTop: '1px solid var(--border-khata)',
        backgroundColor: 'var(--bg-card)',
        padding: '16px 20px',
        textAlign: 'center',
        fontSize: '0.85rem',
        color: 'var(--text-muted)'
      }}>
        <div style={{ maxWidth: 1000, margin: '0 auto' }}>
          <p style={{ fontWeight: 600, color: 'var(--text-ink)' }}>
            बोलबही (Bolbahi) · Scaler x Wispr Flow "India Runs on Voice" Hackathon
          </p>
          <p style={{ marginTop: 4 }}>
            Administrative visit debriefing & ledger filing. Not a diagnostic tool. Unconfirmed drafts never reach the register.
          </p>
        </div>
      </footer>
    </div>
  );
};
