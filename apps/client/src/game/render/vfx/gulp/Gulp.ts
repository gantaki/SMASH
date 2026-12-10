// Big Gulp (the approved preview tools/vfx-preview/kits/gulp_kit.js, take «Big Gulp»; the owner's call: a huge tongue
// that lashes out writhing and wraps everyone in the cone). Through the wind-up the tip of his tongue swells at his
// lips; in its last part the tongue lashes out of his mouth writhing, along the cone's left edge, across behind
// everyone in it with a coil round each body it passes, its tip curling in at the right edge; the coils tighten. As it
// fires everyone is reeled in with it, each a glob of his jelly shrinking into his mouth. While he holds them he is
// swollen in a thick shell of his jelly that quivers on every tick, a ring of the gulp at his lips; as he lets go, a
// cone of spray, and whoever comes out flies in a glob (Mouth.ts) and lands in his shell (Shells.ts).

import * as THREE from "three";
import type { GulpAbility } from "@smash/content";
import { abilityOf, onField, type ChampionUnit, type SimEvent, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, V, easeOut, fwdOf, smooth } from "./engine.ts";
import type { Shells } from "./Shells.ts";

/**
 * The tongue's timing as shares of the wind-up (the preview's: out over its last half, the coils tightening at its
 * end), how long it reels everyone in after it fires (s); its shape: points along it, a coil's radius (m) and turns,
 * how far out it reaches (m, at the cone's edges), its width at the lips and at the tip (m).
 */
const BG = { out: 0.44, tight: 0.92, reel: 0.24, N: 200, coil: 0.68, turns: 1.4, edge: 4.3, w0: 0.42, w1: 0.26, tip: 0.38 };
/** The spray as he lets go: how many drops, how fast (m/s). */
const SPRAY = { n: 22, spd: [4, 8] as const };

type THREE_V = THREE.Vector3;

/** A body in the cone, where it stands (followed through the wind-up, kept as it was when it went in). */
interface Held {
  id: number;
  x: number;
  z: number;
  /** Its glob's size (m): a champion's or a companion's. */
  size: number;
}
interface Gulping {
  held: Held[];
  /** Since it fired (s): the reel; -1 while it winds up. */
  reel: number;
  /** Since the swallow (s), for the hold's ticks. */
  age: number;
  ticks: number;
  tick: number;
}

const _m = V();

export class Gulp {
  private readonly on = new Map<number, Gulping>();
  private readonly curve = new THREE.CatmullRomCurve3([], false, "centripetal");
  private readonly wp: THREE_V[] = Array.from({ length: 64 }, () => V());
  private readonly pts: THREE_V[] = Array.from({ length: BG.N }, () => V());

  constructor(
    private readonly e: Engine,
    private readonly shells: Shells,
  ) {}

  /** The wind-up, every frame: the tip swelling, then the tongue out and the coils tightening on whoever is in the cone. */
  cast(u: ChampionUnit, a: GulpAbility, k: number, c: FxCtx): void {
    const { e } = this;
    let g = this.on.get(u.id);
    if (!g || g.reel >= 0) {
      g = { held: [], reel: -1, age: 0, ticks: 0, tick: a.tickInterval };
      this.on.set(u.id, g);
    }
    if (!e.unit(u.id)) return;
    g.held = this.inCone(u, a, c);
    if (k < BG.out) {
      const x = k / BG.out;
      e.tip.bb(e.mouth(u, _m).addScaledVector(fwdOf(u.face), 0.1 * x), 0.2 + 0.3 * easeOut(x), Math.min(1, x * 5), 1.9, 0.3);
      return;
    }
    if (k < BG.tight) this.tongue(u, a, g.held, 0, 1, 0.45, 1 - (1 - (k - BG.out) / (BG.tight - BG.out)) ** 2.2);
    else this.tongue(u, a, g.held, 0, 1 - 0.3 * easeOut((k - BG.tight) / (1 - BG.tight)), 0.12, 1);
  }

  /** It fired (SimEvent swallow, what "gulp"): the reel, then the swollen shell. */
  swallow(ev: Extract<SimEvent, { t: "swallow" }>): void {
    const g = this.on.get(ev.unit);
    if (!g) return;
    g.reel = 0;
    g.age = 0;
    for (const h of g.held) e2flecks(this.e, h);
    this.shells.gulp(ev.unit, true);
  }

