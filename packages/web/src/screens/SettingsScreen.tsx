import React, { useState } from 'react';
import { getTranslation, Language, NATIVE_LANGUAGES } from '../i18n';
import {
  clearDemoData,
  deleteAllData,
  loadDemoData,
  lockWorkspace,
  unlockWorkspace
} from '../api';
import { WorkerProfile } from '@bolbahi/core';
import { getBigButtonModeConfig, getMinutesPerVisitConfig, getRoleTemplateConfig, ROLE_TEMPLATES, RoleTemplateId, setBigButtonModeConfig, setMinutesPerVisitConfig, setRoleTemplateConfig } from '../preferences';
import { getSoundCuesEnabled, setSoundCuesEnabled } from '../soundCues';
import {
  Database,
  Trash2,
  Key,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UserCheck
} from 'lucide-react';

interface SettingsScreenProps {
  lang: Language;
  worker: WorkerProfile | null;
  onLanguageChange?: (lang: Language) => void;
  isLowTextMode?: boolean;
  onLowTextModeChange?: (enabled: boolean) => void;
  onDataChanged: () => void;
  onOpenAuthModal: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  lang,
  worker,
  onLanguageChange,
  isLowTextMode,
  onLowTextModeChange,
  onDataChanged,
  onOpenAuthModal
}) => {
  const t = getTranslation(lang);
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [minutesPerVisit, setMinutesPerVisit] = useState<number>(() => getMinutesPerVisitConfig());
  const [roleTemplate, setRoleTemplate] = useState<RoleTemplateId>(() => getRoleTemplateConfig());
  const [localLowText, setLocalLowText] = useState<boolean>(() => isLowTextMode ?? getBigButtonModeConfig());
  const lowTextActive = isLowTextMode ?? localLowText;
  const [soundCuesOn, setSoundCuesOn] = useState<boolean>(() => getSoundCuesEnabled());

  const handleLoadDemo = async () => {
    setBusy('load');
    setStatusMsg(null);
    try {
      const res = await loadDemoData();
      setStatusMsg({ ok: true, text: res.message });
      onDataChanged();
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message || 'Failed to load synthetic demo data' });
    } finally {
      setBusy(null);
    }
  };

  const handleClearDemo = async () => {
    setBusy('clear');
    setStatusMsg(null);
    try {
      const res = await clearDemoData();
      setStatusMsg({ ok: true, text: res.message });
      onDataChanged();
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message || 'Failed to clear demo data' });
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteAll = async () => {
    setBusy('wipe');
    setStatusMsg(null);
    try {
      const ok = await deleteAllData();
      setStatusMsg({
        ok,
        text: ok ? 'All local session and record data deleted.' : 'Could not delete data.'
      });
      onDataChanged();
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message || 'Failed to delete data' });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = accessCodeInput.trim();
    if (!code) return;
    setBusy('unlock');
    setStatusMsg(null);
    try {
      await unlockWorkspace(code);
      setAccessCodeInput('');
      setStatusMsg({ ok: true, text: 'Workspace unlocked via secure session cookie.' });
      onDataChanged();
    } catch (err: any) {
      setStatusMsg({ ok: false, text: err?.message || 'Invalid access code.' });
    } finally {
      setBusy(null);
    }
  };

  const handleLockWorkspace = async () => {
    setBusy('lock');
    await lockWorkspace();
    setStatusMsg({ ok: true, text: 'Workspace session locked.' });
    setBusy(null);
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.65rem', marginBottom: 4 }}>
            Workspace <span className="editorial-italic">settings</span>
          </h1>
          <p className="text-muted" style={{ fontSize: '0.92rem' }}>
            Manage worker profile, access code, and synthetic demo data for testing &amp; walkthroughs.
          </p>
        </div>
      </div>

      {statusMsg && (
        <div
          className="glass-panel"
          style={{
            padding: '12px 16px',
            marginBottom: 18,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            borderColor: statusMsg.ok ? 'var(--color-success-border)' : 'var(--color-danger-border)',
            color: statusMsg.ok ? 'var(--color-success-text)' : 'var(--color-danger-text)'
          }}
        >
          {statusMsg.ok ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{statusMsg.text}</span>
        </div>
      )}

      <div className="grid-2">
        {/* Language & Speech Setting (Feature 1) */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Sparkles size={20} color="var(--terracotta)" />
            <h2 style={{ fontSize: '1.15rem' }}>{t.languageSelect} App &amp; Voice Language</h2>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 12 }}>
            Drives UI labels, spoken replies, and STT defaults. {t.unlockNativeNotice}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {NATIVE_LANGUAGES.map((opt) => {
              const selected = lang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  data-testid={`settings-lang-${opt.code}`}
                  aria-pressed={selected}
                  onClick={() => {
                    onLanguageChange?.(opt.code);
                    setStatusMsg({ ok: true, text: `Language updated to ${opt.nativeLabel} (${opt.englishName}).` });
                  }}
                  className={selected ? 'btn-primary' : 'btn-secondary'}
                  style={{
                    minHeight: 44,
                    fontSize: '0.86rem',
                    background: selected ? 'var(--terracotta-gradient)' : undefined,
                    borderColor: selected ? 'transparent' : undefined
                  }}
                >
                  {opt.nativeLabel}
                </button>
              );
            })}
          </div>
        </section>

        {/* Demo Data Panel */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Sparkles size={20} color="var(--terracotta)" />
            <h2 style={{ fontSize: '1.15rem' }}>Synthetic Demo Data</h2>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 16 }}>
            Load clearly-tagged synthetic records (pregnancy visit, child fever visit, two beneficiaries in one session,
            and pending follow-ups) to test Review, Register, and Aaj Ka Hisaab. Never uses real beneficiary data.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              onClick={handleLoadDemo}
              disabled={busy !== null}
              className="btn-primary"
              style={{ background: 'var(--terracotta-gradient)', border: 'none' }}
            >
              {busy === 'load' ? <Loader2 size={16} className="spin" /> : <Database size={16} />}
              Load synthetic demo data
            </button>
            <button
              onClick={handleClearDemo}
              disabled={busy !== null}
              className="btn-secondary"
            >
              {busy === 'clear' ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />}
              Clear demo data
            </button>
          </div>
        </section>

        {/* Worker Account & Access Code */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <UserCheck size={20} color="var(--terracotta)" />
            <h2 style={{ fontSize: '1.15rem' }}>Worker Identity &amp; API Access</h2>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 14 }}>
            {worker
              ? `Signed in as ${worker.name} (${worker.role})${worker.village ? ` · ${worker.village}` : ''}`
              : 'Currently using default workspace. Register or sign in to isolate your records.'}
          </p>
          <button onClick={onOpenAuthModal} className="btn-secondary" style={{ marginBottom: 18 }}>
            {worker ? 'Switch / Manage Worker Account' : 'Register / Sign in as Worker'}
          </button>

          <form onSubmit={handleSaveCode} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Key size={16} color="var(--text-muted)" />
            <input
              type="password"
              value={accessCodeInput}
              onChange={(e) => setAccessCodeInput(e.target.value)}
              placeholder="Enter workspace access code"
              aria-label="Access code"
              style={{ flex: 1, minWidth: 180 }}
            />
            <button type="submit" disabled={busy !== null || !accessCodeInput.trim()} className="btn-secondary">
              {busy === 'unlock' ? 'Verifying...' : 'Unlock Session'}
            </button>
            <button type="button" onClick={handleLockWorkspace} disabled={busy !== null} className="btn-ghost">
              Lock
            </button>
          </form>
        </section>

        {/* Danger Zone */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: 8 }}>
            Paperwork Time-Saved Estimate
          </h2>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 12 }}>
            Adjust the estimated manual register minutes saved per visit (1–60 min). Shown on Home as a clearly labelled estimate.
          </p>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="number"
              min={1}
              max={60}
              data-testid="minutes-per-visit-input"
              aria-label="Estimated minutes saved per visit"
              value={minutesPerVisit}
              onChange={(e) => {
                const saved = setMinutesPerVisitConfig(Number(e.target.value));
                setMinutesPerVisit(saved);
              }}
              style={{ width: 96 }}
            />
            <span className="text-muted" style={{ fontSize: '0.86rem' }}>minutes per visit</span>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 44 }}
              onClick={() => setStatusMsg({ ok: true, text: `Saved estimate: ${minutesPerVisit} min per visit.` })}
            >
              Apply
            </button>
          </div>
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 6 }}>Worker Field Template</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['ASHA', 'ANM', 'Anganwadi'] as RoleTemplateId[]).map((rid) => (
                <button
                  key={rid}
                  type="button"
                  onClick={() => {
                    const saved = setRoleTemplateConfig(rid);
                    setRoleTemplate(saved);
                    setStatusMsg({ ok: true, text: `Role template set to ${ROLE_TEMPLATES[saved].title}.` });
                  }}
                  className={roleTemplate === rid ? 'btn-primary' : 'btn-secondary'}
                  style={{ minHeight: 40, fontSize: '0.82rem' }}
                >
                  {rid}
                </button>
              ))}
            </div>
          </div>
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Big-Button Low-Text Mode</div>
              <div className="text-muted" style={{ fontSize: '0.8rem' }}>Larger 56px+ buttons with fewer descriptive words.</div>
            </div>
            <button
              type="button"
              data-testid="settings-low-text-toggle"
              aria-pressed={lowTextActive}
              onClick={() => {
                const next = setBigButtonModeConfig(!lowTextActive);
                setLocalLowText(next);
                onLowTextModeChange?.(next);
                setStatusMsg({ ok: true, text: `Big-Button Low-Text Mode ${next ? 'enabled' : 'disabled'}.` });
              }}
              className={lowTextActive ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 44 }}
            >
              {lowTextActive ? 'Enabled (Large Targets)' : 'Enable Big Buttons'}
            </button>
          </div>
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Listening &amp; Saved Sound Cues</div>
              <div className="text-muted" style={{ fontSize: '0.8rem' }}>Subtle tones when recording starts or drafts save (never overlaps TTS).</div>
            </div>
            <button
              type="button"
              data-testid="settings-sound-cues-toggle"
              aria-pressed={soundCuesOn}
              onClick={() => {
                const next = setSoundCuesEnabled(!soundCuesOn);
                setSoundCuesOn(next);
                setStatusMsg({ ok: true, text: `Sound cues ${next ? 'enabled' : 'muted'}.` });
              }}
              className={soundCuesOn ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 44 }}
            >
              {soundCuesOn ? 'Sound Cues: On' : 'Sound Cues: Muted'}
            </button>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <h2 style={{ fontSize: '1.1rem', color: 'var(--color-danger)', marginBottom: 8 }}>
            Reset Local Workspace
          </h2>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 14 }}>
            Delete all sessions, extracted records, and follow-ups from the server store.
          </p>
          <button
            onClick={handleDeleteAll}
            disabled={busy !== null}
            className="btn-secondary"
            style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger-border)' }}
          >
            <Trash2 size={16} /> Delete all local data
          </button>
        </section>
      </div>
    </div>
  );
};
