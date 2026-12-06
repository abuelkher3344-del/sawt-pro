import { Mp3Encoder } from '@breezystack/lamejs';
import { AmbientId, BleepRegion, VoiceEffectParams } from '../types';
import { startAmbientSoundscape } from './ambientGenerator';
import { createRealtimePitchShifter, processPitchAndSpeedBuffer } from './dspEngine';

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/** Legacy helper kept for compatibility: effective tape rate when preservePitch is false */
export function computePlaybackRate(params: VoiceEffectParams): number {
  const pitchFactor = Math.pow(2, (params.pitch || 0) / 12);
  const speed = Math.max(0.5, Math.min(2.5, params.speed || 1));
  if (params.preservePitch === false) {
    return Math.max(0.35, Math.min(2.8, pitchFactor * speed));
  }
  return speed;
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, amount) * 3.2;
  const nSamples = 44100;
  const curve = new Float32Array(new ArrayBuffer(nSamples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < nSamples; i++) {
    const x = (i * 2) / nSamples - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function createReverbImpulse(
  ctx: BaseAudioContext,
  decaySeconds: number,
  warm = false
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * Math.min(4, Math.max(0.3, decaySeconds))));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    const alpha = warm ? 0.22 : 0.68;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, warm ? 2.6 : 2.1);
      const white = Math.random() * 2 - 1;
      lp = lp + alpha * (white - lp);
      data[i] = lp * env;
    }
  }
  return impulse;
}

export interface EffectChainCleanup {
  stopOscillators: () => void;
}

export interface EffectChainOptions {
  offlineDuration?: number;
  /** Enable real-time pitch shifting inside the Web Audio graph (used for Live Mic & Video) */
  useRealtimePitchShift?: boolean;
}

/**
 * Wires a complete studio-grade Web Audio effect graph between `input` and `output`:
 * Optional Realtime Pitch Shifter -> Noise Cut -> Formant Shaping EQ -> Character FX ->
 * Dynamic Compressor -> Echo/Warm Reverb -> Output.
 */