  /** He lets go (SimEvent spit, what "gulp"): the shell bursts, a cone of spray out of his mouth. */
  release(ev: Extract<SimEvent, { t: "spit" }>): void {
    const { e } = this;
    this.shells.gulp(ev.unit, false);
    this.on.delete(ev.unit);
    const u = e.unit(ev.unit);
    if (!u || u.kind !== "champion") return;
    const m = e.mouth(u);
    const half = Math.PI / 4;
    const n = ev.how === "spit" ? SPRAY.n : SPRAY.n / 2;
    for (let i = 0; i < n; i++) {
      const ang = u.face + rand(-half, half);
      const v = V(Math.sin(ang), 0, Math.cos(ang)).multiplyScalar(rand(SPRAY.spd[0], SPRAY.spd[1]));
      v.y = rand(1, 3);
      e.fling(m, v, rand(0.06, 0.11));
    }
    e.ring(m, 0.2, 0.9, 0.2, { w: 0.06, a: 0.5 });
  }

  frame(c: FxCtx, dt: number): void {
    const { e } = this;
    for (const [id, g] of this.on) {
      const u = c.state.units.find((x) => x.id === id);
      if (!u || u.kind !== "champion" || u.dead) {
        this.shells.gulp(id, false);
        this.on.delete(id);
        continue;
      }
      // A wind-up cut short: nothing more.
      if (g.reel < 0) {
        if (!u.cast) {
          this.on.delete(id);
          e.rope.hide();
        }
        continue;
      }
      const full = u.mouth?.content.kind === "gulp";
      if (!full && g.reel > BG.reel) {
        this.shells.gulp(id, false);
        this.on.delete(id);
        continue;
      }
      g.reel += dt;
      g.age += dt;
      const seen = !!e.unit(id);
      const a = abilityOfGulp(u);
      if (g.reel <= BG.reel) {
        if (!seen || !a) {
          e.rope.hide();
          continue;
        }
        // Reeled in, bodies and all: each a glob of jelly drawn into his mouth, shrinking.
        const x = g.reel / BG.reel;
        const q = x ** 1.6;
        const m = e.mouth(u, _m);
        for (const h of g.held) {
          const p = V(h.x, 0.9, h.z).lerp(m, q);
          const s = 1 - 0.9 * q;
          e.goo.bb(p, h.size * s + 0.25 * (1 - q), 0.9, h.id * 1.7, 1);
        }
        this.tongue(u, a, g.held, q, 0.7, 0.2 * (1 - q), 1);
        if (g.reel + dt > BG.reel) {
          e.rope.hide();
          e.ring(m, 0.2, 0.8, 0.2, { w: 0.06, a: 0.5 });
        }
        continue;
      }
      e.rope.hide();
      // Holding them: a ring of the gulp at his lips on each tick, the shell quivering, motes for whom it heals.
      if (!seen || !a) continue;
      if (g.age >= g.tick * (g.ticks + 1)) {
        g.ticks++;
        const m = e.mouth(u, _m);
        e.ring(m, 0.2, 0.7, 0.2, { w: 0.05, a: 0.45 });
        e.motes(e.at(u, 1.0), 6, 0.9);
        this.shells.tick(id);
      }
    }
  }

  /** Who is in the cone now: champions and companions on the field, where they are drawn. */
  private inCone(u: ChampionUnit, a: GulpAbility, c: FxCtx): Held[] {
    const out: Held[] = [];
    const half = (a.halfAngleDeg * Math.PI) / 180;
    const p0 = c.pos(u);
    for (const t of c.state.units) {
      if (t.id === u.id || !onField(t) || c.hidden.has(t.id)) continue;
      const p = c.pos(t);
      const dx = p.x - p0.x;
      const dz = p.z - p0.z;
      const d = Math.hypot(dx, dz);
      if (d > a.range + t.radius || d < 1e-3) continue;
      let off = Math.atan2(dx, dz) - u.face;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      if (Math.abs(off) > half) continue;
      out.push({ id: t.id, x: p.x, z: p.z, size: sizeOf(t) });
    }
    return out;
  }

