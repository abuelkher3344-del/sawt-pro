import { BleepRegion } from '../types';

/**
 * High-quality 100% offline DSP engine for Sawt Pro:
 * - WSOLA (Waveform Similarity Overlap-Add) time-stretching for natural speech
 * - Catmull-Rom cubic resampling for independent Pitch & Speed shifting
 * - Broadcast 1000Hz Censor Bleep injection
 * - Real-time Dual-Delay-Line Granular Pitch Shifter for Live Mic & Video Studio
 */

/** Pre-compute a symmetric Hann window of length `size` */
function createHannWindow(size: number): Float32Array {
  const win = new Float32Array(size);
  const factor = (2 * Math.PI) / (size - 1);
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos(factor * i));
  }
  return win;
}

/**
 * WSOLA (Waveform Similarity Overlap-Add) Time-Stretcher.
 * `stretchFactor > 1.0` makes audio LONGER (slower) without changing pitch.
 * `stretchFactor < 1.0` makes audio SHORTER (faster) without changing pitch.
 */
export function wsolaTimeStretch(
  input: Float32Array,
  sampleRate: number,
  stretchFactor: number
): Float32Array {
  if (Math.abs(stretchFactor - 1.0) < 0.008 || input.length < 1024) {
    return new Float32Array(input);
  }

  const clampedStretch = Math.max(0.32, Math.min(3.5, stretchFactor));
  // ~34ms frame size for speech clarity (optimal for human vocal pitch periods 70Hz–400Hz)
  const frameSize = Math.max(512, Math.min(2048, Math.round(sampleRate * 0.034) & ~1));
  const halfFrame = frameSize >> 1; // 50% overlap (synthesis hop)
  const analysisHop = Math.max(64, Math.round(halfFrame / clampedStretch));
  const searchRadius = Math.min(Math.round(sampleRate * 0.012), halfFrame >> 1);
  const corrStep = sampleRate > 32000 ? 4 : 2; // Fast decimated cross-correlation

  const outputLength = Math.max(frameSize, Math.round(input.length * clampedStretch));
  const output = new Float32Array(outputLength + frameSize);
  const norm = new Float32Array(outputLength + frameSize);
  const window = createHannWindow(frameSize);

  // Copy initial frame
  const initLen = Math.min(frameSize, input.length);
  for (let i = 0; i < initLen; i++) {
    output[i] = input[i] * window[i];
    norm[i] = window[i];
  }

  let outPos = halfFrame;
  let idealInPos = analysisHop;
  let prevBestInPos = 0;

  while (outPos + frameSize < output.length && idealInPos + frameSize < input.length) {
    // Reference tail is the continuation right after the previous chosen frame
    const refPos = prevBestInPos + halfFrame;
    let bestOffset = 0;
    let bestScore = -Infinity;

    if (refPos + halfFrame < input.length) {
      const minDelta = Math.max(-searchRadius, -idealInPos);
      const maxDelta = Math.min(searchRadius, input.length - frameSize - idealInPos);

      for (let delta = minDelta; delta <= maxDelta; delta += 2) {
        const candPos = idealInPos + delta;
        let corr = 0;
        let energyRef = 1e-8;
        let energyCand = 1e-8;

        for (let k = 0; k < halfFrame; k += corrStep) {
          const r = input[refPos + k];
          const c = input[candPos + k];
          corr += r * c;
          energyRef += r * r;
          energyCand += c * c;
        }
        const score = corr / Math.sqrt(energyRef * energyCand);
        if (score > bestScore) {
          bestScore = score;
          bestOffset = delta;
        }
      }
    }

    const chosenInPos = Math.max(0, Math.min(input.length - frameSize, idealInPos + bestOffset));
    for (let i = 0; i < frameSize; i++) {
      const w = window[i];
      output[outPos + i] += input[chosenInPos + i] * w;
      norm[outPos + i] += w;
    }

    prevBestInPos = chosenInPos;
    outPos += halfFrame;
    idealInPos += analysisHop;
  }

  // Normalize overlap-add envelope
  const finalOut = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const n = norm[i];
    finalOut[i] = n > 0.001 ? output[i] / n : output[i];
  }
  return finalOut;
}

