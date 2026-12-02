// Spicy Tteokbokki: in his claw through the wind-up, a rice cake glazed in sauce, steaming. It flies tumbling: cream
// with a glaze glowing coral, a ribbon of heat behind it (its noise pinned to the path, pink at its core), wisps of
// steam and drops of sauce coming off. Where it lands: a splash of sauce (cream and pink drops), a splat of glossy sauce
// on the floor, a puff of steam. The burn it leaves is drawn with the burns of his kit (index.ts).

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { aimRibbon, ribbon, type Ribbon } from "../light.ts";
import { hand } from "./pinch.ts";
import { TTEOK, chiliSparks, easeOut3, flare, litMats, per, rgbOf, sauce, sauceGeos, setPal, steam, trailPal, type Pal } from "./parts.ts";

/** The ribbon: width (m), how long it grows behind the cake (m), how fast the cake tumbles (rad per metre). */
const TRAIL = { w: 0.45, len: 2.4, gain: 0.3, soft: 0.8 };
const TUMBLE = 1.6;
/** Seconds the ribbon takes to fade once the cake has landed. */
const TRAIL_FADE = 0.25;
/** The splat of sauce: radius (m), how long it lasts (s). */
const SPLAT = { r: 1.0, dur: 2.4 };
/** Frames a shot's direction is kept after its last draw, for its end event. */
const ENDED_FRAMES = 30;

interface Held {
  cake: THREE.Mesh;
  seen: number;
}

interface Flight {
  cake: THREE.Mesh;
  trail: Ribbon;
  dist: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
  seen: number;
}

export class Tteokbokki {
  private readonly held = new Map<number, Held>();
  private readonly flights = new Map<number, Flight>();
  /** Which way the shots that just ended were flying (their end event may come a frame after the last draw). */
  private readonly ended = new Map<number, { dx: number; dz: number; frame: number }>();
  private frame = 0;

  constructor(private readonly kit: Kit) {}

  /** In the claw of unit `id` at (x, z) aiming (dx, dz), the wind-up `k` filled. Every frame of the wind-up. */
  hold(id: number, x: number, z: number, dx: number, dz: number, k: number, p: Pal, dt: number): void {
    let h = this.held.get(id);
    if (!h) {
      const cake = new THREE.Mesh(TTEOK, litMats(p).tteok);
      this.kit.group.add(cake);
      this.held.set(id, (h = { cake, seen: 0 }));
    }
    h.seen = this.frame;
    const at = hand(x, z, Math.atan2(dx, dz));
    h.cake.position.copy(at);
    h.cake.rotation.set(0, Math.atan2(dx, dz), k * 1.3);
    this.kit.glow(at.x, at.y, at.z, p.mid, 6 * k);
    for (let i = per(dt, 0.25); i-- > 0; ) steam(this.kit, at.x, at.y + 0.2, at.z, 0.2, 0.7, { life: 0.7, op: 0.3 });
  }

  /** Released from (x, z) toward (dx, dz): a flare and sparks at the claw. */
  release(x: number, z: number, dx: number, dz: number, p: Pal): void {
    const at = hand(x, z, Math.atan2(dx, dz));
    flare(this.kit, at.x, at.y, at.z, 1.4, 0.12, p.core);
    chiliSparks(this.kit, at.x, at.y, at.z, 8, dx, dz, p, 5);
  }

  /** Projectile `id` in flight at (x, y, z) along (dx, dz). Every frame. */
  fly(id: number, x: number, y: number, z: number, dx: number, dz: number, time: number, p: Pal, dt: number): void {
    const kit = this.kit;
    let f = this.flights.get(id);
    if (!f) {
      const cake = new THREE.Mesh(TTEOK, litMats(p).tteok);
      const trail = ribbon([rgbOf(p.yel), rgbOf(p.edge)], TRAIL.w, 0.7, TRAIL.gain, TRAIL.soft);
      setPal(trail.material, trailPal(p));
      kit.group.add(cake, trail);
      this.flights.set(id, (f = { cake, trail, dist: 0, x, z, dx, dz, seen: 0 }));
    } else f.dist += Math.hypot(x - f.x, z - f.z);
    Object.assign(f, { x, z, dx, dz, seen: this.frame });
    f.cake.position.set(x, y, z);
    f.cake.rotation.set(-f.dist * TUMBLE, Math.atan2(dx, dz), 0.3, "YXZ");
    aimRibbon(f.trail, f.cake.position, new THREE.Vector3(dx, 0, dz), Math.min(f.dist, TRAIL.len), f.dist, time);
    f.trail.material.uniforms.uFade!.value = 1;
    kit.glow(x, y, z, p.mid, 8);
    for (let i = per(dt, 0.5); i-- > 0; ) steam(kit, x - dx * 0.2, y + 0.1, z - dz * 0.2, 0.2, 0.8, { life: 0.6, op: 0.32, v: new THREE.Vector3(-dx * 0.6 + rand(-0.2, 0.2), 0.9, -dz * 0.6 + rand(-0.2, 0.2)) });
    for (let i = per(dt, 0.6); i-- > 0; ) kit.particles.emit(x, y, z, { spd: 0.6, vy: -0.5, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.35, size: 0.16, grav: 6, jit: 0.2 });
  }

