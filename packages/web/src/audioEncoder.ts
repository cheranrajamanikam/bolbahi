/**
 * Browser audio utility: converts any MediaRecorder blob (e.g. audio/webm;codecs=opus)
 * into a clean single-channel 16kHz 16-bit PCM WAV Blob so Sarvam AI STT (saaras:v3)
 * never receives headerless WebM fragments or unsupported container codecs.
 */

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
  if (inputBlob.type === 'audio/wav' || inputBlob.type === 'audio/wave') {
    return inputBlob;
  }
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
    const wavBuffer = encodePcm16Wav(mono, targetRate);
    return new Blob([wavBuffer], { type: 'audio/wav' });
  } catch {
    return inputBlob;
  } finally {
    ctx.close().catch(() => {});
  }
}
