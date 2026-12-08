// What every effect of Trill's is made of (the approved previews tools/vfx-preview/kits/trill.js and trill_kit.js):
// the instanced quads by palette (glows, rings of sound, the signs of his music and their halos, sparks, accents) and
// what lives a moment: signs let go, rings, flashes, a strike's burst of magic, the band of the stave round a body,
// rings of sound on the floor and on a wall, the stave bent into a ring, haste on the legs. Shots and wind-ups put their
// quads in before frame(), which steps the rest, draws the frame's quads and starts the next frame's lists.
// Everything here is made once, when the module is built (and warmed before the fight): a pool of discs, bands,
// columns, shells and wings, each shown while in use. Nothing is made, compiled or uploaded on a cast
// (docs/PERFORMANCE.md §1–§2). Everything fades out softly (`tail`), never cut at the end of its life.

import * as THREE from "three";
import { onField, type Unit } from "@smash/sim";
import { TAU, rand, type RGB } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { EmitOptions } from "../../Particles.ts";
import {
  GLYPH,
  HASTE,
  HASTE_BAND,
  LENTO,
  OWN,
  PALS,
  Quads,
  RGBS,
  RING_PALS,
  ROSIN,
  SHOT_Y,
  TEMPO,
  Wings,
  band,
  pillar,
  shell,
  soundDisc,
  staveDisc,
  wavyDisc,
  type Band,
  type Disc,
  type Glyph,
  type PalKey,
  type RingKey,
  type Volume,
} from "./parts.ts";

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** The hand his buttons are played from: to his right and in front (m), at this height. */
export const HAND = { side: 0.35, fwd: 0.5, y: 1.3 };
/** His hand, standing at (x, z) facing (dx, dz). */
export const handAt = (x: number, z: number, dx: number, dz: number, out = V()): THREE.Vector3 => out.set(x - dz * HAND.side + dx * HAND.fwd, HAND.y, z + dx * HAND.side + dz * HAND.fwd);
/** A body's chest at (x, z). */
export const chestAt = (x: number, z: number, out = V()): THREE.Vector3 => out.set(x, SHOT_Y, z);
export const UP = V(0, 1, 0);

export const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
export const easeOut3 = (k: number): number => 1 - (1 - clamp01(k)) ** 3;
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** 1 until `from`, then easing out to 0 at 1: how everything here fades (no linear cut at the end of a life). */
export const tail = (k: number, from = 0.5): number => {
  const x = clamp01((k - from) / (1 - from));
  return 1 - x * x * (3 - 2 * x);
};
/** A point on an arc from a to b, `h` m high over its middle. */
export const arc = (a: THREE.Vector3, b: THREE.Vector3, k: number, h: number, out = V()): THREE.Vector3 => out.copy(a).lerp(b, k).setY(lerp(a.y, b.y, k) + 4 * h * k * (1 - k));

/** Particle colour pairs: his lilac, lento's slate, tempo's violet. */
export const MOTES: Record<"lilac" | "slate" | "tempo", { col: RGB; col2: RGB }> = {
  lilac: { col: RGBS.lilac, col2: RGBS.main },
  slate: { col: RGBS.lentoHot, col2: RGBS.lento },
  tempo: { col: RGBS.tempoHot, col2: RGBS.tempo },
};

/** The most of each part drawn in one frame (two of him on the field; the ultimate's river of notes the most). */
const MAX = { glows: 160, dots: 320, rings: 64, notes: 240, sparks: 128, chevs: 32 };
/**
 * Pools made once: discs on the floor and on walls, staves in each palette (and their size, m: the largest radius any
 * effect draws in that palette, with room for its glow), bands, columns, shells, wings, sound waves. More at once than
 * this and the newest is not drawn.
 */
const POOL = { floors: 10, walls: 3, bands: 4, hasteBands: 4, pillars: 2, shells: 4, wings: 3, wavy: 2 };
const STAVES: Record<RingKey, { n: number; size: number }> = {
  own: { n: 4, size: 3.8 },
  haste: { n: 6, size: 1.8 },
  tempo: { n: 6, size: 4.4 },
  lento: { n: 6, size: 2.6 },
};

