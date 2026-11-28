import React, { useState } from 'react';
import { Language, translations } from '../i18n';
import { applyRecordCorrection, confirmRecordApi, undoRecordCorrection } from '../api';
import { BeneficiaryRecord, formatRecordForReadback } from '@bolbahi/core';

interface ReviewScreenProps {
  lang: Language;
  transcript: string;
  records: BeneficiaryRecord[];
  onRecordsUpdated: (updated: BeneficiaryRecord[]) => void;
  onGoToDashboard: () => void;
}

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  lang,
  transcript,
  records,
  onRecordsUpdated,
  onGoToDashboard
}) => {
  const t = translations[lang];

  const [activeHighlightQuote, setActiveHighlightQuote] = useState<string | null>(null);
  const [readingRecordId, setReadingRecordId] = useState<string | null>(null);
  const [correctionInputs, setCorrectionInputs] = useState<Record<string, string>>({});
  const [processingRecordId, setProcessingRecordId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Exceptions-first sorting: records with blocking issues come first
  const sortedRecords = [...records].sort((a, b) => {
    const aBlocking = a.issues.some(i => i.severity === 'blocking');
    const bBlocking = b.issues.some(i => i.severity === 'blocking');
    if (aBlocking && !bBlocking) return -1;
    if (!aBlocking && bBlocking) return 1;
    return 0;
  });

  const handleReadBack = (record: BeneficiaryRecord) => {
    if (!('speechSynthesis' in window)) {
      alert('Speech synthesis not supported on this browser.');
      return;
    }

    window.speechSynthesis.cancel();
    setReadingRecordId(record.id);

    const textToSpeak = formatRecordForReadback(record);
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = 'hi-IN';
    utterance.rate = 0.9;

    utterance.onend = () => setReadingRecordId(null);
    utterance.onerror = () => setReadingRecordId(null);

    window.speechSynthesis.speak(utterance);
  };

  const handleApplyCorrection = async (recordId: string) => {
    const text = (correctionInputs[recordId] || '').trim();
    if (!text) return;

    setProcessingRecordId(recordId);
    try {
      const res = await applyRecordCorrection(recordId, text, 'text');
      const updated = records.map(r => r.id === recordId ? res.record : r);
      onRecordsUpdated(updated);
      setCorrectionInputs(prev => ({ ...prev, [recordId]: '' }));
      setStatusMessage('Correction applied successfully.');
    } catch (err: any) {
      alert('Failed to apply correction: ' + err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  const handleUndo = async (recordId: string) => {
    setProcessingRecordId(recordId);
    try {
      const res = await undoRecordCorrection(recordId);
      const updated = records.map(r => r.id === recordId ? res.record : r);
      onRecordsUpdated(updated);
      setStatusMessage('Reverted last correction.');
    } catch (err: any) {
      alert('Undo failed: ' + err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  const handleConfirm = async (recordId: string) => {
    setProcessingRecordId(recordId);
    try {
      const res = await confirmRecordApi(recordId);
      if (res.success) {
        const updated = records.map(r => r.id === recordId ? res.record : r);
        onRecordsUpdated(updated);
        setStatusMessage('Record confirmed and added to the official register!');
      } else {
        alert('Cannot confirm record:\n' + res.error?.blockingReasons?.join('\n'));
      }
    } catch (err: any) {
      alert('Confirmation failed: ' + err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  // Render transcript with highlighted evidence quote
  const renderHighlightedTranscript = () => {
    if (!activeHighlightQuote || !transcript.includes(activeHighlightQuote)) {
      return <span>{transcript}</span>;
    }

    const parts = transcript.split(activeHighlightQuote);
    return (
      <span>
        {parts.map((part, idx) => (
          <React.Fragment key={idx}>
            {part}
            {idx < parts.length - 1 && (
              <span className="highlight-quote">{activeHighlightQuote}</span>
            )}
          </React.Fragment>
        ))}
      </span>
    );
  };

  if (records.length === 0) {
    return (
      <div style={{ maxWidth: 800, margin: '40px auto', padding: '0 16px', textAlign: 'center' }}>
        <div className="khata-card">
          <h3 style={{ marginBottom: 12 }}>{t.noRecords}</h3>
        </div>
      </div>
    );
  }

  const allConfirmed = records.every(r => r.status === 'confirmed');

  return (
    <div style={{ maxWidth: 1200, margin: '20px auto', padding: '0 16px' }}>
      {/* Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: '1.4rem' }}>{t.reviewTitle}</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{t.reviewSubtitle}</p>
        </div>

        {allConfirmed && (
          <button onClick={onGoToDashboard} className="btn-primary" style={{ backgroundColor: 'var(--success-green)' }}>
            ✓ {t.dashTitle} →
          </button>
        )}
      </div>

      {statusMessage && (
        <div style={{ padding: '8px 14px', backgroundColor: 'var(--success-bg)', color: 'var(--success-green)', borderRadius: 4, marginBottom: 16, fontWeight: 600 }}>
          {statusMessage}
        </div>
      )}

      {/* Side-by-side Layout on Desktop */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(360px, 1.3fr)', gap: 20 }}>
        {/* Left Column: Full Transcript */}
        <div className="khata-card" style={{ height: 'fit-content', position: 'sticky', top: 90 }}>
          <h3 style={{ fontSize: '1.1rem', marginBottom: 10, borderBottom: '1px solid var(--border-rule)', paddingBottom: 6 }}>
            📜 Full Transcript (सम्पूर्ण विवरण)
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Hover or click any field to highlight its exact quote in the transcript.
          </p>
          <div style={{
            fontSize: '0.95rem',
            lineHeight: 1.7,
            backgroundColor: 'var(--bg-card-alt)',
            padding: 14,
            borderRadius: 4,
            border: '1px solid var(--border-rule)',
            maxHeight: '65vh',
            overflowY: 'auto'
          }}>
            {renderHighlightedTranscript()}
          </div>
        </div>

        {/* Right Column: Exceptions-First Record Ledger Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {sortedRecords.map((record, index) => {
            const blockingIssues = record.issues.filter(i => i.severity === 'blocking');
            const warningIssues = record.issues.filter(i => i.severity === 'warning');
            const isConfirmed = record.status === 'confirmed';

            return (
              <div
                key={record.id}
                className="khata-card"
                style={{
                  borderLeftColor: isConfirmed ? 'var(--success-green)' : (blockingIssues.length > 0 ? '#DC2626' : 'var(--vermilion)'),
                  backgroundColor: isConfirmed ? '#FDFBF7' : '#FFFFFF'
                }}
              >
                {/* Header row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: '1.15rem' }}>
                      #{index + 1} {record.fields.name?.value || 'नाम अज्ञात (Missing Name)'}
                    </span>
                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 12,
                      backgroundColor: isConfirmed ? 'var(--success-bg)' : 'var(--warning-bg)',
                      color: isConfirmed ? 'var(--success-green)' : 'var(--warning-amber)'
                    }}>
                      {isConfirmed ? `✓ ${t.confirmedBadge}` : `⚠️ ${t.draftBadge}`}
                    </span>
                  </div>

                  {/* Read-back Button */}
                  <button
                    onClick={() => handleReadBack(record)}
                    disabled={readingRecordId === record.id}
                    className="btn-secondary"
                    style={{ padding: '4px 10px', minHeight: 32, fontSize: '0.85rem' }}
                  >
                    🔊 {readingRecordId === record.id ? t.readingBack : t.readBack}
                  </button>
                </div>

                {/* Blocking Issues Alert */}
                {blockingIssues.length > 0 && !isConfirmed && (
                  <div style={{
                    backgroundColor: '#FEF2F2',
                    border: '1.5px solid #DC2626',
                    borderRadius: 4,
                    padding: '10px 14px',
                    marginBottom: 12,
                    color: '#B91C1C'
                  }}>
                    <strong style={{ display: 'block', marginBottom: 4 }}>
                      🛑 {t.blockingReasonTitle}
                    </strong>
                    <ul style={{ paddingLeft: 18, fontSize: '0.9rem' }}>
                      {blockingIssues.map((issue, idx) => (
                        <li key={idx}>{issue.message}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Warning Issues */}
                {warningIssues.length > 0 && (
                  <div style={{
                    backgroundColor: 'var(--warning-bg)',
                    border: '1px solid var(--warning-amber)',
                    borderRadius: 4,
                    padding: '8px 12px',
                    marginBottom: 12,
                    color: 'var(--warning-amber)',
                    fontSize: '0.85rem'
                  }}>
                    {warningIssues.map((issue, idx) => (
                      <p key={idx}>⚠️ {issue.message}</p>
                    ))}
                  </div>
                )}

                {/* Extracted Fields with Evidence Quotes */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 14 }}>
                  {/* Beneficiary Type */}
                  <div
                    onMouseEnter={() => setActiveHighlightQuote(record.fields.beneficiaryType?.quote || null)}
                    onClick={() => setActiveHighlightQuote(record.fields.beneficiaryType?.quote || null)}
                    style={{
                      padding: '6px 10px',
                      backgroundColor: 'var(--bg-card-alt)',
                      borderRadius: 4,
                      border: '1px solid var(--border-rule)',
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block' }}>{t.type}</span>
                    <strong style={{ fontSize: '0.95rem' }}>{record.fields.beneficiaryType?.value || '—'}</strong>
                  </div>

                  {/* Gestation or Age */}
                  {record.fields.gestation && (
                    <div
                      onMouseEnter={() => setActiveHighlightQuote(record.fields.gestation?.quote || null)}
                      onClick={() => setActiveHighlightQuote(record.fields.gestation?.quote || null)}
                      style={{
                        padding: '6px 10px',
                        backgroundColor: 'var(--bg-card-alt)',
                        borderRadius: 4,
                        border: '1px solid var(--border-rule)',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block' }}>{t.gestation}</span>
                      <strong style={{ fontSize: '0.95rem' }}>{record.fields.gestation.value.raw}</strong>
                    </div>
                  )}

                  {record.fields.age && (
                    <div
                      onMouseEnter={() => setActiveHighlightQuote(record.fields.age?.quote || null)}
                      onClick={() => setActiveHighlightQuote(record.fields.age?.quote || null)}
                      style={{
                        padding: '6px 10px',
                        backgroundColor: 'var(--bg-card-alt)',
                        borderRadius: 4,
                        border: '1px solid var(--border-rule)',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block' }}>{t.age}</span>
                      <strong style={{ fontSize: '0.95rem' }}>{record.fields.age.value.raw}</strong>
                    </div>
                  )}
                </div>

                {/* Symptoms */}
                {record.fields.symptoms.length > 0 && (
                  <div style={{ marginBottom: 10 }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{t.symptoms} </span>
                    {record.fields.symptoms.map((s, idx) => (
                      <span
                        key={idx}
                        onMouseEnter={() => setActiveHighlightQuote(s.quote)}
                        onClick={() => setActiveHighlightQuote(s.quote)}
                        style={{
                          display: 'inline-block',
                          backgroundColor: 'var(--bg-card-alt)',
                          border: '1px solid var(--border-rule)',
                          borderRadius: 3,
                          padding: '2px 8px',
                          marginRight: 6,
                          fontSize: '0.85rem',
                          cursor: 'pointer'
                        }}
                      >
                        {s.value}
                      </span>
                    ))}
                  </div>
                )}

                {/* MoHFW Danger Signs Flagging */}
                {record.dangerFlags.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <strong style={{ color: '#DC2626', fontSize: '0.9rem', display: 'block', marginBottom: 4 }}>
                      🚨 {t.dangerSigns}
                    </strong>
                    {record.dangerFlags.map((flag, idx) => (
                      <div
                        key={idx}
                        style={{
                          backgroundColor: '#FEF2F2',
                          border: '1px solid #DC2626',
                          borderRadius: 4,
                          padding: '8px 12px',
                          marginBottom: 6,
                          fontSize: '0.85rem'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 700, color: '#B91C1C' }}>{flag.title}</span>
                          <a
                            href={flag.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '0.75rem', color: '#B91C1C', textDecoration: 'underline' }}
                          >
                            MoHFW Guidelines ↗
                          </a>
                        </div>
                        <p style={{ marginTop: 4, color: 'var(--text-ink)' }}>{flag.guidance}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Spoken / Typed Correction Section */}
                <div style={{ borderTop: '1px dashed var(--border-khata)', paddingTop: 10, marginTop: 10 }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: 4 }}>
                    ✍️ {t.correctVoiceOrText}
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      value={correctionInputs[record.id] || ''}
                      onChange={(e) => setCorrectionInputs({ ...correctionInputs, [record.id]: e.target.value })}
                      placeholder={t.correctPlaceholder}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        border: '1.5px solid var(--border-khata)',
                        borderRadius: 4,
                        fontSize: '0.9rem'
                      }}
                    />
                    <button
                      onClick={() => handleApplyCorrection(record.id)}
                      disabled={processingRecordId === record.id || !correctionInputs[record.id]?.trim()}
                      className="btn-secondary"
                      style={{ padding: '6px 12px', minHeight: 36, fontSize: '0.85rem' }}
                    >
                      {t.applyCorrection}
                    </button>
                    {record.corrections.length > 0 && (
                      <button
                        onClick={() => handleUndo(record.id)}
                        disabled={processingRecordId === record.id}
                        className="btn-secondary"
                        style={{ padding: '6px 10px', minHeight: 36, fontSize: '0.85rem' }}
                        title={t.undoCorrection}
                      >
                        ↩️ Undo
                      </button>
                    )}
                  </div>
                </div>

                {/* Confirm Action Button */}
                <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    onClick={() => handleConfirm(record.id)}
                    disabled={isConfirmed || blockingIssues.length > 0 || processingRecordId === record.id}
                    className="btn-primary"
                    style={{
                      backgroundColor: isConfirmed ? 'var(--success-green)' : 'var(--vermilion)',
                      opacity: (isConfirmed || blockingIssues.length > 0) ? 0.7 : 1
                    }}
                  >
                    {isConfirmed ? `✓ ${t.confirmedBadge}` : `✔️ ${t.confirmRecord}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
