import type * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/**
 * A glTF loader for the game's models, which `pnpm models:pack` ships meshopt-compressed (ADR 0039,
 * `tools/characters/pack.ts`): the decoder is WebAssembly inlined in its module, so there is no file to serve.
 */
export function gltfLoader(manager?: THREE.LoadingManager): GLTFLoader {
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
}
