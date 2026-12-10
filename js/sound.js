// Synthesized sound: a quiet noir-Christmas ambient bed and one-shot effects.
// Everything is generated with Web Audio (no files). Every entry point is a no-op when
// Web Audio is missing, and nothing here ever throws.
//
// Graph:  voices -> sfxBus ----------------------\
//         ambient -> ambBus --+-------------------+-> master -> limiter -> out -> destination
//                             \-> ambSend --\      |
//         voices -> (send) -----------------+-> reverb (convolver) -> wet -/

const MUTE_KEY = 'npn.muted';
const FLOOR = 0.0001; // exponential ramps cannot reach 0; this is -80 dB
const MASTER = 0.9;
const AMBIENT_LEVEL = 0.06;
const SFX_LEVEL = 0.5;
const FADE = 1; // ambient crossfade, seconds
const TYPE_GAP_MS = 45; // at most ~22 typewriter ticks per second

// D minor pitches (Hz)
const HZ = {
  D2: 73.42, A2: 110.0, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, Ab2: 103.83, Gb3: 185.0,
  C4: 261.63, E4: 329.63, F4: 349.23, Bb4: 466.16,
  C5: 523.25, D5: 587.33, E5: 659.26, F5: 698.46, G5: 783.99, A5: 880.0, C6: 1046.5,
};
// "God Rest Ye Merry Gentlemen" (public domain carol in a minor key), as a music box: [note, beats]
const MELODY = [
  ['D5', 1], ['D5', 1], ['A5', 1], ['A5', 1], ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
  ['C5', 1], ['D5', 1], ['E5', 1], ['F5', 1], ['G5', 1], ['A5', 3], [null, 4],
];
const BEAT = 0.62; // seconds: slow, lullaby tempo

let ctx = null;
let bus = null; // { master, sfx, amb, reverbIn }
let noiseBuf = null;
let jingleBuf = null;
let muted = readMuted();
let wantAmbient = false;
let amb = null; // running ambient state
let lastType = -Infinity;
let suspendTimer = 0;
const stats = { created: 0, live: 0 };

function readMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}
function writeMuted(v) {
  try { localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch { /* storage blocked */ }
}
const now = () => ctx.currentTime;
const rand = (a, b) => a + Math.random() * (b - a);

// ---------- context and buses ----------
function hasGesture() {
  const ua = navigator.userActivation;
  return !ua || ua.hasBeenActive;
}

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    buildBuses();
  } catch {
    ctx = null;
  }
  return ctx;
}

function buildBuses() {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 4;
  limiter.ratio.value = 16;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.25;
  const master = ctx.createGain();
  master.gain.value = muted ? FLOOR : MASTER;
  const sfx = ctx.createGain();
  sfx.gain.value = SFX_LEVEL;
  const ambBus = ctx.createGain();
  ambBus.gain.value = FLOOR;
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(2.6, 3.2);
  const reverbIn = ctx.createGain();
  reverbIn.gain.value = 1;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  const ambSend = ctx.createGain();
  ambSend.gain.value = 0.6;

  sfx.connect(master);
  ambBus.connect(master);
  ambBus.connect(ambSend).connect(reverbIn);
  reverbIn.connect(reverb).connect(wet).connect(master);
  master.connect(limiter).connect(ctx.destination);
  bus = { master, sfx, amb: ambBus, reverbIn };
}

// Convolution reverb impulse: stereo decaying noise, built once.
function impulse(seconds, decay) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  const pre = Math.floor(rate * 0.012);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / (len - pre);
      lp += 0.35 * ((Math.random() * 2 - 1) - lp); // gentle lowpass: darker, less hissy tail
      d[i] = lp * Math.pow(1 - t, decay);
    }
  }
  return buf;
}

