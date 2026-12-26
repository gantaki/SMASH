import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bodyShape } from "./bodyShape.ts";
import { BoneRagdoll, humanoidBones } from "./BoneRagdoll.ts";
import { RAGDOLL, collapse, launchFor, type RagdollWorld } from "./Ragdoll.ts";
import { seedRandom } from "./testRandom.ts";

/**
 * A model on Meshy's humanoid skeleton, as the champions are: an armature in centimetres (scale 0.01) inside the
 * view's body group (scale 1.22), standing with its arms down and facing +z, turned to face `face`.
 */
function humanoid(face = 0) {
  const scene = new THREE.Scene();
  const body = new THREE.Group();
  body.scale.setScalar(1.22);
  body.rotation.y = face;
  scene.add(body);
  const model = new THREE.Group();
  body.add(model);
  const armature = new THREE.Group();
  armature.name = "Armature";
  armature.scale.setScalar(0.01);
  model.add(armature);
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    // Bones of a real rig are turned every which way; the ragdoll must not care.
    b.rotation.set(0.1, -0.2, 0.15);
    parent.add(b);
    b.updateMatrix();
    return b;
  };
  // Positions are given in the armature's space and converted into each parent's (turned) space.
  const place = (name: string, parent: THREE.Object3D, at: [number, number, number]) => {
    armature.updateMatrixWorld(true);
    const local = parent.worldToLocal(armature.localToWorld(new THREE.Vector3(...at)));
    return bone(name, parent, local.x, local.y, local.z);
  };
  const hips = bone("Hips", armature, 0, 100, 0);
  const legs = (side: string, s: number) => {
    const up = place(`${side}UpLeg`, hips, [10 * s, 90, 0]);
    const knee = place(`${side}Leg`, up, [10 * s, 50, 2]);
    const foot = place(`${side}Foot`, knee, [10 * s, 10, 0]);
    place(`${side}ToeBase`, foot, [10 * s, 2, 14]);
  };
  legs("Left", 1);
  legs("Right", -1);
  const s2 = place("Spine02", hips, [0, 110, 0]);
  const s1 = place("Spine01", s2, [0, 120, 0]);
  const chest = place("Spine", s1, [0, 130, 0]);
  const arms = (side: string, s: number) => {
    const shoulder = place(`${side}Shoulder`, chest, [5 * s, 138, 0]);
    const arm = place(`${side}Arm`, shoulder, [16 * s, 138, 0]);
    const fore = place(`${side}ForeArm`, arm, [20 * s, 112, -3]);
    const hand = place(`${side}Hand`, fore, [22 * s, 90, 2]);
    place(`${side}HandIndex1`, hand, [22 * s, 82, 3]);
  };
  arms("Left", 1);
  arms("Right", -1);
  const neck = place("neck", chest, [0, 140, 0]);
  const head = place("Head", neck, [0, 148, 0]);
  place("head_end", head, [0, 172, 0]);
  place("headfront", head, [0, 150, 22]);
  const bones = humanoidBones(model)!;
  const arrow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
  body.add(arrow);
  const quill = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
  quill.position.set(0, 1.2, 0.2);
  body.add(quill);
  scene.updateMatrixWorld(true);
  return { scene, body, model, bones, arrow, quill };
}

const WALL_X = 6;
const world = (slams: string[] = []): RagdollWorld => ({
  collide: (x, _y, _z, r) => (x > WALL_X - r ? { nx: -1, nz: 0, depth: x - (WALL_X - r) } : null),
  impact: (_x, _y, _z, _speed, kind) => slams.push(kind),
});

const settle = (r: BoneRagdoll, seconds = 6) => {
  for (let i = 0; i < seconds * 60; i++) r.update(1 / 60);
};
const at = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3());