  /** Which way projectile `id` was flying when last drawn. */
  dirOf(id: number): { dx: number; dz: number } | undefined {
    const f = this.flights.get(id) ?? this.ended.get(id);
    return f ? { dx: f.dx, dz: f.dz } : undefined;
  }

  /** It landed at (x, z) flying along (dx, dz): on a body (`hit`) or on a wall, or it ran out. */
  land(x: number, z: number, dx: number, dz: number, hit: boolean, p: Pal): void {
    const kit = this.kit;
    const y = 1.15;
    flare(kit, x, y, z, hit ? 2.4 : 1.4, 0.16, p.core);
    if (hit) kit.flash(x, 1.1, z, p.mid, 35, 0.3);
    kit.particles.emit(x, y, z, { n: hit ? 18 : 10, spd: 5, up: 0.8, vy: 2, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.5, size: 0.24, grav: 9, dx: -dx, dz: -dz, cone: 1.2 });
    kit.particles.emit(x, y, z, { n: hit ? 10 : 6, spd: 4, up: 0.6, vy: 1.5, col: rgbOf(p.yel), col2: rgbOf(p.edge), life: 0.55, size: 0.16, grav: 9 });
    const r = SPLAT.r * (hit ? 1 : 0.7);
    const s = sauce(r, p, { wob: 0.6, fleck: 0.6, op: 0.9 });
    s.position.set(x + dx * 0.3, 0.035, z + dz * 0.3);
    s.rotation.y = rand(0, TAU);
    const u = s.material.uniforms;
    kit.fade(s, [s.material], SPLAT.dur, (k) => {
      u.uTime!.value = kit.time;
      u.uA!.value = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      s.scale.setScalar(r * (0.4 + 0.6 * easeOut3(k * 8)));
    }, sauceGeos(s));
    for (let i = 0; i < (hit ? 5 : 3); i++) steam(kit, x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), 0.6, 2.0, { life: 1.2, op: 0.42, v: new THREE.Vector3(rand(-0.8, 0.8), 1.1, rand(-0.8, 0.8)) });
  }

  /** Drops the cakes no wind-up held and fades the ribbons of the shots that are gone. Once a frame, after the draws. */
  retain(): void {
    for (const [id, h] of this.held) {
      if (h.seen === this.frame) continue;
      h.cake.removeFromParent();
      this.held.delete(id);
    }
    for (const [id, f] of this.flights) {
      if (f.seen === this.frame) continue;
      this.flights.delete(id);
      this.ended.set(id, { dx: f.dx, dz: f.dz, frame: this.frame });
      f.cake.removeFromParent();
      const trail = f.trail;
      trail.removeFromParent();
      const u = trail.material.uniforms;
      this.kit.fade(trail, [trail.material], TRAIL_FADE, (k) => (u.uFade!.value = 1 - k), [trail.geometry]);
    }
    for (const [id, e] of this.ended) if (this.frame - e.frame > ENDED_FRAMES) this.ended.delete(id);
    this.frame++;
  }

  clear(): void {
    this.ended.clear();
    for (const h of this.held.values()) h.cake.removeFromParent();
    for (const f of this.flights.values()) {
      f.cake.removeFromParent();
      f.trail.removeFromParent();
      f.trail.material.dispose();
      f.trail.geometry.dispose();
    }
    this.held.clear();
    this.flights.clear();
  }
}
