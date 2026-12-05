// Packs the game's models for the web (docs/PERFORMANCE.md §4, ADR 0039): meshopt-compressed, quantized geometry and
// animation (EXT_meshopt_compression, KHR_mesh_quantization), decoded in the client by three's MeshoptDecoder.
//   pnpm models:pack                every model in assets/characters/ and assets/props/ not packed yet
//   pnpm models:pack tally hound    these ones (a champion, a companion or a prop by its file name)
//   pnpm models:pack --force ...    pack again a file already packed (gltfpack takes its own output)
// A model is packed in place, after the Blender script that built it (anim_import.py, the rig scripts,
// prop_import.py) and after tools/characters/extract_prop.py has cut what it needs from it: the Blender importer and
// extract_prop.py read only unpacked files. tests/assets.test.ts fails on a model left unpacked.
//
// The options keep what the client looks up and what the animator blends:
//   -kn, -km   named nodes and materials (bones and helpers are found by name; Cairn and Clementine have two materials)
//   -ac        constant tracks: a clip that holds a bone at rest must still drive it, or the clip under it (the legs'
//              locomotion under an upper-body one-shot) shows through (Clementine's helper bones hide her guns by scale)
//   -af 0      the clips' own keys (24 fps from anim_import.py), not resampled
//   -ce ext    EXT_meshopt_compression, the extension three's GLTFLoader reads
// Textures stay as they are (JPEG): the npm build of gltfpack cannot encode KTX2 or WebP.

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const ROOT = join(import.meta.dirname, "../..");
const DIRS = ["assets/characters", "assets/props"];
const OPTIONS = ["-cc", "-kn", "-km", "-ac", "-af", "0", "-ce", "ext"];
const GLTFPACK = createRequire(import.meta.url).resolve("gltfpack/cli.js");

/** The extensions a GLB declares, read from its JSON chunk. */
function glbExtensions(path: string): string[] {
  const b = readFileSync(path);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path} is not a GLB`);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8")) as { extensionsUsed?: string[] };
  return json.extensionsUsed ?? [];
}

const isPacked = (path: string) => glbExtensions(path).includes("EXT_meshopt_compression");

const args = process.argv.slice(2);
const force = args.includes("--force");
const asked = args.filter((a) => a !== "--force");
const all = DIRS.flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith(".glb")).map((f) => join(ROOT, d, f)));
const files = asked.length
  ? asked.map((id) => {
      const found = all.find((f) => basename(f, ".glb") === id);
      if (!found) throw new Error(`No model "${id}" in ${DIRS.join(" or ")}.`);
      return found;
    })
  : all;

const kb = (n: number) => `${Math.round(n / 1024)} KB`;
for (const file of files) {
  const name = basename(file);
  if (isPacked(file) && !force) {
    if (asked.length) console.log(`${name}: already packed (--force to pack it again)`);
    continue;
  }
  const before = statSync(file).size;
  // gltfpack writes in a folder of its own outside assets/ (it picks GLB by the .glb name): a pack that fails leaves
  // nothing beside the models for the next run or tests/assets.test.ts to take for one.
  const dir = mkdtempSync(join(tmpdir(), "models-pack-"));
  try {
    const tmp = join(dir, name);
    execFileSync(process.execPath, [GLTFPACK, "-i", file, "-o", tmp, ...OPTIONS], { stdio: ["ignore", "ignore", "inherit"] });
    copyFileSync(tmp, file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const after = statSync(file).size;
  console.log(`${name}: ${kb(before)} -> ${kb(after)} (${Math.round((1 - after / before) * 100)}% smaller)`);
}
