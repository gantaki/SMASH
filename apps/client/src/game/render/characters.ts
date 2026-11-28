// glTF champion models (ADR 0007). A champion listed here is drawn from assets/characters/<id>.glb instead of the
// primitive placeholder in Units.ts; anything not listed, not loaded yet or failing to load keeps the placeholder.
//
// Model contract (what the Blender script in tools/blender/ exports):
// - Y up, facing +Z, meters, in the same body space as the placeholders (the view scales the body by 1.22).
// - Rigid parts: the scene's top-level nodes are the body parts, and the ragdoll spreads them over its chain by
//   height. Skinned: one mesh on an armature; the ragdoll then carries the whole model as one piece.
// - Named pivots (nodes or bones): `arm` (weapon arm, swings), `shield` (off-hand prop, optional), `leg_L` /
//   `leg_R` (stride, optional); a node named `focus` inside `arm` marks where wind-up glows sit.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { toonFrom } from "./toon.ts";

/** Champion ids that have a glTF model. */
const MODEL_IDS = ["gochu"] as const;

const cache = new Map<string, THREE.Object3D>();
let loading: Promise<void> | null = null;

/** Starts loading every listed model once. Safe to call repeatedly; failures leave the placeholder in use. */
export function preloadCharacters(): Promise<void> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(
      MODEL_IDS.map(async (id) => {
        try {
          const gltf = await loader.loadAsync(`/characters/${id}.glb`);
          // The model's PBR materials become the inked cel look every champion uses (toon.ts).
          gltf.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(toonFrom) : toonFrom(mesh.material);
          });
          cache.set(id, gltf.scene);
        } catch (err) {
          console.warn(`[characters] ${id}.glb not loaded, using the placeholder`, err);
        }
      }),
    );
  })();
  return loading;
}

/**
 * A fresh copy of a champion's model, or null when there is none (yet). Materials are cloned too: hit flashes and
 * the veil change them per champion, and a mirror match has two of the same.
 */
export function characterModel(id: string): THREE.Object3D | null {
  const src = cache.get(id);
  if (!src) return null;
  // SkeletonUtils' clone rebinds a skinned mesh to the copy's own bones (a plain clone would keep the original's).
  const copy = cloneSkinned(src);
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
    mesh.castShadow = true;
  });
  return copy;
}
