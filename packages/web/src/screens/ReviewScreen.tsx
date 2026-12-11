import React, { useState } from 'react';
import { Language, translations } from '../i18n';
import {
  acknowledgeDangerFlag,
  applyRecordCorrection,
  confirmRecordApi,
  patchRecord,
  synthesizeSpeech,
  undoRecordCorrection
} from '../api';
import {
  BeneficiaryRecord,
  BeneficiaryType,
  formatFriendlyIssue,
  formatRecordForReadback
} from '@bolbahi/core';
import {
  Volume2,
  RotateCcw,
  Check,
  AlertOctagon,
  ExternalLink,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Edit3,
  Save,
  Clock
} from 'lucide-react';

interface ReviewScreenProps {
  lang: Language;
  transcript: string;
  records: BeneficiaryRecord[];
  onRecordsUpdated: (updated: BeneficiaryRecord[]) => void;
  onGoToDashboard: () => void;
  onAskAssistant?: () => void;
}

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  lang,
  transcript,
  records,
  onRecordsUpdated,
  onGoToDashboard,
  onAskAssistant
}) => {
  const t = translations[lang] || translations.hi;

  const [activeHighlightQuote, setActiveHighlightQuote] = useState<string | null>(null);
  const [readingRecordId, setReadingRecordId] = useState<string | null>(null);
  const [correctionInputs, setCorrectionInputs] = useState<Record<string, string>>({});
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    beneficiaryType: BeneficiaryType | '';
    place: string;
    followUpText: string;
    gestationValue: string;
    gestationUnit: 'months' | 'weeks';
    ageValue: string;
    ageUnit: 'days' | 'weeks' | 'months' | 'years';
  }>({ name: '', beneficiaryType: '', place: '', followUpText: '', gestationValue: '', gestationUnit: 'months', ageValue: '', ageUnit: 'days' });
  const [processingRecordId, setProcessingRecordId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sortedRecords = [...records].sort((a, b) => {
    const aBlocking = a.issues.some((i) => i.severity === 'blocking');
    const bBlocking = b.issues.some((i) => i.severity === 'blocking');
    if (aBlocking && !bBlocking) return -1;
    if (!aBlocking && bBlocking) return 1;
    return 0;
  });

  const handleReadBack = async (record: BeneficiaryRecord) => {
    setErrorMessage(null);
    setReadingRecordId(record.id);
    const text = formatRecordForReadback(record, lang);
    const map: Record<Language, string> = { hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', en: 'en-IN' };
    const bcp47 = map[lang] || 'hi-IN';

    try {
      const ttsRes = await synthesizeSpeech(text, bcp47, 1.0);
      if (ttsRes.provider === 'sarvam' && ttsRes.audioBase64) {
        const audio = new Audio(`data:${ttsRes.mimeType || 'audio/wav'};base64,${ttsRes.audioBase64}`);
        audio.onended = () => setReadingRecordId(null);
        audio.onerror = () => setReadingRecordId(null);
        await audio.play();
        return;
      }
    } catch {
      // Fallback to browser SpeechSynthesis below
    }

    if (!('speechSynthesis' in window)) {
      setReadingRecordId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = bcp47;
    utterance.rate = 0.92;
    utterance.onend = () => setReadingRecordId(null);
    utterance.onerror = () => setReadingRecordId(null);
    window.speechSynthesis.speak(utterance);
  };

  const startEdit = (record: BeneficiaryRecord) => {
    setErrorMessage(null);
    setEditingRecordId(record.id);
    setEditForm({
      name: record.fields.name?.value || '',
      beneficiaryType: record.fields.beneficiaryType?.value || '',
      place: record.fields.place?.value || '',
      followUpText: record.fields.followUp?.value.text || '',
      gestationValue: record.fields.gestation ? String(record.fields.gestation.value.value) : '',
      gestationUnit: record.fields.gestation?.value.unit || 'months',
      ageValue: record.fields.age ? String(record.fields.age.value.value) : '',
      ageUnit: record.fields.age?.value.unit || 'days'
    });
  };

  const handleSavePartial = async (recordId: string) => {
    setProcessingRecordId(recordId);
    setErrorMessage(null);
    try {
      const gNum = Number(editForm.gestationValue);
      const aNum = Number(editForm.ageValue);
      const res = await patchRecord(recordId, {
        name: editForm.name,
        beneficiaryType: editForm.beneficiaryType || undefined,
        place: editForm.place,
        gestation: editForm.gestationValue && gNum > 0
          ? { value: gNum, unit: editForm.gestationUnit, raw: `${gNum} ${editForm.gestationUnit}` }
          : undefined,
        age: editForm.ageValue && aNum > 0
          ? { value: aNum, unit: editForm.ageUnit, raw: `${aNum} ${editForm.ageUnit}` }
          : undefined,
        followUp: editForm.followUpText ? { text: editForm.followUpText } : undefined
      });
      onRecordsUpdated(records.map((r) => (r.id === recordId ? res.record : r)));
      setEditingRecordId(null);
      setStatusMessage('Partial changes saved safely. Original transcript preserved.');
    } catch (err: any) {
      setErrorMessage('Failed to save partial edits: ' + err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  const handleApplyCorrection = async (recordId: string) => {
    const text = (correctionInputs[recordId] || '').trim();
    if (!text) return;
    setProcessingRecordId(recordId);
    setErrorMessage(null);
    try {
      const res = await applyRecordCorrection(recordId, text, 'text');
      onRecordsUpdated(records.map((r) => (r.id === recordId ? res.record : r)));
      setCorrectionInputs((prev) => ({ ...prev, [recordId]: '' }));
      setStatusMessage('Correction applied and audit history updated.');
    } catch (err: any) {
      setErrorMessage('Failed to apply correction: ' + err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  const handleUndo = async (recordId: string) => {
    setProcessingRecordId(recordId);
    setErrorMessage(null);
    try {
      const res = await undoRecordCorrection(recordId);
      onRecordsUpdated(records.map((r) => (r.id === recordId ? res.record : r)));
      setStatusMessage('Reverted last correction.');
    } catch (err: any) {
      setErrorMessage('Undo failed: ' + err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  const handleConfirm = async (recordId: string) => {
    setProcessingRecordId(recordId);
    setErrorMessage(null);
    try {
      const res = await confirmRecordApi(recordId);
      if (!res.success) {
        setErrorMessage(res.error?.blockingReasons?.join(' | ') || 'Record still has missing required details.');
        if (res.record?.id) {
          onRecordsUpdated(records.map((r) => (r.id === recordId ? res.record : r)));
        }
        return;
      }
      onRecordsUpdated(records.map((r) => (r.id === recordId ? res.record : r)));
      setStatusMessage('Record officially confirmed!');
    } catch (err: any) {
      setErrorMessage('Confirmation failed: ' + err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  const handleAcknowledgeFlag = async (flagId: string) => {
    setErrorMessage(null);
    try {
      const res = await acknowledgeDangerFlag(flagId);
      onRecordsUpdated(records.map((r) => (r.id === res.record.id ? res.record : r)));
      setStatusMessage('Danger flag acknowledged (ANM informed).');
    } catch (err: any) {
      setErrorMessage('Failed to acknowledge flag: ' + err.message);
    }
  };

  const renderHighlightedTranscript = () => {
    if (!transcript) return null;
    if (!activeHighlightQuote || !transcript.includes(activeHighlightQuote)) {
      return <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, color: 'var(--text-primary)', fontSize: '0.94rem' }}>{transcript}</p>;
    }
    const idx = transcript.indexOf(activeHighlightQuote);
    return (
      <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, color: 'var(--text-primary)', fontSize: '0.94rem' }}>
        {transcript.slice(0, idx)}
        <mark className="highlight-quote">{activeHighlightQuote}</mark>
        {transcript.slice(idx + activeHighlightQuote.length)}
      </p>
    );
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 style={{ fontSize: '1.7rem', fontWeight: 800 }}>{t.reviewTitle}</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', marginTop: 4 }}>
            {t.reviewSubtitle}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {onAskAssistant && (
            <button onClick={onAskAssistant} className="btn-secondary">
              Return Later / Speak More
            </button>
          )}
          <button onClick={onGoToDashboard} className="btn-blue">
            <span>View Aaj Ka Hisaab</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="badge badge-success" style={{ width: '100%', padding: '10px 14px', borderRadius: 8, marginBottom: 16, justifyContent: 'flex-start' }}>
          <CheckCircle2 size={16} />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="badge badge-danger" style={{ width: '100%', padding: '10px 14px', borderRadius: 8, marginBottom: 16, justifyContent: 'flex-start', whiteSpace: 'normal' }}>
          <AlertTriangle size={16} />
          <span>{errorMessage}</span>
        </div>
      )}

      {records.length === 0 ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: 48 }}>
          <Clock size={36} color="var(--text-muted)" style={{ marginBottom: 12 }} />
          <h3>{t.noRecords}</h3>
          <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
            Start a voice debrief in Speak, or open Register to edit any previously saved partial record.
          </p>
        </div>
      ) : (
        <div className="split-pane" style={{ display: 'flex', gap: 22, alignItems: 'flex-start' }}>
          {/* Left: Evidence Transcript */}
          <div className="surface-card" style={{ flex: 0.85, minWidth: 260, position: 'sticky', top: 110 }}>
            <h3 style={{ fontSize: '1rem', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={16} color="var(--brand-blue)" />
              Original Source Transcript
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
              Click any extracted field to highlight its exact supporting words.
            </p>
            {renderHighlightedTranscript()}
          </div>

          {/* Right: Records List */}
          <div style={{ flex: 1.4, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>
            {sortedRecords.map((record, idx) => {
              const blockingIssues = record.issues.filter((i) => i.severity === 'blocking');
              const warningIssues = record.issues.filter((i) => i.severity === 'warning');
              const isConfirmed = record.status === 'confirmed';
              const isEditing = editingRecordId === record.id;

              return (
                <div
                  key={record.id}
                  className="khata-card"
                  style={{
                    borderTopColor: isConfirmed ? 'var(--color-success)' : blockingIssues.length > 0 ? 'var(--color-warning)' : 'var(--brand-blue)'
                  }}
                >
                  {/* Card Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                          {record.fields.name?.value || `Visit Entry #${idx + 1}`}
                        </span>
                        <span className={`badge ${isConfirmed ? 'badge-success' : blockingIssues.length > 0 ? 'badge-warning' : 'badge-info'}`}>
                          {record.status.replace(/_/g, ' ').toUpperCase()}
                        </span>
                      </div>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        “{record.segmentTranscript}”
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => handleReadBack(record)} className="btn-secondary" style={{ minHeight: 36, padding: '6px 12px', fontSize: '0.82rem' }}>
                        <Volume2 size={14} />
                        {readingRecordId === record.id ? t.readingBack : t.readBack}
                      </button>
                      <button onClick={() => (isEditing ? setEditingRecordId(null) : startEdit(record))} className="btn-secondary" style={{ minHeight: 36, padding: '6px 12px', fontSize: '0.82rem' }}>
                        <Edit3 size={14} />
                        {isEditing ? 'Cancel' : 'Edit'}
                      </button>
                    </div>
                  </div>

                  {/* Missing / Friendly Issues Banner */}
                  {(blockingIssues.length > 0 || warningIssues.length > 0) && (
                    <div style={{ backgroundColor: 'var(--color-warning-bg)', border: '1px solid var(--color-warning-border)', borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--color-warning-text)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={15} />
                        Missing or Unclear Information
                      </div>
                      <ul style={{ paddingLeft: 18, margin: 0, fontSize: '0.85rem', color: 'var(--color-warning-text)' }}>
                        {blockingIssues.map((iss, i) => (
                          <li key={i} style={{ marginBottom: 3 }}>{formatFriendlyIssue(iss)}</li>
                        ))}
                        {warningIssues.map((iss, i) => (
                          <li key={`w_${i}`} style={{ marginBottom: 3 }}>{formatFriendlyIssue(iss)}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Inline Partial Edit Form */}
                  {isEditing ? (
                    <div style={{ backgroundColor: 'var(--bg-subtle)', padding: 14, borderRadius: 10, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>Beneficiary Name</label>
                          <input type="text" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder="Enter name" />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>Beneficiary Type</label>
                          <select value={editForm.beneficiaryType} onChange={(e) => setEditForm({ ...editForm, beneficiaryType: e.target.value as BeneficiaryType })}>
                            <option value="">Select type...</option>
                            <option value="pregnant_woman">Pregnant Woman</option>
                            <option value="newborn">Newborn</option>
                            <option value="child">Child</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>Location / Village</label>
                          <input type="text" value={editForm.place} onChange={(e) => setEditForm({ ...editForm, place: e.target.value })} placeholder="e.g. Kalyanpur" />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>Follow-up Note</label>
                          <input type="text" value={editForm.followUpText} onChange={(e) => setEditForm({ ...editForm, followUpText: e.target.value })} placeholder="e.g. Visit next week" />
                        </div>
                      </div>
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>Gestation (Pregnant Woman)</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input type="number" min={1} max={44} value={editForm.gestationValue} onChange={(e) => setEditForm({ ...editForm, gestationValue: e.target.value })} placeholder="e.g. 7" style={{ flex: 1 }} />
                            <select value={editForm.gestationUnit} onChange={(e) => setEditForm({ ...editForm, gestationUnit: e.target.value as 'months' | 'weeks' })} style={{ width: 'auto' }}>
                              <option value="months">months</option>
                              <option value="weeks">weeks</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>Age (Newborn / Child)</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input type="number" min={1} max={180} value={editForm.ageValue} onChange={(e) => setEditForm({ ...editForm, ageValue: e.target.value })} placeholder="e.g. 14" style={{ flex: 1 }} />
                            <select value={editForm.ageUnit} onChange={(e) => setEditForm({ ...editForm, ageUnit: e.target.value as any })} style={{ width: 'auto' }}>
                              <option value="days">days</option>
                              <option value="weeks">weeks</option>
                              <option value="months">months</option>
                              <option value="years">years</option>
                            </select>
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button onClick={() => handleSavePartial(record.id)} disabled={processingRecordId === record.id} className="btn-blue" style={{ minHeight: 38 }}>
                          <Save size={15} /> Save Partially
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Structured Fields Grid */
                    <div className="grid-3" style={{ gap: 10, marginBottom: 14 }}>
                      <div
                        onClick={() => record.fields.name?.quote && setActiveHighlightQuote(record.fields.name.quote)}
                        style={{ padding: '10px 12px', borderRadius: 8, backgroundColor: 'var(--bg-subtle)', cursor: 'pointer' }}
                      >
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t.beneficiaryName}</div>
                        <div style={{ fontWeight: 600 }}>{record.fields.name?.value || 'Not added yet'}</div>
                      </div>
                      <div style={{ padding: '10px 12px', borderRadius: 8, backgroundColor: 'var(--bg-subtle)' }}>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t.type}</div>
                        <div style={{ fontWeight: 600 }}>{record.fields.beneficiaryType?.value?.replace('_', ' ') || 'Not added yet'}</div>
                      </div>
                      <div style={{ padding: '10px 12px', borderRadius: 8, backgroundColor: 'var(--bg-subtle)' }}>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {record.fields.gestation ? t.gestation : t.age}
                        </div>
                        <div style={{ fontWeight: 600 }}>
                          {record.fields.gestation?.value.raw || record.fields.age?.value.raw || 'Not added yet'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Danger Flags */}
                  {record.dangerFlags.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                      {record.dangerFlags.map((flag) => (
                        <div
                          key={flag.id}
                          style={{
                            padding: '10px 14px',
                            borderRadius: 8,
                            backgroundColor: flag.acknowledged ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                            border: `1px solid ${flag.acknowledged ? 'var(--color-success-border)' : 'var(--color-danger-border)'}`,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 10
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <AlertOctagon size={15} /> {flag.title}
                            </div>
                            <div style={{ fontSize: '0.8rem', marginTop: 2 }}>{flag.guidance}</div>
                            <a href={flag.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.76rem', color: 'var(--brand-blue)', display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
                              Official MoHFW Source <ExternalLink size={11} />
                            </a>
                          </div>
                          {!flag.acknowledged ? (
                            <button onClick={() => handleAcknowledgeFlag(flag.id)} className="btn-primary" style={{ minHeight: 36, padding: '6px 12px', fontSize: '0.8rem' }}>
                              {t.anmInformedBtn}
                            </button>
                          ) : (
                            <span className="badge badge-success">{t.anmInformedDone}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Natural Correction & Confirm Bar */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid var(--border-rule)', paddingTop: 12 }}>
                    <input
                      type="text"
                      value={correctionInputs[record.id] || ''}
                      onChange={(e) => setCorrectionInputs((prev) => ({ ...prev, [record.id]: e.target.value }))}
                      onKeyDown={(e) => e.key === 'Enter' && handleApplyCorrection(record.id)}
                      placeholder={t.correctPlaceholder}
                      style={{ flex: 1, minWidth: 200 }}
                    />
                    <button onClick={() => handleApplyCorrection(record.id)} className="btn-secondary" style={{ minHeight: 40 }}>
                      {t.applyCorrection}
                    </button>
                    {record.corrections.length > 0 && (
                      <button onClick={() => handleUndo(record.id)} className="btn-ghost" title={t.undoCorrection}>
                        <RotateCcw size={15} />
                      </button>
                    )}
                    {!isConfirmed && (
                      <button
                        onClick={() => handleConfirm(record.id)}
                        disabled={processingRecordId === record.id}
                        className="btn-primary"
                        style={{ minHeight: 40 }}
                      >
                        <Check size={16} />
                        {t.confirmRecord}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
