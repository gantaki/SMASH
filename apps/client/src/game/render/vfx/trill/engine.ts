// What every effect of Trill's is made of (the approved preview tools/vfx-preview/kits/trill.js, its `engine`): the
// instanced quads by palette (glows, rings of sound, notes and their halos, the sparks of a strike) and what lives a
// moment: notes let go, rings, flashes, a strike's burst of magic, the band of the stave round a body and the motes
// along it, the print on a wall. Shots and wind-ups put their quads in before frame(), which steps the rest, draws
// the frame's quads and starts the next frame's lists.
// Everything fades out softly (`tail`), never cut at the end of its life.

import * as THREE from "three";
import { onField, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { EmitOptions } from "../../Particles.ts";
import { LENTO, OWN, PRINT, PALS, Quads, RGBS, ROSIN, TEMPO, band, print, type Band, type PalKey, type Print } from "./parts.ts";

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);

export const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
/** 1 until `from`, then easing out to 0 at 1: how everything here fades (no linear cut at the end of a life). */
export const tail = (k: number, from = 0.5): number => {
  const x = clamp01((k - from) / (1 - from));
  return 1 - x * x * (3 - 2 * x);
};

/** The most of each part drawn in one frame (two of him on the field, a shot every 0.55 s each, ~1 s of notes a shot). */
const MAX = { glows: 128, rings: 48, notes: 96, sparks: 96 };
/** Bands and prints made once, for each status and for the walls: more at once than this and the oldest is not drawn. */
const POOL = 3;

/** A note let go (`loose`): see its options. */
interface Loose {
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  g: number;
  drag: number;
  spin: number;
  kind: number;
  rot: number;
  sway: number;
  floor: boolean;
  alpha: number;
  pal: PalKey;
  ph: number;
}
export interface LooseOpts {
  /** Falling (negative: rising), m/s². */
  g?: number;
  drag?: number;
  /** Turn on the screen, rad/s. */
  spin?: number;
  /** 0 the eighth, 1 the pair. */
  kind?: number;
  rot?: number;
  /** Sideways sway (m). */
  sway?: number;
  /** Bounces on the floor. */
  floor?: boolean;
  delay?: number;
  alpha?: number;
  pal?: PalKey;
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
  pal: PalKey;
}
export interface RingOpts {
  w?: number;
  a?: number;
  hot?: number;
  pal?: PalKey;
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
  /** In rosin (a strike's flash) rather than in the palette. */
  rosin?: boolean;
  pal?: PalKey;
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
interface Glint {
  p: THREE.Vector3;
  size: number;
  b: number;
  life: number;
  age: number;
}
/** A band of the stave sliding along a body, and the motes along its sides: `up` tempo (a friend), else lento (an enemy). */
interface OnBody {
  unit: number;
  up: boolean;
  band: Band | null;
  age: number;
  acc: number;
  scale: number;
}
interface Printed {
  pr: Print;
  life: number;
  age: number;
  r0: number;
  r1: number;
  grow: number;
  a: number;
  staff: number;
}

/** How long a band slides (s); how long and how fast motes stream along the body (s, a second). */
const BODY = { life: 0.7, motes: 0.5, rate: 70 };
/** A band's way along a body (m above the floor): down an enemy, up a friend. */
const SLIDE = { down: [1.75, 0.3], up: [0.35, 1.85] } as const;

const _a = V();

export class Engine {
  readonly glow: Record<PalKey, Quads>;
  readonly rosin: Quads;
  readonly rings: Record<PalKey, Quads>;
  readonly notes: Record<PalKey, Quads>;
  readonly halos: Record<PalKey, Quads>;
  readonly sparkSet: Quads;
  private readonly sets: readonly Quads[];
  private readonly bands: Record<"lento" | "tempo", Band[]>;
  private readonly prints: Print[];
  private readonly loose: Loose[] = [];
  private readonly ringList: Ring[] = [];
  private readonly pops: Pop[] = [];
  private readonly sparks: Spark[] = [];
  private readonly glints: Glint[] = [];
  private readonly bodies: OnBody[] = [];
  private readonly printed: Printed[] = [];