/**
 * Catmull-Rom cubic interpolation resampler.
 * `ratio > 1.0` speeds up & raises pitch (shorter output).
 * `ratio < 1.0` slows down & lowers pitch (longer output).
 */
export function cubicResample(input: Float32Array, ratio: number): Float32Array {
  if (Math.abs(ratio - 1.0) < 0.002 || input.length < 4) {
    return new Float32Array(input);
  }
  const clamped = Math.max(0.25, Math.min(4.0, ratio));
  const outLen = Math.max(1, Math.round(input.length / clamped));
  const out = new Float32Array(outLen);
  const lastIdx = input.length - 1;

  for (let i = 0; i < outLen; i++) {
    const pos = i * clamped;
    const idx = Math.floor(pos);
    const t = pos - idx;

    const p0 = input[Math.max(0, idx - 1)];
    const p1 = input[Math.min(lastIdx, idx)];
    const p2 = input[Math.min(lastIdx, idx + 1)];
    const p3 = input[Math.min(lastIdx, idx + 2)];

    const a0 = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
    const a1 = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
    const a2 = -0.5 * p0 + 0.5 * p2;
    const a3 = p1;

    out[i] = ((a0 * t + a1) * t + a2) * t + a3;
  }
  return out;
}

/**
 * Applies 1000Hz TV Censor Bleep regions directly onto a PCM channel array.
 * Original voice is muted with a smooth 5ms crossfade and replaced with a crisp 1000Hz sine wave.
 */
export function applyBleepRegionsToChannel(
  data: Float32Array,
  sampleRate: number,
  bleeps: BleepRegion[],
  timeScale = 1.0
): void {
  if (!bleeps || bleeps.length === 0) return;
  const fadeSamples = Math.max(16, Math.floor(sampleRate * 0.006));
  const twoPiF = 2 * Math.PI * 1000;

  for (const bleep of bleeps) {
    const startSec = Math.max(0, Math.min(bleep.startSec, bleep.endSec) / timeScale);
    const endSec = Math.max(startSec, Math.max(bleep.startSec, bleep.endSec) / timeScale);
    const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
    const endIdx = Math.min(data.length, Math.ceil(endSec * sampleRate));
    if (endIdx <= startIdx) continue;

    const len = endIdx - startIdx;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      let env = 1.0;
      if (i < fadeSamples) {
        env = i / fadeSamples;
      } else if (len - 1 - i < fadeSamples) {
        env = (len - 1 - i) / fadeSamples;
      }
      const beepSample = Math.sin((twoPiF * idx) / sampleRate) * 0.42;
      // Mute original audio completely inside the bleep region and blend smoothly at edges
      data[idx] = data[idx] * (1 - env) + beepSample * env;
    }
  }
}

/**
 * Full offline Pitch + Speed + Bleep DSP processor for an AudioBuffer.
 * - When `preservePitch` is true: Pitch and Speed are 100% independent via WSOLA + Cubic Resampling!
 * - When `preservePitch` is false: Classic tape-speed pitch coupling.
 * - Bleeps are applied cleanly at the user's original timestamps (before/after speed scaling).
 */
