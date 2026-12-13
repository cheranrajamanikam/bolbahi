import React, { useState, useEffect, useCallback } from 'react';
import { formatLocalizedNumber, getTranslation, Language, NATIVE_LANGUAGES } from '../i18n';
import {
  clearDemoData,
  deleteAllData,
  loadDemoData,
  lockWorkspace,
  unlockWorkspace
} from '../api';
import { WorkerProfile } from '@bolbahi/core';
import {
  getMicDeviceIdConfig,
  getMinutesPerVisitConfig,
  getRoleTemplateConfig,
  ROLE_TEMPLATES,
  RoleTemplateId,
  setMicDeviceIdConfig,
  setMinutesPerVisitConfig,
  setRoleTemplateConfig
} from '../preferences';
import { getSoundCuesEnabled, setSoundCuesEnabled } from '../soundCues';
import {
  Database,
  Trash2,
  Key,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UserCheck,
  Mic,
  RefreshCw
} from 'lucide-react';

interface SettingsScreenProps {
  lang: Language;
  worker: WorkerProfile | null;
  onLanguageChange?: (lang: Language) => void;
  onDataChanged: () => void;
  onOpenAuthModal: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  lang,
  worker,
  onLanguageChange,
  onDataChanged,
  onOpenAuthModal
}) => {
  const t = getTranslation(lang);
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [minutesPerVisit, setMinutesPerVisit] = useState<number>(() => getMinutesPerVisitConfig());
  const [roleTemplate, setRoleTemplate] = useState<RoleTemplateId>(() => getRoleTemplateConfig());
  const [soundCuesOn, setSoundCuesOn] = useState<boolean>(() => getSoundCuesEnabled());
  const [micDevices, setMicDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>(() => getMicDeviceIdConfig());

  const refreshMicDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `${t.micDeviceHeading} #${idx + 1}`
        }));
      setMicDevices(audioInputs);
    } catch {
      // Permission or device enumeration unavailable
    }
  }, [t.micDeviceHeading]);

  useEffect(() => {
    refreshMicDevices();
  }, [refreshMicDevices]);

  const handleLoadDemo = async () => {
    setBusy('load');
    setStatusMsg(null);
    try {
      const res = await loadDemoData();
      setStatusMsg({ ok: true, text: res.message });
      onDataChanged();
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message || t.demoDataHeading });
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
      setStatusMsg({ ok: false, text: e.message || t.clearDemoBtn });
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
        text: ok ? t.deleteAllLocalBtn : t.resetWorkspaceHeading
      });
      onDataChanged();
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message || t.deleteAllLocalBtn });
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
      setStatusMsg({ ok: true, text: t.unlockSessionBtn });
      onDataChanged();
    } catch (err: any) {
      setStatusMsg({ ok: false, text: err?.message || t.codePlaceholder });
    } finally {
      setBusy(null);
    }
  };

  const handleLockWorkspace = async () => {
    setBusy('lock');
    await lockWorkspace();
    setStatusMsg({ ok: true, text: t.lockBtn });
    setBusy(null);
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.65rem', marginBottom: 4 }}>
            {t.settingsTitleMain} <span className="editorial-italic">{t.settingsTitleAccent}</span>
          </h1>
          <p className="text-muted" style={{ fontSize: '0.92rem' }}>
            {t.settingsSubtitle}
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
        {/* Language & Speech Setting */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Sparkles size={20} color="var(--terracotta)" />
            <h2 style={{ fontSize: '1.15rem' }}>{t.appVoiceLanguageHeading}</h2>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 12 }}>
            {t.languageSettingsDesc} {t.unlockNativeNotice}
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
                    setStatusMsg({ ok: true, text: `${opt.nativeLabel} (${opt.englishName})` });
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

        {/* Microphone Device Selector & Far-Field Capture (Task 3) */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Mic size={20} color="var(--terracotta)" />
            <h2 style={{ fontSize: '1.15rem' }}>{t.micDeviceHeading}</h2>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 12 }}>
            {t.micDeviceDesc}
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <select
              data-testid="settings-mic-select"
              aria-label={t.micDeviceHeading}
              value={selectedMicId}
              onChange={(e) => {
                const next = setMicDeviceIdConfig(e.target.value);
                setSelectedMicId(next);
                setStatusMsg({ ok: true, text: next ? `${t.micDeviceHeading}: ${next.slice(0, 12)}` : t.micSystemDefault });
              }}
              style={{ flex: 1, minWidth: 190 }}
            >
              <option value="">{t.micSystemDefault}</option>
              {micDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="settings-refresh-mics-btn"
              onClick={refreshMicDevices}
              className="btn-secondary"
              style={{ minHeight: 44 }}
            >
              <RefreshCw size={15} /> {t.refreshMicsBtn}
            </button>
          </div>
          <p className="text-muted" style={{ fontSize: '0.78rem', margin: 0 }}>
            {t.micHardwareHonestNote}
          </p>
        </section>

        {/* Demo Data Panel */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Sparkles size={20} color="var(--terracotta)" />
            <h2 style={{ fontSize: '1.15rem' }}>{t.demoDataHeading}</h2>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 16 }}>
            {t.demoDataDesc}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              onClick={handleLoadDemo}
              disabled={busy !== null}
              className="btn-primary"
              style={{ background: 'var(--terracotta-gradient)', border: 'none' }}
            >
              {busy === 'load' ? <Loader2 size={16} className="spin" /> : <Database size={16} />}
              {t.loadDemoBtn}
            </button>
            <button
              onClick={handleClearDemo}
              disabled={busy !== null}
              className="btn-secondary"
            >
              {busy === 'clear' ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />}
              {t.clearDemoBtn}
            </button>
          </div>
        </section>

        {/* Worker Account & Access Code */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <UserCheck size={20} color="var(--terracotta)" />
            <h2 style={{ fontSize: '1.15rem' }}>{t.workerIdentityHeading}</h2>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 14 }}>
            {worker
              ? `${t.signedInAsPrefix} ${worker.name} (${worker.role})${worker.village ? ` · ${worker.village}` : ''}`
              : t.defaultWorkspaceDesc}
          </p>
          <button onClick={onOpenAuthModal} className="btn-secondary" style={{ marginBottom: 18 }}>
            {worker ? t.manageAccountBtn : t.registerSignInBtn}
          </button>

          <form onSubmit={handleSaveCode} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Key size={16} color="var(--text-muted)" />
            <input
              type="password"
              value={accessCodeInput}
              onChange={(e) => setAccessCodeInput(e.target.value)}
              placeholder={t.codePlaceholder}
              aria-label={t.accessCode}
              style={{ flex: 1, minWidth: 180 }}
            />
            <button type="submit" disabled={busy !== null || !accessCodeInput.trim()} className="btn-secondary">
              {busy === 'unlock' ? t.verifyingBtn : t.unlockSessionBtn}
            </button>
            <button type="button" onClick={handleLockWorkspace} disabled={busy !== null} className="btn-ghost">
              {t.lockBtn}
            </button>
          </form>
        </section>

        {/* Preferences & Templates */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: 8 }}>
            {t.timeSavedHeading}
          </h2>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 12 }}>
            {t.timeSavedDesc}
          </p>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="number"
              min={1}
              max={60}
              data-testid="minutes-per-visit-input"
              aria-label={t.minutesPerVisitInputLabel}
              value={minutesPerVisit}
              onChange={(e) => {
                const saved = setMinutesPerVisitConfig(Number(e.target.value));
                setMinutesPerVisit(saved);
              }}
              style={{ width: 96 }}
            />
            <span className="text-muted" style={{ fontSize: '0.86rem' }}>{t.minutesPerVisitInputLabel}</span>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 44 }}
              onClick={() => setStatusMsg({ ok: true, text: `${formatLocalizedNumber(minutesPerVisit, lang)} ${t.minutesPerVisitInputLabel}` })}
            >
              {t.applyBtn}
            </button>
          </div>
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 6 }}>{t.workerFieldTemplateLabel}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['ASHA', 'ANM', 'Anganwadi'] as RoleTemplateId[]).map((rid) => (
                <button
                  key={rid}
                  type="button"
                  onClick={() => {
                    const saved = setRoleTemplateConfig(rid);
                    setRoleTemplate(saved);
                    setStatusMsg({ ok: true, text: ROLE_TEMPLATES[saved].title });
                  }}
                  className={roleTemplate === rid ? 'btn-primary' : 'btn-secondary'}
                  style={{ minHeight: 40, fontSize: '0.82rem' }}
                >
                  {rid === 'ASHA' ? t.roleAsha : rid === 'ANM' ? t.roleAnm : t.roleAnganwadi}
                </button>
              ))}
            </div>
          </div>
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{t.soundCuesHeading}</div>
              <div className="text-muted" style={{ fontSize: '0.8rem' }}>{t.soundCuesDesc}</div>
            </div>
            <button
              type="button"
              data-testid="settings-sound-cues-toggle"
              aria-pressed={soundCuesOn}
              onClick={() => {
                const next = setSoundCuesEnabled(!soundCuesOn);
                setSoundCuesOn(next);
                setStatusMsg({ ok: true, text: next ? t.soundCuesOn : t.soundCuesMuted });
              }}
              className={soundCuesOn ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 44 }}
            >
              {soundCuesOn ? t.soundCuesOn : t.soundCuesMuted}
            </button>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="glass-panel" style={{ padding: 22 }}>
          <h2 style={{ fontSize: '1.1rem', color: 'var(--color-danger)', marginBottom: 8 }}>
            {t.resetWorkspaceHeading}
          </h2>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: 14 }}>
            {t.resetWorkspaceDesc}
          </p>
          <button
            onClick={handleDeleteAll}
            disabled={busy !== null}
            className="btn-secondary"
            style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger-border)' }}
          >
            <Trash2 size={16} /> {t.deleteAllLocalBtn}
          </button>
        </section>
      </div>
    </div>
  );
};
