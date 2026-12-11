// The powder barrel's model (assets/props/powder_barrel.glb): made in Tripo from art-source/props/powder_barrel/, built
// by tools/blender/prop_import.py one metre tall with its middle at the origin, packed by `pnpm models:pack`. Tripo
// made it leaning 24° forward, on the edge of its foot: the file's node turns it upright (its foot flat on the floor,
// fitted to the foot's rim) and fits it to the metre again; a rebuild passes `--upright -24` to prop_import.py. Loaded
// once a session and shared by every arena: each barrel draws a copy whose material is its own, since it flashes as
// the barrel burns (World.ts).

import * as THREE from "three";
import { gltfLoader } from "./gltf.ts";
import { share, shareTexture, texturesOf } from "./gfx.ts";
import { toonCopy, toonFrom } from "./toon.ts";
import { asset } from "../../asset.ts";

const URL = asset("/props/powder_barrel.glb");

/**
 * The tip of the fuse in the model, where its flame burns: in the model's own units (1 = its height), from its middle.
 * The fuse bends forward and a little to the side, so the flame is not on the barrel's axis and turns with it.
 */
const BARREL_FUSE_TIP = new THREE.Vector3(0.107, 0.479, 0.154);

/** The body's half-width across and front to back at its waist, in the model's units. */
const WAIST = { x: 0.293, z: 0.3 };

let template: THREE.Object3D | null = null;
let loading: Promise<void> | null = null;

/** Loads the model once; settles (never rejects) whether it came or not: a barrel without it keeps its placeholder. */
export function loadBarrel(): Promise<void> {
  loading ??= gltfLoader()
    .loadAsync(URL)
    .then((gltf) => {
      const textures = new Set<THREE.Texture>();
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        // Not kept: the template is never discarded, and its copies (toonCopy clones userData) are each barrel's own.
        const m = toonFrom(mesh.material as THREE.Material);
        texturesOf(m, textures);
        mesh.material = m;
        share(mesh.geometry);
      });
      for (const t of textures) shareTexture(t);
      template = gltf.scene;
    })
    .catch((err: unknown) => console.warn(`[world] ${URL} not loaded, using the placeholder`, err));
  return loading;
}

/**
 * A copy of the model, `height` metres tall and `radius` metres round at its waist (stretched to it, both ways, so the
 * body is as round as the obstacle a shove meets), with its foot at the origin; its material; and where its fuse burns,
 * from its foot, as it stands unturned. Null before the model loads.
 */
export function barrelCopy(
  height: number,
  radius: number,
): { model: THREE.Object3D; mat: THREE.MeshToonMaterial; fuse: THREE.Vector3 } | null {
  if (!template) return null;
  const model = template.clone();
  let mat: THREE.MeshToonMaterial | null = null;
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mat ??= toonCopy(mesh.material as THREE.Material) as THREE.MeshToonMaterial;
    mesh.material = mat;
    mesh.castShadow = mesh.receiveShadow = true;
  });
  if (!mat) return null;
  model.scale.set(radius / WAIST.x, height, radius / WAIST.z);
  model.position.y = height / 2;
  const t = BARREL_FUSE_TIP;
  const fuse = new THREE.Vector3(t.x * model.scale.x, (t.y + 0.5) * height, t.z * model.scale.z);
  return { model, mat, fuse };
}
