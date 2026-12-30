// Pyra's shots drawn as light (code effects `pyra_fire_bolt`, `pyra_fireball`, and her Wisp's sparks): in flight a
// ray-marched ball of fire streaming back with a ribbon of flame behind it (a heavy shot: wider, with smoke); a
// Fireball gathered in her hand through its wind-up; its blast a ball of fire that cools, a ring and cracks of fire.
// A shot kindled by her Firewall burns bigger and brighter. Where a bolt lands is its Spine effect (a hybrid).

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import { sparkStep, tex, type Kit } from "./kit.ts";
import { aimRibbon, fireBall, flareAt, ribbon, ringWave, scorch, smokeTexture, type FireBall, type Ribbon } from "./light.ts";

/** The ball's radius and its ribbon's width, in core sizes (the projectile's `visual.size`). */
const HEAD = 1.15;
const WIDTH = 1.7;
/** The ribbon's longest, in core sizes (a bolt's 0.24 m core trails 2.2 m; it is shorter until it has flown that far). */
const LENGTH = 9;
/** Kindled by her Firewall: this much bigger. */
const KINDLED = 1.3;
/** Seconds: a ribbon drawn in after its shot is gone. */
const COLLAPSE = 0.12;
/** The Fireball in her hand: its radius at the end of the wind-up (m), and where the hand is from her middle (m). */
const GATHER = { radius: 0.45, forward: 0.6, height: 1.35 };
/** The blast: radius in core sizes, the seconds it lasts. */
const BLAST = { size: 3.1, time: 0.44 };

interface Flight {
  sparkPhase: number;
  head: FireBall;
  trail: Ribbon;
  /** Frame it was last drawn: one not drawn this frame has landed or gone. */
  frame: number;
  dist: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
  heavy: boolean;
  col: [RGB, RGB];
}

interface Gather {
  sparkPhase: number;
  ball: FireBall;
  frame: number;
}

export class FireShots {
  private readonly flights = new Map<number, Flight>();
  private readonly gathers = new Map<number, Gather>();
  private frame = 0;

  constructor(private readonly kit: Kit) {}

  /** Projectile `id` at (x, y, z), flying along (dx, dz) (a unit vector), its core `size` m. Every frame while it flies. */
  fly(id: number, x: number, y: number, z: number, dx: number, dz: number, size: number, heavy: boolean, kindled: boolean, col: [RGB, RGB], dt: number, distance?: number): void {
    let f = this.flights.get(id);
    const s = size * (kindled ? KINDLED : 1) * (heavy ? 1.13 : 1.08);
    if (!f) {
      const head = fireBall(col, { tail: 2.4, steps: heavy ? 22 : 16, gain: heavy ? 1.1 : 1.2, flow: heavy ? 7 : 9 });
      const trail = ribbon(col, s * WIDTH, 0.57, heavy ? 0.92 : 1.05);
      this.kit.group.add(head, trail);
      this.flights.set(id, (f = { head, trail, sparkPhase: 0.5, frame: this.frame, dist: 0, x, z, dx, dz, heavy, col }));
    }
    f.dist = distance ?? f.dist + Math.hypot(x - f.x, z - f.z);
    Object.assign(f, { frame: this.frame, x, z, dx, dz });
    const time = this.kit.time;
    f.head.position.set(x, y, z);
    f.head.scale.setScalar(s * HEAD);
    f.head.lookAt(x + dx, y, z + dz);
    f.head.material.uniforms.uTime!.value = time;
    f.trail.material.uniforms.uW!.value = s * WIDTH;
    aimRibbon(f.trail, f.head.position, new THREE.Vector3(dx, 0, dz), Math.min(f.dist, s * LENGTH), f.dist, time);
    if (dt > 0) {
      if (sparkStep(f, dt)) this.kit.particles.emit(x, y, z, { n: heavy ? 2 : 1, spd: heavy ? 1 : 0.6, col: [1, 0.92, 0.7], col2: col[1], life: heavy ? 0.4 : 0.25, size: heavy ? 0.45 : 0.3, jit: s });
      if (heavy && Math.random() < dt * 14) {
        this.kit.puff(x - dx, y + 0.2, z - dz, { v: new THREE.Vector3(-dx * 0.8, 0.6, -dz * 0.8), life: 0.7, s0: 0.5, s1: 1.3, tint: 0x5a4840, opacity: 0.25, map: smokeTexture() });
      }
    }
  }

