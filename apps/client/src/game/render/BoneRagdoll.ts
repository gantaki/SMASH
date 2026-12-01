// The death ragdoll of an animated champion model (ADR 0008): its own skeleton goes limp. A point sits on each main
// joint (hips, chest, head, shoulders, elbows, wrists, hips, knees, ankles, toes); the torso is one rigid piece, the
// head another (its base, its top and its face, so a body lying face down does not sink its face into the floor), the
// limbs are chains of fixed length that only fold the way a knee or an elbow does, and the neck is soft. Every frame
// each bone is turned to point at the joint after it, so the skinned mesh (and its ink outline, which shares the
// skeleton) follows the points. Cosmetic only, like Ragdoll.ts.

import * as THREE from "three";
import { PointBody, RAGDOLL, Stillness, type DeadBody, type Impulse, type RagdollWorld } from "./Ragdoll.ts";

/** The joints the ragdoll keeps a point on, by the bone (Meshy's humanoid skeleton, as three.js names it) at each. */
const JOINTS = {
  hips: "Hips",
  chest: "Spine",
  head: "Head",
  crown: "head_end",
  face: "headfront",
  lHip: "LeftUpLeg",
  lKnee: "LeftLeg",
  lAnkle: "LeftFoot",
  lToe: "LeftToeBase",
  rHip: "RightUpLeg",
  rKnee: "RightLeg",
  rAnkle: "RightFoot",
  rToe: "RightToeBase",
  lShoulder: "LeftArm",
  lElbow: "LeftForeArm",
  lWrist: "LeftHand",
  rShoulder: "RightArm",
  rElbow: "RightForeArm",
  rWrist: "RightHand",
} as const;
type Joint = keyof typeof JOINTS;
const JOINT_NAMES = Object.keys(JOINTS) as Joint[];

/** The torso: these joints keep the shape they had at the moment of death. */
const TORSO: readonly Joint[] = ["hips", "chest", "lHip", "rHip", "lShoulder", "rShoulder"];
/** The parts that do not change length. */
const BONES: readonly [Joint, Joint][] = [
  ["chest", "head"],
  ["head", "crown"],
  ["head", "face"],
  ["crown", "face"],
  ["lHip", "lKnee"],
  ["lKnee", "lAnkle"],
  ["lAnkle", "lToe"],
  ["rHip", "rKnee"],
  ["rKnee", "rAnkle"],
  ["rAnkle", "rToe"],
  ["lShoulder", "lElbow"],
  ["lElbow", "lWrist"],
  ["rShoulder", "rElbow"],
  ["rElbow", "rWrist"],
];
/** Hinges: [upper end, joint, lower end, how far the ends stay apart as a fraction of the limb's length, bends forward]. */
const HINGES: readonly [Joint, Joint, Joint, number, boolean][] = [
  ["lHip", "lKnee", "lAnkle", 0.42, true],
  ["rHip", "rKnee", "rAnkle", 0.42, true],
  ["lShoulder", "lElbow", "lWrist", 0.3, false],
  ["rShoulder", "rElbow", "rWrist", 0.3, false],
];
/**
 * Bones turned each frame to point at a joint, parents before children (the head also turned about that line to face
 * its face joint). Every other bone keeps its pose relative to its parent: the spine within the rigid torso, the
 * shoulders, hands and fingers, and any extra bone a model has.
 */
const AIMS: readonly ([string, Joint] | [string, Joint, Joint])[] = [
  ["neck", "head"],
  ["Head", "crown", "face"],
  ["LeftArm", "lElbow"],
  ["LeftForeArm", "lWrist"],
  ["RightArm", "rElbow"],
  ["RightForeArm", "rWrist"],
  ["LeftUpLeg", "lKnee"],
  ["LeftLeg", "lAnkle"],
  ["LeftFoot", "lToe"],
  ["RightUpLeg", "rKnee"],
  ["RightLeg", "rAnkle"],
  ["RightFoot", "rToe"],
];

export const BONE_RAGDOLL = {
  /** Each joint's collision radius, as a fraction of the leg's length (hip to ankle), so it fits every build. */
  radius: { hips: 0.16, chest: 0.17, head: 0.13, crown: 0.12, face: 0.1, hip: 0.12, knee: 0.1, ankle: 0.08, toe: 0.06, shoulder: 0.11, elbow: 0.08, wrist: 0.08 },
  /** How much more of the launch the top of the body gets than the feet: the body goes over backwards as it flies. */
  kick: { feet: 0.75, head: 1.45 },
  /** Random speed (m/s) thrown into the hands, feet and elbows, so the limbs flail, and into the rest of the body. */
  flail: 2.2,
  jitter: 0.3,
  /** How much of that random speed goes up or down rather than sideways. */
  flailUp: 0.5,
  /** Random spin (rad/s) about the vertical. */
  yaw: 4,
  /** How much the neck holds the head up (0 floppy, 1 stiff). */
  neck: 0.35,
  /** The top of the head stays at least this fraction of the neck and head's length from the chest: no chin in it. */
  neckFold: 0.85,
  /** The knees stay at least this far (a fraction of the torso's height) from the chest: no leg folds into the belly. */
  knee: 0.55,
  /** How far a knee or an elbow may sit on the wrong side of straight, as a fraction of the leg's length. */
  hingeSlack: 0.04,
} as const;

