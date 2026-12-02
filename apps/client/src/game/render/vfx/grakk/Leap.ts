// Grakk's Leap (a hybrid: the Spine landing stays). The push-off: a ring and dust at his feet. In the air a faint flow
// of gold air follows his arc (its noise pinned to the path, fading along its length), steel sparks fall from him, and
// motes of gold gather round the landing circle, closing in to its edge as he comes down. The landing: the ground cracks
// across the circle and cools in a second, a ring goes out, dust rolls out in a ring, navy smoke, grit, sparks.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { tex } from "../kit.ts";
import { chipMaterial, chips, dustRing, earthRing, mats, split } from "../earth.ts";
import { flareAt, smokeTexture } from "../light.ts";
import { arcStreak, dim, grakkPal, setArc, SMOKE, steel, type Strip } from "./parts.ts";

/** The body's arc as the view draws it (Units.ts: sin(k·π)·2 m), and the height of his middle above his feet. */
const ARC_H = 2;
const BODY_Y = 1;
/** The flow of air: width (m), gain, the share of the jump it trails, seconds it fades once he is down. */
const TRAIL = { width: 1.0, gain: 0.32, span: 0.35, fade: 0.25, headSoft: 0.6 };
/** Sparks a second falling from him; motes a second round the landing circle, from this share of its radius. */
const SPARK_RATE = 90;
const MOTE_RATE = 40;
const MOTE_FROM = 0.3;
/** The landing: seconds its cracks take to cool and go. */
const CRACK = { dur: 1.1, open: 0.08, cool: 0.6 };

interface Jump {
  trail: Strip;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  k: number;
  seen: boolean;
}

export class Leap {
  private readonly jumps = new Map<number, Jump>();

  constructor(private readonly kit: Kit) {}

  /**
   * Unit `id` leaps from (x0, z0) to (x1, z1), `k` (0 to 1) of the way, landing on a circle of radius `r`; `hidden`: the
   * fog hides him (the landing circle, a danger, still shows). Every frame of the leap.
   */
  fly(id: number, x0: number, z0: number, x1: number, z1: number, k: number, r: number, hidden: boolean, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number, dt: number): void {
    const kit = this.kit;
    let j = this.jumps.get(id);
    if (!j) {
      const pal = grakkPal(col, hex);
      const trail = arcStreak(pal, TRAIL.width, ARC_H, BODY_Y, { taper: 0.5, gain: TRAIL.gain, headSoft: TRAIL.headSoft });
      kit.group.add(trail);
      this.jumps.set(id, (j = { trail, x0, z0, x1, z1, k, seen: true }));
      if (!hidden) {
        earthRing(kit, x0, z0, 0.3, 1.6, 0.3, pal, 0.22, 0.7, 0.45);
        dustRing(kit, x0, z0, 0.6, 7, { speed: 2, life: 0.7, size: [0.6, 1.4], opacity: 0.3 });
      }
    }
    j.k = k;
    j.seen = true;
    j.trail.visible = !hidden;
    setArc(j.trail, x0, z0, x1, z1, Math.max(0, k - TRAIL.span), k, time);
    const hx = x0 + (x1 - x0) * k;
    const hz = z0 + (z1 - z0) * k;
    const hy = BODY_Y + ARC_H * Math.sin(Math.PI * k);
    if (dt > 0 && !hidden && Math.random() < dt * SPARK_RATE) kit.particles.emit(hx, hy, hz, { spd: 1, vy: -2, col: steel(col), col2: col[0], life: 0.4, size: 0.22, grav: 8, jit: 0.4 });
    if (dt > 0 && Math.random() < dt * MOTE_RATE) {
      const a = rand(0, TAU);
      const rr = r * (MOTE_FROM + (1 - MOTE_FROM) * k);
      kit.particles.emit(x1 + Math.cos(a) * rr, 0.08, z1 + Math.sin(a) * rr, { spd: 0, col: col[0], col2: col[1], life: 0.25, size: 0.24 });
    }
  }

  /** He came down at (x, z) on a circle of radius `r`. */
  land(x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const pal = grakkPal(col, hex);
    kit.flash(x, 1, z, hex, 35, 0.4);
    flareAt(kit, tex().glow, x, 0.6, z, 2.6, 0.18, dim(hex));
    split(kit, x, z, r, pal, { ...CRACK, darkPass: 0.55 });
    earthRing(kit, x, z, 0.4, r * 1.17, 0.35, pal, 0.3, 0.75, 0.5);
    dustRing(kit, x, z, r * 0.5, 12, { speed: 4, life: 0.85, size: [0.7, 1.7], opacity: 0.32 });
    chips(kit, x, 0.2, z, 8, chipMaterial(), { r: r * 0.3, speed: [2, 4.5], up: [4, 7], size: [0.1, 0.22], life: [0.6, 0.9] });
    for (let i = 0; i < 4; i++) kit.puff(x + rand(-0.6, 0.6), 0.6, z + rand(-0.6, 0.6), { v: new THREE.Vector3(rand(-1, 1), 1.4, rand(-1, 1)), life: 1.1, s0: 0.8, s1: 2, tint: SMOKE, opacity: 0.32, map: smokeTexture(), lift: 0.05 });
    kit.particles.emit(x, 0.3, z, { n: 40, spd: 8, up: 0.6, col: steel(col), col2: col[1], life: 0.45, size: 0.24, drag: 2.5 });
  }

  /** Every frame, after the leaps: a leap not drawn this frame has landed, its flow of air fades. */
  frame(): void {
    const kit = this.kit;
    for (const [id, j] of this.jumps) {
      if (j.seen) {
        j.seen = false;
        continue;
      }
      this.jumps.delete(id);
      const tr = j.trail;
      kit.fade(tr, mats(tr), TRAIL.fade, (k) => {
        tr.material.uniforms.uFade!.value = 1 - k;
        tr.material.uniforms.uTime!.value = kit.time;
        // The tail catches up with the head as it fades.
        tr.material.uniforms.uK0!.value = Math.min(1, Math.max(0, 1 - TRAIL.span) + TRAIL.span * k);
        tr.material.uniforms.uK1!.value = 1;
      });
    }
  }

  clear(): void {
    for (const j of this.jumps.values()) {
      j.trail.removeFromParent();
      j.trail.material.dispose();
    }
    this.jumps.clear();
  }
}
