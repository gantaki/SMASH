// The death ragdoll of an animated champion model (ADR 0008): its own skeleton goes limp. A point sits on each main
// joint (hips, chest, head, shoulders, elbows, wrists, hips, knees, ankles, toes); the torso is one rigid piece, the
// head another (its base, its top and its face, so a body lying face down does not sink its face into the floor), the
// limbs are chains of fixed length that only fold the way a knee or an elbow does, and the neck is soft.
// The body has a volume (bodyShape.ts, measured on the model): limbs are pushed out of the trunk, the head and one
// another, and the trunk lies on the floor by its belly, not by its spine. It also remembers how it is built: a hip and
// a shoulder turn only so far, the limbs are drawn softly toward the pose the rig was bound in, and the spine lets go of
// whatever the clip had it doing, so a champion cut down in a swing or a sideways run does not lie wrung for ever.
// Every frame each bone is turned to point at the joint after it, so the skinned mesh (and its ink outline, which shares
// the skeleton) follows the points. Cosmetic only, like Ragdoll.ts.

import * as THREE from "three";
import { bodyShape, type BodyShape, type Part } from "./bodyShape.ts";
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
/** On a body without legs (flippers, a puddle of wax) what the leg bones carry is part of the trunk. */
const LEG_JOINTS: readonly Joint[] = ["lKnee", "lAnkle", "lToe", "rKnee", "rAnkle", "rToe"];
/** A head sunk in a barrel of a body (Chanchu) has no neck to go limp: it is part of the trunk too. */
const HEAD_JOINTS: readonly Joint[] = ["head", "crown", "face"];
/** The spine and collarbones, which let go of the clip's pose, parents before children. */
const SPINE = ["Spine02", "Spine01", "Spine", "LeftShoulder", "RightShoulder"] as const;
/** The limbs' segments, as capsules between two joints. */
const SEGMENTS: readonly (readonly [Part, Joint, Joint])[] = [
  ["lUpper", "lShoulder", "lElbow"],
  ["lFore", "lElbow", "lWrist"],
  ["rUpper", "rShoulder", "rElbow"],
  ["rFore", "rElbow", "rWrist"],
  ["lThigh", "lHip", "lKnee"],
  ["lShin", "lKnee", "lAnkle"],
  ["rThigh", "rHip", "rKnee"],
  ["rShin", "rKnee", "rAnkle"],
];
/** Which segments meet which: not the two of one limb, nor an upper arm and a thigh, which cannot reach. */
const MEET: readonly (readonly [Part, Part])[] = [
  ["lThigh", "rThigh"],
  ["lThigh", "rShin"],
  ["lShin", "rThigh"],
  ["lShin", "rShin"],
  ["lFore", "rFore"],
  ["lFore", "rUpper"],
  ["lUpper", "rFore"],
  ["lFore", "lThigh"],
  ["lFore", "rThigh"],
  ["rFore", "lThigh"],
  ["rFore", "rThigh"],
  ["lFore", "lShin"],
  ["lFore", "rShin"],
  ["rFore", "lShin"],
  ["rFore", "rShin"],
];
/**
 * How far a limb turns at its root: [root, joint, how far its middle way is tipped ahead of how it hangs at rest, how far
 * it turns off that middle way], in degrees. A thigh goes well ahead and out, little behind; an arm nearly anywhere.
 */
