import React, { useState, useEffect, useMemo } from 'react';
import { Language, translations } from '../i18n';
import {
  downloadExportCsv,
  downloadExportPdf,
  listRecords,
  confirmRecordApi,
  patchRecord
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
  Check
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
  const t = translations[lang] || translations.en;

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

  const confirmedCount = allStoredRecords.filter((r) => r.status === 'confirmed').length;
  const incompleteCount = allStoredRecords.filter((r) => r.status !== 'confirmed').length;
  const areaCounts = useMemo(() => {
    const scoped = viewTab === 'confirmed'
      ? allStoredRecords.filter((r) => r.status === 'confirmed')
      : allStoredRecords;
    const map = new Map<string, number>();
    for (const r of scoped) {
      const area = r.fields.place?.value?.trim() || 'Unspecified Village';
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
        setErrorMsg(res.error?.blockingReasons?.join(' | ') || 'Missing required details. Open Review or Edit first.');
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
      setErrorMsg(err.message || 'Failed to update name');
    }
  };

  const handleExportCsv = async () => {
    setErrorMsg(null);
    try {
      await downloadExportCsv(undefined, viewTab);
    } catch (err: any) {
      setErrorMsg(err.message || 'CSV export failed');
    }
  };

  const handleExportPdf = async () => {
    setErrorMsg(null);
    try {
      await downloadExportPdf(undefined, viewTab);
    } catch (err: any) {
      setErrorMsg(err.message || 'PDF export failed');
    }
  };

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
            Every captured visit is saved persistently. Review partial entries anytime or switch to Officially Confirmed Records.
          </p>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={() => window.print()} className="btn-secondary" style={{ minHeight: 44 }}>
            <Printer size={16} />
            {t.printView}
          </button>
          <button onClick={handleExportCsv} data-testid="export-csv-btn" className="btn-secondary" style={{ minHeight: 44 }}>
            <Download size={16} />
            Export {viewTab === 'confirmed' ? 'Officially Confirmed' : 'All (incl. Drafts)'} CSV
          </button>
          <button onClick={handleExportPdf} data-testid="export-pdf-btn" className="btn-primary" style={{ minHeight: 44 }}>
            <Download size={16} />
            Export {viewTab === 'confirmed' ? 'Officially Confirmed' : 'All (incl. Drafts)'} PDF
          </button>
        </div>
      </div>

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
              All Records ({allStoredRecords.length})
            </button>
            <button
              onClick={() => switchViewTab('confirmed')}
              className={viewTab === 'confirmed' ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 40 }}
            >
              <ShieldCheck size={16} />
              Officially Confirmed ({confirmedCount})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem' }}>
            <span className="badge badge-warning">{incompleteCount} Pending / Partial</span>
            <span className="badge badge-success">{confirmedCount} Confirmed</span>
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
              placeholder="Search name, village, transcript..."
              style={{ paddingLeft: 36 }}
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="captured">Captured</option>
            <option value="incomplete">Incomplete</option>
            <option value="awaiting_review">Awaiting Review</option>
            <option value="ready_for_confirmation">Ready for Confirmation</option>
            <option value="confirmed">Confirmed</option>
          </select>
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label="Filter by date" />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)}>
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="name">Beneficiary Name (A–Z)</option>
          </select>
        </div>

        {/* Village / Area Summary Strip (Feature 15) */}
        {areaCounts.length > 0 && (
          <div data-testid="register-area-summary" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              Area Summary ({viewTab === 'confirmed' ? 'Confirmed' : 'All'}):
            </span>
            {areaCounts.map((ac) => (
              <button
                key={ac.area}
                type="button"
                onClick={() => setSearchQuery(ac.area === 'Unspecified Village' ? '' : (searchQuery === ac.area ? '' : ac.area))}
                className={searchQuery === ac.area ? 'btn-primary' : 'btn-secondary'}
                style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.76rem' }}
              >
                {ac.area}: {ac.count}
              </button>
            ))}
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
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading persistent records...</div>
        ) : filteredRecords.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center' }}>
            <Clock size={34} color="var(--text-muted)" style={{ marginBottom: 10 }} />
            <h3>{viewTab === 'confirmed' ? t.noConfirmedRecords : 'No matching records found'}</h3>
            <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
              {viewTab === 'confirmed'
                ? 'Switch to All Records to view partial/unconfirmed entries or confirm records in Review.'
                : 'Speak or type a fieldwork debrief to create your first persistent record.'}
            </p>
          </div>
        ) : (
          <div className="table-wrapper" style={{ border: 'none' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Beneficiary</th>
                  <th>Type & Details</th>
                  <th>Status</th>
                  <th>Observations / Flags</th>
                  <th>Follow-Up</th>
                  <th className="no-print">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((r, idx) => {
                  const isConf = r.status === 'confirmed';
                  const hasDupWarning = r.issues.some((i) => i.code === 'SIMILAR_NAME');
                  return (
                    <tr key={r.id} className="stagger-enter" style={{ ['--stagger-idx' as any]: idx }}>
                      <td>
                        <div style={{ fontWeight: 700 }}>
                          {r.fields.name?.value || <span style={{ color: 'var(--color-warning-text)' }}>Unnamed Entry</span>}
                        </div>
                        {r.fields.place?.value && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{r.fields.place.value}</div>
                        )}
                        {hasDupWarning && (
                          <span className="badge badge-warning" style={{ marginTop: 4 }}>Possible similar name</span>
                        )}
                      </td>
                      <td>
                        <div>{r.fields.beneficiaryType?.value?.replace('_', ' ') || 'Unspecified'}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {r.fields.gestation?.value.raw || r.fields.age?.value.raw || 'Duration/age pending'}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${isConf ? 'badge-success' : r.status === 'ready_for_confirmation' ? 'badge-info' : 'badge-warning'}`}>
                          {isConf ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                          {r.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>
                        {r.dangerFlags.length > 0 ? (
                          <span className="badge badge-danger">
                            {r.dangerFlags.map((f) => f.title).join(', ')}
                          </span>
                        ) : r.fields.symptoms.length > 0 ? (
                          <span>{r.fields.symptoms.map((s) => s.value).join(', ')}</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>None recorded</span>
                        )}
                      </td>
                      <td>
                        {r.fields.followUp?.value.text || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                      </td>
                      <td className="no-print">
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            onClick={() => setSelectedEvidence(r)}
                            className="btn-ghost"
                            style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                            title="View source transcript & evidence"
                          >
                            <Eye size={14} /> Evidence
                          </button>
                          {!r.fields.name?.value && (
                            editingNameId === r.id ? (
                              <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                                <input
                                  type="text"
                                  value={editingNameVal}
                                  onChange={(e) => setEditingNameVal(e.target.value)}
                                  placeholder="Name..."
                                  style={{ width: 110, padding: '3px 6px', fontSize: '0.78rem' }}
                                />
                                <button onClick={() => handleQuickAddNameSave(r.id)} className="btn-primary" style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.75rem' }}>Save</button>
                                <button onClick={() => setEditingNameId(null)} className="btn-ghost" style={{ minHeight: 28, padding: '2px 6px', fontSize: '0.75rem' }}>×</button>
                              </span>
                            ) : (
                              <button onClick={() => { setEditingNameId(r.id); setEditingNameVal(''); }} className="btn-secondary" style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}>
                                + Name
                              </button>
                            )
                          )}
                          {!isConf && (
                            <button onClick={() => handleQuickConfirm(r)} className="btn-primary" style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}>
                              <Check size={13} /> Confirm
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
              Source Evidence — {selectedEvidence.fields.name?.value || 'Unnamed Entry'}
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 12 }}>
              Record ID: <code>{selectedEvidence.id}</code> · Status: <strong>{selectedEvidence.status}</strong>
            </p>
            <div style={{ padding: 14, borderRadius: 10, backgroundColor: 'var(--bg-subtle)', marginBottom: 14 }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>ORIGINAL TRANSCRIPT SEGMENT</div>
              <p style={{ margin: 0, fontSize: '0.92rem' }}>“{selectedEvidence.segmentTranscript}”</p>
            </div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>FIELD EVIDENCE CHECK</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {classifyRecordFieldIntegrity(selectedEvidence).map((entry: FieldIntegrityEntry) => (
                  <div key={entry.field} style={{ padding: '8px 10px', borderRadius: 8, backgroundColor: 'var(--bg-subtle)', fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span><strong>{entry.label}:</strong> {entry.valueDisplay}</span>
                      <span className="badge badge-info">{entry.status}</span>
                    </div>
                    <div style={{ color: entry.quote && entry.status !== 'Missing' ? 'var(--text-secondary)' : 'var(--color-warning-text)', marginTop: 3 }}>
                      {entry.quote && entry.status !== 'Missing'
                        ? `“${entry.quote}”`
                        : 'No supporting words found in transcript'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {selectedEvidence.corrections.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>WORKER CORRECTIONS ({selectedEvidence.corrections.length})</div>
                {selectedEvidence.corrections.map((c) => (
                  <div key={c.id} style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 3 }}>
                    • Updated <strong>{c.field}</strong> to “{String(c.newValue)}” ({new Date(c.timestamp).toLocaleTimeString()})
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={() => setSelectedEvidence(null)} className="btn-blue">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
