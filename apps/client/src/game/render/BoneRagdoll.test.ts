import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
});
