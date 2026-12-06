import { AmbientId } from '../types';

export interface AmbientController {
  stop: () => void;
  setVolume: (vol: number) => void;
}

function createNoiseBuffer(
  ctx: BaseAudioContext,
  seconds: number,
  type: 'white' | 'pink' | 'brown'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (type === 'white') {
        data[i] = white * 0.45;
      } else if (type === 'pink') {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      } else {
        // brown noise
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.2;
      }
    }
  }
  return buffer;
}

function scheduleHonk(ctx: BaseAudioContext, dest: AudioNode, time: number, dur = 0.45) {
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc1.type = 'sawtooth';
  osc2.type = 'sawtooth';
  osc1.frequency.setValueAtTime(392, time);
  osc2.frequency.setValueAtTime(494, time);
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(950, time);
  filter.Q.setValueAtTime(1.4, time);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(0.16, time + 0.03);
  gain.gain.setValueAtTime(0.16, time + dur - 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

  osc1.connect(filter);
  osc2.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc1.start(time);
  osc2.start(time);
  osc1.stop(time + dur + 0.02);
  osc2.stop(time + dur + 0.02);
}

function scheduleAirportChime(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    const t = time + idx * 0.24;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.6);
  });
}

function scheduleThunder(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, 2.6, 'brown');
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(220, time);
  filter.frequency.exponentialRampToValueAtTime(55, time + 2.4);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(0.55, time + 0.12);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 2.5);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 2.6);
}

function scheduleCupClink(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2800 + Math.random() * 900, time);
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(0.07, time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.2);
}

function scheduleCricket(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  for (let p = 0; p < 3; p++) {
    const t = time + p * 0.09;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(4250, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.075);
  }
}

function scheduleRefereeWhistle(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2850, time);
  lfo.frequency.setValueAtTime(36, time);
  lfoGain.gain.setValueAtTime(110, time);
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(0.08, time + 0.03);
  gain.gain.setValueAtTime(0.08, time + 0.35);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.45);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  lfo.start(time);
  osc.stop(time + 0.48);
  lfo.stop(time + 0.48);
}

/**
 * Starts an ambient soundscape on a live AudioContext OR schedules it for `offlineDuration` on an OfflineAudioContext.
 */
