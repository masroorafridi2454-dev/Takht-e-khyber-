/**
 * Built-in sounds, made with the Web Audio API so the game ships with no audio files and nothing to license.
 * Any of them can be replaced by a real recording (see public/sounds/README.txt).
 * Each recipe schedules its own nodes starting at time `t`, hands every source to `track` (so the manager can
 * stop it) and returns its length in seconds.
 */
export type Track = (n: AudioScheduledSourceNode) => void;
export type Recipe = (ctx: AudioContext, out: AudioNode, t: number, track: Track) => number;

const FLOOR = 0.0001;
const noiseCache = new WeakMap<AudioContext, AudioBuffer>();

function noise(ctx: AudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 4294967296) * 2 - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}

function noiseSource(ctx: AudioContext, track: Track): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx);
  s.loop = true;
  track(s);
  return s;
}

function osc(ctx: AudioContext, type: OscillatorType, track: Track): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  track(o);
  return o;
}

/** Gain node with a quick attack and an exponential fade to silence. */
function burst(ctx: AudioContext, out: AudioNode, t: number, peak: number, attack: number, length: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(FLOOR, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, FLOOR), t + attack);
  g.gain.exponentialRampToValueAtTime(FLOOR, t + length);
  g.connect(out);
  return g;
}

function filter(ctx: AudioContext, type: BiquadFilterType, freq: number, q = 1): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function click(ctx: AudioContext, out: AudioNode, t: number, track: Track, freq: number, peak: number, length: number) {
  const n = noiseSource(ctx, track);
  n.connect(filter(ctx, 'bandpass', freq, 1.1)).connect(burst(ctx, out, t, peak, 0.002, length));
  n.start(t);
  n.stop(t + length + 0.02);
}

function thump(ctx: AudioContext, out: AudioNode, t: number, track: Track, from: number, to: number, peak: number, length: number) {
  const o = osc(ctx, 'sine', track);
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + length * 0.8);
  o.connect(burst(ctx, out, t, peak, 0.002, length));
  o.start(t);
  o.stop(t + length + 0.02);
}

/** A wooden piece set down on a board: a short click plus a soft thump. */
export const move: Recipe = (ctx, out, t, track) => {
  click(ctx, out, t, track, 1700, 0.5, 0.09);
  thump(ctx, out, t, track, 190, 95, 0.55, 0.1);
  return 0.12;
};

/** Slightly heavier and doubled, so it feels more important than a plain move. */
export const capture: Recipe = (ctx, out, t, track) => {
  click(ctx, out, t, track, 1300, 0.6, 0.12);
  click(ctx, out, t + 0.055, track, 900, 0.36, 0.1);
  thump(ctx, out, t, track, 150, 48, 0.62, 0.2);
  return 0.26;
};

/** A soft, short tick for buttons and menus. */
export const ui: Recipe = (ctx, out, t, track) => {
  const o = osc(ctx, 'triangle', track);
  o.frequency.setValueAtTime(900, t);
  o.frequency.exponentialRampToValueAtTime(1250, t + 0.03);
  o.connect(burst(ctx, out, t, 0.32, 0.003, 0.055));
  o.start(t);
  o.stop(t + 0.08);
  return 0.08;
};

/** Low and gentle, never harsh. */
export const error: Recipe = (ctx, out, t, track) => {
  const lp = filter(ctx, 'lowpass', 650, 0.7);
  lp.connect(out);
  [[230, 0], [172, 0.11]].forEach(([f, d]) => {
    const o = osc(ctx, 'square', track);
    o.frequency.value = f;
    o.connect(burst(ctx, lp, t + d, 0.26, 0.008, 0.12));
    o.start(t + d);
    o.stop(t + d + 0.15);
  });
  return 0.26;
};

function grit(ctx: AudioContext, amount: number): WaveShaperNode {
  const w = ctx.createWaveShaper();
  const curve = new Float32Array(257);
  for (let i = 0; i < curve.length; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * amount); }
  w.curve = curve;
  return w;
}

