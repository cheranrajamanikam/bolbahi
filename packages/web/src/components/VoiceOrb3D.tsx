import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export type VoiceOrbState = 'idle' | 'listening' | 'processing' | 'speaking';

interface VoiceOrb3DProps {
  state: VoiceOrbState;
  audioLevel: number;
  paused: boolean;
  onFallback: (reason: string) => void;
}

const VERTEX_SHADER = `
  uniform float uTime;
  uniform float uAmp;
  uniform float uSwirl;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vNoise;

  void main() {
    vec3 p = position;
    float w1 = sin(p.x * 3.1 + uTime * (1.5 + uSwirl * 2.0)) * cos(p.y * 2.7 + uTime * 1.1);
    float w2 = cos(p.z * 3.4 - uTime * (1.2 + uSwirl * 1.6)) * sin(p.x * 2.2 + uTime * 0.8);
    float disp = (w1 * 0.55 + w2 * 0.45) * (0.035 + uAmp * 0.14);
    float breathe = sin(uTime * 1.35) * 0.025;
    vec3 displaced = position + normal * (disp + breathe);
    vNoise = w1 * 0.5 + 0.5;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = `
  uniform vec3 uCoreColor;
  uniform vec3 uWarmRim;
  uniform vec3 uCreamHighlight;
  uniform float uGlow;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vNoise;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.1);
    float sheen = clamp(dot(n, normalize(vec3(0.45, 0.72, 0.52))) * 0.5 + 0.5, 0.0, 1.0);
    vec3 base = mix(uCoreColor, uWarmRim, clamp(vNoise * 0.55 + sheen * 0.45, 0.0, 1.0));
    vec3 col = mix(base, uCreamHighlight, fresnel * (0.55 + uGlow * 0.35));
    gl_FragColor = vec4(col, 0.96);
  }
`;

const OrbMesh: React.FC<{
  state: VoiceOrbState;
  audioLevel: number;
  onLowFps: () => void;
}> = ({ state, audioLevel, onLowFps }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const smoothedAmpRef = useRef(0);
  const fpsCheckRef = useRef({ frames: 0, elapsed: 0, tripped: false });

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmp: { value: 0 },
      uSwirl: { value: 0 },
      uGlow: { value: 0.25 },
      uCoreColor: { value: new THREE.Color('#B03A25') },
      uWarmRim: { value: new THREE.Color('#E2573F') },
      uCreamHighlight: { value: new THREE.Color('#FBE7D3') }
    }),
    []
  );

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const fpsState = fpsCheckRef.current;
    if (!fpsState.tripped) {
      fpsState.frames += 1;
      fpsState.elapsed += rawDelta;
      if (fpsState.elapsed >= 1.6) {
        const avgFps = fpsState.frames / fpsState.elapsed;
        if (avgFps < 22) {
          fpsState.tripped = true;
          onLowFps();
          return;
        }
        fpsState.frames = 0;
        fpsState.elapsed = 0;
      }
    }

    const normLevel = Math.max(0, Math.min(1, audioLevel / 100));
    let targetAmp = 0.08;
    let targetSwirl = 0.15;
    let targetGlow = 0.22;
    let speedMult = 1.0;

    if (state === 'listening') {
      targetAmp = 0.22 + normLevel * 0.78;
      targetSwirl = 0.45 + normLevel * 0.35;
      targetGlow = 0.48 + normLevel * 0.35;
      speedMult = 1.45;
    } else if (state === 'processing') {
      targetAmp = 0.32;
      targetSwirl = 1.0;
      targetGlow = 0.42;
      speedMult = 1.9;
    } else if (state === 'speaking') {
      targetAmp = 0.34 + 0.18 * Math.sin(uniforms.uTime.value * 5.2);
      targetSwirl = 0.55;
      targetGlow = 0.62;
      speedMult = 1.6;
    }

    smoothedAmpRef.current += (targetAmp - smoothedAmpRef.current) * 0.14;
    uniforms.uTime.value += delta * speedMult;
    uniforms.uAmp.value = smoothedAmpRef.current;
    uniforms.uSwirl.value += (targetSwirl - uniforms.uSwirl.value) * 0.08;
    uniforms.uGlow.value += (targetGlow - uniforms.uGlow.value) * 0.1;

    if (meshRef.current) {
      meshRef.current.rotation.y += delta * (state === 'processing' ? 1.35 : 0.35);
      meshRef.current.rotation.x = Math.sin(uniforms.uTime.value * 0.45) * 0.18;
    }
  });

  useEffect(() => {
    return () => {
      meshRef.current?.geometry?.dispose();
    };
  }, []);

  return (
    <mesh ref={meshRef} scale={1.16}>
      <icosahedronGeometry args={[1, 4]} />
      <shaderMaterial
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
      />
    </mesh>
  );
};

export const VoiceOrb3D: React.FC<VoiceOrb3DProps> = ({ state, audioLevel, paused, onFallback }) => {
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={paused ? 'never' : 'always'}
      camera={{ position: [0, 0, 3.25], fov: 42 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      style={{ width: '100%', height: '100%', display: 'block' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            onFallback('webgl-context-lost');
          },
          { once: true }
        );
      }}
    >
      <OrbMesh
        state={state}
        audioLevel={audioLevel}
        onLowFps={() => onFallback('low-fps')}
      />
    </Canvas>
  );
};

export default VoiceOrb3D;
