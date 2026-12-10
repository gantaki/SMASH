// Procedural sound synth for the musical cues: an overdriven power-chord "band" for the round start and win, soft
// tones for the countdown and the loss, a body thump for the knockout, a quick rising chime for a full energy bar, two small bells for a shard picked up, a muted two-note "nope" for a refused press, the counter's held glass hum and its crack when it is broken. AI generators are poor at tonal stingers, so
// these are rendered from code: deterministic, license-free, easy to retune.
//
// Usage: node tools/sfx/synth.mjs [id ...]      (no ids = all)
// Writes stereo WAV to a temp dir, then ffmpeg encodes assets/sfx/<id>.mp3 (stereo 44.1 kHz, 128 kbps).

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SR = 44100;
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../assets/sfx");

// ---------- tiny DSP kit ----------

/** Deterministic noise (xorshift), so a re-render gives the same file. */
function noiseGen(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

class Buf {
  constructor(seconds) {
    this.n = Math.ceil(seconds * SR);
    this.l = new Float32Array(this.n);
    this.r = new Float32Array(this.n);
  }
  /** Adds a mono signal at time t (s) with gain and pan (-1..1, equal power). */
  add(sig, t, gain = 1, pan = 0) {
    const o = Math.round(t * SR);
    const a = ((pan + 1) * Math.PI) / 4;
    const gl = Math.cos(a) * gain * Math.SQRT2;
    const gr = Math.sin(a) * gain * Math.SQRT2;
    for (let i = 0; i < sig.length && o + i < this.n; i++) {
      this.l[o + i] += sig[i] * gl;
      this.r[o + i] += sig[i] * gr;
    }
  }
}

/** Envelope: attack (linear), then exponential decay with time constant `decay`, optional hold before decay. */
function env(len, { attack = 0.003, hold = 0, decay = 0.2, release = 0.02 } = {}) {
  const n = Math.ceil(len * SR);
  const e = new Float32Array(n);
  const rel = Math.ceil(release * SR);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let v = t < attack ? t / attack : t < attack + hold ? 1 : Math.exp(-(t - attack - hold) / decay);
    if (i > n - rel) v *= (n - i) / rel;
    e[i] = v;
  }
  return e;
}

/**
 * Additive tone: partials as [ratio, amp]. `glide` bends pitch from f*glide to f over glideTime.
 * Partials above 12 kHz are dropped (no aliasing).
 */
function tone(f, len, partials, { glide = 1, glideTime = 0.05, vibrato = 0, vibRate = 5.5 } = {}) {
  const n = Math.ceil(len * SR);
  const out = new Float32Array(n);
  const phases = partials.map(() => 0);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const g = t < glideTime ? glide + (1 - glide) * (t / glideTime) : 1;
    const fv = f * g * (1 + vibrato * Math.sin(2 * Math.PI * vibRate * t));
    let s = 0;
    for (let k = 0; k < partials.length; k++) {
      const [ratio, amp] = partials[k];
      const fk = fv * ratio;
      if (fk > 12000) continue;
      phases[k] += (2 * Math.PI * fk) / SR;
      s += Math.sin(phases[k]) * amp;
    }
    out[i] = s;
  }
  return out;
}

/** Pitch sweep sine (kick drums, booms): exponential from f0 to f1 with time constant tc. */
function sweep(f0, f1, tc, len) {
  const n = Math.ceil(len * SR);
  const out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f = f1 + (f0 - f1) * Math.exp(-i / SR / tc);
    ph += (2 * Math.PI * f) / SR;
    out[i] = Math.sin(ph);
  }
  return out;
}

function noise(len, seed) {
  const g = noiseGen(seed);
  return Float32Array.from({ length: Math.ceil(len * SR) }, g);
}

/** RBJ biquad, in place. type: lp | hp | bp. `cutoff` may be a function of time (s) for sweeps. */
function biquad(sig, type, cutoff, q = 0.707) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < sig.length; i++) {
    const fc = Math.min(typeof cutoff === "function" ? cutoff(i / SR) : cutoff, SR * 0.45);
    const w = (2 * Math.PI * fc) / SR;
    const cs = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === "lp") { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
    else if (type === "hp") { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }
    const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
    const x = sig[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    sig[i] = y;
  }
  return sig;
}

const mul = (sig, e) => {
  for (let i = 0; i < sig.length; i++) sig[i] *= i < e.length ? e[i] : 0;
  return sig;
};

