import React, { useState, useEffect, useMemo } from 'react';
import { Language, translations } from '../i18n';
import {
  getExportCsvUrl,
  listRecords,
  confirmRecordApi,
  patchRecord
} from '../api';
import { BeneficiaryRecord } from '@bolbahi/core';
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

  const handleQuickConfirm = async (record: BeneficiaryRecord) => {
    try {
      const res = await confirmRecordApi(record.id);
      if (!res.success) {
        alert(res.error?.blockingReasons?.join('\n') || 'Missing required details. Open Review or Edit first.');
        return;
      }
      await loadPersistedRecords();
      onRecordsUpdated(sessionRecords.map((r) => (r.id === record.id ? res.record : r)));
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleQuickAddName = async (record: BeneficiaryRecord) => {
    const name = window.prompt('Enter beneficiary name:', record.fields.name?.value || '');
    if (name === null) return;
    await patchRecord(record.id, { name });
    await loadPersistedRecords();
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
          <button onClick={() => window.print()} className="btn-secondary">
            <Printer size={16} />
            {t.printView}
          </button>
          <a
            href={getExportCsvUrl(undefined, viewTab)}
            download={`bolbahi_${viewTab}_register.csv`}
            className="btn-primary"
            style={{ textDecoration: 'none' }}
          >
            <Download size={16} />
            Export {viewTab === 'confirmed' ? 'Confirmed' : 'All'} CSV
          </a>
        </div>
      </div>

      {/* View Switcher: All Records vs Officially Confirmed Records */}
      <div className="surface-card no-print" style={{ marginBottom: 18, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setViewTab('all')}
              className={viewTab === 'all' ? 'btn-blue' : 'btn-secondary'}
              style={{ minHeight: 40 }}
            >
              All Records ({allStoredRecords.length})
            </button>
            <button
              onClick={() => setViewTab('confirmed')}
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
      </div>

      {/* Records Table */}
      <div className="surface-card" style={{ padding: 0, overflow: 'hidden' }}>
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
                {filteredRecords.map((r) => {
                  const isConf = r.status === 'confirmed';
                  const hasDupWarning = r.issues.some((i) => i.code === 'SIMILAR_NAME');
                  return (
                    <tr key={r.id}>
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
                            <button onClick={() => handleQuickAddName(r)} className="btn-secondary" style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}>
                              + Name
                            </button>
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