  /** Champion `id` winding up a Fireball at (x, z), facing (dx, dz), `k` of the way. Every frame of the wind-up. */
  gather(id: number, x: number, z: number, dx: number, dz: number, k: number, col: [RGB, RGB], dt: number, focus?: Readonly<THREE.Vector3>): void {
    let g = this.gathers.get(id);
    if (!g) {
      const ball = fireBall(col, { tail: 1.4, steps: 18, gain: 1.1, flow: 4 });
      ball.rotation.x = Math.PI / 2;
      this.kit.group.add(ball);
      this.gathers.set(id, (g = { ball, sparkPhase: 0.5, frame: this.frame }));
    }
    g.frame = this.frame;
    const hx = focus?.x ?? x + dx * GATHER.forward;
    const hy = focus?.y ?? GATHER.height;
    const hz = focus?.z ?? z + dz * GATHER.forward;
    g.ball.position.set(hx, hy, hz);
    g.ball.scale.setScalar(0.08 + (GATHER.radius - 0.08) * k * k);
    g.ball.material.uniforms.uTime!.value = this.kit.time;
    if (sparkStep(g, dt)) {
      // Sparks drawn in to the hand, turning as they come.
      for (let i = 0; i < 3; i++) {
        const a = rand(0, TAU);
        const r = rand(0.8, 1.4);
        const px = hx + Math.cos(a) * r;
        const py = hy + rand(-0.5, 0.5);
        const pz = hz + Math.sin(a) * r;
        // Toward the hand and a little around it: the spread keeps a quarter of its sideways drift.
        this.kit.particles.emit(px, py, pz, { spd: r * 3.2, dx: (hx - px) / r, dz: (hz - pz) / r, cone: 0.25, vy: (hy - py) * 3.2, col: [1, 0.95, 0.78], col2: col[0], life: 0.28, size: 0.3 });
      }
    }
  }

  /** A heavy shot's blast at (x, z), its core `size` m. */
  blast(x: number, z: number, size: number, col: [RGB, RGB], shielded = false): void {
    const kit = this.kit;
    const r = size * BLAST.size;
    if (!shielded) flareAt(kit, tex().glow, x, 1.15, z, r * 2.25, 0.115);
    const ball = fireBall(col, { tail: 1.6, steps: 32, gain: shielded ? 0.17 : 0.49, flow: 1.4 });
    kit.silhouettes.protect(ball.material);
    ball.rotation.x = Math.PI / 2;
    const bu = ball.material.uniforms;
    bu.uMid!.value.set(0xff6817);
    bu.uYel!.value.set(0xffac22);
    kit.fade(ball, [ball.material], BLAST.time, (k) => {
      ball.scale.setScalar(r * (0.3 + 0.7 * (1 - (1 - Math.min(1, k * 3)) ** 3)));
      if (shielded) ball.scale.multiplyScalar(0.56);
      ball.position.set(x, 0.5 + 0.36 * k * r, z);
      bu.uAge!.value = 0.08 + 0.95 * k;
      bu.uTime!.value = kit.time;
    }, [ball.geometry]);
    ringWave(kit, x, z, r * 0.25, r * 1.7, 0.4, col, 0.3, 1);
    scorch(kit, x, z, r * 1.07, 1.4, col);
    kit.particles.emit(x, 1.15, z, { n: shielded ? 7 : 24, spd: 7, up: 1, vy: 2, col: [1, 0.95, 0.78], col2: col[0], life: 0.36, size: 0.36, drag: 1.6, grav: 6 });
    const smoke = smokeTexture();
    for (let i = 0; i < 3; i++) {
      kit.puff(x + rand(-0.5, 0.5), 1.6, z + rand(-0.5, 0.5), { v: new THREE.Vector3(rand(-1, 1), rand(1.5, 2.5), rand(-1, 1)), life: 1, s0: 0.8, s1: 2, tint: 0x5a4840, opacity: 0.25, delay: 0.2, map: smoke });
    }
  }

  /**
   * After every frame's draws: a shot not drawn this frame is gone, its ribbon drawn in after it; a wind-up not drawn
   * this frame has ended (the shot it made takes over).
   */
  endFrame(): void {
    for (const [id, f] of this.flights) {
      if (f.frame === this.frame) continue;
      this.flights.delete(id);
      this.kit.group.remove(f.head);
      f.head.geometry.dispose();
      f.head.material.dispose();
      const len = f.trail.material.uniforms.uLen!.value as number;
      const head = new THREE.Vector3(f.x, f.head.position.y, f.z);
      const dir = new THREE.Vector3(f.dx, 0, f.dz);
      this.kit.group.remove(f.trail);
      this.kit.fade(f.trail, [f.trail.material], COLLAPSE, (k) => {
        aimRibbon(f.trail, head, dir, len * (1 - k) ** 2, f.dist, this.kit.time);
      }, [f.trail.geometry]);
    }
    for (const [id, g] of this.gathers) {
      if (g.frame === this.frame) continue;
      this.gathers.delete(id);
      this.kit.group.remove(g.ball);
      g.ball.geometry.dispose();
      g.ball.material.dispose();
    }
    this.frame++;
  }

  clear(): void {
    for (const f of this.flights.values()) {
      this.kit.group.remove(f.head, f.trail);
      for (const m of [f.head, f.trail]) {
        m.geometry.dispose();
        m.material.dispose();
      }
    }
    for (const g of this.gathers.values()) {
      this.kit.group.remove(g.ball);
      g.ball.geometry.dispose();
      g.ball.material.dispose();
    }
    this.flights.clear();
    this.gathers.clear();
  }
}
