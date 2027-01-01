// The same textured quill as the held/flight instances, in the crown and on a
// champion who has quills stuck in them. It stays on the body (and ragdoll)
// instead of moving to the global VFX kit; a champion's veil still controls it.
import * as THREE from "three";
import { rigidPropMesh } from "../../characters.ts";

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const STUCK_RADIUS = 0.03;
const CROWN_RADIUS = 0.04;

/**
 * Upgrades the procedural quills built with the champion, once the asset is
 * available. Reuses the champion's own existing stuck-quill material so its
 * opacity/void/veil logic stays local to this champion. The procedural model
 * remains intact on load failure. The crown is one instanced mesh.
 */
export function upgradeAttachedQuills(stuck: readonly THREE.Mesh[], crown: THREE.Group | null): boolean {
  const first = stuck[0];
  if (!first || first.userData.hystrixQuillModel) return false;
  const source = rigidPropMesh("hystrixQuill");
  if (!source || !(source.material instanceof THREE.MeshToonMaterial) || !(first.material instanceof THREE.MeshToonMaterial)) return false;

  // This material is shared only by the quills on this one champion.
  // Preserve its zone patch, opacity, transparent state and depth-write.
  const material = first.material;
  material.map = source.material.map;
  material.color.copy(source.material.color);
  material.emissive.copy(source.material.emissive);
  material.emissiveMap = source.material.emissiveMap;
  material.emissiveIntensity = source.material.emissiveIntensity;
  material.needsUpdate = true;

  for (const mesh of stuck) {
    const length = mesh.scale.y;
    const direction = Y.clone().applyQuaternion(mesh.quaternion);
    // Same centre and extent as the original, with the pointed end sunk into the body.
    mesh.quaternion.setFromUnitVectors(Z, direction.negate());
    mesh.scale.set(STUCK_RADIUS, STUCK_RADIUS, length);
    mesh.geometry.dispose();
    mesh.geometry = source.geometry;
    mesh.userData.hystrixQuillModel = true;
    mesh.userData.ownUpload = true;
  }

  if (crown) {
    // Existing procedural crown has two tapered segments per quill. Read the
    // exact base, direction and total span of each pair, leaving the curl
    // animation's pivots, crown scale and visibility unchanged.
    const limbs = crown.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh);
    const n = Math.floor(limbs.length / 2);
    if (n) {
      const mesh = new THREE.InstancedMesh(source.geometry, material, n);
      const matrix = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const shaft = limbs[i * 2]!, tip = limbs[i * 2 + 1]!;
        const dir = Y.clone().applyQuaternion(shaft.quaternion);
        const length = shaft.scale.y + tip.scale.y;
        const center = shaft.position.clone().addScaledVector(dir, (length - shaft.scale.y) / 2);
        q.setFromUnitVectors(Z, dir);
        matrix.compose(center, q, scale.set(CROWN_RADIUS, CROWN_RADIUS, length));
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.userData.noInk = true;
      mesh.userData.ownUpload = true;
      // Keep all fallback resources attached for the view's usual cleanup, but
      // the only visible quills in the crown are the textured instances.
      for (const old of limbs) old.visible = false;
      crown.add(mesh);
    }
  }
  return true;
}
