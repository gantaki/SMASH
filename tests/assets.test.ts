// Every model the game downloads is shipped packed (ADR 0039, docs/PERFORMANCE.md §4): a Blender build left unpacked
// is two to three times the download. Run `pnpm models:pack` after building one.
import { existsSync, readFileSync, readdirSync } from "node:fs";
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

  // Played on the code placeholder of Units.ts on the owner's call, to try the kit before its model is made. A champion
  // leaves this list with its model.
  const PLACEHOLDERS = new Set<string>();
  const painted = [
    ...playableChampions.filter(c => !PLACEHOLDERS.has(c.id)).map(c => join("assets/characters", c.id + ".glb")),
    "assets/props/orb.glb",
    "assets/props/powder_barrel.glb",
    ...["bat", "standard", "kimchiJar", "stake", "shuttle", "anchor", "hystrixQuill", "zariNeedle", "borzaTrap", "effigy", "votive", "boulder"].map(id => join("assets/characters", id + ".glb")),
  ];
  it("a champion with a model of its own is no placeholder any more", () => {
    for (const id of PLACEHOLDERS) expect(existsSync(join(ROOT, "assets/characters", `${id}.glb`)), id).toBe(false);
  });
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

  it("Varga and her bat preserve their full textured meshes and named actions", () => {
    const body = glbJson(join(ROOT, "assets/characters/varga.glb"));
    const bat = glbJson(join(ROOT, "assets/characters/bat.glb"));
    for (const [model, triangles, joints] of [[body, 19_295, 64], [bat, 7_080, 17]] as const) {
      expect(model.materials).toHaveLength(1);
      expect(model.skins).toHaveLength(1);
      expect(model.skins![0]!.joints).toHaveLength(joints);
      expect(model.meshes.flatMap(m => m.primitives).reduce((n, p) =>
        n + model.accessors![p.indices!]!.count / 3, 0)).toBe(triangles);
    }
    expect(body.animations!.map(a => a.name).sort()).toEqual([
      "emerge", "hit", "idle", "lunge", "orb", "pact", "possess", "rite", "run", "summon", "vein", "walk", "wound",
    ]);
    expect(bat.animations!.map(a => a.name).sort()).toEqual(["bite", "hit", "idle", "run", "walk"]);
    expect(bat.skins![0]!.joints.map(i => bat.nodes![i]!.name)).toEqual(expect.arrayContaining([
      "WingL", "WingForeL", "WingTipL", "WingDigitMidL", "WingDigitInnerL",
      "WingR", "WingForeR", "WingTipR", "WingDigitMidR", "WingDigitInnerR",
    ]));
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

  it("Grakk keeps a single skinned atlas, independently rigid shield and axe, and all ability clips", () => {
    const json = glbJson(join(ROOT, "assets/characters/grakk.glb"));
    expect(json.materials).toHaveLength(1);
    expect(json.skins).toHaveLength(1);
    for (const [bone, parent] of [["Axe", "RightHand"], ["Shield", "LeftHand"]]) {
      const index = json.nodes!.findIndex(n => n.name === bone);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(json.nodes!.find(n => n.name === parent)?.children).toContain(index);
      expect(json.skins![0]!.joints).toContain(index);
    }
    expect(json.meshes.flatMap(m => m.primitives).reduce((n, p) =>
      n + json.accessors![p.indices!]!.count / 3, 0)).toBe(16_355 + 1_954 + 1_894 + 144);
    expect(json.animations!.map(a => a.name).sort()).toEqual([
      "attack", "cast", "guard", "hit", "idle", "leap", "plant", "run", "shove", "spin", "walk",
    ]);
  });

  it("Gochu has two claw jaws, independent lower arms, and the full hand-keyed kit", () => {
    const json = glbJson(join(ROOT, "assets/characters/gochu.glb"));
    expect(json.materials).toHaveLength(1);
    expect(json.skins).toHaveLength(1);
    const names = json.skins![0]!.joints.map(i => json.nodes![i]!.name);
    expect(names).toEqual(expect.arrayContaining([
      "LowerLeftArm", "LowerLeftForeArm", "LowerLeftHand", "LowerRightArm", "LowerRightForeArm", "LowerRightHand",
      "ClawJawL", "ClawJawR",
    ]));
    expect(json.meshes.flatMap(m => m.primitives).reduce((n, p) =>
      n + json.accessors![p.indices!]!.count / 3, 0)).toBe(15_941);
    expect(json.animations!.map(a => a.name).sort()).toEqual([
      "attack", "attack_left", "cast", "duck", "heavy", "hit", "idle", "pot", "run", "sidestep", "throw", "toss", "walk",
    ]);
  });

  it("Phalena is a legless flying model with articulated wings and lantern", () => {
    const json = glbJson(join(ROOT, "assets/characters/hush.glb"));
    expect(json.materials).toHaveLength(1);
    expect(json.skins).toHaveLength(1);
    const names = json.skins![0]!.joints.map(i => json.nodes![i]!.name);
    expect(names).toEqual(expect.arrayContaining(["Hips", "WingL", "WingR", "Abdomen", "LanternPivot"]));
    expect(names.some(n => /UpLeg|ToeBase|Foot|^(Left|Right)Leg$/.test(n ?? ""))).toBe(false);
    expect(json.meshes.flatMap(m => m.primitives).reduce((n, p) =>
      n + json.accessors![p.indices!]!.count / 3, 0)).toBe(16_723 + 1_936);
    expect(json.animations!.map(a => a.name)).toEqual(expect.arrayContaining([
      "idle", "walk", "run", "hit", "dust", "lull", "flit", "beat", "pollen", "moth", "vigil",
    ]));
  });

  it.each([["standard", 2572], ["kimchiJar", 2602], ["stake", 2268], ["shuttle", 2748], ["anchor", 2449]] as const)(
    "%s is a compact rigid textured R mesh", (id, expected) => {
      const file = join(ROOT, "assets/characters", id + ".glb");
      const json = glbJson(file);
      expect(json.skins ?? []).toHaveLength(0);
      expect(json.animations ?? []).toHaveLength(0);
      expect(json.materials).toHaveLength(1);
      expect(json.meshes.flatMap(m => m.primitives).reduce((n,p) => n + json.accessors![p.indices!]!.count / 3, 0)).toBe(expected);
      expect(readFileSync(file).length).toBeLessThan(180_000);
    }
  );

  it.each([["hystrixQuill", 528], ["zariNeedle", 854], ["borzaTrap", 1600], ["effigy", 1777], ["votive", 1683], ["boulder", 1423]] as const)(
    "%s is a compact rigid textured ability model", (id, triangles) => {
      const file = join(ROOT, "assets/characters", id + ".glb");
      const json = glbJson(file);
      expect(json.skins ?? []).toHaveLength(0);
      expect(json.animations ?? []).toHaveLength(0);
      expect(json.materials).toHaveLength(1);
      expect(json.meshes.flatMap(m => m.primitives).reduce((n,p) => n + json.accessors![p.indices!]!.count / 3, 0)).toBe(triangles);
      expect(readFileSync(file).length).toBeLessThan(100_000);
    }
  );

  it.each(files)("%s is packed with meshopt (pnpm models:pack)", (file) => {
    const json = glbJson(join(ROOT, file));
    expect(json.extensionsUsed ?? []).toContain("EXT_meshopt_compression");
    // Only what three's GLTFLoader reads with the decoder the client sets (render/gltf.ts).
    for (const ext of json.extensionsRequired ?? []) {
      expect(["EXT_meshopt_compression", "KHR_mesh_quantization", "KHR_texture_transform"]).toContain(ext);
    }
  });
});
