import React, { useState, useRef, useEffect } from 'react';
import {
  formatLocalizedNumber,
  getLocalizedBeneficiaryTypeLabel,
  getLocalizedStatusLabel,
  getTranslation,
  Language
} from '../i18n';
import { OdometerNumber } from '../components/OdometerNumber';
import { VoiceOrb, VoiceOrbState } from '../components/VoiceOrb';
import {
  classifyRequestFailure,
  createSession,
  getAssistantGreeting,
  sendAssistantTurn,
  transcribeChunk
} from '../api';
import {
  speakSentenceQueue,
  stopQueuedSpeech,
  unlockBrowserAudio
} from '../ttsPlayer';
import { blobToMono16kWav, downsamplePcmTo16k, encodePcm16Wav, mergePcmWithPreRoll, normalizeFarFieldPcm } from '../audioEncoder';
import { getMicDeviceIdConfig } from '../preferences';
import { getSoundCuesEnabled, playSoundCue, setSoundCuesEnabled } from '../soundCues';
import {
  enqueueOfflineDraft,
  listOfflineDrafts,
  OfflineDraftItem,
  removeOfflineDraft,
  syncOfflineDrafts
} from '../offlineQueue';
import {
  AssistantMessage,
  BeneficiaryRecord,
  ConversationState,
  DayCloseSummary,
  Reconciliation,
  Session,
  SupportedLanguage
} from '@bolbahi/core';
import {
  Mic,
  Square,
  Pause,
  Play,
  Volume2,
  VolumeX,
  RotateCcw,
  Sparkles,
  Keyboard,
  ArrowRight,
  AlertCircle,
  Loader2,
  Send,
  MessageSquare,
  FileText,
  RefreshCw
} from 'lucide-react';

interface SpeakScreenProps {
  lang: Language;
  onLanguageChange?: (lang: Language) => void;
  onSessionReady: (data: {
    session: Session;
    records: BeneficiaryRecord[];
    reconciliation: Reconciliation;
    summary: DayCloseSummary;
  }) => void;
  onRecordsLiveUpdate?: (records: BeneficiaryRecord[], sessionId: string) => void;
}

type PipelineStage =
  | 'idle'
  | 'greeting'
  | 'listening'
  | 'transcribed'
  | 'understanding'
  | 'preparing'
  | 'saving'
  | 'checking'
  | 'ready'
  | 'error';

const LANG_OPTIONS: { code: SupportedLanguage; label: string; bcp47: string }[] = [
  { code: 'hi', label: 'हिन्दी (Hindi)', bcp47: 'hi-IN' },
  { code: 'hinglish', label: 'Hinglish (Code-mix)', bcp47: 'hi-IN' },
  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)', bcp47: 'kn-IN' },
  { code: 'ta', label: 'தமிழ் (Tamil)', bcp47: 'ta-IN' },
  { code: 'te', label: 'తెలుగు (Telugu)', bcp47: 'te-IN' },
  { code: 'ml', label: 'മലയാളം (Malayalam)', bcp47: 'ml-IN' },
  { code: 'en', label: 'English (India)', bcp47: 'en-IN' }
];

function buildSpokenIntegrityCountText(lang: SupportedLanguage, mentioned: number, saved: number, needsDetail: number): string {
  switch (lang) {
    case 'hi':
      return `मैंने ${mentioned} भेंट सुनी और ${saved} सहेजी${needsDetail > 0 ? `; ${needsDetail} में विवरण बाकी है` : ''}।`;
    case 'hinglish':
      return `Maine ${mentioned} visits sune aur ${saved} save kiye${needsDetail > 0 ? `; ${needsDetail} mein jaankari baaki hai` : ''}.`;
    case 'kn':
      return `ನಾನು ${mentioned} ಭೇಟಿಗಳನ್ನು ಕೇಳಿದೆ ಮತ್ತು ${saved} ಉಳಿಸಿದೆ${needsDetail > 0 ? `; ${needsDetail} ವಿವರ ಬಾಕಿ ಇದೆ` : ''}.`;
    case 'ta':
      return `நான் ${mentioned} வருகைகளைக் கேட்டு ${saved} சேமித்தேன்${needsDetail > 0 ? `; ${needsDetail} விவரம் தேவை` : ''}.`;
    case 'te':
      return `నేను ${mentioned} సందర్శనలు విని ${saved} సేవ్ చేశాను${needsDetail > 0 ? `; ${needsDetail} వివరాలు కావాలి` : ''}.`;
    case 'ml':
      return `ഞാൻ ${mentioned} സന്ദർശനങ്ങൾ കേട്ടു, ${saved} സേവ് ചെയ്തു${needsDetail > 0 ? `; ${needsDetail} എണ്ണത്തിൽ വിവരം ബാക്കിയുണ്ട്` : ''}.`;
    default:
      return `I heard ${mentioned} ${mentioned === 1 ? 'visit' : 'visits'} and saved ${saved}${needsDetail > 0 ? `; ${needsDetail} ${needsDetail === 1 ? 'needs' : 'need'} a detail` : ''}.`;
  }
}