/** A sign let go (`loosen`): see its options. */
interface Loose {
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  g: number;
  drag: number;
  spin: number;
  cell: number;
  rot: number;
  sway: number;
  floor: boolean;
  alpha: number;
  pal: PalKey;
  ph: number;
  hold: number;
  flash: number;
}
export interface LooseOpts {
  /** Falling (negative: rising), m/s². */
  g?: number;
  drag?: number;
  /** Turn on the screen, rad/s. */
  spin?: number;
  /** Which sign (GLYPH); an eighth or a pair at random by default. */
  cell?: Glyph;
  rot?: number;
  /** Sideways sway (m). */
  sway?: number;
  /** Bounces on the floor. */
  floor?: boolean;
  delay?: number;
  alpha?: number;
  pal?: PalKey;
  /** Held still this long first (time stopped on a body's buttons), then it moves. */
  hold?: number;
  /** How hot it flashes as it appears. */
  flash?: number;
}
interface Ring {
  p: THREE.Vector3;
  r0: number;
  r1: number;
  life: number;
  age: number;
  w: number;
  a: number;
  hot: number;
  pal: RingKey;
  ease: (k: number) => number;
}
export interface RingOpts {
  w?: number;
  a?: number;
  hot?: number;
  pal?: RingKey;
  delay?: number;
  /** How its radius goes from r0 to r1 (an ease of 0..1); easing out by default. */
  ease?: (k: number) => number;
}
interface Pop {
  p: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  hot: number;
  a: number;
  set: Quads;
}
export interface PopOpts {
  hot?: number;
  a?: number;
  /** In ivory (a strike's flash, a hot heart) rather than in the palette. */
  rosin?: boolean;
  pal?: PalKey;
  delay?: number;
}
interface Spark {
  p: THREE.Vector3;
  v: THREE.Vector3;
  len: number;
  w: number;
  life: number;
  age: number;
  heat: number;
}
/** Something that lives `life` s, drawn each frame by `f` (k 0..1, age, dt); `done` when it ends or is cleared. */
interface Live {
  life: number;
  age: number;
  f: (k: number, age: number, dt: number) => void;
  done?: () => void;
}
/** A band of the stave sliding along a body, and the motes along its sides: `up` tempo (a friend), else lento (an enemy). */
interface OnBody {
  unit: number;
  up: boolean;
  band: Band | null;
  age: number;
  life: number;
  acc: number;
  scale: number;
}
export interface FloorOpts {
  r0?: number;
  r1?: number;
  n?: number;
  gap?: number;
  w?: number;
  dur?: number;
  a?: number;
  /** Closing in from r1 to r0. */
  inward?: boolean;
  /** 0 a shock (sharp front), 1 a hum (soft both sides). */
  soft?: number;
  /** Height above the floor (m): a ring rising up a column. */
  y?: number;
}
export interface StaveOpts {
  x?: number;
  z?: number;
  y?: number;
  r: number;
  gap?: number;
  n?: number;
  w?: number;
  sweep?: number;
  rot?: number;
  a?: number;
  fill?: number;
  lead?: number;
}

/** How long a band slides (s); how long and how fast motes stream along the body (s, a second). */
const BODY = { life: 0.7, motes: 0.5, rate: 70 };
/** A band's way along a body (m above the floor): down an enemy, up a friend. */
const SLIDE = { down: [1.75, 0.3], up: [0.35, 1.85] } as const;
/** The size of a disc a ring of sound on the floor is drawn on, beyond the ring (m), and its dark pass. */
const FLOOR = { pad: 0.4, under: 0.16 };
/** A print on a wall: its half-size (m), its dark pass. */
const WALL = { r: 1.5, under: 0.2 };
/** Haste on a body (the owner's take 1, «Кольца»): two rings at its hips, one running out on the floor, a band rushing up its legs. */
const HASTE_FX = { hips: [0.62, 0.32], floor: { r0: 0.35, r1: 1.15, life: 0.45, w: 0.08, a: 1.3 }, band: { life: 0.45, y0: 0.12, rise: 0.62 } };

const _a = V();

/** A thing's place in its pool: in use or free. */
export interface Pooled<T> {
  o: T;
  busy: boolean;
}
const pool = <T>(n: number, make: () => T): Pooled<T>[] => Array.from({ length: n }, () => ({ o: make(), busy: false }));
/** A free one from the pool, marked in use (null when all are). */
export function takeFrom<T>(p: Pooled<T>[]): Pooled<T> | null {
  const x = p.find((q) => !q.busy) ?? null;
  if (x) x.busy = true;
  return x;
}

