import React, { useRef, useState } from 'react';

interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTiltDeg?: number;
}

export const TiltCard: React.FC<TiltCardProps> = ({
  maxTiltDeg = 6.5,
  className = '',
  style,
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; active: boolean }>({
    rx: 0,
    ry: 0,
    active: false
  });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const clampedMax = Math.min(8, Math.max(2, maxTiltDeg));
    const ry = Number(((px - 0.5) * 2 * clampedMax).toFixed(2));
    const rx = Number(((0.5 - py) * 2 * clampedMax).toFixed(2));
    setTilt({ rx, ry, active: true });
  };

  const handleLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e);
    if (tilt.active || tilt.rx !== 0 || tilt.ry !== 0) {
      setTilt({ rx: 0, ry: 0, active: false });
    }
  };

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onPointerCancel={handleLeave}
      className={`tilt-card${tilt.active ? ' tilt-card--active' : ''}${className ? ` ${className}` : ''}`}
      style={{
        ...style,
        transform: tilt.active
          ? `perspective(950px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(2px)`
          : 'perspective(950px) rotateX(0deg) rotateY(0deg) translateZ(0px)'
      }}
      {...rest}
    >
      {children}
    </div>
  );
};