export function buildEffectChain(
  ctx: BaseAudioContext,
  input: AudioNode,
  output: AudioNode,
  params: VoiceEffectParams,
  offlineDurationOrOpts?: number | EffectChainOptions
): EffectChainCleanup {
  const opts: EffectChainOptions =
    typeof offlineDurationOrOpts === 'number'
      ? { offlineDuration: offlineDurationOrOpts }
      : offlineDurationOrOpts || {};

  const offlineDuration = opts.offlineDuration;
  const stoppables: Array<{ stop: () => void }> = [];
  let current: AudioNode = input;

  // 0. Real-time Granular Pitch Shifter (for Live Mic & Video Preview/Export)
  if (opts.useRealtimePitchShift && Math.abs(params.pitch || 0) >= 0.1) {
    const shifter = createRealtimePitchShifter(ctx, params.pitch);
    current.connect(shifter.input);
    current = shifter.output;
    stoppables.push(shifter);
  }

  // 1. High-pass filter (rumble / low-end noise cut)
  if (params.highpassFreq && params.highpassFreq > 20) {
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(params.highpassFreq, ctx.currentTime);
    hp.Q.setValueAtTime(0.707, ctx.currentTime);
    current.connect(hp);
    current = hp;
  }

  // 2. Multi-Band Formant Shaping EQ (shifts perceived vocal-tract size naturally!)
  const formant = params.formantShift ?? 0;
  if (Math.abs(formant) > 0.03) {
    if (formant > 0) {
      // Feminine / Bright vocal tract shaping:
      // Gently attenuate heavy chest resonance (~190Hz), lift clarity formant F2 (~1850Hz) & airy sheen (~4200Hz),
      // while avoiding harsh 2.8-3.2kHz nasal spikes so it sounds smooth & natural.
      const chestCut = ctx.createBiquadFilter();
      chestCut.type = 'peaking';
      chestCut.frequency.setValueAtTime(195, ctx.currentTime);
      chestCut.Q.setValueAtTime(0.9, ctx.currentTime);
      chestCut.gain.setValueAtTime(-5.5 * formant, ctx.currentTime);

      const f1Lift = ctx.createBiquadFilter();
      f1Lift.type = 'peaking';
      f1Lift.frequency.setValueAtTime(880 + formant * 280, ctx.currentTime);
      f1Lift.Q.setValueAtTime(1.1, ctx.currentTime);
      f1Lift.gain.setValueAtTime(3.2 * formant, ctx.currentTime);

      const f2Lift = ctx.createBiquadFilter();
      f2Lift.type = 'peaking';
      f2Lift.frequency.setValueAtTime(2150 + formant * 450, ctx.currentTime);
      f2Lift.Q.setValueAtTime(1.2, ctx.currentTime);
      f2Lift.gain.setValueAtTime(4.0 * formant, ctx.currentTime);

      const airShelf = ctx.createBiquadFilter();
      airShelf.type = 'highshelf';
      airShelf.frequency.setValueAtTime(5200, ctx.currentTime);
      airShelf.gain.setValueAtTime(2.5 * formant, ctx.currentTime);

      current.connect(chestCut);
      chestCut.connect(f1Lift);
      f1Lift.connect(f2Lift);
      f2Lift.connect(airShelf);
      current = airShelf;
    } else {
      // Masculine / Deep vocal tract shaping:
      // Warm chest fundamental (~135Hz), shift formant center lower (~550Hz), cut boxy mud (~320Hz),
      // keep consonant intelligibility (~2900Hz) so deep voices stay crystal-clear!
      const mag = Math.abs(formant);

      const chestWarm = ctx.createBiquadFilter();
      chestWarm.type = 'peaking';
      chestWarm.frequency.setValueAtTime(135, ctx.currentTime);
      chestWarm.Q.setValueAtTime(0.85, ctx.currentTime);
      chestWarm.gain.setValueAtTime(5.2 * mag, ctx.currentTime);

      const mudCut = ctx.createBiquadFilter();
      mudCut.type = 'peaking';
      mudCut.frequency.setValueAtTime(340, ctx.currentTime);
      mudCut.Q.setValueAtTime(1.3, ctx.currentTime);
      mudCut.gain.setValueAtTime(-2.6 * mag, ctx.currentTime);

      const clarityKeep = ctx.createBiquadFilter();
      clarityKeep.type = 'peaking';
      clarityKeep.frequency.setValueAtTime(2800, ctx.currentTime);
      clarityKeep.Q.setValueAtTime(1.2, ctx.currentTime);
      clarityKeep.gain.setValueAtTime(2.2 * mag, ctx.currentTime);

      current.connect(chestWarm);
      chestWarm.connect(mudCut);
      mudCut.connect(clarityKeep);
      current = clarityKeep;
    }
  }

  // 3. Cat Meow Formant Resonator (playful feline vowel sweep)
  if (params.catMeowMode) {
    const meowPeak1 = ctx.createBiquadFilter();
    meowPeak1.type = 'peaking';
    meowPeak1.frequency.setValueAtTime(1250, ctx.currentTime);
    meowPeak1.Q.setValueAtTime(3.6, ctx.currentTime);
    meowPeak1.gain.setValueAtTime(7.5, ctx.currentTime);

    const meowPeak2 = ctx.createBiquadFilter();
    meowPeak2.type = 'peaking';
    meowPeak2.frequency.setValueAtTime(2650, ctx.currentTime);
    meowPeak2.Q.setValueAtTime(3.0, ctx.currentTime);
    meowPeak2.gain.setValueAtTime(5.5, ctx.currentTime);

    const meowLfo = ctx.createOscillator();
    const meowLfoGain = ctx.createGain();
    meowLfo.type = 'sine';
    meowLfo.frequency.setValueAtTime(4.2, ctx.currentTime);
    meowLfoGain.gain.setValueAtTime(320, ctx.currentTime);
    meowLfo.connect(meowLfoGain);
    meowLfoGain.connect(meowPeak1.frequency);
    meowLfo.start(ctx.currentTime);
    if (offlineDuration) meowLfo.stop(ctx.currentTime + offlineDuration);
    stoppables.push(meowLfo);

    current.connect(meowPeak1);
    meowPeak1.connect(meowPeak2);
    current = meowPeak2;
  }

  // 4. Bandpass filter (old phone, radio, megaphone, walkie-talkie)
  if (params.bandpassFreq && params.bandpassFreq > 0) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(params.bandpassFreq, ctx.currentTime);
    bp.Q.setValueAtTime(params.bandpassQ ?? 1.4, ctx.currentTime);
    current.connect(bp);
    current = bp;
  }

  // 5. Low-pass filter (underwater / muffled / elderly gentle high-end softening)
  if (params.lowpassFreq && params.lowpassFreq > 0) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(params.lowpassFreq, ctx.currentTime);
    lp.Q.setValueAtTime(params.lowpassFreq < 1200 ? 2.6 : 0.7, ctx.currentTime);
    if (params.lfoRate && params.lfoRate > 0 && params.lowpassFreq < 1200) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(params.lfoRate, ctx.currentTime);
      lfoGain.gain.setValueAtTime(
        params.lowpassFreq * 0.42 * (params.lfoDepth ?? 0.4),
        ctx.currentTime
      );
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start(ctx.currentTime);
      if (offlineDuration) lfo.stop(ctx.currentTime + offlineDuration);
      stoppables.push(lfo);
    }
    current.connect(lp);
    current = lp;
  }

  // 6. 3-Band EQ (Bass @ 140Hz, Mid @ 1600Hz, Treble @ 3600Hz)
  if (params.bass !== 0) {
    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.setValueAtTime(140, ctx.currentTime);
    bass.gain.setValueAtTime(params.bass, ctx.currentTime);
    current.connect(bass);
    current = bass;
  }

  if (params.mid && params.mid !== 0) {
    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.setValueAtTime(1600, ctx.currentTime);
    mid.Q.setValueAtTime(1.0, ctx.currentTime);
    mid.gain.setValueAtTime(params.mid, ctx.currentTime);
    current.connect(mid);
    current = mid;
  }

  if (params.treble !== 0) {
    const treble = ctx.createBiquadFilter();
    treble.type = 'highshelf';
    treble.frequency.setValueAtTime(3600, ctx.currentTime);
    treble.gain.setValueAtTime(params.treble, ctx.currentTime);
    current.connect(treble);
    current = treble;
  }

  // 7. Subtle Natural Vocal Vibrato (5Hz pitch+amplitude tremor for realistic Elderly voice)
  if (params.vocalVibrato) {
    const vibDelay = ctx.createDelay(0.05);
    vibDelay.delayTime.setValueAtTime(0.008, ctx.currentTime);
    const vibOsc = ctx.createOscillator();
    const vibDepth = ctx.createGain();
    vibOsc.type = 'sine';
    vibOsc.frequency.setValueAtTime(5.1, ctx.currentTime);
    vibDepth.gain.setValueAtTime(0.00055, ctx.currentTime); // subtle natural pitch waver
    vibOsc.connect(vibDepth);
    vibDepth.connect(vibDelay.delayTime);
    vibOsc.start(ctx.currentTime);
    if (offlineDuration) vibOsc.stop(ctx.currentTime + offlineDuration);
    stoppables.push(vibOsc);

    // Subtle amplitude tremor
    const tremGain = ctx.createGain();
    tremGain.gain.setValueAtTime(0.92, ctx.currentTime);
    const tremOsc = ctx.createOscillator();
    const tremDepth = ctx.createGain();
    tremOsc.type = 'sine';
    tremOsc.frequency.setValueAtTime(5.3, ctx.currentTime);
    tremDepth.gain.setValueAtTime(0.08, ctx.currentTime);
    tremOsc.connect(tremDepth);
    tremDepth.connect(tremGain.gain);
    tremOsc.start(ctx.currentTime);
    if (offlineDuration) tremOsc.stop(ctx.currentTime + offlineDuration);
    stoppables.push(tremOsc);

    current.connect(vibDelay);
    vibDelay.connect(tremGain);
    current = tremGain;
  }

  // 8. Podcast / Broadcast Presence + Studio Compressor
  if (params.podcastMode) {
    const deMud = ctx.createBiquadFilter();
    deMud.type = 'peaking';
    deMud.frequency.setValueAtTime(280, ctx.currentTime);
    deMud.Q.setValueAtTime(1.4, ctx.currentTime);
    deMud.gain.setValueAtTime(-2.5, ctx.currentTime);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(3400, ctx.currentTime);
    presence.Q.setValueAtTime(1.0, ctx.currentTime);
    presence.gain.setValueAtTime(3.2, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-20, ctx.currentTime);
    comp.knee.setValueAtTime(16, ctx.currentTime);
    comp.ratio.setValueAtTime(4.5, ctx.currentTime);
    comp.attack.setValueAtTime(0.005, ctx.currentTime);
    comp.release.setValueAtTime(0.15, ctx.currentTime);

    const makeup = ctx.createGain();
    makeup.gain.setValueAtTime(1.28, ctx.currentTime);

    current.connect(deMud);
    deMud.connect(presence);
    presence.connect(comp);
    comp.connect(makeup);
    current = makeup;
  } else {
    // Gentle transparent voice leveler so all presets stay balanced & crisp
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-16, ctx.currentTime);
    comp.knee.setValueAtTime(18, ctx.currentTime);
    comp.ratio.setValueAtTime(2.6, ctx.currentTime);
    comp.attack.setValueAtTime(0.008, ctx.currentTime);
    comp.release.setValueAtTime(0.18, ctx.currentTime);
    current.connect(comp);
    current = comp;
  }

  // 9. Distortion / Overdrive
  if (params.distortion > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDistortionCurve(params.distortion);
    shaper.oversample = '2x';
    current.connect(shaper);
    current = shaper;
  }

  // 10. Ring Modulator (Robot / Alien / Cyborg)
  if (params.ringModFreq && params.ringModFreq > 0) {
    const ringGain = ctx.createGain();
    ringGain.gain.setValueAtTime(0.52, ctx.currentTime);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(params.ringModFreq, ctx.currentTime);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0.48, ctx.currentTime);
    osc.connect(depth);
    depth.connect(ringGain.gain);
    osc.start(ctx.currentTime);
    if (offlineDuration) osc.stop(ctx.currentTime + offlineDuration);
    stoppables.push(osc);

    current.connect(ringGain);
    current = ringGain;
  }

  // 11. Amplitude Tremolo LFO (Alien / Ghost / Drunk)
  if (params.lfoRate && params.lfoRate > 0 && !(params.lowpassFreq && params.lowpassFreq < 1200)) {
    const tremGain = ctx.createGain();
    tremGain.gain.setValueAtTime(1 - (params.lfoDepth ?? 0.3) * 0.45, ctx.currentTime);
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.frequency.setValueAtTime(params.lfoRate, ctx.currentTime);
    lfoDepth.gain.setValueAtTime((params.lfoDepth ?? 0.3) * 0.42, ctx.currentTime);
    lfo.connect(lfoDepth);
    lfoDepth.connect(tremGain.gain);
    lfo.start(ctx.currentTime);
    if (offlineDuration) lfo.stop(ctx.currentTime + offlineDuration);
    stoppables.push(lfo);

    current.connect(tremGain);
    current = tremGain;
  }

  // 12. Echo + Synthetic Reverb (Wet/Dry mix)
  const echoMix = Math.max(0, Math.min(1, params.echo / 100));
  const hasReverb = params.reverbDecay > 0.15;

  if (echoMix > 0.01 || hasReverb) {
    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(1 - echoMix * 0.25, ctx.currentTime);
    current.connect(dryGain);
    dryGain.connect(output);

    if (echoMix > 0.01) {
      const delay = ctx.createDelay(1.0);
      delay.delayTime.setValueAtTime(
        Math.max(0.02, Math.min(0.8, params.echoDelay / 1000)),
        ctx.currentTime
      );
      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(Math.min(0.6, echoMix * 0.65), ctx.currentTime);
      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(echoMix * 0.72, ctx.currentTime);

      current.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wetGain);
      wetGain.connect(output);
    }

    if (hasReverb) {
      const convolver = ctx.createConvolver();
      convolver.buffer = createReverbImpulse(ctx, params.reverbDecay, Boolean(params.warmReverb));
      const revGain = ctx.createGain();
      revGain.gain.setValueAtTime(
        params.warmReverb ? Math.max(0.22, echoMix * 0.65) : Math.max(0.25, echoMix * 0.72),
        ctx.currentTime
      );
      current.connect(convolver);
      convolver.connect(revGain);
      revGain.connect(output);
    }
  } else {
    current.connect(output);
  }

  return {
    stopOscillators: () => {
      stoppables.forEach((s) => {
        try {
          s.stop();
        } catch {
          // ignore
        }
      });
    },
  };
}