export class Engine {
  readonly glow: Record<PalKey, Quads>;
  readonly rosin: Quads;
  /** Small round glows by the hundred (the wings' trails). */
  readonly dots: Quads;
  readonly rings: Record<RingKey, Quads>;
  readonly notes: Record<PalKey, Quads>;
  readonly halos: Record<PalKey, Quads>;
  readonly sparkSet: Quads;
  /** Lento's streaks: shards of a weight coming off, a column of its light. */
  readonly stl: Quads;
  /** Accents (›) lying flat. */
  readonly chev: Quads;
  private readonly sets: readonly Quads[];
  private readonly bands: Record<"lento" | "tempo", Band[]>;
  private readonly hasteBands: Pooled<Band>[];
  private readonly floors: Pooled<Disc>[];
  private readonly walls: Pooled<{ g: THREE.Group; d: Disc }>[];
  private readonly staves: Record<RingKey, Pooled<Disc>[]>;
  readonly wavies: Pooled<Disc>[];
  readonly pillars: Pooled<Volume>[];
  readonly shells: Pooled<Volume>[];
  readonly wings: Pooled<Wings>[];
  private readonly loose: Loose[] = [];
  private readonly ringList: Ring[] = [];
  private readonly pops: Pop[] = [];
  private readonly sparks: Spark[] = [];
  private readonly lives: Live[] = [];
  private readonly bodies: OnBody[] = [];
  /** This frame's context (set by frame()): what the lives and bodies read where units are. */
  private ctx: FxCtx | null = null;

  constructor(readonly kit: Kit) {
    const glow = (p: typeof OWN, gain: number, order = 6, max = MAX.glows): Quads => new Quads(kit, "glow", max, p, { gain, order });
    this.glow = { own: glow(OWN, 1.5), lento: glow(LENTO, 1.9), tempo: glow(TEMPO, 1.6) };
    this.rosin = glow(ROSIN, 1.6, 7);
    this.dots = glow(OWN, 1.3, 6, MAX.dots);
    const ring = (k: RingKey): Quads => new Quads(kit, "ring", MAX.rings, RING_PALS[k], { gain: k === "own" ? 1.25 : 1, order: 5, solid: k !== "own" });
    this.rings = { own: ring("own"), lento: ring("lento"), tempo: ring("tempo"), haste: ring("haste") };
    // His own signs are drawn as painted; a status's take its colours, their halos in normal blend.
    const note = (k: PalKey): Quads => new Quads(kit, "note", MAX.notes, PALS[k], { order: 9, remap: k !== "own" });
    const halo = (k: PalKey): Quads => new Quads(kit, "noteGlow", MAX.notes, PALS[k], { gain: k === "own" ? 1.25 : 1, order: 8, solid: k !== "own" });
    this.notes = { own: note("own"), lento: note("lento"), tempo: note("tempo") };
    this.halos = { own: halo("own"), lento: halo("lento"), tempo: halo("tempo") };
    this.sparkSet = new Quads(kit, "streak", MAX.sparks, OWN, { gain: 1.6, order: 4 });
    this.stl = new Quads(kit, "streak", MAX.sparks, LENTO, { gain: 1.1, order: 4 });
    this.chev = new Quads(kit, "chev", MAX.chevs, OWN, { gain: 1.15, order: 8 });
    this.sets = [...Object.values(this.glow), this.rosin, this.dots, ...Object.values(this.rings), ...Object.values(this.notes), ...Object.values(this.halos), this.sparkSet, this.stl, this.chev];
    this.bands = {
      lento: Array.from({ length: POOL.bands }, () => band(kit, LENTO)),
      tempo: Array.from({ length: POOL.bands }, () => band(kit, TEMPO)),
    };
    this.hasteBands = pool(POOL.hasteBands, () => band(kit, HASTE, HASTE_BAND));
    this.floors = pool(POOL.floors, () => soundDisc(kit, FLOOR.under));
    this.walls = pool(POOL.walls, () => {
      // Stood up against the wall: the disc's local xz faces along the group's +z.
      const d = soundDisc(kit, WALL.under);
      const g = new THREE.Group();
      kit.group.remove(d.group);
      d.group.visible = true;
      d.group.rotation.x = Math.PI / 2;
      d.group.scale.setScalar(WALL.r);
      g.add(d.group);
      g.visible = false;
      kit.group.add(g);
      return { g, d };
    });
    this.staves = {
      own: pool(STAVES.own.n, () => staveDisc(kit, OWN, false)),
      haste: pool(STAVES.haste.n, () => staveDisc(kit, HASTE, true)),
      tempo: pool(STAVES.tempo.n, () => staveDisc(kit, TEMPO, true)),
      lento: pool(STAVES.lento.n, () => staveDisc(kit, LENTO, true)),
    };
    this.wavies = pool(POOL.wavy, () => wavyDisc(kit));
    this.pillars = pool(POOL.pillars, () => pillar(kit));
    this.shells = pool(POOL.shells, () => shell(kit));
    this.wings = pool(POOL.wings, () => new Wings(kit));
  }

