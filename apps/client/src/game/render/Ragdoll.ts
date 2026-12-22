// Death ragdolls: the body of a fallen champion is launched by the killing blow, folds, tumbles, bounces off the floor
// and slams into walls. Position-based dynamics on a handful of points (PointBody); purely cosmetic (Math.random is
// fine), never touches the sim. Two bodies are built on it:
// - BoneRagdoll (BoneRagdoll.ts): an animated champion model, whose own skeleton goes limp joint by joint;
// - Ragdoll (below): a placeholder made of rigid parts, spread over a chain (feet – hips – neck – head), whose weapon
//   and shield fly off.

import * as THREE from "three";
import { FLOOR_DEPTH } from "./Floor.ts";

export const RAGDOLL = {
  gravity: 24,
  /** Launch speed = base + damage of the killing blow × perDamage, capped. A meteor sends you flying. */
  launch: { base: 4.5, perDamage: 0.17, max: 14 },
  lift: { base: 3.6, perDamage: 0.07, max: 7.5 },
  /** Deaths without a direction (burn, zone, rift): the body just crumples. */
  collapse: { speed: 1.2, lift: 2.2 },
  /**
   * How much of its own speed the body keeps when it dies: a champion cut down at a run tumbles on. What it keeps is
   * capped at `launch.max`; a body measured faster than `teleport` (m/s) went through a gate or blinked and keeps none.
   */
  carry: 0.55,
  teleport: 40,
  /**
   * A direct hit counts as "the killing blow" for this many seconds. It covers what follows the hit at once
   * (a knockback ending in a wall slam), but not a burn that finishes the job seconds later.
   */
  blowWindow: 0.4,
  /** Joint heights in model units (feet, hips, neck, top of head) and how much of the launch each one gets. */
  joints: [0.08, 0.92, 1.6, 2.15],
  jointKick: [0.75, 1, 1.25, 1.45],
  pointRadius: 0.24,
  groundFriction: 7,
  bounce: 0.3,
  wallBounce: 0.45,
  airDrag: 0.35,
  /** Normal speed above which hitting something counts as a slam (dust, sound). */
  slamSpeed: 3.2,
  /** A body is put to sleep this long after it was last thrown, whatever it is doing: nothing jitters for ever. */
  maxAwake: 10,
  /** A point this far below the walking surface is under the floor slab: nothing holds it up any more. */
  slab: FLOOR_DEPTH,
  /** Depth at which a body thrown over the wall into the chasm is out of sight and stops being simulated. */
  abyss: 60,
  step: 1 / 120,
} as const;

export interface RagdollWorld {
  /** Push-out for a sphere at (x, y, z), or null if it touches nothing solid. */
  collide(x: number, y: number, z: number, radius: number): { nx: number; nz: number; depth: number } | null;
  /** The body (or a prop) hit something hard. */
  impact(x: number, y: number, z: number, speed: number, kind: "ground" | "wall"): void;
  /** Is there floor at (x, z)? A body thrown beyond the arena's edge drops into the chasm. Default: floor everywhere. */
  ground?(x: number, z: number): boolean;
}

export interface Impulse {
  /** Horizontal launch velocity. */
  x: number;
  z: number;
  /** Upward launch velocity. */
  up: number;
}

/** A dead body: it moves itself, says where it is for the camera, and gives the model back when it is alive again. */
export interface DeadBody {
  readonly center: { x: number; z: number };
  update(dt: number): void;
  /** A blow lands on the falling body (the death's own, arriving late): thrown from where it is now, not restarted. */
  kick(impulse: Impulse): void;
  restore(): void;
}

export interface BodyPoint {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  grounded: boolean;
}

/** Two points kept `length` apart (`atLeast`: only kept from coming closer), `stiffness` of the way per pass. */
export interface Link {
  a: number;
  b: number;
  length: number;
  stiffness: number;
  atLeast: boolean;
}

interface Segment {
  pivot: THREE.Group;
  a: number;
  b: number;
  twist: number;
  twistVel: number;
}

interface Loose {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  radius: number;
}