function noise() {
  if (noiseBuf) return noiseBuf;
  const len = ctx.sampleRate; // 1 s
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

// Sleigh bells, rendered once into a buffer: shaken groups of short inharmonic metallic pings.
function jingle() {
  if (jingleBuf) return jingleBuf;
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * 1.7);
  jingleBuf = ctx.createBuffer(1, len, rate);
  const d = jingleBuf.getChannelData(0);
  const ratios = [1, 1.47, 2.09, 2.76, 3.52];
  const shakes = [0, 0.11, 0.24, 0.36, 0.5, 0.62, 0.78, 0.9, 1.06];
  for (const s of shakes) {
    for (let b = 0; b < 3; b++) { // several bells per shake
      const t0 = s + rand(0, 0.03);
      const f0 = rand(2400, 4300);
      const tau = rand(0.04, 0.11);
      const amp = rand(0.4, 1) * (1 - s / 1.2);
      const start = Math.floor(t0 * rate);
      const n = Math.min(len - start, Math.floor(tau * 6 * rate));
      for (let p = 0; p < ratios.length; p++) {
        const w = (2 * Math.PI * f0 * ratios[p]) / rate;
        const a = amp / (p + 1.5);
        const k = 1 / (tau * rate * (1 + p * 0.4));
        for (let i = 0; i < n; i++) d[start + i] += a * Math.sin(w * i) * Math.exp(-i * k);
      }
    }
  }
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  const norm = peak ? 0.9 / peak : 1;
  for (let i = 0; i < len; i++) d[i] *= norm;
  return jingleBuf;
}

// ---------- voice helpers ----------
// Track a node so tests can see how many were made; every voice cleans up after itself.
function mk(factory) {
  const node = factory();
  stats.created++;
  stats.live++;
  return node;
}
const gainNode = (v = FLOOR) => mk(() => { const g = ctx.createGain(); g.gain.value = v; return g; });
const osc = (type, freq) => mk(() => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; return o; });
const filter = (type, freq, q = 0.7) => mk(() => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; });
function bufferSrc(buf, rate = 1, offset = 0) {
  const s = mk(() => ctx.createBufferSource());
  s.buffer = buf;
  s.playbackRate.value = rate;
  s._offset = offset;
  return s;
}

// Start all sources at t, stop at end, then disconnect every node once the last source ends.
function play(sources, nodes, t, end) {
  let pending = sources.length;
  const done = () => {
    if (--pending > 0) return;
    for (const n of [...sources, ...nodes]) {
      try { n.disconnect(); } catch { /* already gone */ }
    }
    stats.live -= sources.length + nodes.length;
  };
  for (const s of sources) {
    s.onended = done;
    s.start(t, s._offset || 0);
    s.stop(end);
  }
}

// Envelope: silent -> peak (attack) -> silent (decay), never jumping from/to 0 (no clicks).
function env(param, t, peak, attack, decay, hold = 0) {
  param.cancelScheduledValues(t);
  param.setValueAtTime(FLOOR, t);
  param.exponentialRampToValueAtTime(peak, t + attack);
  if (hold) param.setValueAtTime(peak, t + attack + hold);
  param.exponentialRampToValueAtTime(FLOOR, t + attack + hold + decay);
}

function sendTo(node, amount) {
  const g = gainNode(amount);
  node.connect(g).connect(bus.reverbIn);
  return g;
}

