import React, { useEffect, useState } from 'react';
import { getAajKaHisaab, acknowledgeDangerFlag, completeFollowUp, confirmFollowUp } from '../api';
import { BeneficiaryRecord, FollowUpItem } from '@bolbahi/core';
import { Bell, AlertOctagon, Clock, ClipboardCheck, Check, CheckCircle2, ArrowRight } from 'lucide-react';

interface NotificationsScreenProps {
  records: BeneficiaryRecord[];
  onNavigate: (screen: 'review' | 'register' | 'speak') => void;
  onRecordsRefresh: () => void;
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({
  records,
  onNavigate,
  onRecordsRefresh
}) => {
  const [followUps, setFollowUps] = useState<FollowUpItem[]>([]);
  const [dangerFlags, setDangerFlags] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const hisaab = await getAajKaHisaab();
      setFollowUps(hisaab.pendingFollowUps || []);
      setDangerFlags(hisaab.openDangerFlags || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load alerts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [records]);

  const incompleteRecords = records.filter(
    (r) => r.status === 'incomplete' || r.status === 'awaiting_review' || r.status === 'ready_for_confirmation'
  );

  const handleConfirm = async (id: string) => {
    setErrorMsg(null);
    try {
      await confirmFollowUp(id);
      await load();
      onRecordsRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not confirm follow-up');
    }
  };

  const handleComplete = async (id: string) => {
    setErrorMsg(null);
    try {
      await completeFollowUp(id);
      await load();
      onRecordsRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not complete follow-up');
    }
  };

  const handleAcknowledge = async (id: string) => {
    setErrorMsg(null);
    try {
      await acknowledgeDangerFlag(id);
      await load();
      onRecordsRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not acknowledge alert');
    }
  };

  const totalAlerts = dangerFlags.length + followUps.length + incompleteRecords.length;

  return (
    <div className="page-container" style={{ maxWidth: 1000, margin: '0 auto' }}>
      <div className="page-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bell size={22} color="#E2573F" />
            Notifications &amp; <span className="editorial-italic">alerts</span>
          </h1>
          <p className="text-muted" style={{ fontSize: '0.9rem', marginTop: 4 }}>
            {totalAlerts === 0
              ? 'Everything is up to date — no pending alerts.'
              : `${totalAlerts} item${totalAlerts > 1 ? 's' : ''} needing your attention across danger flags, follow-ups, and reviews.`}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="badge badge-danger" style={{ width: '100%', padding: '10px 14px', borderRadius: 10, marginBottom: 14 }}>
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="glass-panel" style={{ padding: 24, color: 'var(--text-muted)' }}>Loading notifications...</div>
      ) : totalAlerts === 0 ? (
        <div className="glass-panel" style={{ padding: 32, textAlign: 'center' }}>
          <CheckCircle2 size={36} color="#22c55e" style={{ margin: '0 auto 10px', display: 'block' }} />
          <div style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: 4 }}>All caught up!</div>
          <p className="text-muted" style={{ fontSize: '0.88rem', margin: 0 }}>
            No open danger observations, pending follow-ups, or unconfirmed records.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Danger Flags */}
          {dangerFlags.length > 0 && (
            <section className="glass-panel" style={{ padding: 20 }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, color: '#dc2626' }}>
                <AlertOctagon size={18} /> Open Danger Observations ({dangerFlags.length})
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {dangerFlags.map((flag: any) => (
                  <div
                    key={flag.id}
                    style={{
                      padding: '12px 14px', borderRadius: 12,
                      background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.22)',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#dc2626' }}>
                        {flag.beneficiaryName} — {flag.title}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{flag.guidance}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        Administrative reminder only — not a medical diagnosis.{' '}
                        {flag.sourceUrl && (
                          <a href={flag.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand-blue)' }}>
                            Official MoHFW Source
                          </a>
                        )}
                      </div>
                    </div>
                    <button onClick={() => handleAcknowledge(flag.id)} className="btn-secondary" style={{ minHeight: 34, fontSize: '0.8rem' }}>
                      <Check size={14} /> Acknowledge
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Pending Follow-Ups */}
          {followUps.length > 0 && (
            <section className="glass-panel" style={{ padding: 20 }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={18} color="#6366f1" /> Pending Follow-Ups ({followUps.length})
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {followUps.map((f) => (
                  <div
                    key={f.id || f.recordId}
                    style={{
                      padding: '12px 14px', borderRadius: 12,
                      background: 'var(--glass-bg-strong)', border: '1px solid var(--glass-border)',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{f.beneficiaryName}</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{f.note} · Due: {f.dueText}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {!f.confirmedByWorker && (
                        <button onClick={() => handleConfirm(f.id || f.recordId)} className="btn-secondary" style={{ minHeight: 34, fontSize: '0.8rem' }}>
                          Confirm Date
                        </button>
                      )}
                      <button onClick={() => handleComplete(f.id || f.recordId)} className="btn-primary" style={{ minHeight: 34, fontSize: '0.8rem', background: 'var(--terracotta-gradient)', border: 'none' }}>
                        <Check size={14} /> Mark Done
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Records Awaiting Review / Incomplete */}
          {incompleteRecords.length > 0 && (
            <section className="glass-panel" style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ClipboardCheck size={18} color="#f59e0b" /> Records Needing Review ({incompleteRecords.length})
                </h2>
                <button onClick={() => onNavigate('review')} className="btn-primary" style={{ minHeight: 34, fontSize: '0.8rem', background: 'var(--terracotta-gradient)', border: 'none' }}>
                  Open Review <ArrowRight size={14} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {incompleteRecords.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: '10px 14px', borderRadius: 10,
                      background: 'var(--glass-bg-strong)', border: '1px solid var(--glass-border)',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: '0.9rem' }}>{r.fields.name?.value || 'Unnamed Beneficiary'}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {r.issues.length > 0 ? `Missing: ${r.issues.map((i) => i.field).join(', ')}` : 'Ready for worker confirmation'}
                      </div>
                    </div>
                    <span className="badge badge-warning">{r.status.replace(/_/g, ' ')}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
