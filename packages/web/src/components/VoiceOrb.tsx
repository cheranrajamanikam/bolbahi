import React, { useEffect, useRef, useState } from 'react';

export type VoiceOrbState = 'idle' | 'listening' | 'processing' | 'speaking' | 'saved' | 'error';

export const MASCOT_STATUS_LABELS: Record<VoiceOrbState, string> = {
  idle: 'Ready',
  listening: 'Listening',
  processing: 'Thinking',
  speaking: 'Speaking',
  saved: 'Saved',
  error: 'Needs retry'
};

export interface VoiceOrbCapability {
  canUse3D: boolean;
  reducedMotion: boolean;
  reason: 'ok' | 'reduced-motion' | 'low-end-device' | 'no-webgl' | 'ssr';
}

export function detectVoiceOrbCapability(): VoiceOrbCapability {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { canUse3D: false, reducedMotion: false, reason: 'ssr' };
  }

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  if (reducedMotion) {
    return { canUse3D: false, reducedMotion: true, reason: 'reduced-motion' };
  }

  if (
    (window as any).__BOLBAHI_FORCE_NO_WEBGL__ === true ||
    window.location.search.includes('webgl=0')
  ) {
    return { canUse3D: false, reducedMotion: false, reason: 'no-webgl' };
  }

  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
  const mem = typeof (navigator as any).deviceMemory === 'number' ? (navigator as any).deviceMemory : 4;
  if (cores <= 2 || mem <= 2) {
    return { canUse3D: false, reducedMotion: false, reason: 'low-end-device' };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      return { canUse3D: false, reducedMotion: false, reason: 'no-webgl' };
    }
  } catch {
    return { canUse3D: false, reducedMotion: false, reason: 'no-webgl' };
  }

  return { canUse3D: true, reducedMotion: false, reason: 'ok' };
}

interface VoiceOrbProps {
  state: VoiceOrbState;
  audioLevel?: number;
  statusLabels?: Partial<Record<VoiceOrbState, string>>;
}

const SPEAK_MOUTH_FRAMES = [2.2, 5.2, 3.6, 6.2, 2.8, 4.7];

