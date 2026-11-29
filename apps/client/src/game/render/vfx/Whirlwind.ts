// Grakk's Whirlwind: any channelled ability. A funnel of golden blade streaks turns around the champion (gaps
// between the streaks keep him visible), the ground under it scuffs up dust and sparks fly off the rim; every tick
// flashes a blade arc, and when the spin ends the funnel bursts outward.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import { HOT, INK, color, flatMat, ribbonMat, type Kit } from "./kit.ts";

/** Funnel size as a share of the ability radius: narrow at the feet, wide at the top. */
const FUNNEL = { bottom: 0.25, top: 0.92, height: 2.4 };
/** Seconds to spin up. */
const SPIN_UP = 0.18;
/**
 * How much of the champion the whirl may cover: the ribbons' alpha (the inner funnel wraps him closest), the dust's,
 * the burst funnel's at its start, the tick arcs' (hot core, ability colour) and the gold light's intensity. Kept
 * low enough that his spin (body, axe, shield) reads through every phase.
 */
const ALPHA = { outer: 0.68, inner: 0.5, dust: 0.45, burst: 0.7, tickCore: 0.6, tickRim: 0.5 };
const GLOW = 45;
const BURST_FLASH = 110;
/** The gold disc a damage tick and the ultimate's announcement lay over the whirl (GameView), as an opacity. */
export const WHIRL_DISC = { tick: 0.12, announce: 0.22 };

interface Spin {
  group: THREE.Group;
  outer: THREE.Mesh;
  inner: THREE.Mesh;
  mats: THREE.ShaderMaterial[];
  age: number;
  x: number;
  z: number;
  r: number;
  col: [RGB, RGB];
  hex: THREE.Color;
}

export class Whirlwind {
  private readonly spins = new Map<number, Spin>();
  private readonly geo = new THREE.CylinderGeometry(1, FUNNEL.bottom / FUNNEL.top, 1, 48, 6, true);

  constructor(private readonly kit: Kit) {}

  /** Draws unit `id`'s whirl this frame. Fx calls it every frame while the channel lasts. */
  spin(id: number, x: number, z: number, radius: number, dt: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    let s = this.spins.get(id);
    if (!s) this.spins.set(id, (s = this.make(radius, col, hex)));
    s.age += dt;
    s.x = x;
    s.z = z;
    const up = Math.min(1, s.age / SPIN_UP);
    const ease = 1 - (1 - up) ** 3;
    s.group.position.set(x, 0, z);
    const w = radius * FUNNEL.top * (0.6 + 0.4 * ease);
    s.outer.scale.set(w, FUNNEL.height * ease, w);
    s.outer.position.y = (FUNNEL.height * ease) / 2 + 0.05;
    s.inner.scale.set(w * 0.72, FUNNEL.height * 0.85 * ease, w * 0.72);
    s.inner.position.y = (FUNNEL.height * 0.85 * ease) / 2 + 0.05;
    s.mats.forEach((m, i) => {
      m.uniforms.uTime!.value = this.kit.time;
      m.uniforms.uFade!.value = (i === 0 ? ALPHA.outer : ALPHA.inner) * up;
    });
    if (dt > 0) {
      const p = this.kit.particles;
      // Sparks thrown off the rim, tangentially, the way the ribbons and the champion turn (counter-clockwise seen
      // from above: rotation.y growing, which carries +x toward -z).
      for (let i = 0; i < 3; i++) {
        const a = rand(0, TAU);
        const rr = radius * rand(0.7, 0.95);
        p.emit(x + Math.cos(a) * rr, rand(0.3, 1.6), z + Math.sin(a) * rr, { spd: 7, dx: Math.sin(a), dz: -Math.cos(a), cone: 0.15, vy: 1, col: col[0], col2: col[1], life: 0.3, size: 0.32, drag: 2 });
      }
      // Dust kicked up at the feet, dragged around.
      if (Math.random() < dt * 16) {
        const a = rand(0, TAU);
        const rr = radius * rand(0.45, 0.8);
        const v = new THREE.Vector3(Math.sin(a) * 5, rand(0.4, 1.2), -Math.cos(a) * 5);
        this.kit.puff(x + Math.cos(a) * rr, 0.3, z + Math.sin(a) * rr, { v, life: 0.55, s0: 0.6, s1: 1.4, tint: 0xc9b28c, opacity: ALPHA.dust });
      }
    }
    this.kit.glow(x, 2, z, s.hex, GLOW);
  }