interface Saved {
  obj: THREE.Object3D;
  parent: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
  visible: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export function launchFor(damage: number, dirX: number, dirZ: number): Impulse {
  const { launch, lift } = RAGDOLL;
  const speed = Math.min(launch.max, launch.base + damage * launch.perDamage);
  return { x: dirX * speed, z: dirZ * speed, up: Math.min(lift.max, lift.base + damage * lift.perDamage) };
}

export function collapse(): Impulse {
  const a = Math.random() * Math.PI * 2;
  return { x: Math.cos(a) * RAGDOLL.collapse.speed, z: Math.sin(a) * RAGDOLL.collapse.speed, up: RAGDOLL.collapse.lift };
}

/** The last direct hit a champion took: where it came from, how hard, and when (seconds of game time). */
export interface Blow {
  dx: number;
  dz: number;
  amount: number;
  at: number;
  /** The unit whose blow it was: whose the kill is, if it was the last. */
  from?: number;
}

/**
 * Points that fall, bounce off the floor, slide to a stop and are pushed out of walls, held together by links.
 * Its owner adds the points and links, steps it, and shapes it between passes (rigid parts, hinges).
 */
export class PointBody {
  readonly points: BodyPoint[] = [];
  readonly links: Link[] = [];
  private slamCooldown = 0;
  private readonly dir = new THREE.Vector3();

  constructor(private readonly world: RagdollWorld) {}

  add(pos: THREE.Vector3, vel: THREE.Vector3, radius: number): number {
    this.points.push({ pos: pos.clone(), prev: pos.clone().addScaledVector(vel, -RAGDOLL.step), vel: vel.clone(), radius, grounded: false });
    return this.points.length - 1;
  }

  /** Links two points at their distance now (times `scale`). */
  link(a: number, b: number, stiffness = 1, atLeast = false, scale = 1): void {
    const length = this.points[a]!.pos.distanceTo(this.points[b]!.pos) * scale;
    this.links.push({ a, b, length, stiffness, atLeast });
  }

  /** Is this point held up by the floor? Not once it is under the slab, or beyond the edge. */
  supported(p: THREE.Vector3): boolean {
    return p.y > -RAGDOLL.slab && (this.world.ground?.(p.x, p.z) ?? true);
  }

  slam(p: THREE.Vector3, speed: number, kind: "ground" | "wall"): void {
    if (speed < RAGDOLL.slamSpeed || this.slamCooldown > 0) return;
    this.slamCooldown = 0.18;
    this.world.impact(p.x, p.y, p.z, speed, kind);
  }

  collide(x: number, y: number, z: number, radius: number): { nx: number; nz: number; depth: number } | null {
    return this.world.collide(x, y, z, radius);
  }

  /** One step of `h` seconds; `shape` runs after every pass. Returns the largest squared speed of a point. */
  step(h: number, shape?: () => void, passes = 4): number {
    this.slamCooldown -= h;
    for (const p of this.points) {
      p.vel.y -= RAGDOLL.gravity * h;
      p.vel.multiplyScalar(1 - RAGDOLL.airDrag * h);
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, h);
      p.grounded = false;
    }
    for (let it = 0; it < passes; it++) {
      for (const l of this.links) {
        const a = this.points[l.a]!.pos;
        const b = this.points[l.b]!.pos;
        this.dir.subVectors(b, a);
        const d = this.dir.length() || 1e-6;
        if (l.atLeast && d >= l.length) continue;
        const k = ((d - l.length) / d) * 0.5 * l.stiffness;
        a.addScaledVector(this.dir, k);
        b.addScaledVector(this.dir, -k);
      }
      shape?.();
      for (const p of this.points) {
        if (p.pos.y < p.radius && this.supported(p.pos)) {
          p.pos.y = p.radius;
          p.grounded = true;
        }
        const hit = this.world.collide(p.pos.x, p.pos.y, p.pos.z, p.radius);
        if (hit) {
          p.pos.x += hit.nx * hit.depth;
          p.pos.z += hit.nz * hit.depth;
          // Reflect the incoming speed along the wall normal once per step.
          if (it === 0) {
            const vn = p.vel.x * hit.nx + p.vel.z * hit.nz;
            if (vn < 0) {
              this.slam(p.pos, -vn, "wall");
              p.prev.x += hit.nx * vn * RAGDOLL.wallBounce * h;
              p.prev.z += hit.nz * vn * RAGDOLL.wallBounce * h;
            }
          }
        }
      }
    }
    let energy = 0;
    for (const p of this.points) {
      const vy = p.vel.y;
      p.vel.subVectors(p.pos, p.prev).divideScalar(h);
      if (p.grounded) {
        if (vy < -1) {
          this.slam(p.pos, -vy, "ground");
          p.vel.y = -vy * RAGDOLL.bounce;
        } else if (p.vel.y < 0) p.vel.y = 0;
        const f = Math.max(0, 1 - RAGDOLL.groundFriction * h);
        p.vel.x *= f;
        p.vel.z *= f;
      }
      energy = Math.max(energy, p.vel.lengthSq());
    }
    return energy;
  }

  /** Every point is deep in the chasm, out of sight. */
  get lost(): boolean {
    return this.points.every((p) => p.pos.y < -RAGDOLL.abyss);
  }
}