/** Soft saturation for weight without hard clipping. */
const drive = (sig, k) => {
  const norm = Math.tanh(k);
  for (let i = 0; i < sig.length; i++) sig[i] = Math.tanh(sig[i] * k) / norm;
  return sig;
};

/** Small stereo room: a handful of decorrelated feedback combs, mixed under the dry signal. */
function room(buf, { mix = 0.18, size = 1, damp = 0.35 } = {}) {
  const combs = [
    [1116, 1139], [1188, 1211], [1277, 1300], [1356, 1379], [1422, 1445], [1491, 1514],
  ];
  const fb = 0.72 + 0.12 * Math.min(size, 1.5) / 1.5;
  const wetL = new Float32Array(buf.n), wetR = new Float32Array(buf.n);
  for (const [dl, dr] of combs) {
    for (const [src, dst, d0] of [[buf.l, wetL, dl], [buf.r, wetR, dr]]) {
      const d = Math.round(d0 * size);
      const line = new Float32Array(d);
      let p = 0, lp = 0;
      for (let i = 0; i < buf.n; i++) {
        const y = line[p];
        lp = y * (1 - damp) + lp * damp;
        line[p] = src[i] + lp * fb;
        p = (p + 1) % d;
        dst[i] += y / combs.length;
      }
    }
  }
  for (let i = 0; i < buf.n; i++) {
    buf.l[i] += wetL[i] * mix;
    buf.r[i] += wetR[i] * mix;
  }
}

// ---------- instruments ----------

const BELL = [[1, 1], [2.0, 0.35], [3.01, 0.18], [4.2, 0.08], [5.4, 0.05]];
const SOFT = [[1, 1], [2, 0.25], [3, 0.1], [4, 0.04]];

function kick(len = 0.5, { f0 = 160, f1 = 45, tc = 0.045, decay = 0.18 } = {}) {
  const s = sweep(f0, f1, tc, len);
  return mul(drive(s, 1.6), env(len, { attack: 0.001, decay, release: 0.05 }));
}

function hit(len, seed, { lp = 3000, hp = 120, decay = 0.06 } = {}) {
  const s = noise(len, seed);
  biquad(s, "lp", lp);
  biquad(s, "hp", hp);
  return mul(s, env(len, { attack: 0.001, decay, release: 0.02 }));
}

/** Overdriven guitar voice: two slightly detuned saw-like stacks, hard drive, then a cabinet-ish band. */
function guitarVoice(note, len, { mute = false, seed = 1 } = {}) {
  const f = midi(note);
  const saw = Array.from({ length: 24 }, (_, k) => [k + 1, 1 / (k + 1)]);
  const a = tone(f, len, saw, { vibrato: 0.0015, vibRate: 5 });
  const b = tone(f * 1.004, len, saw);
  const out = new Float32Array(a.length);
  const n = noise(len, seed);
  for (let i = 0; i < out.length; i++) out[i] = (a[i] + b[i]) * 0.5 + n[i] * 0.02;
  // Pick attack: a short bright transient before the drive.
  mul(out, env(len, { attack: 0.002, hold: mute ? 0.02 : 0.12, decay: mute ? 0.05 : 0.9, release: 0.04 }));
  drive(out, mute ? 5 : 7);
  biquad(out, "hp", 90);
  biquad(out, "lp", mute ? 1600 : 3600, 0.8);
  biquad(out, "lp", 5200);
  return out;
}

/** Power chord: root, fifth, octave. No third, so it reads as rock, not as a jingle. */
function powerChord(root, len, opts = {}) {
  const parts = [root, root + 7, root + 12].map((n, i) => guitarVoice(n, len, { ...opts, seed: 20 + i + root }));
  const out = new Float32Array(parts[0].length);
  for (const p of parts) for (let i = 0; i < out.length; i++) out[i] += p[i] / 3;
  return drive(out, 1.5);
}

function snare(seed = 5) {
  const len = 0.35;
  const body = mul(tone(190, len, [[1, 1], [1.6, 0.4]]), env(len, { attack: 0.001, decay: 0.05 }));
  const rattle = biquad(noise(len, seed), "bp", 2200, 0.6);
  mul(rattle, env(len, { attack: 0.001, decay: 0.09 }));
  for (let i = 0; i < body.length; i++) body[i] = body[i] * 0.6 + rattle[i] * 1.6;
  return body;
}

function crash(len = 1.4, seed = 9) {
  const s2 = noise(len, seed);
  biquad(s2, "hp", 4500);
  biquad(s2, "hp", 4500);
  return mul(s2, env(len, { attack: 0.002, decay: 0.45, release: 0.2 }));
}