  private make(radius: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): Spin {
    const group = new THREE.Group();
    const main = color(hex);
    const outerMat = ribbonMat(HOT, main, INK, { count: 4, twist: 0.9, speed: 2.6, width: 0.44 });
    const innerMat = ribbonMat(HOT, color(col[0]), color(col[1]), { count: 3, twist: -0.6, speed: 3.6, width: 0.32 });
    const outer = new THREE.Mesh(this.geo, outerMat);
    const inner = new THREE.Mesh(this.geo, innerMat);
    outer.renderOrder = inner.renderOrder = 1;
    group.add(outer, inner);
    this.kit.group.add(group);
    return { group, outer, inner, mats: [outerMat, innerMat], age: 0, x: 0, z: 0, r: radius, col, hex: main };
  }

  /** A damage tick: a blade arc flashes around the rim. */
  tick(x: number, z: number, radius: number, hex: THREE.ColorRepresentation): void {
    this.kit.wave(x, z, radius * 0.7, radius * 1.05, 0.2, HOT, ALPHA.tickCore, false);
    this.kit.wave(x, z, radius * 0.85, radius, 0.26, hex, ALPHA.tickRim);
  }

  /** Every unit not in `alive` stopped spinning: its funnel bursts outward. */
  retain(alive: Set<number>): void {
    for (const [id, s] of this.spins) {
      if (alive.has(id)) continue;
      this.burst(s);
      this.drop(id, s);
    }
  }

  private burst(s: Spin): void {
    const kit = this.kit;
    // The funnel flies apart: it widens, lowers and fades.
    const mat = s.mats[0]!.clone();
    const ring = new THREE.Mesh(this.geo, mat);
    ring.position.set(s.x, 0, s.z);
    ring.renderOrder = 1;
    kit.fade(ring, [mat], 0.32, (k) => {
      const w = s.r * FUNNEL.top * (1 + 0.6 * k);
      const h = FUNNEL.height * (1 - 0.7 * k);
      ring.scale.set(w, h, w);
      ring.position.y = h / 2;
      mat.uniforms.uTime!.value = kit.time;
      mat.uniforms.uFade!.value = ALPHA.burst * (1 - k);
    });
    kit.wave(s.x, s.z, s.r * 0.5, s.r * 1.5, 0.35, s.hex, 0.9);
    kit.flash(s.x, 2, s.z, s.hex, BURST_FLASH, 0.3);
    kit.particles.emit(s.x, 1, s.z, { n: 40, spd: 9, up: 0.4, col: s.col[0], col2: s.col[1], life: 0.45, size: 0.45, drag: 3 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      kit.puff(s.x + Math.cos(a) * s.r * 0.5, 0.4, s.z + Math.sin(a) * s.r * 0.5, { v: new THREE.Vector3(Math.cos(a) * 4, 0.6, Math.sin(a) * 4), life: 0.6, s0: 0.8, s1: 1.7, tint: 0xc9b28c, opacity: ALPHA.dust });
    }
    // A last flat flash of the spin's reach.
    const disc = flatMat(s.hex, { additive: true, opacity: 0.35 });
    kit.decal(s.x, s.z, s.r, disc, 0.25, 0.06, 0);
  }

  private drop(id: number, s: Spin): void {
    this.kit.group.remove(s.group);
    for (const m of s.mats) m.dispose();
    this.spins.delete(id);
  }

  clear(): void {
    for (const [id, s] of this.spins) this.drop(id, s);
  }
}