export const VoiceOrb: React.FC<VoiceOrbProps> = ({ state, audioLevel = 0, statusLabels }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );
  const [isBlinking, setIsBlinking] = useState(false);
  const [pupilOffset, setPupilOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [speakMouthRy, setSpeakMouthRy] = useState(4.2);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMotion = () => setReducedMotion(Boolean(mq?.matches));
    const onVis = () => setTabHidden(document.visibilityState === 'hidden');
    mq?.addEventListener?.('change', onMotion);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      mq?.removeEventListener?.('change', onMotion);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Natural blink every 3-5 seconds (paused under reduced-motion or hidden tab)
  useEffect(() => {
    if (reducedMotion || tabHidden || typeof window === 'undefined' || state === 'saved') {
      setIsBlinking(false);
      return;
    }
    let blinkWait: ReturnType<typeof setTimeout> | undefined;
    let blinkOpen: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const schedule = () => {
      const delay = 3000 + Math.floor(Math.random() * 2000);
      blinkWait = setTimeout(() => {
        if (cancelled) return;
        setIsBlinking(true);
        blinkOpen = setTimeout(() => {
          if (cancelled) return;
          setIsBlinking(false);
          schedule();
        }, 140);
      }, delay);
    };

    schedule();
    return () => {
      cancelled = true;
      if (blinkWait) clearTimeout(blinkWait);
      if (blinkOpen) clearTimeout(blinkOpen);
    };
  }, [reducedMotion, tabHidden, state]);

  // Subtle pointer-following pupils in idle/ready states (paused if hidden or reduced motion)
  useEffect(() => {
    if (reducedMotion || tabHidden || typeof window === 'undefined') {
      setPupilOffset({ x: 0, y: 0 });
      return;
    }
    let rafId: number | null = null;
    const onPointerMove = (e: PointerEvent) => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const el = rootRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / 220));
        const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / 220));
        setPupilOffset({
          x: Number((dx * 2.6).toFixed(2)),
          y: Number((dy * 2.2).toFixed(2))
        });
      });
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, tabHidden]);

  // Mouth opens/closes with slight random variation ONLY while audio playback is really active
  useEffect(() => {
    if (state !== 'speaking' || reducedMotion || tabHidden || typeof window === 'undefined') {
      setSpeakMouthRy(4.2);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const nextIdx = Math.floor(Math.random() * SPEAK_MOUTH_FRAMES.length);
      setSpeakMouthRy(SPEAK_MOUTH_FRAMES[nextIdx]);
      timer = setTimeout(tick, 110 + Math.floor(Math.random() * 75));
    };
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [state, reducedMotion, tabHidden]);

  const amp = Math.max(0, Math.min(1, audioLevel / 100));
  const look = reducedMotion
    ? { x: 0, y: 0 }
    : state === 'processing'
      ? { x: 0.4, y: -3.2 }
      : pupilOffset;

  const scleraRadius = state === 'listening' ? 11.2 : 9.8;
  const browOffsetY = state === 'speaking' ? -2.2 : state === 'listening' ? -1.4 : 0;
  const listenLeanStyle: React.CSSProperties | undefined =
    state === 'listening' && !reducedMotion
      ? { transform: `scale(${(1.03 + amp * 0.05).toFixed(3)}) rotate(-1.5deg)` }
      : undefined;

  return (
    <div
      ref={rootRef}
      data-testid="voice-orb"
      data-orb-mode="bahi-svg"
      data-orb-state={state}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-orb-paused={tabHidden ? 'true' : 'false'}
      className="bahi-container"
    >
      <div
        className={`bahi-stage bahi-stage--${state}${reducedMotion ? ' bahi-stage--reduced' : ''}`}
        style={listenLeanStyle}
        aria-hidden="true"
      >
        {state === 'listening' && !reducedMotion && (
          <span
            className="bahi-ripple"
            style={{
              transform: `scale(${(1.02 + amp * 0.1).toFixed(3)})`,
              opacity: Number((0.28 + amp * 0.45).toFixed(2))
            }}
          />
        )}

        <svg
          viewBox="0 0 120 140"
          className={`bahi-svg bahi-svg--${state}${reducedMotion ? ' bahi-svg--reduced' : ''}`}
        >
          {/* Ink-colored bookmark ribbon sticking out of the top */}
          <g className={`bahi-ribbon${state === 'processing' && !reducedMotion ? ' bahi-ribbon--flutter' : ''}`}>
            <path
              d="M78 14 L78 3 L90 3 L90 14 L84 10 Z"
              fill="var(--bahi-ribbon)"
              stroke="var(--bahi-paper)"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </g>

          {/* Thin cream page-edge sliver visible on right & bottom */}
          <rect
            x="19"
            y="18"
            width="86"
            height="112"
            rx="14"
            fill="var(--bahi-paper)"
            stroke="var(--bahi-outline)"
            strokeWidth="1.8"
          />
          <line x1="99" y1="26" x2="99" y2="122" stroke="var(--bahi-outline)" strokeWidth="0.9" strokeOpacity="0.25" />

          {/* Main upright vermilion bahi-khata cloth cover */}
          <rect
            x="14"
            y="13"
            width="85"
            height="111"
            rx="13"
            fill="var(--bahi-cover)"
            stroke="var(--bahi-outline)"
            strokeWidth="1.8"
          />

          {/* Darker spine strip on left edge + 3 small cream stitch marks */}
          <path
            d="M27 13 L30 13 L30 124 L27 124 A13 13 0 0 1 14 111 L14 26 A13 13 0 0 1 27 13 Z"
            fill="var(--bahi-spine)"
            stroke="var(--bahi-outline)"
            strokeWidth="1.4"
          />
          <rect x="19" y="38" width="7" height="3.2" rx="1.6" fill="var(--bahi-paper)" />
          <rect x="19" y="67" width="7" height="3.2" rx="1.6" fill="var(--bahi-paper)" />
          <rect x="19" y="96" width="7" height="3.2" rx="1.6" fill="var(--bahi-paper)" />

          {/* Eyebrows */}
          {state === 'error' ? (
            <>
              <path d="M47 45 L59 48.5" stroke="var(--bahi-ink)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <path d="M87 45 L75 48.5" stroke="var(--bahi-ink)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            </>
          ) : (
            <g className="bahi-brows" transform={`translate(0, ${browOffsetY})`}>
              <path d="M48 46.5 Q54 43.5 60 46.5" stroke="var(--bahi-ink)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
              <path d="M74 46.5 Q80 43.5 86 46.5" stroke="var(--bahi-ink)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
            </g>
          )}

          {/* Two big close-set eyes (or happy arcs on saved) */}
          {state === 'saved' ? (
            <>
              <path d="M46.5 64 Q54 55.5 61.5 64" stroke="var(--bahi-ink)" strokeWidth="3" strokeLinecap="round" fill="none" />
              <path d="M72.5 64 Q80 55.5 87.5 64" stroke="var(--bahi-ink)" strokeWidth="3" strokeLinecap="round" fill="none" />
            </>
          ) : (
            <>
              {/* Eye scleras */}
              {isBlinking ? (
                <>
                  <line x1="46" y1="62" x2="62" y2="62" stroke="var(--bahi-ink)" strokeWidth="2.8" strokeLinecap="round" />
                  <line x1="72" y1="62" x2="88" y2="62" stroke="var(--bahi-ink)" strokeWidth="2.8" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="54" cy="62" r={scleraRadius} fill="var(--bahi-sclera)" stroke="var(--bahi-outline)" strokeWidth="1.4" />
                  <circle cx="80" cy="62" r={scleraRadius} fill="var(--bahi-sclera)" stroke="var(--bahi-outline)" strokeWidth="1.4" />
                  <g transform={`translate(${look.x}, ${look.y})`}>
                    <circle cx="54" cy="62" r="4.6" fill="var(--bahi-ink)" />
                    <circle cx="80" cy="62" r="4.6" fill="var(--bahi-ink)" />
                    <circle cx="52.4" cy="60" r="1.6" fill="var(--bahi-sclera)" />
                    <circle cx="78.4" cy="60" r="1.6" fill="var(--bahi-sclera)" />
                  </g>
                </>
              )}
            </>
          )}

          {/* Two small cream cheek dots */}
          <circle cx="43.5" cy="75.5" r="3" fill="var(--bahi-paper)" opacity="0.85" />
          <circle cx="90.5" cy="75.5" r="3" fill="var(--bahi-paper)" opacity="0.85" />

          {/* Small ink mouth */}
          {state === 'speaking' ? (
            <ellipse
              cx="67"
              cy="83"
              rx="6.2"
              ry={reducedMotion ? 4.4 : speakMouthRy}
              fill="var(--bahi-ink)"
            />
          ) : state === 'listening' ? (
            <ellipse cx="67" cy="83" rx="3.8" ry="3.2" fill="var(--bahi-ink)" />
          ) : state === 'processing' ? (
            <path d="M62 83.5 Q67 81.5 72 83.5" stroke="var(--bahi-ink)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          ) : state === 'saved' ? (
            <path d="M58 80 Q67 90 76 80" stroke="var(--bahi-ink)" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          ) : state === 'error' ? (
            <path d="M60 86.5 Q67 80.5 74 86.5" stroke="var(--bahi-ink)" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          ) : (
            <path d="M60 81 Q67 87.5 74 81" stroke="var(--bahi-ink)" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          )}
        </svg>
      </div>

      <span data-testid="mascot-status-label" className={`bahi-status-pill bahi-status-pill--${state}`}>
        {statusLabels?.[state] || MASCOT_STATUS_LABELS[state]}
      </span>
    </div>
  );
};
