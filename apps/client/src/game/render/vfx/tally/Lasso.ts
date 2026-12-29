// Lasso (code; it was Wire Net, and keeps its wire). Through the short wind-up a glint of brass in her hand. In flight
// the loop, coiled: a small cone of brass wire spinning about its flight, a short patina tracer behind it (this module
// draws the projectile's head: no core). On the catch a flash and a ring of brass, and then the wire itself, a taut
// line from her hand to the catch's waist for as long as `tied` holds: dim while there is rope to spare, brighter and
// hotter the nearer the catch is to its end. When it snaps, a flash and a spray of brass where it broke, and the wire
// that is left coils round the catch's legs for the root: the tent and the net on the floor (the old Wire Net's).
// A loop that catches no one throws a few sparks where it falls.

import * as THREE from "three";
import { statusOf, type Projectile, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { FloorMesh } from "../earth.ts";
import { SHOT_Y, aimBeam, beam, flare, floorNet, mats2, muzzle, ring, setU, tent, type Beam, type Tent, type Tones } from "./parts.ts";

/** The coiled loop in flight: its size (share of the tent), how fast it spins (rad/s), how far behind the head it sits. */
const FOLDED = { size: 0.22, spin: 30, back: 0.3, trail: 0.9 };
/** The wire coiled round the legs for the root: floor radius (m), seconds to open, to sag and go out once the root is over. */
const OPEN = { r: 1.2, open: 0.14, slack: 0.35 };
/**
 * The wire while it holds: its width (m), the height of her hand and of the catch's waist (m), its brightness with rope
 * to spare and at the rope's end, and the share of the rope from which it starts to warm.
 */
const WIRE = { width: 0.06, hand: 1.25, waist: 1.0, slackGain: 0.35, tautGain: 1.6, warm: 0.7 };

interface Flying {
  tones: Tones;
  folded: Tent;
  trail: Beam;
  dist: number;
  seen: boolean;
}

interface Wire {
  beam: Beam;
  holder: number;
  tones: Tones;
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

export class Lasso {
  private readonly flying = new Map<number, Flying>();
  private readonly caught = new Map<number, Caught>();
  /** The wire to each champion `tied` by a lasso of this code, by that champion's id. */
  private readonly wires = new Map<number, Wire>();
  private readonly rooted: { unit: number; tones: Tones }[] = [];

  constructor(private readonly kit: Kit) {}

  /** Every frame of the wind-up: brass in her hand. */
  cast(x: number, z: number, dx: number, dz: number, t: Tones, hidden: boolean, dt: number, focus?: Readonly<THREE.Vector3>): void {
    if (hidden || dt <= 0) return;
    const m = focus ?? muzzle(x, z, dx, dz, 0.8);
    this.kit.particles.emit(m.x, m.y, m.z, { spd: 0.3, col: t.rgb.hot, col2: t.rgb.brass, life: 0.12, size: 0.16 });
  }

  fire(x: number, z: number, dx: number, dz: number, t: Tones): void {
    const m = muzzle(x, z, dx, dz, 0.8);
    flare(this.kit, m.x, m.y, m.z, 0.9, 0.08, t.hot);
  }

  fly(p: Projectile, x: number, z: number, dx: number, dz: number, t: Tones, dt: number, distance?: number): void {
    let f = this.flying.get(p.id);
    if (!f) {
      f = { tones: t, folded: tent(t), trail: beam(t, "patina", 0.1, 0.9, 1.2, 0.3), dist: 0, seen: true };
      setU(f.folded, "uA", 1.0);
      this.kit.group.add(f.folded, f.trail);
      this.flying.set(p.id, f);
    }
    f.seen = true;
    f.dist = distance ?? f.dist + p.speed * dt;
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

  /** Her loop stopped at (x, z): `hit` it caught something. */
  end(id: number, x: number, z: number, hit: boolean, t: Tones): void {
    this.dropFlying(id);
    if (!hit) {
      this.kit.particles.emit(x, 0.2, z, { n: 5, spd: 1.2, vy: 0.6, col: t.rgb.brass, col2: t.rgb.deep, life: 0.3, size: 0.14 });
      return;
    }
    flare(this.kit, x, SHOT_Y, z, 1.2, 0.1, t.hot);
    ring(this.kit, t, "brass", x, z, 0.3, 1.4, 0.25, 0.15, 0.6);
    this.kit.particles.emit(x, SHOT_Y, z, { n: 10, spd: 3, col: t.rgb.hot, col2: t.rgb.brass, life: 0.25, size: 0.18 });
  }

  /** The rope on `u` snapped: a flash and a spray of brass where it broke (only a wire drawn here). */
  snap(u: Unit, c: FxCtx): void {
    const t = this.wires.get(u.id)?.tones;
    if (!t || c.hidden.has(u.id)) return;
    const p = c.pos(u);
    flare(this.kit, p.x, WIRE.waist, p.z, 1.1, 0.1, t.hot);
    this.kit.particles.emit(p.x, WIRE.waist, p.z, { n: 12, spd: 3.5, vy: 1, col: t.rgb.hot, col2: t.rgb.brass, life: 0.3, size: 0.16 });
  }

  /** A root from her lasso's snap went on `unit`: the wire coils round its legs. */
  root(u: Unit, t: Tones): void {
    this.rooted.push({ unit: u.id, tones: t });
  }

  /**
   * The wire from `holder` to every champion it holds `tied` (from the state, every frame): taut and brighter the nearer
   * the catch is to the rope's end. `holds` says whether a holder's lasso is one of this code.
   */
  private hold(c: FxCtx, holds: (holder: Unit) => Tones | undefined): void {
    const seen = new Set<number>();
    for (const u of c.state.units) {
      const s = u.kind === "champion" ? statusOf(u, "tied") : undefined;
      if (!s || u.dead) continue;
      const holder = c.state.units.find((x) => x.id === s.source);
      const t = holder ? holds(holder) : undefined;
      if (!holder || !t) continue;
      seen.add(u.id);
      let w = this.wires.get(u.id);
      if (!w || w.holder !== holder.id) {
        if (w) this.dropWire(u.id, w);
        const b = beam(t, "wire", WIRE.width, WIRE.slackGain, 1.2, 0);
        setU(b, "uFlat", 1);
        this.kit.group.add(b);
        w = { beam: b, holder: holder.id, tones: t };
        this.wires.set(u.id, w);
      }
      const a = c.pos(holder);
      const b = c.pos(u);
      H.set(b.x, WIRE.waist, b.z);
      D.set(b.x - a.x, WIRE.waist - WIRE.hand, b.z - a.z);
      const len = D.length();
      D.multiplyScalar(1 / Math.max(len, 1e-4));
      aimBeam(w.beam, H, D, len);
      const share = s.amount > 0 ? Math.hypot(b.x - a.x, b.z - a.z) / s.amount : 0;
      const taut = Math.min(1, Math.max(0, (share - WIRE.warm) / (1 - WIRE.warm)));
      setU(w.beam, "uGain", WIRE.slackGain + (WIRE.tautGain - WIRE.slackGain) * taut);
      w.beam.visible = !c.hidden.has(u.id) && !c.hidden.has(holder.id);
    }
    for (const [id, w] of this.wires) if (!seen.has(id)) this.dropWire(id, w);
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

  frame(c: FxCtx, dt: number, holds: (holder: Unit) => Tones | undefined): void {
    for (const [id, f] of this.flying) {
      if (!f.seen) this.dropFlying(id);
      else f.seen = false;
    }
    this.hold(c, holds);
    // Each root from a snap coils the wire round its unit's legs.
    for (const r of this.rooted) this.catchOn(r.unit, r.tones, c);
    this.rooted.length = 0;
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

  private dropFlying(id: number): void {
    const f = this.flying.get(id);
    if (!f) return;
    this.kit.group.remove(f.folded, f.trail);
    f.folded.material.dispose();
    f.trail.material.dispose();
    this.flying.delete(id);
  }

  private dropWire(id: number, w: Wire): void {
    this.kit.group.remove(w.beam);
    w.beam.material.dispose();
    this.wires.delete(id);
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
    for (const [id, w] of this.wires) this.dropWire(id, w);
    this.rooted.length = 0;
  }

  warm(t: Tones): void {
    this.kit.group.add(tent(t), floorNet(t, OPEN.r), beam(t, "patina", 0.1, 0.9, 1.2, 0.3), beam(t, "wire", WIRE.width, WIRE.slackGain, 1.2, 0));
  }
}
