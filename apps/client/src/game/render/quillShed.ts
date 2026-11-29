// A porcupine that has thrown its quills (Quillburst) is bald for a moment, and they grow back. His glTF model is one
// mesh with one texture, the quills baked into both, so they cannot be hidden as a part: they are cut out by colour.
// Bone-white and venom-magenta texels are quill, everything else (fur, belly, straps, steel) stays. `shed` is the
// share of quill texels cut away (1: bald, 0: whole); they come back in scattered patches as it falls, so the coat
// grows in rather than fading.
//
// Presentation only: the sim knows nothing of it.

import * as THREE from "three";

/** The texture's quill colours, in linear space (the map is decoded before this runs). */
const QUILL_TEST = /* glsl */ `
  float shedLum = dot(shedTexel.rgb, vec3(0.299, 0.587, 0.114));
  float shedSat = max(max(shedTexel.r, shedTexel.g), shedTexel.b) - min(min(shedTexel.r, shedTexel.g), shedTexel.b);
  // Bone: light and nearly grey. Venom tips: red and blue over green (brown fur has no blue).
  bool shedQuill = (shedLum > 0.62 && shedSat < 0.36) || (shedTexel.r > shedTexel.g + 0.1 && shedTexel.b > shedTexel.g + 0.03);
  float shedCell = fract(sin(dot(floor(vMapUv * 160.0), vec2(12.9898, 78.233))) * 43758.5453);
  if (shedQuill && shedCell < quillShed) discard;
`;

export interface ShedMask {
  /** 0 (whole) .. 1 (bald). */
  value: number;
}

/**
 * Cuts the quills out of the model's toon materials and out of their outline hulls, by `mask.value`. Call once, after
 * addInk. Only materials with a texture are cut: there is nothing to tell quill from fur by otherwise.
 */
export function installShedMask(root: THREE.Object3D, mask: ShedMask): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.material instanceof THREE.MeshToonMaterial && mesh.material.map) meshes.push(mesh);
  });
  for (const mesh of meshes) {
    const mat = mesh.material as THREE.MeshToonMaterial;
    const before = mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      shader.uniforms.quillShed = mask;
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform float quillShed;\nvoid main() {")
        .replace("#include <map_fragment>", `#include <map_fragment>\n{ vec4 shedTexel = texture2D( map, vMapUv );${QUILL_TEST} }`);
    };
    const key = mat.customProgramCacheKey.bind(mat);
    mat.customProgramCacheKey = () => `${key()}-shed`;
    mat.needsUpdate = true;
    // Its outline: the same cut, or a dark silhouette of the quills would stay where they were.
    for (const hull of mesh.children) {
      const h = hull as THREE.Mesh;
      if (h.name !== "ink" || !(h.material instanceof THREE.MeshBasicMaterial)) continue;
      const ink = h.material.clone();
      const inkBefore = h.material.onBeforeCompile;
      ink.map = mat.map;
      ink.onBeforeCompile = (shader, renderer) => {
        inkBefore(shader, renderer);
        shader.uniforms.quillShed = mask;
        // The map is read for the test only: the line keeps its own colour.
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "uniform float quillShed;\nvoid main() {")
          .replace("#include <map_fragment>", `{ vec4 shedTexel = texture2D( map, vMapUv );${QUILL_TEST} }`);
      };
      ink.customProgramCacheKey = () => "ink-shed";
      h.material = ink;
    }
  }
}
