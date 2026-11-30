import React, { useState, useEffect } from 'react';
import { Language, translations } from '../i18n';
import {
  addMemoryItemApi,
  deleteAllData,
  deleteMemoryItem,
  getMemorySuggestions,
  listMemory,
  runMemoryRoundtripTest,
  searchMemoryApi
} from '../api';
import { MemoryItem } from '@bolbahi/core';
import {
  Database,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  BookOpen,
  Sparkles,
  Search,
  Plus,
  MapPin,
  CheckCircle2,
  XCircle,
  Loader2,
  PlayCircle
} from 'lucide-react';

interface MemoryScreenProps {
  lang: Language;
  onDataReset: () => void;
}

export const MemoryScreen: React.FC<MemoryScreenProps> = ({ lang, onDataReset }) => {
  const t = translations[lang] || translations.en;

  const [memoryItems, setMemoryItems] = useState<MemoryItem[]>([]);
  const [suggestions, setSuggestions] = useState<Array<{ id: string; kind: 'term' | 'place' | 'preference'; text: string }>>([]);
  const [backendInfo, setBackendInfo] = useState<string>('Checking vector store...');
  const [searchQuery, setSearchQuery] = useState('');
  const [newKind, setNewKind] = useState<'term' | 'place' | 'preference'>('term');
  const [newText, setNewText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [roundtripTesting, setRoundtripTesting] = useState(false);
  const [roundtripResult, setRoundtripResult] = useState<{
    ok: boolean;
    storage: string;
    embeddingProvider: string;
    steps: Array<{ step: string; ok: boolean; detail: string }>;
  } | null>(null);

  const handleRoundtripTest = async () => {
    setRoundtripTesting(true);
    setErrorMsg(null);
    try {
      const res = await runMemoryRoundtripTest();
      setRoundtripResult(res);
    } catch (err: any) {
      setRoundtripResult({
        ok: false,
        storage: 'unknown',
        embeddingProvider: 'unknown',
        steps: [{ step: 'Memory round-trip API call', ok: false, detail: err.message }]
      });
    } finally {
      setRoundtripTesting(false);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [items, sug] = await Promise.all([listMemory(), getMemorySuggestions()]);
      setMemoryItems(items);
      setSuggestions(sug.suggestions);
      setBackendInfo(sug.statusMessage);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    setErrorMsg(null);
    try {
      await addMemoryItemApi(newKind, newText.trim());
      setNewText('');
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not add memory item');
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      loadAll();
      return;
    }
    const results = await searchMemoryApi(searchQuery.trim());
    setMemoryItems(results);
  };

  const handleApproveSuggestion = async (s: { kind: 'term' | 'place' | 'preference'; text: string }) => {
    setErrorMsg(null);
    try {
      await addMemoryItemApi(s.kind, s.text);
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteItem = async (id: string) => {
    await deleteMemoryItem(id);
    await loadAll();
  };

  const handleDeleteAll = async () => {
    if (window.confirm(t.deleteConfirm)) {
      await deleteAllData();
      onDataReset();
      await loadAll();
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <span className="badge badge-info" style={{ marginBottom: 8 }}>
            <Database size={12} /> {backendInfo}
          </span>
          <h2 style={{ fontSize: '1.7rem', fontWeight: 800 }}>{t.memTitle}</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', marginTop: 4 }}>
            PostgreSQL + pgvector semantic vocabulary & approved location memory. Strictly isolated from beneficiary health records.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            onClick={handleRoundtripTest}
            disabled={roundtripTesting}
            className="btn-secondary"
          >
            {roundtripTesting ? <Loader2 size={16} className="spin" /> : <PlayCircle size={16} />}
            Test Memory (Write â†’ Read â†’ Search)
          </button>
          <button onClick={handleDeleteAll} className="btn-secondary" style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger-border)' }}>
            <Trash2 size={16} /> {t.deleteAllData}
          </button>
        </div>
      </div>

      {roundtripResult && (
        <div
          className="surface-card"
          style={{
            padding: 16,
            marginBottom: 18,
            borderColor: roundtripResult.ok ? 'var(--color-success-border)' : 'var(--color-danger-border)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, color: roundtripResult.ok ? 'var(--color-success-text)' : 'var(--color-danger-text)' }}>
              {roundtripResult.ok ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              Memory Round-Trip {roundtripResult.ok ? 'PASSED' : 'FAILED'}
            </strong>
            <span className="text-muted" style={{ fontSize: '0.8rem' }}>
              {roundtripResult.storage} Â· embeddings: {roundtripResult.embeddingProvider}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
            {roundtripResult.steps.map((s, i) => (
              <div key={i} style={{ fontSize: '0.82rem', padding: '6px 10px', borderRadius: 10, background: 'var(--bg-subtle)' }}>
                {s.ok ? 'âœ…' : 'âŒ'} <strong>{s.step}</strong>: {s.detail}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Strict Privacy & Memory Separation Notice */}
      <div className="surface-card" style={{ marginBottom: 20, borderLeft: '4px solid var(--color-success)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 8 }}>
          <ShieldCheck size={18} color="var(--color-success)" />
          <span>Memory Separation & Zero-PII Safeguards</span>
        </div>
        <ul style={{ paddingLeft: 20, margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          <li><strong>No Sensitive Beneficiary Data:</strong> Patient names, phone numbers, Aadhaar IDs, and clinical conditions are blocked from general vector memory.</li>
          <li><strong>User-Isolated:</strong> Approved local terms, village names, and preferences are scoped to the active worker.</li>
          <li><strong>Deterministic Persistence:</strong> Saved in PostgreSQL + pgvector (or local vector store when PostgreSQL is unconfigured).</li>
        </ul>
      </div>

      {errorMsg && (
        <div className="badge badge-danger" style={{ width: '100%', padding: '10px 14px', borderRadius: 8, marginBottom: 16 }}>
          <AlertTriangle size={15} /> {errorMsg}
        </div>
      )}

      <div className="grid-2" style={{ marginBottom: 22 }}>
        {/* Add & Search */}
        <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={17} color="var(--brand-blue)" />
            Add Approved Term or Place
          </h3>
          <form onSubmit={handleAdd} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select value={newKind} onChange={(e) => setNewKind(e.target.value as any)} style={{ width: 'auto', minWidth: 120 }}>
              <option value="term">Term</option>
              <option value="place">Village / Place</option>
              <option value="preference">Preference</option>
            </select>
            <input
              type="text"
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="e.g. VHND, Kalyanpur Sub-centre..."
              style={{ flex: 1, minWidth: 180 }}
            />
            <button type="submit" className="btn-primary" style={{ minHeight: 40 }}>
              <Plus size={16} /> Add
            </button>
          </form>

          <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8, borderTop: '1px solid var(--border-rule)', paddingTop: 12 }}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Semantic search memory..."
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-blue" style={{ minHeight: 40 }}>
              <Search size={15} /> Search
            </button>
            {searchQuery && (
              <button type="button" onClick={() => { setSearchQuery(''); loadAll(); }} className="btn-secondary" style={{ minHeight: 40 }}>
                Reset
              </button>
            )}
          </form>
        </div>

        {/* Suggested Non-Sensitive Vocabulary */}
        <div className="surface-card">
          <h3 style={{ fontSize: '1.05rem', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={17} color="var(--vermilion)" />
            Suggested Frontline Vocabulary ({suggestions.length})
          </h3>
          {suggestions.length === 0 ? (
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>All default suggestions are already approved.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {suggestions.map((s) => (
                <div key={s.id} style={{ padding: '8px 12px', borderRadius: 8, backgroundColor: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.88rem' }}>
                    <strong>[{s.kind}]</strong> {s.text}
                  </span>
                  <button onClick={() => handleApproveSuggestion(s)} className="btn-secondary" style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}>
                    Approve
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Stored Memory Items */}
      <div className="surface-card" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ fontSize: '1.1rem' }}>{t.approvedTerms} ({memoryItems.length})</h3>
          <button onClick={handleDeleteAll} className="btn-secondary" style={{ minHeight: 36, color: 'var(--color-danger)', borderColor: 'var(--color-danger-border)' }}>
            <Trash2 size={15} /> {t.deleteAllData}
          </button>
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading memory items...</p>
        ) : memoryItems.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No memory items stored.</p>
        ) : (
          <div className="grid-3" style={{ gap: 10 }}>
            {memoryItems.map((item) => (
              <div key={item.id} style={{ padding: '12px 14px', borderRadius: 10, backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    {item.kind === 'place' && <MapPin size={14} color="var(--vermilion)" />}
                    {item.text}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {item.kind} {item.similarityScore !== undefined ? `Â· Match ${(item.similarityScore * 100).toFixed(0)}%` : ''}
                  </div>
                </div>
                <button onClick={() => handleDeleteItem(item.id)} className="btn-ghost" title={t.deleteItem} style={{ color: 'var(--color-danger)' }}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

