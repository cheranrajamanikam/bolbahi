import React, { useState, useEffect } from 'react';
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  getLocalizedBeneficiaryTypeLabel,
  getLocalizedCertaintyLabel,
  getLocalizedFieldLabel,
  getLocalizedIssueMessage,
  getLocalizedStatusLabel,
  getTranslation,
  Language,
  NATIVE_LANGUAGES
} from '../i18n';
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
  TranslatedRecordFields,
  translateRecordsApi,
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
  History,
  Languages,
  Loader2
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
  const t = getTranslation(lang);
  const targetLangNative = NATIVE_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || lang;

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
  const [showTranslated, setShowTranslated] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translatedCache, setTranslatedCache] = useState<Record<string, Record<string, TranslatedRecordFields>>>({});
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
    setShowTranslated(false);
  }, [lang]);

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

  const handleToggleTranslate = async () => {
    if (showTranslated) {
      setShowTranslated(false);
      return;
    }
    setErrorMessage(null);
    const ids = sortedRecords.slice(0, 30).map((r) => r.id);
    if (ids.length === 0) {
      setShowTranslated(true);
      return;
    }
    const existing = translatedCache[lang] || {};
    const missing = ids.filter((id) => !existing[id]);
    if (missing.length === 0) {
      setShowTranslated(true);
      return;
    }
    setTranslating(true);
    try {
      const res = await translateRecordsApi(missing, lang);
      setTranslatedCache((prev) => ({
        ...prev,
        [lang]: { ...(prev[lang] || {}), ...res.translations }
      }));
      setShowTranslated(true);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Translation failed');
    } finally {
      setTranslating(false);
    }
  };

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
      triggerStamp(recordId, t.savedStamp);
      setStatusMessage(t.savedStamp);
    } catch (err: any) {
      setErrorMessage(err.message);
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
      triggerStamp(recordId, t.savedStamp);
      setStatusMessage(`${t.applyCorrection}: ${t.savedStamp}`);
    } catch (err: any) {
      setErrorMessage(err.message);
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
      setStatusMessage(t.undoCorrection);
    } catch (err: any) {
      setErrorMessage(err.message);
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
        setErrorMessage(res.error?.blockingReasons?.join(' | ') || t.blockingReasonTitle);
        if (res.record?.id) {
          onRecordsUpdated(records.map((r) => (r.id === recordId ? res.record : r)));
        }
        return;
      }
      onRecordsUpdated(records.map((r) => (r.id === recordId ? res.record : r)));
      triggerStamp(recordId, t.confirmedStamp);
      setStatusMessage(t.confirmedBadge);
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setProcessingRecordId(null);
    }
  };

  const handleAcknowledgeFlag = async (flagId: string) => {
    setErrorMessage(null);
    try {
      const res = await acknowledgeDangerFlag(flagId);
      onRecordsUpdated(records.map((r) => (r.id === res.record.id ? res.record : r)));
      setStatusMessage(t.anmInformedDone);
    } catch (err: any) {
      setErrorMessage(err.message);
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

  const translatedMap = showTranslated ? (translatedCache[lang] || {}) : {};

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
          {records.length > 0 && (
            <button
              type="button"
              data-testid="toggle-translate-records"
              onClick={handleToggleTranslate}
              disabled={translating}
              className={showTranslated ? 'btn-blue' : 'btn-secondary'}
              style={{ minHeight: 44 }}
            >
              {translating ? <Loader2 size={16} className="spin" /> : <Languages size={16} />}
              {translating
                ? t.translatingBtn
                : showTranslated
                  ? t.showOriginalBtn
                  : `${t.translateToBtnPrefix} ${targetLangNative}`}
            </button>
          )}
          {onAskAssistant && (
            <button onClick={onAskAssistant} className="btn-secondary">
              {t.returnLaterSpeakMore}
            </button>
          )}
          <button onClick={onGoToDashboard} className="btn-blue">
            <span>{t.viewAajKaHisaab}</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>

      {showTranslated && (
        <div
          data-testid="machine-translated-banner"
          className="badge badge-info"
          style={{ width: '100%', padding: '10px 14px', borderRadius: 10, marginBottom: 14, whiteSpace: 'normal' }}
        >
          <Languages size={15} />
          <span>{t.machineTranslatedBadge}</span>
        </div>
      )}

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
            <strong>{t.reconciliationLabel}</strong>
            {reconciliation.visitsMentioned !== undefined && (
              <span className="badge badge-neutral">{t.mentionedLabel} {formatLocalizedNumber(reconciliation.visitsMentioned, lang)}</span>
            )}
            <span className="badge badge-info">{t.recordsLabel} {formatLocalizedNumber(reconciliation.recordsFound, lang)}</span>
            <span className="badge badge-success">{t.confirmedLabel} {formatLocalizedNumber(reconciliation.recordsConfirmed, lang)}</span>
            {(reconciliation.unresolvedVisitsCount ?? 0) > 0 && (
              <span className="badge badge-warning">{t.unresolvedVisitsLabel} {formatLocalizedNumber(reconciliation.unresolvedVisitsCount!, lang)}</span>
            )}
            {(reconciliation.duplicateRecordIds?.length ?? 0) > 0 && (
              <span className="badge badge-warning">{t.possibleDupesLabel} {formatLocalizedNumber(reconciliation.duplicateRecordIds!.length, lang)}</span>
            )}
            {(reconciliation.contradictions?.length ?? 0) > 0 && (
              <span className="badge badge-danger">{t.contradictionsLabel} {formatLocalizedNumber(reconciliation.contradictions!.length, lang)}</span>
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
          <strong style={{ fontSize: '0.84rem' }}>{t.roleTemplateLabel}</strong>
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
              {rid === 'ASHA' ? t.roleAsha : rid === 'ANM' ? t.roleAnm : t.roleAnganwadi}
            </button>
          ))}
        </div>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          {ROLE_TEMPLATES[roleTemplate].trackedFields.map((f) => getLocalizedFieldLabel(f.key, lang, f.label)).join(' · ')}
        </span>
      </div>

      {records.length === 0 ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: 48 }}>
          <Clock size={36} color="var(--text-muted)" style={{ marginBottom: 12 }} />
          <h3>{t.noRecords}</h3>
          <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
            {t.reviewEmptyDesc}
          </p>
        </div>
      ) : (
        <div className="split-pane" style={{ display: 'flex', gap: 22, alignItems: 'flex-start' }}>
          {/* Left: Evidence Transcript */}
          <div className="surface-card" style={{ flex: 0.85, minWidth: 260, position: 'sticky', top: 110 }}>
            <h3 style={{ fontSize: '1rem', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={16} color="var(--brand-blue)" />
              {t.sourceTranscriptTitle}
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
              {t.sourceTranscriptHint}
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
              const tr = translatedMap[record.id];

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
                          {tr?.name || record.fields.name?.value || `${t.visitEntryPrefix} #${formatLocalizedNumber(idx + 1, lang)}`}
                        </span>
                        <span className={`badge ${isConfirmed ? 'badge-success' : blockingIssues.length > 0 ? 'badge-warning' : 'badge-info'}`}>
                          {getLocalizedStatusLabel(record.status, lang)}
                        </span>
                        {stampedRecordId?.id === record.id && (
                          <span data-testid="ink-stamp-saved" className="ink-stamp-seal">{stampedRecordId.label}</span>
                        )}
                      </div>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        “{tr?.segmentTranscript || record.segmentTranscript}”
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => handleReadBack(record)} className="btn-secondary" style={{ minHeight: 36, padding: '6px 12px', fontSize: '0.82rem' }}>
                        <Volume2 size={14} />
                        {readingRecordId === record.id ? t.readingBack : t.readBack}
                      </button>
                      <button onClick={() => (isEditing ? setEditingRecordId(null) : startEdit(record))} className="btn-secondary" style={{ minHeight: 36, padding: '6px 12px', fontSize: '0.82rem' }}>
                        <Edit3 size={14} />
                        {isEditing ? t.cancel : t.editBtn}
                      </button>
                      <button
                        type="button"
                        data-testid="record-history-btn"
                        onClick={() => handleToggleHistory(record.id)}
                        className="btn-secondary"
                        style={{ minHeight: 36, padding: '6px 12px', fontSize: '0.82rem' }}
                      >
                        <History size={14} />
                        {t.historyBtn}
                      </button>
                    </div>
                  </div>

                  {/* Missing / Friendly Issues Banner */}
                  {(blockingIssues.length > 0 || warningIssues.length > 0) && (
                    <div style={{ backgroundColor: 'var(--color-warning-bg)', border: '1px solid var(--color-warning-border)', borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--color-warning-text)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={15} />
                        {t.missingUnclearBanner}
                      </div>
                      <ul style={{ paddingLeft: 18, margin: 0, fontSize: '0.85rem', color: 'var(--color-warning-text)' }}>
                        {blockingIssues.map((iss, i) => (
                          <li key={i} style={{ marginBottom: 3 }}>{getLocalizedIssueMessage(iss.code, formatFriendlyIssue(iss), lang)}</li>
                        ))}
                        {warningIssues.map((iss, i) => (
                          <li key={`w_${i}`} style={{ marginBottom: 3 }}>{getLocalizedIssueMessage(iss.code, formatFriendlyIssue(iss), lang)}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Inline Partial Edit Form */}
                  {isEditing ? (
                    <div style={{ backgroundColor: 'var(--bg-subtle)', padding: 14, borderRadius: 10, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>{t.editNameLabel}</label>
                          <input type="text" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder={t.editNamePlaceholder} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>{t.editTypeLabel}</label>
                          <select value={editForm.beneficiaryType} onChange={(e) => setEditForm({ ...editForm, beneficiaryType: e.target.value as BeneficiaryType })}>
                            <option value="">{t.selectTypeOption}</option>
                            <option value="pregnant_woman">{t.typePregnantWoman}</option>
                            <option value="newborn">{t.typeNewborn}</option>
                            <option value="child">{t.typeChild}</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>{t.editLocationLabel}</label>
                          <input type="text" value={editForm.place} onChange={(e) => setEditForm({ ...editForm, place: e.target.value })} placeholder={t.editLocationPlaceholder} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>{t.editFollowUpLabel}</label>
                          <input type="text" value={editForm.followUpText} onChange={(e) => setEditForm({ ...editForm, followUpText: e.target.value })} placeholder={t.editFollowUpPlaceholder} />
                        </div>
                      </div>
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>{t.editGestationLabel}</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input type="number" min={1} max={44} value={editForm.gestationValue} onChange={(e) => setEditForm({ ...editForm, gestationValue: e.target.value })} placeholder="7" style={{ flex: 1 }} />
                            <select value={editForm.gestationUnit} onChange={(e) => setEditForm({ ...editForm, gestationUnit: e.target.value as 'months' | 'weeks' })} style={{ width: 'auto' }}>
                              <option value="months">{t.unitMonths}</option>
                              <option value="weeks">{t.unitWeeks}</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>{t.editAgeLabel}</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input type="number" min={1} max={180} value={editForm.ageValue} onChange={(e) => setEditForm({ ...editForm, ageValue: e.target.value })} placeholder="14" style={{ flex: 1 }} />
                            <select value={editForm.ageUnit} onChange={(e) => setEditForm({ ...editForm, ageUnit: e.target.value as any })} style={{ width: 'auto' }}>
                              <option value="days">{t.unitDays}</option>
                              <option value="weeks">{t.unitWeeks}</option>
                              <option value="months">{t.unitMonths}</option>
                              <option value="years">{t.unitYears}</option>
                            </select>
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button onClick={() => handleSavePartial(record.id)} disabled={processingRecordId === record.id} className="btn-blue" style={{ minHeight: 38 }}>
                          <Save size={15} /> {t.savePartiallyBtn}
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
                          const rawDisp = entry.valueDisplay === 'Not provided by worker'
                            ? t.blockingReasonTitle.replace(/[:：].*$/, '').trim() && (entry.status === 'Missing' ? t.certaintyMissing : entry.valueDisplay)
                            : entry.field === 'beneficiaryType' && record.fields.beneficiaryType?.value
                              ? getLocalizedBeneficiaryTypeLabel(record.fields.beneficiaryType.value, lang)
                              : entry.valueDisplay;
                          const translatedDisplay =
                            entry.field === 'name' && tr?.name ? tr.name
                              : entry.field === 'place' && tr?.place ? tr.place
                              : entry.field === 'gestation' && tr?.gestation ? tr.gestation
                              : entry.field === 'age' && tr?.age ? tr.age
                              : entry.field === 'followUp' && tr?.followUp ? tr.followUp
                              : entry.field === 'symptoms' && tr?.symptoms?.length ? tr.symptoms.join(', ')
                              : rawDisp;
                          return (
                            <button
                              type="button"
                              key={entry.field}
                              data-testid="evidence-field-btn"
                              aria-expanded={isTapped}
                              aria-label={`${entry.label}: ${translatedDisplay}. ${getLocalizedCertaintyLabel(entry.status, lang)}`}
                              onClick={() => {
                                if (isTapped) {
                                  setTappedEvidence(null);
                                  setActiveHighlightQuote(null);
                                } else {
                                  setTappedEvidence({ recordId: record.id, entry });
                                  setActiveHighlightQuote(hasQuote && entry.quote ? entry.quote : null);
                                }
                              }}
                              title={entry.reason || t.tapToCheckEvidence}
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
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{getLocalizedFieldLabel(entry.field, lang, entry.label)}</span>
                                <span className={`badge ${INTEGRITY_BADGE_CLASS[entry.status]}`} style={{ fontSize: '0.66rem', padding: '1px 6px' }}>
                                  {getLocalizedCertaintyLabel(entry.status, lang)}
                                </span>
                              </div>
                              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{translatedDisplay}</div>
                              {hasQuote && entry.quote ? (
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 3 }}>
                                  “{entry.quote}”
                                  {entry.offsets && entry.offsets[1] > entry.offsets[0]
                                    ? ` [${entry.offsets[0]}..${entry.offsets[1]}]`
                                    : ''}
                                </div>
                              ) : (
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 3, fontStyle: 'italic' }}>
                                  {t.tapToCheckEvidence}
                                </div>
                              )}
                              {entry.confirmationRequired && (
                                <div style={{ fontSize: '0.68rem', color: 'var(--color-warning-text)', fontWeight: 600, marginTop: 2 }}>
                                  {t.confirmationRequired}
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
                            aria-label={`${ev.label}`}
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
                                <strong style={{ fontSize: '0.86rem' }}>{getLocalizedFieldLabel(ev.field, lang, ev.label)}: {ev.valueDisplay}</strong>
                                <span className={`badge ${INTEGRITY_BADGE_CLASS[ev.status]}`}>{getLocalizedCertaintyLabel(ev.status, lang)}</span>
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
                                {t.closeBtn}
                              </button>
                            </div>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                              {hasQuote && verbatimSegment ? (
                                <>
                                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.transcriptSegmentLabel} </span>
                                  “{verbatimSegment}”
                                  {ev.offsets && ev.offsets[1] > ev.offsets[0] ? ` (${ev.offsets[0]}–${ev.offsets[1]})` : ''}
                                </>
                              ) : (
                                <span style={{ color: 'var(--color-warning-text)', fontWeight: 600 }}>
                                  {t.noSupportingWords}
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

                  {/* Continuity Panel */}
                  {continuityMap[record.id] &&
                    (continuityMap[record.id].priorConfirmedVisits.length > 0 ||
                      continuityMap[record.id].outstandingFollowUps.length > 0) && (
                    <div style={{ padding: '10px 12px', borderRadius: 10, backgroundColor: 'var(--color-info-bg)', border: '1px solid var(--color-info-border)', marginBottom: 14, fontSize: '0.82rem' }}>
                      <div style={{ fontWeight: 700, color: 'var(--color-info-text)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <History size={14} /> {t.continuityTitle}
                      </div>
                      {continuityMap[record.id].priorConfirmedVisits.map((pv) => (
                        <div key={pv.recordId} style={{ color: 'var(--text-secondary)' }}>
                          • {pv.confirmedAt ? formatLocalizedDate(pv.confirmedAt, lang) : t.confirmedLabel}: {pv.visitPurpose || pv.beneficiaryType || ''}{pv.detail ? ` · ${pv.detail}` : ''}{pv.place ? ` · ${pv.place}` : ''} [<code>{pv.recordId}</code>]
                        </div>
                      ))}
                      {continuityMap[record.id].outstandingFollowUps.map((fu) => (
                        <div key={fu.id} style={{ color: 'var(--text-secondary)' }}>
                          • {t.followUp} {fu.note} ({fu.dueText}) [<code>{fu.recordId}</code>]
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
                              {t.mohfwReminderNote}
                            </div>
                            <a href={flag.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.76rem', color: 'var(--brand-blue)', display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
                              {t.officialMohfwSource} <ExternalLink size={11} />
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
                        <History size={14} /> {t.auditHistoryTitle}
                      </div>
                      {(historyMap[record.id] || []).length === 0 ? (
                        <div className="text-muted">{t.loadingHistory}</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {(historyMap[record.id] || []).map((h, hi) => (
                            <div key={hi} style={{ color: 'var(--text-secondary)' }}>
                              <strong>[{formatLocalizedDate(h.when, lang, { hour: '2-digit', minute: '2-digit' })}]</strong> <code>{h.what}</code> · <em>{h.who}</em> — {h.detail}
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
