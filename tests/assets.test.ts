// Every model the game downloads is shipped packed (ADR 0039, docs/PERFORMANCE.md §4): a Blender build left unpacked
// is two to three times the download. Run `pnpm models:pack` after building one.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const MODEL_DIRS = ["assets/characters", "assets/props"];

function glbJson(path: string): { extensionsUsed?: string[]; extensionsRequired?: string[] } {
  const b = readFileSync(path);
  expect(b.readUInt32LE(0), `${path} is a GLB`).toBe(0x46546c67);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
}

describe("models", () => {
  const files = MODEL_DIRS.flatMap((d) =>
    readdirSync(join(ROOT, d))
      .filter((f) => f.endsWith(".glb"))
      .map((f) => join(d, f)),
  );

  it("there are models to check", () => expect(files.length).toBeGreaterThan(0));

  it.each(files)("%s is packed with meshopt (pnpm models:pack)", (file) => {
    const json = glbJson(join(ROOT, file));
    expect(json.extensionsUsed ?? []).toContain("EXT_meshopt_compression");
    // Only what three's GLTFLoader reads with the decoder the client sets (render/gltf.ts).
    for (const ext of json.extensionsRequired ?? []) {
      expect(["EXT_meshopt_compression", "KHR_mesh_quantization", "KHR_texture_transform"]).toContain(ext);
    }
  });
});
