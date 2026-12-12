// Pyra's Meteor: any falling ground AoE that does not leave a zone behind. Drawn as light (docs/VFX_GUIDE.md §0).
// Fall: a rock of dark crust with lava glowing in its cracks, lit like an object (no ink), wrapped in a ray-marched
// comet head with a ribbon of flame behind it, diving in from the upper right so the whole fall stays in frame. The
// floor under it warms and its cracks begin to glow, and rings of light close in on the point, faster as it comes.
// Impact: a flash, a ball of fire that grows, rises and cools to dark red, two soft shockwaves, cracks of fire in the
// floor that cool over their char, burning debris and soft smoke.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import { fling, type FlingItem } from "./earth.ts";
import { HOT, tex, type Kit } from "./kit.ts";
import { aimRibbon, cracks, fireBall, flareAt, lavaRockMaterial, ribbon, ringWave, scorch, smokeTexture, type Cracks, type FireBall, type Ribbon } from "./light.ts";

/**
 * Where the rock comes from, relative to the impact point: high, to the right and toward the camera (which always
 * sits on +z), so the whole fall stays in frame and reads as a dive from the upper right.
 */
const FROM = new THREE.Vector3(5, 14, 6);
const BACK = FROM.clone().normalize();
const ROCK_SIZE = 0.95;
/** The comet head around the rock (radius, m) and its flames streaming back (in head radii). */
const HEAD = { radius: 1.25, tail: 2.6 };
/** The ribbon of flame behind it: width, and its length at the start and end of the fall (m). */
const TRAIL = { width: 1.5, from: 6, to: 11 };
/** Rings closing in on the point during the fall: how many (they come faster, on the square of the fall). */
const RINGS = 6;
/** Seconds: the fireball, the cracks in the floor. */
const BLAST_TIME = 1.0;
const CRATER_TIME = 1.8;
/** The fireball's radius, in impact radii. */
const BLAST_SIZE = 0.83;

interface Fall {
  group: THREE.Group;
  rock: THREE.Mesh;
  head: FireBall;
  trail: Ribbon;
  heat: Cracks;
  /** Local clock: advanced every frame for a smooth fall, pulled back to the sim's when it drifts. */
  t: number;
  /** Rings sent so far. */
  rings: number;
  col: [RGB, RGB];
  spin: THREE.Vector3;
}

