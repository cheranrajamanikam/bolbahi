import React, { useState, useCallback, useEffect } from 'react';
import {
  Wifi,
  WifiOff,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Mic,
  Volume2,
  Brain,
  Server,
  Shield,
  Database,
  Layers,
  HelpCircle,
  AlertTriangle
} from 'lucide-react';
import { getHealthIntegrations } from '../api';
import { formatLocalizedDate, formatLocalizedNumber, getTranslation, Language } from '../i18n';

interface IntegrationResult {
  status: string;
  configured: boolean;
  latencyMs?: number;
  error?: string;
  detail?: string;
  checkedAt: string;
  activeStorageProvider?: string;
  liveConnectionTest?: boolean;
  migrationStatus?: string;
  migrationVersion?: string | null;
  lastSuccessfulConnectionAt?: string | null;
}

const SERVICE_META: Record<string, { label: string; description: string; icon: React.FC<any> }> = {
  gemini: { label: 'Google Gemini', description: 'LLM conversation, extraction & summary enhancement', icon: Brain },
  openai: { label: 'OpenAI', description: 'Optional configurable LLM provider', icon: Brain },
  groq: { label: 'Groq', description: 'Optional fast-inference LLM provider', icon: Brain },
  sarvamStt: { label: 'Sarvam AI — Speech-to-Text', description: 'Indian language & Hinglish transcription (saaras:v3)', icon: Mic },
  sarvamTts: { label: 'Sarvam AI — Text-to-Speech', description: 'Indian language voice synthesis (bulbul)', icon: Volume2 },
  postgres: { label: 'PostgreSQL Database', description: 'Relational persistence for workers, sessions & records', icon: Database },
  pgvector: { label: 'pgvector Extension', description: 'Vector similarity search for non-sensitive memory', icon: Layers },
  embeddings: { label: 'Embedding Provider', description: 'Independent vector embedding service (Gemini / OpenAI / Local)', icon: Layers },
  backend: { label: 'BolBahi Backend Server', description: 'Express API & deterministic rules engine', icon: Server },
  serverAuth: { label: 'Server Access Control', description: 'BOLBAHI_ACCESS_CODE & worker token verification', icon: Shield },
  frontendConnectivity: { label: 'Frontend-to-Backend', description: 'Live browser-to-API round-trip connectivity', icon: Wifi }
};

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { cls: string; icon: React.FC<any> }> = {
    HEALTHY: { cls: 'badge-success', icon: CheckCircle2 },
    DEGRADED: { cls: 'badge-warning', icon: AlertTriangle },
    UNAVAILABLE: { cls: 'badge-danger', icon: WifiOff },
    NOT_CONFIGURED: { cls: 'badge-neutral', icon: HelpCircle },
    TESTING: { cls: 'badge-info', icon: Clock }
  };
  const cfg = map[status] || map.TESTING;
  const Icon = cfg.icon;
  return (
    <span className={`badge ${cfg.cls}`}>
      <Icon size={13} />
      {status}
    </span>
  );
}

export const HealthDashboardScreen: React.FC<{ lang?: Language }> = ({ lang = 'en' }) => {
  const t = getTranslation(lang);
  const [results, setResults] = useState<Record<string, IntegrationResult> | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const runHealthCheck = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const data = await getHealthIntegrations();
      setResults(data.integrations);
      setLastChecked(data.timestamp);
    } catch (err: any) {
      setFetchError(err.message || 'Failed to contact backend health endpoint');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    runHealthCheck();
  }, [runHealthCheck]);

  const keys = Object.keys(SERVICE_META);
  const healthyCount = results ? keys.filter((k) => results[k]?.status === 'HEALTHY').length : 0;
  const sttRuntime =
    results?.sarvamStt?.status === 'HEALTHY'
      ? 'Sarvam STT (saaras:v3)'
      : 'Browser Voice Fallback';
  const storageRuntime =
    results?.postgres?.activeStorageProvider === 'postgresql' || results?.postgres?.status === 'HEALTHY'
      ? 'PostgreSQL'
      : results?.postgres?.activeStorageProvider === 'json'
        ? 'Local Store (JSON)'
        : results?.postgres?.status === 'UNAVAILABLE'
          ? 'Storage Unavailable'
          : 'Local Store';

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 style={{ fontSize: '1.7rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Wifi size={24} color="var(--brand-blue)" />
            {t.healthTitle}
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', marginTop: 4 }}>
            {t.healthSubtitle}
          </p>
        </div>

        <button onClick={runHealthCheck} disabled={loading} className="btn-primary">
          <RefreshCw size={16} className={loading ? 'spinner' : ''} style={loading ? { border: 'none' } : undefined} />
          <span>{loading ? t.testingIntegrationsBtn : t.testIntegrationsBtn}</span>
        </button>
      </div>

      {fetchError && (
        <div className="badge badge-danger" style={{ width: '100%', padding: '12px 16px', borderRadius: 10, marginBottom: 16 }}>
          <AlertCircle size={16} /> {fetchError}
        </div>
      )}

      {results && (
        <div className="surface-card" style={{ marginBottom: 20, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600 }}>
              {formatLocalizedNumber(healthyCount, lang)} / {formatLocalizedNumber(keys.length, lang)} {t.servicesHealthySuffix}
            </span>
            <span data-testid="diagnostics-runtime-badge" className="badge badge-info" style={{ fontSize: '0.76rem' }}>
              {sttRuntime} · {storageRuntime}
            </span>
          </div>
          {lastChecked && (
            <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {t.lastVerifiedPrefix} {formatLocalizedDate(lastChecked, lang, { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
      )}

      <div className="grid-2">
        {keys.map((key) => {
          const meta = SERVICE_META[key];
          const res = results?.[key];
          const Icon = meta.icon;
          return (
            <div key={key} className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: 8,
                    backgroundColor: 'var(--brand-blue-light)', color: 'var(--brand-blue)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                  }}>
                    <Icon size={18} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{meta.label}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{meta.description}</div>
                  </div>
                </div>
                <StatusBadge status={loading ? 'TESTING' : (res?.status || 'NOT_CONFIGURED')} />
              </div>

              {res && (
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-secondary)', borderTop: '1px solid var(--border-rule)', paddingTop: 8 }}>
                  <span><strong>{t.configuredLabel}</strong> {res.configured ? t.yesLabel : t.noLabel}</span>
                  {res.latencyMs !== undefined && <span><strong>{t.latencyLabel}</strong> {formatLocalizedNumber(res.latencyMs, lang)}ms</span>}
                  {res.activeStorageProvider && <span><strong>{t.storageLabel}</strong> {res.activeStorageProvider}</span>}
                  {res.liveConnectionTest !== undefined && <span><strong>{t.liveQueryLabel}</strong> {res.liveConnectionTest ? 'PASS' : 'FAIL'}</span>}
                  {res.migrationStatus && (
                    <span>
                      <strong>Migrations:</strong> {res.migrationStatus}
                      {res.migrationVersion ? ` (${res.migrationVersion})` : ''}
                    </span>
                  )}
                  {res.lastSuccessfulConnectionAt && (
                    <span><strong>Last OK:</strong> {new Date(res.lastSuccessfulConnectionAt).toLocaleTimeString()}</span>
                  )}
                </div>
              )}
              {res?.detail && <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>{res.detail}</p>}
              {res?.error && (
                <div style={{ padding: '8px 10px', borderRadius: 8, backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger-text)', fontSize: '0.8rem' }}>
                  {res.error}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