export function processPitchAndSpeedBuffer(
  ctx: BaseAudioContext,
  sourceBuffer: AudioBuffer,
  pitchSemitones: number,
  speed: number,
  preservePitch = true,
  bleeps: BleepRegion[] = []
): AudioBuffer {
  const sr = sourceBuffer.sampleRate;
  const clampedSpeed = Math.max(0.5, Math.min(2.5, speed || 1.0));
  const clampedPitch = Math.max(-12, Math.min(12, pitchSemitones || 0));
  const pitchFactor = Math.pow(2, clampedPitch / 12);

  const channels = sourceBuffer.numberOfChannels;
  const processedChannels: Float32Array[] = [];

  for (let ch = 0; ch < channels; ch++) {
    const raw = sourceBuffer.getChannelData(ch);

    if (!preservePitch) {
      // Coupled tape-style speed + pitch
      const combinedRate = Math.max(0.35, Math.min(3.0, clampedSpeed * pitchFactor));
      const resampled = cubicResample(raw, combinedRate);
      if (bleeps.length > 0) {
        applyBleepRegionsToChannel(resampled, sr, bleeps, combinedRate);
      }
      processedChannels.push(resampled);
    } else {
      // Independent Pitch & Speed via WSOLA + Cubic Resampling
      // Step 1: Time-stretch by (pitchFactor / clampedSpeed) without changing pitch
      const stretchFactor = pitchFactor / clampedSpeed;
      const stretched = wsolaTimeStretch(raw, sr, stretchFactor);
      // Step 2: Resample by pitchFactor -> shifts pitch by pitchFactor and lands at exact duration / clampedSpeed
      const shifted = cubicResample(stretched, pitchFactor);
      // Step 3: Inject 1000Hz Censor Bleeps (so the 1000Hz tone stays pure 1000Hz and is never pitch-shifted!)
      if (bleeps.length > 0) {
        applyBleepRegionsToChannel(shifted, sr, bleeps, clampedSpeed);
      }
      processedChannels.push(shifted);
    }
  }

  const outLen = Math.max(1, processedChannels[0]?.length || 1);
  const outBuf = ctx.createBuffer(channels, outLen, sr);
  for (let ch = 0; ch < channels; ch++) {
    outBuf.getChannelData(ch).set(processedChannels[ch]);
  }
  return outBuf;
}

export interface RealtimePitchShifterHandle {
  input: AudioNode;
  output: AudioNode;
  setPitch: (semitones: number) => void;
  stop: () => void;
}

/**
 * Real-time Dual-Delay-Line Granular Pitch Shifter (Jungle Algorithm).
 * Zero external dependencies, works 100% offline in all browsers & Android WebView for Live Mic & Video!
 */
