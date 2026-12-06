import { Mp3Encoder } from '@breezystack/lamejs';
import { AmbientId, VoiceEffectParams } from '../types';
import { startAmbientSoundscape } from './ambientGenerator';

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/** Compute effective playback rate from pitch semitones & speed multiplier */
export function computePlaybackRate(params: VoiceEffectParams): number {
  const pitchFactor = Math.pow(2, params.pitch / 12);
  // Combine pitch shift and speed smoothly while clamping to safe browser limits
  const combined = pitchFactor * params.speed;
  return Math.max(0.35, Math.min(2.8, combined));
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, amount) * 3.5;
  const nSamples = 44100;
  const curve = new Float32Array(new ArrayBuffer(nSamples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < nSamples; i++) {
    const x = (i * 2) / nSamples - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function createReverbImpulse(ctx: BaseAudioContext, decaySeconds: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * Math.min(4, Math.max(0.3, decaySeconds))));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return impulse;
}

export interface EffectChainCleanup {
  stopOscillators: () => void;
}

/**
 * Wires a complete Web Audio effect graph between `input` and `output`.
 * Works identically for live AudioContext (playback, video, live mic) and OfflineAudioContext (export).
 */
export function buildEffectChain(
  ctx: BaseAudioContext,
  input: AudioNode,
  output: AudioNode,
  params: VoiceEffectParams,
  offlineDuration?: number
): EffectChainCleanup {
  const oscs: OscillatorNode[] = [];
  let current: AudioNode = input;

  // 1. High-pass filter (rumble / noise cut)
  if (params.highpassFreq && params.highpassFreq > 20) {
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(params.highpassFreq, ctx.currentTime);
    current.connect(hp);
    current = hp;
  }

  // 2. Bandpass filter (old phone, radio, megaphone, walkie-talkie)
  if (params.bandpassFreq && params.bandpassFreq > 0) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(params.bandpassFreq, ctx.currentTime);
    bp.Q.setValueAtTime(params.bandpassQ ?? 1.4, ctx.currentTime);
    current.connect(bp);
    current = bp;
  }

  // 3. Low-pass filter (underwater / muffled)
  if (params.lowpassFreq && params.lowpassFreq > 0) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(params.lowpassFreq, ctx.currentTime);
    lp.Q.setValueAtTime(3.0, ctx.currentTime);
    if (params.lfoRate && params.lfoRate > 0) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(params.lfoRate, ctx.currentTime);
      lfoGain.gain.setValueAtTime(params.lowpassFreq * 0.45 * (params.lfoDepth ?? 0.4), ctx.currentTime);
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start(ctx.currentTime);
      if (offlineDuration) lfo.stop(ctx.currentTime + offlineDuration);
      oscs.push(lfo);
    }
    current.connect(lp);
    current = lp;
  }

  // 4. Bass EQ (lowshelf @ 150Hz)
  if (params.bass !== 0) {
    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.setValueAtTime(150, ctx.currentTime);
    bass.gain.setValueAtTime(params.bass, ctx.currentTime);
    current.connect(bass);
    current = bass;
  }

  // 5. Treble EQ (highshelf @ 3200Hz)
  if (params.treble !== 0) {
    const treble = ctx.createBiquadFilter();
    treble.type = 'highshelf';
    treble.frequency.setValueAtTime(3200, ctx.currentTime);
    treble.gain.setValueAtTime(params.treble, ctx.currentTime);
    current.connect(treble);
    current = treble;
  }

  // 6. Podcast / Broadcast Presence + Compressor
  if (params.podcastMode) {
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(3400, ctx.currentTime);
    presence.Q.setValueAtTime(1.1, ctx.currentTime);
    presence.gain.setValueAtTime(3.5, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-22, ctx.currentTime);
    comp.knee.setValueAtTime(18, ctx.currentTime);
    comp.ratio.setValueAtTime(5, ctx.currentTime);
    comp.attack.setValueAtTime(0.005, ctx.currentTime);
    comp.release.setValueAtTime(0.16, ctx.currentTime);

    const makeup = ctx.createGain();
    makeup.gain.setValueAtTime(1.35, ctx.currentTime);

    current.connect(presence);
    presence.connect(comp);
    comp.connect(makeup);
    current = makeup;
  }

  // 7. Distortion / Overdrive
  if (params.distortion > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDistortionCurve(params.distortion);
    shaper.oversample = '2x';
    current.connect(shaper);
    current = shaper;
  }

  // 8. Ring Modulator (Robot / Alien / Cyborg)
  if (params.ringModFreq && params.ringModFreq > 0) {
    const ringGain = ctx.createGain();
    ringGain.gain.setValueAtTime(0.5, ctx.currentTime);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(params.ringModFreq, ctx.currentTime);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0.5, ctx.currentTime);
    osc.connect(depth);
    depth.connect(ringGain.gain);
    osc.start(ctx.currentTime);
    if (offlineDuration) osc.stop(ctx.currentTime + offlineDuration);
    oscs.push(osc);

    current.connect(ringGain);
    current = ringGain;
  }

  // 9. Amplitude Tremolo LFO (Elderly / Alien / Ghost / Drunk)
  if (params.lfoRate && params.lfoRate > 0 && !params.lowpassFreq) {
    const tremGain = ctx.createGain();
    tremGain.gain.setValueAtTime(1 - (params.lfoDepth ?? 0.3) * 0.5, ctx.currentTime);
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.frequency.setValueAtTime(params.lfoRate, ctx.currentTime);
    lfoDepth.gain.setValueAtTime((params.lfoDepth ?? 0.3) * 0.45, ctx.currentTime);
    lfo.connect(lfoDepth);
    lfoDepth.connect(tremGain.gain);
    lfo.start(ctx.currentTime);
    if (offlineDuration) lfo.stop(ctx.currentTime + offlineDuration);
    oscs.push(lfo);

    current.connect(tremGain);
    current = tremGain;
  }

  // 10. Echo + Synthetic Reverb (Wet/Dry mix)
  const echoMix = Math.max(0, Math.min(1, params.echo / 100));
  const hasReverb = params.reverbDecay > 0.15;

  if (echoMix > 0.01 || hasReverb) {
    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(1 - echoMix * 0.35, ctx.currentTime);
    current.connect(dryGain);
    dryGain.connect(output);

    if (echoMix > 0.01) {
      const delay = ctx.createDelay(1.0);
      delay.delayTime.setValueAtTime(Math.max(0.02, Math.min(0.8, params.echoDelay / 1000)), ctx.currentTime);
      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(Math.min(0.65, echoMix * 0.72), ctx.currentTime);
      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(echoMix * 0.8, ctx.currentTime);

      current.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wetGain);
      wetGain.connect(output);
    }

    if (hasReverb) {
      const convolver = ctx.createConvolver();
      convolver.buffer = createReverbImpulse(ctx, params.reverbDecay);
      const revGain = ctx.createGain();
      revGain.gain.setValueAtTime(Math.max(0.25, echoMix * 0.75), ctx.currentTime);
      current.connect(convolver);
      convolver.connect(revGain);
      revGain.connect(output);
    }
  } else {
    current.connect(output);
  }

  return {
    stopOscillators: () => {
      oscs.forEach((o) => {
        try {
          o.stop();
        } catch {
          // ignore
        }
      });
    },
  };
}