export function startAmbientSoundscape(
  ctx: BaseAudioContext,
  destination: AudioNode,
  ambientId: AmbientId,
  volume: number,
  offlineDuration?: number
): AmbientController {
  if (ambientId === 'none') {
    return { stop: () => {}, setVolume: () => {} };
  }

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(Math.max(0, Math.min(1, volume)), ctx.currentTime);
  masterGain.connect(destination);

  const nodesToStop: Array<{ stop: () => void }> = [];
  const timers: number[] = [];

  const isOffline = typeof offlineDuration === 'number' && offlineDuration > 0;
  const loopDur = isOffline ? Math.min(8, Math.max(2, offlineDuration)) : 5;

  // Base continuous bed
  const addNoiseBed = (
    noiseType: 'white' | 'pink' | 'brown',
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    gainLevel: number,
    lfoFreq?: number,
    lfoRange?: number
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, loopDur, noiseType);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, ctx.currentTime);
    filter.Q.setValueAtTime(q, ctx.currentTime);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainLevel, ctx.currentTime);

    if (lfoFreq && lfoRange) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.setValueAtTime(lfoFreq, ctx.currentTime);
      lg.gain.setValueAtTime(lfoRange, ctx.currentTime);
      lfo.connect(lg);
      lg.connect(filter.frequency);
      lfo.start(ctx.currentTime);
      if (isOffline) lfo.stop(ctx.currentTime + offlineDuration);
      nodesToStop.push(lfo);
    }

    src.connect(filter);
    filter.connect(g);
    g.connect(masterGain);
    src.start(ctx.currentTime);
    if (isOffline) src.stop(ctx.currentTime + offlineDuration);
    nodesToStop.push(src);
  };

  if (ambientId === 'traffic') {
    addNoiseBed('brown', 'lowpass', 280, 0.7, 0.55, 0.25, 80);
    addNoiseBed('pink', 'bandpass', 700, 0.8, 0.2);
    if (isOffline) {
      for (let t = 0.8; t < offlineDuration - 0.5; t += 2.8) {
        scheduleHonk(ctx, masterGain, t, 0.38);
      }
    } else {
      scheduleHonk(ctx, masterGain, ctx.currentTime + 0.6, 0.35);
      timers.push(
        window.setInterval(() => {
          scheduleHonk(ctx, masterGain, ctx.currentTime + 0.05, 0.3 + Math.random() * 0.25);
        }, 2900)
      );
    }
  } else if (ambientId === 'airport') {
    addNoiseBed('pink', 'bandpass', 550, 0.7, 0.35);
    addNoiseBed('brown', 'lowpass', 180, 0.9, 0.3);
    if (isOffline) {
      for (let t = 0.6; t < offlineDuration - 1.2; t += 4.2) {
        scheduleAirportChime(ctx, masterGain, t);
      }
    } else {
      scheduleAirportChime(ctx, masterGain, ctx.currentTime + 0.4);
      timers.push(
        window.setInterval(() => {
          scheduleAirportChime(ctx, masterGain, ctx.currentTime + 0.05);
        }, 4800)
      );
    }
  } else if (ambientId === 'rain') {
    addNoiseBed('pink', 'bandpass', 2400, 0.5, 0.48);
    addNoiseBed('white', 'highpass', 3200, 0.7, 0.14);
    if (isOffline) {
      for (let t = 1.2; t < offlineDuration - 1.5; t += 4.5) {
        scheduleThunder(ctx, masterGain, t);
      }
    } else {
      scheduleThunder(ctx, masterGain, ctx.currentTime + 1.0);
      timers.push(
        window.setInterval(() => {
          scheduleThunder(ctx, masterGain, ctx.currentTime + 0.05);
        }, 5200)
      );
    }
  } else if (ambientId === 'cafe') {
    addNoiseBed('pink', 'bandpass', 900, 0.9, 0.42, 0.4, 220);
    addNoiseBed('brown', 'lowpass', 350, 0.6, 0.25);
    if (isOffline) {
      for (let t = 0.7; t < offlineDuration - 0.3; t += 1.9) {
        scheduleCupClink(ctx, masterGain, t);
      }
    } else {
      timers.push(
        window.setInterval(() => {
          scheduleCupClink(ctx, masterGain, ctx.currentTime + 0.05);
        }, 2100)
      );
    }
  } else if (ambientId === 'forest') {
    addNoiseBed('pink', 'bandpass', 620, 1.1, 0.22, 0.2, 240);
    if (isOffline) {
      for (let t = 0.4; t < offlineDuration - 0.4; t += 1.35) {
        scheduleCricket(ctx, masterGain, t);
      }
    } else {
      scheduleCricket(ctx, masterGain, ctx.currentTime + 0.3);
      timers.push(
        window.setInterval(() => {
          scheduleCricket(ctx, masterGain, ctx.currentTime + 0.05);
        }, 1450)
      );
    }
  } else if (ambientId === 'haunted') {
    addNoiseBed('pink', 'bandpass', 420, 4.5, 0.4, 0.18, 220);
    const drone = ctx.createOscillator();
    const droneGain = ctx.createGain();
    drone.type = 'triangle';
    drone.frequency.setValueAtTime(58, ctx.currentTime);
    droneGain.gain.setValueAtTime(0.16, ctx.currentTime);
    drone.connect(droneGain);
    droneGain.connect(masterGain);
    drone.start(ctx.currentTime);
    if (isOffline) drone.stop(ctx.currentTime + offlineDuration);
    nodesToStop.push(drone);
  } else if (ambientId === 'stadium') {
    addNoiseBed('pink', 'bandpass', 1050, 0.6, 0.55, 0.32, 320);
    addNoiseBed('brown', 'lowpass', 240, 0.7, 0.35);
    if (isOffline) {
      for (let t = 1.0; t < offlineDuration - 0.6; t += 3.8) {
        scheduleRefereeWhistle(ctx, masterGain, t);
      }
    } else {
      scheduleRefereeWhistle(ctx, masterGain, ctx.currentTime + 0.7);
      timers.push(
        window.setInterval(() => {
          scheduleRefereeWhistle(ctx, masterGain, ctx.currentTime + 0.05);
        }, 4200)
      );
    }
  }

  return {
    stop: () => {
      timers.forEach((id) => window.clearInterval(id));
      nodesToStop.forEach((n) => {
        try {
          n.stop();
        } catch {
          // already stopped
        }
      });
      try {
        masterGain.disconnect();
      } catch {
        // ignore
      }
    },
    setVolume: (vol: number) => {
      try {
        masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)), ctx.currentTime, 0.04);
      } catch {
        // ignore
      }
    },
  };
}
