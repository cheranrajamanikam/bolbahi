import React, { useState, useEffect } from 'react';
import { Language, translations } from '../i18n';
import { getExportCsvUrl, getActions, acknowledgeDangerFlag } from '../api';
import { BeneficiaryRecord } from '@bolbahi/core';

interface RegisterScreenProps {
  lang: Language;
  records: BeneficiaryRecord[];
  onRecordsUpdated: (updated: BeneficiaryRecord[]) => void;
}

export const RegisterScreen: React.FC<RegisterScreenProps> = ({
  lang,
  records,
  onRecordsUpdated
}) => {
  const t = translations[lang];

  // Strictly filter for confirmed records only
  const confirmedRecords = records.filter(r => r.status === 'confirmed');

  const [actions, setActions] = useState<{ openDangerFlags: any[]; followUps: any[] }>({
    openDangerFlags: [],
    followUps: []
  });

  const loadActions = async () => {
    try {
      const data = await getActions();
      setActions(data);
    } catch {
      // Ignored
    }
  };

  useEffect(() => {
    loadActions();
  }, [records]);

  const handleAcknowledge = async (flagId: string) => {
    try {
      const res = await acknowledgeDangerFlag(flagId);
      const updated = records.map(r => r.id === res.record.id ? res.record : r);
      onRecordsUpdated(updated);
      loadActions();
    } catch (err: any) {
      alert('Failed to acknowledge flag: ' + err.message);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div style={{ maxWidth: 1100, margin: '24px auto', padding: '0 16px' }}>
      {/* Title & Actions Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: '1.6rem' }}>{t.regTitle}</h2>
          <p style={{ color: 'var(--text-muted)' }}>{t.regSubtitle}</p>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 10 }}>
          <button onClick={handlePrint} className="btn-secondary">
            🖨️ {t.printView}
          </button>
          <a
            href={getExportCsvUrl()}
            download="bolbahi_confirmed_register.csv"
            className="btn-primary"
            style={{ textDecoration: 'none' }}
          >
            📥 {t.exportCsv}
          </a>
        </div>
      </div>

      {/* Action List: Open Danger Flags Requiring "ANM informed" */}
      {actions.openDangerFlags.length > 0 && (
        <div className="khata-card no-print" style={{ marginBottom: 24, borderLeftColor: '#DC2626' }}>
          <h3 style={{ fontSize: '1.15rem', color: '#DC2626', marginBottom: 12 }}>
            🚨 Urgent Action List (खुले खतरे के निशान)
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 14 }}>
            Flags stay open on this action list until marked "ANM informed". This records an action, never advice.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {actions.openDangerFlags.map((flag) => (
              <div
                key={flag.id}
                style={{
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #DC2626',
                  borderRadius: 6,
                  padding: '12px 16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12
                }}
              >
                <div>
                  <strong style={{ fontSize: '1rem', color: '#B91C1C' }}>
                    {flag.beneficiaryName}: {flag.title}
                  </strong>
                  <p style={{ fontSize: '0.9rem', color: 'var(--text-ink)', marginTop: 4 }}>
                    {flag.guidance}
                  </p>
                </div>
                <button
                  onClick={() => handleAcknowledge(flag.id)}
                  className="btn-primary"
                  style={{ backgroundColor: 'var(--success-green)', borderColor: '#166534', minHeight: 40, fontSize: '0.9rem' }}
                >
                  ✓ {t.anmInformedBtn}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Official Confirmed Ledger Table */}
      <div className="khata-card">
        <h3 style={{ fontSize: '1.2rem', marginBottom: 14, borderBottom: '1.5px solid var(--border-khata)', paddingBottom: 8 }}>
          📋 Official Confirmed Register ({confirmedRecords.length} records)
        </h3>

        {confirmedRecords.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', padding: '20px 0', textAlign: 'center' }}>
            {t.noConfirmedRecords}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.95rem' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-card-alt)', borderBottom: '2px solid var(--border-khata)' }}>
                  <th style={{ padding: '10px 12px' }}>#</th>
                  <th style={{ padding: '10px 12px' }}>{t.beneficiaryName}</th>
                  <th style={{ padding: '10px 12px' }}>{t.type}</th>
                  <th style={{ padding: '10px 12px' }}>{t.gestation} / {t.age}</th>
                  <th style={{ padding: '10px 12px' }}>{t.symptoms}</th>
                  <th style={{ padding: '10px 12px' }}>{t.dangerSigns}</th>
                  <th style={{ padding: '10px 12px' }}>{t.followUp}</th>
                </tr>
              </thead>
              <tbody>
                {confirmedRecords.map((r, idx) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid var(--border-rule)' }}>
                    <td style={{ padding: '12px 12px', fontWeight: 600 }}>{idx + 1}</td>
                    <td style={{ padding: '12px 12px', fontWeight: 700 }}>{r.fields.name?.value}</td>
                    <td style={{ padding: '12px 12px' }}>{r.fields.beneficiaryType?.value}</td>
                    <td style={{ padding: '12px 12px' }}>
                      {r.fields.gestation?.value.raw || r.fields.age?.value.raw || '—'}
                    </td>
                    <td style={{ padding: '12px 12px' }}>
                      {r.fields.symptoms.map(s => s.value).join(', ') || '—'}
                    </td>
                    <td style={{ padding: '12px 12px' }}>
                      {r.dangerFlags.length === 0 ? (
                        <span style={{ color: 'var(--success-green)' }}>None</span>
                      ) : (
                        r.dangerFlags.map((f, fIdx) => (
                          <span
                            key={fIdx}
                            style={{
                              display: 'inline-block',
                              color: f.acknowledged ? 'var(--success-green)' : '#DC2626',
                              fontWeight: 600,
                              fontSize: '0.85rem'
                            }}
                          >
                            {f.title} ({f.acknowledged ? t.anmInformedDone : 'Open'})
                          </span>
                        ))
                      )}
                    </td>
                    <td style={{ padding: '12px 12px' }}>
                      {r.fields.followUp?.value.text || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