/**
 * Offline render: applies voice filter params + optional ambient soundscape into a new AudioBuffer.
 */
export async function renderProcessedAudio(
  sourceBuffer: AudioBuffer,
  params: VoiceEffectParams,
  ambientId: AmbientId = 'none',
  ambientVolume = 0.35
): Promise<AudioBuffer> {
  const rate = computePlaybackRate(params);
  const tailSeconds = params.echo > 5 || params.reverbDecay > 0.2 ? Math.min(2.2, Math.max(0.6, params.reverbDecay)) : 0.15;
  const outputDuration = sourceBuffer.duration / rate + tailSeconds;
  const sampleRate = sourceBuffer.sampleRate;
  const totalSamples = Math.max(1, Math.ceil(outputDuration * sampleRate));
  const channels = Math.min(2, Math.max(1, sourceBuffer.numberOfChannels));

  const offlineCtx = new OfflineAudioContext(channels, totalSamples, sampleRate);
  const src = offlineCtx.createBufferSource();
  src.buffer = sourceBuffer;
  src.playbackRate.setValueAtTime(rate, 0);

  const masterLimiter = offlineCtx.createDynamicsCompressor();
  masterLimiter.threshold.setValueAtTime(-2, 0);
  masterLimiter.ratio.setValueAtTime(12, 0);
  masterLimiter.connect(offlineCtx.destination);

  buildEffectChain(offlineCtx, src, masterLimiter, params, outputDuration);

  if (ambientId !== 'none' && ambientVolume > 0.01) {
    startAmbientSoundscape(offlineCtx, masterLimiter, ambientId, ambientVolume, outputDuration);
  }

  src.start(0);
  return await offlineCtx.startRendering();
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  const arrayBuffer = await blob.arrayBuffer();
  return await ctx.decodeAudioData(arrayBuffer.slice(0));
}

