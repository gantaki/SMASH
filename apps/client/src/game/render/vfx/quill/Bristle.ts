// Bristle (Q) and its EX, Barbed Bristle. The view turns his back and raises the quills on it, and lays the arc his
// back guards (the gameplay telegraph). Over that arc, in his light: thin quill-strokes and a rim, the arc closing
// toward its middle as the stance runs out; the EX's strokes are denser and brighter. A hit in his back: a glint where
// it struck, bone splinters, a short ring, and the arc flares. His answer (a fan, or the EX's long quill) flares off his
// back; its quills are the view's, their tracers Flight.ts's.

import * as THREE from "three";
import type { BristleAbility } from "@smash/content";
import { stanceAbility, statusTime, type ChampionUnit, type SimEvent } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import { arcMesh, disposeMesh, flare, flash, glow, motes, ringWave, setU, splinters, type Q } from "./parts.ts";
import type { FloorMesh } from "../earth.ts";

const DEG = Math.PI / 180;
/** The arc's radius (m): the view draws the guarded side this far out. */
const ARC_R = 2.4;
/** The strokes: how many across the arc, where they start (share of the radius), how strong; base and EX. */
const LOOK = { base: { sp: 12, inner: 0.3, a: 0.48 }, ex: { sp: 20, inner: 0.22, a: 0.62 } };
/** Seconds: the arc comes up over the stance's first moment, goes after it; the share of the arc left at the end. */
const IN = 0.3;
const OUT = 0.25;
const LEFT = 0.15;
/** A flare on the arc when the back is struck (added strength), and how fast it falls off (per second). */
const BOOST = { a: 0.4, fall: 4 };
/** The glow off his back while he bristles (lamp intensity), base and EX. */
const BACK_GLOW = { base: 5, ex: 7 };

interface Stance {
  arc: FloorMesh;
  ex: boolean;
  age: number;
  boost: number;
  /** Seconds since the stance was over, or -1 while it lasts. */
  gone: number;
}

export class Bristle {
  private readonly stances = new Map<number, Stance>();

  constructor(private readonly q: Q) {}

  /** The stance goes up at (x, z). */
  fire(x: number, z: number, dx: number, dz: number): void {
    const { kit, pal } = this.q;
    ringWave(kit, pal, x, z, 0.4, 1.3, 0.25, 0.15, 0.6);
    motes(kit, pal, x + dx * 0.4, 1.3, z + dz * 0.4, 6, 1.5);
  }

  /** A hit in his guarded back (a damage event with some of it turned): a glint where it struck, the arc flares. */
  struck(u: ChampionUnit, e: Extract<SimEvent, { t: "damage" }>, x: number, z: number): void {
    const { kit, pal } = this.q;
    const fx = e.fromX ?? x + Math.sin(u.face) * 2;
    const fz = e.fromZ ?? z + Math.cos(u.face) * 2;
    const d = Math.hypot(fx - x, fz - z) || 1;
    const dx = (fx - x) / d;
    const dz = (fz - z) / d;
    const px = x + dx * u.radius * 0.8;
    const pz = z + dz * u.radius * 0.8;
    flare(kit, pal, px, 1.15, pz, 1.6, 0.14);
    flash(kit, pal, px, 1.15, pz, 40, 0.2);
    splinters(kit, pal, px, 1.15, pz, 6, dx, dz, 3, 1.5);
    ringWave(kit, pal, x, z, 0.6, 1.6, 0.22, 0.14, 0.6);
    const s = this.stances.get(u.id);
    if (s) s.boost = BOOST.a;
  }

  /** His back answered a hit with a volley toward (dx, dz), from (x, z). */
  retaliate(id: number, x: number, z: number, dx: number, dz: number): void {
    const { kit, pal } = this.q;
    flare(kit, pal, x + dx * 0.65, 1.15, z + dz * 0.65, 1.4, 0.12);
    const s = this.stances.get(id);
    if (s) s.boost = BOOST.a;
  }

  /** Every frame: the arc of each of his stances. */
  frame(c: FxCtx, dt: number, mine: (a: BristleAbility) => boolean): void {
    const { kit, pal } = this.q;
    const live = new Set<number>();
    for (const u of c.state.units) {
      if (u.kind !== "champion" || u.dead) continue;
      const a = stanceAbility(u, "bristle");
      if (!a || !mine(a)) continue;
      live.add(u.id);
      const ex = !a.retaliate.fan;
      let s = this.stances.get(u.id);
      if (s && s.ex !== ex) {
        disposeMesh(s.arc);
        this.stances.delete(u.id);
        s = undefined;
      }
      if (!s) {
        const look = ex ? LOOK.ex : LOOK.base;
        const arc = arcMesh(pal, ARC_R, a.halfAngleDeg * DEG, { sp: look.sp, inner: look.inner });
        kit.group.add(arc);
        s = { arc, ex, age: 0, boost: 0, gone: -1 };
        this.stances.set(u.id, s);
      }
      s.gone = -1;
      s.age += dt;
      const p = c.pos(u);
      const left = Math.min(1, statusTime(u, "bristle") / a.duration);
      s.arc.position.set(p.x, 0.04, p.z);
      s.arc.rotation.y = u.face;
      s.arc.visible = !c.hidden.has(u.id);
      setU(s.arc, "uK", LEFT + (1 - LEFT) * left);
      s.boost = Math.max(0, s.boost - dt * BOOST.fall);
      setU(s.arc, "uA", Math.min(1, s.age / IN) * (ex ? LOOK.ex.a : LOOK.base.a) + s.boost);
      if (s.arc.visible) glow(kit, pal, p.x + Math.sin(u.face) * 0.7, 1.4, p.z + Math.cos(u.face) * 0.7, ex ? BACK_GLOW.ex : BACK_GLOW.base);
    }
    for (const [id, s] of this.stances) {
      if (live.has(id)) continue;
      if (s.gone < 0) s.gone = 0;
      s.gone += dt;
      const k = s.gone / OUT;
      if (k >= 1) {
        disposeMesh(s.arc);
        this.stances.delete(id);
      } else setU(s.arc, "uA", (s.ex ? LOOK.ex.a : LOOK.base.a) * (1 - k));
    }
  }

  clear(): void {
    for (const s of this.stances.values()) disposeMesh(s.arc);
    this.stances.clear();
  }

  /** Builds one of each arc (warm-up). */
  warm(x: number, z: number): THREE.Object3D[] {
    const { pal, kit } = this.q;
    const out = [arcMesh(pal, ARC_R, 1.3, LOOK.base), arcMesh(pal, ARC_R, 1.3, LOOK.ex)];
    for (const m of out) {
      m.position.set(x, 0.04, z);
      kit.group.add(m);
    }
    return out;
  }
}