/** Counts how long a body has lain still; it is put to sleep after a while. */
export class Stillness {
  private quiet = 0;
  private awake = 0;
  asleep = false;

  /** Moving again: a blow landed on it. */
  wake(): void {
    this.quiet = 0;
    this.awake = 0;
    this.asleep = false;
  }

  /** `energy`: the largest squared speed of any part this step. */
  note(energy: number, h: number): void {
    this.quiet = energy < 0.05 ? this.quiet + h : 0;
    this.awake += h;
    if (this.quiet > 0.6 || this.awake > RAGDOLL.maxAwake) this.asleep = true;
  }
}

/**
 * The blow a damage event represents, or null if the damage has no direction (burn, zone, rift, slam).
 * (x, z) is where the target stood; (fromX, fromZ) where the hit came from.
 */
export function blowOf(e: { x: number; z: number; amount: number; absorbed: number; fromX?: number; fromZ?: number }, now: number): Blow | null {
  if (e.fromX === undefined || e.fromZ === undefined) return null;
  const dx = e.x - e.fromX;
  const dz = e.z - e.fromZ;
  const d = Math.hypot(dx, dz);
  return { dx: d > 0.05 ? dx / d : 0, dz: d > 0.05 ? dz / d : 0, amount: e.amount + e.absorbed, at: now };
}

/**
 * How a body leaves this world: thrown by the blow that killed it, or crumpling if nothing hit it just now
 * (burn, zone and rift damage carry no direction, and a hit from seconds ago is not what killed it).
 */
export function impulseFor(blow: Blow | undefined, now: number, motion: { vx: number; vz: number } = { vx: 0, vz: 0 }): Impulse {
  // Times are tick counts divided by the tick rate: allow for rounding at the edge of the window.
  const age = blow ? now - blow.at : Infinity;
  const recent = blow && age >= 0 && age <= RAGDOLL.blowWindow + 1e-6 && (blow.dx !== 0 || blow.dz !== 0);
  const out = recent ? launchFor(blow.amount, blow.dx, blow.dz) : collapse();
  // The body goes on the way it was going: a champion slammed into spikes, or cut down at a run, keeps some of it.
  const speed = Math.hypot(motion.vx, motion.vz);
  if (speed > 0 && speed <= RAGDOLL.teleport) {
    const k = Math.min(RAGDOLL.carry, RAGDOLL.launch.max / speed);
    out.x += motion.vx * k;
    out.z += motion.vz * k;
  }
  return out;
}

export class Ragdoll implements DeadBody {
  private readonly body: PointBody;
  private readonly segments: Segment[] = [];
  private readonly loose: Loose[] = [];
  private readonly saved: Saved[] = [];
  private readonly still = new Stillness();
  private acc = 0;
  private readonly dir = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly tw = new THREE.Quaternion();

  /**
   * @param body the model's body group: its direct children are distributed over the chain by their height
   * @param props children that break off and fly on their own (weapon arm, shield)
   * @param hide children that should simply disappear (facing arrow)
   */
  constructor(
    private readonly scene: THREE.Object3D,
    body: THREE.Object3D,
    props: readonly THREE.Object3D[],
    hide: readonly THREE.Object3D[],
    impulse: Impulse,
    world: RagdollWorld,
  ) {
    this.body = new PointBody(world);
    body.updateWorldMatrix(true, true);
    const origin = body.getWorldPosition(new THREE.Vector3());
    const scale = body.getWorldScale(new THREE.Vector3()).y;

    for (const h of RAGDOLL.joints) {
      const pos = new THREE.Vector3(origin.x + rand(-0.03, 0.03), Math.max(RAGDOLL.pointRadius, origin.y + h * scale), origin.z + rand(-0.03, 0.03));
      this.body.add(pos, new THREE.Vector3(), RAGDOLL.pointRadius);
    }
    this.launch(impulse);
    const points = this.body.points;
    for (let i = 0; i + 1 < points.length; i++) {
      const pivot = new THREE.Group();
      pivot.position.copy(points[i]!.pos);
      scene.add(pivot);
      this.body.link(i, i + 1);
      this.segments.push({ pivot, a: i, b: i + 1, twist: 0, twistVel: rand(-3, 3) });
    }

    const speed = Math.hypot(impulse.x, impulse.z);
    for (const obj of [...body.children]) {
      this.saved.push({ obj, parent: body, position: obj.position.clone(), quaternion: obj.quaternion.clone(), scale: obj.scale.clone(), visible: obj.visible });
      if (hide.includes(obj)) {
        obj.visible = false;
      } else if (props.includes(obj)) {
        scene.attach(obj);
        const l = { obj, vel: new THREE.Vector3(), spin: new THREE.Vector3(), radius: 0.22 };
        this.throwProp(l, impulse, speed);
        this.loose.push(l);
      } else {
        // The part rides the chain segment that covers its height.
        const y = obj.position.y;
        const j = RAGDOLL.joints;
        const seg = y < (j[1] + 0.0) * 0.93 ? 0 : y < j[2] ? 1 : 2;
        this.segments[seg]!.pivot.attach(obj);
      }
    }
  }

