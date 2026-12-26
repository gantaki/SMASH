// What a champion's body is like to a ragdoll (BoneRagdoll.ts): how thick its limbs are, the balls its trunk and head
// fill, and the pose its rig was bound in. Read off the model itself, so a toad's belly and an elf's waist are each
// their own size with nothing to set by hand. Measured once a model, as it loads (it takes some 10 ms, a dropped frame if
// it waited for a death), and kept with its geometry.

import * as THREE from "three";

/** The parts whose thickness is measured, by the bones whose skin they are. */
const PARTS: readonly (readonly [part: string, bones: RegExp, from: string, to: string])[] = [
  ["lUpper", /^LeftArm$/, "LeftArm", "LeftForeArm"],
  ["lFore", /^LeftForeArm$/, "LeftForeArm", "LeftHand"],
  ["rUpper", /^RightArm$/, "RightArm", "RightForeArm"],
  ["rFore", /^RightForeArm$/, "RightForeArm", "RightHand"],
  ["lThigh", /^LeftUpLeg$/, "LeftUpLeg", "LeftLeg"],
  ["lShin", /^LeftLeg$/, "LeftLeg", "LeftFoot"],
  ["rThigh", /^RightUpLeg$/, "RightUpLeg", "RightLeg"],
  ["rShin", /^RightLeg$/, "RightLeg", "RightFoot"],
];
export type Part = "lUpper" | "lFore" | "rUpper" | "rFore" | "lThigh" | "lShin" | "rThigh" | "rShin";
const TRUNK = /^(Hips|Spine\d*)$/;
const HEAD = /^Head$/;
/** The trunk is cut across into this many slices, each filled with balls side by side. */
const SLICES = 4;

export interface Ball {
  /** In the bind pose's own space. */
  at: THREE.Vector3;
  radius: number;
}

export interface BodyShape {
  /** Where each bone stood when the skin was bound to it, and how it was turned there and against its parent. */
  joints: ReadonlyMap<string, THREE.Vector3>;
  local: ReadonlyMap<string, THREE.Quaternion>;
  turn: ReadonlyMap<string, THREE.Quaternion>;
  /** Half the thickness of each limb's segments. */
  thick: Readonly<Record<Part, number>>;
  trunk: readonly Ball[];
  head: Ball | null;
}

const known = new WeakMap<THREE.BufferGeometry, BodyShape | null>();

/** The value a share `q` of the numbers lie under (they are sorted in place). */
function quantile(values: number[], q: number): number {
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor(values.length * q))] ?? 0;
}

/** The shape of a skinned champion, in the units of its bind pose; null for a model with no skin to measure. */
export function bodyShape(model: THREE.Object3D): BodyShape | null {
  let mesh: THREE.SkinnedMesh | undefined;
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (!mesh || m.geometry.attributes.position!.count > mesh.geometry.attributes.position!.count)) mesh = m;
  });
  if (!mesh) return null;
  const kept = known.get(mesh.geometry);
  if (kept !== undefined) return kept;
  const shape = measure(mesh);
  known.set(mesh.geometry, shape);
  return shape;
}