const REACH: readonly (readonly [Joint, Joint, number, number])[] = [
  ["lHip", "lKnee", 32, 58],
  ["rHip", "rKnee", 32, 58],
  ["lShoulder", "lElbow", 40, 95],
  ["rShoulder", "rElbow", 40, 95],
];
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
  /**
   * How far the head goes over, in degrees, on a chest `chest` thick (a fraction of the leg's length) or slighter; less on
   * a thicker one, and on one thicker than `barrel` not at all.
   */
  nod: 52,
  chest: 0.3,
  barrel: 0.55,
  /** The knees stay at least this far (a fraction of the torso's height) from the chest: no leg folds into the belly. */
  knee: 0.55,
  /** How far a knee or an elbow may sit on the wrong side of straight, as a fraction of the leg's length. */
  hingeSlack: 0.04,
  /** How long the spine takes to let go of the pose it died in (s). */
  relax: 0.35,
  /**
   * The rig's own shape: each limb joint is drawn toward where it sat in the pose the rig was bound in, as a spring (1/s,
   * its frequency) with its swing damped (1/s). Soft: gravity (24) sags a held arm by `gravity / memory²`, half a metre.
   */
  memory: 6.5,
  damping: 4.5,
  /**
   * A trunk still upright this long after the last blow (s) is let go of over as long again, to this share of the hold:
   * a body lying down keeps its shape, one on its feet is dead weight and goes down.
   */
  holdFrom: 0.45,
  holdFor: 0.6,
  holdLeft: 0.15,
  /**
   * Drag on everything (1/s) once the fall is over (s), and then so much of it (`stop`, from `stopFrom`) that parts
   * leaning on one another stop shifting: a body lies still, whatever it lies on.
   */
  settleFrom: 1.4,
  settle: 5,
  stopFrom: 2.4,
  stop: 25,
  /**
   * From here (s) the body's own time runs down to nothing over `rundown` (s), if it lies on a floor: one that would still
   * roll or sag slows to a stop with no jerk, and is asleep.
   */
  rundownFrom: 3,
  rundown: 1,
  /** How much of their measured thickness parts keep from one another: flesh and cloth press in a little. */
  press: 0.85,
  /** How much of an overlap is undone in one pass, and of that how much by the trunk rather than the limb. */
  push: 0.45,
  trunkGives: 0.3,
  /** The most an overlap moves a part in one pass (m): a pose that died deep in itself comes apart without a jump. */
  most: 0.012,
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

interface Capsule {
  a: number;
  b: number;
  radius: number;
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
  /** The same in the bind pose, which the trunk eases to, and as it was at death. */
  private readonly torsoBind: THREE.Vector3[] = [];
  private readonly torsoDeath: THREE.Vector3[] = [];
  private readonly restFrame = new THREE.Quaternion();
  /** The hips' turn in the torso's frame, at death and in the bind pose. */
  private readonly hipsDeath = new THREE.Quaternion();
  private readonly hipsBind = new THREE.Quaternion();
  private readonly spine: { bone: THREE.Bone; death: THREE.Quaternion; bind: THREE.Quaternion }[] = [];
  private relaxed = 0;
  /** Seconds since the last blow. */
  private since = 0;
  /** 0 while it moves as it will, to 1 as everything is brought to a stop (`stopFrom`): the parts leave off pushing too. */
  private stopping = 0;
  /** The least the trunk's up may point up: a body that slumps where it stands (Tenebra) does not go over. */
  private upright = -1;
  /** The trunk's balls in the torso's frame, about its centre; the head's ball between its base and its face. */
  private readonly trunk: { at: THREE.Vector3; radius: number }[] = [];
  private headRadius = 0;
  /** The trunk's bulk touched the floor in the last step. */
  private trunkDown = false;
  private readonly capsules = new Map<Part, Capsule>();
  private readonly meets: { a: Capsule; b: Capsule; apart: number }[] = [];
  /** Limb joints drawn to the bind pose: where each sits in the torso's frame, about its centre. */
  private readonly memory: { point: number; at: THREE.Vector3 }[] = [];
  private readonly reach: { root: number; joint: number; way: THREE.Vector3; cos: number }[] = [];
  /** The body's forward direction in the torso's frame: knees bend toward it, elbows away. */
  private readonly forward: THREE.Vector3;
  private readonly hips: THREE.Bone;
  private readonly aims: Aim[] = [];
  /** The knees and elbows it has: a body without legs has no knees. */
  private readonly hinges: typeof HINGES;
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
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly fromPrev = new THREE.Vector3();
  private readonly toPrev = new THREE.Vector3();
  private readonly frame = new THREE.Quaternion();

