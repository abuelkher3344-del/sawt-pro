import { MemeSoundId } from '../types';

/**
 * Physical-modeling & multi-formant 100% offline acoustic sound synthesizer for Sawt Pro:
 * - Authentic European/Arab Hi-Lo Ambulance Siren (dual-harmonic horn + street echo)
 * - Authentic Police Cruiser Wail + Yelp Siren (speaker cone saturation + horn resonance)
 * - Realistic Animals: Cat Meow (3-formant vocal tract sweep), Dog Bark (double chest+snout bark),
 *   Lion Roar (sub-harmonic FM growl + turbulent breath roar), Rooster Crow (4-syllable trilled syrinx)
 * - Official Broadcast 1000Hz Censor Bleep
 * - Upgraded Prank FX (Evil Laugh, Stereo Applause, Sub Explosion, Airhorn, Dramatic Sting)
 */

function createSoftSatCurve(drive = 2.4): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * drive);
  }
  return curve;
}

function createNoiseBuf(ctx: AudioContext, durSec: number, color: 'white' | 'pink' | 'brown' = 'pink'): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (color === 'white') {
      d[i] = w;
    } else if (color === 'pink') {
      b0 = 0.997 * b0 + w * 0.055;
      b1 = 0.985 * b1 + w * 0.085;
      b2 = 0.950 * b2 + w * 0.145;
      d[i] = (b0 + b1 + b2 + w * 0.18) * 0.65;
    } else {
      last = (last + 0.03 * w) / 1.03;
      d[i] = last * 2.8;
    }
  }
  return buf;
}

function createShortOutdoorEcho(ctx: AudioContext, input: AudioNode, output: AudioNode, wetLevel = 0.24) {
  const d1 = ctx.createDelay(0.5);
  d1.delayTime.setValueAtTime(0.11, ctx.currentTime);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1900, ctx.currentTime);
  const g = ctx.createGain();
  g.gain.setValueAtTime(wetLevel, ctx.currentTime);
  const fb = ctx.createGain();
  fb.gain.setValueAtTime(0.28, ctx.currentTime);

  input.connect(output);
  input.connect(d1);
  d1.connect(lp);
  lp.connect(g);
  g.connect(output);
  lp.connect(fb);
  fb.connect(d1);
}