/** Guitar on both sides (double-tracked), drums in the middle. */
function band(b, t, root, len, { chordGain = 0.55, mute = false, kickGain = 0.8, snareGain = 0.5, crashGain = 0 } = {}) {
  b.add(powerChord(root, len, { mute }), t, chordGain, -0.55);
  b.add(powerChord(root, len, { mute, seed: 99 }), t + 0.008, chordGain, 0.55);
  if (kickGain) b.add(kick(0.45, { f0: 150, f1: 50, tc: 0.03, decay: 0.12 }), t, kickGain);
  if (snareGain) b.add(snare(), t, snareGain);
  if (crashGain) b.add(crash(), t, crashGain, 0.25);
}

// ---------- the sounds ----------

const SOUNDS = {
  /** One clean, short bell blip per count. Quiet by design: it repeats three times. */
  countdown_tick() {
    const b = new Buf(0.4);
    b.add(mul(tone(midi(81), 0.4, BELL), env(0.4, { attack: 0.002, decay: 0.09 })), 0, 0.55);
    b.add(mul(tone(midi(69), 0.4, SOFT), env(0.4, { attack: 0.002, decay: 0.07 })), 0, 0.35);
    b.add(hit(0.03, 7, { lp: 6000, hp: 2000, decay: 0.006 }), 0, 0.25);
    room(b, { mix: 0.12, size: 0.7 });
    return b;
  },

  /** "Fight!": two palm-muted chugs, then a ringing E power chord with kick, snare and crash. */
  round_start() {
    const b = new Buf(1.6);
    band(b, 0, 40, 0.12, { mute: true, chordGain: 0.45, snareGain: 0, kickGain: 0.7 });
    band(b, 0.11, 40, 0.12, { mute: true, chordGain: 0.45, snareGain: 0, kickGain: 0.7 });
    band(b, 0.24, 40, 1.3, { chordGain: 0.6, kickGain: 0.9, snareGain: 0.6, crashGain: 0.35 });
    room(b, { mix: 0.14, size: 0.9 });
    return b;
  },

  /** Round won: a rising D -> E power-chord hit, the second one ringing out. Rock, not a game-show fanfare. */
  round_win() {
    const b = new Buf(1.9);
    band(b, 0, 38, 0.2, { chordGain: 0.5, kickGain: 0.75, snareGain: 0.45 });
    band(b, 0.2, 38, 0.14, { mute: true, chordGain: 0.4, kickGain: 0.6, snareGain: 0 });
    band(b, 0.36, 40, 1.4, { chordGain: 0.6, kickGain: 0.9, snareGain: 0.6, crashGain: 0.35 });
    room(b, { mix: 0.14, size: 0.9 });
    return b;
  },

  /** Round lost: a soft, slow minor fall (G - Eb - C) over a low tone. Clear, not grating. */
  round_lose() {
    const b = new Buf(1.9);
    const steps = [[67, 0], [63, 0.2], [60, 0.4]];
    steps.forEach(([n, t], i) => {
      const len = i === 2 ? 1.3 : 0.5;
      const s = tone(midi(n), len, SOFT, { glide: 1.015, glideTime: 0.06, vibrato: i === 2 ? 0.004 : 0 });
      biquad(s, "lp", 2400);
      b.add(mul(s, env(len, { attack: 0.01, hold: i === 2 ? 0.15 : 0.05, decay: i === 2 ? 0.5 : 0.18, release: 0.15 })), t, 0.5, (i - 1) * 0.2);
    });
    const low = tone(midi(48), 1.5, SOFT);
    biquad(low, "lp", 900);
    b.add(mul(low, env(1.5, { attack: 0.03, hold: 0.2, decay: 0.5, release: 0.2 })), 0.4, 0.45);
    b.add(kick(0.5, { f0: 90, f1: 40, tc: 0.06, decay: 0.2 }), 0.4, 0.4);
    room(b, { mix: 0.25, size: 1.2 });
    return b;
  },

  /**
   * The energy bar is full: a level-up chime, and a quick one (the fight does not stop for it). An E major arpeggio
   * run up in bells, the top note ringing, a breath of air rising under it. E, like the band's chords.
   */
  energy_full() {
    const b = new Buf(0.8);
    const step = 0.058;
    const notes = [76, 80, 83, 88];
    notes.forEach((n, i) => {
      const last = i === notes.length - 1;
      const len = last ? 0.6 : 0.3;
      const bell = mul(tone(midi(n), len, BELL, { glide: 0.985, glideTime: 0.02 }), env(len, { attack: 0.002, hold: last ? 0.04 : 0, decay: last ? 0.15 : 0.07 }));
      b.add(bell, i * step, last ? 0.6 : 0.42, (i - 1.5) * 0.22);
      // A soft body an octave down, so the run is a chime and not a toy.
      const body = mul(tone(midi(n - 12), len, SOFT), env(len, { attack: 0.004, decay: last ? 0.12 : 0.06 }));
      b.add(body, i * step, 0.22, (1.5 - i) * 0.15);
    });
    // The sparkle on the top note: its octave and fifth, late and quiet.
    const top = notes.length - 1;
    b.add(mul(tone(midi(100), 0.45, [[1, 1], [2, 0.2]]), env(0.45, { attack: 0.004, decay: 0.11 })), top * step + 0.03, 0.16, 0.35);
    b.add(mul(tone(midi(95), 0.45, [[1, 1], [2, 0.2]]), env(0.45, { attack: 0.004, decay: 0.1 })), top * step + 0.06, 0.12, -0.35);
    // Air rising into the top note.
    const air = biquad(noise(0.32, 31), "bp", (t) => 1200 + 9000 * (t / 0.32) ** 2, 1.4);
    b.add(mul(air, env(0.32, { attack: 0.2, decay: 0.05, release: 0.06 })), 0, 0.2);
    room(b, { mix: 0.13, size: 0.7 });
    return b;
  },

  /**
   * A shard picked up: two quick bells a fifth apart, the second ringing a little. Small and bright, far below the
   * full-bar chime it is related to (the same E major), so a pickup is heard and does not announce anything.
   */
  shard_take() {
    const b = new Buf(0.5);
    [
      [88, 0, 0.2, 0.05, 0.4],
      [95, 0.07, 0.4, 0.11, 0.5],
    ].forEach(([n, at, len, decay, gain], i) => {
      b.add(mul(tone(midi(n), len, BELL, { glide: 0.99, glideTime: 0.015 }), env(len, { attack: 0.002, decay })), at, gain, i ? 0.2 : -0.2);
      b.add(mul(tone(midi(n - 12), len, SOFT), env(len, { attack: 0.004, decay: decay * 0.8 })), at, 0.16);
    });
    room(b, { mix: 0.1, size: 0.5 });
    return b;
  },

  /**
   * A press refused (a button on cooldown, a short bar, a stun): a muted "nope" of two low notes falling a fourth,
   * dull and short, so mashing a button that is not ready is heard without being louder than the fight.
   */
  denied() {
    const b = new Buf(0.3);
    [
      [57, 0, 0.08],
      [52, 0.07, 0.13],
    ].forEach(([n, at, len], i) => {
      const t = tone(midi(n), len, [[1, 1], [2, 0.4], [3, 0.22], [5, 0.08]], { glide: 0.97, glideTime: 0.04 });
      biquad(t, "lp", 1500);
      b.add(mul(t, env(len, { attack: 0.003, decay: i ? 0.06 : 0.035 })), at, 0.55);
    });
    room(b, { mix: 0.05, size: 0.3 });
    return b;
  },

  /**
   * A counter raised: the one sound every counter makes while it is up, so both sides hear "a counter" at once
   * (docs/MECHANICS.md "Counters and stances"). A struck glass bell, then a held hum in the same A, with a breath of
   * air over it, as long as the longest counter (1.2 s): the game fades it out the moment the stance ends.
   */
  counter_stance() {
    const len = 1.3;
    const b = new Buf(len);
    // The strike: a bright bell, its octave below as a body.
    b.add(mul(tone(midi(81), 0.5, BELL, { glide: 1.02, glideTime: 0.015 }), env(0.5, { attack: 0.002, decay: 0.12 })), 0, 0.45);
    b.add(mul(tone(midi(69), 0.5, SOFT), env(0.5, { attack: 0.003, decay: 0.1 })), 0, 0.25);
    // The hum: A and E, each a hair apart on the two sides so it beats slowly and evenly; it swells in, then holds.
    const hold = { attack: 0.12, hold: 1.0, decay: 0.3, release: 0.12 };
    [[57, -0.3, 1.0], [57.07, 0.3, 1.0], [64, -0.15, 0.55], [64.06, 0.15, 0.55], [69, 0, 0.3]].forEach(([n, pan, g]) => {
      const t = tone(midi(n), len, [[1, 1], [2, 0.3], [3, 0.12]], { vibrato: 0.002, vibRate: 4.2 });
      biquad(t, "lp", 2600);
      b.add(mul(t, env(len, hold)), 0.02, 0.13 * g, pan);
    });
    // Air held over it, like breath across the rim of a glass.
    const air = biquad(noise(len, 41), "bp", 3400, 2.2);
    b.add(mul(air, env(len, { attack: 0.2, hold: 0.9, decay: 0.3, release: 0.12 })), 0, 0.045);
    room(b, { mix: 0.16, size: 0.8 });
    return b;
  },

  /**
   * A counter broken through (a directed shove): the same glass, cracked. A sharp crack and a scatter of grit, the
   * bell's A falling away a tritone, a dull knock under it. The sound of the stance failing, in the stance's own key.
   */
  counter_break() {
    const b = new Buf(0.7);
    b.add(hit(0.05, 51, { lp: 12000, hp: 2500, decay: 0.008 }), 0, 0.55);
    b.add(hit(0.35, 52, { lp: 9000, hp: 3500, decay: 0.07 }), 0.01, 0.3);
    const fall = tone(midi(81), 0.5, BELL, { glide: 1, glideTime: 0.01 });
    // The pitch falls a tritone over the ring: drawn as a second tone below, crossfaded in.
    b.add(mul(fall, env(0.5, { attack: 0.002, decay: 0.05 })), 0, 0.35);
    b.add(mul(tone(midi(75), 0.5, BELL, { glide: 1.06, glideTime: 0.12 }), env(0.5, { attack: 0.03, decay: 0.12 })), 0.03, 0.3);
    b.add(kick(0.3, { f0: 180, f1: 70, tc: 0.03, decay: 0.08 }), 0, 0.4);
    room(b, { mix: 0.14, size: 0.7 });
    return b;
  },

  /** Knockout: heavy body thump, a crunch, and a falling tone. Reads well slowed down in a death's slow motion. */
  death() {
    const b = new Buf(1.1);
    b.add(kick(0.8, { f0: 140, f1: 38, tc: 0.07, decay: 0.28 }), 0, 0.95);
    b.add(hit(0.35, 11, { lp: 2600, hp: 150, decay: 0.07 }), 0, 0.55);
    b.add(hit(0.08, 12, { lp: 8000, hp: 1500, decay: 0.012 }), 0, 0.3);
    const fall = sweep(520, 140, 0.25, 0.9);
    biquad(fall, "lp", 1800);
    b.add(mul(fall, env(0.9, { attack: 0.01, hold: 0.05, decay: 0.25, release: 0.1 })), 0.03, 0.22);
    room(b, { mix: 0.2, size: 1 });
    return b;
  },
};

