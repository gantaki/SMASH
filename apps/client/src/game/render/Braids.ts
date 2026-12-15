import * as THREE from "three";

// Light physics for braids (Efua's), after the clips (presentation only: each view swings its own, nothing reaches the
// sim). Each braid hangs off the Head on a chain of joints named Braid<L|R><k>_<j> (tools/blender/tripo_rig.py
// `braids`); every joint but the last is a link, the last only marks the tip. The clips leave the links at rest; here
// each link's end is a point on a spring pulled toward where the link at rest would put it, in the world: a turn, a
// stop or a start leaves it behind, and the link is turned toward it, root first, so the lower links swing on the
// swung upper ones. The spring is damped against the target's own motion, so a steady run only leans the braids back
// by the air's drag, and every link turns at most its own angle off rest.

/** Per link from the root: the spring's angular frequency (rad/s) and the most it turns off rest (rad). */
const LINKS = [
  { omega: 13, limit: 0.16 },
  { omega: 10, limit: 0.22 },
  { omega: 8, limit: 0.26 },
] as const;
/** The damping ratio against the target's motion: a swing dies away in about one sway. */
const DAMPING = 0.5;
/** Drag against the end's motion through the air (1/s): a steady run leans the braids back. */
const DRAG = 1.6;
/** Substeps a second: the springs behave the same at any frame rate. */
const RATE = 240;
/** A frame longer than this (a paused or hidden tab) or a jump longer than this (a blink) starts the braids at rest. */
const RESET_DT = 0.12;
const RESET_JUMP = 1;

const parentQ = new THREE.Quaternion();
const parentInv = new THREE.Quaternion();
const swing = new THREE.Quaternion();
const base = new THREE.Vector3();
const target = new THREE.Vector3();
const restDir = new THREE.Vector3();
const dir = new THREE.Vector3();
const accel = new THREE.Vector3();
const targetVel = new THREE.Vector3();
const tmp = new THREE.Vector3();
const scaleOut = new THREE.Vector3();
const posOut = new THREE.Vector3();
const NONE = new THREE.Quaternion();

interface Link {
  joint: THREE.Object3D;
  child: THREE.Object3D;
  rest: THREE.Quaternion;
  omega: number;
  limit: number;
  /** The simulated end and its velocity, in the world. */
  end: THREE.Vector3;
  vel: THREE.Vector3;
  /** Where the end at rest was last frame, for the target's own velocity. */
  last: THREE.Vector3;
}

const isBraid = (o: THREE.Object3D) => o.name.startsWith("Braid");

class Plait {
  private readonly links: Link[] = [];
  private ready = false;

  constructor(root: THREE.Object3D) {
    let joint: THREE.Object3D = root;
    for (;;) {
      const child = joint.children.find(isBraid);
      if (!child) break;
      const spec = LINKS[Math.min(this.links.length, LINKS.length - 1)]!;
      this.links.push({
        joint,
        child,
        rest: joint.quaternion.clone(),
        omega: spec.omega,
        limit: spec.limit,
        end: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        last: new THREE.Vector3(),
      });
      joint = child;
    }
  }

  update(dt: number) {
    // A jump (a blink) shows first at the root, which every link follows: the whole braid starts again at rest.
    let reset = !this.ready || dt > RESET_DT;
    this.ready = true;
    const steps = reset ? 0 : Math.max(1, Math.ceil(dt * RATE));
    const h = dt / Math.max(1, steps);
    for (const link of this.links) {
      const { joint, child, rest, end, vel, last } = link;
      // Where the link at rest would put its end, on the parent as it is now (swung, for every link but the root).
      joint.quaternion.copy(rest);
      joint.updateWorldMatrix(false, false);
      base.setFromMatrixPosition(joint.matrixWorld);
      target.copy(child.position).applyMatrix4(joint.matrixWorld);
      if (!reset && target.distanceToSquared(last) > RESET_JUMP * RESET_JUMP) reset = true;
      if (reset) {
        end.copy(target);
        vel.set(0, 0, 0);
        last.copy(target);
        continue;
      }
      // The target moves through the frame from where it was to where it is: each substep pulls toward its own place.
      targetVel.subVectors(target, last).divideScalar(dt);
      const k = link.omega * link.omega;
      const c = 2 * DAMPING * link.omega;
      for (let i = 0; i < steps; i++) {
        accel.copy(last).addScaledVector(targetVel, (i + 1) * h).sub(end).multiplyScalar(k);
        accel.addScaledVector(tmp.subVectors(vel, targetVel), -c);
        accel.addScaledVector(vel, -DRAG);
        vel.addScaledVector(accel, h);
        end.addScaledVector(vel, h);
      }
      last.copy(target);
      // The end stays on the link's length, within its angle off rest; what the link cannot follow is lost.
      const length = target.distanceTo(base);
      restDir.subVectors(target, base).divideScalar(length);
      dir.subVectors(end, base).normalize();
      const angle = restDir.angleTo(dir);
      if (angle > link.limit) {
        swing.setFromUnitVectors(restDir, dir);
        swing.slerp(NONE, 1 - link.limit / angle);
        dir.copy(restDir).applyQuaternion(swing);
      }
      end.copy(base).addScaledVector(dir, length);
      vel.addScaledVector(dir, -vel.dot(dir));
      // Turn the link onto it: the world swing, brought into the parent's frame.
      swing.setFromUnitVectors(restDir, dir);
      joint.parent!.matrixWorld.decompose(posOut, parentQ, scaleOut);
      parentInv.copy(parentQ).invert();
      joint.quaternion.copy(parentInv).multiply(swing).multiply(parentQ).multiply(rest);
      joint.updateWorldMatrix(false, false);
    }
  }
}

export class Braids {
  private readonly plaits: Plait[];

  /** The braids under a model's Head, or null when it has none. */
  static of(head: THREE.Object3D | undefined): Braids | null {
    return head?.children.some(isBraid) ? new Braids(head) : null;
  }

  constructor(private readonly head: THREE.Object3D) {
    this.plaits = head.children.filter(isBraid).map((root) => new Plait(root));
  }

  /** After the clips have posed the head for this frame. */
  update(dt: number) {
    if (dt <= 0) return;
    this.head.updateWorldMatrix(true, false);
    for (const p of this.plaits) p.update(dt);
  }
}