  // ---------- where things are ----------

  /** Where unit `id` is drawn this frame, when it is on the field and the fog does not hide it. */
  at(id: number, out = V()): THREE.Vector3 | null {
    const c = this.ctx;
    const u = c?.state.units.find((x) => x.id === id);
    if (!c || !u || !onField(u) || c.hidden.has(id)) return null;
    const p = c.pos(u);
    return out.set(p.x, 0, p.z);
  }

  // ---------- this frame's quads ----------

  /** A sign facing the camera, its halo behind it: centre, size (m), alpha, flash to hot, turn, which sign. */
  note(p: THREE.Vector3, size: number, a = 1, flash = 0, rot = 0, cell = 0, pal: PalKey = "own"): void {
    this.halos[pal].bb(p, size * 1.9, a * 0.85, flash, rot, cell + 1);
    this.notes[pal].bb(p, size, a, flash, rot, cell + 1);
  }

  // ---------- what lives a moment ----------

  /** Something drawn every frame for `life` s by `f(k, age, dt)`, after `delay`; `done` when it ends or is cleared. */
  live(life: number, f: (k: number, age: number, dt: number) => void, delay = 0, done?: () => void): void {
    this.lives.push({ life, age: -delay, f, done });
  }

  /** Particles at a steady rate (a second, not a frame), for `life` s: the same on any screen's frame rate. */
  stream(life: number, rate: number, emit: (k: number) => void, delay = 0): void {
    let acc = 0;
    this.live(
      life,
      (k, _age, dt) => {
        acc += rate * dt;
        while (acc >= 1) {
          acc -= 1;
          emit(k);
        }
      },
      delay,
    );
  }

  /** A sign let go at p: drifting with v, slowed by drag, falling with g, turning; it shrinks a little and fades out softly. */
  loosen(p: THREE.Vector3, v: THREE.Vector3, size: number, life: number, o: LooseOpts = {}): void {
    this.loose.push({
      p: p.clone(),
      v,
      size,
      life,
      age: -(o.delay ?? 0),
      g: o.g ?? -0.5,
      drag: o.drag ?? 3,
      spin: o.spin ?? rand(-2.5, 2.5),
      cell: o.cell ?? (Math.random() < 0.5 ? GLYPH.eighth : GLYPH.pair),
      rot: o.rot ?? rand(-0.4, 0.4),
      sway: o.sway ?? 0,
      floor: !!o.floor,
      alpha: o.alpha ?? 1,
      pal: o.pal ?? "own",
      ph: rand(0, TAU),
      hold: o.hold ?? 0,
      flash: o.flash ?? 0.6,
    });
  }

  /** A ring of sound in the air, facing the camera: from r0 to r1 (m) in `life` s, its line `w` m wide (a thin core in a soft glow). */
  ring(p: THREE.Vector3, r0: number, r1: number, life: number, o: RingOpts = {}): void {
    this.ringList.push({
      p: p.clone(),
      r0,
      r1,
      life,
      age: -(o.delay ?? 0),
      w: (o.w ?? 0.05) * 0.5 * rand(0.8, 1.2),
      a: (o.a ?? 0.9) * 0.62,
      hot: o.hot ?? 0.2,
      pal: o.pal ?? "own",
      ease: o.ease ?? easeOut,
    });
  }

  /** A glow that blooms and goes. */
  pop(p: THREE.Vector3, size: number, life: number, o: PopOpts = {}): void {
    this.pops.push({ p: p.clone(), size, life, age: -(o.delay ?? 0), hot: o.hot ?? 1, a: o.a ?? 1, set: o.rosin ? this.rosin : this.glow[o.pal ?? "own"] });
  }

  /** Motes of the particle cloud, always in a colour asked for (no small rosin specks: they read as yellow sparks). */
  motes(p: THREE.Vector3, o: EmitOptions): void {
    this.kit.particles.emit(p.x, p.y, p.z, { size: 0.14, life: 0.35, drag: 3, ...o });
  }

