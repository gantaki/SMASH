// The moth GLB has three detached pieces skinned to the nearest limbs. Give each a real pivot before
// SkeletonUtils clones the rig. The skin attributes stay shared, only the bones move per champion.
import * as THREE from "three";

export function rigMoth(root: THREE.Object3D): void {
  // The new legless flight build already owns these three joints. Leave its skin untouched.
  if (root.getObjectByName("WingL") && root.getObjectByName("WingR") && root.getObjectByName("LanternPivot")) return;
  const mesh = root.getObjectByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh | undefined;
  const spine = root.getObjectByName("Spine"), hand = root.getObjectByName("RightHand");
  if (!mesh || !spine || !hand || !mesh.geometry.index) return;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!position || !skinIndex || !skinWeight || !(position.array instanceof Uint16Array)) return;

  // Weld UV seams by the exact quantized xyz, then group triangles into islands, independent of index order.
  const links = new Int32Array(position.count);
  const seen = new Map<number, number>();
  for (let i = 0; i < links.length; i++) {
    const key = (position.getX(i) * 65536 + position.getY(i)) * 65536 + position.getZ(i);
    links[i] = seen.get(key) ?? i;
    seen.set(key, i);
  }
  function find(i: number): number {
    while (links[i] !== i) i = links[i] = links[links[i]!]!;
    return i;
  }
  const idx = mesh.geometry.index;
  for (let i = 0; i < idx.count; i += 3) {
    const a = find(idx.getX(i));
    links[find(idx.getX(i + 1))] = a;
    links[find(idx.getX(i + 2))] = a;
  }
  const islands = new Map<number, number[]>();
  for (let i = 0; i < links.length; i++) {
    const id = find(i);
    if (!islands.has(id)) islands.set(id, []);
    islands.get(id)!.push(i);
  }
  // Asset signature. A rebuilt model with different topology keeps its original skin.
  const pieces = [...islands.values()].sort((a, b) => b.length - a.length);
  const [, lamp, , , right, left] = pieces;
  if (lamp?.length !== 1519 || right?.length !== 532 || left?.length !== 511) return;
  root.updateMatrixWorld(true);
  const bones = mesh.skeleton.bones.slice(), inverses = mesh.skeleton.boneInverses.slice();
  // The inverse binds also unpack the meshopt positions. Preserve that conversion for the new joints.
  const unpack = bones[0]!.matrixWorld.clone().multiply(inverses[0]!);
  function joint(parent: THREE.Object3D, name: string, vertices: number[], x: number, y: number, z: number) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.copy(parent.worldToLocal(new THREE.Vector3(x, y, z)));
    parent.getWorldQuaternion(bone.quaternion).invert();
    parent.add(bone);
    bone.updateWorldMatrix(true, false);
    for (const i of vertices) {
      skinIndex!.setXYZW(i, bones.length, 0, 0, 0);
      skinWeight!.setXYZW(i, 1, 0, 0, 0);
    }
    bones.push(bone);
    inverses.push(bone.matrixWorld.clone().invert().multiply(unpack));
  }
  joint(spine, "WingR", right, -0.16, 1.61, 0.13);
  joint(spine, "WingL", left, 0.16, 1.61, 0.13);
  joint(hand, "LanternPivot", lamp, -0.54, 0.97, 0.39);
  mesh.bind(new THREE.Skeleton(bones, inverses), mesh.bindMatrix);
}