  /**
   * @param model the champion's model, posed as it was when it died
   * @param bones its bones (humanoidBones)
   * @param carry objects that ride the chest from now on (quills stuck in it)
   * @param hide objects that disappear (the facing arrow)
   * @param build of a body that is not two legs and a trunk: `legless`, its leg bones are flippers or a puddle and stay
   * with the trunk (characters.ts LEGLESS); `slumps`, how far the trunk leans from upright at most, in degrees
   */
  constructor(
    model: THREE.Object3D,
    bones: Map<string, THREE.Bone>,
    impulse: Impulse,
    world: RagdollWorld,
    carry: readonly THREE.Object3D[] = [],
    hide: readonly THREE.Object3D[] = [],
    { legless = false, slumps = 180 }: { legless?: boolean; slumps?: number } = {},
  ) {
    this.upright = Math.cos(THREE.MathUtils.degToRad(slumps));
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
    const shape = bodyShape(model);
    const R = BONE_RAGDOLL.radius;
    const radius = (j: Joint): number => {
      const k = j.replace(/^[lr](?=[A-Z])/, "").toLowerCase() as keyof typeof R;
      return (R[k] ?? 0.08) * leg;
    };

    for (const j of JOINT_NAMES) this.at[j] = this.body.add(p0(j), new THREE.Vector3(), radius(j));
    const at = this.at;
    this.launch(impulse);

    const chest = shape ? this.chestOf(shape) : 0;
    const barrel = chest > BONE_RAGDOLL.barrel;
    const torso = [...TORSO, ...(legless ? LEG_JOINTS : []), ...(barrel ? HEAD_JOINTS : [])];
    /** Not held rigid with the trunk. */
    const free = (j: Joint) => !torso.includes(j);
    for (const [a, b] of BONES) if (free(b)) this.body.link(at[a], at[b]);
    this.hinges = HINGES.filter(([, , b]) => free(b));
    for (const [a, mid, b, fold] of this.hinges) {
      const length = (p0(a).distanceTo(p0(mid)) + p0(mid).distanceTo(p0(b))) * fold;
      this.body.links.push({ a: at[a], b: at[b], length, stiffness: 1, atLeast: true });
    }
    // A soft neck: the head is pulled back toward where it sat on the shoulders, and never folds into the chest.
    if (!barrel) {
      this.body.link(at.head, at.lShoulder, BONE_RAGDOLL.neck);
      this.body.link(at.head, at.rShoulder, BONE_RAGDOLL.neck);
    }
    const neckLength = p0("chest").distanceTo(p0("head")) + p0("head").distanceTo(p0("crown"));
    this.body.links.push({ a: at.crown, b: at.chest, length: neckLength * BONE_RAGDOLL.neckFold, stiffness: 1, atLeast: true });
    const torsoHeight = p0("chest").distanceTo(p0("hips"));
    for (const knee of ["lKnee", "rKnee"] as const) {
      if (!free(knee)) continue;
      this.body.links.push({ a: at[knee], b: at.chest, length: torsoHeight * BONE_RAGDOLL.knee, stiffness: 1, atLeast: true });
    }

    this.torso = torso.map((j) => at[j]);
    this.torsoFrame(this.restFrame);
    const c = this.torsoCentre(new THREE.Vector3());
    const inv = this.restFrame.clone().invert();
    for (const i of this.torso) this.torsoRest.push(this.body.points[i]!.pos.clone().sub(c).applyQuaternion(inv));
    for (const p of this.torsoRest) this.torsoDeath.push(p.clone());
    // The model faces +z in its own space.
    this.forward = new THREE.Vector3(0, 0, 1).transformDirection(model.matrixWorld).setY(0).normalize().applyQuaternion(inv);

    this.hips = bones.get("Hips")!;
    this.hipsDeath.copy(inv).multiply(this.hips.getWorldQuaternion(new THREE.Quaternion()));
    this.hipsBind.copy(this.hipsDeath);
    if (shape) this.build(shape, bones, torso, leg, free);
    for (const [name, target, facing] of AIMS) {
      if (!free(target)) continue;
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

  /** How thick the top of the trunk is, as a fraction of the leg's length. */
  private chestOf(shape: BodyShape): number {
    const p = (n: string) => shape.joints.get(n)!;
    const leg = p("LeftUpLeg").distanceTo(p("LeftLeg")) + p("LeftLeg").distanceTo(p("LeftFoot"));
    return (shape.trunk[shape.trunk.length - 1]?.radius ?? 0) / leg;
  }

  /** Takes the body's volume, its limits and the pose it eases to from the shape measured on its model. */
  private build(shape: BodyShape, bones: Map<string, THREE.Bone>, torso: readonly Joint[], leg: number, free: (j: Joint) => boolean): void {
    const at = this.at;
    const bind = (j: Joint) => shape.joints.get(JOINTS[j]);
    if (!JOINT_NAMES.every(bind)) return;
    // The bind pose is in units of its own (gltfpack's grid): the leg says how large they are here.
    const b = (j: Joint) => bind(j)!;
    const unit = leg / (b("lHip").distanceTo(b("lKnee")) + b("lKnee").distanceTo(b("lAnkle")));
    const frame = this.frameFrom((j) => b(j), new THREE.Quaternion());
    const inv = frame.clone().invert();
    const centre = new THREE.Vector3();
    for (const j of torso) centre.add(b(j));
    centre.divideScalar(torso.length);
    const within = (p: THREE.Vector3) => p.clone().sub(centre).applyQuaternion(inv).multiplyScalar(unit);
    for (const j of torso) this.torsoBind.push(within(b(j)));
    this.hipsBind.copy(inv).multiply(shape.turn.get("Hips")!);
    for (const name of SPINE) {
      const bone = bones.get(name);
      const to = shape.local.get(name);
      if (bone && to) this.spine.push({ bone, death: bone.quaternion.clone(), bind: to });
    }

    const press = BONE_RAGDOLL.press;
    for (const ball of shape.trunk) this.trunk.push({ at: within(ball.at), radius: ball.radius * unit * press });
    this.headRadius = (shape.head?.radius ?? 0) * unit * press;
    for (const [part, from, to] of SEGMENTS) {
      if (free(to)) this.capsules.set(part, { a: at[from], b: at[to], radius: shape.thick[part] * unit * press });
    }
    for (const [p, q] of MEET) {
      const a = this.capsules.get(p);
      const c = this.capsules.get(q);
      if (a && c) this.meets.push({ a, b: c, apart: a.radius + c.radius });
    }
    // Knees, elbows and what is below them lie on the floor by their own thickness.
    for (const [part, , to] of SEGMENTS) if (free(to)) this.body.points[at[to]]!.radius = Math.max(this.body.points[at[to]]!.radius * 0.8, shape.thick[part] * unit * 0.75);

    for (const j of ["lElbow", "lWrist", "rElbow", "rWrist", "lKnee", "lAnkle", "rKnee", "rAnkle", "crown"] as const) {
      if (free(j)) this.memory.push({ point: at[j], at: within(b(j)) });
    }
    const nod = BONE_RAGDOLL.nod * Math.min(1, BONE_RAGDOLL.chest / Math.max(1e-3, this.chestOf(shape)));
    for (const [root, joint, ahead, wide] of [...REACH, ["chest", "crown", 0, nod] as const]) {
      if (!free(joint)) continue;
      const way = b(joint).clone().sub(b(root)).applyQuaternion(inv).normalize();
      // Tipped ahead about the body's own side: ahead is its front, whichever way the limb hangs.
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(inv);
      const turn = THREE.MathUtils.degToRad(ahead);
      way.multiplyScalar(Math.cos(turn)).addScaledVector(front, Math.sin(turn)).normalize();
      this.reach.push({ root: at[root], joint: at[joint], way, cos: Math.cos(THREE.MathUtils.degToRad(wide)) });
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
    this.since = 0;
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
    const { rundownFrom, rundown } = BONE_RAGDOLL;
    const late = this.body.supported(this.body.points[this.at.hips]!.pos) ? THREE.MathUtils.clamp((this.since - rundownFrom) / rundown, 0, 1) : 0;
    this.since += dt * late;
    if (late >= 1) this.still.asleep = true;
    this.acc = Math.min(this.acc + dt * (1 - late), 0.1);
    while (this.acc >= RAGDOLL.step) {
      this.acc -= RAGDOLL.step;
      this.ease(RAGDOLL.step);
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

  /** Before each step: the trunk eases to the bind pose, and the limbs are drawn toward theirs. */
  private ease(h: number): void {
    const pts = this.body.points;
    this.since += h;
    const over = this.since - BONE_RAGDOLL.settleFrom;
    this.stopping = THREE.MathUtils.clamp((this.since - BONE_RAGDOLL.stopFrom) / 0.8, 0, 1);
    if (over > 0) {
      const keep = Math.max(0, 1 - (BONE_RAGDOLL.settle * Math.min(1, over) + BONE_RAGDOLL.stop * this.stopping) * h);
      for (const p of pts) if (this.body.supported(p.pos)) p.vel.multiplyScalar(keep);
    }
    if (this.trunkDown) {
      // The belly drags on the floor as a joint does; the joints inside it never touch.
      const slide = Math.max(0, 1 - RAGDOLL.groundFriction * h);
      for (const i of this.torso) {
        const p = pts[i]!;
        if (p.grounded) continue;
        p.vel.x *= slide;
        p.vel.z *= slide;
      }
      this.trunkDown = false;
    }
    if (this.torsoBind.length && this.relaxed < 1) {
      this.relaxed = Math.min(1, this.relaxed + h / BONE_RAGDOLL.relax);
      const t = THREE.MathUtils.smoothstep(this.relaxed, 0, 1);
      this.torsoRest.forEach((p, n) => p.lerpVectors(this.torsoDeath[n]!, this.torsoBind[n]!, t));
    }
    if (!this.memory.length) return;
    this.torsoFrame(this.frame);
    this.torsoCentre(this.c);
    // How the trunk itself moves: the limbs' swing is damped against it, not against the ground.
    this.w.set(0, 0, 0);
    for (const i of this.torso) this.w.add(pts[i]!.vel);
    this.w.divideScalar(this.torso.length);
    const { damping, holdFrom, holdFor, holdLeft } = BONE_RAGDOLL;
    const up = this.v.set(0, 1, 0).applyQuaternion(this.frame).y;
    const loose = THREE.MathUtils.smoothstep(this.since, holdFrom, holdFrom + holdFor) * THREE.MathUtils.smoothstep(up, 0.35, 0.65);
    const memory = BONE_RAGDOLL.memory * THREE.MathUtils.lerp(1, holdLeft, loose);
    for (const { point, at } of this.memory) {
      const p = pts[point]!;
      this.v.copy(at).applyQuaternion(this.frame).add(this.c).sub(p.pos).multiplyScalar(memory * memory * h);
      // On the floor friction rules: a limb lies where it fell unless it is well out of its place.
      if (p.grounded) this.v.multiplyScalar(0.25);
      this.v.addScaledVector(this.side.subVectors(p.vel, this.w), -damping * h);
      p.vel.add(this.v);
      // As much the other way: a hold of its own on its limbs does not carry a body along.
      for (const i of this.torso) pts[i]!.vel.addScaledVector(this.v, -1 / this.torso.length);
    }
  }

  /** The torso's orientation: its up from the hips to the shoulders, its side from left to right. */
  private torsoFrame(out: THREE.Quaternion): THREE.Quaternion {
    return this.frameFrom((j) => this.body.points[this.at[j]]!.pos, out);
  }

  private frameFrom(p: (j: Joint) => THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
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
    if (this.upright > -1) this.straighten();
    this.torsoCentre(this.c);
    this.torso.forEach((i, n) => pts[i]!.pos.copy(this.torsoRest[n]!).applyQuaternion(this.frame).add(this.c));
    // A body can neither push itself along nor hold itself back: whatever its parts do to one another, its middle stays
    // where it was and keeps its speed. The shares each part takes of a push are not equal (a limb gives more than the
    // trunk), and left at that a corpse crawled, and a thrown one fell half as far.
    this.middle("pos", this.from);
    this.middle("prev", this.fromPrev);
    this.fwd.copy(this.forward).applyQuaternion(this.frame);
    for (const [a, mid, b, , forward] of this.hinges) {
      const joint = pts[this.at[mid]]!.pos;
      this.v.addVectors(pts[this.at[a]]!.pos, pts[this.at[b]]!.pos).multiplyScalar(0.5);
      // A little slack around straight: a leg lying straight on the floor face down would otherwise have its knee
      // pushed into the floor by the hinge and out by the floor, step after step, and never lie still.
      const s = this.w.subVectors(joint, this.v).dot(this.fwd) * (forward ? 1 : -1);
      if (s < -this.slack) joint.addScaledVector(this.fwd, (-this.slack - s) * (forward ? 1 : -1));
    }
    this.limits();
    this.volume();
    this.middle("pos", this.to).sub(this.from).divideScalar(pts.length);
    this.middle("prev", this.toPrev).sub(this.fromPrev).divideScalar(pts.length);
    for (const p of pts) {
      p.pos.x -= this.to.x;
      p.pos.z -= this.to.z;
      p.prev.x -= this.toPrev.x;
      p.prev.z -= this.toPrev.z;
    }
  };

  /** The sum of where every point is, or was at the start of the step. */
  private middle(when: "pos" | "prev", out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    for (const p of this.body.points) out.add(p[when]);
    return out;
  }

  /** Turns the trunk's frame back up to the most it may lean, if there is a floor under it to stand on. */
  private straighten(): void {
    this.v.set(0, 1, 0).applyQuaternion(this.frame);
    if (this.v.y >= this.upright || !this.body.supported(this.body.points[this.at.hips]!.pos)) return;
    this.w.set(this.v.x, 0, this.v.z);
    if (this.w.lengthSq() < 1e-8) this.w.set(1, 0, 0);
    this.w.normalize().multiplyScalar(Math.sqrt(1 - this.upright * this.upright)).setY(this.upright);
    this.frame.premultiply(this.q.setFromUnitVectors(this.v, this.w));
  }

  /**
   * Moves a point out of an overlap. What it takes to stop it coming in counts as its motion; the rest, making room, does
   * not, or every overlap undone would fling it away and nothing would ever lie still.
   */
  private nudge(i: number, by: THREE.Vector3, k: number): void {
    const p = this.body.points[i]!;
    const size = by.lengthSq() * k * k;
    if (size < 1e-14) return;
    const inward = -((p.pos.x - p.prev.x) * by.x + (p.pos.y - p.prev.y) * by.y + (p.pos.z - p.prev.z) * by.z) * k;
    p.pos.addScaledVector(by, k);
    p.prev.addScaledVector(by, k * (1 - THREE.MathUtils.clamp(inward / size, 0, 1)));
  }

  /** A hip, a shoulder and the neck turn only so far off their middle way. */
  private limits(): void {
    const pts = this.body.points;
    for (const { root, joint, way, cos } of this.reach) {
      const p = pts[joint]!.pos;
      const from = pts[root]!.pos;
      this.v.subVectors(p, from);
      const length = this.v.length();
      if (length < 1e-6) continue;
      this.v.divideScalar(length);
      this.w.copy(way).applyQuaternion(this.frame);
      const along = this.v.dot(this.w);
      if (along >= cos) continue;
      // Onto the edge of the cone, straight toward its middle; half the way a pass, so it leans in and does not snap.
      this.side.copy(this.v).addScaledVector(this.w, -along);
      if (this.side.lengthSq() < 1e-8) this.side.set(this.w.y, this.w.z, this.w.x).addScaledVector(this.w, -this.side.dot(this.w));
      this.side.normalize();
      this.w.multiplyScalar(cos).addScaledVector(this.side, Math.sqrt(1 - cos * cos)).multiplyScalar(length).add(from);
      this.nudge(joint, this.w.sub(p), 0.5);
    }
  }

  /** Keeps the parts out of one another, and the trunk's own bulk out of the floor. */
  private volume(): void {
    const pts = this.body.points;
    if (!this.trunk.length) return;
    this.torsoCentre(this.c);
    for (const { at, radius } of this.trunk) {
      const ball = this.up.copy(at).applyQuaternion(this.frame).add(this.c);
      if (ball.y < radius && this.body.supported(ball)) {
        this.trunkDown = true;
        this.pushTrunk(ball, this.v.set(0, Math.min(radius - ball.y, 0.03), 0));
      }
      for (const [part, limb] of this.capsules) {
        // The upper arm and the thigh are rooted in the trunk: only what is past their middle can be out of it.
        const start = part.endsWith("Upper") || part.endsWith("Thigh") ? 0.6 : 0.15;
        this.pushOff(ball, radius, limb, start, true);
      }
    }
    if (this.headRadius > 0) {
      const ball = this.up.copy(pts[this.at.head]!.pos).add(pts[this.at.crown]!.pos).multiplyScalar(0.5);
      for (const part of ["lFore", "rFore", "lShin", "rShin"] as const) {
        const limb = this.capsules.get(part);
        if (limb) this.pushOff(ball, this.headRadius, limb, 0.15, false);
      }
    }
    for (const { a, b, apart } of this.meets) this.part(a, b, apart);
  }

  /** Pushes a limb's segment off a ball of the trunk or the head, the trunk giving way a little. */
  private pushOff(ball: THREE.Vector3, radius: number, limb: Capsule, start: number, trunk: boolean): void {
    const a = this.body.points[limb.a]!.pos;
    const b = this.body.points[limb.b]!.pos;
    this.side.subVectors(b, a);
    const t = THREE.MathUtils.clamp(this.w.subVectors(ball, a).dot(this.side) / Math.max(1e-8, this.side.lengthSq()), start, 1);
    this.v.copy(a).addScaledVector(this.side, t).sub(ball);
    const d = this.v.length();
    const over = radius + limb.radius - d;
    if (over <= 0 || d < 1e-6) return;
    const { push, most, trunkGives } = BONE_RAGDOLL;
    this.v.multiplyScalar((Math.min(over * push, most) * (1 - this.stopping)) / d);
    const give = trunk ? trunkGives : 0;
    this.shift(limb, t, this.v, 1 - give);
    if (give) this.pushTrunk(ball, this.v.multiplyScalar(-give));
  }

  /** Pushes two limbs' segments apart where they come nearest. */
  private part(a: Capsule, b: Capsule, apart: number): void {
    const pts = this.body.points;
    const p = pts[a.a]!.pos;
    const q = pts[b.a]!.pos;
    const u = this.side.subVectors(pts[a.b]!.pos, p);
    const v = this.fwd.subVectors(pts[b.b]!.pos, q);
    const w = this.w.subVectors(p, q);
    const uu = u.lengthSq();
    const vv = v.lengthSq();
    const uv = u.dot(v);
    const uw = u.dot(w);
    const vw = v.dot(w);
    const den = uu * vv - uv * uv;
    let s = den > 1e-9 ? THREE.MathUtils.clamp((uv * vw - vv * uw) / den, 0, 1) : 0.5;
    const t = THREE.MathUtils.clamp((uv * s + vw) / Math.max(1e-8, vv), 0, 1);
    s = THREE.MathUtils.clamp((uv * t - uw) / Math.max(1e-8, uu), 0, 1);
    this.v.copy(w).addScaledVector(u, s).addScaledVector(v, -t);
    const d = this.v.length();
    if (d >= apart || d < 1e-6) return;
    this.v.multiplyScalar((Math.min((apart - d) * BONE_RAGDOLL.push, BONE_RAGDOLL.most) * (1 - this.stopping)) / d / 2);
    this.shift(a, s, this.v, 1);
    this.shift(b, t, this.v, -1);
  }

  /** Moves a segment at a share `t` of its length by `by` × `k`, its two ends as they carry that point. */
  private shift(limb: Capsule, t: number, by: THREE.Vector3, k: number): void {
    const carried = t * t + (1 - t) * (1 - t);
    this.nudge(limb.a, by, (k * (1 - t)) / carried);
    this.nudge(limb.b, by, (k * t) / carried);
  }

  /** Moves the trunk at a place in it: the joints near it most, so it turns as well (it is made rigid again next pass). */
  private pushTrunk(at: THREE.Vector3, by: THREE.Vector3): void {
    let nearest = Infinity;
    for (const i of this.torso) nearest = Math.min(nearest, this.body.points[i]!.pos.distanceToSquared(at));
    const soft = nearest + 0.02;
    for (const i of this.torso) {
      this.nudge(i, by, soft / (this.body.points[i]!.pos.distanceToSquared(at) + 0.02));
    }
  }

  /** Puts the bones where the points are. */
  private pose(): void {
    const pts = this.body.points;
    const parent = this.hips.parent!;
    parent.updateWorldMatrix(true, false);
    // The hips turn with the torso, from how they sat in it at death to how they do in the bind pose, and sit on their point.
    const ease = THREE.MathUtils.smoothstep(this.relaxed, 0, 1);
    this.torsoFrame(this.frame).multiply(this.q.slerpQuaternions(this.hipsDeath, this.hipsBind, ease));
    parent.getWorldQuaternion(this.pq);
    this.hips.quaternion.copy(this.pq.invert()).multiply(this.frame);
    for (const { bone, death, bind } of this.spine) bone.quaternion.slerpQuaternions(death, bind, ease);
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
