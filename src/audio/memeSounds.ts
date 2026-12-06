import { MemeSoundId } from '../types';

/**
 * Procedural 100% offline Web Audio synthesizer for instant prank/meme sound effects.
 * If `extraDestination` is provided (e.g., active recording mix node), the sound is baked into the recording!
 */
export function playMemeSound(
  ctx: AudioContext,
  id: MemeSoundId,
  extraDestination?: AudioNode | null
): void {
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.65, now);
  master.connect(ctx.destination);
  if (extraDestination) {
    master.connect(extraDestination);
  }

  if (id === 'police') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);

    osc.frequency.setValueAtTime(650, now);
    osc.frequency.linearRampToValueAtTime(1450, now + 0.45);
    osc.frequency.linearRampToValueAtTime(650, now + 0.9);
    osc.frequency.linearRampToValueAtTime(1450, now + 1.35);
    osc.frequency.linearRampToValueAtTime(650, now + 1.8);

    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.06);
    g.gain.setValueAtTime(0.42, now + 1.68);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);

    osc.connect(filter);
    filter.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 1.9);
  } else if (id === 'evil-laugh') {
    const notes = [340, 310, 285, 250, 220, 195];
    notes.forEach((freq, i) => {
      const t = now + i * 0.21;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t + 0.17);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(900 - i * 60, t);
      filter.Q.setValueAtTime(3.2, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.45, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(filter);
      filter.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  } else if (id === 'applause') {
    const clapCount = 26;
    for (let i = 0; i < clapCount; i++) {
      const t = now + (i / clapCount) * 1.45 + Math.random() * 0.06;
      const len = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let j = 0; j < len; j++) {
        d[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.25));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100 + Math.random() * 900, t);
      filter.Q.setValueAtTime(1.2, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18 + Math.random() * 0.14, t);
      src.connect(filter);
      filter.connect(g);
      g.connect(master);
      src.start(t);
    }
  } else if (id === 'explosion') {
    // Sub boom
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(130, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.85);
    subGain.gain.setValueAtTime(0.85, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    sub.connect(subGain);
    subGain.connect(master);
    sub.start(now);
    sub.stop(now + 1.05);

    // Explosion roar
    const len = Math.floor(ctx.sampleRate * 1.3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.35));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 1.2);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.7, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(master);
    noise.start(now);
  } else if (id === 'airhorn') {
    const freqs = [392, 466.16, 523.25, 587.33];
    const bursts = [
      { start: 0, dur: 0.14 },
      { start: 0.18, dur: 0.14 },
      { start: 0.36, dur: 0.65 },
    ];
    bursts.forEach((b) => {
      const t = now + b.start;
      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.14, t + 0.015);
        g.gain.setValueAtTime(0.14, t + b.dur - 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + b.dur);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + b.dur + 0.03);
      });
    });
  } else if (id === 'dramatic') {
    // Classic Dun - Dun - DUUUUN!
    const hits = [
      { t: 0, f: 146.83, dur: 0.25 },
      { t: 0.28, f: 138.59, dur: 0.25 },
      { t: 0.56, f: 110.0, dur: 1.25 },
    ];
    hits.forEach((h) => {
      const t = now + h.t;
      [1, 1.5, 2].forEach((mult, idx) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(h.f * mult, t);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(950, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.32 : 0.16, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + h.dur);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + h.dur + 0.05);
      });
    });
  }
}