function measure(mesh: THREE.SkinnedMesh): BodyShape | null {
  const { bones, boneInverses } = mesh.skeleton;
  const joints = new Map<string, THREE.Vector3>();
  const turn = new Map<string, THREE.Quaternion>();
  const m = new THREE.Matrix4();
  bones.forEach((b, i) => {
    const at = new THREE.Vector3();
    const q = new THREE.Quaternion();
    m.copy(boneInverses[i]!).invert().decompose(at, q, new THREE.Vector3());
    joints.set(b.name, at);
    turn.set(b.name, q);
  });
  const local = new Map<string, THREE.Quaternion>();
  for (const b of bones) {
    const up = b.parent && turn.get(b.parent.name);
    if (up) local.set(b.name, up.clone().invert().multiply(turn.get(b.name)!));
  }
  const need = ["Hips", "Spine", "LeftUpLeg", "RightUpLeg", "LeftArm", "RightArm", ...PARTS.flatMap(([, , a, b]) => [a, b])];
  if (!need.every((n) => joints.has(n))) return null;

  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!position || !skinIndex || !skinWeight) return null;
  const limbs = PARTS.map(([, , a, b]) => new THREE.Line3(joints.get(a)!, joints.get(b)!));
  const reach: number[][] = PARTS.map(() => []);
  const part = bones.map((b) => PARTS.findIndex(([, is]) => is.test(b.name)));
  const trunk: THREE.Vector3[] = [];
  const head: THREE.Vector3[] = [];
  const near = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    let bone = 0;
    let most = -1;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (w > most) {
        most = w;
        bone = skinIndex.getComponent(i, k);
      }
    }
    const p = new THREE.Vector3().fromBufferAttribute(position, i);
    const n = part[bone]!;
    if (n >= 0) reach[n]!.push(limbs[n]!.closestPointToPoint(p, true, near).distanceTo(p));
    else if (TRUNK.test(bones[bone]!.name)) trunk.push(p);
    else if (HEAD.test(bones[bone]!.name)) head.push(p);
  }
  const leg = limbs[4]!.distance() + limbs[5]!.distance();
  const thick = Object.fromEntries(
    // A sleeve, a held shield or a pauldron on the same bone is not the arm: neither end of the range is believed.
    PARTS.map(([name], n) => [name, THREE.MathUtils.clamp(quantile(reach[n]!, 0.5), leg * 0.05, leg * 0.2)]),
  ) as Record<Part, number>;
  return { joints, local, turn, thick, trunk: balls(trunk, leg), head: headBall(head) };
}

/** Fills the trunk: a ball in each slice of its height, or two or three side by side where it is wider than deep. */
function balls(skin: THREE.Vector3[], leg: number): Ball[] {
  if (skin.length < 40) return [];
  const low = quantile(skin.map((p) => p.y), 0.04);
  const high = quantile(skin.map((p) => p.y), 0.96);
  const out: Ball[] = [];
  for (let s = 0; s < SLICES; s++) {
    const a = low + ((high - low) * s) / SLICES;
    const slice = skin.filter((p) => p.y >= a && p.y <= a + (high - low) / SLICES);
    if (slice.length < 10) continue;
    // Not to the very skin: the last of it is folds and straps, and a hand on a belly presses in a little.
    const span = (axis: "x" | "z"): [number, number] => {
      const v = slice.map((p) => p[axis]);
      return [quantile(v, 0.1), quantile(v, 0.9)];
    };
    const [x0, x1] = span("x");
    const [z0, z1] = span("z");
    const radius = Math.max(leg * 0.06, Math.min(x1 - x0, z1 - z0) / 2);
    const aside = Math.max(0, (x1 - x0) / 2 - radius);
    const y = a + (high - low) / SLICES / 2;
    const n = aside < radius * 0.3 ? 1 : aside < radius * 1.2 ? 2 : 3;
    for (let k = 0; k < n; k++) out.push({ at: new THREE.Vector3((x0 + x1) / 2 + (n === 1 ? 0 : aside * ((2 * k) / (n - 1) - 1)), y, (z0 + z1) / 2), radius });
  }
  return out;
}

function headBall(skin: THREE.Vector3[]): Ball | null {
  if (skin.length < 40) return null;
  const mid = (axis: "x" | "y" | "z") => {
    const v = skin.map((p) => p[axis]);
    const a = quantile(v, 0.1);
    return [(a + quantile(v, 0.9)) / 2, (quantile(v, 0.9) - a) / 2] as const;
  };
  const [x, rx] = mid("x");
  const [y, ry] = mid("y");
  const [z, rz] = mid("z");
  // The middle one of the three: not the length of a snout or of a crown of quills, nor the flat of a face.
  return { at: new THREE.Vector3(x, y, z), radius: rx + ry + rz - Math.min(rx, ry, rz) - Math.max(rx, ry, rz) };
}