/**
 * Full offline render using the new WSOLA Pitch & Speed DSP engine + Formant EQ + Bleeps + Ambient.
 */
export async function renderProcessedAudio(
  sourceBuffer: AudioBuffer,
  params: VoiceEffectParams,
  ambientId: AmbientId = 'none',
  ambientVolume = 0.35,
  bleeps: BleepRegion[] = []
): Promise<AudioBuffer> {
  const sampleRate = sourceBuffer.sampleRate;
  const channels = Math.min(2, Math.max(1, sourceBuffer.numberOfChannels));
  const preservePitch = params.preservePitch !== false;
  const speed = Math.max(0.5, Math.min(2.5, params.speed || 1));

  // Step 1: Real WSOLA Pitch + Speed + 1000Hz Bleep DSP
  const tempCtx = getAudioContext();
  const pitchProcessed = processPitchAndSpeedBuffer(
    tempCtx,
    sourceBuffer,
    params.pitch,
    speed,
    preservePitch,
    bleeps
  );

  // Step 2: Run through Formant EQ, Compressor, FX, Reverb & Ambient Soundscape
  const tailSeconds =
    params.echo > 5 || params.reverbDecay > 0.2
      ? Math.min(2.2, Math.max(0.6, params.reverbDecay))
      : 0.12;
  const outputDuration = pitchProcessed.duration + tailSeconds;
  const totalSamples = Math.max(1, Math.ceil(outputDuration * sampleRate));

  const offlineCtx = new OfflineAudioContext(channels, totalSamples, sampleRate);
  const src = offlineCtx.createBufferSource();
  src.buffer = pitchProcessed;
  src.playbackRate.setValueAtTime(1.0, 0);

  const masterLimiter = offlineCtx.createDynamicsCompressor();
  masterLimiter.threshold.setValueAtTime(-1.5, 0);
  masterLimiter.ratio.setValueAtTime(12, 0);
  masterLimiter.connect(offlineCtx.destination);

  buildEffectChain(offlineCtx, src, masterLimiter, params, { offlineDuration: outputDuration });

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

/** Generates a 3.6-second rich natural-sounding vocal formant sample for instant offline testing */
export function generateSampleVoiceBuffer(): AudioBuffer {
  const ctx = getAudioContext();
  const sr = ctx.sampleRate;
  const dur = 3.6;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);

  // 5 realistic vocal syllables with natural intonation and formant harmonics
  const syllables = [
    { start: 0.12, end: 0.68, f0: 145, f1: 700, f2: 1200 },
    { start: 0.80, end: 1.38, f0: 168, f1: 500, f2: 1850 },
    { start: 1.50, end: 2.08, f0: 158, f1: 650, f2: 1400 },
    { start: 2.22, end: 2.82, f0: 174, f1: 420, f2: 2050 },
    { start: 2.94, end: 3.48, f0: 132, f1: 600, f2: 1100 },
  ];

  for (const s of syllables) {
    const i0 = Math.floor(s.start * sr);
    const i1 = Math.floor(s.end * sr);
    const span = i1 - i0;
    for (let i = i0; i < i1 && i < len; i++) {
      const t = (i - i0) / sr;
      const env = Math.sin(Math.PI * ((i - i0) / span));
      const f0 = s.f0 * (1 + 0.045 * Math.sin(2 * Math.PI * 3.8 * t));
      // Glottal harmonic series shaped by F1 and F2 Gaussian formant envelopes
      let sample = 0;
      for (let h = 1; h <= 14; h++) {
        const freq = f0 * h;
        const g1 = Math.exp(-Math.pow((freq - s.f1) / 180, 2));
        const g2 = Math.exp(-Math.pow((freq - s.f2) / 260, 2));
        const amp = (0.35 / h) + 0.45 * g1 + 0.25 * g2;
        sample += amp * Math.sin(2 * Math.PI * freq * t);
      }
      data[i] += sample * env * 0.28;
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
