import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import type { VoiceOrbState } from './VoiceOrb3D';

export type { VoiceOrbState };

const LazyVoiceOrb3D = lazy(() => import('./VoiceOrb3D'));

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

class OrbErrorBoundary extends Component<
  { onError: () => void; fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export const VoiceOrb2D: React.FC<{
  state: VoiceOrbState;
  audioLevel: number;
  reducedMotion?: boolean;
}> = ({ state, audioLevel, reducedMotion }) => {
  const amp = Math.max(0, Math.min(1, audioLevel / 100));
  const scale = state === 'listening' && !reducedMotion ? 1 + amp * 0.14 : 1;

  return (
    <div
      className={`voice-orb-2d voice-orb-2d--${state}${reducedMotion ? ' voice-orb-2d--reduced' : ''}`}
      style={{
        transform: `scale(${scale.toFixed(3)})`,
        ['--orb-amp' as any]: amp.toFixed(2)
      }}
    >
      <div className="voice-orb-2d__core" />
      <div className="voice-orb-2d__sheen" />
    </div>
  );
};

interface VoiceOrbProps {
  state: VoiceOrbState;
  audioLevel?: number;
  size?: number;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  state,
  audioLevel = 0,
  size = 96
}) => {
  const [capability, setCapability] = useState<VoiceOrbCapability>(() => detectVoiceOrbCapability());
  const [fallbackForced, setFallbackForced] = useState(false);
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );

  useEffect(() => {
    const onVisibility = () => {
      setTabHidden(document.visibilityState === 'hidden');
    };
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMotionChange = () => setCapability(detectVoiceOrbCapability());

    document.addEventListener('visibilitychange', onVisibility);
    mq?.addEventListener?.('change', onMotionChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      mq?.removeEventListener?.('change', onMotionChange);
    };
  }, []);

  const show3D = capability.canUse3D && !fallbackForced;
  const fallback2D = (
    <VoiceOrb2D
      state={state}
      audioLevel={audioLevel}
      reducedMotion={capability.reducedMotion}
    />
  );

  return (
    <div
      data-testid="voice-orb"
      data-orb-mode={show3D ? '3d' : '2d'}
      data-orb-state={state}
      data-orb-paused={tabHidden ? 'true' : 'false'}
      aria-hidden="true"
      className="voice-orb-shell"
      style={{ width: size, height: size }}
    >
      {show3D ? (
        <OrbErrorBoundary onError={() => setFallbackForced(true)} fallback={fallback2D}>
          <Suspense fallback={fallback2D}>
            <LazyVoiceOrb3D
              state={state}
              audioLevel={audioLevel}
              paused={tabHidden}
              onFallback={() => setFallbackForced(true)}
            />
          </Suspense>
        </OrbErrorBoundary>
      ) : (
        fallback2D
      )}
    </div>
  );
};