// ---------- effects ----------
const SFX = {
  slam(t) {
    // Deep boom: sine with a fast pitch drop, plus a lowpassed noise thump, into a long reverb tail.
    const o = osc('sine', 90);
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.5);
    const g = gainNode();
    env(g.gain, t, 0.9, 0.006, 1.3);
    const n = bufferSrc(noise());
    const lp = filter('lowpass', 420);
    const ng = gainNode();
    env(ng.gain, t, 0.5, 0.003, 0.35);
    o.connect(g).connect(bus.sfx);
    n.connect(lp).connect(ng).connect(bus.sfx);
    const s1 = sendTo(g, 0.5);
    const s2 = sendTo(ng, 0.7);
    play([o, n], [g, lp, ng, s1, s2], t, t + 1.4);
  },
  iris(t) {
    // Whoosh: noise through a bandpass that sweeps up then down, panned across.
    const n = bufferSrc(noise(), 1, Math.random() * 0.4);
    const bp = filter('bandpass', 300, 1.4);
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(2600, t + 0.5);
    bp.frequency.exponentialRampToValueAtTime(420, t + 1.05);
    const g = gainNode();
    g.gain.setValueAtTime(FLOOR, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.45);
    g.gain.exponentialRampToValueAtTime(FLOOR, t + 1.1);
    const nodes = [bp, g];
    let tail = g;
    if (ctx.createStereoPanner) {
      const p = mk(() => ctx.createStereoPanner());
      p.pan.setValueAtTime(-0.6, t);
      p.pan.linearRampToValueAtTime(0.6, t + 1.1);
      g.connect(p);
      tail = p;
      nodes.push(p);
    }
    n.connect(bp).connect(g);
    tail.connect(bus.sfx);
    nodes.push(sendTo(tail, 0.25));
    play([n], nodes, t, t + 1.15);
  },
  type(t) {
    // Tiny bandpassed noise tick: three nodes, 30 ms.
    const n = bufferSrc(noise(), rand(0.85, 1.2), Math.random() * 0.9);
    const bp = filter('bandpass', rand(2800, 3800), 2.5);
    const g = gainNode();
    env(g.gain, t, 0.09, 0.002, 0.025);
    n.connect(bp).connect(g).connect(bus.sfx);
    play([n], [bp, g], t, t + 0.035);
  },
  sweat(t) {
    // Tense string stab: E, F (minor 2nd) and Bb (tritone) in detuned saws, tremolo, lowpassed.
    const lp = filter('lowpass', 2200, 0.9);
    const g = gainNode();
    env(g.gain, t, 0.32, 0.03, 0.7, 0.12);
    const trem = gainNode(1);
    const lfo = osc('sine', 9);
    const depth = gainNode(0.35);
    lfo.connect(depth).connect(trem.gain);
    const oscs = [];
    const mix = gainNode(0.22);
    for (const f of [HZ.E4, HZ.F4, HZ.Bb4]) {
      for (const cents of [-7, 7]) {
        const o = osc('sawtooth', f);
        o.detune.value = cents;
        o.connect(mix);
        oscs.push(o);
      }
    }
    mix.connect(lp).connect(trem).connect(g).connect(bus.sfx);
    const s = sendTo(g, 0.5);
    play([...oscs, lfo], [lp, g, trem, depth, mix, s], t, t + 0.95);
  },
  accuse(t) {
    // dun - dun - DUNNN: two short brass hits on D3, then a low D / Ab (tritone) / D / F chord.
    const hits = [[t, [HZ.D3], 0.22, 0.24], [t + 0.32, [HZ.D3], 0.22, 0.24], [t + 0.7, [HZ.D2, HZ.Ab2, HZ.D3, HZ.F3], 1.6, 0.3]];
    for (const [at, freqs, dur, peak] of hits) brass(at, freqs, dur, peak);
    SFX.slam(t + 0.7);
  },
  win(t) {
    // Sleigh bells plus a bright C major arpeggio (C5 E5 G5 C6) on a soft triangle/sine pair.
    bells(t, 0.5, 1);
    const notes = [HZ.C5, HZ.E5, HZ.G5, HZ.C6];
    notes.forEach((f, i) => chime(t + 0.08 + i * 0.13, f, i === notes.length - 1 ? 1.6 : 0.6, 0.2));
  },
  lose(t) {
    // Sad trombone: G3, F#3, F3 short "wah"s then a long E3 with vibrato. Each note opens a lowpass.
    const notes = [[HZ.G3, 0.42], [HZ.Gb3, 0.42], [HZ.F3, 0.42], [HZ.E3, 1.5]];
    let at = t;
    notes.forEach(([f, dur], i) => {
      trombone(at, f, dur, i === notes.length - 1);
      at += dur + 0.06;
    });
  },
  click(t) {
    const o = osc('sine', 1400);
    o.frequency.setValueAtTime(1400, t);
    o.frequency.exponentialRampToValueAtTime(700, t + 0.04);
    const g = gainNode();
    env(g.gain, t, 0.12, 0.002, 0.045);
    o.connect(g).connect(bus.sfx);
    play([o], [g], t, t + 0.06);
  },
};

function brass(t, freqs, dur, peak) {
  const lp = filter('lowpass', 500, 1.2);
  lp.frequency.setValueAtTime(500, t);
  lp.frequency.exponentialRampToValueAtTime(1800, t + 0.05);
  lp.frequency.exponentialRampToValueAtTime(600, t + dur);
  const g = gainNode();
  env(g.gain, t, peak, 0.02, dur);
  const mix = gainNode(1 / Math.sqrt(freqs.length * 2));
  const oscs = [];
  for (const f of freqs) {
    for (const cents of [-5, 5]) {
      const o = osc('sawtooth', f);
      o.detune.value = cents;
      o.connect(mix);
      oscs.push(o);
    }
  }
  mix.connect(lp).connect(g).connect(bus.sfx);
  const s = sendTo(g, 0.45);
  play(oscs, [lp, g, mix, s], t, t + dur + 0.1);
}

