// Hush's Lantern Moth (code effect `hush_lantern`, the companion's). The game draws the moth itself, its glowing bulb,
// and its reach on the floor (Units.ts); this is the light around it. Sent: a string of pollen behind it. Hanging, it
// lights its lantern: a soft cone of light falls from the bulb to the floor, on the floor a pool of light brighter in
// the middle with shadows of dust drifting over it, pollen settling in the beam, a soft halo round the bulb. Fed by her
// dust: the lantern flares and burns a step brighter (its light from the sim). When it goes, the light dies.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { count, glowSprite, lightCone, lightPool, mats, motes, setU, wave, type FloorMesh, type Pal, type Pools } from "./parts.ts";

/**
 * Where its bulb hangs (m up): the companion view hangs the moth at 1.8 m with its bulb a little under it. The cone's
 * foot, as a share of the light's reach.
 */
const BULB_Y = 1.55;
const CONE_FOOT = 0.88;
/** Seconds its light takes to come on and to die. */
const LIGHT = { on: 0.3, off: 0.5 };
/** The pool: its strength at the lantern's base and at its most, its rim (the view draws the line of reach). */
const POOL = { base: 0.25, fed: 0.2, rim: 0.2, under: 0.7 };
/** The halo round the bulb (m), pollen settling in the beam and trailing it when sent (a second). */
const HALO = { size: [0.9, 2.3] as const, opacity: [0.35, 0.3] as const };
const POLLEN = { beam: 42, sent: 40 };
/** The lamp under it, scaled by its light. */
const LAMP = { base: 3, lit: 5 };

interface View {
  pool: FloorMesh;
  cone: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  halo: THREE.Sprite;
  life: number;
  /** Seconds since it was last fed (Infinity: not yet). */
  fed: number;
  frame: number;
  hanging: boolean;
  p: Pal;
}

export class Lantern {
  private readonly views = new Map<number, View>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  private view(unit: number, radius: number, p: Pal, frame: number): View {
    let v = this.views.get(unit);
    if (!v) {
      const pool = lightPool(p, radius, { rim: POOL.rim, under: POOL.under });
      setU(pool, "uFill", 1);
      const cone = lightCone(p);
      cone.scale.set(radius * CONE_FOOT, BULB_Y, radius * CONE_FOOT);
      const halo = glowSprite(p.main, 0);
      this.kit.group.add(pool, cone, halo);
      this.views.set(unit, (v = { pool, cone, halo, life: 0, fed: Infinity, frame, hanging: true, p }));
    }
    return v;
  }

  /**
   * Companion `unit` drawn at (x, z): `hanging` its light, `sent` flying to its point, `k` its light's strength (0 at
   * its base, 1 at its most), `radius` its reach. Every frame it is on the field and seen.
   */
  hold(unit: number, x: number, z: number, hanging: boolean, sent: boolean, k: number, radius: number, p: Pal, frame: number, time: number, dt: number): void {
    if (sent && dt > 0) for (let i = count(POLLEN.sent, dt); i > 0; i--) motes(this.kit, p, x, BULB_Y - 0.1, z, { spd: 0.2, vy: -0.2, life: 0.6, size: 0.12 });
    if (!hanging && !this.views.has(unit)) return;
    const v = this.view(unit, radius, p, frame);
    v.frame = frame;
    v.hanging = hanging;
    v.life = hanging ? Math.min(1, v.life + dt / LIGHT.on) : Math.max(0, v.life - dt / LIGHT.off);
    v.fed += dt;
    const flare = Number.isFinite(v.fed) ? Math.exp(-v.fed * 6) : 0;
    const life = v.life;
    v.pool.position.set(x, 0.04, z);
    v.cone.position.set(x, BULB_Y, z);
    v.halo.position.set(x, BULB_Y, z);
    setU(v.pool, "uA", life * (POOL.base + POOL.fed * k));
    setU(v.pool, "uK", k);
    setU(v.pool, "uTime", time);
    setU(v.pool, "uBurst", 0.35 * Math.exp(-v.fed * 5) * life);
    setU(v.cone, "uA", life * (0.2 + 0.15 * k) + 0.35 * flare);
    setU(v.cone, "uTime", time);
    const bulb = 1 + 0.3 * k + 0.4 * flare;
    v.halo.scale.setScalar((HALO.size[0] + (HALO.size[1] - HALO.size[0]) * life) * bulb * 0.6);
    v.halo.material.opacity = (HALO.opacity[0] + HALO.opacity[1] * life) * Math.min(1, life * 3);
    v.pool.visible = v.cone.visible = v.halo.visible = life > 0;
    if (life > 0) this.kit.glow(x, BULB_Y, z, p.hex, (LAMP.base + LAMP.lit * life) * (1 + 0.5 * k));
    // Pollen settling in the beam.
    if (life > 0) {
      for (let i = count(POLLEN.beam * life, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const q = Math.sqrt(Math.random()) * radius * 0.37;
        motes(this.kit, p, x + Math.cos(a) * q, rand(0.6, 1.6), z + Math.sin(a) * q, { spd: 0.05, vy: -0.3, life: 1.3, size: rand(0.1, 0.15), drag: 0, col2: p.fox });
      }
    }
  }

  /** It began to hang its light at (x, z) out to `radius`. */
  lit(x: number, z: number, radius: number, p: Pal): void {
    wave(this.kit, p, x, z, 0.4, radius, 0.5, 0.25, 0.55);
    this.pools.glow.flare(x, BULB_Y, z, 1.8, 0.2, p.hot);
  }

  /** Her dust fed companion `unit` at (x, z): it flares up. */
  feed(unit: number, x: number, z: number, radius: number, p: Pal): void {
    const v = this.views.get(unit);
    if (v) v.fed = 0;
    this.kit.flash(x, BULB_Y + 0.25, z, p.hex, 14, 0.4);
    this.pools.glow.flare(x, BULB_Y, z, 2.4, 0.22, p.hot);
    motes(this.kit, p, x, BULB_Y + 0.1, z, { n: 16, spd: 2, vy: 0.6, col2: p.fox, life: 0.5, size: 0.17 });
    wave(this.kit, p, x, z, radius * 0.43, radius, 0.45, 0.2, 0.45);
  }

  /** It came beside her (summoned) or left the field at (x, z): a handful of pollen. */
  puff(x: number, z: number, rising: boolean, p: Pal): void {
    motes(this.kit, p, x, BULB_Y, z, { n: rising ? 16 : 20, spd: rising ? 0.8 : 1.6, vy: rising ? 1.2 : 0.2, life: 0.7, size: 0.15, jit: 0.4 });
  }

  /** The lanterns not drawn this frame (gone, hidden by the fog) go out at once. */
  endFrame(frame: number): void {
    for (const [id, v] of this.views) if (v.frame !== frame || (v.life <= 0 && !v.hanging)) this.drop(id, v);
  }

  private drop(id: number, v: View): void {
    this.kit.group.remove(v.pool, v.cone, v.halo);
    for (const m of [...mats(v.pool), v.cone.material, v.halo.material]) m.dispose();
    this.views.delete(id);
  }

  clear(): void {
    for (const [id, v] of this.views) this.drop(id, v);
  }

  warm(p: Pal): void {
    this.hold(-1, 0, 0, true, false, 0.5, 3.5, p, 0, 0, 0.1);
    this.lit(0, 0, 3.5, p);
    this.feed(-1, 0, 0, 3.5, p);
    this.puff(0, 0, true, p);
  }
}