/**
 * Plays a realistic sound effect.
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
  master.gain.setValueAtTime(0.75, now);
  master.connect(ctx.destination);
  if (extraDestination) {
    master.connect(extraDestination);
  }

  // 1. REALISTIC AMBULANCE SIREN (European / Arab Hi-Lo Martin-Horn: 660Hz <-> 880Hz)
  if (id === 'ambulance') {
    const bus = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.curve = createSoftSatCurve(1.9);

    const hornBP = ctx.createBiquadFilter();
    hornBP.type = 'bandpass';
    hornBP.frequency.setValueAtTime(1180, now);
    hornBP.Q.setValueAtTime(1.1, now);

    bus.connect(shaper);
    shaper.connect(hornBP);
    createShortOutdoorEcho(ctx, hornBP, master, 0.28);

    // 5 authentic Hi-Lo alternating tones (bee-baa-bee-baa-bee)
    const tones = [880, 660, 880, 660, 880, 660];
    const step = 0.42;
    const total = tones.length * step;

    const oscMain = ctx.createOscillator();
    const oscHarm2 = ctx.createOscillator();
    const oscHarm3 = ctx.createOscillator();
    oscMain.type = 'sawtooth';
    oscHarm2.type = 'triangle';
    oscHarm3.type = 'sine';

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const g3 = ctx.createGain();
    g1.gain.setValueAtTime(0.32, now);
    g2.gain.setValueAtTime(0.18, now);
    g3.gain.setValueAtTime(0.09, now);

    tones.forEach((f, idx) => {
      const t = now + idx * step;
      // Realistic slight pneumatic transition glide (18ms)
      oscMain.frequency.setTargetAtTime(f, t, 0.012);
      oscHarm2.frequency.setTargetAtTime(f * 2.0, t, 0.012);
      oscHarm3.frequency.setTargetAtTime(f * 3.01, t, 0.012);
    });

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.85, now + 0.06);
    env.gain.setValueAtTime(0.85, now + total - 0.14);
    env.gain.exponentialRampToValueAtTime(0.001, now + total);

    oscMain.connect(g1);
    oscHarm2.connect(g2);
    oscHarm3.connect(g3);
    g1.connect(env);
    g2.connect(env);
    g3.connect(env);
    env.connect(bus);

    [oscMain, oscHarm2, oscHarm3].forEach((o) => {
      o.start(now);
      o.stop(now + total + 0.05);
    });
    return;
  }

  // 2. REALISTIC POLICE SIREN (Authentic Cruiser Wail + Rapid Yelp with Horn Speaker Resonance)
  if (id === 'police') {
    const bus = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.curve = createSoftSatCurve(2.2);

    const hornPeak = ctx.createBiquadFilter();
    hornPeak.type = 'peaking';
    hornPeak.frequency.setValueAtTime(1450, now);
    hornPeak.Q.setValueAtTime(1.4, now);
    hornPeak.gain.setValueAtTime(6, now);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(420, now);

    bus.connect(shaper);
    shaper.connect(hornPeak);
    hornPeak.connect(hp);
    createShortOutdoorEcho(ctx, hp, master, 0.25);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    g1.gain.setValueAtTime(0.28, now);
    g2.gain.setValueAtTime(0.22, now);

    // Phase 1: Classic Wail (0.0 -> 1.3s)
    osc1.frequency.setValueAtTime(590, now);
    osc1.frequency.exponentialRampToValueAtTime(1520, now + 0.62);
    osc1.frequency.exponentialRampToValueAtTime(610, now + 1.25);
    // Phase 2: Urgent Yelp pulses (1.25 -> 2.45s)
    const yelpStarts = [1.25, 1.55, 1.85, 2.15];
    yelpStarts.forEach((ys) => {
      osc1.frequency.exponentialRampToValueAtTime(1560, now + ys + 0.14);
      osc1.frequency.exponentialRampToValueAtTime(620, now + ys + 0.29);
    });

    // Detuned second horn partial for realism
    osc2.frequency.setValueAtTime(594, now);
    osc2.frequency.exponentialRampToValueAtTime(1528, now + 0.62);
    osc2.frequency.exponentialRampToValueAtTime(614, now + 1.25);
    yelpStarts.forEach((ys) => {
      osc2.frequency.exponentialRampToValueAtTime(1568, now + ys + 0.14);
      osc2.frequency.exponentialRampToValueAtTime(624, now + ys + 0.29);
    });

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.85, now + 0.05);
    env.gain.setValueAtTime(0.85, now + 2.35);
    env.gain.exponentialRampToValueAtTime(0.001, now + 2.52);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(env);
    g2.connect(env);
    env.connect(bus);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 2.56);
    osc2.stop(now + 2.56);
    return;
  }

  // 3. OFFICIAL 1000Hz CENSOR BLEEP
  if (id === 'bleep-1000') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1000, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.008);
    g.gain.setValueAtTime(0.55, now + 0.56);
    g.gain.linearRampToValueAtTime(0.001, now + 0.58);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.6);
    return;
  }

  // 4. REALISTIC CAT MEOW (3-Formant Vocal Tract + Glottal Pitch Contour + Breathy Air)
  if (id === 'cat-meow') {
    const dur = 0.92;
    const glottal = ctx.createOscillator();
    glottal.type = 'sawtooth';
    // Natural feline pitch contour: m -> eee -> aaa -> oow
    glottal.frequency.setValueAtTime(340, now);
    glottal.frequency.exponentialRampToValueAtTime(685, now + 0.24);
    glottal.frequency.exponentialRampToValueAtTime(610, now + 0.52);
    glottal.frequency.exponentialRampToValueAtTime(375, now + dur);

    // Subtle feline vibrato
    const vib = ctx.createOscillator();
    const vibG = ctx.createGain();
    vib.frequency.setValueAtTime(6.2, now);
    vibG.gain.setValueAtTime(14, now);
    vib.connect(vibG);
    vibG.connect(glottal.frequency);

    // Breathy vocal air
    const breath = ctx.createBufferSource();
    breath.buffer = createNoiseBuf(ctx, dur + 0.1, 'pink');
    const breathG = ctx.createGain();
    breathG.gain.setValueAtTime(0.14, now);

    const srcBus = ctx.createGain();
    glottal.connect(srcBus);
    breath.connect(breathG);
    breathG.connect(srcBus);

    // Parallel F1, F2, F3 vocal tract formant resonators moving /m/ -> /i/ -> /a/ -> /u/
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.Q.setValueAtTime(5.5, now);
    f1.frequency.setValueAtTime(420, now);
    f1.frequency.exponentialRampToValueAtTime(520, now + 0.2);
    f1.frequency.exponentialRampToValueAtTime(920, now + 0.45);
    f1.frequency.exponentialRampToValueAtTime(480, now + dur);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.Q.setValueAtTime(6.5, now);
    f2.frequency.setValueAtTime(1350, now);
    f2.frequency.exponentialRampToValueAtTime(2450, now + 0.22);
    f2.frequency.exponentialRampToValueAtTime(1650, now + 0.55);
    f2.frequency.exponentialRampToValueAtTime(1050, now + dur);

    const f3 = ctx.createBiquadFilter();
    f3.type = 'bandpass';
    f3.Q.setValueAtTime(5.0, now);
    f3.frequency.setValueAtTime(2950, now);
    f3.frequency.exponentialRampToValueAtTime(3400, now + 0.35);
    f3.frequency.exponentialRampToValueAtTime(2400, now + dur);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const g3 = ctx.createGain();
    g1.gain.setValueAtTime(1.1, now);
    g2.gain.setValueAtTime(0.85, now);
    g3.gain.setValueAtTime(0.45, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.75, now + 0.08);
    env.gain.setValueAtTime(0.82, now + 0.48);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    srcBus.connect(f1);
    srcBus.connect(f2);
    srcBus.connect(f3);
    f1.connect(g1);
    f2.connect(g2);
    f3.connect(g3);
    g1.connect(env);
    g2.connect(env);
    g3.connect(env);
    env.connect(master);

    glottal.start(now);
    vib.start(now);
    breath.start(now);
    glottal.stop(now + dur + 0.04);
    vib.stop(now + dur + 0.04);
    breath.stop(now + dur + 0.04);
    return;
  }

  // 5. REALISTIC DOG BARK (Double "Woof! Woof!" with Chest Fundamental + Throat Growl + Formants)
  if (id === 'dog-bark') {
    const barks = [
      { offset: 0, pitch: 155, dur: 0.24 },
      { offset: 0.34, pitch: 172, dur: 0.28 },
    ];
    barks.forEach((b) => {
      const t = now + b.offset;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(b.pitch * 0.82, t);
      osc.frequency.exponentialRampToValueAtTime(b.pitch * 1.65, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(b.pitch * 0.62, t + b.dur);

      // Vocal fold roughness FM
      const fm = ctx.createOscillator();
      const fmG = ctx.createGain();
      fm.frequency.setValueAtTime(42, t);
      fmG.gain.setValueAtTime(38, t);
      fm.connect(fmG);
      fmG.connect(osc.frequency);

      // Plosive breath bark noise
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuf(ctx, b.dur + 0.05, 'brown');
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.65, t);

      const mix = ctx.createGain();
      osc.connect(mix);
      noise.connect(ng);
      ng.connect(mix);

      // Chest + Snout formants
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(460, t);
      f1.frequency.exponentialRampToValueAtTime(280, t + b.dur);
      f1.Q.setValueAtTime(2.4, t);

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(1180, t);
      f2.frequency.exponentialRampToValueAtTime(640, t + b.dur);
      f2.Q.setValueAtTime(2.6, t);

      const shaper = ctx.createWaveShaper();
      shaper.curve = createSoftSatCurve(2.5);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(1.15, t + 0.018);
      env.gain.exponentialRampToValueAtTime(0.45, t + 0.11);
      env.gain.exponentialRampToValueAtTime(0.001, t + b.dur);

      mix.connect(f1);
      mix.connect(f2);
      f1.connect(shaper);
      f2.connect(shaper);
      shaper.connect(env);
      createShortOutdoorEcho(ctx, env, master, 0.22);

      osc.start(t);
      fm.start(t);
      noise.start(t);
      osc.stop(t + b.dur + 0.04);
      fm.stop(t + b.dur + 0.04);
      noise.stop(t + b.dur + 0.04);
    });
    return;
  }

  // 6. REALISTIC LION ROAR (Deep Sub-Harmonic FM Growl + Massive Turbulent Roar)
  if (id === 'lion-roar') {
    const dur = 1.95;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';

    osc1.frequency.setValueAtTime(92, now);
    osc1.frequency.exponentialRampToValueAtTime(128, now + 0.35);
    osc1.frequency.exponentialRampToValueAtTime(64, now + dur);

    osc2.frequency.setValueAtTime(138, now);
    osc2.frequency.exponentialRampToValueAtTime(188, now + 0.35);
    osc2.frequency.exponentialRampToValueAtTime(94, now + dur);

    // Chaotic vocal fold roar modulation
    const fm = ctx.createOscillator();
    const fmG = ctx.createGain();
    fm.frequency.setValueAtTime(27, now);
    fmG.gain.setValueAtTime(42, now);
    fm.connect(fmG);
    fmG.connect(osc1.frequency);
    fmG.connect(osc2.frequency);

    // Massive breath turbulence
    const breath = ctx.createBufferSource();
    breath.buffer = createNoiseBuf(ctx, dur + 0.1, 'brown');
    const breathBP = ctx.createBiquadFilter();
    breathBP.type = 'bandpass';
    breathBP.frequency.setValueAtTime(720, now);
    breathBP.frequency.exponentialRampToValueAtTime(220, now + dur);
    breathBP.Q.setValueAtTime(1.1, now);
    const breathG = ctx.createGain();
    breathG.gain.setValueAtTime(0.85, now);

    const throatLP = ctx.createBiquadFilter();
    throatLP.type = 'lowpass';
    throatLP.frequency.setValueAtTime(980, now);
    throatLP.frequency.exponentialRampToValueAtTime(340, now + dur);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSoftSatCurve(3.2);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.95, now + 0.18);
    env.gain.setValueAtTime(0.88, now + 0.95);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc1.connect(throatLP);
    osc2.connect(throatLP);
    breath.connect(breathBP);
    breathBP.connect(breathG);
    breathG.connect(shaper);
    throatLP.connect(shaper);
    shaper.connect(env);
    createShortOutdoorEcho(ctx, env, master, 0.34);

    osc1.start(now);
    osc2.start(now);
    fm.start(now);
    breath.start(now);
    osc1.stop(now + dur + 0.05);
    osc2.stop(now + dur + 0.05);
    fm.stop(now + dur + 0.05);
    breath.stop(now + dur + 0.05);
    return;
  }

  // 7. REALISTIC ROOSTER CROW (Classic 4-Syllable "Cock-a-doodle-doooo!")
  if (id === 'rooster') {
    const syllables = [
      { t: 0.0, dur: 0.16, fStart: 620, fPeak: 860, fEnd: 740 },
      { t: 0.21, dur: 0.14, fStart: 680, fPeak: 960, fEnd: 820 },
      { t: 0.39, dur: 0.16, fStart: 780, fPeak: 1120, fEnd: 940 },
      { t: 0.59, dur: 0.92, fStart: 980, fPeak: 1240, fEnd: 560 },
    ];

    syllables.forEach((s, idx) => {
      const t = now + s.t;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.fStart, t);
      osc.frequency.exponentialRampToValueAtTime(s.fPeak, t + s.dur * 0.28);
      osc.frequency.exponentialRampToValueAtTime(s.fEnd, t + s.dur);

      // Fast syrinx trill vibrato
      const trill = ctx.createOscillator();
      const trillG = ctx.createGain();
      trill.frequency.setValueAtTime(idx === 3 ? 22 : 28, t);
      trillG.gain.setValueAtTime(idx === 3 ? 34 : 20, t);
      trill.connect(trillG);
      trillG.connect(osc.frequency);

      // Nasal beak formant resonance
      const beak = ctx.createBiquadFilter();
      beak.type = 'bandpass';
      beak.frequency.setValueAtTime(2050, t);
      beak.Q.setValueAtTime(2.6, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.68, t + 0.025);
      env.gain.setValueAtTime(0.62, t + s.dur * 0.72);
      env.gain.exponentialRampToValueAtTime(0.001, t + s.dur);

      osc.connect(beak);
      beak.connect(env);
      createShortOutdoorEcho(ctx, env, master, 0.24);

      osc.start(t);
      trill.start(t);
      osc.stop(t + s.dur + 0.04);
      trill.stop(t + s.dur + 0.04);
    });
    return;
  }

  // 8. EVIL LAUGH
  if (id === 'evil-laugh') {
    const notes = [330, 305, 280, 248, 218, 190];
    notes.forEach((freq, i) => {
      const t = now + i * 0.21;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t + 0.17);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920 - i * 55, t);
      filter.Q.setValueAtTime(3.2, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.45, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(filter);
      filter.connect(g);
      createShortOutdoorEcho(ctx, g, master, 0.25);
      osc.start(t);
      osc.stop(t + 0.2);
    });
    return;
  }

  // 9. APPLAUSE
  if (id === 'applause') {
    const clapCount = 34;
    for (let i = 0; i < clapCount; i++) {
      const t = now + (i / clapCount) * 1.55 + Math.random() * 0.07;
      const len = Math.floor(ctx.sampleRate * 0.075);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let j = 0; j < len; j++) {
        d[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.22));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1050 + Math.random() * 1100, t);
      filter.Q.setValueAtTime(1.1, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16 + Math.random() * 0.16, t);
      src.connect(filter);
      filter.connect(g);
      g.connect(master);
      src.start(t);
    }
    return;
  }

  // 10. EXPLOSION
  if (id === 'explosion') {
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.9);
    subGain.gain.setValueAtTime(0.9, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    sub.connect(subGain);
    subGain.connect(master);
    sub.start(now);
    sub.stop(now + 1.1);

    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuf(ctx, 1.4, 'brown');
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 1.3);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.85, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(master);
    noise.start(now);
    return;
  }

  // 11. AIRHORN
  if (id === 'airhorn') {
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
    return;
  }

  // 12. DRAMATIC STING
  if (id === 'dramatic') {
    const hits = [
      { t: 0, f: 146.83, dur: 0.25 },
      { t: 0.28, f: 138.59, dur: 0.25 },
      { t: 0.56, f: 110.0, dur: 1.3 },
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
        lp.frequency.setValueAtTime(980, t);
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
