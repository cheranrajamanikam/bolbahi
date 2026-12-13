import React, { useState, useEffect, useMemo } from 'react';
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  getLocalizedBeneficiaryTypeLabel,
  getLocalizedCertaintyLabel,
  getLocalizedFieldLabel,
  getLocalizedStatusLabel,
  getTranslation,
  Language,
  NATIVE_LANGUAGES
} from '../i18n';
import {
  downloadExportCsv,
  downloadExportPdf,
  listRecords,
  confirmRecordApi,
  patchRecord,
  TranslatedRecordFields,
  translateRecordsApi
} from '../api';
import { BeneficiaryRecord, classifyRecordFieldIntegrity, FieldIntegrityEntry } from '@bolbahi/core';
import {
  FileSpreadsheet,
  Printer,
  Download,
  Search,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Eye,
  Check,
  Languages,
  Loader2
} from 'lucide-react';

interface RegisterScreenProps {
  lang: Language;
  records: BeneficiaryRecord[];
  onRecordsUpdated: (updated: BeneficiaryRecord[]) => void;
}

export const RegisterScreen: React.FC<RegisterScreenProps> = ({
  lang,
  records: sessionRecords,
  onRecordsUpdated
}) => {
  const t = getTranslation(lang);
  const targetLangNative = NATIVE_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || lang;

  const [viewTab, setViewTab] = useState<'all' | 'confirmed'>('all');
  const [allStoredRecords, setAllStoredRecords] = useState<BeneficiaryRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [selectedEvidence, setSelectedEvidence] = useState<BeneficiaryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameVal, setEditingNameVal] = useState('');
  const [pageTurn, setPageTurn] = useState<{ dir: 'none' | 'forward' | 'back'; key: number }>({ dir: 'none', key: 0 });
  const [showTranslated, setShowTranslated] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translatedCache, setTranslatedCache] = useState<Record<string, Record<string, TranslatedRecordFields>>>({});

  const switchViewTab = (next: 'all' | 'confirmed') => {
    if (next === viewTab) return;
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setViewTab(next);
    if (reducedMotion) {
      setPageTurn({ dir: 'none', key: 0 });
    } else {
      setPageTurn((prev) => ({ dir: next === 'confirmed' ? 'forward' : 'back', key: prev.key + 1 }));
    }
  };

  const loadPersistedRecords = async () => {
    setLoading(true);
    try {
      const list = await listRecords({ view: 'all' });
      setAllStoredRecords(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPersistedRecords();
  }, [sessionRecords]);

  // Clear translated view when UI language changes so stale language isn't shown
  useEffect(() => {
    setShowTranslated(false);
  }, [lang]);

  const filteredRecords = useMemo(() => {
    let list = [...allStoredRecords];
    if (viewTab === 'confirmed') {
      list = list.filter((r) => r.status === 'confirmed');
    }
    if (statusFilter !== 'all') {
      list = list.filter((r) => r.status === statusFilter);
    }
    if (dateFilter) {
      list = list.filter((r) => (r.createdAt || '').startsWith(dateFilter));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((r) =>
        (r.fields.name?.value || '').toLowerCase().includes(q) ||
        (r.fields.place?.value || '').toLowerCase().includes(q) ||
        r.segmentTranscript.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      if (sortBy === 'name') {
        return (a.fields.name?.value || 'zzz').localeCompare(b.fields.name?.value || 'zzz');
      }
      const da = a.createdAt || '';
      const db = b.createdAt || '';
      return sortBy === 'newest' ? db.localeCompare(da) : da.localeCompare(db);
    });
    return list;
  }, [allStoredRecords, viewTab, statusFilter, dateFilter, searchQuery, sortBy]);

  const handleToggleTranslate = async () => {
    if (showTranslated) {
      setShowTranslated(false);
      return;
    }
    setErrorMsg(null);
    const ids = filteredRecords.slice(0, 30).map((r) => r.id);
    if (ids.length === 0) {
      setShowTranslated(true);
      return;
    }
    const existingForLang = translatedCache[lang] || {};
    const missingIds = ids.filter((id) => !existingForLang[id]);
    if (missingIds.length === 0) {
      setShowTranslated(true);
      return;
    }
    setTranslating(true);
    try {
      const res = await translateRecordsApi(missingIds, lang);
      setTranslatedCache((prev) => ({
        ...prev,
        [lang]: { ...(prev[lang] || {}), ...res.translations }
      }));
      setShowTranslated(true);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Translation failed');
    } finally {
      setTranslating(false);
    }
  };

  const confirmedCount = allStoredRecords.filter((r) => r.status === 'confirmed').length;
  const incompleteCount = allStoredRecords.filter((r) => r.status !== 'confirmed').length;
  const areaCounts = useMemo(() => {
    const scoped = viewTab === 'confirmed'
      ? allStoredRecords.filter((r) => r.status === 'confirmed')
      : allStoredRecords;
    const map = new Map<string, number>();
    for (const r of scoped) {
      const area = r.fields.place?.value?.trim() || '__UNSPECIFIED__';
      map.set(area, (map.get(area) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([area, count]) => ({ area, count }))
      .sort((a, b) => b.count - a.count);
  }, [allStoredRecords, viewTab]);

  const handleQuickConfirm = async (record: BeneficiaryRecord) => {
    setErrorMsg(null);
    try {
      const res = await confirmRecordApi(record.id);
      if (!res.success) {
        setErrorMsg(res.error?.blockingReasons?.join(' | ') || t.blockingReasonTitle);
        return;
      }
      await loadPersistedRecords();
      onRecordsUpdated(sessionRecords.map((r) => (r.id === record.id ? res.record : r)));
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleQuickAddNameSave = async (recordId: string) => {
    if (!editingNameVal.trim()) return;
    setErrorMsg(null);
    try {
      const updated = await patchRecord(recordId, { name: editingNameVal.trim() });
      setEditingNameId(null);
      setEditingNameVal('');
      const refreshed = await listRecords({ view: 'all' });
      setAllStoredRecords(refreshed);
      onRecordsUpdated(
        sessionRecords.length > 0
          ? sessionRecords.map((r) => (r.id === recordId ? updated.record : r))
          : refreshed
      );
    } catch (err: any) {
      setErrorMsg(err.message || t.unnamedEntry);
    }
  };

  const handleExportCsv = async () => {
    setErrorMsg(null);
    try {
      await downloadExportCsv(undefined, viewTab, lang);
    } catch (err: any) {
      setErrorMsg(err.message || 'CSV export failed');
    }
  };

  const handleExportPdf = async () => {
    setErrorMsg(null);
    try {
      await downloadExportPdf(undefined, viewTab, lang);
    } catch (err: any) {
      setErrorMsg(err.message || 'PDF export failed');
    }
  };

  const translatedMap = showTranslated ? (translatedCache[lang] || {}) : {};

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header">
        <div>
          <h2 style={{ fontSize: '1.75rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileSpreadsheet size={24} color="var(--brand-blue)" />
            {t.regTitle}
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', marginTop: 4 }}>
            {t.regAllDesc}
          </p>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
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
          <button onClick={() => window.print()} className="btn-secondary" style={{ minHeight: 44 }}>
            <Printer size={16} />
            {t.printView}
          </button>
          <button onClick={handleExportCsv} data-testid="export-csv-btn" className="btn-secondary" style={{ minHeight: 44 }}>
            <Download size={16} />
            {viewTab === 'confirmed' ? t.exportConfirmedCsv : t.exportAllCsv}
          </button>
          <button onClick={handleExportPdf} data-testid="export-pdf-btn" className="btn-primary" style={{ minHeight: 44 }}>
            <Download size={16} />
            {viewTab === 'confirmed' ? t.exportConfirmedPdf : t.exportAllPdf}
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

      {errorMsg && (
        <div className="badge badge-danger" style={{ width: '100%', padding: '10px 14px', borderRadius: 10, marginBottom: 14, whiteSpace: 'normal' }}>
          {errorMsg}
        </div>
      )}

      {/* View Switcher: All Records vs Officially Confirmed Records */}
      <div className="surface-card no-print" style={{ marginBottom: 18, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => switchViewTab('all')}
              className={viewTab === 'all' ? 'btn-blue' : 'btn-secondary'}
              style={{ minHeight: 40 }}
            >
              {t.allRecordsTab} ({formatLocalizedNumber(allStoredRecords.length, lang)})
            </button>
            <button
              onClick={() => switchViewTab('confirmed')}
              className={viewTab === 'confirmed' ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 40 }}
            >
              <ShieldCheck size={16} />
              {t.confirmedTab} ({formatLocalizedNumber(confirmedCount, lang)})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem' }}>
            <span className="badge badge-warning">{formatLocalizedNumber(incompleteCount, lang)} {t.pendingPartialSuffix}</span>
            <span className="badge badge-success">{formatLocalizedNumber(confirmedCount, lang)} {t.confirmedCountSuffix}</span>
          </div>
        </div>

        {/* Search, Status, Date, Sort */}
        <div className="grid-4" style={{ gap: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              style={{ paddingLeft: 36 }}
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">{t.allStatusesOption}</option>
            <option value="captured">{t.statusCaptured}</option>
            <option value="incomplete">{t.statusIncomplete}</option>
            <option value="awaiting_review">{t.statusAwaitingReview}</option>
            <option value="ready_for_confirmation">{t.statusReadyForConfirmation}</option>
            <option value="confirmed">{t.statusConfirmed}</option>
          </select>
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label={t.colTypeDetails} />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)}>
            <option value="newest">{t.sortNewest}</option>
            <option value="oldest">{t.sortOldest}</option>
            <option value="name">{t.sortNameAZ}</option>
          </select>
        </div>

        {/* Village / Area Summary Strip (Feature 15) */}
        {areaCounts.length > 0 && (
          <div data-testid="register-area-summary" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {t.areaSummaryLabel} ({viewTab === 'confirmed' ? t.confirmedTab : t.allRecordsTab}):
            </span>
            {areaCounts.map((ac) => {
              const displayArea = ac.area === '__UNSPECIFIED__' ? t.unspecifiedVillage : ac.area;
              const filterVal = ac.area === '__UNSPECIFIED__' ? '' : ac.area;
              return (
                <button
                  key={ac.area}
                  type="button"
                  onClick={() => setSearchQuery(filterVal === '' ? '' : (searchQuery === filterVal ? '' : filterVal))}
                  className={filterVal && searchQuery === filterVal ? 'btn-primary' : 'btn-secondary'}
                  style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.76rem' }}
                >
                  {displayArea}: {formatLocalizedNumber(ac.count, lang)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Records Table (3D Ledger Page-Turn Stage) */}
      <div className="ledger-page-stage">
        <div
          key={`sheet-${pageTurn.key}`}
          data-testid="register-ledger-sheet"
          data-page-turn={pageTurn.dir}
          className={`surface-card ledger-page-sheet${pageTurn.dir === 'forward' ? ' ledger-page-turn--forward' : pageTurn.dir === 'back' ? ' ledger-page-turn--back' : ''}`}
          style={{ padding: 0, overflow: 'hidden' }}
        >
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>{t.loadingRecords}</div>
        ) : filteredRecords.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center' }}>
            <Clock size={34} color="var(--text-muted)" style={{ marginBottom: 10 }} />
            <h3>{viewTab === 'confirmed' ? t.noConfirmedRecords : t.noMatchingRecords}</h3>
            <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
              {viewTab === 'confirmed' ? t.confirmedEmptyDesc : t.noMatchingRecordsDesc}
            </p>
          </div>
        ) : (
          <div className="table-wrapper" style={{ border: 'none' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t.colBeneficiary}</th>
                  <th>{t.colTypeDetails}</th>
                  <th>{t.colStatus}</th>
                  <th>{t.colObsFlags}</th>
                  <th>{t.colFollowUp}</th>
                  <th className="no-print">{t.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((r, idx) => {
                  const isConf = r.status === 'confirmed';
                  const hasDupWarning = r.issues.some((i) => i.code === 'SIMILAR_NAME');
                  const tr = translatedMap[r.id];
                  const dispName = tr?.name || r.fields.name?.value;
                  const dispPlace = tr?.place || r.fields.place?.value;
                  const dispDetail = tr?.gestation || r.fields.gestation?.value.raw || tr?.age || r.fields.age?.value.raw;
                  const dispSymptoms = tr?.symptoms?.length ? tr.symptoms : r.fields.symptoms.map((s) => s.value);
                  const dispFollowUp = tr?.followUp || r.fields.followUp?.value.text;

                  return (
                    <tr key={r.id} className="stagger-enter" style={{ ['--stagger-idx' as any]: idx }}>
                      <td>
                        <div style={{ fontWeight: 700 }}>
                          {dispName || <span style={{ color: 'var(--color-warning-text)' }}>{t.unnamedEntry}</span>}
                        </div>
                        {dispPlace && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{dispPlace}</div>
                        )}
                        {hasDupWarning && (
                          <span className="badge badge-warning" style={{ marginTop: 4 }}>{t.possibleSimilarName}</span>
                        )}
                      </td>
                      <td>
                        <div>{getLocalizedBeneficiaryTypeLabel(r.fields.beneficiaryType?.value, lang)}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {dispDetail || t.durationAgePending}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${isConf ? 'badge-success' : r.status === 'ready_for_confirmation' ? 'badge-info' : 'badge-warning'}`}>
                          {isConf ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                          {getLocalizedStatusLabel(r.status, lang)}
                        </span>
                      </td>
                      <td>
                        {r.dangerFlags.length > 0 ? (
                          <span className="badge badge-danger">
                            {r.dangerFlags.map((f) => f.title).join(', ')}
                          </span>
                        ) : dispSymptoms.length > 0 ? (
                          <span>{dispSymptoms.join(', ')}</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>{t.noneRecorded}</span>
                        )}
                      </td>
                      <td>
                        {dispFollowUp || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                      </td>
                      <td className="no-print">
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            onClick={() => setSelectedEvidence(r)}
                            className="btn-ghost"
                            style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                            title={t.evidenceBtn}
                          >
                            <Eye size={14} /> {t.evidenceBtn}
                          </button>
                          {!r.fields.name?.value && (
                            editingNameId === r.id ? (
                              <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                                <input
                                  type="text"
                                  value={editingNameVal}
                                  onChange={(e) => setEditingNameVal(e.target.value)}
                                  placeholder={t.editNamePlaceholder}
                                  style={{ width: 110, padding: '3px 6px', fontSize: '0.78rem' }}
                                />
                                <button onClick={() => handleQuickAddNameSave(r.id)} className="btn-primary" style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.75rem' }}>{t.saveBtn}</button>
                                <button onClick={() => setEditingNameId(null)} className="btn-ghost" style={{ minHeight: 28, padding: '2px 6px', fontSize: '0.75rem' }}>×</button>
                              </span>
                            ) : (
                              <button onClick={() => { setEditingNameId(r.id); setEditingNameVal(''); }} className="btn-secondary" style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}>
                                {t.addNameBtn}
                              </button>
                            )
                          )}
                          {!isConf && (
                            <button onClick={() => handleQuickConfirm(r)} className="btn-primary" style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}>
                              <Check size={13} /> {t.confirmBtn}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </div>

      {/* Evidence & Transcript Drawer Modal */}
      {selectedEvidence && (
        <div
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: 16
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setSelectedEvidence(null); }}
        >
          <div className="surface-card" style={{ maxWidth: 560, width: '100%', boxShadow: 'var(--shadow-lg)' }}>
            <h3 style={{ fontSize: '1.15rem', marginBottom: 8 }}>
              {t.evidenceModalTitle} — {selectedEvidence.fields.name?.value || t.unnamedEntry}
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 12 }}>
              ID: <code>{selectedEvidence.id}</code> · {t.colStatus}: <strong>{getLocalizedStatusLabel(selectedEvidence.status, lang)}</strong>
            </p>
            <div style={{ padding: 14, borderRadius: 10, backgroundColor: 'var(--bg-subtle)', marginBottom: 14 }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>{t.originalSegmentHeader}</div>
              <p style={{ margin: 0, fontSize: '0.92rem' }}>“{selectedEvidence.segmentTranscript}”</p>
            </div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>{t.fieldEvidenceHeader}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {classifyRecordFieldIntegrity(selectedEvidence).map((entry: FieldIntegrityEntry) => (
                  <div key={entry.field} style={{ padding: '8px 10px', borderRadius: 8, backgroundColor: 'var(--bg-subtle)', fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span><strong>{getLocalizedFieldLabel(entry.field, lang, entry.label)}:</strong> {entry.valueDisplay}</span>
                      <span className="badge badge-info">{getLocalizedCertaintyLabel(entry.status, lang)}</span>
                    </div>
                    <div style={{ color: entry.quote && entry.status !== 'Missing' ? 'var(--text-secondary)' : 'var(--color-warning-text)', marginTop: 3 }}>
                      {entry.quote && entry.status !== 'Missing'
                        ? `“${entry.quote}”`
                        : t.noSupportingWords}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {selectedEvidence.corrections.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>{t.workerCorrectionsHeader} ({formatLocalizedNumber(selectedEvidence.corrections.length, lang)})</div>
                {selectedEvidence.corrections.map((c) => (
                  <div key={c.id} style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 3 }}>
                    • {c.field} → “{String(c.newValue)}” ({formatLocalizedDate(c.timestamp, lang, { hour: '2-digit', minute: '2-digit' })})
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={() => setSelectedEvidence(null)} className="btn-blue">{t.closeBtn}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
