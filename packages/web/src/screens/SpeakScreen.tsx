import React, { useState, useRef, useEffect } from 'react';
import { Language, translations } from '../i18n';
import { createSession, transcribeChunk } from '../api';
import { BeneficiaryRecord, DayCloseSummary, Reconciliation, Session } from '@bolbahi/core';

interface SpeakScreenProps {
  lang: Language;
  onSessionReady: (data: {
    session: Session;
    records: BeneficiaryRecord[];
    reconciliation: Reconciliation;
    summary: DayCloseSummary;
  }) => void;
}

export const SpeakScreen: React.FC<SpeakScreenProps> = ({ lang, onSessionReady }) => {
  const t = translations[lang];

  const [consentGiven, setConsentGiven] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<'hi' | 'en' | 'hinglish'>('hinglish');
  const [isRecording, setIsRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [chunkStatus, setChunkStatus] = useState({ total: 0, processed: 0 });
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showTypeInput, setShowTypeInput] = useState(false);
  const [typedText, setTypedText] = useState('');

  const timerRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const speechRecognitionRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      stopMediaTracks();
    };
  }, []);

  const stopMediaTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
    }
  };

  const startRecording = async () => {
    if (!consentGiven) {
      setErrorMsg(t.consentText);
      return;
    }
    setErrorMsg(null);
    setTranscript('');
    setRecordDuration(0);
    setChunkStatus({ total: 0, processed: 0 });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // 1. Setup Audio Meter
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioContextRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;

      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const updateMeter = () => {
        if (!isRecording && !streamRef.current) return;
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        const avg = sum / dataArray.length;
        setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
        requestAnimationFrame(updateMeter);
      };
      requestAnimationFrame(updateMeter);

      // 2. Setup Browser Speech Recognition Fallback for live transcript
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = selectedLanguage === 'en' ? 'en-IN' : 'hi-IN';

        recognition.onresult = (event: any) => {
          let current = '';
          for (let i = 0; i < event.results.length; i++) {
            current += event.results[i][0].transcript + ' ';
          }
          setTranscript(current.trim());
        };
        recognition.onerror = () => {};
        recognition.start();
        speechRecognitionRef.current = recognition;
      }

      // 3. MediaRecorder chunking (20-second chunks for Sarvam STT compatibility)
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = async (e) => {
        if (e.data.size > 0) {
          setChunkStatus(prev => ({ ...prev, total: prev.total + 1 }));
          try {
            const res = await transcribeChunk(e.data, selectedLanguage === 'en' ? 'en-IN' : 'hi-IN');
            if (res.transcript) {
              setTranscript(prev => (prev ? `${prev} ${res.transcript}` : res.transcript));
            }
          } catch {
            // Handled via fallback or local speech recognition
          } finally {
            setChunkStatus(prev => ({ ...prev, processed: prev.processed + 1 }));
          }
        }
      };

      recorder.start(20000); // 20-second chunk slices
      setIsRecording(true);

      timerRef.current = setInterval(() => {
        setRecordDuration(d => d + 1);
      }, 1000);

    } catch (err: any) {
      setErrorMsg('Microphone access denied or unavailable: ' + err.message);
      setShowTypeInput(true);
    }
  };

  const stopRecording = () => {
    setIsRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (speechRecognitionRef.current) {
      speechRecognitionRef.current.stop();
    }
    stopMediaTracks();
    setAudioLevel(0);
  };

  const handleProcess = async (textToProcess: string) => {
    const text = textToProcess.trim();
    if (!text) {
      setErrorMsg('Please provide a debrief transcript.');
      return;
    }
    if (!consentGiven) {
      setErrorMsg(t.consentText);
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);

    try {
      const res = await createSession({
        consentGiven,
        language: selectedLanguage,
        transcript: text
      });
      onSessionReady(res);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to process debrief');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRunDemo = () => {
    const demoTranscript = 'aaj teen ghar gaye. pehla ghar sunita ke yahan gaye jo 7 mahine ki garbhwati hai, sab theek hai. phir doosra visit radha ke ghar tha jiska navjaat shishu 14 din ka hai, doodh nahi pi raha. teesra ghar kavita ke yahan gaye jiska bachha 2 saal ka hai.';
    setConsentGiven(true);
    setTranscript(demoTranscript);
    handleProcess(demoTranscript);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div style={{ maxWidth: 850, margin: '24px auto', padding: '0 16px' }}>
      {/* Title Card */}
      <div className="khata-card" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: '1.5rem', marginBottom: 6 }}>{t.recordTitle}</h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 16 }}>{t.recordHint}</p>

        {/* Consent Checkbox */}
        <div style={{
          backgroundColor: 'var(--bg-card-alt)',
          border: '1px solid var(--border-khata)',
          borderRadius: 6,
          padding: '12px 16px',
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          gap: 12
        }}>
          <input
            type="checkbox"
            id="consentCheckbox"
            checked={consentGiven}
            onChange={(e) => setConsentGiven(e.target.checked)}
            style={{ width: 22, height: 22, accentColor: 'var(--vermilion)', cursor: 'pointer' }}
          />
          <label htmlFor="consentCheckbox" style={{ fontSize: '0.9rem', cursor: 'pointer', lineHeight: 1.4 }}>
            {t.consentText}
          </label>
        </div>

        {/* Language Selection */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <label style={{ fontWeight: 600, fontSize: '0.95rem' }}>{t.languageSelect}</label>
          {(['hinglish', 'hi', 'en'] as const).map(l => (
            <button
              key={l}
              onClick={() => setSelectedLanguage(l)}
              style={{
                padding: '6px 14px',
                minHeight: 36,
                borderRadius: 4,
                border: '1.5px solid var(--border-khata)',
                backgroundColor: selectedLanguage === l ? 'var(--vermilion-light)' : 'transparent',
                borderColor: selectedLanguage === l ? 'var(--vermilion)' : 'var(--border-khata)',
                fontWeight: selectedLanguage === l ? 700 : 500,
                cursor: 'pointer'
              }}
            >
              {l === 'hinglish' ? 'Hinglish (Auto)' : (l === 'hi' ? 'हिन्दी (Hindi)' : 'English')}
            </button>
          ))}
        </div>

        {/* Main Microphone Action Area */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '24px 0',
          borderTop: '1px solid var(--border-rule)',
          borderBottom: '1px solid var(--border-rule)'
        }}>
          {/* Big Record Button */}
          {!isRecording ? (
            <button
              onClick={startRecording}
              className="btn-primary"
              style={{
                width: 220,
                height: 64,
                fontSize: '1.15rem',
                borderRadius: 32,
                boxShadow: '0 4px 12px rgba(194, 65, 12, 0.25)'
              }}
            >
              🎙️ {t.recordStart}
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <button
                onClick={stopRecording}
                className="btn-primary"
                style={{
                  width: 220,
                  height: 64,
                  fontSize: '1.15rem',
                  borderRadius: 32,
                  backgroundColor: '#DC2626'
                }}
              >
                ⏹️ {t.recordStop}
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <span style={{ fontWeight: 700, fontSize: '1.25rem', color: '#DC2626' }}>
                  🔴 {formatTimer(recordDuration)}
                </span>
                {/* Audio Level Meter */}
                <div style={{
                  width: 140,
                  height: 12,
                  backgroundColor: 'var(--border-rule)',
                  borderRadius: 6,
                  overflow: 'hidden'
                }}>
                  <div style={{
                    width: `${audioLevel}%`,
                    height: '100%',
                    backgroundColor: 'var(--vermilion)',
                    transition: 'width 0.1s ease'
                  }} />
                </div>
              </div>
            </div>
          )}

          {/* Chunk upload queue status */}
          {chunkStatus.total > 0 && (
            <p style={{ marginTop: 12, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {t.chunksProgress} {chunkStatus.processed} of {chunkStatus.total} processed
            </p>
          )}
        </div>

        {/* Progressive Transcript Display */}
        {transcript && (
          <div style={{ marginTop: 20 }}>
            <h4 style={{ fontSize: '1rem', marginBottom: 8 }}>Progressive Transcript:</h4>
            <div style={{
              backgroundColor: 'var(--bg-card-alt)',
              border: '1.5px solid var(--border-khata)',
              borderRadius: 6,
              padding: 14,
              fontSize: '1rem',
              lineHeight: 1.6,
              minHeight: 80
            }}>
              {transcript}
            </div>
            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                onClick={() => handleProcess(transcript)}
                disabled={isProcessing}
                className="btn-primary"
              >
                {isProcessing ? 'Processing...' : `✍️ ${t.processTranscript}`}
              </button>
            </div>
          </div>
        )}

        {/* Error Notification */}
        {errorMsg && (
          <div style={{
            marginTop: 16,
            padding: '12px 16px',
            backgroundColor: '#FEE2E2',
            border: '1px solid #DC2626',
            borderRadius: 6,
            color: '#B91C1C',
            fontSize: '0.9rem'
          }}>
            ⚠️ {errorMsg}
          </div>
        )}

        {/* Demo Mode & Type Instead Buttons */}
        <div style={{
          marginTop: 24,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12
        }}>
          <button
            onClick={() => setShowTypeInput(!showTypeInput)}
            className="btn-secondary"
          >
            ⌨️ {t.typeInstead}
          </button>

          <button
            onClick={handleRunDemo}
            className="btn-secondary"
            style={{
              borderColor: 'var(--vermilion)',
              color: 'var(--vermilion)',
              fontWeight: 700
            }}
            title={t.demoDesc}
          >
            ⭐ {t.demoButton}
          </button>
        </div>

        {/* Type / Paste Accordion */}
        {showTypeInput && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px dashed var(--border-khata)' }}>
            <textarea
              rows={4}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={t.pastePlaceholder}
              style={{
                width: '100%',
                padding: 12,
                borderRadius: 6,
                border: '1.5px solid var(--border-khata)',
                fontSize: '1rem',
                lineHeight: 1.5,
                marginBottom: 10
              }}
            />
            <button
              onClick={() => handleProcess(typedText)}
              disabled={isProcessing || !typedText.trim()}
              className="btn-primary"
            >
              {isProcessing ? 'Processing...' : `✍️ ${t.processTranscript}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
