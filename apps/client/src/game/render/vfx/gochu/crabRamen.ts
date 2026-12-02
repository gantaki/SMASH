// Crab Ramen, drawn as light (it replaces the inked vfx/Ramen.ts for his kit): he throws his claws up, a column of heat
// going up. A pot of black cast iron (an object lit by the scene, noodles over its rim, broth glowing inside) falls from
// above and toward the camera, tumbling a little, steam tearing off it and broth spilling. Under it the floor counts the
// delay down: a shadow grows, a thin ring at the area's edge brightens and a second one closes in to the middle. The
// crash: a flash, a crown of broth and noodles, steam blown out in a ring, two rings and dust; the pot sinks into its own
// puddle, which is the broth pool its zone leaves (pools.ts).

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { smokeTexture } from "../light.ts";
import type { FloorMesh } from "../earth.ts";
import { DUST } from "./pinch.ts";
import { BROTH as BROTH_POOL } from "./pools.ts";
import { NOODLE, allMats, easeOut, flare, litMats, per, potMesh, rgbOf, ringMesh, sauce, setRing, stainMesh, steam, wave, type Pal, type Sauce, type Stain } from "./parts.ts";

/** Where the pot falls from, from the point it hits: high, and toward the camera, so it is seen from the side. */
const FROM = new THREE.Vector3(2.2, 10, 2.6);
/** The pot's size (1 m across its belly at 1). */
const POT_SCALE = 1.2;
/** Seconds the landed pot takes to sink into the broth, and how deep it goes (m). */
const SINK = { time: 1.4, hold: 1.6, depth: 1.2 };
/** The shadow's radius under the pot as it comes (m), from far to near. */
const SHADOW = { r0: 1.0, r1: 1.8 };
/** The countdown rings' width (m). */
const RINGS = { outer: 0.09, inner: 0.12 };

interface Fall {
  pot: THREE.Group;
  broth: Sauce;
  shadow: Stain;
  outer: FloorMesh;
  inner: FloorMesh;
  t: number;
  x: number;
  z: number;
  seen: number;
}

interface Sinking {
  pot: THREE.Group;
  broth: Sauce;
  t: number;
}

export class CrabRamen {
  private readonly falls = new Map<number, Fall>();
  private readonly sinking: Sinking[] = [];
  private frame = 0;

  constructor(private readonly kit: Kit) {}

  /** He winds up at (x, z), the wind-up `k` filled: heat going up from his claws. Every frame. */
  cast(x: number, z: number, dx: number, dz: number, k: number, p: Pal, dt: number): void {
    const hx = x + dx * 0.4;
    const hz = z + dz * 0.4;
    this.kit.glow(hx, 1.5, hz, p.mid, 10 * k);
    for (let i = per(dt, 1); i-- > 0; ) this.kit.particles.emit(hx, 1.5, hz, { spd: 0.5, vy: 5, col: rgbOf(p.core), col2: rgbOf(p.yel), life: 0.35, size: 0.24, jit: 0.3 });
  }

  /** The ultimate goes off from (x, z) toward (dx, dz): the heat leaps up, a ring goes out from him. */
  fire(x: number, z: number, dx: number, dz: number, p: Pal): void {
    const kit = this.kit;
    const hx = x + dx * 0.4;
    const hz = z + dz * 0.4;
    flare(kit, hx, 1.9, hz, 1.8, 0.16, p.core);
    kit.particles.emit(hx, 1.5, hz, { n: 16, spd: 1, vy: 9, col: rgbOf(p.core), col2: rgbOf(p.yel), life: 0.4, size: 0.24, jit: 0.3 });
    steam(kit, hx, 1.8, hz, 0.4, 1.2, { life: 0.8, op: 0.3 });
    wave(kit, x, z, 0.6, 3.2, 0.45, p, 0.3, 0.6);
  }

