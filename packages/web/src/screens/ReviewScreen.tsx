import React, { useState, useEffect } from 'react';
import { Language, translations } from '../i18n';
import { getRoleTemplateConfig, ROLE_TEMPLATES, RoleTemplateId, setRoleTemplateConfig } from '../preferences';
import {
  acknowledgeDangerFlag,
  applyRecordCorrection,
  confirmRecordApi,
  ContinuityResult,
  getRecordContinuity,
  getRecordHistory,
  patchRecord,
  RecordHistoryEntry,
  undoRecordCorrection
} from '../api';
import {
  speakSentenceQueue,
  stopQueuedSpeech,
  unlockBrowserAudio
} from '../ttsPlayer';
import {
  BeneficiaryRecord,
  BeneficiaryType,
  classifyRecordFieldIntegrity,
  FieldIntegrityEntry,
  FieldIntegrityStatus,
  formatFriendlyIssue,
  formatRecordForReadback,
  Reconciliation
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
  Clock,
  History
} from 'lucide-react';

interface ReviewScreenProps {
  lang: Language;
  transcript: string;
  records: BeneficiaryRecord[];
  reconciliation?: Reconciliation | null;
  onRecordsUpdated: (updated: BeneficiaryRecord[]) => void;
  onGoToDashboard: () => void;
  onAskAssistant?: () => void;
}