describe("bone ragdoll", () => {
  // The ragdoll throws in random jitter: seeded here, so each test sees the same throw every run.
  beforeEach(() => seedRandom(7));
  afterEach(() => vi.restoreAllMocks());

  it("comes to rest on its own, whatever the throw, long before it would be put to sleep regardless", () => {
    for (let n = 0; n < 30; n++) {
      seedRandom(100 + n);
      const m = humanoid(n);
      const r = new BoneRagdoll(m.model, m.bones, n % 2 ? collapse() : launchFor(10 + n * 2, Math.cos(n), Math.sin(n)), world());
      let t = 0;
      while (!r.asleep && t < RAGDOLL.maxAwake) {
        r.update(1 / 60);
        t += 1 / 60;
      }
      // A knee pushed into the floor by its hinge and out again by the floor kept bodies twitching for ever.
      expect(t).toBeLessThan(RAGDOLL.maxAwake * 0.8);
    }
  });

  it("knows a humanoid model from anything else", () => {
    expect(humanoidBones(humanoid().model)).not.toBeNull();
    const pet = new THREE.Group();
    const b = new THREE.Bone();
    b.name = "Pelvis";
    pet.add(b);
    expect(humanoidBones(pet)).toBeNull();
  });

  it("is thrown by the blow, lands lying on the floor and comes to rest", () => {
    const m = humanoid();
    const r = new BoneRagdoll(m.model, m.bones, launchFor(20, 1, 0), world());
    r.update(0.25);
    // In the air at first: the blow lifts it.
    expect(r.joint("hips").y).toBeGreaterThan(1.3);
    settle(r);
    expect(r.asleep).toBe(true);
    expect(r.center.x).toBeGreaterThan(1.5);
    // Lying down: nothing much higher than a body is thick, nothing under the floor.
    for (const b of m.bones.values()) {
      const y = at(b).y;
      expect(y).toBeGreaterThan(-0.05);
      expect(y).toBeLessThan(0.9);
    }
  });

  it("moves the skeleton with its points: every driven bone sits on its joint", () => {
    const m = humanoid(1.2);
    const r = new BoneRagdoll(m.model, m.bones, launchFor(30, 0.6, -0.8), world());
    for (const t of [0.1, 0.4, 1, 3]) {
      settle(r, t);
      m.scene.updateMatrixWorld(true);
      const pairs: [string, Parameters<typeof r.joint>[0]][] = [
        ["Hips", "hips"],
        ["Spine", "chest"],
        ["Head", "head"],
        ["head_end", "crown"],
        ["headfront", "face"],
        ["LeftForeArm", "lElbow"],
        ["LeftHand", "lWrist"],
        ["RightHand", "rWrist"],
        ["LeftLeg", "lKnee"],
        ["RightFoot", "rAnkle"],
        ["LeftToeBase", "lToe"],
      ];
      for (const [bone, joint] of pairs) expect(at(m.bones.get(bone)!).distanceTo(r.joint(joint))).toBeLessThan(0.08);
    }
  });

  it("bends knees forward and keeps the limbs from folding flat", () => {
    for (let n = 0; n < 6; n++) {
      const m = humanoid(n);
      const r = new BoneRagdoll(m.model, m.bones, launchFor(10 + n * 8, Math.cos(n), Math.sin(n)), world());
      settle(r);
      // The body's forward now: across the torso from its right side to its left, then up its spine.
      const side = r.joint("lHip").clone().sub(r.joint("rHip")).add(r.joint("lShoulder").clone().sub(r.joint("rShoulder")));
      const up = r.joint("chest").clone().sub(r.joint("hips"));
      const forward = new THREE.Vector3().crossVectors(side, up).normalize();
      for (const [hip, knee, ankle] of [
        ["lHip", "lKnee", "lAnkle"],
        ["rHip", "rKnee", "rAnkle"],
      ] as const) {
        const mid = r.joint(hip).clone().add(r.joint(ankle)).multiplyScalar(0.5);
        // A knee may sit a little past straight (the hinge's slack), never folded backwards.
        expect(r.joint(knee).clone().sub(mid).dot(forward)).toBeGreaterThan(-0.08);
        expect(r.joint(hip).distanceTo(r.joint(ankle))).toBeGreaterThan(0.4);
      }
    }
  });

  it("is thrown again from where it lies when a blow lands on it, waking up if it had come to rest", () => {
    const m = humanoid();
    const r = new BoneRagdoll(m.model, m.bones, collapse(), world());
    settle(r);
    expect(r.asleep).toBe(true);
    const lying = r.joint("hips").clone();
    r.kick(launchFor(20, 0, 1));
    expect(r.asleep).toBe(false);
    r.update(0.05);
    // From where it was, not from where it died.
    expect(r.joint("hips").distanceTo(lying)).toBeLessThan(1);
    settle(r);
    expect(r.joint("hips").z).toBeGreaterThan(lying.z + 1.5);
  });

  it("slams into a wall instead of flying through it", () => {
    const m = humanoid();
    const slams: string[] = [];
    const r = new BoneRagdoll(m.model, m.bones, launchFor(60, 1, 0), world(slams));
    settle(r);
    expect(slams).toContain("wall");
    for (const b of m.bones.values()) expect(at(b).x).toBeLessThan(WALL_X + 0.05);
  });

  it("drops into the chasm where the floor ends", () => {
    const m = humanoid();
    const r = new BoneRagdoll(m.model, m.bones, launchFor(40, 1, 0), { ...world(), ground: (x) => x < 2 });
    settle(r, 3);
    expect(r.joint("hips").y).toBeLessThan(-5);
  });

  it("carries what is stuck in it, hides the arrow, and puts the model back exactly", () => {
    const m = humanoid();
    const snapshot = () => [...m.bones.values()].map((b) => [b.position.toArray(), b.quaternion.toArray()]);
    const before = snapshot();
    const quillBefore = at(m.quill);
    const r = new BoneRagdoll(m.model, m.bones, launchFor(25, 0, 1), world(), [m.quill], [m.arrow]);
    expect(m.arrow.visible).toBe(false);
    settle(r, 2);
    m.scene.updateMatrixWorld(true);
    // The quill went with the chest.
    expect(at(m.quill).distanceTo(quillBefore)).toBeGreaterThan(1);
    expect(at(m.quill).distanceTo(r.joint("chest"))).toBeLessThan(1);
    r.restore();
    expect(snapshot()).toEqual(before);
    expect(m.arrow.visible).toBe(true);
    expect(m.quill.parent).toBe(m.body);
    expect(m.quill.position.toArray()).toEqual([0, 1.2, 0.2]);
  });

  /** The humanoid above with a skin: rings of vertices round its trunk (`bulk` times as thick), head and limbs. */
  function skinned(face = 0, bulk = 1) {
    const m = humanoid(face);
    const bones = [...m.bones.values()];
    const spots: [string, string | null, number, number][] = [
      ["Hips", "Spine", 0.24 * bulk, 60],
      ["Spine", "neck", 0.2 * bulk, 60],
      ["Head", "head_end", 0.13, 60],
      ...["Left", "Right"].flatMap((s): [string, string, number, number][] => [
        [`${s}Arm`, `${s}ForeArm`, 0.06, 30],
        [`${s}ForeArm`, `${s}Hand`, 0.05, 30],
        [`${s}UpLeg`, `${s}Leg`, 0.09, 30],
        [`${s}Leg`, `${s}Foot`, 0.06, 30],
      ]),
    ];
    const pos: number[] = [];
    const skin: number[] = [];
    m.model.updateWorldMatrix(true, true);
    for (const [from, to, r, n] of spots) {
      const a = at(m.bones.get(from)!);
      const b = at(m.bones.get(to!)!);
      for (let i = 0; i < n; i++) {
        const p = a.clone().lerp(b, i / (n - 1));
        const turn = i * 2.4;
        pos.push(p.x + Math.cos(turn) * r, p.y, p.z + Math.sin(turn) * r);
        skin.push(bones.indexOf(m.bones.get(from)!), 0, 0, 0);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skin, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skin.map((_, i) => (i % 4 ? 0 : 1)), 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    m.model.add(mesh);
    mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
    return m;
  }

  it("measures the body: a trunk wider than its limbs, each limb by its own skin", () => {
    const shape = bodyShape(skinned().model)!;
    expect(shape.trunk.length).toBeGreaterThan(2);
    for (const ball of shape.trunk) expect(ball.radius).toBeGreaterThan(shape.thick.lThigh);
    expect(shape.thick.lThigh).toBeGreaterThan(shape.thick.lFore);
    expect(shape.head!.radius).toBeGreaterThan(0.07);
  });

  it("keeps its forearms out of its trunk and its thighs from turning up behind it, however it lands", () => {
    for (let n = 0; n < 16; n++) {
      seedRandom(300 + n);
      const m = skinned(n);
      const r = new BoneRagdoll(m.model, m.bones, n % 3 ? launchFor(10 + n * 3, Math.cos(n), Math.sin(n)) : collapse(), world());
      settle(r);
      const hips = r.joint("hips");
      const chest = r.joint("chest");
      const spine = new THREE.Line3(hips, chest);
      for (const wrist of ["lWrist", "rWrist"] as const) {
        const p = r.joint(wrist);
        expect(spine.closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p), `${wrist} of ${n}`).toBeGreaterThan(0.12);
      }
      const side = r.joint("lHip").clone().sub(r.joint("rHip")).normalize();
      const up = chest.clone().sub(hips).normalize();
      const forward = new THREE.Vector3().crossVectors(side, up).normalize();
      for (const [hip, knee] of [["lHip", "lKnee"], ["rHip", "rKnee"]] as const) {
        const thigh = r.joint(knee).clone().sub(r.joint(hip)).normalize();
        expect(thigh.dot(forward), `${knee} of ${n}`).toBeGreaterThan(-0.75);
      }
    }
  });

  it("lets go of a wrung spine: cut down in a twist, it does not lie in it", () => {
    const m = skinned();
    m.bones.get("Spine01")!.rotateY(1.2);
    m.bones.get("Spine")!.rotateX(0.8);
    m.scene.updateMatrixWorld(true);
    const r = new BoneRagdoll(m.model, m.bones, launchFor(20, 1, 0), world());
    settle(r);
    const across = r.joint("lShoulder").clone().sub(r.joint("rShoulder")).normalize();
    const below = r.joint("lHip").clone().sub(r.joint("rHip")).normalize();
    expect(across.dot(below)).toBeGreaterThan(0.95);
  });

  it("does not crawl: once down, a body stays where it lies", () => {
    for (let n = 0; n < 12; n++) {
      seedRandom(500 + n);
      const m = skinned(n);
      const r = new BoneRagdoll(m.model, m.bones, collapse(), world());
      settle(r, 2);
      const lying = r.center;
      settle(r, 4);
      expect(r.asleep).toBe(true);
      expect(Math.hypot(r.center.x - lying.x, r.center.z - lying.z), `body ${n}`).toBeLessThan(0.25);
    }
  });

  it("slumps where it stands when its build says so, its puddle on the floor and its leg bones with it", () => {
    const m = skinned();
    const lean = 35;
    const r = new BoneRagdoll(m.model, m.bones, launchFor(40, 1, 0), world(), [], [], { legless: true, slumps: lean });
    const knee = r.joint("lKnee").distanceTo(r.joint("hips"));
    settle(r);
    const up = r.joint("chest").clone().sub(r.joint("hips")).normalize();
    expect(up.y).toBeGreaterThan(Math.cos(THREE.MathUtils.degToRad(lean + 8)));
    expect(r.joint("lKnee").distanceTo(r.joint("hips"))).toBeCloseTo(knee, 1);
  });

  it("keeps its speed in the air however its parts push one another: only the air slows it", () => {
    const joints = ["hips", "chest", "head", "crown", "face", "lHip", "rHip", "lKnee", "rKnee", "lAnkle", "rAnkle", "lToe", "rToe", "lShoulder", "rShoulder", "lElbow", "rElbow", "lWrist", "rWrist"] as const;
    for (let n = 0; n < 8; n++) {
      seedRandom(700 + n);
      const m = skinned(n);
      // Cut down with its legs crossed and an arm across its belly.
      m.bones.get("LeftUpLeg")!.rotateZ(-0.5);
      m.bones.get("RightUpLeg")!.rotateZ(0.5);
      m.bones.get("LeftForeArm")!.rotateZ(-1.5);
      m.scene.updateMatrixWorld(true);
      const r = new BoneRagdoll(m.model, m.bones, launchFor(30, Math.cos(n), Math.sin(n)), { ...world(), collide: () => null, ground: () => false });
      const middle = () => joints.reduce((sum, j) => sum.add(r.joint(j)), new THREE.Vector3()).divideScalar(joints.length).setY(0);
      const a = middle();
      settle(r, 0.25);
      const b = middle();
      settle(r, 0.25);
      const kept = middle().distanceTo(b) / b.distanceTo(a);
      expect(kept, `body ${n}`).toBeCloseTo(Math.exp(-RAGDOLL.airDrag * 0.25), 1);
    }
  });

  it("drags its belly on the floor: a stout body does not slide on like a puck", () => {
    const far = (make: (face: number) => ReturnType<typeof humanoid>) => {
      let sum = 0;
      for (let n = 0; n < 8; n++) {
        seedRandom(900 + n);
        const m = make(n);
        const r = new BoneRagdoll(m.model, m.bones, launchFor(30, -1, 0), { ...world(), collide: () => null });
        const from = r.center;
        settle(r);
        sum += Math.hypot(r.center.x - from.x, r.center.z - from.z) / 8;
      }
      return sum;
    };
    const share = far((n) => skinned(n, 2.2)) / far((n) => humanoid(n));
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(1.15);
  });
});
