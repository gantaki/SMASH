import * as THREE from "three";

// The mixer owns the head. Each plait hangs off it on three unanimated joints.
// Work in the head's frame so a turn, a bow and a change of speed all tug at the roots.
const headInverse = new THREE.Quaternion();
const delta = new THREE.Vector3();
const swing = new THREE.Quaternion();
const axis = new THREE.Vector3();

class Plait {
  private readonly anchor = new THREE.Vector3();
  private readonly links: {
    joint: THREE.Object3D;
    rest: THREE.Quaternion;
    fromHead: THREE.Quaternion;
    angle: THREE.Vector2;
    rate: THREE.Vector2;
  }[] = [];
  private ready = false;

  constructor(private readonly root: THREE.Object3D) {
    let joint: THREE.Object3D | undefined = root;
    const parent = new THREE.Quaternion();
    while (joint) {
      this.links.push({ joint, rest: joint.quaternion.clone(), fromHead: parent.clone().invert(), angle: new THREE.Vector2(), rate: new THREE.Vector2() });
      parent.multiply(joint.quaternion);
      joint = joint.children.find((c) => c.name.startsWith("Braid"));
    }
  }

  update(dt: number) {
    if (dt <= 0) return;
    delta.copy(this.root.position).applyMatrix4(this.root.parent!.matrixWorld).sub(this.anchor);
    this.anchor.add(delta);
    // Reset at spawn, on a blink or on coming back from a paused/hidden tab.
    const reset = !this.ready || dt > 0.12 || delta.lengthSq() > 1;
    this.ready = true;
    delta.applyQuaternion(headInverse).divideScalar(dt);
    const steps = Math.ceil(Math.min(dt, 0.12) * 120);
    const h = dt / steps;
    // Small angular springs. The lower joints respond later and settle more slowly.
    for (let i = 0; i < this.links.length; i++) {
      const { joint, rest, fromHead, angle, rate } = this.links[i]!;
      if (reset) {
        angle.set(0, 0);
        rate.set(0, 0);
      } else {
        const freq = 22 - i * 3;
        const gain = 0.024 / (1 + i * 0.48);
        const x = THREE.MathUtils.clamp(delta.z * gain, -0.065, 0.16);
        const z = THREE.MathUtils.clamp(-delta.x * gain, -0.12, 0.12);
        for (let j = 0; j < steps; j++) {
          rate.x += ((x - angle.x) * freq - 1.35 * rate.x) * freq * h;
          rate.y += ((z - angle.y) * freq - 1.35 * rate.y) * freq * h;
          angle.addScaledVector(rate, h);
        }
      }
      // Convert a deflection in head space into this link's local frame.
      axis.set(angle.x, 0, angle.y).applyQuaternion(fromHead);
      const length = axis.length();
      swing.setFromAxisAngle(axis.normalize(), length);
      joint.quaternion.copy(swing).multiply(rest);
    }
  }
}

export class Braids {
  private readonly plaits: Plait[];

  constructor(private readonly head: THREE.Object3D) {
    this.plaits = head.children.filter((c) => c.name.startsWith("Braid")).map((root) => new Plait(root));
  }

  update(dt: number) {
    this.head.getWorldQuaternion(headInverse).invert();
    for (const p of this.plaits) p.update(dt);
  }
}
