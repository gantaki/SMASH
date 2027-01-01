import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { loadCharacter, characterModelStatus, rigidPropMesh, smallObjectsOf } from "../../characters.ts";
import { isShared } from "../../gfx.ts";
import type { Particles } from "../../Particles.ts";
import { Kit } from "../kit.ts";
import { prepareHystrixQuills, quillPal, QuillSet } from "./parts.ts";

it("decodes the actual packed Tripo quill into shared local geometry and warms its instances", async () => {
  // The production GLTFLoader and MeshoptDecoder, with only transport and image
  // loading replaced for Node (the actual packed geometry is decoded).
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 256, height: 256, close() {} }));
  vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
  const root = join(import.meta.dirname, "../../../../../../..", "assets");
  vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(function (this: GLTFLoader, url) {
    const file = readFileSync(join(root, url.split("?")[0]!));
    return this.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, "");
  });
  try {
    expect(smallObjectsOf(["quill", "quill", "pyra"])).toEqual(["hystrixQuill"]);
    await loadCharacter("hystrixQuill");
    expect(characterModelStatus("hystrixQuill")).toBe("ready");
    const src = rigidPropMesh("hystrixQuill")!;
    expect(src).not.toBeNull();
    expect(src.material).toBeInstanceOf(THREE.MeshToonMaterial);
    expect((src.material as THREE.MeshToonMaterial).map).not.toBeNull();
    expect(isShared(src.geometry)).toBe(true);
    // The packed scene may have dequantization nodes; the borrowed mesh must
    // already be fitted and transformed into the actual local coordinates.
    src.geometry.computeBoundingBox();
    expect(src.geometry.boundingBox!.min.z).toBeCloseTo(-0.5, 2);
    expect(src.geometry.boundingBox!.max.z).toBeCloseTo(0.5, 2);
    let radius = 0;
    const a = src.geometry.getAttribute("position");
    for (let i = 0; i < a.count; i++) radius = Math.max(radius, Math.hypot(a.getX(i), a.getY(i)));
    expect(radius).toBeCloseTo(1, 2);
    expect((src.geometry.index?.count ?? a.count) / 3).toBeLessThanOrEqual(600);

    const kit = new Kit({ emit() {} } as unknown as Particles);
    const qs = new QuillSet(kit, quillPal([[1, .2, .5], [.3, .01, .1]], "#cc3377", [1, .8, .6]), 8);
    const warm = prepareHystrixQuills(kit)!;
    expect(warm.geometry).toBe(src.geometry);
    qs.quill(new THREE.Vector3(0, 1.15, 0), new THREE.Vector3(0, 0, 1), .75, .08);
    qs.end();
    const [body, tip] = kit.group.children as THREE.InstancedMesh[];
    expect(body!.geometry).toBe(src.geometry);
    expect(body!.count).toBe(1);
    expect(tip!.count).toBe(0);
    warm.dispose();
    qs.dispose();
  } finally { vi.restoreAllMocks(); vi.unstubAllGlobals(); }
});
