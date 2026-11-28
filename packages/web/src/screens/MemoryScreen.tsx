import React, { useState, useEffect } from 'react';
import { Language, translations } from '../i18n';
import { listMemory, deleteMemoryItem, deleteAllData } from '../api';
import { MemoryItem } from '@bolbahi/core';

interface MemoryScreenProps {
  lang: Language;
  onDataReset: () => void;
}

export const MemoryScreen: React.FC<MemoryScreenProps> = ({ lang, onDataReset }) => {
  const t = translations[lang];

  const [memoryItems, setMemoryItems] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMemory = async () => {
    setLoading(true);
    try {
      const list = await listMemory();
      setMemoryItems(list);
    } catch {
      // Ignored
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMemory();
  }, []);

  const handleDeleteItem = async (id: string) => {
    await deleteMemoryItem(id);
    loadMemory();
  };

  const handleDeleteAll = async () => {
    if (window.confirm(t.deleteConfirm)) {
      await deleteAllData();
      onDataReset();
      loadMemory();
    }
  };

  return (
    <div style={{ maxWidth: 850, margin: '24px auto', padding: '0 16px' }}>
      <div className="khata-card" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: '1.5rem', marginBottom: 6 }}>{t.memTitle}</h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>{t.memSubtitle}</p>

        {/* Rules of Memory Notice */}
        <div style={{
          backgroundColor: 'var(--bg-card-alt)',
          border: '1px solid var(--border-khata)',
          borderRadius: 6,
          padding: '12px 16px',
          marginBottom: 20,
          fontSize: '0.9rem',
          lineHeight: 1.5
        }}>
          <strong>🔒 Non-Negotiable Memory Rules:</strong>
          <ul style={{ paddingLeft: 18, marginTop: 6 }}>
            <li>Memory never holds identifiable patient data, names, or individual health records.</li>
            <li>Memory never overrides what the health worker is speaking right now.</li>
            <li>Local file store is authoritative; Hindsight suggestions require explicit worker approval.</li>
          </ul>
        </div>

        {/* Approved Terms List */}
        <h3 style={{ fontSize: '1.15rem', marginBottom: 12 }}>
          📚 {t.approvedTerms}
        </h3>

        {loading ? (
          <p>Loading terms...</p>
        ) : memoryItems.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No custom terms saved yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 24 }}>
            {memoryItems.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: '10px 14px',
                  backgroundColor: 'var(--bg-card-alt)',
                  borderRadius: 4,
                  border: '1px solid var(--border-rule)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div>
                  <strong style={{ fontSize: '1rem' }}>{item.text}</strong>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginLeft: 8 }}>
                    ({item.kind} · {item.source})
                  </span>
                </div>
                <button
                  onClick={() => handleDeleteItem(item.id)}
                  className="btn-secondary"
                  style={{ padding: '4px 10px', minHeight: 32, fontSize: '0.8rem', color: '#DC2626' }}
                >
                  🗑️ {t.deleteItem}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Danger Zone: One-Click Wipe All Data */}
        <div style={{ borderTop: '2px solid #FEE2E2', paddingTop: 20, marginTop: 24 }}>
          <h4 style={{ color: '#DC2626', marginBottom: 8 }}>Danger Zone</h4>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Permanently delete all sessions, drafts, records, and local memory items.
          </p>
          <button
            onClick={handleDeleteAll}
            className="btn-primary"
            style={{ backgroundColor: '#DC2626', borderColor: '#B91C1C' }}
          >
            ⚠️ {t.deleteAllData}
          </button>
        </div>
      </div>
    </div>
  );
};
