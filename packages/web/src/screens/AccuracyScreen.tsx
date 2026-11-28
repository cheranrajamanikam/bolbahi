import React, { useState, useEffect } from 'react';
import { Language } from '../i18n';
import { getEvalReport } from '../api';

interface AccuracyScreenProps {
  lang: Language;
}

export const AccuracyScreen: React.FC<AccuracyScreenProps> = () => {
  const [reportMarkdown, setReportMarkdown] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchReport = async () => {
      try {
        const res = await getEvalReport();
        setReportMarkdown(res.markdown);
      } catch {
        setReportMarkdown('# Report error\nCould not fetch evaluation report.');
      } finally {
        setLoading(false);
      }
    };
    fetchReport();
  }, []);

  return (
    <div style={{ maxWidth: 950, margin: '24px auto', padding: '0 16px' }}>
      {/* Limits & Non-Diagnostic Disclaimer */}
      <div className="khata-card" style={{ marginBottom: 24, borderLeftColor: '#DC2626' }}>
        <h2 style={{ fontSize: '1.4rem', color: '#DC2626', marginBottom: 10 }}>
          ⚠️ How Bolbahi Can Be Wrong & Limits of Use
        </h2>
        <div style={{ fontSize: '0.95rem', lineHeight: 1.6, color: 'var(--text-ink)' }}>
          <p style={{ marginBottom: 10 }}>
            <strong>1. Administrative Tool Only:</strong> Bolbahi is designed exclusively to assist frontline health workers in documenting visits and filing register accounts. <strong>It is NOT a diagnostic tool, symptom checker, or clinical decision support system.</strong>
          </p>
          <p style={{ marginBottom: 10 }}>
            <strong>2. Synthetic Benchmark Context:</strong> All evaluation scores reported below derive from a synthetic benchmark test set of 42 transcripts (86 visits). Real-world dialectal testing across rural India (Bhojpuri, Bundeli, Maithili) has not yet been conducted.
          </p>
          <p style={{ marginBottom: 10 }}>
            <strong>3. Clinician Review Notice:</strong> While danger signs are drawn from official MoHFW Dakshata and HBYC documents, Hindi and Hinglish lexical match patterns were curated by engineers and <strong>require formal validation and review by public health medical officers before field rollout.</strong>
          </p>
          <p>
            <strong>4. Phonetic Name Ambiguities:</strong> Phonetically close names (e.g. Sunita vs. Savita) can be conflated by speech engines. Bolbahi checks for similar names and warns the worker, but manual review is always mandatory.
          </p>
        </div>
      </div>

      {/* Synthetic Benchmark Report */}
      <div className="khata-card">
        <h3 style={{ fontSize: '1.3rem', marginBottom: 12 }}>
          📊 Evaluation Benchmark Report (Synthetic Test Set: N=42)
        </h3>

        {loading ? (
          <p>Loading benchmark report...</p>
        ) : (
          <div style={{
            fontSize: '0.95rem',
            lineHeight: 1.6,
            backgroundColor: 'var(--bg-card-alt)',
            padding: 18,
            borderRadius: 6,
            border: '1px solid var(--border-rule)',
            whiteSpace: 'pre-wrap',
            fontFamily: 'monospace'
          }}>
            {reportMarkdown}
          </div>
        )}
      </div>
    </div>
  );
};
