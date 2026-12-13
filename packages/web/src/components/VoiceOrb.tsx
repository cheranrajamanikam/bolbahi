import React, { useEffect, useId, useRef, useState } from 'react';

export type VoiceOrbState = 'idle' | 'listening' | 'processing' | 'speaking' | 'error';

export const MASCOT_STATUS_LABELS: Record<VoiceOrbState, string> = {
  idle: 'Ready',
  listening: 'Listening',
  processing: 'Thinking',
  speaking: 'Speaking',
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
  size?: number;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  state,
  audioLevel = 0,
  size = 88
}) => {
  const gradId = useId().replace(/:/g, '');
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

  // Random natural blink timer (paused under reduced-motion or hidden tab)
  useEffect(() => {
    if (reducedMotion || tabHidden || typeof window === 'undefined') {
      setIsBlinking(false);
      return;
    }
    let blinkTimeout: ReturnType<typeof setTimeout> | undefined;
    let openTimeout: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const scheduleBlink = () => {
      const waitMs = 2600 + Math.floor(Math.random() * 2600);
      blinkTimeout = setTimeout(() => {
        if (cancelled) return;
        setIsBlinking(true);
        openTimeout = setTimeout(() => {
          if (cancelled) return;
          setIsBlinking(false);
          scheduleBlink();
        }, 140);
      }, waitMs);
    };

    scheduleBlink();
    return () => {
      cancelled = true;
      if (blinkTimeout) clearTimeout(blinkTimeout);
      if (openTimeout) clearTimeout(openTimeout);
    };
  }, [reducedMotion, tabHidden]);

  // Subtle pointer-following pupils (rAF-throttled, disabled under reduced-motion)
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
          x: Number((dx * 3.2).toFixed(2)),
          y: Number((dy * 2.6).toFixed(2))
        });
      });
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, tabHidden]);

  const amp = Math.max(0, Math.min(1, audioLevel / 100));
  const lookOffset =
    reducedMotion
      ? { x: 0, y: 0 }
      : state === 'processing'
        ? { x: 0.4, y: -3.4 }
        : pupilOffset;

  const eyeRadiusY = isBlinking ? 0.9 : state === 'listening' ? 6.4 : 5.4;
  const eyeRadiusX = state === 'listening' ? 5.6 : 5.0;
  const browLift = state === 'speaking' ? -2.2 : state === 'listening' ? -1.4 : 0;
  const leanScale = state === 'listening' && !reducedMotion ? 1.05 + amp * 0.08 : 1;

  return (
    <div
      ref={rootRef}
      data-testid="voice-orb"
      data-orb-mode="mascot-svg"
      data-orb-state={state}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-orb-paused={tabHidden ? 'true' : 'false'}
      className="mascot-container"
      style={{ ['--mascot-amp' as any]: amp.toFixed(2) }}
    >
      <div
        className={`mascot-stage mascot-stage--${state}${reducedMotion ? ' mascot-stage--reduced' : ''}`}
        style={{
          width: size,
          height: size,
          transform: `scale(${leanScale.toFixed(3)})`
        }}
        aria-hidden="true"
      >
        {state === 'listening' && !reducedMotion && (
          <>
            <span
              className="mascot-ripple mascot-ripple--outer"
              style={{ transform: `scale(${(1.06 + amp * 0.28).toFixed(3)})`, opacity: 0.25 + amp * 0.45 }}
            />
            <span
              className="mascot-ripple mascot-ripple--inner"
              style={{ transform: `scale(${(1.02 + amp * 0.16).toFixed(3)})`, opacity: 0.32 + amp * 0.45 }}
            />
          </>
        )}

        <svg
          viewBox="0 0 100 100"
          width={size}
          height={size}
          className={`mascot-face mascot-face--${state}${reducedMotion ? ' mascot-face--reduced' : ''}`}
        >
          <defs>
            <radialGradient id={`faceGrad-${gradId}`} cx="36%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#F6A278" />
              <stop offset="46%" stopColor="#E2573F" />
              <stop offset="100%" stopColor="#A93220" />
            </radialGradient>
            <radialGradient id={`shineGrad-${gradId}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFF7ED" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#FFF7ED" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Warm vermilion character sphere */}
          <circle
            cx="50"
            cy="50"
            r="43"
            fill={`url(#faceGrad-${gradId})`}
            stroke="#2B211E"
            strokeWidth="2.4"
          />
          <ellipse cx="36" cy="27" rx="16" ry="9" transform="rotate(-22 36 27)" fill={`url(#shineGrad-${gradId})`} />

          {/* Warm cheeks */}
          <ellipse cx="26.5" cy="57" rx="5.5" ry="3.2" fill="#FBE7D3" opacity="0.28" />
          <ellipse cx="73.5" cy="57" rx="5.5" ry="3.2" fill="#FBE7D3" opacity="0.28" />

          {/* Eyebrows */}
          {state === 'error' ? (
            <>
              <path d="M28 36 L41 39" stroke="#1F1B18" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <path d="M72 36 L59 39" stroke="#1F1B18" strokeWidth="2.6" strokeLinecap="round" fill="none" />
            </>
          ) : (
            <g transform={`translate(0, ${browLift})`}>
              <path d="M29 36 Q35 32.5 41 36" stroke="#1F1B18" strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <path d="M59 36 Q65 32.5 71 36" stroke="#1F1B18" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            </g>
          )}

          {/* Left & Right Eyes (ink sclera + cream specular catchlight) */}
          <g transform={`translate(${lookOffset.x}, ${lookOffset.y})`}>
            <ellipse cx="35.5" cy="47" rx={eyeRadiusX} ry={eyeRadiusY} fill="#1F1B18" />
            <ellipse cx="64.5" cy="47" rx={eyeRadiusX} ry={eyeRadiusY} fill="#1F1B18" />
            {!isBlinking && (
              <>
                <circle cx="33.8" cy="44.8" r="1.7" fill="#FFFDF9" />
                <circle cx="62.8" cy="44.8" r="1.7" fill="#FFFDF9" />
              </>
            )}
          </g>

          {/* Expressive Mouth */}
          {state === 'speaking' ? (
            <ellipse
              cx="50"
              cy="67"
              rx="8.2"
              ry={reducedMotion ? 5.2 : 5.8}
              fill="#1F1B18"
              stroke="#FFF7ED"
              strokeWidth="1.2"
              className={reducedMotion ? undefined : 'mascot-mouth--speaking'}
            />
          ) : state === 'processing' ? (
            <circle cx="51" cy="67" r="3.4" fill="#1F1B18" />
          ) : state === 'error' ? (
            <path d="M40 69 Q45 64 50 68 Q55 72 60 67" stroke="#1F1B18" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          ) : state === 'listening' ? (
            <ellipse cx="50" cy="67" rx="5.5" ry="4" fill="#1F1B18" />
          ) : (
            <path d="M39 64 Q50 74 61 64" stroke="#1F1B18" strokeWidth="3" strokeLinecap="round" fill="none" />
          )}
        </svg>
      </div>

      <span
        data-testid="mascot-status-label"
        className={`mascot-status-pill mascot-status-pill--${state}`}
      >
        {MASCOT_STATUS_LABELS[state]}
      </span>
    </div>
  );
};
