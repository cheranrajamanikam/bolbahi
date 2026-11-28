import React, { useState } from 'react';
import { Language, translations } from '../i18n';
import { BeneficiaryRecord, DayCloseSummary, Reconciliation } from '@bolbahi/core';

interface DashboardScreenProps {
  lang: Language;
  reconciliation: Reconciliation | null;
  summary: DayCloseSummary | null;
  records: BeneficiaryRecord[];
  onGoToRegister: () => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  lang,
  reconciliation,
  summary,
  records,
  onGoToRegister
}) => {
  const t = translations[lang];
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const handlePlaySpokenSummary = () => {
    if (!summary?.spokenSummaryText || !('speechSynthesis' in window)) return;

    if (isPlayingAudio) {
      window.speechSynthesis.cancel();
      setIsPlayingAudio(false);
      return;
    }

    window.speechSynthesis.cancel();
    setIsPlayingAudio(true);

    const utterance = new SpeechSynthesisUtterance(summary.spokenSummaryText);
    utterance.lang = 'hi-IN';
    utterance.rate = 0.9;
    utterance.onend = () => setIsPlayingAudio(false);
    utterance.onerror = () => setIsPlayingAudio(false);

    window.speechSynthesis.speak(utterance);
  };

  const openDangerFlags = records.flatMap(r =>
    r.dangerFlags.filter(f => !f.acknowledged).map(f => ({
      ...f,
      beneficiaryName: r.fields.name?.value || 'Unknown'
    }))
  );

  return (
    <div style={{ maxWidth: 900, margin: '24px auto', padding: '0 16px' }}>
      {/* Title Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: '1.6rem' }}>{t.dashTitle}</h2>
          <p style={{ color: 'var(--text-muted)' }}>{t.dashSubtitle}</p>
        </div>
        <button onClick={onGoToRegister} className="btn-primary">
          📖 {t.navRegister} →
        </button>
      </div>

      {/* Spoken Day-Close Summary Card */}
      {summary && (
        <div className="khata-card" style={{ marginBottom: 20, backgroundColor: 'var(--bg-card-alt)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ fontSize: '1.15rem' }}>📢 {t.spokenSummaryCard}</h3>
            <button
              onClick={handlePlaySpokenSummary}
              className="btn-primary"
              style={{ minHeight: 38, padding: '6px 16px', fontSize: '0.9rem' }}
            >
              {isPlayingAudio ? `⏹️ ${t.stopSummary}` : `▶️ ${t.playSummary}`}
            </button>
          </div>
          <p style={{ fontSize: '1.05rem', lineHeight: 1.6, fontStyle: 'italic', color: 'var(--text-ink)' }}>
            "{summary.spokenSummaryText}"
          </p>
        </div>
      )}

      {/* Reconciliation Visual Tally */}
      {reconciliation && (
        <div className="khata-card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: '1.2rem', marginBottom: 14 }}>
            ⚖️ {t.reconciliationCard}
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, marginBottom: 14 }}>
            <div style={{ padding: 14, backgroundColor: 'var(--bg-card-alt)', borderRadius: 6, border: '1px solid var(--border-rule)', textAlign: 'center' }}>
              <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', display: 'block' }}>{t.visitsMentioned}</span>
              <strong style={{ fontSize: '1.8rem', color: 'var(--vermilion)' }}>
                {reconciliation.visitsMentioned !== undefined ? reconciliation.visitsMentioned : '—'}
              </strong>
            </div>

            <div style={{ padding: 14, backgroundColor: 'var(--bg-card-alt)', borderRadius: 6, border: '1px solid var(--border-rule)', textAlign: 'center' }}>
              <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', display: 'block' }}>{t.recordsFound}</span>
              <strong style={{ fontSize: '1.8rem', color: 'var(--text-ink)' }}>
                {reconciliation.recordsFound}
              </strong>
            </div>

            <div style={{ padding: 14, backgroundColor: 'var(--bg-card-alt)', borderRadius: 6, border: '1px solid var(--border-rule)', textAlign: 'center' }}>
              <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', display: 'block' }}>{t.recordsConfirmed}</span>
              <strong style={{ fontSize: '1.8rem', color: 'var(--success-green)' }}>
                {reconciliation.recordsConfirmed}
              </strong>
            </div>
          </div>

          {reconciliation.matches ? (
            <p style={{ color: 'var(--success-green)', fontWeight: 600, fontSize: '0.95rem' }}>
              ✓ {t.reconciledMatch}
            </p>
          ) : (
            <div style={{ backgroundColor: 'var(--warning-bg)', padding: '10px 14px', borderRadius: 4, color: 'var(--warning-amber)' }}>
              ⚠️ {reconciliation.warning}
            </div>
          )}
        </div>
      )}

      {/* Open Danger Flags Requiring Immediate Action */}
      <div className="khata-card" style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: '1.2rem', marginBottom: 12, color: openDangerFlags.length > 0 ? '#DC2626' : 'var(--text-ink)' }}>
          🚨 {t.openDangerFlags} ({openDangerFlags.length})
        </h3>

        {openDangerFlags.length === 0 ? (
          <p style={{ color: 'var(--success-green)', fontWeight: 600 }}>
            ✓ {t.noOpenDanger}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {openDangerFlags.map((flag, idx) => (
              <div
                key={idx}
                style={{
                  backgroundColor: '#FEF2F2',
                  border: '1.5px solid #DC2626',
                  borderRadius: 6,
                  padding: 12
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '1rem', color: '#B91C1C' }}>
                    {flag.beneficiaryName}: {flag.title}
                  </strong>
                  <a
                    href={flag.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.8rem', color: '#B91C1C', textDecoration: 'underline' }}
                  >
                    MoHFW Guidelines ↗
                  </a>
                </div>
                <p style={{ marginTop: 4, fontSize: '0.9rem' }}>{flag.guidance}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming Follow-ups Due */}
      {summary && summary.followUpsDue.length > 0 && (
        <div className="khata-card">
          <h3 style={{ fontSize: '1.2rem', marginBottom: 12 }}>
            📅 {t.followUpsCard} ({summary.followUpsDue.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {summary.followUpsDue.map((item, idx) => (
              <div
                key={idx}
                style={{
                  padding: '10px 14px',
                  backgroundColor: 'var(--bg-card-alt)',
                  borderRadius: 4,
                  border: '1px solid var(--border-rule)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div>
                  <strong>{item.beneficiaryName}</strong>: {item.note}
                </div>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--vermilion)' }}>
                  {item.dueText}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
