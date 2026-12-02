// Pyra's Wisp (code effect `pyra_wisp`, the companion's body): a living flame streaming upward with a hot heart and
// two embers turning around it; sent somewhere, it leaves a ribbon of flame; charged by her Firewall, it burns bigger
// and brighter. Its sparks fly as small fire bolts (FireShots.ts). Built by the companion's view (Units.ts) in place of
// a model, and updated by it every frame.

import * as THREE from "three";
import type { RGB } from "../gfx.ts";
import type { Particles } from "../Particles.ts";
import { tex } from "./kit.ts";
import { aimRibbon, fireBall, ribbon, type FireBall, type Ribbon } from "./light.ts";

/** The flame's radius (m), its tongue streaming up (in radii), how far below the body's middle it sits (m). */
const FLAME = { radius: 0.5, tail: 2.4, drop: 0.25 };
/** Charged by her Firewall: this much bigger. */
const CHARGED = 1.25;
/** Faster than this (m/s) it is flying somewhere, not drifting after her: it leaves a ribbon. */
const SENT = 4;
/** The ribbon behind it: width (m), longest (m). */
const TRAIL = { width: 0.5, length: 2 };
/** The two embers turning around it: how far out (m), turns a second. */
const ORBIT = { radius: 0.55, speed: 4 / (Math.PI * 2) };

export class WispBody {
  /** Added to the companion's body: it moves and bobs with it. */
  readonly group = new THREE.Group();
  private readonly flame: FireBall;
  private readonly heart: THREE.Sprite;
  /** In the world (its vertices are placed in the shader): the view adds it to the scene beside the body. */
  readonly trail: Ribbon;
  private readonly last = new THREE.Vector3();
  private dist = 0;
  private started = false;

  constructor(private readonly col: [RGB, RGB]) {
    this.flame = fireBall(col, { tail: FLAME.tail, steps: 20, gain: 0.85, flow: 6 });
    this.flame.rotation.x = Math.PI / 2;
    this.flame.position.y = -FLAME.drop;
    this.heart = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex().glow, color: 0xffe0a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.group.add(this.flame, this.heart);
    this.trail = ribbon(col, TRAIL.width, 0.6, 1.1, 0.4);
    this.trail.visible = false;
  }

  /** `at`: the body's middle in the world this frame. */
  update(at: THREE.Vector3, charged: boolean, time: number, dt: number, particles: Particles): void {
    const k = charged ? CHARGED : 1;
    this.flame.scale.setScalar(FLAME.radius * k);
    this.flame.material.uniforms.uTime!.value = time;
    this.flame.material.uniforms.uGain!.value = charged ? 1.05 : 0.85;
    this.heart.scale.setScalar((0.5 + 0.06 * Math.sin(time * 20)) * k);
    const step = this.started ? at.distanceTo(this.last) : 0;
    const speed = dt > 0 ? step / dt : 0;
    if (step > 0) {
      const dir = at.clone().sub(this.last).setY(0);
      if (dir.lengthSq() > 1e-6) {
        this.dist += step;
        aimRibbon(this.trail, at, dir.normalize(), Math.min(TRAIL.length, this.dist), this.dist, time);
      }
    }
    this.trail.visible = speed > SENT;
    if (!this.trail.visible) this.dist = 0;
    this.last.copy(at);
    this.started = true;
    if (dt > 0) {
      const a = time * ORBIT.speed * Math.PI * 2;
      for (const q of [a, a + Math.PI]) {
        particles.emit(at.x + Math.cos(q) * ORBIT.radius * k, at.y + Math.sin(q * 0.7) * 0.2, at.z + Math.sin(q) * ORBIT.radius * k, { spd: 0.1, col: [1, 0.95, 0.78], col2: this.col[0], life: 0.25, size: 0.25 });
      }
    }
  }

  dispose(): void {
    for (const m of [this.flame, this.trail]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.heart.material.dispose();
  }
}
