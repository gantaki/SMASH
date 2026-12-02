// Hush's Flit (code effect `hush_flit`). The wind-up: her wings fold, dust drawn in to her, the lantern flares. Where she
// leaves she breaks into a cloud of grey dust as wide as the puff: grey billows that hold their shape (normal blend),
// her lantern's light glowing soft deep in it (the one ray-marched volume, few steps), pollen settling; it hangs most
// of the blind and thins. The way she went: a short string of scales. Where she lands: a soft ring and a handful of
// pollen. A foe blinded in it: a soot haze at its eyes.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { count, dustCloud, easeOut, gather, motes, wave, type Dust, type Pal, type Pools } from "./parts.ts";

/** The cloud: how long it hangs as a share of the blind it puts on, how thick, its light (gain), how it rolls. */
const CLOUD = { ofBlind: 0.9, gain: 0.15, flow: 0.25, dens: 0.6, alpha: 0.85, y: 1 };
/** Grey billows of the cloud, and the pollen settling in it (a second). */
const BILLOWS = 20;
const SETTLE = 36;
/** The haze at a blinded foe's eyes: a puff every this many seconds. */
const HAZE = 0.14;
/** The lamp on the wind-up, the flash where she leaves. */
const LAMP = { windUp: 8, leave: 14 };

interface Cloud {
  mesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  x: number;
  z: number;
  r: number;
  t: number;
  life: number;
  p: Pal;
}

export class Flit {
  private readonly clouds: Cloud[] = [];
  /** Clouds built once and reused (two Hush can puff at once). */
  private readonly spare: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>[] = [];
  private readonly haze = new Map<number, number>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** Winding up at (x, z), `k` filled: dust drawn in to her, her lantern brightening. */
  windUp(x: number, z: number, k: number, p: Pal, dt: number): void {
    this.kit.glow(x, 1.2, z, p.hex, LAMP.windUp * (0.35 + 0.65 * k));
    for (let i = count(110, dt); i > 0; i--) gather(this.kit, p, x, rand(0.5, 1.6), z, 0.9, 1.4, 0.2, { size: 0.14 });
  }

  /** She blinked from (fromX, fromZ) to (toX, toZ); `seen`: the viewer sees where she lands (the fog). */
  /** Her blink: the way she went only when both ends are seen (it would point into the fog), the landing where it is. */
  blink(fromX: number, fromZ: number, toX: number, toZ: number, seenFrom: boolean, seenTo: boolean, p: Pal): void {
    if (!seenTo) return;
    // The way she went: a short string of scales between the two points.
    for (let i = 1; i < 12 && seenFrom; i++) {
      const k = i / 12;
      motes(this.kit, p, fromX + (toX - fromX) * k, 1 + 0.25 * Math.sin(i * 0.9), fromZ + (toZ - fromZ) * k, { spd: 0.15, vy: -0.1, life: 0.5 + i * 0.02, size: 0.13 });
    }
    wave(this.kit, p, toX, toZ, 0.3, 1.3, 0.35, 0.18, 0.6);
    this.pools.glow.flare(toX, 1.1, toZ, 1.4, 0.18, p.hot);
    motes(this.kit, p, toX, 1, toZ, { n: 14, spd: 1.6, vy: 0.3, drag: 2, life: 0.6, size: 0.15, jit: 0.5 });
  }

  /** Her puff of dust at (x, z), radius `r`, for a blind of `blind` seconds. Always drawn: it says where she left from. */
  puff(x: number, z: number, r: number, blind: number, p: Pal, d: Dust): void {
    this.kit.flash(x, 1.2, z, p.hex, LAMP.leave, 0.4);
    const mesh = this.spare.pop() ?? dustCloud(p, CLOUD);
    mesh.position.set(x, CLOUD.y, z);
    mesh.visible = true;
    this.kit.group.add(mesh);
    this.clouds.push({ mesh, x, z, r, t: 0, life: blind * CLOUD.ofBlind, p });
    for (let i = 0; i < BILLOWS; i++) {
      const a = rand(0, TAU);
      const q = Math.sqrt(Math.random()) * r * 0.7;
      this.pools.ash.puff(x + Math.cos(a) * q, rand(0.4, 1.6), z + Math.sin(a) * q, Math.cos(a) * 1.2, 0.25, Math.sin(a) * 1.2, rand(1.6, 2.0), rand(1.1, 1.4), rand(2.0, 2.6), 0.6, i % 3 ? d.light : d.darker, rand(0, 0.05));
    }
    motes(this.kit, p, x, 1, z, { n: SETTLE, spd: 3, up: 0.4, vy: 0.4, drag: 2.4, life: 1.2, size: 0.16, jit: 1.2 });
  }

  /** A unit blinded by her at (x, z): a soot haze at its eyes; `k` of the blind left. Call every frame. */
  blinded(unit: number, x: number, z: number, k: number, d: Dust, dt: number): void {
    const t = (this.haze.get(unit) ?? HAZE) + dt;
    if (t < HAZE) {
      this.haze.set(unit, t);
      return;
    }
    this.haze.set(unit, 0);
    this.pools.ash.puff(x + rand(-0.3, 0.3), 1.8, z + 0.25, rand(-0.2, 0.2), 0.05, rand(-0.1, 0.1), 0.9, 0.8, 1.4, 0.5 * Math.min(1, k * 5), d.haze);
  }

  frame(time: number, dt: number): void {
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i]!;
      c.t += dt;
      const k = c.t / c.life;
      const u = c.mesh.material.uniforms;
      u.uTime!.value = time;
      u.uA!.value = Math.min(1, c.t / 0.12) * (k < 0.5 ? 1 : Math.max(0, 1 - (k - 0.5) / 0.5)) * CLOUD.alpha;
      c.mesh.scale.setScalar(c.r * (0.75 + 0.25 * easeOut(c.t / 0.4)));
      // Pollen sifting down through it.
      for (let n = count(36 * (1 - k), dt); n > 0; n--) {
        const a = rand(0, TAU);
        const q = Math.sqrt(Math.random()) * c.r * 0.8;
        motes(this.kit, c.p, c.x + Math.cos(a) * q, rand(0.6, 1.8), c.z + Math.sin(a) * q, { spd: 0.05, vy: -0.25, life: 1, size: 0.13, drag: 0 });
      }
      if (k >= 1) {
        this.kit.group.remove(c.mesh);
        this.spare.push(c.mesh);
        this.clouds.splice(i, 1);
      }
    }
  }

  /** Forgets the haze timers of units no longer blinded. */
  retainHaze(blind: ReadonlySet<number>): void {
    for (const id of this.haze.keys()) if (!blind.has(id)) this.haze.delete(id);
  }

  clear(): void {
    for (const c of this.clouds) {
      this.kit.group.remove(c.mesh);
      this.spare.push(c.mesh);
    }
    this.clouds.length = 0;
    this.haze.clear();
  }

  warm(p: Pal, d: Dust): void {
    this.puff(0, 0, 2.5, 2, p, d);
    this.blink(0, 0, 4, 0, true, true, p);
  }
}