export function createRealtimePitchShifter(
  ctx: BaseAudioContext,
  initialPitchSemitones: number
): RealtimePitchShifterHandle {
  const input = ctx.createGain();
  const output = ctx.createGain();

  const bufferTime = 0.085; // 85ms grain window for clean speech
  const delay1 = ctx.createDelay(0.5);
  const delay2 = ctx.createDelay(0.5);

  const gain1 = ctx.createGain();
  const gain2 = ctx.createGain();

  // Create phase-offset sawtooth & Hann crossfade buffers
  const tableLen = 2048;
  const fadeBuf1 = ctx.createBuffer(1, tableLen, ctx.sampleRate);
  const fadeBuf2 = ctx.createBuffer(1, tableLen, ctx.sampleRate);
  const modBuf1 = ctx.createBuffer(1, tableLen, ctx.sampleRate);
  const modBuf2 = ctx.createBuffer(1, tableLen, ctx.sampleRate);

  const f1 = fadeBuf1.getChannelData(0);
  const f2 = fadeBuf2.getChannelData(0);
  const m1 = modBuf1.getChannelData(0);
  const m2 = modBuf2.getChannelData(0);

  for (let i = 0; i < tableLen; i++) {
    const phase1 = i / tableLen;
    const phase2 = (phase1 + 0.5) % 1.0;
    // Smooth sin^2 Hann crossfade (constant power sum = 1.0)
    f1[i] = Math.sin(Math.PI * phase1);
    f1[i] = f1[i] * f1[i];
    f2[i] = Math.sin(Math.PI * phase2);
    f2[i] = f2[i] * f2[i];

    // Linear ramp 0..1 for delay modulation
    m1[i] = phase1;
    m2[i] = phase2;
  }

  const modSrc1 = ctx.createBufferSource();
  const modSrc2 = ctx.createBufferSource();
  const fadeSrc1 = ctx.createBufferSource();
  const fadeSrc2 = ctx.createBufferSource();

  modSrc1.buffer = modBuf1;
  modSrc2.buffer = modBuf2;
  fadeSrc1.buffer = fadeBuf1;
  fadeSrc2.buffer = fadeBuf2;

  modSrc1.loop = true;
  modSrc2.loop = true;
  fadeSrc1.loop = true;
  fadeSrc2.loop = true;

  const modDepth1 = ctx.createGain();
  const modDepth2 = ctx.createGain();

  // Direct bypass path when pitch == 0
  const dryBypass = ctx.createGain();
  const wetMix = ctx.createGain();

  input.connect(dryBypass);
  dryBypass.connect(output);

  input.connect(delay1);
  input.connect(delay2);
  delay1.connect(gain1);
  delay2.connect(gain2);
  gain1.connect(wetMix);
  gain2.connect(wetMix);
  wetMix.connect(output);

  // Set base gain to 0 so fadeSrc directly controls gain 0..1
  gain1.gain.setValueAtTime(0, ctx.currentTime);
  gain2.gain.setValueAtTime(0, ctx.currentTime);
  fadeSrc1.connect(gain1.gain);
  fadeSrc2.connect(gain2.gain);

  // Base delay offset
  delay1.delayTime.setValueAtTime(0.01, ctx.currentTime);
  delay2.delayTime.setValueAtTime(0.01, ctx.currentTime);
  modSrc1.connect(modDepth1);
  modSrc2.connect(modDepth2);
  modDepth1.connect(delay1.delayTime);
  modDepth2.connect(delay2.delayTime);

  const setPitch = (semitones: number) => {
    const now = ctx.currentTime;
    const clamped = Math.max(-12, Math.min(12, semitones || 0));
    if (Math.abs(clamped) < 0.08) {
      dryBypass.gain.setTargetAtTime(1, now, 0.015);
      wetMix.gain.setTargetAtTime(0, now, 0.015);
      return;
    }

    dryBypass.gain.setTargetAtTime(0, now, 0.015);
    wetMix.gain.setTargetAtTime(1, now, 0.015);

    const pitchRatio = Math.pow(2, clamped / 12);
    // For pitch up (ratio > 1), delay must decrease at rate (ratio - 1)
    // For pitch down (ratio < 1), delay must increase at rate (1 - ratio)
    const rate = Math.abs(pitchRatio - 1) / bufferTime;
    const loopPlaybackRate = (rate * tableLen) / ctx.sampleRate;
    const dir = pitchRatio > 1 ? -1 : 1;
    const baseDelay = pitchRatio > 1 ? bufferTime + 0.01 : 0.01;

    delay1.delayTime.setValueAtTime(baseDelay, now);
    delay2.delayTime.setValueAtTime(baseDelay, now);
    modDepth1.gain.setValueAtTime(dir * bufferTime, now);
    modDepth2.gain.setValueAtTime(dir * bufferTime, now);

    modSrc1.playbackRate.setValueAtTime(loopPlaybackRate, now);
    modSrc2.playbackRate.setValueAtTime(loopPlaybackRate, now);
    fadeSrc1.playbackRate.setValueAtTime(loopPlaybackRate, now);
    fadeSrc2.playbackRate.setValueAtTime(loopPlaybackRate, now);
  };

  setPitch(initialPitchSemitones);

  const now = ctx.currentTime;
  modSrc1.start(now);
  modSrc2.start(now);
  fadeSrc1.start(now);
  fadeSrc2.start(now);

  return {
    input,
    output,
    setPitch,
    stop: () => {
      [modSrc1, modSrc2, fadeSrc1, fadeSrc2].forEach((s) => {
        try {
          s.stop();
        } catch {
          // ignore
        }
      });
    },
  };
}
