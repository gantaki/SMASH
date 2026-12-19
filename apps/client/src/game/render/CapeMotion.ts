import * as THREE from "three";

/** Add inertial drag to Solara's baked cloth, in the character's facing frame.
 * Local -X lifts each link away from the legs, Z swings it sideways. */
export class CapeMotion {
  private readonly links: {
    bone: THREE.Object3D;
    pose: THREE.Quaternion;
    rate: number;
    lift: number;
    sway: number;
    vx: number;
    vz: number;
  }[] = [];
  private readonly delta = new THREE.Quaternion();
  private lateral = 0;
  private forward = 0;
  private applied = false;

  constructor(root: THREE.Object3D) {
    root.traverse(bone => {
      const match = /^Cape([0-4])_([0-3])$/.exec(bone.name);
      if (!match) return;
      const rate = 22 - 3 * Number(match[2]) - Math.abs(Number(match[1]) - 2);
      this.links.push({ bone, pose: new THREE.Quaternion(), rate, lift: 0, sway: 0, vx: 0, vz: 0 });
    });
  }

  travel(speed: number, heading: number): void {
    const drag = Math.min(1, speed / 7);
    this.lateral = -0.12 * drag * Math.sin(heading);
    this.forward = 0.05 * drag * Math.max(0, Math.cos(heading));
  }

  // The mixer may skip writing a held key. Restore the unmodified pose before it runs.
  restore(): void {
    if (this.applied) for (const link of this.links) link.bone.quaternion.copy(link.pose);
    this.applied = false;
  }

  update(dt: number): void {
    const elapsed = Math.min(0.1, Math.max(0, dt));
    const steps = Math.max(1, Math.ceil(elapsed * 120));
    const h = elapsed / steps;
    for (const link of this.links) {
      link.pose.copy(link.bone.quaternion);
      const k = link.rate ** 2;
      const damping = 1.48 * link.rate;
      for (let i = 0; i < steps; i++) {
        link.vx += h * (k * (this.forward - link.lift) - damping * link.vx);
        link.vz += h * (k * (this.lateral - link.sway) - damping * link.vz);
        link.lift += h * link.vx;
        link.sway += h * link.vz;
      }
      this.delta.set(-link.lift * 0.5, 0, link.sway * 0.5, 1).normalize();
      link.bone.quaternion.multiply(this.delta);
    }
    this.applied = true;
  }
}