  /** A small burst of magic, `s` its scale, thrown toward `away`: quick lilac sparks streaking out that slow and fade, a spray of the cloud. No smoke. */
  blast(p: THREE.Vector3, s = 1, away: THREE.Vector3 | null = null): void {
    for (let i = 0; i < Math.round(9 * s); i++) {
      const v = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 9) * s);
      if (away) v.addScaledVector(away, rand(1, 3));
      this.sparks.push({ p: p.clone(), v, len: rand(0.22, 0.36) * s, w: 0.12 * s, life: rand(0.32, 0.48), age: 0, heat: rand(0.2, 0.5) });
    }
    this.motes(p, { n: Math.round(10 * s), spd: 7 * s, vy: 0.6, up: 0.5, ...MOTES.lilac, size: 0.13, life: 0.5, drag: 5 });
  }

  /**
   * Along a body, the time moved on its buttons, in the status's colour: a band of the stave sliding down an enemy
   * (lento: its cooldowns weighed down) or up a friend (tempo: hurried along), with motes sinking or rising. `life`:
   * how long the band takes (longer for a heavier lento).
   */
  body(unit: Unit, up: boolean, life = BODY.life): void {
    // Only a champion's buttons are moved (a companion has none), and the band's way is a champion's height.
    if (unit.kind !== "champion") return;
    const free = this.bands[up ? "tempo" : "lento"].find((b) => !b.visible) ?? null;
    if (free) free.visible = true;
    this.bodies.push({ unit: unit.id, up, band: free, age: 0, life, acc: 0, scale: unit.radius / 0.7 });
  }

  /** Rings of sound running out (or closing in) over the floor at (x, z). */
  floor(x: number, z: number, o: FloorOpts = {}): void {
    const r0 = o.r0 ?? 0.3;
    const r1 = o.r1 ?? 1.5;
    const n = o.n ?? 1;
    const gap = o.gap ?? 0.3;
    const w = (o.w ?? 0.09) * 0.55 * rand(0.8, 1.2);
    const a = (o.a ?? 1.2) * 0.62 * rand(0.85, 1.1);
    const dur = o.dur ?? 0.45;
    const inward = !!o.inward;
    const x0 = takeFrom(this.floors);
    if (!x0) return;
    const d = x0.o;
    const S = Math.max(r0, r1) + (inward ? gap * n : 0) + FLOOR.pad;
    const u = d.u;
    u.uN!.value = n;
    u.uGap!.value = (inward ? -gap : gap) / S;
    u.uW!.value = w / S;
    u.uRot!.value = rand(0, 9);
    u.uSoft!.value = o.soft ?? 0;
    u.uRA!.value = 1;
    d.group.position.set(x, o.y ?? 0.05, z);
    d.group.scale.setScalar(S);
    const step = (k: number): void => {
      const q = easeOut(k);
      u.uK!.value = (inward ? r1 + (r0 - r1) * q : r0 + (r1 - r0) * q) / S;
      u.uA!.value = a * (k < 0.1 ? k / 0.1 : (1 - (k - 0.1) / 0.9) ** 1.2);
    };
    step(0);
    d.group.visible = true;
    this.live(dur, step, 0, () => {
      d.group.visible = false;
      x0.busy = false;
    });
  }

  /** On a wall's face at p (n its outward normal): a soft ring of sound that runs out in `grow` s and goes. No stave printed. */
  onWall(p: THREE.Vector3, n: THREE.Vector3, o: { r0: number; r1: number; rings: number; gap: number; w: number; life: number; grow: number; a: number }): void {
    const x = takeFrom(this.walls);
    if (!x) return;
    const { g, d } = x.o;
    const S = WALL.r;
    const u = d.u;
    u.uN!.value = o.rings;
    u.uGap!.value = o.gap / S;
    u.uW!.value = o.w / S;
    u.uRot!.value = rand(0, 9);
    u.uSoft!.value = 0;
    g.position.copy(p).addScaledVector(n, 0.03);
    g.rotation.y = Math.atan2(n.x, n.z);
    const step = (k: number): void => {
      const kr = Math.min(1, (k * o.life) / o.grow);
      u.uK!.value = (o.r0 + (o.r1 - o.r0) * easeOut(kr)) / S;
      u.uRA!.value = (1 - kr) ** 0.8;
      u.uA!.value = o.a * (k < 0.08 ? k / 0.08 : tail(k, 0.08) ** 1.2);
    };
    step(0);
    g.visible = true;
    this.live(o.life, step, 0, () => {
      g.visible = false;
      x.busy = false;
    });
  }

  /** A stave bent into a ring in palette `key` (his own additive with its dark pass, a status's solid), taken from its pool. */
  stave(key: RingKey): Pooled<Disc> | null {
    return takeFrom(this.staves[key]);
  }

  /** Gives a stave back: hidden, free. */
  giveStave(x: Pooled<Disc> | null): void {
    if (!x) return;
    x.o.group.visible = false;
    x.busy = false;
  }

  /** Draws a stave of palette `key` (metres; its disc is that palette's size). Hidden at no alpha. */
  setStave(x: Pooled<Disc>, key: RingKey, o: StaveOpts): void {
    const S = STAVES[key].size;
    const d = x.o;
    const u = d.u;
    const solid = key !== "own";
    if (o.x !== undefined && o.z !== undefined) d.group.position.set(o.x, o.y ?? (solid ? 0.045 : 0.05), o.z);
    d.group.scale.setScalar(S);
    u.uR!.value = o.r / S;
    u.uGap!.value = (o.gap ?? 0.09) / S;
    u.uN!.value = o.n ?? 5;
    u.uW!.value = ((o.w ?? 0.022) * 0.8) / S;
    u.uSweep!.value = o.sweep ?? 1;
    u.uRot!.value = o.rot ?? 0;
    u.uA!.value = (o.a ?? 1) * 0.72;
    u.uFill!.value = o.fill ?? 0;
    u.uLead!.value = o.lead ?? 1;
    d.group.visible = (o.a ?? 1) > 0.004;
  }

  /** A stave in palette `key` that lives `life` s, drawn by `f(k)` (its options for that moment), after `delay`. */
  staveFor(key: RingKey, life: number, f: (k: number) => StaveOpts, delay = 0): void {
    let x: Pooled<Disc> | null = null;
    this.live(
      life,
      (k) => {
        x ??= this.stave(key);
        if (x) this.setStave(x, key, f(k));
      },
      delay,
      () => this.giveStave(x),
    );
  }

  /** A ring of haste in the air (solid, its lime), facing the camera: `at` gives its centre each frame (null: not drawn). */
  private hring(at: () => THREE.Vector3 | null, y: number, r0: number, r1: number, life: number, w: number, a: number, delay: number): void {
    const wid = w * 0.5 * rand(0.8, 1.2);
    const al = a * 0.62;
    this.live(
      life,
      (k) => {
        const p = at();
        if (!p) return;
        p.y = y;
        const r = r0 + (r1 - r0) * easeOut(k);
        this.rings.haste.bb(p, (r * 2) / 0.86, al * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), 0, 0, wid / r);
      },
      delay,
    );
  }

  /**
   * Haste on a body (its lime, solid, the owner's take «Кольца»), following it: two rings at its hips, one running out
   * on the floor, a band of the stave rushing up its legs. No specks.
   */
  haste(unit: number, delay = 0): void {
    const P = V();
    const at = (): THREE.Vector3 | null => this.at(unit, P);
    const H = HASTE_FX;
    this.hring(at, H.hips[0]!, 0.25, 0.9, 0.34, 0.07, 1, delay);
    this.hring(at, H.hips[1]!, 0.2, 0.75, 0.3, 0.035, 0.7, delay + 0.07);
    const f = H.floor;
    const fw = f.w;
    this.staveFor(
      "haste",
      f.life,
      (k) => {
        const p = at();
        return p ? { x: p.x, z: p.z, r: f.r0 + (f.r1 - f.r0) * easeOut(k), n: 1, w: fw, a: f.a * (k < 0.15 ? k / 0.15 : tail(k, 0.3)) } : { r: 0.1, a: 0 };
      },
      delay,
    );
    let b: Pooled<Band> | null = null;
    const B = H.band;
    this.live(
      B.life,
      (k) => {
        b ??= takeFrom(this.hasteBands);
        const p = at();
        if (!b) return;
        b.o.visible = !!p;
        if (!p) return;
        b.o.position.set(p.x, B.y0 + B.rise * easeOut(k), p.z);
        const sc = 1.05 - 0.15 * k;
        b.o.scale.set(sc, 1, sc);
        b.o.material.uniforms.uA!.value = 0.95 * (k < 0.1 ? k / 0.1 : 1) * tail(k, 0.35);
      },
      delay,
      () => {
        if (!b) return;
        b.o.visible = false;
        b.busy = false;
      },
    );
  }

  /** Signs that hang in the air round (x, z), still (time stopped on its buttons), then drop and bounce. */
  freeze(x: number, z: number, n: number, o: { hold?: number; life?: number; pal?: PalKey } = {}): void {
    const cells = [GLYPH.eighth, GLYPH.pair, GLYPH.sixteenth] as const;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.25, 0.25);
      const r = rand(0.65, 0.9);
      this.loosen(V(x + Math.cos(a) * r, rand(0.7, 1.9), z + Math.sin(a) * r), V(rand(-0.3, 0.3), 0, rand(-0.3, 0.3)), rand(0.24, 0.32), o.life ?? 1.25, {
        pal: o.pal ?? "lento",
        hold: o.hold ?? 0.55,
        g: 9,
        drag: 0.6,
        spin: rand(-3, 3),
        floor: true,
        flash: 0.9,
        cell: cells[i % 3]!,
      });
    }
  }

  /** Heavy slate motes settling round a body's feet for `life` s (a slow on its legs), following it. */
  sink(unit: number, life: number, rate: number, delay = 0): void {
    const P = V();
    this.stream(
      life,
      rate,
      () => {
        const p = this.at(unit, P);
        if (!p) return;
        const a = rand(0, TAU);
        this.kit.particles.emit(p.x + Math.cos(a) * 0.5, 0.15, p.z + Math.sin(a) * 0.5, { spd: 0.6, vy: 0.2, ...MOTES.slate, size: 0.16, life: 0.7, drag: 2, grav: 1 });
      },
      delay,
    );
  }

  /** Motes drawn into a hand, `rate` a second (s.acc keeps what is owed between frames). */
  gather(s: { acc: number }, h: THREE.Vector3, dt: number, rate: number, r: readonly [number, number], col: { col: RGB; col2: RGB }): void {
    s.acc += rate * dt;
    while (s.acc >= 1) {
      s.acc -= 1;
      const o = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(r[0], r[1]));
      const v = o.clone().multiplyScalar(-1 / 0.2);
      const L = v.length();
      this.motes(_a.copy(h).add(o), { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, life: 0.2, drag: 0, ...col });
    }
  }

  // ---------- every frame ----------

  /** Steps what lives, draws this frame's quads, and starts the next frame's lists. */
  frame(c: FxCtx, dt: number): void {
    this.ctx = c;
    for (let i = this.lives.length - 1; i >= 0; i--) {
      const l = this.lives[i]!;
      l.age += dt;
      if (l.age < 0) continue;
      const k = l.age / l.life;
      if (k >= 1) {
        this.lives.splice(i, 1);
        l.done?.();
        continue;
      }
      l.f(k, l.age, dt);
    }
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i]!;
      l.age += dt;
      if (l.age < 0) continue;
      const k = l.age / l.life;
      if (k >= 1) {
        this.loose.splice(i, 1);
        continue;
      }
      const moving = l.age > l.hold;
      if (moving) {
        l.v.multiplyScalar(Math.exp(-l.drag * dt));
        l.v.y -= l.g * dt;
        l.p.addScaledVector(l.v, dt);
        if (l.floor && l.p.y < l.size * 0.45) {
          l.p.y = l.size * 0.45;
          l.v.set(l.v.x * 0.6, Math.abs(l.v.y) * 0.3, l.v.z * 0.6);
        }
      }
      const pop = l.age < 0.08 ? 0.6 + 0.5 * easeOut(l.age / 0.08) : 1.1 - 0.1 * Math.min(1, (l.age - 0.08) / 0.1);
      const out = tail(k, 0.4);
      const sw = l.sway ? Math.sin(l.age * 5 + l.ph) : 0;
      _a.copy(l.p);
      _a.x += sw * l.sway;
      const turn = l.rot + (moving ? l.spin * (l.age - l.hold) : 0) + sw * 0.25;
      this.note(_a, l.size * pop * (0.8 + 0.2 * out), l.alpha * out, Math.max(0, l.flash - l.age * 6) * l.alpha, turn, l.cell, l.pal);
    }
    for (let i = this.ringList.length - 1; i >= 0; i--) {
      const r = this.ringList[i]!;
      r.age += dt;
      if (r.age < 0) continue;
      const k = r.age / r.life;
      if (k >= 1) {
        this.ringList.splice(i, 1);
        continue;
      }
      const rad = Math.max(0.01, r.r0 + (r.r1 - r.r0) * r.ease(k));
      this.rings[r.pal].bb(r.p, (rad * 2) / 0.86, r.a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), r.hot, 0, r.w / rad);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i]!;
      p.age += dt;
      if (p.age < 0) continue;
      const k = p.age / p.life;
      if (k >= 1) {
        this.pops.splice(i, 1);
        continue;
      }
      p.set.bb(p.p, p.size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))), p.a * tail(k, 0) ** 1.2, p.hot * (1 - k));
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.v.multiplyScalar(Math.exp(-6 * dt));
      s.p.addScaledVector(s.v, dt);
      this.sparkSet.ax(s.p, s.v, s.len * (1 - 0.6 * k), s.w, tail(k, 0.15) ** 1.5, s.heat);
    }
    this.stepBodies(c, dt);
    for (const s of this.sets) s.end();
    // The next frame's shots and wind-ups are drawn before its frame(): the lists start again here.
    for (const s of this.sets) s.begin();
  }

  /** The bands and motes along bodies: they follow the body, and are hidden with it (fog of war). */
  private stepBodies(c: FxCtx, dt: number): void {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i]!;
      b.age += dt;
      const u = c.state.units.find((x) => x.id === b.unit);
      const life = Math.max(b.life, BODY.motes);
      if (b.age >= life || !u || !onField(u)) {
        if (b.band) b.band.visible = false;
        this.bodies.splice(i, 1);
        continue;
      }
      const at = c.pos(u);
      const hidden = c.hidden.has(u.id);
      if (b.band) {
        const k = b.age / b.life;
        if (k >= 1) {
          b.band.visible = false;
          b.band = null;
        } else {
          const [y0, y1] = b.up ? SLIDE.up : SLIDE.down;
          const s = b.scale * (1 - 0.12 * k);
          b.band.visible = !hidden;
          b.band.position.set(at.x, y0 + (y1 - y0) * easeOut(Math.min(1, k * 1.4)), at.z);
          b.band.scale.set(s, 1, s);
          b.band.material.uniforms.uA!.value = (k < 0.12 ? k / 0.12 : 1) * tail(k, 0.3);
        }
      }
      if (hidden || b.age >= BODY.motes) continue;
      // A steady number a second, whatever the screen's frame rate.
      b.acc += BODY.rate * dt;
      const m = b.up ? MOTES.tempo : MOTES.slate;
      while (b.acc >= 1) {
        b.acc -= 1;
        const a = rand(0, TAU);
        const r = rand(0.45, 0.6) * b.scale;
        this.kit.particles.emit(at.x + Math.cos(a) * r, b.up ? rand(0.2, 1.2) : rand(0.9, 1.9), at.z + Math.sin(a) * r, {
          spd: 0.2,
          vy: b.up ? rand(1.6, 2.4) : rand(-1.6, -0.9),
          ...m,
          size: 0.13,
          life: rand(0.7, 0.95),
          drag: 0.6,
          grav: b.up ? -0.5 : 1.2,
        });
      }
    }
  }

  clear(): void {
    this.loose.length = 0;
    this.ringList.length = 0;
    this.pops.length = 0;
    this.sparks.length = 0;
    const lives = this.lives.splice(0);
    for (const l of lives) l.done?.();
    for (const b of this.bodies) if (b.band) b.band.visible = false;
    this.bodies.length = 0;
    for (const s of this.sets) {
      s.begin();
      s.end();
    }
  }

  /** Every part once (the warm-up's kit, never drawn): each set with a quad in it, every pooled thing shown. */
  warm(c: FxCtx): void {
    this.ctx = c;
    const at = V(0, 1.15, 0);
    for (const s of this.sets) {
      s.begin();
      s.bb(at, 1);
      s.end();
    }
    for (const b of [...this.bands.lento, ...this.bands.tempo, ...this.hasteBands.map((x) => x.o)]) {
      b.visible = true;
      b.material.uniforms.uA!.value = 1;
    }
    for (const x of this.floors) {
      x.o.group.visible = true;
      x.o.u.uA!.value = 1;
    }
    for (const x of this.walls) {
      x.o.g.visible = true;
      x.o.d.u.uA!.value = 1;
    }
    for (const key of Object.keys(this.staves) as RingKey[]) for (const x of this.staves[key]) this.setStave(x, key, { x: 0, z: 0, r: 1, a: 1 });
    for (const x of this.wavies) {
      x.o.group.visible = true;
      x.o.u.uA!.value = 1;
    }
    for (const x of [...this.pillars, ...this.shells]) {
      x.o.visible = true;
      x.o.material.uniforms.uA!.value = 1;
    }
    for (const x of this.wings) x.o.pose(0, 0, 0, 0, 1, 0, 0, 1);
  }
}
