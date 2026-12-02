// Grakk's Axe Throw and its EX, Hooked Axe (a hybrid: the Spine throw and hit stay, the view draws the spinning axe).
// In flight a streak of gold air flows behind the axe (its noise pinned to the path, faint, fading along its length),
// steel sparks fly off the spinning edge, a little light rides it. Where it lands: a flare, sparks thrown back along the
// flight, a ring. Hooked Axe: a chain of gold links is drawn taut from his hand to whoever it hooked for as long as the
// drag lasts, links sliding toward him as the chain is hauled in; a flash at his hand as it bites, then it goes slack.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { tex } from "../kit.ts";
import { earthRing, mats } from "../earth.ts";
import { flareAt } from "../light.ts";
import { hand } from "./Cleave.ts";
import { aimLine, beam, dim, grakkPal, steel, streak, type Strip } from "./parts.ts";

/** Height the axe flies at (the view's projectiles fly at 1.15 m). */
const FLY_Y = 1.15;
/** The streak: its longest (m), its width, its gain; seconds it fades once the axe is down. */
const TRAIL = { len: 2.4, width: 0.75, gain: 0.45, headSoft: 0.5, fade: 0.2 };
/** Sparks a second off the spinning edge, and the edge's reach from the axe's middle (m). */
const SPARK_RATE = 50;
const EDGE = 0.5;
const AXE_GLOW = 14;
/** The light in his hand at the end of the wind-up. */
const HAND_GLOW = 12;
/** The chain: width (m), link length (m), how fast its links slide toward him while hauled (m/s), seconds it goes slack. */
const CHAIN = { width: 0.2, link: 0.32, haul: 9, slack: 0.3 };

interface Flight {
  trail: Strip;
  run: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
  owner: number;
  seen: boolean;
}

interface Chain {
  strip: Strip;
  owner: number;
  target: number;
  /** Seconds since it bit; how long it is held taut. */
  t: number;
  hold: number;
  col: [RGB, RGB];
  hex: THREE.ColorRepresentation;
}

export class AxeThrow {
  private readonly flights = new Map<number, Flight>();
  private readonly chains: Chain[] = [];
  private readonly head = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  /** The wind-up, `k` (0 to 1) filled, of a champion drawn at (x, z) aiming along (dx, dz): light gathers in his hand. */
  windUp(x: number, z: number, dx: number, dz: number, k: number, hex: THREE.ColorRepresentation): void {
    const h = hand(x, z, Math.atan2(dx, dz), 1, 1.2);
    this.kit.glow(h.x, h.y, h.z, hex, HAND_GLOW * k);
  }

  /** Who threw the axe `id` still in flight (or seen last frame), or −1. */
  ownerOf(id: number): number {
    return this.flights.get(id)?.owner ?? -1;
  }

  /** Projectile `id` of `owner` drawn at (x, z), flying along (dx, dz). Every frame of its flight. */
  fly(id: number, owner: number, x: number, z: number, dx: number, dz: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number, dt: number): void {
    const kit = this.kit;
    let f = this.flights.get(id);
    if (!f) {
      const trail = streak(grakkPal(col, hex), TRAIL.width, { taper: 0.8, gain: TRAIL.gain, headSoft: TRAIL.headSoft });
      kit.group.add(trail);
      this.flights.set(id, (f = { trail, run: 0, x, z, dx, dz, owner, seen: true }));
    }
    f.run += Math.hypot(x - f.x, z - f.z);
    f.x = x;
    f.z = z;
    f.dx = dx;
    f.dz = dz;
    f.seen = true;
    aimLine(f.trail, this.head.set(x, FLY_Y, z), this.dir.set(dx, 0, dz), Math.min(f.run, TRAIL.len), f.run, time);
    if (dt > 0 && Math.random() < dt * SPARK_RATE) {
      const a = Math.random() * Math.PI * 2;
      kit.particles.emit(x + Math.cos(a) * EDGE, FLY_Y, z + Math.sin(a) * EDGE, { spd: 1.2, dx: -Math.sin(a), dz: Math.cos(a), cone: 0.5, col: steel(col), col2: col[1], life: 0.25, size: 0.2, jit: 0.1 });
    }
    kit.glow(x, FLY_Y, z, hex, AXE_GLOW);
  }

