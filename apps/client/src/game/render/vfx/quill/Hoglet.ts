// The Hoglet (R), his companion. The view draws it, running and curled up; here the light around it. Running to its
// post: dust from its paws. Curled up: a flare, a ring closing on it, motes, and under it a ring of quill-strokes for as
// long as it lies as cover, fading in its last moments. A foe thrown into it: a glint on its spikes on that side,
// splinters, and the ring flares. Knocked on by a Tumble, it rolls off throwing bone grit (no trail behind it). With the
// Quillburst it fires its echo: a flare, and its eight streaks on the floor.

import type { CompanionUnit } from "@smash/sim";
import { dust } from "../earth.ts";
import type { FxCtx } from "../kits.ts";
import { arcMesh, disposeMesh, flare, flash, motes, ringWave, setU, splinters, star, type Q } from "./parts.ts";
import type { FloorMesh } from "../earth.ts";
import * as THREE from "three";

/** The ring under it while it lies: radius (m), strokes round it, where they start, strength; how it comes and goes (s). */
const COVER = { r: 1.25, sp: 18, inner: 0.45, a: 0.28, in: 0.2, out: 0.3 };
/** A flare on the ring when a foe is thrown into it, and how fast it falls off (per second). */
const BOOST = { a: 0.4, fall: 3 };
/** Running: the chance a second of a puff of dust from its paws. */
const RUN_DUST = 24;
/** Rolling: bone grit a frame. */
const ROLL_GRIT = 1;
/** The echo's streaks: how strong. */
const ECHO_A = 0.2;

interface Pet {
  cover: FloorMesh | null;
  age: number;
  boost: number;
}

export class Hoglet {
  private readonly pets = new Map<number, Pet>();

  constructor(private readonly q: Q) {}

  /** It curled up as cover at (x, z). */
  curl(x: number, z: number): void {
    const { kit, pal } = this.q;
    flare(kit, pal, x, 0.6, z, 1.6, 0.14);
    flash(kit, pal, x, 0.8, z, 40, 0.2);
    ringWave(kit, pal, x, z, 1.6, 0.7, 0.25, 0.14, 0.7);
    motes(kit, pal, x, 0.6, z, 8, 2.5);
  }

  /** A foe at (fx, fz) was thrown into it (at x, z). */
  slam(id: number, x: number, z: number, fx: number, fz: number): void {
    const { kit, pal } = this.q;
    const mx = (x + fx) / 2;
    const mz = (z + fz) / 2;
    const d = Math.hypot(fx - x, fz - z) || 1;
    flash(kit, pal, mx, 1.2, mz, 45, 0.3);
    flare(kit, pal, mx, 0.8, mz, 2.0, 0.16);
    splinters(kit, pal, mx, 0.8, mz, 18, (fx - x) / d, (fz - z) / d, 6, 1.4);
    motes(kit, pal, mx, 0.8, mz, 10, 3);
    ringWave(kit, pal, x, z, 0.5, 1.8, 0.3, 0.18, 0.8);
    const p = this.pets.get(id);
    if (p) p.boost = BOOST.a;
  }

  /** It fires its echo from (x, z): `n` quills, the first along `angle`, `range` m at `speed`. */
  echo(x: number, z: number, angle: number, n: number, range: number, speed: number): void {
    const { kit, pal } = this.q;
    flare(kit, pal, x, 0.6, z, 1.8, 0.16);
    flash(kit, pal, x, 0.8, z, 50, 0.25);
    star(kit, pal, x, z, angle, range, n, range / speed, ECHO_A);
  }

  /** Every frame: its ring while it lies, the dust as it runs, the grit as it rolls. */
  frame(c: FxCtx, dt: number, mine: (h: CompanionUnit) => boolean): void {
    const { kit, pal } = this.q;
    const live = new Set<number>();
    for (const u of c.state.units) {
      if (u.kind !== "companion" || u.dead || !mine(u)) continue;
      live.add(u.id);
      let p = this.pets.get(u.id);
      if (!p) this.pets.set(u.id, (p = { cover: null, age: 0, boost: 0 }));
      const pos = c.pos(u);
      const hidden = c.hidden.has(u.id);
      p.boost = Math.max(0, p.boost - dt * BOOST.fall);
      if (u.mode === "cover") {
        if (!p.cover) {
          p.cover = arcMesh(pal, COVER.r, Math.PI, { sp: COVER.sp, inner: COVER.inner, full: true });
          kit.group.add(p.cover);
          p.age = 0;
        }
        p.age += dt;
        p.cover.position.set(pos.x, 0.04, pos.z);
        p.cover.visible = !hidden;
        const end = Math.min(1, u.modeTime / COVER.out);
        setU(p.cover, "uA", Math.min(1, p.age / COVER.in) * COVER.a * end + p.boost);
      } else if (p.cover) {
        disposeMesh(p.cover);
        p.cover = null;
      }
      if (hidden || dt <= 0) continue;
      if (u.mode === "go" && Math.random() < dt * RUN_DUST) {
        dust(kit, pos.x + (Math.random() - 0.5) * 0.4, 0.2, pos.z, new THREE.Vector3(-u.vx * 0.05, 0.4, -u.vz * 0.05), 0.5, 0.3, 0.8, 0.22);
      }
      if (u.mode === "roll") {
        const sp = Math.hypot(u.vx, u.vz) || 1;
        kit.particles.emit(pos.x - (u.vx / sp) * 0.4, 0.45, pos.z - (u.vz / sp) * 0.4, { n: ROLL_GRIT, spd: 2, dx: -u.vx / sp, dz: -u.vz / sp, cone: 1, up: 0.5, col: pal.bone, col2: pal.main, life: 0.3, size: 0.2, drag: 3 });
      }
    }
    for (const [id, p] of this.pets) {
      if (live.has(id)) continue;
      if (p.cover) disposeMesh(p.cover);
      this.pets.delete(id);
    }
  }

  /** The curled-up Hoglet of `owner`'s side closest to (x, z) within `reach` m, if any. */
  near(c: FxCtx, x: number, z: number, reach: number, owner: (h: CompanionUnit) => boolean): CompanionUnit | undefined {
    let best: CompanionUnit | undefined;
    let bd = reach;
    for (const u of c.state.units) {
      if (u.kind !== "companion" || u.dead || u.mode !== "cover" || !owner(u)) continue;
      const d = Math.hypot(u.x - x, u.z - z) - u.radius;
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    return best;
  }

  clear(): void {
    for (const p of this.pets.values()) if (p.cover) disposeMesh(p.cover);
    this.pets.clear();
  }

  /** Builds one of each (warm-up). */
  warm(x: number, z: number): void {
    const { kit, pal } = this.q;
    const m = arcMesh(pal, COVER.r, Math.PI, { sp: COVER.sp, inner: COVER.inner, full: true });
    m.position.set(x, 0.04, z);
    kit.group.add(m);
    this.curl(x, z);
    this.echo(x, z, 0, 8, 8, 24);
  }
}
