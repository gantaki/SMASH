// Wire Net (code: it had nothing of its own). Through the short wind-up a glint of brass in her hand. In flight, the
// net folded: a small cone of brass wire spinning about its flight, a short patina tracer behind it (this module draws
// the projectile's head: no core). On the hit it opens over the enemy and drops as a tent, diamonds of wire with knots
// and a weighted hem, and the same net opens on the floor under it, for as long as the root holds. Then it sags, dims
// and goes out, brass sparks falling off its hem. A net that hits no one (a crate, a wall) spills open on the floor.

import * as THREE from "three";
import { statusOf, type Projectile, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { FloorMesh } from "../earth.ts";
import { SHOT_Y, aimBeam, beam, flare, floorNet, mats2, muzzle, ring, setU, tent, type Beam, type Tent, type Tones } from "./parts.ts";

/** The folded net in flight: its size (share of the tent), how fast it spins (rad/s), how far behind the head it sits. */
const FOLDED = { size: 0.22, spin: 30, back: 0.3, trail: 0.9 };
/** The open net: floor radius (m), seconds to open, to sag and go out once the root is over. */
const OPEN = { r: 1.2, open: 0.14, slack: 0.35 };
/** A net that caught no one: seconds it lies open on the floor. */
const SPILL = 0.5;
/** A hit this near a unit rooted in the same batch (m) is that root's net. */
const CATCH = 2;

interface Flying {
  tones: Tones;
  folded: Tent;
  trail: Beam;
  dist: number;
  seen: boolean;
}

interface Caught {
  tones: Tones;
  unit: number;
  tent: Tent;
  floor: FloorMesh;
  t: number;
  /** Seconds since the root ended (-1: holding). */
  slack: number;
  x: number;
  z: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const D = new THREE.Vector3();
const H = new THREE.Vector3();
const Q = new THREE.Quaternion();
const SPINQ = new THREE.Quaternion();

export class WireNet {
  private readonly flying = new Map<number, Flying>();
  private readonly caught = new Map<number, Caught>();
  /** Where her nets hit this frame, waiting for the root that follows (same batch). */
  private readonly landed: { x: number; z: number; tones: Tones }[] = [];
  private readonly rooted: { unit: number; tones: Tones }[] = [];

  constructor(private readonly kit: Kit) {}

  /** Every frame of the wind-up: brass in her hand. */
  cast(x: number, z: number, dx: number, dz: number, t: Tones, hidden: boolean, dt: number): void {
    if (hidden || dt <= 0) return;
    const m = muzzle(x, z, dx, dz, 0.8);
    this.kit.particles.emit(m.x, m.y, m.z, { spd: 0.3, col: t.rgb.hot, col2: t.rgb.brass, life: 0.12, size: 0.16 });
  }

  fire(x: number, z: number, dx: number, dz: number, t: Tones): void {
    const m = muzzle(x, z, dx, dz, 0.8);
    flare(this.kit, m.x, m.y, m.z, 0.9, 0.08, t.hot);
  }

  fly(p: Projectile, x: number, z: number, dx: number, dz: number, t: Tones, dt: number): void {
    let f = this.flying.get(p.id);
    if (!f) {
      f = { tones: t, folded: tent(t), trail: beam(t, "patina", 0.1, 0.9, 1.2, 0.3), dist: 0, seen: true };
      setU(f.folded, "uA", 1.0);
      this.kit.group.add(f.folded, f.trail);
      this.flying.set(p.id, f);
    }
    f.seen = true;
    f.dist += p.speed * dt;
    D.set(dx, 0, dz);
    const head = H.set(x, SHOT_Y, z);
    // Apex forward, spinning about its flight.
    Q.setFromUnitVectors(UP, D);
    SPINQ.setFromAxisAngle(UP, f.dist * (FOLDED.spin / Math.max(p.speed, 1)));
    f.folded.quaternion.copy(Q).multiply(SPINQ);
    f.folded.scale.setScalar(FOLDED.size);
    f.folded.position.copy(head).addScaledVector(D, -FOLDED.back);
    aimBeam(f.trail, head.addScaledVector(D, -FOLDED.back * 0.9), D, Math.min(FOLDED.trail, f.dist));
  }

  /** Her net stopped at (x, z): `hit` it caught something. */
  end(id: number, x: number, z: number, hit: boolean, t: Tones): void {
    this.dropFlying(id);
    if (!hit) {
      this.spill(x, z, t);
      return;
    }
    flare(this.kit, x, SHOT_Y, z, 1.2, 0.1, t.hot);
    ring(this.kit, t, "brass", x, z, 0.3, 1.4, 0.25, 0.15, 0.6);
    this.kit.particles.emit(x, SHOT_Y, z, { n: 10, spd: 3, col: t.rgb.hot, col2: t.rgb.brass, life: 0.25, size: 0.18 });
    this.landed.push({ x, z, tones: t });
  }

  /** A root from her net went on `unit` (before or after the hit in the same batch: they are paired in `frame`). */
  root(u: Unit, t: Tones): void {
    this.rooted.push({ unit: u.id, tones: t });
  }

  private catchOn(id: number, t: Tones, c: FxCtx): void {
    const u = c.state.units.find((x) => x.id === id);
    if (!u) return;
    const old = this.caught.get(id);
    if (old) this.dropCaught(id, old);
    const p = c.pos(u);
    const tn = tent(t);
    const fl = floorNet(t, OPEN.r);
    this.kit.group.add(tn, fl);
    this.caught.set(id, { tones: t, unit: id, tent: tn, floor: fl, t: 0, slack: -1, x: p.x, z: p.z });
  }

  frame(c: FxCtx, dt: number): void {
    for (const [id, f] of this.flying) {
      if (!f.seen) this.dropFlying(id);
      else f.seen = false;
    }
    // Each root opens the net over its unit; a net that hit and rooted no one (a crate, an immune foe) spills.
    for (const r of this.rooted) {
      this.catchOn(r.unit, r.tones, c);
      const u = c.state.units.find((x) => x.id === r.unit);
      let best = -1;
      for (let i = 0; i < this.landed.length; i++) {
        const l = this.landed[i]!;
        if (u && Math.hypot(l.x - u.x, l.z - u.z) < CATCH && (best < 0 || Math.hypot(l.x - u.x, l.z - u.z) < Math.hypot(this.landed[best]!.x - u.x, this.landed[best]!.z - u.z))) best = i;
      }
      if (best >= 0) this.landed.splice(best, 1);
    }
    this.rooted.length = 0;
    for (const l of this.landed) this.spill(l.x, l.z, l.tones);
    this.landed.length = 0;
    for (const [id, n] of this.caught) {
      const u = c.state.units.find((x) => x.id === id);
      n.t += dt;
      const holding = !!u && !u.dead && !!statusOf(u, "root");
      if (!holding && n.slack < 0) n.slack = 0;
      else if (n.slack >= 0) n.slack += dt;
      if (u && holding) {
        const p = c.pos(u);
        n.x = p.x;
        n.z = p.z;
      }
      const open = 1 - (1 - Math.min(1, n.t / OPEN.open)) ** 3;
      const slack = n.slack < 0 ? 0 : Math.min(1, n.slack / OPEN.slack);
      const w = 0.3 + 0.75 * open + 0.25 * slack;
      n.tent.position.set(n.x, 0.6 * (1 - open), n.z);
      n.tent.rotation.y = n.t * 0.4;
      n.tent.scale.set(w, (0.3 + 0.75 * open) * (1 - 0.45 * slack), w);
      setU(n.tent, "uA", n.t < 0.12 ? 1.2 : 0.9 * (1 - slack));
      n.floor.position.set(n.x, 0.04, n.z);
      setU(n.floor, "uOpen", open);
      setU(n.floor, "uA", 0.7 * (1 - slack));
      const hidden = c.hidden.has(id);
      n.tent.visible = n.floor.visible = !hidden;
      // Brass sparks off its hem as it goes out.
      if (slack > 0 && dt > 0 && !hidden && Math.random() < 0.6) {
        const a = rand(0, TAU);
        this.kit.particles.emit(n.x + Math.cos(a) * 1.05, 0.1, n.z + Math.sin(a) * 1.05, { spd: 0.3, vy: 0.4, col: n.tones.rgb.brass, col2: n.tones.rgb.deep, life: 0.3, size: 0.14 });
      }
      if (slack >= 1) this.dropCaught(id, n);
    }
  }

  /** The net opens on the floor and goes out. */
  private spill(x: number, z: number, t: Tones): void {
    const fl = floorNet(t, OPEN.r * 0.85);
    fl.position.set(x, 0.04, z);
    this.kit.fade(fl, mats2(fl), SPILL, (k) => {
      setU(fl, "uOpen", 1 - (1 - Math.min(1, k * 4)) ** 3);
      setU(fl, "uA", 0.6 * (1 - k));
    });
  }

  private dropFlying(id: number): void {
    const f = this.flying.get(id);
    if (!f) return;
    this.kit.group.remove(f.folded, f.trail);
    f.folded.material.dispose();
    f.trail.material.dispose();
    this.flying.delete(id);
  }

  private dropCaught(id: number, n: Caught): void {
    this.kit.group.remove(n.tent, n.floor);
    n.tent.material.dispose();
    for (const m of mats2(n.floor)) m.dispose();
    this.caught.delete(id);
  }

  clear(): void {
    for (const id of [...this.flying.keys()]) this.dropFlying(id);
    for (const [id, n] of this.caught) this.dropCaught(id, n);
    this.landed.length = 0;
    this.rooted.length = 0;
  }

  warm(t: Tones): void {
    this.kit.group.add(tent(t), floorNet(t, OPEN.r), beam(t, "patina", 0.1, 0.9, 1.2, 0.3));
    this.spill(0, 0, t);
  }
}