export const SpeakScreen: React.FC<SpeakScreenProps> = ({ lang, onLanguageChange, onSessionReady, onRecordsLiveUpdate }) => {
  const t = getTranslation(lang);
  const stageLabels: Record<PipelineStage, string> = {
    idle: t.stageIdle,
    greeting: t.stageGreeting,
    listening: t.stageListening,
    transcribed: t.stageTranscribed,
    understanding: t.stageUnderstanding,
    preparing: t.stagePreparing,
    saving: t.stageSaving,
    checking: t.stageChecking,
    ready: t.stageReady,
    error: t.stageError
  };

  const [consentGiven, setConsentGiven] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguage>(lang as SupportedLanguage);
  const [stage, setStage] = useState<PipelineStage>('idle');
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [lowMicWarning, setLowMicWarning] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [failedTranscript, setFailedTranscript] = useState<string | null>(null);
  const [sttBadge, setSttBadge] = useState<string>(t.statusReady);
  const [extractorBadge, setExtractorBadge] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [soundCuesOn, setSoundCuesOn] = useState(() => getSoundCuesEnabled());
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [conversationState, setConversationState] = useState<ConversationState>('IDLE');
  const [handsFreeLoop, setHandsFreeLoop] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [liveRecords, setLiveRecords] = useState<BeneficiaryRecord[]>([]);
  const [liveReconciliation, setLiveReconciliation] = useState<Reconciliation | null>(null);
  const [typedText, setTypedText] = useState('');
  const [showFullDebrief, setShowFullDebrief] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineDraftItem[]>(() => listOfflineDrafts());
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [stampedRecordIds, setStampedRecordIds] = useState<Set<string>>(() => new Set());
  const [bahiSavedBurst, setBahiSavedBurst] = useState(false);
  const stampTimerRef = useRef<any>(null);
  const bahiSavedTimerRef = useRef<any>(null);

  const triggerSaveStamp = (savedIds: string[]) => {
    if (savedIds.length === 0) return;
    setStampedRecordIds(new Set(savedIds));
    setBahiSavedBurst(true);
    try {
      const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!reduced && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(18);
      }
    } catch {
      // Haptics unsupported on desktop
    }
    if (stampTimerRef.current) clearTimeout(stampTimerRef.current);
    stampTimerRef.current = setTimeout(() => setStampedRecordIds(new Set()), 2800);
    if (bahiSavedTimerRef.current) clearTimeout(bahiSavedTimerRef.current);
    bahiSavedTimerRef.current = setTimeout(() => setBahiSavedBurst(false), 550);
  };

  const timerRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const pcmSampleRateRef = useRef<number>(16000);
  const preRollChunksRef = useRef<Float32Array[]>([]);
  const capturedPcmChunksRef = useRef<Float32Array[]>([]);
  const isCaptureActiveRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const lowLevelSinceRef = useRef<number | null>(null);
  const speechDetectedMsRef = useRef<number>(0);
  const lastSpeechAtRef = useRef<number>(0);
  const meterLastTickRef = useRef<number>(0);
  const speechRecognitionRef = useRef<any>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const transcriptRef = useRef<string>('');
  const browserTranscriptRef = useRef<string>('');
  const sarvamTranscriptRef = useRef<string>('');
  const submissionIdempKeyRef = useRef<string>('');
  const cancelledRef = useRef<boolean>(false);
  const mediaChunksRef = useRef<Blob[]>([]);
  const pendingTranscriptionsRef = useRef<Promise<void>[]>([]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, stage]);

  useEffect(() => {
    setSelectedLanguage(lang as SupportedLanguage);
    setSttBadge(getTranslation(lang).statusReady);
  }, [lang]);

  useEffect(() => {
    let mounted = true;
    getAssistantGreeting(selectedLanguage)
      .then((res) => {
        if (!mounted) return;
        setMessages((prev) =>
          prev.length > 1
            ? prev
            : [
                {
                  id: 'greeting_1',
                  role: 'assistant',
                  text: res.greeting,
                  language: selectedLanguage,
                  timestamp: new Date().toISOString()
                }
              ]
        );
      })
      .catch(() => {
        if (!mounted) return;
        setMessages((prev) =>
          prev.length > 1
            ? prev
            : [
                {
                  id: 'greeting_1',
                  role: 'assistant',
                  text: 'Namaste! Unlock your workspace access code once, then tap Speak to begin.',
                  language: selectedLanguage,
                  timestamp: new Date().toISOString()
                }
              ]
        );
      });
    return () => {
      mounted = false;
    };
  }, [selectedLanguage]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (listOfflineDrafts().length > 0) {
        setSyncingOffline(true);
        syncOfflineDrafts()
          .then((res) => {
            setOfflineDrafts(listOfflineDrafts());
            if (res.lastSessionResult) onSessionReady(res.lastSessionResult);
          })
          .finally(() => setSyncingOffline(false));
      }
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (timerRef.current) clearInterval(timerRef.current);
      if (bahiSavedTimerRef.current) clearTimeout(bahiSavedTimerRef.current);
      stopMediaTracks();
      stopAudioPlayback();
    };
  }, []);

  const getBcp47 = (l: SupportedLanguage) => LANG_OPTIONS.find((o) => o.code === l)?.bcp47 || 'hi-IN';

  const stopMediaTracks = () => {
    isCaptureActiveRef.current = false;
    if (processorNodeRef.current) {
      try { processorNodeRef.current.disconnect(); } catch {}
      processorNodeRef.current.onaudioprocess = null;
      processorNodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
    }
    audioContextRef.current = null;
  };

  const stopAudioPlayback = () => {
    stopQueuedSpeech();
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
  };

  const pauseMicDuringPlayback = () => {
    // Echo guard: mute/stop active SpeechRecognition and disable mic tracks while TTS speaks
    if (speechRecognitionRef.current) {
      try { speechRecognitionRef.current.stop(); } catch {}
      speechRecognitionRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
    }
  };

  const speakText = async (text: string, paceOverride?: number, langOverride?: SupportedLanguage): Promise<boolean> => {
    if (isMuted || !text.trim()) return false;
    pauseMicDuringPlayback();
    isSpeakingRef.current = true;
    setTtsNotice(null);
    try {
      return await speakSentenceQueue(text, {
        languageCode: getBcp47(langOverride ?? selectedLanguage),
        pace: paceOverride ?? speechRate,
        muted: isMuted,
        onNotice: (notice) => setTtsNotice(notice),
        onPlayingChange: (speaking) => {
          isSpeakingRef.current = speaking;
          setIsSpeaking(speaking);
        }
      });
    } finally {
      isSpeakingRef.current = false;
      setIsSpeaking(false);
    }
  };

  // Speak -> Greeting in selected language -> Start listening
  const handlePressSpeak = async () => {
    if (!consentGiven) {
      setErrorMsg(t.consentText);
      return;
    }
    stopAudioPlayback();
    unlockBrowserAudio();
    setErrorMsg(null);
    setFailedTranscript(null);
    setStage('greeting');
    setConversationState('GREETING');

    try {
      const greetingRes = await getAssistantGreeting(selectedLanguage);
      setConversationState('SPEAKING');
      await speakText(greetingRes.greeting);
      setConversationState('LISTENING');
      await startRecording();
    } catch (err: any) {
      setStage('error');
      setConversationState('ERROR');
      setErrorMsg(err?.message || 'Workspace locked or greeting unavailable.');
    }
  };

  const startRecording = async () => {
    stopAudioPlayback();
    setErrorMsg(null);
    setTranscript('');
    transcriptRef.current = '';
    browserTranscriptRef.current = '';
    sarvamTranscriptRef.current = '';
    cancelledRef.current = false;
    mediaChunksRef.current = [];
    preRollChunksRef.current = [];
    capturedPcmChunksRef.current = [];
    isCaptureActiveRef.current = false;
    isPausedRef.current = false;
    lowLevelSinceRef.current = null;
    speechDetectedMsRef.current = 0;
    lastSpeechAtRef.current = performance.now();
    meterLastTickRef.current = performance.now();
    pendingTranscriptionsRef.current = [];
    setLowMicWarning(false);
    setRecordDuration(0);
    setIsPaused(false);

    try {
      const selectedDeviceId = getMicDeviceIdConfig();
      const baseAudioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      };
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: selectedDeviceId
            ? { ...baseAudioConstraints, deviceId: { exact: selectedDeviceId } }
            : baseAudioConstraints,
        });
      } catch (deviceErr: any) {
        if (selectedDeviceId && (deviceErr?.name === 'OverconstrainedError' || deviceErr?.name === 'NotFoundError')) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudioConstraints });
        } else {
          throw deviceErr;
        }
      }
      streamRef.current = stream;

      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioContextRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      pcmSampleRateRef.current = audioCtx.sampleRate || 16000;

      // Far-field front-end chain: 85Hz rumble cut -> pre-gain -> dynamics compressor -> analyser + PCM ring
      const source = audioCtx.createMediaStreamSource(stream);
      const highpass = audioCtx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 85;
      const preGain = audioCtx.createGain();
      preGain.gain.value = 1.6;
      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -28;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(highpass);
      highpass.connect(preGain);
      preGain.connect(compressor);
      compressor.connect(analyser);

      // Capture ~500ms pre-roll before recording starts so opening syllables are not clipped
      const maxPreRollSamples = Math.round(pcmSampleRateRef.current * 0.5);
      if (typeof audioCtx.createScriptProcessor === 'function') {
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        compressor.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        processorNodeRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (isPausedRef.current) return;
          const channel = event.inputBuffer.getChannelData(0);
          const copy = new Float32Array(channel.length);
          copy.set(channel);
          if (!isCaptureActiveRef.current) {
            preRollChunksRef.current.push(copy);
            let total = preRollChunksRef.current.reduce((acc, c) => acc + c.length, 0);
            while (total > maxPreRollSamples && preRollChunksRef.current.length > 1) {
              const dropped = preRollChunksRef.current.shift()!;
              total -= dropped.length;
            }
          } else {
            capturedPcmChunksRef.current.push(copy);
          }
        };
      }

      const MIN_SPEECH_MS = 1200;
      const SILENCE_WINDOW_MS = 4500;
      const LOW_MIC_FLOOR = 12;
      const SPEECH_ACTIVE_FLOOR = 6;

      const updateMeter = () => {
        if (!streamRef.current) return;
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        const level = Math.min(100, Math.round((sum / dataArray.length / 128) * 100));
        setAudioLevel(level);

        const now = performance.now();
        const dt = Math.max(0, now - meterLastTickRef.current);
        meterLastTickRef.current = now;

        if (!isPausedRef.current) {
          if (level >= SPEECH_ACTIVE_FLOOR) {
            speechDetectedMsRef.current += dt;
            lastSpeechAtRef.current = now;
          }

          if (level < LOW_MIC_FLOOR) {
            if (lowLevelSinceRef.current === null) lowLevelSinceRef.current = now;
            if (now - lowLevelSinceRef.current >= 2500) {
              setLowMicWarning(true);
            }
          } else {
            lowLevelSinceRef.current = null;
            if (level >= 18) setLowMicWarning(false);
          }
        }
        requestAnimationFrame(updateMeter);
      };
      requestAnimationFrame(updateMeter);

      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = getBcp47(selectedLanguage);
        recognition.onresult = (event: any) => {
          if (isSpeakingRef.current) return; // Echo suppression during TTS playback
          let current = '';
          for (let i = 0; i < event.results.length; i++) {
            current += event.results[i][0].transcript + ' ';
          }
          const clean = current.trim();
          browserTranscriptRef.current = clean;
          if (!sarvamTranscriptRef.current) {
            transcriptRef.current = clean;
            setTranscript(clean);
            setSttBadge('Live Browser Speech');
          }
        };
        recognition.onerror = () => {};
        recognition.onend = () => {
          const withinTolerance =
            speechDetectedMsRef.current < MIN_SPEECH_MS || performance.now() - lastSpeechAtRef.current < SILENCE_WINDOW_MS;
          if (
            withinTolerance &&
            speechRecognitionRef.current === recognition &&
            streamRef.current &&
            !cancelledRef.current &&
            !isPausedRef.current &&
            !isSpeakingRef.current
          ) {
            try { recognition.start(); } catch {}
          }
        };
        recognition.start();
        speechRecognitionRef.current = recognition;
      }

      // Brief pre-roll warm-up so opening words sit in preRollChunksRef before MediaRecorder starts
      await new Promise((r) => setTimeout(r, 180));
      isCaptureActiveRef.current = true;
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          mediaChunksRef.current.push(e.data);
        }
      };

      recorder.start(1000);
      setIsRecording(true);
      setStage('listening');
      playSoundCue('listening', { isTtsSpeaking: isSpeakingRef.current, muted: isMuted });
      timerRef.current = setInterval(() => {
        setRecordDuration((d) => d + 1);
      }, 1000);
    } catch (err: any) {
      setStage('error');
      setErrorMsg(`${t.micUnavailablePrefix} ${err.message}`);
    }
  };

  const togglePause = () => {
    if (!mediaRecorderRef.current) return;
    if (isPaused) {
      if (mediaRecorderRef.current.state === 'paused') mediaRecorderRef.current.resume();
      isPausedRef.current = false;
      setIsPaused(false);
    } else {
      if (mediaRecorderRef.current.state === 'recording') mediaRecorderRef.current.pause();
      isPausedRef.current = true;
      setIsPaused(true);
    }
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    isPausedRef.current = false;
    setIsRecording(false);
    setIsPaused(false);
    setLowMicWarning(false);
    preRollChunksRef.current = [];
    capturedPcmChunksRef.current = [];
    if (timerRef.current) clearInterval(timerRef.current);
    if (speechRecognitionRef.current) {
      const rec = speechRecognitionRef.current;
      speechRecognitionRef.current = null;
      try { rec.stop(); } catch {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
    stopMediaTracks();
    setAudioLevel(0);
    setTranscript('');
    transcriptRef.current = '';
    browserTranscriptRef.current = '';
    sarvamTranscriptRef.current = '';
    setStage('idle');
    setConversationState('IDLE');
  };

  const stopRecordingAndSend = async () => {
    setIsRecording(false);
    setIsPaused(false);
    if (timerRef.current) clearInterval(timerRef.current);

    if (speechRecognitionRef.current) {
      const rec = speechRecognitionRef.current;
      speechRecognitionRef.current = null;
      try { rec.stop(); } catch {}
    }

    // Wait for MediaRecorder stop -> assemble full audio container -> transcode to clean 16kHz PCM WAV -> Sarvam STT
    setConversationState('TRANSCRIBING');
    const recorder = mediaRecorderRef.current;
    const recMime = recorder?.mimeType || 'audio/webm';
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
        setTimeout(resolve, 1500);
      });
    }
    let sttErrMsg: string | null = null;
    const hasPcmCapture = capturedPcmChunksRef.current.length > 0;
    if (!cancelledRef.current && (hasPcmCapture || mediaChunksRef.current.length > 0)) {
      let wavOrAudio: Blob;
      if (hasPcmCapture) {
        const merged = mergePcmWithPreRoll(
          preRollChunksRef.current,
          capturedPcmChunksRef.current,
          Math.round(pcmSampleRateRef.current * 0.5)
        );
        const downsampled = downsamplePcmTo16k(merged, pcmSampleRateRef.current);
        const normalized = normalizeFarFieldPcm(downsampled, 16000);
        // If captured PCM contains near-zero signal while MediaRecorder has chunks, fall back to blob decode
        if (normalized.peakBefore > 0.0005 || mediaChunksRef.current.length === 0) {
          wavOrAudio = new Blob([encodePcm16Wav(normalized.samples, 16000)], { type: 'audio/wav' });
          mediaChunksRef.current = [];
        } else {
          const assembled = new Blob(mediaChunksRef.current, { type: recMime });
          mediaChunksRef.current = [];
          wavOrAudio = await blobToMono16kWav(assembled);
        }
      } else {
        const assembled = new Blob(mediaChunksRef.current, { type: recMime });
        mediaChunksRef.current = [];
        wavOrAudio = await blobToMono16kWav(assembled);
      }
      preRollChunksRef.current = [];
      capturedPcmChunksRef.current = [];
      setLowMicWarning(false);
      try {
        const mode = selectedLanguage === 'hinglish' ? 'codemix' : 'transcribe';
        const res = await transcribeChunk(wavOrAudio, getBcp47(selectedLanguage), mode);
        if (res.transcript) {
          sarvamTranscriptRef.current = res.transcript;
          transcriptRef.current = res.transcript;
          setTranscript(res.transcript);
          setSttBadge(res.provider === 'sarvam' ? `Sarvam STT (${res.mode || 'transcribe'})` : 'Mock STT (Dev)');
        }
      } catch (err: any) {
        sttErrMsg = err?.message || 'Transcription service error';
        setSttBadge(`STT Error (${sttErrMsg})`);
      }
    }
    await Promise.allSettled(pendingTranscriptionsRef.current);
    stopMediaTracks();
    setAudioLevel(0);
    if (cancelledRef.current) return;

    const finalTranscript = (sarvamTranscriptRef.current || transcriptRef.current || browserTranscriptRef.current).trim();
    if (finalTranscript) {
      setStage('transcribed');
      await processTranscriptAutomatically(finalTranscript, true);
      setTranscript('');
      transcriptRef.current = '';
      browserTranscriptRef.current = '';
      sarvamTranscriptRef.current = '';
    } else {
      setStage('idle');
      setErrorMsg(
        sttErrMsg
          ? `Voice transcription unavailable (${sttErrMsg}). You can type your visit below.`
          : t.noSpeechDetected
      );
    }
  };

  const processTranscriptAutomatically = async (textToProcess: string, fromVoiceOrAuto: boolean) => {
    const clean = textToProcess.trim();
    if (!clean) return;
    if (!consentGiven) {
      setErrorMsg(t.consentText);
      return;
    }

    stopAudioPlayback();
    setErrorMsg(null);
    setFailedTranscript(null);
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === 'user' && last.text === clean) return prev;
      const userMsg: AssistantMessage = {
        id: `user_${Date.now()}`,
        role: 'user',
        text: clean,
        language: selectedLanguage,
        timestamp: new Date().toISOString()
      };
      return [...prev, userMsg];
    });
    setTypedText('');

    try {
      setStage('understanding');
      setConversationState('ANALYZING');
      if (!submissionIdempKeyRef.current) {
        submissionIdempKeyRef.current = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      }
      if (!isOnline) {
        throw new Error('Failed to fetch: browser offline');
      }
      const res = await sendAssistantTurn({
        sessionId: activeSessionId,
        message: clean,
        language: selectedLanguage,
        consentGiven,
        idempotencyKey: submissionIdempKeyRef.current
      });
      submissionIdempKeyRef.current = '';
      setStage('preparing');
      setConversationState('GENERATING_FOLLOWUP');
      setActiveSessionId(res.sessionId);
      setMessages((prev) => [...prev, res.reply]);
      setLiveRecords(res.records);
      setLiveReconciliation(res.reconciliation);
      setExtractorBadge(
        res.extractorUsed === 'llm'
          ? `AI Extracted (${res.providerDetail || 'LLM'})`
          : `Basic mode, AI unavailable (${res.fallbackReason || 'Rules'})`
      );
      if (onRecordsLiveUpdate) {
        onRecordsLiveUpdate(res.records, res.sessionId);
      }

      setStage('saving');
      setConversationState('SAVING');
      if (res.records.length > 0) {
        triggerSaveStamp(res.records.map((r) => r.id));
        playSoundCue('saved', { isTtsSpeaking: isSpeakingRef.current, muted: isMuted });
      }
      await new Promise((r) => setTimeout(r, 120));

      setStage('checking');
      setConversationState('SPEAKING');
      const nextRate = res.clientCommand?.type === 'slower' ? res.clientCommand.speechRate : undefined;
      if (nextRate !== undefined) {
        setSpeechRate(nextRate);
      }
      const nextLang = res.clientCommand?.type === 'switch_language' ? res.clientCommand.language : undefined;
      if (nextLang) {
        setSelectedLanguage(nextLang);
        if (nextLang !== 'hinglish') {
          onLanguageChange?.(nextLang as Language);
        }
      }
      await speakText(res.reply.text, nextRate, nextLang);

      if (res.shouldOpenReview && res.records.length > 0) {
        setStage('ready');
        setConversationState(res.conversationState || 'CONFIRMING');
        const fullTranscript = [...messages, { role: 'user', text: clean }]
          .filter((m) => m.role === 'user')
          .map((m) => m.text)
          .join('\n');
        setTimeout(() => {
          onSessionReady({
            session: {
              id: res.sessionId,
              createdAt: new Date().toISOString(),
              consentGiven,
              language: selectedLanguage,
              transcript: fullTranscript || clean,
              chunkStatus: { total: 1, processed: 1, failed: 0 },
              extractorUsed: res.extractorUsed === 'llm' ? 'llm' : 'rules',
              status: res.conversationState === 'COMPLETED' ? 'completed' : 'active',
              conversationState: res.conversationState
            },
            records: res.records,
            reconciliation: res.reconciliation,
            summary: res.summary
          });
        }, 700);
      } else if (res.shouldContinueListening && fromVoiceOrAuto && handsFreeLoop) {
        setConversationState('LISTENING');
        await startRecording();
      } else {
        setStage('idle');
        setConversationState(res.conversationState || 'IDLE');
      }
    } catch (err: any) {
      setStage('error');
      setConversationState('ERROR');
      setFailedTranscript(clean);
      const rawMsg = String(err?.message || 'Unknown error');
      const failureKind = classifyRequestFailure(err, isOnline);
      if (failureKind === 'offline') {
        enqueueOfflineDraft({
          transcript: clean,
          language: selectedLanguage,
          consentGiven,
          idempotencyKey: submissionIdempKeyRef.current || undefined
        });
        submissionIdempKeyRef.current = '';
        setOfflineDrafts(listOfflineDrafts());
      }
      setErrorMsg(
        failureKind === 'offline'
          ? 'Offline or server unreachable. Saved transcript locally in offline draft queue (AI extraction runs when synced online).'
          : failureKind === 'db_unavailable'
            ? `Database unavailable: ${rawMsg}. Start PostgreSQL or set STORAGE=json in .env for local dev. Your transcript is preserved below — tap Retry.`
            : `Could not process conversation: ${rawMsg}. Your transcript is preserved below — tap Retry.`
      );
    }
  };

  const handleFullDebriefSubmit = async () => {
    if (!consentGiven) {
      setErrorMsg(t.consentText);
      return;
    }
    const text = (transcript || typedText).trim();
    if (!text) {
      setErrorMsg('Please speak or enter a debrief transcript first.');
      return;
    }
    setStage('understanding');
    setErrorMsg(null);
    if (!submissionIdempKeyRef.current) {
      submissionIdempKeyRef.current = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    }
    try {
      const res = await createSession({
        consentGiven,
        language: selectedLanguage,
        transcript: text,
        idempotencyKey: submissionIdempKeyRef.current
      });
      submissionIdempKeyRef.current = '';
      setStage('ready');
      onSessionReady(res);
    } catch (err: any) {
      setStage('error');
      setFailedTranscript(text);
      const rawMsg = String(err?.message || 'Unknown error');
      const failureKind = classifyRequestFailure(err, isOnline);
      if (failureKind === 'offline') {
        enqueueOfflineDraft({
          transcript: text,
          language: selectedLanguage,
          consentGiven,
          idempotencyKey: submissionIdempKeyRef.current || undefined
        });
        submissionIdempKeyRef.current = '';
        setOfflineDrafts(listOfflineDrafts());
      }
      setErrorMsg(
        failureKind === 'offline'
          ? 'Offline or server unreachable. Saved transcript locally in offline draft queue (AI extraction runs when synced online).'
          : failureKind === 'db_unavailable'
            ? `Database unavailable: ${rawMsg}. Your transcript is preserved.`
            : `Failed to process debrief: ${rawMsg}. Your transcript is preserved.`
      );
    }
  };

  const handleRunDemo = () => {
    if (!consentGiven) {
      setErrorMsg(t.consentText);
      return;
    }
    const sample =
      'Main Lakshmi se mili Kalyanpur gaon mein. Woh 7 mahine ki garbhwati hain. Unka agla visit agle hafte hai.';
    processTranscriptAutomatically(sample, false);
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant');
  const isBusy = stage === 'understanding' || stage === 'preparing' || stage === 'saving';

  const STEPPER_STATES: { key: ConversationState[]; label: string }[] = [
    { key: ['LISTENING', 'GREETING'], label: t.stepListening },
    { key: ['TRANSCRIBING'], label: t.stepTranscribing },
    { key: ['ANALYZING'], label: t.stepUnderstanding },
    { key: ['GENERATING_FOLLOWUP'], label: t.stepPreparing },
    { key: ['SAVING'], label: t.stepSaving },
    { key: ['SPEAKING'], label: t.stepSpeaking },
    { key: ['CONFIRMING', 'COMPLETED', 'IDLE'], label: t.stepReady },
  ];

  const mascotLabels: Record<VoiceOrbState, string> = {
    idle: t.mascotReady,
    listening: t.mascotListening,
    processing: t.mascotThinking,
    speaking: t.mascotSpeaking,
    saved: t.mascotSaved,
    error: t.mascotError
  };

  return (
    <div className="page-container" style={{ maxWidth: 1100, margin: '0 auto' }}>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div>
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: 'rgba(226,87,63,0.12)', color: '#E2573F',
            borderRadius: 20, padding: '4px 12px', fontSize: '0.74rem', fontWeight: 700, marginBottom: 8
          }}>
            <Sparkles size={12} /> {stageLabels[stage]} · {conversationState}
          </span>
          <h2 style={{ fontSize: '1.7rem', fontWeight: 800, margin: 0 }}>
            {t.recordTitle}
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginTop: 4, marginBottom: 0 }}>
            {t.speakHeroDesc}
          </p>
        </div>

        {/* Voice, Hands-Free & Language Controls */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            onClick={() => setHandsFreeLoop((h) => !h)}
            className="btn-secondary"
            style={{
              minHeight: 40,
              padding: '8px 12px',
              background: handsFreeLoop ? 'rgba(226,87,63,0.14)' : undefined,
              borderColor: handsFreeLoop ? '#E2573F' : undefined,
              color: handsFreeLoop ? '#E2573F' : undefined,
              fontWeight: 700
            }}
            title={t.handsFreeLabel}
          >
            <Mic size={15} />
            <span>{t.handsFreeLabel}: {handsFreeLoop ? t.onLabel : t.offLabel}</span>
          </button>

          <select
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value as SupportedLanguage)}
            aria-label={t.languageSelect}
            style={{ width: 'auto', minWidth: 170, padding: '8px 12px' }}
          >
            {LANG_OPTIONS.map((o) => (
              <option key={o.code} value={o.code}>{o.label}</option>
            ))}
          </select>

          <button
            onClick={() => {
              if (isSpeaking) stopAudioPlayback();
              setIsMuted((m) => !m);
            }}
            className="btn-secondary"
            style={{ minHeight: 40, padding: '8px 12px' }}
          >
            {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            <span>{isMuted ? t.mutedLabel : t.voiceOnLabel}</span>
          </button>

          <select
            value={speechRate}
            onChange={(e) => setSpeechRate(Number(e.target.value))}
            aria-label={t.speakingSpeedLabel}
            style={{ width: 'auto', padding: '8px 10px' }}
          >
            <option value={0.75}>0.75x</option>
            <option value={1.0}>1.0x</option>
            <option value={1.25}>1.25x</option>
          </select>
        </div>
      </div>

      {/* Conversation State Stepper */}
      <div className="glass-panel" style={{ padding: '10px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto' }}>
        {STEPPER_STATES.map((s, idx) => {
          const active = s.key.includes(conversationState);
          return (
            <React.Fragment key={s.label}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '4px 10px', borderRadius: 20, fontSize: '0.76rem', fontWeight: 700, whiteSpace: 'nowrap',
                background: active ? 'var(--terracotta-gradient)' : 'transparent',
                color: active ? '#FFF' : 'var(--text-muted)',
                border: active ? 'none' : '1px solid var(--glass-border)'
              }}>
                <span>{s.label}</span>
              </div>
              {idx < STEPPER_STATES.length - 1 && (
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>→</span>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {errorMsg && (
        <div className="glass-panel gentle-shake-error" style={{ padding: 14, borderColor: 'var(--color-danger-border)', backgroundColor: 'var(--color-danger-bg)', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: 'var(--color-danger-text)', fontWeight: 600, flex: 1, minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{errorMsg}</span>
          </div>
          {failedTranscript && (
            <button onClick={() => processTranscriptAutomatically(failedTranscript, true)} className="btn-primary" style={{ minHeight: 36, flexShrink: 0 }}>
              <RefreshCw size={14} /> {t.retryBtn}
            </button>
          )}
        </div>
      )}

      <div className="split-pane" style={{ display: 'flex', gap: 22, alignItems: 'flex-start' }}>
        {/* Left: Conversational Assistant + Voice Studio */}
        <div style={{ flex: 1.35, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="glass-panel" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: '0.88rem', fontWeight: 500 }}>
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: '#E2573F' }}
              />
              <span>{t.consentText}</span>
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
              <span
                data-testid="sync-status-badge"
                className={`badge ${!isOnline || offlineDrafts.length > 0 ? 'badge-warning' : 'badge-success'}`}
              >
                {!isOnline
                  ? `${t.offlineDraftMode} (${formatLocalizedNumber(offlineDrafts.length, lang)})`
                  : offlineDrafts.length > 0
                    ? `${t.pendingSync} (${formatLocalizedNumber(offlineDrafts.length, lang)})`
                    : t.syncedOnline}
              </span>
              <span className="badge badge-neutral" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{sttBadge}</span>
              <button
                type="button"
                data-testid="sound-cues-toggle"
                aria-pressed={soundCuesOn}
                onClick={() => setSoundCuesOn(setSoundCuesEnabled(!soundCuesOn))}
                className="badge badge-neutral"
                style={{ cursor: 'pointer', border: '1px solid var(--border-subtle)' }}
                title={t.soundCuesHeading}
              >
                {soundCuesOn ? t.cuesOn : t.cuesMuted}
              </button>
              {ttsNotice && <span className="badge badge-info" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{ttsNotice}</span>}
              {extractorBadge && (
                <span className={`badge ${extractorBadge.startsWith('Basic mode') ? 'badge-warning' : 'badge-success'}`} style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                  {extractorBadge}
                </span>
              )}
            </div>
          </div>

          {/* Conversation Thread */}
          <div className="glass-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14, minHeight: 300, maxHeight: 420, overflowY: 'auto' }}>
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '88%',
                  background: m.role === 'user' ? 'var(--terracotta-gradient)' : 'var(--glass-bg-strong)',
                  color: m.role === 'user' ? '#FFFFFF' : 'var(--text-primary)',
                  padding: '12px 16px',
                  borderRadius: m.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  border: m.role === 'assistant' ? '1px solid var(--glass-border)' : 'none',
                  boxShadow: m.role === 'user' ? '0 8px 20px -6px rgba(201,66,43,0.4)' : '0 4px 14px rgba(0,0,0,0.05)'
                }}
              >
                <div style={{ fontSize: '0.72rem', opacity: 0.8, marginBottom: 4, fontWeight: 700 }}>
                  {m.role === 'user' ? t.speakerUser : t.speakerAssistant}
                </div>
                <p style={{ margin: 0, fontSize: '0.94rem', lineHeight: 1.5 }}>{m.text}</p>

                {m.readbackText && (
                  <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 10, backgroundColor: 'var(--glass-bg)', border: '1px solid var(--glass-border)', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    <strong>{t.readBackPrefix}</strong> {m.readbackText}
                  </div>
                )}

                {m.dueList && (
                  <div
                    data-testid="voice-due-list-card"
                    style={{
                      marginTop: 8,
                      padding: '10px 12px',
                      borderRadius: 10,
                      backgroundColor: 'var(--glass-bg)',
                      border: '1px solid var(--glass-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6
                    }}
                  >
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      {t.dueFollowUpVisitsHeading} ({formatLocalizedNumber(m.dueList.length, lang)})
                    </div>
                    {m.dueList.length === 0 ? (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{t.noDueVisitsNow}</div>
                    ) : (
                      m.dueList.map((d) => (
                        <div key={d.followUpId} style={{ fontSize: '0.82rem', paddingBottom: 4, borderBottom: '1px solid var(--border-subtle)' }}>
                          <strong>{d.name}</strong> · {d.village} — {d.reason} <span style={{ color: 'var(--text-muted)' }}>({d.dueText})</span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {m.searchResults && (
                  <div
                    data-testid="voice-search-card"
                    style={{
                      marginTop: 8,
                      padding: '10px 12px',
                      borderRadius: 10,
                      backgroundColor: 'var(--glass-bg)',
                      border: '1px solid var(--glass-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6
                    }}
                  >
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      {t.savedVisitsFoundHeading} ({formatLocalizedNumber(m.searchResults.length, lang)})
                    </div>
                    {m.searchResults.length === 0 ? (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{t.noMatchingVisits}</div>
                    ) : (
                      m.searchResults.map((sr) => (
                        <div key={sr.recordId} style={{ fontSize: '0.82rem', paddingBottom: 4, borderBottom: '1px solid var(--border-subtle)' }}>
                          <strong>{sr.name}</strong> <span className="badge badge-neutral" style={{ fontSize: '0.68rem' }}>{getLocalizedStatusLabel(sr.status, lang)}</span> — {sr.summary}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {m.actions && m.actions.length > 0 && (
                  <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {m.actions.map((a, idx) => (
                      <span
                        key={idx}
                        className={`badge ${a.status === 'completed' ? 'badge-success' : a.status === 'suggested' ? 'badge-warning' : 'badge-neutral'}`}
                      >
                        {a.status.toUpperCase()}: {a.description}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {isBusy && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#E2573F', fontSize: '0.9rem', fontWeight: 700 }}>
                <Loader2 size={16} className="spin" />
                <span>{stageLabels[stage]}</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Voice Recording & Input Dock */}
          <div className="glass-panel-strong" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Circular Mic Hero + 3D/2D Voice Orb + Status */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              {(() => {
                const orbState: VoiceOrbState =
                  stage === 'error'
                    ? 'error'
                    : isRecording && !isPaused
                      ? 'listening'
                      : bahiSavedBurst
                        ? 'saved'
                        : isSpeaking
                          ? 'speaking'
                          : isBusy || stage === 'checking' || stage === 'greeting'
                            ? 'processing'
                            : 'idle';
                return <VoiceOrb state={orbState} audioLevel={audioLevel} statusLabels={mascotLabels} />;
              })()}
              {!isRecording ? (
                <button
                  onClick={handlePressSpeak}
                  disabled={isBusy}
                  aria-label={t.recordStart}
                  className={isBusy ? undefined : 'mic-hero-btn'}
                  style={{
                    width: 82, height: 82, borderRadius: '50%',
                    background: 'var(--terracotta-gradient)',
                    color: '#FFF', border: '3px solid rgba(255,255,255,0.45)',
                    boxShadow: '0 12px 28px -6px rgba(201,66,43,0.55)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    gap: 3, cursor: isBusy ? 'not-allowed' : 'pointer', flexShrink: 0,
                    opacity: isBusy ? 0.6 : 1, transition: 'transform 0.15s ease'
                  }}
                >
                  <Mic size={26} />
                  <span style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{t.speakBtnShort}</span>
                </button>
              ) : (
                <button
                  onClick={stopRecordingAndSend}
                  aria-label={lang === 'en' ? 'Stop and process' : t.finishProcessBtn}
                  className="recording-pulse"
                  style={{
                    width: 82, height: 82, borderRadius: '50%',
                    background: 'linear-gradient(135deg, #dc2626, #991b1b)',
                    color: '#FFF', border: '3px solid rgba(255,255,255,0.6)',
                    boxShadow: '0 0 0 8px rgba(220,38,38,0.2)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    gap: 3, cursor: 'pointer', flexShrink: 0
                  }}
                >
                  <Square size={22} />
                  <span style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase' }}>{t.doneBtnShort}</span>
                </button>
              )}

              <div style={{ flex: 1, minWidth: 200 }}>
                {isRecording ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontWeight: 800, color: '#dc2626', fontSize: '1rem' }}>
                        {isPaused ? t.pausedLabel : t.listeningLabel} · {formatTime(recordDuration)}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 22 }}>
                        {[1, 2, 3, 4, 5, 6].map((i) => (
                          <div key={i} className="wave-bar" style={{ height: `${Math.max(25, Math.min(100, audioLevel + i * 9))}%`, background: '#E2573F' }} />
                        ))}
                      </div>
                    </div>
                    <div
                      data-testid="mic-level-meter"
                      role="meter"
                      aria-label={t.micLevelLabel}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={audioLevel}
                      style={{
                        width: '100%',
                        maxWidth: 240,
                        height: 6,
                        borderRadius: 999,
                        background: 'var(--border)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(4, audioLevel)}%`,
                          height: '100%',
                          background: lowMicWarning ? 'var(--warning)' : 'var(--primary)',
                          transition: 'width 100ms linear',
                        }}
                      />
                    </div>
                    {lowMicWarning && (
                      <div
                        data-testid="low-mic-hint"
                        style={{
                          fontSize: '0.76rem',
                          color: 'var(--warning)',
                          fontWeight: 600,
                        }}
                      >
                        {t.lowMicHint}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={togglePause} className="btn-secondary" style={{ minHeight: 34, padding: '4px 12px', fontSize: '0.8rem' }}>
                        {isPaused ? <Play size={14} /> : <Pause size={14} />}
                        <span>{isPaused ? t.resumeBtn : t.pauseBtn}</span>
                      </button>
                      <button onClick={stopRecordingAndSend} className="btn-primary" style={{ minHeight: 34, padding: '4px 12px', fontSize: '0.8rem', backgroundColor: '#dc2626', borderColor: '#dc2626' }}>
                        <Square size={14} /> {t.finishProcessBtn}
                      </button>
                      <button onClick={cancelRecording} className="btn-ghost" style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.8rem' }}>
                        {t.cancel}
                      </button>
                    </div>
                  </div>
                ) : isSpeaking ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="badge badge-info">{t.speakingResponse}</span>
                    <button onClick={stopAudioPlayback} className="btn-secondary" style={{ minHeight: 32, padding: '3px 10px', fontSize: '0.78rem' }}>
                      {t.stopAudioBtn}
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: 4 }}>
                      {t.speakTapMicTitle}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      {t.speakSupportsSubtitle}
                    </div>
                  </div>
                )}
              </div>

              {lastAssistantMsg && (
                <button
                  onClick={() => {
                    unlockBrowserAudio();
                    speakText(lastAssistantMsg.text);
                  }}
                  className="btn-secondary"
                  style={{ minHeight: 38, padding: '6px 12px', fontSize: '0.82rem' }}
                >
                  <RotateCcw size={14} /> {t.replayBtn}
                </button>
              )}
            </div>

            {transcript && (
              <div style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--glass-bg)', fontSize: '0.9rem', border: '1px solid var(--glass-border)' }}>
                <strong>{t.liveTranscriptLabel}</strong> {transcript}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    unlockBrowserAudio();
                    processTranscriptAutomatically(typedText, true);
                  }
                }}
                placeholder={t.typeVisitPlaceholder}
                style={{ flex: 1 }}
              />
              <button
                onClick={() => {
                  unlockBrowserAudio();
                  processTranscriptAutomatically(typedText, true);
                }}
                disabled={isBusy || !typedText.trim()}
                className="btn-primary"
                style={{ background: 'var(--terracotta-gradient)', border: 'none', minWidth: 48 }}
                aria-label={lang === 'en' ? 'Send and process' : t.processTranscript}
              >
                <Send size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, borderTop: '1px solid var(--glass-border)', paddingTop: 10 }}>
              <button onClick={handleRunDemo} className="btn-ghost" style={{ fontSize: '0.82rem', color: '#E2573F', fontWeight: 700 }}>
                <Sparkles size={14} /> {t.demoButton}
              </button>
              <button onClick={() => setShowFullDebrief((s) => !s)} className="btn-ghost" style={{ fontSize: '0.82rem' }}>
                <Keyboard size={14} /> {showFullDebrief ? t.hideBatchTranscript : t.pasteFullTranscript}
              </button>
            </div>

            {showFullDebrief && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 }}>
                <textarea
                  rows={4}
                  value={transcript || typedText}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder={t.pastePlaceholder}
                />
                <button onClick={handleFullDebriefSubmit} disabled={isBusy} className="btn-primary" style={{ background: 'var(--terracotta-gradient)', border: 'none' }}>
                  <FileText size={16} /> {t.processTranscript}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Structured Records + Offline Draft Queue */}
        <div className="speak-side-pane" style={{ flex: 0.9, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 20 }}>
          {offlineDrafts.length > 0 && (
            <div className="glass-panel" data-testid="offline-queue-panel" style={{ padding: 16, borderColor: 'var(--color-warning-border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: '0.9rem' }}>{t.offlineQueueTitle} ({formatLocalizedNumber(offlineDrafts.length, lang)})</strong>
                <button
                  onClick={async () => {
                    setErrorMsg(null);
                    setSyncingOffline(true);
                    const res = await syncOfflineDrafts();
                    const remaining = listOfflineDrafts();
                    setOfflineDrafts(remaining);
                    setSyncingOffline(false);
                    if (res.failedCount > 0) {
                      const firstErr = remaining.find((d) => d.errorMessage)?.errorMessage || 'Sync failed.';
                      setErrorMsg(`${res.failedCount}: ${firstErr}`);
                    }
                    if (res.lastSessionResult) onSessionReady(res.lastSessionResult);
                  }}
                  disabled={syncingOffline || !isOnline}
                  className="btn-primary"
                  style={{ minHeight: 30, padding: '3px 10px', fontSize: '0.76rem' }}
                >
                  {syncingOffline ? t.syncingBtn : t.syncNowBtn}
                </button>
              </div>
              <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', margin: '0 0 8px' }}>
                {t.offlineQueueNote}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {offlineDrafts.map((d) => (
                  <div key={d.id} style={{ padding: 8, borderRadius: 8, background: 'var(--bg-subtle)', fontSize: '0.78rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className={`badge ${d.syncStatus === 'conflict' || d.syncStatus === 'failed' ? 'badge-danger' : 'badge-warning'}`}>
                        {d.syncStatus}
                      </span>
                      <button
                        onClick={() => { removeOfflineDraft(d.id); setOfflineDrafts(listOfflineDrafts()); }}
                        className="btn-ghost"
                        style={{ padding: '2px 6px', fontSize: '0.72rem' }}
                      >
                        {t.removeBtn}
                      </button>
                    </div>
                    <div style={{ marginTop: 4 }}>{d.transcript.slice(0, 90)}{d.transcript.length > 90 ? '…' : ''}</div>
                    {d.errorMessage && <div style={{ color: 'var(--color-danger-text)', marginTop: 2 }}>{d.errorMessage}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Integrity Counter Strip */}
          <div className="glass-panel" data-testid="speak-integrity-counter" style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)' }}>
                {t.integrityHeading}
              </span>
              {liveReconciliation && (
                <button
                  type="button"
                  aria-label={t.speakCountBtn}
                  className="btn-ghost"
                  style={{ minHeight: 32, padding: '2px 8px', fontSize: '0.75rem' }}
                  onClick={() => {
                    unlockBrowserAudio();
                    const m = liveReconciliation.visitsMentioned ?? liveReconciliation.recordsFound;
                    const s = liveReconciliation.recordsFound;
                    const n = liveReconciliation.recordsIncomplete;
                    speakText(buildSpokenIntegrityCountText(selectedLanguage, m, s, n));
                  }}
                >
                  <Volume2 size={13} /> {t.speakCountBtn}
                </button>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, textAlign: 'center' }}>
              <div style={{ padding: '8px 6px', borderRadius: 10, background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                  <OdometerNumber value={liveReconciliation ? (liveReconciliation.visitsMentioned ?? liveReconciliation.recordsFound) : liveRecords.length} />
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t.integrityMentioned}</div>
              </div>
              <div style={{ padding: '8px 6px', borderRadius: 10, background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#16a34a' }}>
                  <OdometerNumber value={liveReconciliation ? liveReconciliation.recordsFound : liveRecords.length} />
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t.integritySaved}</div>
              </div>
              <div style={{ padding: '8px 6px', borderRadius: 10, background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: (liveReconciliation?.recordsIncomplete || 0) > 0 ? '#d97706' : 'var(--text-primary)' }}>
                  <OdometerNumber value={liveReconciliation ? liveReconciliation.recordsIncomplete : liveRecords.filter((r) => r.status !== 'confirmed').length} />
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t.integrityNeedsDetail}</div>
              </div>
            </div>
            {liveReconciliation && liveReconciliation.visitsMentioned !== undefined && liveReconciliation.visitsMentioned !== liveReconciliation.recordsFound && (
              <div className="badge badge-warning" style={{ width: '100%', marginTop: 8, justifyContent: 'center' }}>
                {t.integrityMismatchPrefix} {formatLocalizedNumber(liveReconciliation.visitsMentioned, lang)} / {formatLocalizedNumber(liveReconciliation.recordsFound, lang)}
              </div>
            )}
          </div>

          <div className="glass-panel" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
                <MessageSquare size={17} color="#E2573F" />
                {t.capturedInSession} ({formatLocalizedNumber(liveRecords.length, lang)})
              </h3>
            </div>

            {liveRecords.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.5, margin: 0 }}>
                {t.capturedEmptyDesc}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {liveRecords.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--glass-bg-strong)',
                      border: '1px solid var(--glass-border)'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <strong style={{ fontSize: '0.94rem' }}>
                        {r.fields.name?.value || t.unnamedBeneficiary}
                      </strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {stampedRecordIds.has(r.id) && (
                          <span data-testid="ink-stamp-saved" className="ink-stamp-seal">{t.savedStamp}</span>
                        )}
                        <span className={`badge ${r.status === 'confirmed' ? 'badge-success' : 'badge-warning'}`}>
                          {getLocalizedStatusLabel(r.status, lang)}
                        </span>
                      </div>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {r.fields.beneficiaryType?.value ? getLocalizedBeneficiaryTypeLabel(r.fields.beneficiaryType.value, lang) : t.typePending}
                      {r.fields.gestation ? ` · ${r.fields.gestation.value.raw}` : ''}
                      {r.fields.age ? ` · ${r.fields.age.value.raw}` : ''}
                      {r.fields.place ? ` · ${r.fields.place.value}` : ''}
                    </div>
                    {r.issues.length > 0 && (
                      <div style={{ marginTop: 6, fontSize: '0.78rem', color: 'var(--color-warning-text)' }}>
                        {t.missingPrefix} {r.issues.map((i) => i.field).join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