  /**
   * His big tongue: from his mouth out along the cone's left edge, across behind everyone in it, a coil round each body
   * it passes, its tip curling in at the right edge. `q` pulls the whole of it in toward his mouth (the bodies with it),
   * `sq` tightens the coils, `writhe` a wave running down it (quieter where it holds a body), `frac` how much of it is out.
   */
  private tongue(u: ChampionUnit, a: GulpAbility, held: readonly Held[], q: number, sq: number, writhe: number, frac: number): void {
    const { e } = this;
    const f = u.face;
    const fw = fwdOf(f);
    const lat = V(Math.cos(f), 0, -Math.sin(f));
    const O = e.at(u, 0);
    const M = e.mouth(u, V());
    const reach = Math.min(BG.edge, a.range - 0.2);
    const half = ((a.halfAngleDeg * Math.PI) / 180) * 0.8;
    let n = 0;
    const wp = (x: number, y: number, z: number): void => {
      if (n < this.wp.length) this.wp[n++]!.set(x, y, z);
    };
    // A point at angle th off his face, r m out, y high, pulled in toward his mouth by q.
    const P = (th: number, r: number, y: number): void => {
      const x = O.x + fw.x * Math.cos(th) * r + lat.x * Math.sin(th) * r;
      const z = O.z + fw.z * Math.cos(th) * r + lat.z * Math.sin(th) * r;
      wp(M.x + (x - M.x) * (1 - q), M.y + (y - M.y) * (1 - q), M.z + (z - M.z) * (1 - q));
    };
    wp(M.x, M.y, M.z);
    P(-half * 0.35, reach * 0.33, 0.95);
    P(-half * 0.78, reach * 0.65, 0.85);
    P(-half, reach, 0.8);
    const thOf = (h: Held): number => Math.atan2((h.x - O.x) * lat.x + (h.z - O.z) * lat.z, (h.x - O.x) * fw.x + (h.z - O.z) * fw.z);
    const order = [...held].sort((x, y) => thOf(x) - thOf(y));
    const steps = Math.round(9 * BG.turns);
    for (const h of order) {
      const cx = h.x + (M.x - h.x) * q;
      const cz = h.z + (M.z - h.z) * q;
      const cy = 0.85 + (M.y - 0.85) * q;
      const rc = BG.coil * (h.size / 1.5 + 0.35) * sq * (1 - 0.85 * q);
      const out = Math.atan2(cz - O.z, cx - O.x);
      for (let i = 0; i <= steps; i++) {
        const ang = out + (i / 9) * TAU;
        wp(cx + Math.cos(ang) * rc, cy + 0.1 * Math.sin(i * 0.9), cz + Math.sin(ang) * rc);
      }
    }
    P(half, reach, 0.8);
    P(half * 0.65, reach * 0.8, 0.85);
    this.curve.points = this.wp.slice(0, n);
    this.curve.updateArcLengths();
    const pts = this.pts;
    const nrm = V();
    const time = e.kit.time;
    for (let i = 0; i < BG.N; i++) this.curve.getPointAt(i / (BG.N - 1), pts[i]!);
    for (let i = 0; i < BG.N; i++) {
      const p = pts[i]!;
      const uu = i / (BG.N - 1);
      const A = pts[Math.min(BG.N - 1, i + 1)]!;
      const B = pts[Math.max(0, i - 1)]!;
      nrm.set(-(A.z - B.z), 0, A.x - B.x);
      if (nrm.lengthSq() > 1e-8) nrm.normalize();
      let near = 9;
      for (const h of held) near = Math.min(near, Math.hypot(p.x - h.x, p.z - h.z));
      const env = smooth((near - 0.7) / 0.8) * Math.sqrt(Math.sin(Math.PI * Math.min(1, uu * 1.15)));
      p.addScaledVector(nrm, writhe * env * Math.sin(uu * 30 - time * 26));
      p.y += 0.08 * writhe * env * Math.sin(uu * 17 - time * 19);
    }
    const cnt = Math.max(2, Math.ceil(frac * BG.N));
    e.rope.set(pts, cnt, (k) => BG.w0 - (BG.w0 - BG.w1) * k * frac);
    e.tip.bb(pts[cnt - 1]!, BG.tip, 1, 1.9, 0.3);
  }

  clear(): void {
    this.on.clear();
    this.e.rope.hide();
  }
}

/** A glob's size round a body (m): a champion's, a companion's. */
const sizeOf = (t: Unit): number => (t.kind === "champion" ? 1.5 : 0.8);

/** The coils tightening: a few flecks off each body. */
function e2flecks(e: Engine, h: Held): void {
  e.flecks(V(h.x, 0.95, h.z), 4, { spd: [1, 2] });
}

/** Big Gulp, as he plays it (his ultimate). */
function abilityOfGulp(u: ChampionUnit): GulpAbility | null {
  const a = abilityOf(u, "ultimate");
  return a?.kind === "gulp" ? a : null;
}