export class Meteor {
  private readonly falls = new Map<number, Fall>();
  /** A lumpy icosahedron; its displacement is a function of position, so shared vertices stay together. */
  private readonly rockGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const d = Math.sin(v.x * 3.1 + 0.7) * Math.sin(v.y * 2.7 + 1.3) * Math.sin(v.z * 3.7 + 0.3) + 0.5 * Math.sin(v.x * 7.3 - v.z * 5.1);
      v.multiplyScalar(1 + 0.16 * d);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  })();
  private readonly rockMat = lavaRockMaterial(2.2);
  /** Debris glows less than the rock: it is cooling as it flies. */
  private readonly chipMat = lavaRockMaterial(1.3);

  constructor(private readonly kit: Kit) {}

  // ---------- the fall ----------

  /** Draws the rock of ground effect `id` at sim time `t` of its `delay`. Fx calls it every frame while it falls. */
  fall(id: number, x: number, z: number, radius: number, t: number, delay: number, dt: number, col: [RGB, RGB]): void {
    let f = this.falls.get(id);
    if (!f) this.falls.set(id, (f = this.makeFall(x, z, radius, col, t, delay)));
    f.t += dt;
    if (Math.abs(f.t - t) > 0.1) f.t = t;
    const k = Math.min(1, f.t / delay);
    const time = this.kit.time;
    // Accelerates into the ground.
    const left = 1 - (0.55 * k + 0.45 * k * k);
    const p = new THREE.Vector3(x + FROM.x * left, FROM.y * left + ROCK_SIZE * 0.6, z + FROM.z * left);
    f.rock.position.copy(p);
    f.rock.rotation.x += f.spin.x * dt;
    f.rock.rotation.y += f.spin.y * dt;
    f.rock.rotation.z += f.spin.z * dt;
    f.head.position.copy(p);
    f.head.lookAt(p.x - BACK.x, p.y - BACK.y, p.z - BACK.z);
    f.head.material.uniforms.uTime!.value = time;
    const ahead = BACK.clone().negate();
    aimRibbon(f.trail, p.clone().addScaledVector(BACK, 0.4), ahead, TRAIL.from + (TRAIL.to - TRAIL.from) * k, -left * FROM.length(), time);
    const hu = f.heat.material.uniforms;
    hu.uTime!.value = time;
    hu.uWarm!.value = 0.55 * k * k;
    hu.uCrack!.value = 0.45 * k ** 3;
    // Rings of light close in on the point, more of them as it comes: a count-down to the impact.
    const due = Math.floor(k * k * RINGS);
    for (; f.rings < due; f.rings++) ringWave(this.kit, x, z, radius, radius * 0.12, 0.4, f.col, 0.22, 0.9);
    const pc = this.kit.particles;
    if (dt > 0) {
      pc.emit(p.x, p.y, p.z, { n: 3, spd: 1.6, dx: BACK.x, dz: BACK.z, cone: 0.6, vy: BACK.y * 7, col: [1, 0.95, 0.78], col2: col[1], life: 0.5, size: 0.6, jit: 0.6, drag: 1.5 });
      if (Math.random() < dt * 8) {
        this.kit.puff(p.x + BACK.x * 3, p.y + BACK.y * 3, p.z + BACK.z * 3, { v: BACK.clone().multiplyScalar(2), life: 0.9, s0: 0.8, s1: 2, tint: 0x5a4840, opacity: 0.3, map: smokeTexture() });
      }
    }
  }

  private makeFall(x: number, z: number, radius: number, col: [RGB, RGB], t: number, delay: number): Fall {
    const group = new THREE.Group();
    const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
    rock.scale.setScalar(ROCK_SIZE);
    const head = fireBall(col, { tail: HEAD.tail, steps: 28, gain: 0.9, flow: 6 });
    head.scale.setScalar(HEAD.radius);
    const trail = ribbon(col, TRAIL.width, 0.55, 1.2);
    const heat = cracks(col, radius);
    heat.position.set(x, 0.03, z);
    group.add(rock, head, trail, heat);
    this.kit.group.add(group);
    // Rings already due when it is first drawn (it started before this view saw it) are skipped, not sent at once.
    const rings = Math.floor(Math.min(1, t / delay) ** 2 * RINGS);
    return { group, rock, head, trail, heat, t, rings, col, spin: new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-3, 3)) };
  }

  /** The ground effect is gone (burst, round over, rewound): drop its rock. */
  end(id: number): void {
    const f = this.falls.get(id);
    if (!f) return;
    this.kit.group.remove(f.group);
    for (const m of [f.head, f.trail, f.heat]) {
      m.material.dispose();
      if (m !== f.heat) m.geometry.dispose();
    }
    this.falls.delete(id);
  }

  // ---------- the cast and the impact ----------

  /** The caster calls it down: a streak of fire shoots up from her into the sky. */
  flare(x: number, z: number, col: [RGB, RGB]): void {
    const r = ribbon(col, 0.55, 0.5, 1.3);
    const up = new THREE.Vector3(0, 1, 0);
    const head = new THREE.Vector3();
    this.kit.fade(r, [r.material], 0.45, (k) => {
      const h = 2 + 26 * Math.sqrt(k);
      aimRibbon(r, head.set(x, 1.3 + h, z), up, Math.min(h, 7), h, this.kit.time);
      r.material.uniforms.uFade!.value = 1 - k;
    }, [r.geometry]);
    this.kit.particles.emit(x, 1.3, z, { n: 20, spd: 1, vy: 9, col: [1, 0.95, 0.78], col2: col[0], life: 0.5, size: 0.4, jit: 0.4, drag: 1 });
  }

  impact(id: number, x: number, z: number, r: number, col: [RGB, RGB]): void {
    const kit = this.kit;
    this.end(id);
    flareAt(kit, tex().glow, x, 0.8, z, 6, 0.18, HOT);

    // The fireball: its flames stream upward, it grows fast, rises a little and burns away, cooling as it goes.
    const ball = fireBall(col, { tail: 1.6, steps: 28, gain: 0.62, flow: 1.4 });
    ball.rotation.x = Math.PI / 2;
    ball.position.set(x, 0.2, z);
    const bu = ball.material.uniforms;
    // Keep a saturated middle between the small white core and the cooler, charred rim.
    bu.uMid!.value.set(0xff6817);
    bu.uYel!.value.set(0xffac22);
    bu.uEdge!.value.set(0xe8310b);
    kit.fade(ball, [ball.material], BLAST_TIME, (k) => {
      const grow = 1 - (1 - Math.min(1, k * 3)) ** 3;
      ball.scale.setScalar(r * BLAST_SIZE * (0.3 + 0.7 * grow));
      ball.position.y = 0.2 + 0.55 * k * r * BLAST_SIZE;
      bu.uAge!.value = 0.08 + 0.95 * k;
      bu.uTime!.value = kit.time;
    }, [ball.geometry]);

    // Shockwaves: a quick wide one and a slow thin one.
    ringWave(kit, x, z, r * 0.6, r * 1.8, 0.45, col, 0.4, 0.8);
    ringWave(kit, x, z, r * 0.9, r * 2.6, 0.7, col, 0.2, 0.5);
    scorch(kit, x, z, r * 1.05, CRATER_TIME, col);

    // Debris, still glowing, shedding embers.
    const chips: FlingItem[] = [];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.25, 0.25);
      const sp = rand(4, 9);
      const size = rand(0.16, 0.38);
      chips.push({
        p: new THREE.Vector3(x + Math.cos(a) * 0.6, 0.5, z + Math.sin(a) * 0.6),
        v: new THREE.Vector3(Math.cos(a) * sp, rand(6, 11), Math.sin(a) * sp),
        s: size, floor: size, life: rand(0.9, 1.3),
      });
    }
    fling(kit, chips, this.rockGeo, this.chipMat, col);

    // Smoke: a ring rolling outward, then a column rising once the fireball has burnt through. Soft, no edge.
    const smoke = smokeTexture();
    const puffs = 6;
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * TAU + rand(-0.2, 0.2);
      const v = new THREE.Vector3(Math.cos(a) * 4, 0.6, Math.sin(a) * 4);
      kit.puff(x + Math.cos(a) * r * 0.55, 0.5, z + Math.sin(a) * r * 0.55, { v, life: rand(0.8, 1.1), s0: 1, s1: 2.4, tint: 0x6a5650, opacity: 0.35, delay: 0.1, map: smoke });
    }
    for (let i = 0; i < 3; i++) {
      const v = new THREE.Vector3(rand(-0.4, 0.4), rand(2.5, 3.5), rand(-0.4, 0.4));
      kit.puff(x + rand(-0.8, 0.8), 2 + i * 0.85, z + rand(-0.8, 0.8), { v, life: rand(1.2, 1.6), s0: 1.2, s1: 3, tint: 0x5a4840, opacity: 0.32, delay: BLAST_TIME * 0.5, map: smoke });
    }

    // Embers.
    const p = kit.particles;
    p.emit(x, 0.5, z, { n: 90, spd: 10, up: 1.3, vy: 3, col: col[0], col2: col[1], life: 1, size: 0.55, drag: 1.4, grav: 8, jit: 1.5 });
    p.emit(x, 1, z, { n: 30, spd: 2, vy: 7, col: [1, 0.95, 0.78], col2: col[0], life: 0.7, size: 0.4, drag: 1, jit: r * 0.6 });
  }

  /** Rocks of ground effects not in `alive` are gone without landing (round over, rewound). */
  retain(alive: Set<number>): void {
    for (const id of [...this.falls.keys()]) if (!alive.has(id)) this.end(id);
  }

  clear(): void {
    for (const id of [...this.falls.keys()]) this.end(id);
  }
}