  constructor(readonly kit: Kit) {
    const glow = (p: typeof OWN, gain: number, order = 6): Quads => new Quads(kit, "glow", MAX.glows, p, { gain, order });
    this.glow = { own: glow(OWN, 1.5), lento: glow(LENTO, 1.9), tempo: glow(TEMPO, 1.6) };
    this.rosin = glow(ROSIN, 1.6, 7);
    const ring = (k: PalKey): Quads => new Quads(kit, "ring", MAX.rings, PALS[k], { gain: k === "own" ? 1.4 : 1.1, order: 5, solid: k !== "own" });
    this.rings = { own: ring("own"), lento: ring("lento"), tempo: ring("tempo") };
    // His own notes are drawn as painted; a status's take its colours, their halos in normal blend.
    const note = (k: PalKey): Quads => new Quads(kit, "note", MAX.notes, PALS[k], { order: 9, remap: k !== "own" });
    const halo = (k: PalKey): Quads => new Quads(kit, "noteGlow", MAX.notes, PALS[k], { gain: k === "own" ? 1.25 : 1, order: 8, solid: k !== "own" });
    this.notes = { own: note("own"), lento: note("lento"), tempo: note("tempo") };
    this.halos = { own: halo("own"), lento: halo("lento"), tempo: halo("tempo") };
    this.sparkSet = new Quads(kit, "streak", MAX.sparks, OWN, { gain: 1.6, order: 4 });
    this.sets = [...Object.values(this.glow), this.rosin, ...Object.values(this.rings), ...Object.values(this.notes), ...Object.values(this.halos), this.sparkSet];
    this.bands = { lento: Array.from({ length: POOL }, () => band(kit, LENTO)), tempo: Array.from({ length: POOL }, () => band(kit, TEMPO)) };
    this.prints = Array.from({ length: POOL }, () => print(kit));
  }

  // ---------- this frame's quads ----------

  /** A note facing the camera, its halo behind it: centre, size (m), alpha, flash to hot, turn, kind (0 the eighth, 1 the pair). */
  note(p: THREE.Vector3, size: number, a = 1, flash = 0, rot = 0, kind = 0, pal: PalKey = "own"): void {
    this.halos[pal].bb(p, size * 1.9, a * 0.85, flash, rot, kind + 1);
    this.notes[pal].bb(p, size, a, flash, rot, kind + 1);
  }

  // ---------- what lives a moment ----------

