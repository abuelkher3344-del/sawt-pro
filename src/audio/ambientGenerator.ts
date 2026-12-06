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
        data[i] = white * 0.42;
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
        lastOut = (lastOut + 0.022 * white) / 1.022;
        data[i] = lastOut * 2.4;
      }
    }
  }
  return buffer;
}

/** Realistic dual-tone car horn (major 3rd 400Hz + 505Hz through brassy bandpass) */
function scheduleRealisticCarHorn(ctx: BaseAudioContext, dest: AudioNode, time: number, doubleTap = false) {
  const taps = doubleTap ? [{ offset: 0, dur: 0.18 }, { offset: 0.24, dur: 0.32 }] : [{ offset: 0, dur: 0.44 }];
  const base = Math.random() > 0.5 ? 405 : 435;
  taps.forEach((tap) => {
    const t = time + tap.offset;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(base, t);
    osc2.frequency.setValueAtTime(base * 1.255, t); // authentic car horn dual-tone interval

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1050, t);
    bp.Q.setValueAtTime(1.6, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.15, t + 0.02);
    g.gain.setValueAtTime(0.14, t + tap.dur - 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + tap.dur);

    osc1.connect(bp);
    osc2.connect(bp);
    bp.connect(g);
    g.connect(dest);
    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + tap.dur + 0.02);
    osc2.stop(t + tap.dur + 0.02);
  });
}

/** Passing car Doppler whoosh for traffic realism */
function schedulePassingCar(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, 1.8, 'pink');
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(260, time);
  bp.frequency.exponentialRampToValueAtTime(920, time + 0.75);
  bp.frequency.exponentialRampToValueAtTime(240, time + 1.65);
  bp.Q.setValueAtTime(1.1, time);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.28, time + 0.75);
  g.gain.exponentialRampToValueAtTime(0.001, time + 1.7);

  src.connect(bp);
  bp.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + 1.75);
}

/** Authentic warm Airport PA 4-note chime with hall tail */
function scheduleAirportChime(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    const t = time + idx * 0.25;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 2, t);
    const g = ctx.createGain();
    const g2 = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    g2.gain.setValueAtTime(0.025, t);
    g2.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);

    osc.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(dest);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 1.0);
    osc2.stop(t + 0.4);
  });
}

/** Realistic Thunder: sharp distant lightning crack + deep rolling sub-rumble */
function scheduleRealisticThunder(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  // 1. Sharp crack
  const crack = ctx.createBufferSource();
  crack.buffer = createNoiseBuffer(ctx, 0.45, 'white');
  const crackBP = ctx.createBiquadFilter();
  crackBP.type = 'bandpass';
  crackBP.frequency.setValueAtTime(1100, time);
  crackBP.frequency.exponentialRampToValueAtTime(180, time + 0.4);
  crackBP.Q.setValueAtTime(0.8, time);
  const crackG = ctx.createGain();
  crackG.gain.setValueAtTime(0.001, time);
  crackG.gain.linearRampToValueAtTime(0.45, time + 0.025);
  crackG.gain.exponentialRampToValueAtTime(0.001, time + 0.42);
  crack.connect(crackBP);
  crackBP.connect(crackG);
  crackG.connect(dest);
  crack.start(time);
  crack.stop(time + 0.45);

  // 2. Deep rolling sub-rumble
  const rumble = ctx.createBufferSource();
  rumble.buffer = createNoiseBuffer(ctx, 3.2, 'brown');
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(210, time);
  lp.frequency.exponentialRampToValueAtTime(52, time + 3.0);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.68, time + 0.14);
  g.gain.linearRampToValueAtTime(0.42, time + 0.9);
  g.gain.linearRampToValueAtTime(0.55, time + 1.35);
  g.gain.exponentialRampToValueAtTime(0.001, time + 3.15);
  rumble.connect(lp);
  lp.connect(g);
  g.connect(dest);
  rumble.start(time);
  rumble.stop(time + 3.2);
}