/** The bones of a humanoid model, or null if it is not one (a companion, a placeholder). */
export function humanoidBones(model: THREE.Object3D): Map<string, THREE.Bone> | null {
  const bones = new Map<string, THREE.Bone>();
  model.traverse((o) => {
    if ((o as THREE.Bone).isBone && !bones.has(o.name)) bones.set(o.name, o as THREE.Bone);
  });
  const needed = [...Object.values(JOINTS), ...AIMS.map(([b]) => b)];
  return needed.every((n) => bones.has(n)) && bones.get("Hips")!.parent ? bones : null;
}

interface Aim {
  bone: THREE.Bone;
  target: number;
  /** A second joint that sets the turn about the line to the target (the face, for the head). */
  facing?: number;
  /**
   * At death, in the parent's space: the direction to the target, or with a facing joint the frame both set; and the
   * bone's rotation then.
   */
  rest: THREE.Vector3 | THREE.Quaternion;
  local: THREE.Quaternion;
}

interface Kept {
  obj: THREE.Object3D;
  parent: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
  visible: boolean;
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export class BoneRagdoll implements DeadBody {
  private readonly body: PointBody;
  private readonly still = new Stillness();
  private readonly at = {} as Record<Joint, number>;
  private readonly torso: number[];
  /** The torso's points relative to its centre, in its own frame at death. */
  private readonly torsoRest: THREE.Vector3[] = [];
  private readonly restFrame = new THREE.Quaternion();
  /** The body's forward direction in the torso's frame: knees bend toward it, elbows away. */
  private readonly forward: THREE.Vector3;
  private readonly hips: THREE.Bone;
  private readonly hipsWorld: THREE.Quaternion;
  private readonly aims: Aim[] = [];
  /** How far a knee or an elbow may sit on the wrong side of straight before the hinge pushes it back. */
  private readonly slack: number;
  /** Every bone's pose and every touched object as they were, to give the model back. */
  private readonly bonePoses: { bone: THREE.Bone; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }[] = [];
  private readonly kept: Kept[] = [];
  private readonly culled: { mesh: THREE.Object3D; frustumCulled: boolean }[] = [];
  private acc = 0;
  // Scratch.
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly pq = new THREE.Quaternion();
  private readonly frame = new THREE.Quaternion();

  /**
   * @param model the champion's model, posed as it was when it died
   * @param bones its bones (humanoidBones)
   * @param carry objects that ride the chest from now on (quills stuck in it)
   * @param hide objects that disappear (the facing arrow)
   */
  constructor(
    model: THREE.Object3D,
    bones: Map<string, THREE.Bone>,
    impulse: Impulse,
    world: RagdollWorld,
    carry: readonly THREE.Object3D[] = [],
    hide: readonly THREE.Object3D[] = [],
  ) {
    this.body = new PointBody(world);
    model.updateWorldMatrix(true, true);
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const b = o as THREE.Bone;
        this.bonePoses.push({ bone: b, position: b.position.clone(), quaternion: b.quaternion.clone(), scale: b.scale.clone() });
      }
      // A skinned mesh is culled by where its bones were at rest: it would vanish once the body flies off.
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        this.culled.push({ mesh: o, frustumCulled: o.frustumCulled });
        o.frustumCulled = false;
      }
    });

    const pos = (j: Joint) => bones.get(JOINTS[j])!.getWorldPosition(new THREE.Vector3());
    const start = new Map(JOINT_NAMES.map((j) => [j, pos(j)]));
    const p0 = (j: Joint) => start.get(j)!;
    const leg = p0("lHip").distanceTo(p0("lKnee")) + p0("lKnee").distanceTo(p0("lAnkle"));
    this.slack = leg * BONE_RAGDOLL.hingeSlack;
    const R = BONE_RAGDOLL.radius;
    const radius = (j: Joint): number => {
      const k = j.replace(/^[lr](?=[A-Z])/, "").toLowerCase() as keyof typeof R;
      return (R[k] ?? 0.08) * leg;
    };

    for (const j of JOINT_NAMES) this.at[j] = this.body.add(p0(j), new THREE.Vector3(), radius(j));
    const at = this.at;
    this.launch(impulse);

    for (const [a, b] of BONES) this.body.link(at[a], at[b]);
    for (const [a, mid, b, fold] of HINGES) {
      const length = (p0(a).distanceTo(p0(mid)) + p0(mid).distanceTo(p0(b))) * fold;
      this.body.links.push({ a: at[a], b: at[b], length, stiffness: 1, atLeast: true });
    }
    // A soft neck: the head is pulled back toward where it sat on the shoulders, and never folds into the chest.
    this.body.link(at.head, at.lShoulder, BONE_RAGDOLL.neck);
    this.body.link(at.head, at.rShoulder, BONE_RAGDOLL.neck);
    const neckLength = p0("chest").distanceTo(p0("head")) + p0("head").distanceTo(p0("crown"));
    this.body.links.push({ a: at.crown, b: at.chest, length: neckLength * BONE_RAGDOLL.neckFold, stiffness: 1, atLeast: true });
    const torsoHeight = p0("chest").distanceTo(p0("hips"));
    for (const knee of ["lKnee", "rKnee"] as const) {
      this.body.links.push({ a: at[knee], b: at.chest, length: torsoHeight * BONE_RAGDOLL.knee, stiffness: 1, atLeast: true });
    }

    this.torso = TORSO.map((j) => at[j]);
    this.torsoFrame(this.restFrame);
    const c = this.torsoCentre(new THREE.Vector3());
    const inv = this.restFrame.clone().invert();
    for (const i of this.torso) this.torsoRest.push(this.body.points[i]!.pos.clone().sub(c).applyQuaternion(inv));
    // The model faces +z in its own space.
    this.forward = new THREE.Vector3(0, 0, 1).transformDirection(model.matrixWorld).setY(0).normalize().applyQuaternion(inv);

    this.hips = bones.get("Hips")!;
    this.hipsWorld = this.hips.getWorldQuaternion(new THREE.Quaternion());
    for (const [name, target, facing] of AIMS) {
      const bone = bones.get(name)!;
      const toParent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      const from = bone.getWorldPosition(new THREE.Vector3());
      const dir = (j: Joint) => this.body.points[at[j]]!.pos.clone().sub(from).applyQuaternion(toParent);
      const rest = facing ? this.frameOf(dir(target), dir(facing), new THREE.Quaternion()) : dir(target).normalize();
      this.aims.push({ bone, target: at[target], facing: facing && at[facing], rest, local: bone.quaternion.clone() });
    }

    const chestBone = bones.get(JOINTS.chest)!;
    for (const obj of [...carry, ...hide]) {
      this.kept.push({ obj, parent: obj.parent!, position: obj.position.clone(), quaternion: obj.quaternion.clone(), scale: obj.scale.clone(), visible: obj.visible });
      if (hide.includes(obj)) obj.visible = false;
      else chestBone.attach(obj);
    }
  }

  /**
   * Adds a blow's speed to every joint: the top of the body more than the feet (it goes over), a spin about the
   * vertical, and the hands and feet flailing.
   */
  private launch(impulse: Impulse): void {
    const pts = this.body.points;
    const ys = pts.map((p) => p.pos.y);
    const low = Math.min(...ys);
    const high = Math.max(...ys);
    const centre = pts[this.at.hips]!.pos;
    const yaw = rand(-1, 1) * BONE_RAGDOLL.yaw;
    const { feet, head } = BONE_RAGDOLL.kick;
    const spread = rand(0.9, 1.1);
    const up = impulse.up * rand(0.9, 1.1);
    for (const j of JOINT_NAMES) {
      const { pos, vel } = pts[this.at[j]]!;
      const k = (feet + (head - feet) * ((pos.y - low) / Math.max(1e-3, high - low))) * spread;
      const ends = /Wrist|Ankle|Toe|Elbow/.test(j) ? BONE_RAGDOLL.flail : BONE_RAGDOLL.jitter;
      vel.x += impulse.x * k - (pos.z - centre.z) * yaw + rand(-ends, ends);
      vel.y += up + rand(-ends, ends) * BONE_RAGDOLL.flailUp;
      vel.z += impulse.z * k + (pos.x - centre.x) * yaw + rand(-ends, ends);
    }
  }

  kick(impulse: Impulse): void {
    this.launch(impulse);
    this.still.wake();
  }

  /** Where the body is now (its hips), for the camera. */
  get center(): { x: number; z: number } {
    const p = this.body.points[this.at.hips]!.pos;
    return { x: p.x, z: p.z };
  }

  /** Where a joint is now (tests). */
  joint(j: Joint): THREE.Vector3 {
    return this.body.points[this.at[j]]!.pos;
  }

  get asleep(): boolean {
    return this.still.asleep;
  }

  update(dt: number): void {
    if (this.still.asleep) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= RAGDOLL.step) {
      this.acc -= RAGDOLL.step;
      this.still.note(this.body.step(RAGDOLL.step, this.shape), RAGDOLL.step);
      if (this.body.lost) this.still.asleep = true;
    }
    this.pose();
  }

  private torsoCentre(out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    for (const i of this.torso) out.add(this.body.points[i]!.pos);
    return out.divideScalar(this.torso.length);
  }

  /** The torso's orientation: its up from the hips to the shoulders, its side from left to right. */
  private torsoFrame(out: THREE.Quaternion): THREE.Quaternion {
    const p = (j: Joint) => this.body.points[this.at[j]]!.pos;
    this.up.copy(p("chest")).add(p("lShoulder")).add(p("rShoulder")).sub(p("hips")).sub(p("lHip")).sub(p("rHip")).normalize();
    this.side.subVectors(p("rHip"), p("lHip")).add(this.v.subVectors(p("rShoulder"), p("lShoulder")));
    this.side.addScaledVector(this.up, -this.side.dot(this.up)).normalize();
    this.fwd.crossVectors(this.side, this.up);
    return out.setFromRotationMatrix(this.m.makeBasis(this.side, this.up, this.fwd));
  }

  /** After every pass: the torso snaps back to its shape, and knees and elbows only bend their own way. */
  private readonly shape = (): void => {
    const pts = this.body.points;
    this.torsoFrame(this.frame);
    this.torsoCentre(this.c);
    this.torso.forEach((i, n) => pts[i]!.pos.copy(this.torsoRest[n]!).applyQuaternion(this.frame).add(this.c));
    this.fwd.copy(this.forward).applyQuaternion(this.frame);
    for (const [a, mid, b, , forward] of HINGES) {
      const joint = pts[this.at[mid]]!.pos;
      this.v.addVectors(pts[this.at[a]]!.pos, pts[this.at[b]]!.pos).multiplyScalar(0.5);
      // A little slack around straight: a leg lying straight on the floor face down would otherwise have its knee
      // pushed into the floor by the hinge and out by the floor, step after step, and never lie still.
      const s = this.w.subVectors(joint, this.v).dot(this.fwd) * (forward ? 1 : -1);
      if (s < -this.slack) joint.addScaledVector(this.fwd, (-this.slack - s) * (forward ? 1 : -1));
    }
  };

  /** Puts the bones where the points are. */
  private pose(): void {
    const pts = this.body.points;
    const parent = this.hips.parent!;
    parent.updateWorldMatrix(true, false);
    // The torso turned by R = frame · restFrame⁻¹ since death; the hips turn with it and sit on their point.
    this.torsoFrame(this.frame).multiply(this.q.copy(this.restFrame).invert());
    parent.getWorldQuaternion(this.pq);
    this.hips.quaternion.copy(this.pq.invert()).multiply(this.frame).multiply(this.hipsWorld);
    this.hips.position.copy(pts[this.at.hips]!.pos).applyMatrix4(this.m.copy(parent.matrixWorld).invert());
    this.hips.updateMatrixWorld(true);
    for (const aim of this.aims) {
      const { bone, rest } = aim;
      bone.parent!.getWorldQuaternion(this.pq).invert();
      this.v.setFromMatrixPosition(bone.matrixWorld);
      this.w.subVectors(pts[aim.target]!.pos, this.v).applyQuaternion(this.pq);
      if (this.w.lengthSq() < 1e-10) continue;
      if (rest instanceof THREE.Quaternion) {
        // Turned from the frame it had at death to the frame its two joints make now.
        this.c.subVectors(pts[aim.facing!]!.pos, this.v).applyQuaternion(this.pq);
        this.frameOf(this.w, this.c, this.q).multiply(this.frame.copy(rest).invert());
      } else this.q.setFromUnitVectors(rest, this.w.normalize());
      bone.quaternion.copy(this.q).multiply(aim.local);
      bone.updateMatrixWorld(true);
    }
  }

  /** The orientation of a frame along `a`, turned about it toward `b` (neither is changed). */
  private frameOf(a: THREE.Vector3, b: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    this.side.copy(a).normalize();
    this.fwd.crossVectors(this.side, b).normalize();
    this.up.crossVectors(this.fwd, this.side);
    return out.setFromRotationMatrix(this.m.makeBasis(this.side, this.up, this.fwd));
  }

  /** Puts the model back exactly as it was. */
  restore(): void {
    for (const b of this.bonePoses) {
      b.bone.position.copy(b.position);
      b.bone.quaternion.copy(b.quaternion);
      b.bone.scale.copy(b.scale);
    }
    for (const k of this.kept) {
      k.parent.add(k.obj);
      k.obj.position.copy(k.position);
      k.obj.quaternion.copy(k.quaternion);
      k.obj.scale.copy(k.scale);
      k.obj.visible = k.visible;
    }
    for (const c of this.culled) c.mesh.frustumCulled = c.frustumCulled;
  }
}