  /** A note let go at p: drifting with v, slowed by drag, falling with g, turning; it shrinks a little and fades out softly. */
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
      kind: o.kind ?? (Math.random() < 0.5 ? 0 : 1),
      rot: o.rot ?? rand(-0.4, 0.4),
      sway: o.sway ?? 0,
      floor: !!o.floor,
      alpha: o.alpha ?? 1,
      pal: o.pal ?? "own",
      ph: rand(0, TAU),
    });
  }

  /** A ring of sound in the air, facing the camera: from r0 to r1 (m) in `life` s, its line `w` m wide. */
  ring(p: THREE.Vector3, r0: number, r1: number, life: number, o: RingOpts = {}): void {
    this.ringList.push({ p: p.clone(), r0, r1, life, age: 0, w: o.w ?? 0.05, a: o.a ?? 0.9, hot: o.hot ?? 0.2, pal: o.pal ?? "own" });
  }

  /** A glow that blooms and goes. */
  pop(p: THREE.Vector3, size: number, life: number, o: PopOpts = {}): void {
    this.pops.push({ p: p.clone(), size, life, age: 0, hot: o.hot ?? 1, a: o.a ?? 1, set: o.rosin ? this.rosin : this.glow[o.pal ?? "own"] });
  }

  /** Motes of rosin (the particle cloud). */
  motes(p: THREE.Vector3, o: Omit<EmitOptions, "col">): void {
    this.kit.particles.emit(p.x, p.y, p.z, { col: RGBS.rosinHot, col2: RGBS.rosinDeep, size: 0.14, life: 0.35, drag: 3, ...o });
  }

  /** Dust off a wall. */
  dust(p: THREE.Vector3, n = 10): void {
    this.kit.particles.emit(p.x, p.y, p.z, { n, spd: 3, vy: 1.2, up: 0.4, col: RGBS.dust, col2: RGBS.dustDeep, size: 0.22, life: 0.8, drag: 2.5, grav: 3 });
  }

  /**
   * A small burst of magic where a note strikes, `s` its scale, thrown toward `away`: quick sparks streaking out (lilac
   * and rosin) that slow and fade, a spray of the particle cloud, a few motes of rosin that hang and fade. No smoke.
   */
  blast(p: THREE.Vector3, s = 1, away: THREE.Vector3 | null = null): void {
    for (let i = 0; i < Math.round(9 * s); i++) {
      const v = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 9) * s);
      if (away) v.addScaledVector(away, rand(1, 3));
      this.sparks.push({ p: p.clone(), v, len: rand(0.22, 0.36) * s, w: 0.12 * s, life: rand(0.32, 0.48), age: 0, heat: Math.random() < 0.4 ? 0.9 : 0.3 });
    }
    this.kit.particles.emit(p.x, p.y, p.z, { n: Math.round(18 * s), spd: 7 * s, vy: 0.6, up: 0.5, col: RGBS.hot, col2: RGBS.main, size: 0.13, life: 0.6, drag: 5 });
    for (let i = 0; i < Math.round(5 * s); i++) {
      const q = p.clone().add(V(rand(-0.35, 0.35), rand(-0.2, 0.4), rand(-0.35, 0.35)).multiplyScalar(s));
      this.glints.push({ p: q, size: rand(0.14, 0.22), b: rand(0.7, 1), life: rand(0.7, 0.9), age: -rand(0.02, 0.08) });
    }
  }

  /**
   * Along a body, the time the Note moved on its buttons, in the status's colour: a band of the stave sliding down an
   * enemy (lento: its cooldowns weighed down) or up a friend (tempo: hurried along), with motes sinking or rising.
   */
  body(unit: Unit, up: boolean): void {
    // Only a champion's buttons are moved by the Note (a companion has none), and the band's way is a champion's height.
    if (unit.kind !== "champion") return;
    const pool = this.bands[up ? "tempo" : "lento"];
    const free = pool.find((b) => !b.visible) ?? null;
    if (free) free.visible = true;
    this.bodies.push({ unit: unit.id, up, band: free, age: 0, acc: 0, scale: unit.radius / 0.7 });
  }

  /**
   * The print on a wall's face at p (n its outward normal): a ring that runs out in `grow` s and goes, and the stave,
   * which stays for `life`.
   */
  onWall(p: THREE.Vector3, n: THREE.Vector3, o: { r0: number; r1: number; rings: number; gap: number; w: number; life: number; grow: number; a: number; staff: number }): void {
    const pr = this.prints.find((x) => !x.group.visible);
    if (!pr) return;
    const S = PRINT.r;
    pr.set("uN", o.rings);
    pr.set("uGap", o.gap / S);
    pr.set("uW", o.w / S);
    pr.group.position.copy(p).addScaledVector(n, 0.03);
    pr.group.rotation.y = Math.atan2(n.x, n.z);
    pr.group.visible = true;
    this.printed.push({ pr, life: o.life, age: 0, r0: o.r0, r1: o.r1, grow: o.grow, a: o.a, staff: o.staff });
    this.stepPrint(this.printed[this.printed.length - 1]!, 0);
  }

  private stepPrint(x: Printed, k: number): void {
    const S = PRINT.r;
    const kr = Math.min(1, (k * x.life) / x.grow);
    x.pr.set("uK", (x.r0 + (x.r1 - x.r0) * easeOut(kr)) / S);
    x.pr.set("uRA", (1 - kr) ** 0.8);
    x.pr.set("uA", x.a * (k < 0.08 ? k / 0.08 : tail(k, 0.08) ** 1.2));
    x.pr.set("uStaff", x.staff * (k < 0.1 ? k / 0.1 : 1) * (S / 1.2));
  }

  // ---------- every frame ----------

  /** Steps what lives, draws this frame's quads, and starts the next frame's lists. */
  frame(c: FxCtx, dt: number): void {
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i]!;
      l.age += dt;
      if (l.age < 0) continue;
      const k = l.age / l.life;
      if (k >= 1) {
        this.loose.splice(i, 1);
        continue;
      }
      l.v.multiplyScalar(Math.exp(-l.drag * dt));
      l.v.y -= l.g * dt;
      l.p.addScaledVector(l.v, dt);
      if (l.floor && l.p.y < l.size * 0.45) {
        l.p.y = l.size * 0.45;
        l.v.set(l.v.x * 0.7, Math.abs(l.v.y) * 0.35, l.v.z * 0.7);
      }
      const pop = l.age < 0.08 ? 0.6 + 0.5 * easeOut(l.age / 0.08) : 1.1 - 0.1 * Math.min(1, (l.age - 0.08) / 0.1);
      const out = tail(k, 0.4);
      const sw = l.sway ? Math.sin(l.age * 5 + l.ph) : 0;
      _a.copy(l.p);
      _a.x += sw * l.sway;
      this.note(_a, l.size * pop * (0.8 + 0.2 * out), l.alpha * out, Math.max(0, 0.6 - l.age * 6) * l.alpha, l.rot + l.spin * l.age + sw * 0.25, l.kind, l.pal);
    }
    for (let i = this.ringList.length - 1; i >= 0; i--) {
      const r = this.ringList[i]!;
      r.age += dt;
      const k = r.age / r.life;
      if (k >= 1) {
        this.ringList.splice(i, 1);
        continue;
      }
      const rad = r.r0 + (r.r1 - r.r0) * easeOut(k);
      this.rings[r.pal].bb(r.p, (rad * 2) / 0.86, r.a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), r.hot, 0, r.w / rad);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i]!;
      p.age += dt;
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
    for (let i = this.glints.length - 1; i >= 0; i--) {
      const g = this.glints[i]!;
      g.age += dt;
      if (g.age < 0) continue;
      const k = g.age / g.life;
      if (k >= 1) {
        this.glints.splice(i, 1);
        continue;
      }
      g.p.y += 0.45 * dt;
      this.rosin.bb(g.p, g.size * (k < 0.15 ? 0.5 + 3.3 * k : 1 - 0.3 * (k - 0.15)), g.b * tail(k, 0.25), 0.6 * (1 - k));
    }
    this.stepBodies(c, dt);
    for (let i = this.printed.length - 1; i >= 0; i--) {
      const x = this.printed[i]!;
      x.age += dt;
      const k = x.age / x.life;
      if (k >= 1) {
        x.pr.group.visible = false;
        this.printed.splice(i, 1);
        continue;
      }
      this.stepPrint(x, k);
    }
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
      const life = Math.max(BODY.life, BODY.motes);
      if (b.age >= life || !u || !onField(u)) {
        if (b.band) b.band.visible = false;
        this.bodies.splice(i, 1);
        continue;
      }
      const at = c.pos(u);
      const hidden = c.hidden.has(u.id);
      if (b.band) {
        const k = b.age / BODY.life;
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
      const c0 = b.up ? RGBS.tempoHot : RGBS.lentoHot;
      const c1 = b.up ? RGBS.tempo : RGBS.lento;
      while (b.acc >= 1) {
        b.acc -= 1;
        const a = rand(0, TAU);
        const r = rand(0.45, 0.6) * b.scale;
        this.kit.particles.emit(at.x + Math.cos(a) * r, b.up ? rand(0.2, 1.2) : rand(0.9, 1.9), at.z + Math.sin(a) * r, {
          spd: 0.2,
          vy: b.up ? rand(1.6, 2.4) : rand(-1.6, -0.9),
          col: c0,
          col2: c1,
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
    this.glints.length = 0;
    for (const b of this.bodies) if (b.band) b.band.visible = false;
    this.bodies.length = 0;
    for (const x of this.printed) x.pr.group.visible = false;
    this.printed.length = 0;
    for (const s of this.sets) {
      s.begin();
      s.end();
    }
  }

  /** Every part once (the warm-up's kit, never drawn): each set with a quad in it, every band and print shown. */
  warm(): void {
    const at = V(0, 1.15, 0);
    for (const s of this.sets) {
      s.begin();
      s.bb(at, 1);
      s.end();
    }
    for (const b of [...this.bands.lento, ...this.bands.tempo]) {
      b.visible = true;
      b.material.uniforms.uA!.value = 1;
    }
    for (const p of this.prints) {
      p.group.visible = true;
      p.set("uA", 1);
    }
  }
}