/** Realistic porcelain cup-on-saucer clink + espresso steam hiss */
function scheduleCafeDetails(ctx: BaseAudioContext, dest: AudioNode, time: number) {
  // Dual ceramic partials
  [2650 + Math.random() * 500, 4120 + Math.random() * 650].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time + i * 0.012);
    g.gain.setValueAtTime(0.001, time + i * 0.012);
    g.gain.linearRampToValueAtTime(i === 0 ? 0.065 : 0.035, time + i * 0.012 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, time + i * 0.012 + 0.17);
    osc.connect(g);
    g.connect(dest);
    osc.start(time + i * 0.012);
    osc.stop(time + i * 0.012 + 0.19);
  });

  // Occasional espresso steam wand hiss
  if (Math.random() > 0.55) {
    const steam = ctx.createBufferSource();
    steam.buffer = createNoiseBuffer(ctx, 0.9, 'white');
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(4200, time + 0.25);
    hp.Q.setValueAtTime(1.4, time + 0.25);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.001, time + 0.25);
    sg.gain.linearRampToValueAtTime(0.08, time + 0.4);
    sg.gain.exponentialRampToValueAtTime(0.001, time + 1.1);
    steam.connect(hp);
    hp.connect(sg);
    sg.connect(dest);
    steam.start(time + 0.25);
    steam.stop(time + 1.15);
  }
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
 * Starts a realistic ambient soundscape on a live AudioContext OR schedules it for `offlineDuration` on an OfflineAudioContext.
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
    // Deep city engine hum + asphalt tire hiss + passing cars + realistic dual-tone horns
    addNoiseBed('brown', 'lowpass', 240, 0.7, 0.58, 0.22, 70);
    addNoiseBed('pink', 'bandpass', 780, 0.7, 0.22, 0.35, 160);
    if (isOffline) {
      for (let t = 0.6; t < offlineDuration - 0.6; t += 2.6) {
        scheduleRealisticCarHorn(ctx, masterGain, t, Math.floor(t) % 2 === 0);
      }
      for (let t = 0.3; t < offlineDuration - 1.5; t += 3.1) {
        schedulePassingCar(ctx, masterGain, t);
      }
    } else {
      scheduleRealisticCarHorn(ctx, masterGain, ctx.currentTime + 0.5, true);
      schedulePassingCar(ctx, masterGain, ctx.currentTime + 0.9);
      timers.push(
        window.setInterval(() => {
          scheduleRealisticCarHorn(ctx, masterGain, ctx.currentTime + 0.05, Math.random() > 0.45);
        }, 2800),
        window.setInterval(() => {
          schedulePassingCar(ctx, masterGain, ctx.currentTime + 0.05);
        }, 3400)
      );
    }
  } else if (ambientId === 'rain') {
    // Multi-layer stereo rain: soft steady patter + crisp droplet shimmer + realistic rolling thunder
    addNoiseBed('pink', 'bandpass', 1800, 0.45, 0.48, 0.16, 260);
    addNoiseBed('white', 'highpass', 3600, 0.7, 0.16);
    addNoiseBed('brown', 'lowpass', 320, 0.6, 0.24);
    if (isOffline) {
      for (let t = 0.9; t < offlineDuration - 1.8; t += 4.6) {
        scheduleRealisticThunder(ctx, masterGain, t);
      }
    } else {
      scheduleRealisticThunder(ctx, masterGain, ctx.currentTime + 0.8);
      timers.push(
        window.setInterval(() => {
          scheduleRealisticThunder(ctx, masterGain, ctx.currentTime + 0.05);
        }, 5200)
      );
    }
  } else if (ambientId === 'airport') {
    addNoiseBed('pink', 'bandpass', 580, 0.65, 0.36, 0.18, 90);
    addNoiseBed('brown', 'lowpass', 165, 0.9, 0.34);
    if (isOffline) {
      for (let t = 0.5; t < offlineDuration - 1.3; t += 4.2) {
        scheduleAirportChime(ctx, masterGain, t);
      }
    } else {
      scheduleAirportChime(ctx, masterGain, ctx.currentTime + 0.35);
      timers.push(
        window.setInterval(() => {
          scheduleAirportChime(ctx, masterGain, ctx.currentTime + 0.05);
        }, 4600)
      );
    }
  } else if (ambientId === 'cafe') {
    // Cozy warm multi-band crowd chatter + porcelain cups & espresso steam
    addNoiseBed('pink', 'bandpass', 850, 0.85, 0.42, 0.45, 240);
    addNoiseBed('pink', 'bandpass', 1650, 1.1, 0.22, 0.32, 280);
    addNoiseBed('brown', 'lowpass', 300, 0.6, 0.22);
    if (isOffline) {
      for (let t = 0.6; t < offlineDuration - 0.5; t += 1.8) {
        scheduleCafeDetails(ctx, masterGain, t);
      }
    } else {
      scheduleCafeDetails(ctx, masterGain, ctx.currentTime + 0.4);
      timers.push(
        window.setInterval(() => {
          scheduleCafeDetails(ctx, masterGain, ctx.currentTime + 0.05);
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
