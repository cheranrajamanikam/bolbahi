/**
 * Browser audio utilities:
 * 1. Converts any MediaRecorder blob into clean mono 16kHz 16-bit PCM WAV.
 * 2. Applies far-field conditioning (85Hz rumble/hum high-pass filter, active-frame
 *    gain normalization, and soft-knee limiting) for quiet or distant speakers.
 * 3. Provides pre-roll PCM buffer merging so opening syllables are not clipped.
 */

export interface FarFieldNormalizationResult {
  samples: Float32Array;
  peakBefore: number;
  rmsBefore: number;
  rmsAfter: number;
  gainAppliedDb: number;
}

export function normalizeFarFieldPcm(
  input: Float32Array,
  sampleRate: number = 16000
): FarFieldNormalizationResult {
  const n = input.length;
  if (n === 0) {
    return { samples: new Float32Array(0), peakBefore: 0, rmsBefore: 0, rmsAfter: 0, gainAppliedDb: 0 };
  }

  // 1. 1st-order ~85 Hz high-pass filter to reduce AC hum & room rumble
  const dt = 1 / Math.max(8000, sampleRate);
  const rc = 1 / (2 * Math.PI * 85);
  const alpha = rc / (rc + dt);
  const hp = new Float32Array(n);
  let prevX = 0;
  let prevY = 0;
  let sumSqBefore = 0;
  let peakBefore = 0;

  for (let i = 0; i < n; i++) {
    const x = Number.isFinite(input[i]) ? input[i] : 0;
    const absX = Math.abs(x);
    if (absX > peakBefore) peakBefore = absX;
    sumSqBefore += x * x;

    const y = alpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    hp[i] = y;
  }
  const rmsBefore = Math.sqrt(sumSqBefore / n);

  // 2. Estimate active-speech RMS using top-25% energy 20ms frames and noise floor via 15th percentile
  const frameLen = Math.max(160, Math.round(sampleRate * 0.02));
  const allFrameRms: number[] = [];
  const frameRmsList: number[] = [];
  let peakHp = 0;
  for (let start = 0; start < n; start += frameLen) {
    const end = Math.min(n, start + frameLen);
    let sq = 0;
    for (let i = start; i < end; i++) {
      const v = hp[i];
      sq += v * v;
      const av = Math.abs(v);
      if (av > peakHp) peakHp = av;
    }
    const fRms = Math.sqrt(sq / (end - start));
    allFrameRms.push(fRms);
    if (fRms > 0.0012) {
      frameRmsList.push(fRms);
    }
  }

  if (frameRmsList.length === 0) {
    // Pure silence / sub-floor noise: do not pump noise floor
    return {
      samples: hp,
      peakBefore,
      rmsBefore,
      rmsAfter: rmsBefore,
      gainAppliedDb: 0
    };
  }

  allFrameRms.sort((a, b) => a - b);
  const noiseRms = allFrameRms[Math.floor(allFrameRms.length * 0.15)] || 0;

  frameRmsList.sort((a, b) => a - b);
  const topStart = Math.max(0, Math.floor(frameRmsList.length * 0.75));
  let activeSum = 0;
  for (let i = topStart; i < frameRmsList.length; i++) {
    activeSum += frameRmsList[i];
  }
  const activeRms = activeSum / (frameRmsList.length - topStart);

  // 3. Linear peak-safe, noise-floor-aware gain toward -20 dBFS (0.095 RMS), max 20x (+26 dB)
  const targetRms = 0.095;
  const rawGain = activeRms > 0 ? targetRms / activeRms : 1;
  const peakSafeCap = peakHp > 0 ? 0.9 / peakHp : 20.0;
  const noiseFloorCap = noiseRms > 0.002 && activeRms > noiseRms * 1.4 ? Math.max(1.0, 0.035 / noiseRms) : 20.0;
  const gain = Math.min(20.0, peakSafeCap, noiseFloorCap, Math.max(1.0, rawGain));
  const gainAppliedDb = gain > 1 ? 20 * Math.log10(gain) : 0;

  // 4. Soft-knee compressor / tanh limiter (threshold 0.72, ceiling 0.95)
  const out = new Float32Array(n);
  const threshold = 0.72;
  const headroom = 0.95 - threshold;
  let sumSqAfter = 0;
  for (let i = 0; i < n; i++) {
    let s = hp[i] * gain;
    const absS = Math.abs(s);
    if (absS > threshold) {
      const sign = s < 0 ? -1 : 1;
      const excess = absS - threshold;
      s = sign * (threshold + headroom * Math.tanh(excess / headroom));
    }
    s = Math.max(-0.95, Math.min(0.95, s));
    out[i] = s;
    sumSqAfter += s * s;
  }

  return {
    samples: out,
    peakBefore,
    rmsBefore,
    rmsAfter: Math.sqrt(sumSqAfter / n),
    gainAppliedDb: Number(gainAppliedDb.toFixed(2))
  };
}

export function downsamplePcmTo16k(samples: Float32Array, inputSampleRate: number): Float32Array {
  const targetRate = 16000;
  if (samples.length === 0 || inputSampleRate <= targetRate) {
    return samples;
  }
  const ratio = inputSampleRate / targetRate;
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx] ?? 0;
    const s1 = samples[Math.min(samples.length - 1, idx + 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export function mergePcmWithPreRoll(
  preRollChunks: Float32Array[],
  mainChunks: Float32Array[],
  maxPreRollSamples: number = 8000
): Float32Array {
  const totalPre = preRollChunks.reduce((acc, c) => acc + c.length, 0);
  const preMerged = new Float32Array(totalPre);
  let pOff = 0;
  for (const c of preRollChunks) {
    preMerged.set(c, pOff);
    pOff += c.length;
  }
  const preKeepStart = Math.max(0, totalPre - Math.max(0, maxPreRollSamples));
  const keptPre = preMerged.subarray(preKeepStart);

  const totalMain = mainChunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Float32Array(keptPre.length + totalMain);
  out.set(keptPre, 0);
  let mOff = keptPre.length;
  for (const c of mainChunks) {
    out.set(c, mOff);
    mOff += c.length;
  }
  return out;
}

export function encodePcm16Wav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

export async function blobToMono16kWav(inputBlob: Blob): Promise<Blob> {
  const AudioCtx = typeof window !== 'undefined'
    ? (window.AudioContext || (window as any).webkitAudioContext)
    : undefined;
  if (!AudioCtx) {
    return inputBlob;
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuf = await inputBlob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf);
    const targetRate = 16000;
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const mono = rendered.getChannelData(0);
    const conditioned = normalizeFarFieldPcm(mono, targetRate);
    const wavBuffer = encodePcm16Wav(conditioned.samples, targetRate);
    return new Blob([wavBuffer], { type: 'audio/wav' });
  } catch {
    return inputBlob;
  } finally {
    ctx.close().catch(() => {});
  }
}