function trombone(t, f, dur, last) {
  const o = osc('sawtooth', f);
  const lp = filter('lowpass', 350, 4);
  lp.frequency.setValueAtTime(350, t);
  lp.frequency.exponentialRampToValueAtTime(1300, t + 0.12);
  lp.frequency.exponentialRampToValueAtTime(380, t + dur);
  const g = gainNode();
  env(g.gain, t, 0.28, 0.04, dur - 0.04);
  const sources = [o];
  const nodes = [lp, g];
  if (last) {
    const vib = osc('sine', 5.5);
    const depth = gainNode(4); // +/- 4 Hz
    vib.connect(depth).connect(o.frequency);
    o.frequency.setValueAtTime(f, t);
    o.frequency.linearRampToValueAtTime(f * 0.97, t + dur); // droop
    sources.push(vib);
    nodes.push(depth);
  }
  o.connect(lp).connect(g).connect(bus.sfx);
  nodes.push(sendTo(g, 0.3));
  play(sources, nodes, t, t + dur + 0.05);
}

function chime(t, f, decay, peak, out = bus.sfx, send = 0.5) {
  const a = osc('triangle', f);
  const b = osc('sine', f * 2);
  const g = gainNode();
  env(g.gain, t, peak, 0.005, decay);
  const gb = gainNode(0.25);
  a.connect(g);
  b.connect(gb).connect(g);
  g.connect(out);
  const s = sendTo(g, send);
  play([a, b], [g, gb, s], t, t + decay + 0.05);
}

function bells(t, peak, rate, out = bus.sfx, hp = 2000) {
  const src = bufferSrc(jingle(), rate);
  const f = filter('highpass', hp, 0.7);
  const g = gainNode();
  g.gain.setValueAtTime(FLOOR, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.01);
  g.gain.setValueAtTime(peak, t + 1.2 / rate);
  g.gain.exponentialRampToValueAtTime(FLOOR, t + 1.65 / rate);
  src.connect(f).connect(g).connect(out);
  const s = sendTo(g, 0.6);
  play([src], [f, g, s], t, t + 1.7 / rate);
}

// ---------- ambient ----------
function musicBox(t, f, velocity) {
  // Music-box tine: fundamental plus a quickly fading inharmonic overtone.
  const a = osc('sine', f);
  const b = osc('sine', f * 3.01);
  const g = gainNode();
  env(g.gain, t, 0.3 * velocity, 0.004, 1.9);
  const gb = gainNode();
  env(gb.gain, t, 0.12 * velocity, 0.002, 0.35);
  a.connect(g);
  b.connect(gb).connect(amb.out);
  g.connect(amb.out);
  play([a, b], [g, gb], t, t + 2);
}

function startAmbient() {
  if (amb || !ctx || muted) return;
  const t = now();
  const out = gainNode(1);
  out.connect(bus.amb);
  // Drone: open fifth on D, lowpassed, with a slow breathing filter.
  const lp = filter('lowpass', 360, 0.8);
  const lfo = osc('sine', 0.07);
  const lfoDepth = gainNode(120);
  lfo.connect(lfoDepth).connect(lp.frequency);
  const droneGain = gainNode(0.5);
  const drones = [['sine', HZ.D2, 0, 0.6], ['triangle', HZ.A2, 4, 0.35], ['sine', HZ.D3, -5, 0.2]].map(([type, f, cents, level]) => {
    const o = osc(type, f);
    o.detune.value = cents;
    const g = gainNode(level);
    o.connect(g).connect(lp);
    return { o, g };
  });
  lp.connect(droneGain).connect(out);
  for (const s of [lfo, ...drones.map((d) => d.o)]) s.start(t);
  amb = { out, lp, lfo, lfoDepth, droneGain, drones, step: 0, next: t + 0.8, timer: 0, shimmerTimer: 0 };
  amb.timer = setInterval(scheduleMelody, 200);
  scheduleMelody();
  queueShimmer();
}

