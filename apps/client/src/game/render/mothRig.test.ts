import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { expect, it, vi } from "vitest";
import { gltfLoader } from "./gltf.ts";
import { rigMoth } from "./mothRig.ts";

// rigMoth finds the wings and the lantern by their vertex counts and leaves the model as it is when they differ: a
// rebuilt or repacked model would lose their motion without a word.
it("finds Phalena's wings and lantern in the model shipped", async () => {
  // Node has neither a window nor images: the loader goes on without the atlas.
  vi.stubGlobal("self", globalThis);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = readFileSync(join(import.meta.dirname, "../../../../../assets/characters/hush.glb"));
  const { scene } = await gltfLoader(new THREE.LoadingManager()).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, "");
  rigMoth(scene);
  for (const name of ["WingL", "WingR", "LanternPivot"]) expect(scene.getObjectByName(name), name).toBeDefined();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
