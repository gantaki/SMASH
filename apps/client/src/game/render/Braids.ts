import * as THREE from "three";

// Local secondary motion for Efua's braids and Lune's hair and dress. Each chain from
// tripo_rig.py ends in a tip marker. Spring the end of each link toward its rest
// position in world space, root first, so lower links inherit the upper swing.
// Damping is relative to the moving target. Air drag adds lean on a steady run.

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

const isLink = (o: THREE.Object3D) => /^(Braid|Hair|Panel|Hem).*_\d+$/.test(o.name);
const isRoot = (o: THREE.Object3D) => o.name.endsWith("_0") && isLink(o);

class Plait {
  private readonly links: Link[] = [];
  private ready = false;

  constructor(private readonly root: THREE.Object3D) {
    // Stiffer at the sewn edge. Long panels get more travel than the short locks.
    const stiffness = root.name.startsWith("Hem") ? 2.1 : root.name.startsWith("Hair") ? 1.45 : 1;
    let joint: THREE.Object3D = root;
    for (;;) {
      const child = joint.children.find(isLink);
      if (!child) break;
      const spec = LINKS[Math.min(this.links.length, LINKS.length - 1)]!;
      this.links.push({
        joint,
        child,
        rest: joint.quaternion.clone(),
        omega: spec.omega * stiffness,
        limit: spec.limit / stiffness,
        end: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        last: new THREE.Vector3(),
      });
      joint = child;
    }
  }

  update(dt: number) {
    this.root.parent!.updateWorldMatrix(true, false);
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
        accel.copy(last).addScaledVector(targetVel, i * h).sub(end).multiplyScalar(k);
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

  static of(model: THREE.Object3D | undefined): Braids | null {
    if (!model) return null;
    const dynamics = new Braids(model);
    return dynamics.plaits.length ? dynamics : null;
  }

  constructor(model: THREE.Object3D) {
    this.plaits = [];
    model.traverse((joint) => {
      if (isRoot(joint)) this.plaits.push(new Plait(joint));
    });
  }

  /** After the clips have posed the anchors for this frame. */
  update(dt: number) {
    if (dt <= 0) return;
    for (const p of this.plaits) p.update(dt);
  }
}