  /** The pot of ground `id` falling on (x, z), radius `r`, `t` of `delay` seconds in. Every frame. */
  fall(id: number, x: number, z: number, r: number, t: number, delay: number, p: Pal, broth: Pal, dt: number): void {
    const kit = this.kit;
    let f = this.falls.get(id);
    if (!f) {
      const b = sauce(0.9, broth, { ...BROTH_POOL.sauce, noodleF: 6.5, wob: 0.05, glow: 1.2, flow: 0.4, op: 1 });
      const pot = potMesh(litMats(p), b, POT_SCALE);
      const shadow = stainMesh(p, 0);
      shadow.position.set(x, 0.03, z);
      const outer = ringMesh(p, 0.35);
      const inner = ringMesh(p, 0.35);
      outer.position.set(x, 0.05, z);
      inner.position.set(x, 0.05, z);
      kit.group.add(pot, shadow, outer, inner);
      this.falls.set(id, (f = { pot, broth: b, shadow, outer, inner, t, x, z, seen: 0 }));
    }
    f.seen = this.frame;
    // The sim moves in ticks: a local clock, pulled back when it drifts.
    f.t += dt;
    if (Math.abs(f.t - t) > 0.1) f.t = t;
    const k = Math.min(1, Math.max(0, f.t / delay));
    const at = new THREE.Vector3(x, 0, z).addScaledVector(FROM, 1 - k * k);
    f.pot.position.copy(at);
    f.pot.rotation.set(0.5 * (1 - k), k * 1.5, -0.4 * (1 - k));
    f.broth.material.uniforms.uTime!.value = kit.time;
    for (let i = per(dt, 0.7); i-- > 0; ) steam(kit, at.x + rand(-0.5, 0.5), at.y + 1.2, at.z + rand(-0.5, 0.5), 0.5, 1.6, { life: 0.7, op: 0.38, v: new THREE.Vector3(0, 2.5, 0) });
    for (let i = per(dt, 1); i-- > 0; ) kit.particles.emit(at.x + rand(-0.6, 0.6), at.y + 0.9, at.z + rand(-0.6, 0.6), { spd: 0.5, vy: 2, col: rgbOf(broth.core), col2: rgbOf(broth.edge), life: 0.5, size: 0.2, grav: 4 });
    kit.glow(at.x, at.y + 1, at.z, p.mid, 8);
    f.shadow.scale.setScalar(SHADOW.r0 + (SHADOW.r1 - SHADOW.r0) * k);
    f.shadow.material.uniforms.uA!.value = 0.15 + 0.4 * k * k;
    setRing(f.outer, r, RINGS.outer, 0.2 + 0.45 * k);
    setRing(f.inner, r * (1 - k) + 0.2, RINGS.inner, 0.55);
  }

  /** The pot of ground `id` crashes on (x, z), radius `r`. */
  land(id: number, x: number, z: number, r: number, p: Pal, broth: Pal): void {
    const kit = this.kit;
    const f = this.falls.get(id);
    if (f) {
      this.falls.delete(id);
      this.dropFloor(f);
      f.pot.position.set(x, 0, z);
      f.pot.rotation.set(0, 1.5, 0);
      this.sinking.push({ pot: f.pot, broth: f.broth, t: 0 });
    }
    kit.flash(x, 1.2, z, p.mid, 140, 0.5);
    flare(kit, x, 1.0, z, 5, 0.22, p.core);
    wave(kit, x, z, 0.6, r + 0.4, 0.45, p, 0.35, 1.0);
    wave(kit, x, z, 0.3, r * 0.7, 0.3, p, 0.25, 0.8);
    kit.particles.emit(x, 1.0, z, { n: 70, spd: 9, up: 1.2, vy: 3.5, col: rgbOf(broth.core), col2: rgbOf(broth.edge), life: 0.9, size: 0.34, drag: 1.5, grav: 10, jit: 1.2 });
    kit.particles.emit(x, 1.0, z, { n: 24, spd: 6, up: 1.4, vy: 4, col: rgbOf(new THREE.Color(NOODLE)), col2: rgbOf(p.yel), life: 0.8, size: 0.2, grav: 10, jit: 1 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rand(-0.2, 0.2);
      steam(kit, x + Math.cos(a) * 1.2, 0.6, z + Math.sin(a) * 1.2, 1.2, rand(3, 3.8), { life: rand(1.4, 1.9), op: 0.46, v: new THREE.Vector3(Math.cos(a) * 3, rand(1, 2), Math.sin(a) * 3), delay: rand(0, 0.08), lift: 0.2 });
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + rand(-0.2, 0.2);
      kit.puff(x + Math.cos(a) * r * 0.8, 0.35, z + Math.sin(a) * r * 0.8, { v: new THREE.Vector3(Math.cos(a) * 3, 0.5, Math.sin(a) * 3), life: 0.9, s0: 0.8, s1: 2, tint: DUST, opacity: 0.25, map: smokeTexture() });
    }
  }

  /** Drops the falls whose grounds are gone without a crash; sinks the landed pots. Once a frame, after the falls. */
  update(dt: number): void {
    for (const [id, f] of this.falls) {
      if (f.seen === this.frame) continue;
      this.falls.delete(id);
      this.dropFloor(f);
      this.dropPot(f.pot, f.broth);
    }
    for (let i = this.sinking.length - 1; i >= 0; i--) {
      const s = this.sinking[i]!;
      s.t += dt;
      const q = s.t / SINK.time;
      s.pot.position.y = -SINK.depth * easeOut(Math.min(1, q)) * Math.min(1, q * 1.5);
      s.pot.rotation.z = 0.1 * Math.sin(q * 3);
      s.broth.material.uniforms.uTime!.value = this.kit.time;
      if (s.t >= SINK.hold) {
        this.dropPot(s.pot, s.broth);
        this.sinking.splice(i, 1);
      }
    }
    this.frame++;
  }

  private dropFloor(f: Fall): void {
    for (const o of [f.shadow, f.outer, f.inner]) {
      o.removeFromParent();
      for (const m of allMats(o)) m.dispose();
    }
  }

  private dropPot(pot: THREE.Group, broth: Sauce): void {
    pot.removeFromParent();
    broth.material.dispose();
  }

  clear(): void {
    for (const f of this.falls.values()) {
      this.dropFloor(f);
      this.dropPot(f.pot, f.broth);
    }
    for (const s of this.sinking) this.dropPot(s.pot, s.broth);
    this.falls.clear();
    this.sinking.length = 0;
  }
}