/** A stand-in lion roar: a growling, slowly closing low voice with breath and distortion. */
export const lion: Recipe = (ctx, outBus, t, track) => {
  const dur = 2.4;
  const out = ctx.createGain(); // trim: keeps the loudest moment well below full scale
  out.gain.value = 0.5;
  out.connect(outBus);
  const master = ctx.createGain();
  master.gain.setValueAtTime(FLOOR, t);
  master.gain.exponentialRampToValueAtTime(1, t + 0.12);
  master.gain.exponentialRampToValueAtTime(0.85, t + 1.0);
  master.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
  master.connect(out);
  // throat tone, shaped by an opening and closing mouth
  const mouth = filter(ctx, 'lowpass', 500, 2);
  mouth.frequency.setValueAtTime(500, t);
  mouth.frequency.exponentialRampToValueAtTime(2200, t + 0.3);
  mouth.frequency.exponentialRampToValueAtTime(900, t + 1.4);
  mouth.frequency.exponentialRampToValueAtTime(320, t + dur);
  // growl: loudness wobbling about 26 times a second
  const growl = ctx.createGain();
  growl.gain.value = 0.62;
  const lfo = osc(ctx, 'sine', track);
  lfo.frequency.value = 26;
  const depth = ctx.createGain();
  depth.gain.value = 0.38;
  lfo.connect(depth).connect(growl.gain);
  lfo.start(t);
  lfo.stop(t + dur + 0.05);
  mouth.connect(growl).connect(master);
  const shaper = grit(ctx, 2.2);
  shaper.connect(mouth);
  [[1, 0.5, -9], [1, 0.5, 0], [1, 0.5, 9], [2, 0.22, 4]].forEach(([mult, gain, detune]) => {
    const o = osc(ctx, 'sawtooth', track);
    o.detune.value = detune;
    o.frequency.setValueAtTime(88 * mult, t);
    o.frequency.exponentialRampToValueAtTime(128 * mult, t + 0.35);
    o.frequency.exponentialRampToValueAtTime(104 * mult, t + 1.0);
    o.frequency.exponentialRampToValueAtTime(66 * mult, t + dur);
    const g = ctx.createGain();
    g.gain.value = gain;
    o.connect(g).connect(shaper);
    o.start(t);
    o.stop(t + dur + 0.05);
  });
  // breath
  const n = noiseSource(ctx, track);
  const breath = filter(ctx, 'bandpass', 800, 0.6);
  breath.frequency.setValueAtTime(700, t);
  breath.frequency.exponentialRampToValueAtTime(1500, t + 0.5);
  breath.frequency.exponentialRampToValueAtTime(500, t + dur);
  const bg = ctx.createGain();
  bg.gain.value = 0.3;
  n.connect(breath).connect(bg).connect(master);
  n.start(t);
  n.stop(t + dur + 0.05);
  return dur;
};

/** A stand-in wolf howl: a long rising and falling voice with a growing vibrato and breath. */
export const wolf: Recipe = (ctx, outBus, t, track) => {
  const dur = 2.9;
  const out = ctx.createGain(); // trim: the howl is a sustained tone, so it is kept well below the roar's peak
  out.gain.value = 0.42;
  out.connect(outBus);
  const master = ctx.createGain();
  master.gain.setValueAtTime(FLOOR, t);
  master.gain.exponentialRampToValueAtTime(0.9, t + 0.45);
  master.gain.setValueAtTime(0.9, t + 2.0);
  master.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
  master.connect(out);
  const body = filter(ctx, 'lowpass', 3200, 0.7);
  body.connect(master);
  const formant = filter(ctx, 'peaking', 850, 1.2);
  formant.gain.value = 6;
  formant.connect(body);
  const curve = (f: AudioParam, m: number) => {
    f.setValueAtTime(250 * m, t);
    f.linearRampToValueAtTime(520 * m, t + 1.0);
    f.linearRampToValueAtTime(565 * m, t + 1.5);
    f.linearRampToValueAtTime(470 * m, t + 2.1);
    f.linearRampToValueAtTime(300 * m, t + dur);
  };
  [['triangle', 1, 0.55], ['sine', 2, 0.28], ['sine', 3, 0.12]].forEach(([type, mult, gain]) => {
    const o = osc(ctx, type as OscillatorType, track);
    curve(o.frequency, mult as number);
    const vib = osc(ctx, 'sine', track);
    vib.frequency.value = 5.3;
    const vd = ctx.createGain();
    vd.gain.setValueAtTime(0.1, t);
    vd.gain.linearRampToValueAtTime(15 * (mult as number), t + 1.4); // the wobble grows as the howl goes on
    vib.connect(vd).connect(o.frequency);
    vib.start(t);
    vib.stop(t + dur + 0.05);
    const g = ctx.createGain();
    g.gain.value = gain as number;
    o.connect(g).connect(formant);
    o.start(t);
    o.stop(t + dur + 0.05);
  });
  const n = noiseSource(ctx, track);
  const air = filter(ctx, 'bandpass', 1600, 0.8);
  const ag = ctx.createGain();
  ag.gain.value = 0.05;
  n.connect(air).connect(ag).connect(master);
  n.start(t);
  n.stop(t + dur + 0.05);
  return dur;
};

/** The temporary victory sound: a short rising brass-like fanfare ending on a held chord. */
export const victory: Recipe = (ctx, out, t, track) => {
  const dur = 2.0;
  const lp = filter(ctx, 'lowpass', 2600, 0.8);
  lp.connect(out);
  const note = (freq: number, start: number, length: number, peak: number) => {
    [['sawtooth', 0], ['square', 6]].forEach(([type, det]) => {
      const o = osc(ctx, type as OscillatorType, track);
      o.frequency.value = freq;
      o.detune.value = det as number;
      o.connect(burst(ctx, lp, t + start, peak * (type === 'square' ? 0.5 : 1), 0.015, length));
      o.start(t + start);
      o.stop(t + start + length + 0.03);
    });
  };
  [[261.63, 0], [329.63, 0.14], [392.0, 0.28], [523.25, 0.42]].forEach(([f, s]) => note(f, s, 0.4, 0.22));
  [523.25, 659.25, 783.99].forEach((f) => note(f, 0.62, 1.35, 0.17));
  return dur;
};

export const RECIPES = { move, capture, ui, error, lion, wolf, victory } as const;
export type SoundName = keyof typeof RECIPES;
