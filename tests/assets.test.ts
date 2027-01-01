// Every model the game downloads is shipped packed (ADR 0039, docs/PERFORMANCE.md §4): a Blender build left unpacked
// is two to three times the download. Run `pnpm models:pack` after building one.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { playableChampions } from "@smash/content";

const ROOT = join(import.meta.dirname, "..");
const MODEL_DIRS = ["assets/characters", "assets/props"];

interface Model {
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  meshes: { primitives: { material?: number; indices?: number; attributes: Record<string, number> }[] }[];
  accessors?: { count: number }[];
  nodes?: { name?: string; children?: number[] }[];
  skins?: { joints: number[] }[];
  animations?: { name: string }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number; texCoord?: number } } }[];
  textures?: { source: number }[];
  images?: { bufferView?: number }[];
}

function glbJson(path: string): Model {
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

  const painted = [
    ...playableChampions.map(c => join("assets/characters", c.id + ".glb")),
    "assets/props/orb.glb",
    "assets/props/powder_barrel.glb",
  ];
  it.each(painted)("%s uses an embedded colour texture on the model", (file) => {
    const json = glbJson(join(ROOT, file));
    // Small parts such as Ferro's Flux and Chanchu's mouth use a solid colour.
    const faces = json.meshes.flatMap(m => m.primitives);
    expect(faces.some(face => {
      if (face.material === undefined) return false;
      const map = json.materials?.[face.material]?.pbrMetallicRoughness?.baseColorTexture;
      if (!map || face.attributes["TEXCOORD_" + (map.texCoord ?? 0)] === undefined) return false;
      const image = json.textures?.[map.index]?.source;
      return image !== undefined && json.images?.[image]?.bufferView !== undefined;
    })).toBe(true);
  });

  it("Pyra keeps a single skinned atlas, the rigid left-hand staff, and all eleven clips", () => {
    const json = glbJson(join(ROOT, "assets/characters/pyra.glb"));
    expect(json.materials).toHaveLength(1);
    expect(json.skins).toHaveLength(1);
    const staff = json.nodes!.findIndex(n => n.name === "Staff");
    expect(staff).toBeGreaterThanOrEqual(0);
    expect(json.nodes!.find(n => n.name === "LeftHand")?.children).toContain(staff);
    expect(json.skins![0]!.joints).toContain(staff);
    expect(json.meshes.flatMap(m => m.primitives).reduce((n, p) =>
      n + json.accessors![p.indices!]!.count / 3, 0)).toBe(16_427 + 1_964);
    expect(json.animations!.map(a => a.name).sort()).toEqual([
      "bolt", "fireball", "hit", "idle", "kindle", "meteor", "ring", "run", "shield", "vanish", "walk",
    ]);
  });

  it.each(files)("%s is packed with meshopt (pnpm models:pack)", (file) => {
    const json = glbJson(join(ROOT, file));
    expect(json.extensionsUsed ?? []).toContain("EXT_meshopt_compression");
    // Only what three's GLTFLoader reads with the decoder the client sets (render/gltf.ts).
    for (const ext of json.extensionsRequired ?? []) {
      expect(["EXT_meshopt_compression", "KHR_mesh_quantization", "KHR_texture_transform"]).toContain(ext);
    }
  });
});