function scheduleMelody() {
  if (!amb) return;
  const horizon = now() + 0.6;
  while (amb.next < horizon) {
    const [name, beats] = MELODY[amb.step % MELODY.length];
    if (name && Math.random() > 0.08) musicBox(amb.next + rand(0, 0.02), HZ[name], rand(0.6, 1));
    amb.next += beats * BEAT;
    amb.step++;
  }
}

function queueShimmer() {
  if (!amb) return;
  amb.shimmerTimer = setTimeout(() => {
    if (!amb) return;
    bells(now() + 0.05, rand(0.08, 0.16), rand(0.8, 1.05), amb.out, 4500); // distant: quiet, highpassed
    queueShimmer();
  }, rand(7000, 15000));
}

function stopAmbient(immediate = false) {
  if (!amb) return;
  const a = amb;
  amb = null;
  clearInterval(a.timer);
  clearTimeout(a.shimmerTimer);
  const end = now() + (immediate ? 0.2 : FADE + 0.1); // after the fade, so the stop is silent
  const sources = [a.lfo, ...a.drones.map((d) => d.o)];
  const nodes = [a.lp, a.lfoDepth, a.droneGain, ...a.drones.map((d) => d.g)];
  let pending = sources.length;
  for (const s of sources) {
    s.onended = () => {
      if (--pending) return;
      for (const n of [...sources, ...nodes]) { try { n.disconnect(); } catch { /* gone */ } }
      stats.live -= sources.length + nodes.length;
      // Let in-flight music-box notes ring out through `out` before dropping it.
      setTimeout(() => { try { a.out.disconnect(); } catch { /* gone */ } stats.live--; }, 2500);
    };
    try { s.stop(end); } catch { /* already stopped */ }
  }
}

function fadeAmbient(on) {
  const g = bus.amb.gain;
  const t = now();
  g.cancelScheduledValues(t);
  g.setValueAtTime(Math.max(g.value, FLOOR), t);
  g.exponentialRampToValueAtTime(on ? AMBIENT_LEVEL : FLOOR, t + FADE);
}

// ---------- public API ----------
function unlock() {
  try {
    if (!ensure()) return;
    if (!muted && ctx.state !== 'running') ctx.resume().catch(() => {});
    if (wantAmbient && !muted && !amb) {
      startAmbient();
      fadeAmbient(true);
    }
  } catch { /* never throw */ }
}

function ambient(on) {
  try {
    wantAmbient = !!on;
    if (!ctx) return; // starts on unlock()
    if (wantAmbient) {
      if (muted) return;
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      startAmbient();
      fadeAmbient(true);
    } else {
      fadeAmbient(false);
      stopAmbient();
    }
  } catch { /* never throw */ }
}

function sfx(name) {
  try {
    if (muted || !SFX[name]) return;
    if (!ctx && !hasGesture()) return; // avoid autoplay warnings before any gesture
    if (!ensure()) return;
    if (name === 'type') {
      const ms = performance.now();
      if (ms - lastType < TYPE_GAP_MS) return;
      lastType = ms;
    }
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {});
      if (name === 'type') return; // ticks are not worth queueing
    }
    SFX[name](now() + 0.01);
  } catch { /* never throw */ }
}

function setMuted(v) {
  try {
    muted = !!v;
    writeMuted(muted);
    if (!ctx) return;
    clearTimeout(suspendTimer);
    const g = bus.master.gain;
    const t = now();
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(g.value, FLOOR), t);
    if (muted) {
      g.exponentialRampToValueAtTime(FLOOR, t + 0.15);
      stopAmbient(true);
      bus.amb.gain.setTargetAtTime(FLOOR, t, 0.05);
      suspendTimer = setTimeout(() => { if (muted) ctx.suspend().catch(() => {}); }, 250);
    } else {
      ctx.resume().catch(() => {});
      g.exponentialRampToValueAtTime(MASTER, t + 0.15);
      if (wantAmbient) { startAmbient(); fadeAmbient(true); }
    }
  } catch { /* never throw */ }
}

export const sound = {
  unlock,
  ambient,
  sfx,
  setMuted,
  isMuted: () => muted,
  toggleMuted: () => { setMuted(!muted); return muted; },
  // For tests and debugging only.
  _debug: () => ({ state: ctx?.state ?? 'none', created: stats.created, live: stats.live, ambient: !!amb, muted }),
};
export default sound;