const INTEGRITY_BADGE_CLASS: Record<FieldIntegrityStatus, string> = {
  Explicit: 'badge-success',
  'Human-confirmed': 'badge-info',
  Uncertain: 'badge-warning',
  Missing: 'badge-warning',
  Conflicting: 'badge-danger'
};

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  lang,
  transcript,
  records,
  reconciliation,
  onRecordsUpdated,
  onGoToDashboard,
  onAskAssistant
}) => {
  const t = translations[lang] || translations.hi;

  const [activeHighlightQuote, setActiveHighlightQuote] = useState<string | null>(null);
  const [tappedEvidence, setTappedEvidence] = useState<{ recordId: string; entry: FieldIntegrityEntry } | null>(null);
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
  const [continuityMap, setContinuityMap] = useState<Record<string, ContinuityResult>>({});
  const [roleTemplate, setRoleTemplate] = useState<RoleTemplateId>(() => getRoleTemplateConfig());
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<Record<string, RecordHistoryEntry[]>>({});
  const [stampedRecordId, setStampedRecordId] = useState<{ id: string; label: string } | null>(null);
  const stampTimeoutRef = React.useRef<any>(null);

  const triggerStamp = (id: string, label: string) => {
    setStampedRecordId({ id, label });
    try {
      const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!reduced && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(18);
      }
    } catch {
      // Haptics unsupported
    }
    if (stampTimeoutRef.current) clearTimeout(stampTimeoutRef.current);
    stampTimeoutRef.current = setTimeout(() => setStampedRecordId(null), 2800);
  };

  const handleToggleHistory = async (recordId: string) => {
    if (openHistoryId === recordId) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(recordId);
    const res = await getRecordHistory(recordId).catch(() => ({ recordId, appendOnly: true, history: [] }));
    setHistoryMap((prev) => ({ ...prev, [recordId]: res.history }));
  };

  useEffect(() => {
    let active = true;
    const named = records.filter((r) => r.fields.name?.value);
    Promise.all(
      named.map(async (r) => [r.id, await getRecordContinuity(r.id)] as const)
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, ContinuityResult> = {};
      for (const [id, data] of pairs) next[id] = data;
      setContinuityMap(next);
    }).catch(() => {});
    return () => { active = false; };
  }, [records]);

  const sortedRecords = [...records].sort((a, b) => {
    const aBlocking = a.issues.some((i) => i.severity === 'blocking');
    const bBlocking = b.issues.some((i) => i.severity === 'blocking');
    if (aBlocking && !bBlocking) return -1;
    if (!aBlocking && bBlocking) return 1;
    return 0;
  });

  const handleReadBack = async (record: BeneficiaryRecord) => {
    setErrorMessage(null);
    if (readingRecordId === record.id) {
      stopQueuedSpeech();
      setReadingRecordId(null);
      return;
    }
    unlockBrowserAudio();
    const text = formatRecordForReadback(record, lang);
    const map: Record<Language, string> = { hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', en: 'en-IN' };
    const bcp47 = map[lang] || 'hi-IN';
    await speakSentenceQueue(text, {
      languageCode: bcp47,
      pace: 0.95,
      onNotice: (notice) => setStatusMessage(notice),
      onPlayingChange: (playing) => setReadingRecordId(playing ? record.id : null)
    });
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
      triggerStamp(recordId, 'SAVED');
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
      triggerStamp(recordId, 'SAVED');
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
      triggerStamp(recordId, 'CONFIRMED');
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
        <div className="badge badge-danger gentle-shake-error" style={{ width: '100%', padding: '10px 14px', borderRadius: 8, marginBottom: 16, justifyContent: 'flex-start', whiteSpace: 'normal' }}>
          <AlertTriangle size={16} />
          <span>{errorMessage}</span>
        </div>
      )}

      {reconciliation && (
        <div className="glass-panel" style={{ padding: '12px 16px', marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: '0.86rem' }}>
            <strong>Fieldwork Reconciliation:</strong>
            {reconciliation.visitsMentioned !== undefined && (
              <span className="badge badge-neutral">Mentioned: {reconciliation.visitsMentioned}</span>
            )}
            <span className="badge badge-info">Records: {reconciliation.recordsFound}</span>
            <span className="badge badge-success">Confirmed: {reconciliation.recordsConfirmed}</span>
            {(reconciliation.unresolvedVisitsCount ?? 0) > 0 && (
              <span className="badge badge-warning">Unresolved visits: {reconciliation.unresolvedVisitsCount}</span>
            )}
            {(reconciliation.duplicateRecordIds?.length ?? 0) > 0 && (
              <span className="badge badge-warning">Possible duplicates: {reconciliation.duplicateRecordIds!.length}</span>
            )}
            {(reconciliation.contradictions?.length ?? 0) > 0 && (
              <span className="badge badge-danger">Contradictions: {reconciliation.contradictions!.length}</span>
            )}
          </div>
          {reconciliation.warning && (
            <span style={{ fontSize: '0.82rem', color: 'var(--color-warning-text)', fontWeight: 600 }}>
              {reconciliation.warning}
            </span>
          )}
        </div>
      )}

      {/* Config-driven Role Template Selector (Feature 12) */}
      <div className="glass-panel" data-testid="role-template-strip" style={{ padding: '10px 14px', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.84rem' }}>Role Field Template:</strong>
          {(['ASHA', 'ANM', 'Anganwadi'] as RoleTemplateId[]).map((rid) => (
            <button
              key={rid}
              type="button"
              data-testid={`role-template-${rid}`}
              aria-pressed={roleTemplate === rid}
              onClick={() => setRoleTemplate(setRoleTemplateConfig(rid))}
              className={roleTemplate === rid ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 36, padding: '4px 12px', fontSize: '0.8rem' }}
            >
              {rid}
            </button>
          ))}
        </div>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          {ROLE_TEMPLATES[roleTemplate].title}: {ROLE_TEMPLATES[roleTemplate].trackedFields.map((f) => f.label).join(' · ')}
        </span>
      </div>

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
                  className="khata-card stagger-enter"
                  style={{
                    borderTopColor: isConfirmed ? 'var(--color-success)' : blockingIssues.length > 0 ? 'var(--color-warning)' : 'var(--brand-blue)',
                    ['--stagger-idx' as any]: idx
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
                        {stampedRecordId?.id === record.id && (
                          <span data-testid="ink-stamp-saved" className="ink-stamp-seal">{stampedRecordId.label}</span>
                        )}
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
                      <button
                        type="button"
                        data-testid="record-history-btn"
                        onClick={() => handleToggleHistory(record.id)}
                        className="btn-secondary"
                        style={{ minHeight: 36, padding: '6px 12px', fontSize: '0.82rem' }}
                      >
                        <History size={14} />
                        History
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
                    /* Explainable Evidence & Integrity Panel */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                      <div className="grid-3" style={{ gap: 10 }}>
                        {classifyRecordFieldIntegrity(record).map((entry) => {
                          const hasQuote = Boolean(entry.quote && entry.status !== 'Missing');
                          const isTapped = tappedEvidence?.recordId === record.id && tappedEvidence.entry.field === entry.field;
                          return (
                            <button
                              type="button"
                              key={entry.field}
                              data-testid="evidence-field-btn"
                              aria-expanded={isTapped}
                              aria-label={`${entry.label}: ${entry.valueDisplay}. Status ${entry.status}. Tap to inspect transcript evidence.`}
                              onClick={() => {
                                if (isTapped) {
                                  setTappedEvidence(null);
                                  setActiveHighlightQuote(null);
                                } else {
                                  setTappedEvidence({ recordId: record.id, entry });
                                  setActiveHighlightQuote(hasQuote && entry.quote ? entry.quote : null);
                                }
                              }}
                              title={entry.reason || (hasQuote ? 'Tap to view exact transcript words' : 'Tap to check evidence status')}
                              style={{
                                minHeight: 44,
                                width: '100%',
                                textAlign: 'left',
                                font: 'inherit',
                                color: 'inherit',
                                padding: '10px 12px',
                                borderRadius: 8,
                                backgroundColor: isTapped ? 'var(--color-info-bg)' : 'var(--bg-subtle)',
                                cursor: 'pointer',
                                border: isTapped
                                  ? '1.5px solid var(--accent-blue)'
                                  : entry.confirmationRequired
                                    ? '1px solid var(--color-warning-border)'
                                    : '1px solid var(--border-subtle)'
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{entry.label}</span>
                                <span className={`badge ${INTEGRITY_BADGE_CLASS[entry.status]}`} style={{ fontSize: '0.66rem', padding: '1px 6px' }}>
                                  {entry.status}
                                </span>
                              </div>
                              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{entry.valueDisplay}</div>
                              {hasQuote && entry.quote ? (
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 3 }}>
                                  “{entry.quote}”
                                  {entry.offsets && entry.offsets[1] > entry.offsets[0]
                                    ? ` [${entry.offsets[0]}..${entry.offsets[1]}]`
                                    : ''}
                                </div>
                              ) : (
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 3, fontStyle: 'italic' }}>
                                  Tap to check evidence
                                </div>
                              )}
                              {entry.confirmationRequired && (
                                <div style={{ fontSize: '0.68rem', color: 'var(--color-warning-text)', fontWeight: 600, marginTop: 2 }}>
                                  Confirmation required
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {tappedEvidence && tappedEvidence.recordId === record.id && (() => {
                        const ev = tappedEvidence.entry;
                        const hasQuote = Boolean(ev.quote && ev.status !== 'Missing');
                        const verbatimSegment =
                          hasQuote && ev.offsets && ev.offsets[1] > ev.offsets[0] && ev.offsets[1] <= record.segmentTranscript.length
                            ? record.segmentTranscript.slice(ev.offsets[0], ev.offsets[1])
                            : ev.quote;
                        return (
                          <div
                            data-testid="evidence-tap-drawer"
                            role="region"
                            aria-label={`Transcript evidence for ${ev.label}`}
                            style={{
                              padding: '12px 14px',
                              borderRadius: 10,
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--border-strong)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <strong style={{ fontSize: '0.86rem' }}>{ev.label}: {ev.valueDisplay}</strong>
                                <span className={`badge ${INTEGRITY_BADGE_CLASS[ev.status]}`}>{ev.status}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setTappedEvidence(null);
                                  setActiveHighlightQuote(null);
                                }}
                                className="btn-ghost"
                                style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}
                              >
                                Close
                              </button>
                            </div>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                              {hasQuote && verbatimSegment ? (
                                <>
                                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Transcript segment: </span>
                                  “{verbatimSegment}”
                                  {ev.offsets && ev.offsets[1] > ev.offsets[0] ? ` (chars ${ev.offsets[0]}–${ev.offsets[1]})` : ''}
                                </>
                              ) : (
                                <span style={{ color: 'var(--color-warning-text)', fontWeight: 600 }}>
                                  No supporting words found in transcript
                                </span>
                              )}
                            </div>
                            {ev.reason && (
                              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                {ev.reason}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Continuity Panel (prior confirmed visits & outstanding follow-ups — reference only) */}
                  {continuityMap[record.id] &&
                    (continuityMap[record.id].priorConfirmedVisits.length > 0 ||
                      continuityMap[record.id].outstandingFollowUps.length > 0) && (
                    <div style={{ padding: '10px 12px', borderRadius: 10, backgroundColor: 'var(--color-info-bg)', border: '1px solid var(--color-info-border)', marginBottom: 14, fontSize: '0.82rem' }}>
                      <div style={{ fontWeight: 700, color: 'var(--color-info-text)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <History size={14} /> Prior Confirmed Continuity (Reference only — updates require worker confirmation)
                      </div>
                      {continuityMap[record.id].priorConfirmedVisits.map((pv) => (
                        <div key={pv.recordId} style={{ color: 'var(--text-secondary)' }}>
                          • Confirmed visit ({pv.confirmedAt ? new Date(pv.confirmedAt).toLocaleDateString() : 'prior'}): {pv.visitPurpose || pv.beneficiaryType || 'Visit'}{pv.detail ? ` · ${pv.detail}` : ''}{pv.place ? ` · ${pv.place}` : ''} [Source: <code>{pv.recordId}</code>]
                        </div>
                      ))}
                      {continuityMap[record.id].outstandingFollowUps.map((fu) => (
                        <div key={fu.id} style={{ color: 'var(--text-secondary)' }}>
                          • Open follow-up: {fu.note} ({fu.dueText}) [Source: <code>{fu.recordId}</code>]
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Danger Flags */}
                  {record.dangerFlags.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                      {record.dangerFlags.map((flag) => (
                        <div
                          key={flag.id}
                          data-testid="danger-flag-card"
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
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                              Administrative checklist reminder only — not a medical diagnosis; worker &amp; ANM review required.
                            </div>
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

                  {openHistoryId === record.id && (
                    <div
                      data-testid="record-history-drawer"
                      style={{
                        marginTop: 12,
                        padding: '10px 12px',
                        borderRadius: 10,
                        backgroundColor: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.8rem'
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <History size={14} /> Append-Only Record Audit History
                      </div>
                      {(historyMap[record.id] || []).length === 0 ? (
                        <div className="text-muted">Loading history...</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {(historyMap[record.id] || []).map((h, hi) => (
                            <div key={hi} style={{ color: 'var(--text-secondary)' }}>
                              <strong>[{new Date(h.when).toLocaleTimeString()}]</strong> <code>{h.what}</code> by <em>{h.who}</em> — {h.detail}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
