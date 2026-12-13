import React, { useEffect, useState } from 'react';
import { WorkerProfile } from '@bolbahi/core';
import { formatLocalizedNumber, getTranslation, Language } from '../i18n';
import { getSupervisorOverview, SupervisorOverview } from '../api';
import { OdometerNumber } from '../components/OdometerNumber';
import { ShieldCheck, Users, Clock, ClipboardCheck, Lock, RefreshCw } from 'lucide-react';

interface SupervisorScreenProps {
  lang: Language;
  worker: WorkerProfile | null;
  onOpenAuthModal: () => void;
}

export const SupervisorScreen: React.FC<SupervisorScreenProps> = ({ lang, worker, onOpenAuthModal }) => {
  const t = getTranslation(lang);
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<SupervisorOverview | null>(null);
  const [gateError, setGateError] = useState<{ forbidden: boolean; message: string } | null>(null);

  const isSupervisor = worker?.role === 'Supervisor' || worker?.role === 'ANM';

  const loadOverview = async () => {
    if (!isSupervisor) {
      setOverview(null);
      setGateError({ forbidden: true, message: t.supSubtitle });
      setLoading(false);
      return;
    }
    setLoading(true);
    setGateError(null);
    try {
      const res = await getSupervisorOverview();
      if (res.ok) {
        setOverview(res.data);
      } else {
        setOverview(null);
        setGateError({ forbidden: res.forbidden, message: res.message });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [worker?.id, worker?.role, lang]);

  const maxConfirmed = Math.max(1, ...(overview?.perWorker.map((w) => w.totalConfirmed) || [1]));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.65rem', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={24} color="#059669" />
            {t.supTitle} <span className="editorial-italic">{t.supConfirmedOnlyTag}</span>
          </h1>
          <p className="text-muted" style={{ fontSize: '0.9rem' }}>
            {t.supSubtitle}
          </p>
        </div>
        <button type="button" onClick={loadOverview} className="btn-secondary" style={{ minHeight: 44 }}>
          <RefreshCw size={15} /> {t.refreshBtn}
        </button>
      </div>

      {loading ? (
        <div className="glass-panel" style={{ padding: 28, textAlign: 'center' }}>
          {t.loadingSupervisor}
        </div>
      ) : gateError ? (
        <div className="glass-panel" data-testid="supervisor-role-gate" style={{ padding: 28, maxWidth: 560 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Lock size={20} color="#E2573F" />
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{t.supAccessRequired}</h2>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: 16 }}>
            {gateError.message}
          </p>
          <button
            type="button"
            data-testid="supervisor-signin-btn"
            onClick={onOpenAuthModal}
            className="btn-primary"
            style={{ minHeight: 44, background: 'var(--terracotta-gradient)', border: 'none' }}
          >
            {t.supSignInBtn}
          </button>
        </div>
      ) : overview && (
        <>
          <div className="studio-stats-grid" style={{ marginBottom: 20 }}>
            {[
              { label: t.supVisitsToday, value: overview.confirmedVisitsToday, sub: overview.date, color: '#059669', icon: ShieldCheck },
              { label: t.supTotalConfirmed, value: overview.totalConfirmed, sub: t.supOfficiallyVerified, color: 'var(--text-primary)', icon: Users },
              { label: t.supPendingQueue, value: overview.pendingReviewsCount, sub: t.supDraftsAwaiting, color: '#f59e0b', icon: ClipboardCheck },
              { label: t.supOverdueFollowUps, value: overview.overdueFollowUpsCount, sub: t.supOnConfirmed, color: '#E2573F', icon: Clock }
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="glass-panel" style={{ padding: '18px 20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{stat.label}</span>
                    <Icon size={16} style={{ color: stat.color, opacity: 0.7 }} />
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: 900, color: stat.color }}>
                    <OdometerNumber value={stat.value} />
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>{stat.sub}</div>
                </div>
              );
            })}
          </div>

          <div className="grid-2" style={{ marginBottom: 20 }}>
            <section className="glass-panel" data-testid="supervisor-worker-chart" style={{ padding: 20 }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: 14 }}>{t.supPerWorkerTitle}</h3>
              {overview.perWorker.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.86rem' }}>{t.supNoWorkerActivity}</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {overview.perWorker.map((w) => {
                    const pct = Math.round((w.totalConfirmed / maxConfirmed) * 100);
                    return (
                      <div key={w.workerId}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 4 }}>
                          <span><strong>{w.workerName}</strong> <span className="badge badge-neutral">{w.role}</span></span>
                          <span>
                            <strong>{formatLocalizedNumber(w.totalConfirmed, lang)}</strong> {t.confirmedLower} ({formatLocalizedNumber(w.confirmedToday, lang)} {t.todayLower}) · {formatLocalizedNumber(w.pendingReviews, lang)} {t.pendingLower}
                          </span>
                        </div>
                        <div style={{ height: 10, borderRadius: 99, background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: '#059669', borderRadius: 99 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="glass-panel" style={{ padding: 20 }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: 14 }}>
                {t.supOverdueTitle} ({formatLocalizedNumber(overview.overdueFollowUpsCount, lang)})
              </h3>
              {overview.overdueFollowUps.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.86rem' }}>{t.supNoOverdue}</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {overview.overdueFollowUps.map((f) => (
                    <div key={f.id} style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)', fontSize: '0.84rem' }}>
                      <div><strong>{f.beneficiaryName}</strong> · {t.dueLabel} {f.dueDateIso || f.dueText}</div>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>{f.note}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};