export function mothMotion(root: THREE.Object3D) {
  const left = root.getObjectByName("WingL"), right = root.getObjectByName("WingR");
  const lamp = root.getObjectByName("LanternPivot");
  if (!left || !right || !lamp) return;
  const l = left.quaternion.clone(), r = right.quaternion.clone(), base = lamp.quaternion.clone();
  const rotation = new THREE.Quaternion(), axis = new THREE.Vector3(0, 1, 0), tilt = new THREE.Vector3(0, 0, 1);
  const flying = !!root.getObjectByName("Abdomen");
  // On the flight rig the arm is now free to cast at any angle; counter its turn so the lantern hangs down.
  const modelTurn = new THREE.Quaternion(), parentTurn = new THREE.Quaternion();
  const restLamp = root.getWorldQuaternion(modelTurn).invert().multiply(lamp.getWorldQuaternion(new THREE.Quaternion())).clone();
  let clock = 0, spread = 0, swing = 0, speed = 0, drive = 0, gustDrive = 0;
  return (dt: number, groundSpeed: number, clip: string | null, progress: number, pulse: number, gustTime: number) => {
    const moving = groundSpeed > 0.6;
    // Wing cadence is continuous across hover, drift and travel, independent of the locomotion clip's stride phase.
    drive = THREE.MathUtils.damp(drive, THREE.MathUtils.clamp(groundSpeed / 6.6, 0, 1), 10, dt);
    gustDrive = THREE.MathUtils.damp(gustDrive, gustTime > 0 ? 1 : 0, 18, dt);
    clock += dt * (flying ? THREE.MathUtils.lerp(15.7, 31.4, drive) + 3.5 * gustDrive : (moving ? 12 : 4));
    const flap = Math.sin(clock);
    const beat = clip === "beat" || clip === "flit";
    const sweep = clip === "pollen" || clip === "moth" || clip === "dust";
    // An upright flyer folds back (positive yaw) to dart and opens towards the sides (negative yaw) to blast wind.
    const bump = (at: number, width: number) => Math.exp(-(((progress - at) / width) ** 2));
    const accent = flying ? (clip === "beat"
      ? 0.40 * bump(0.23, 0.13) - 0.48 * bump(0.46, 0.16)
      : clip === "flit" ? 0.46 * bump(0.34, 0.17) - 0.28 * bump(0.58, 0.13) : 0)
      : beat ? -0.55 * Math.sin(progress * 2 * Math.PI) : 0;
    if (flying) {
      // Stroke in two axes: sweep and vertical wingbeat, a slightly elliptical path that reads from overhead.
      // Damp the drive, not the periodic stroke: filtering the stroke itself hid most of a rapid wingbeat.
      const amplitude = THREE.MathUtils.lerp(0.40, 0.60, drive) + 0.08 * gustDrive;
      const yaw = THREE.MathUtils.clamp(-0.19 + amplitude * flap + accent - pulse * 0.43, -0.82, 0.65);
      const rollAccent = clip === "beat" ? -0.35 * bump(0.46, 0.18)
        : clip === "flit" ? 0.34 * bump(0.34, 0.17) : -pulse * 0.10;
      const roll = THREE.MathUtils.clamp(-THREE.MathUtils.lerp(0.17, 0.35, drive)
        + (THREE.MathUtils.lerp(0.21, 0.46, drive) + 0.05 * gustDrive) * Math.sin(clock + 1.15) + rollAccent, -0.88, 0.42);
      left.quaternion.copy(l).multiply(rotation.setFromAxisAngle(axis, yaw)).multiply(rotation.setFromAxisAngle(tilt, roll));
      right.quaternion.copy(r).multiply(rotation.setFromAxisAngle(axis, -yaw)).multiply(rotation.setFromAxisAngle(tilt, -roll));
    } else {
      const stroke = gustTime > 0 ? 0.41 * Math.sin(gustTime * Math.PI * 8) : (moving ? 0.25 : 0.12) * flap;
      spread = THREE.MathUtils.damp(spread, -0.19 + stroke + accent - pulse * 0.43, beat || gustTime > 0 ? 35 : 16, dt);
      left.quaternion.copy(l).multiply(rotation.setFromAxisAngle(axis, spread));
      right.quaternion.copy(r).multiply(rotation.setFromAxisAngle(axis, -spread));
    }
    // Lag the hand on the outward sweep, overshoot once, then settle on the handle.
    const lean = sweep ? 0.58 * Math.sin(progress * Math.PI * 2) : flap * (flying ? 0.018 : 0.08);
    const step = Math.min(dt, 0.04);
    speed += ((lean - swing) * 200 - speed * 15) * step;
    swing += speed * step;
    if (flying && lamp.parent) {
      lamp.parent.getWorldQuaternion(parentTurn).invert();
      root.getWorldQuaternion(modelTurn);
      lamp.quaternion.copy(parentTurn).multiply(modelTurn).multiply(restLamp).multiply(rotation.setFromAxisAngle(tilt, swing * 0.7));
    } else lamp.quaternion.copy(base).multiply(rotation.setFromAxisAngle(tilt, swing));
  };
}