  /** Adds the blow's speed to each point of the chain: the head more than the feet, so it goes over. */
  private launch(impulse: Impulse): void {
    this.body.points.forEach((p, i) => {
      const k = RAGDOLL.jointKick[i]! * rand(0.9, 1.1);
      p.vel.x += impulse.x * k + rand(-0.6, 0.6);
      p.vel.y += impulse.up * rand(0.85, 1.15);
      p.vel.z += impulse.z * k + rand(-0.6, 0.6);
    });
  }

  private throwProp(l: Loose, impulse: Impulse, speed: number): void {
    const k = rand(0.5, 1.3);
    l.vel.x += impulse.x * k + rand(-2.5, 2.5);
    l.vel.y += impulse.up * rand(0.9, 1.6) + speed * 0.15;
    l.vel.z += impulse.z * k + rand(-2.5, 2.5);
    l.spin.set(rand(-9, 9), rand(-6, 6), rand(-9, 9));
  }

  kick(impulse: Impulse): void {
    this.launch(impulse);
    const speed = Math.hypot(impulse.x, impulse.z);
    for (const l of this.loose) this.throwProp(l, impulse, speed);
    this.still.wake();
  }

  /** Where the body is now (its hips), for the camera. */
  get center(): { x: number; z: number } {
    const p = this.body.points[1]!.pos;
    return { x: p.x, z: p.z };
  }

  update(dt: number): void {
    if (this.still.asleep) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= RAGDOLL.step) {
      this.acc -= RAGDOLL.step;
      this.step(RAGDOLL.step);
    }
    const points = this.body.points;
    for (const s of this.segments) {
      const a = points[s.a]!.pos;
      this.dir.subVectors(points[s.b]!.pos, a).normalize();
      this.q.setFromUnitVectors(UP, this.dir);
      this.tw.setFromAxisAngle(UP, s.twist);
      s.pivot.position.copy(a);
      s.pivot.quaternion.copy(this.q).multiply(this.tw);
    }
  }

  private step(h: number): void {
    let energy = this.body.step(h);
    const points = this.body.points;
    for (const s of this.segments) {
      s.twist += s.twistVel * h;
      if (points[s.a]!.grounded || points[s.b]!.grounded) s.twistVel *= 1 - 6 * h;
    }
    for (const l of this.loose) {
      l.vel.y -= RAGDOLL.gravity * h;
      const o = l.obj.position;
      o.addScaledVector(l.vel, h);
      if (o.y < l.radius && this.body.supported(o)) {
        o.y = l.radius;
        if (l.vel.y < -1.5) this.body.slam(o, -l.vel.y * 0.5, "ground");
        l.vel.y = Math.abs(l.vel.y) * 0.35;
        l.vel.x *= 0.7;
        l.vel.z *= 0.7;
        l.spin.multiplyScalar(0.6);
        if (l.vel.lengthSq() < 0.6) {
          l.vel.set(0, 0, 0);
          l.spin.set(0, 0, 0);
        }
      }
      const hit = this.body.collide(o.x, o.y, o.z, l.radius);
      if (hit) {
        o.x += hit.nx * hit.depth;
        o.z += hit.nz * hit.depth;
        const vn = l.vel.x * hit.nx + l.vel.z * hit.nz;
        if (vn < 0) {
          l.vel.x -= (1 + RAGDOLL.wallBounce) * vn * hit.nx;
          l.vel.z -= (1 + RAGDOLL.wallBounce) * vn * hit.nz;
        }
      }
      l.obj.rotateX(l.spin.x * h);
      l.obj.rotateY(l.spin.y * h);
      l.obj.rotateZ(l.spin.z * h);
      energy = Math.max(energy, l.vel.lengthSq());
    }
    this.still.note(energy, h);
    // Everything is deep in the chasm: out of sight.
    if (this.body.lost && this.loose.every((l) => l.obj.position.y < -RAGDOLL.abyss)) this.still.asleep = true;
  }

  /** Puts every part back on the model exactly as it was. */
  restore(): void {
    for (const s of this.saved) {
      s.parent.add(s.obj);
      s.obj.position.copy(s.position);
      s.obj.quaternion.copy(s.quaternion);
      s.obj.scale.copy(s.scale);
      s.obj.visible = s.visible;
    }
    for (const s of this.segments) this.scene.remove(s.pivot);
  }
}
