import React, { useEffect, useState } from 'react';
import { getAajKaHisaab, acknowledgeDangerFlag, completeFollowUp, confirmFollowUp } from '../api';
import { formatLocalizedNumber, getLocalizedStatusLabel, getTranslation, Language } from '../i18n';
import { BeneficiaryRecord, FollowUpItem } from '@bolbahi/core';
import { Bell, AlertOctagon, Clock, ClipboardCheck, Check, CheckCircle2, ArrowRight } from 'lucide-react';

interface NotificationsScreenProps {
  lang: Language;
  records: BeneficiaryRecord[];
  onNavigate: (screen: 'review' | 'register' | 'speak') => void;
  onRecordsRefresh: () => void;
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({
  lang,
  records,
  onNavigate,
  onRecordsRefresh
}) => {
  const t = getTranslation(lang);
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
      setErrorMsg(err.message || t.loadingNotif);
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
      setErrorMsg(err.message || t.confirmDateBtn);
    }
  };

  const handleComplete = async (id: string) => {
    setErrorMsg(null);
    try {
      await completeFollowUp(id);
      await load();
      onRecordsRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || t.markDoneBtn);
    }
  };

  const handleAcknowledge = async (id: string) => {
    setErrorMsg(null);
    try {
      await acknowledgeDangerFlag(id);
      await load();
      onRecordsRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || t.acknowledgeBtn);
    }
  };

  const totalAlerts = dangerFlags.length + followUps.length + incompleteRecords.length;

  return (
    <div className="page-container" style={{ maxWidth: 1000, margin: '0 auto' }}>
      <div className="page-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bell size={22} color="#E2573F" />
            {t.notifTitleMain} <span className="editorial-italic">{t.notifTitleAccent}</span>
          </h1>
          <p className="text-muted" style={{ fontSize: '0.9rem', marginTop: 4 }}>
            {totalAlerts === 0
              ? t.notifSubtitleEmpty
              : `${formatLocalizedNumber(totalAlerts, lang)} ${t.notifSubtitleCountSuffix}`}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="badge badge-danger" style={{ width: '100%', padding: '10px 14px', borderRadius: 10, marginBottom: 14 }}>
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="glass-panel" style={{ padding: 24, color: 'var(--text-muted)' }}>{t.loadingNotif}</div>
      ) : totalAlerts === 0 ? (
        <div className="glass-panel" style={{ padding: 32, textAlign: 'center' }}>
          <CheckCircle2 size={36} color="#22c55e" style={{ margin: '0 auto 10px', display: 'block' }} />
          <div style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: 4 }}>{t.allCaughtUp}</div>
          <p className="text-muted" style={{ fontSize: '0.88rem', margin: 0 }}>
            {t.noOpenNotifDesc}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Danger Flags */}
          {dangerFlags.length > 0 && (
            <section className="glass-panel" style={{ padding: 20 }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, color: '#dc2626' }}>
                <AlertOctagon size={18} /> {t.openDangerTitle} ({formatLocalizedNumber(dangerFlags.length, lang)})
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
                        {t.mohfwReminderNote}{' '}
                        {flag.sourceUrl && (
                          <a href={flag.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand-blue)' }}>
                            {t.officialMohfwSource}
                          </a>
                        )}
                      </div>
                    </div>
                    <button onClick={() => handleAcknowledge(flag.id)} className="btn-secondary" style={{ minHeight: 34, fontSize: '0.8rem' }}>
                      <Check size={14} /> {t.acknowledgeBtn}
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
                <Clock size={18} color="#6366f1" /> {t.pendingFollowUpsTitle} ({formatLocalizedNumber(followUps.length, lang)})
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
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{f.note} · {t.dueLabel} {f.dueText}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {!f.confirmedByWorker && (
                        <button onClick={() => handleConfirm(f.id || f.recordId)} className="btn-secondary" style={{ minHeight: 34, fontSize: '0.8rem' }}>
                          {t.confirmDateBtn}
                        </button>
                      )}
                      <button onClick={() => handleComplete(f.id || f.recordId)} className="btn-primary" style={{ minHeight: 34, fontSize: '0.8rem', background: 'var(--terracotta-gradient)', border: 'none' }}>
                        <Check size={14} /> {t.markDoneBtn}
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
                  <ClipboardCheck size={18} color="#f59e0b" /> {t.recordsNeedingReviewTitle} ({formatLocalizedNumber(incompleteRecords.length, lang)})
                </h2>
                <button onClick={() => onNavigate('review')} className="btn-primary" style={{ minHeight: 34, fontSize: '0.8rem', background: 'var(--terracotta-gradient)', border: 'none' }}>
                  {t.openReviewBtn} <ArrowRight size={14} />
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
                      <strong style={{ fontSize: '0.9rem' }}>{r.fields.name?.value || t.unnamedBeneficiary}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {r.issues.length > 0 ? `${t.missingPrefix} ${r.issues.map((i) => i.field).join(', ')}` : t.readyForConfirmationMsg}
                      </div>
                    </div>
                    <span className="badge badge-warning">{getLocalizedStatusLabel(r.status, lang)}</span>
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