export function reverseAudioBuffer(buffer: AudioBuffer): AudioBuffer {
  const ctx = getAudioContext();
  const out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0, len = src.length; i < len; i++) {
      dst[i] = src[len - 1 - i];
    }
  }
  return out;
}

export function trimAudioBuffer(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number
): AudioBuffer {
  const ctx = getAudioContext();
  const sr = buffer.sampleRate;
  const startIdx = Math.max(0, Math.floor(startSec * sr));
  const endIdx = Math.min(buffer.length, Math.ceil(endSec * sr));
  const length = Math.max(1, endIdx - startIdx);
  const out = ctx.createBuffer(buffer.numberOfChannels, length, sr);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(startIdx, endIdx));
  }
  return out;
}

/** Pure TypeScript 16-bit PCM WAV encoder */
export function encodeWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(buffer.getChannelData(ch));
  }

  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channelData[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/** MP3 encoder via @breezystack/lamejs */
export function encodeMp3(buffer: AudioBuffer, kbps = 128): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);
  const blockSize = 1152;
  const mp3Chunks: BlobPart[] = [];

  const toInt16 = (f32: Float32Array) => {
    const out = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) {
      const s = Math.max(-1, Math.min(1, f32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  };

  const left = toInt16(buffer.getChannelData(0));
  const right = numChannels > 1 ? toInt16(buffer.getChannelData(1)) : left;

  for (let i = 0; i < left.length; i += blockSize) {
    const leftChunk = left.subarray(i, i + blockSize);
    const encoded =
      numChannels === 1
        ? encoder.encodeBuffer(leftChunk)
        : encoder.encodeBuffer(leftChunk, right.subarray(i, i + blockSize));
    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }
  }
  const flush = encoder.flush();
  if (flush.length > 0) {
    mp3Chunks.push(new Uint8Array(flush));
  }
  return new Blob(mp3Chunks, { type: 'audio/mpeg' });
}

/** Generates a 3.2-second rich synthetic voice-like formant sample for instant offline testing */
export function generateSampleVoiceBuffer(): AudioBuffer {
  const ctx = getAudioContext();
  const sr = ctx.sampleRate;
  const dur = 3.2;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);

  // 4 syllables with natural pitch contour and formants
  const syllables = [
    { start: 0.1, end: 0.7, f0: 155 },
    { start: 0.85, end: 1.45, f0: 185 },
    { start: 1.6, end: 2.2, f0: 165 },
    { start: 2.35, end: 3.05, f0: 140 },
  ];

  for (const s of syllables) {
    const i0 = Math.floor(s.start * sr);
    const i1 = Math.floor(s.end * sr);
    const span = i1 - i0;
    for (let i = i0; i < i1 && i < len; i++) {
      const t = (i - i0) / sr;
      const env = Math.sin(Math.PI * ((i - i0) / span));
      const f0 = s.f0 * (1 + 0.08 * Math.sin(2 * Math.PI * 3.5 * t));
      const sig =
        0.55 * Math.sin(2 * Math.PI * f0 * t) +
        0.3 * Math.sin(2 * Math.PI * f0 * 2 * t) +
        0.18 * Math.sin(2 * Math.PI * f0 * 3 * t) +
        0.1 * Math.sin(2 * Math.PI * f0 * 5 * t);
      data[i] += sig * env * 0.55;
    }
  }
  return buf;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareAudioBlob(blob: Blob, filename: string, title: string): Promise<boolean> {
  const file = new File([blob], filename, { type: blob.type || 'audio/wav' });
  if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      title,
      text: title,
      files: [file],
    });
    return true;
  }
  triggerDownload(blob, filename);
  return false;
}

export function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