  /** The axe `id` came down at (x, z) on someone: a flare, sparks back along its flight, a ring. */
  hit(id: number, x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const f = this.flights.get(id);
    const bx = f ? -f.dx : 0;
    const bz = f ? -f.dz : 0;
    flareAt(kit, tex().glow, x, 1.1, z, 2.2, 0.15, dim(hex));
    kit.particles.emit(x, 1.1, z, { n: 18, spd: 7, dx: bx, dz: bz, cone: 0.9, up: 0.4, vy: 1.5, col: steel(col), col2: col[1], life: 0.35, size: 0.22, drag: 3, grav: 6 });
    earthRing(kit, x, z, 0.2, 1.1, 0.3, grakkPal(col, hex), 0.2, 0.7, 0.45);
  }

  /** The Hooked Axe bit `target` and drags it `hold` seconds toward `owner`: the chain between them. */
  hook(owner: number, target: number, hold: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const strip = beam(grakkPal(col, hex), CHAIN.width, { chain: true, link: CHAIN.link, taper: 0, gain: 1.1 });
    this.kit.group.add(strip);
    this.chains.push({ strip, owner, target, t: 0, hold, col, hex });
  }

  /**
   * Every frame, after the flights: the chains follow both ends (`at` gives where a unit is drawn and which way it
   * faces, or null when it is gone or the fog hides it); flights not drawn this frame fade out.
   */
  frame(at: (id: number) => { x: number; z: number; face: number } | null, time: number, dt: number): void {
    const kit = this.kit;
    for (const [id, f] of this.flights) {
      if (f.seen) {
        f.seen = false;
        continue;
      }
      this.flights.delete(id);
      const tr = f.trail;
      tr.removeFromParent();
      kit.fade(tr, mats(tr), TRAIL.fade, (k) => {
        tr.material.uniforms.uFade!.value = 1 - k;
        tr.material.uniforms.uTime!.value = kit.time;
      });
    }
    for (let i = this.chains.length - 1; i >= 0; i--) {
      const c = this.chains[i]!;
      const was = c.t;
      c.t += dt;
      const o = at(c.owner);
      const t = at(c.target);
      const done = c.t >= c.hold + CHAIN.slack;
      if (done || !o || !t) {
        this.drop(i);
        continue;
      }
      const h = hand(o.x, o.z, Math.atan2(t.x - o.x, t.z - o.z), 1, 1.2);
      if (was === 0) {
        kit.flash(h.x, h.y, h.z, c.hex, 22, 0.25);
        flareAt(kit, tex().glow, h.x, h.y, h.z, 1.6, 0.15, dim(c.hex));
      }
      this.head.set(t.x, 1.1, t.z);
      this.dir.copy(this.head).sub(h);
      const len = this.dir.length();
      this.dir.divideScalar(len || 1);
      aimLine(c.strip, this.head, this.dir, len, 0, time);
      const u = c.strip.material.uniforms;
      u.uLen!.value = len;
      // Hauled in: the links slide toward him while the drag lasts.
      u.uScroll!.value = Math.min(c.t, c.hold) * CHAIN.haul;
      u.uFade!.value = c.t < c.hold ? 1 : Math.max(0, 1 - (c.t - c.hold) / CHAIN.slack);
      if (dt > 0 && Math.random() < dt * 30) {
        const q = Math.random();
        kit.particles.emit(h.x + (t.x - h.x) * q, h.y + (1.1 - h.y) * q, h.z + (t.z - h.z) * q, { spd: 0.4, col: steel(c.col), col2: c.col[0], life: 0.2, size: 0.16 });
      }
    }
  }

  private drop(i: number): void {
    const c = this.chains[i]!;
    c.strip.removeFromParent();
    c.strip.material.dispose();
    this.chains.splice(i, 1);
  }

  clear(): void {
    for (const f of this.flights.values()) {
      f.trail.removeFromParent();
      f.trail.material.dispose();
    }
    this.flights.clear();
    for (let i = this.chains.length - 1; i >= 0; i--) this.drop(i);
  }
}