// ---------- output ----------

function normalize(b, peakDb) {
  let peak = 0;
  for (let i = 0; i < b.n; i++) peak = Math.max(peak, Math.abs(b.l[i]), Math.abs(b.r[i]));
  const g = peak > 0 ? 10 ** (peakDb / 20) / peak : 1;
  for (let i = 0; i < b.n; i++) { b.l[i] *= g; b.r[i] *= g; }
}

function trimTail(b, db = -60) {
  const th = 10 ** (db / 20);
  let end = b.n;
  while (end > 1 && Math.abs(b.l[end - 1]) < th && Math.abs(b.r[end - 1]) < th) end--;
  const fade = Math.min(end, Math.round(0.03 * SR));
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    b.l[end - 1 - i] *= k;
    b.r[end - 1 - i] *= k;
  }
  return end;
}

function wav(b, n) {
  const data = Buffer.alloc(44 + n * 4);
  data.write("RIFF", 0); data.writeUInt32LE(36 + n * 4, 4); data.write("WAVE", 8);
  data.write("fmt ", 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b.l[i])) * 32767), 44 + i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b.r[i])) * 32767), 46 + i * 4);
  }
  return data;
}

const ids = process.argv.slice(2);
const todo = ids.length ? ids : Object.keys(SOUNDS);
const tmp = mkdtempSync(join(tmpdir(), "smash-sfx-"));
for (const id of todo) {
  const make = SOUNDS[id];
  if (!make) throw new Error(`unknown synth sound: ${id}`);
  const b = make();
  normalize(b, -1.5);
  const n = trimTail(b);
  const w = join(tmp, `${id}.wav`);
  writeFileSync(w, wav(b, n));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", w, "-ac", "2", "-ar", String(SR), "-b:a", "128k", join(OUT_DIR, `${id}.mp3`)]);
  console.log(`${id}: ${(n / SR).toFixed(2)} s`);
}
rmSync(tmp, { recursive: true, force: true });
