// Guards the rules from CLAUDE.md "Architecture rules": shared packages stay pure and deterministic.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const PURE_PACKAGES = ["packages/sim/src", "packages/content/src", "packages/protocol/src", "packages/netcode/src"];

const FORBIDDEN: [RegExp, string][] = [
  [/from\s+["']three["']/, "imports three"],
  [/from\s+["']react(-dom)?["']/, "imports react"],
  [/\bdocument\./, "touches the DOM (document)"],
  [/\bwindow\./, "touches the DOM (window)"],
  [/Math\.random\s*\(/, "uses Math.random (use the seeded Rng)"],
  [/Date\.now\s*\(/, "uses wall-clock time"],
  [/performance\.now\s*\(/, "uses wall-clock time"],
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("architecture", () => {
  // The range's kit table writes into the content the sim reads (apps/client/src/game/kitTuning.ts): only the Game,
  // which lays it on for the offline training range and puts the kits back for every other match, may call it.
  it("only the Game patches the kits (the training range's kit table)", () => {
    const callers = sourceFiles(join(root, "apps/client/src"))
      .filter((file) => /applyKitPatch\s*\(/.test(readFileSync(file, "utf8")))
      .map((file) => relative(root, file).replaceAll("\\", "/"));
    expect(callers.sort()).toEqual(["apps/client/src/game/Game.ts", "apps/client/src/game/kitTuning.ts"]);
  });

  // An effect is drawn as light, never lit by one (docs/VFX_GUIDE.md §0): on the toon floor (MeshToonMaterial's bands)
  // a point or spot light is a hard-edged white disc, and every shot and hit that flashed one left a white circle.
  // Only the arena's own steady lights (braziers, lanterns, the orb) may be one.
  it("no effect adds a point or spot light: only the arena's scenery lights", () => {
    const LIGHT = /\b(PointLight|SpotLight|RectAreaLight)\b/;
    const SCENERY = ["apps/client/src/game/render/World.ts", "apps/client/src/game/render/sets/Quay.ts"];
    const dirs = ["apps/client/src", "tools/vfx-preview"];
    const files = dirs.flatMap(function walk(dir: string): string[] {
      return readdirSync(join(root, dir)).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(join(root, path)).isDirectory()) return walk(path);
        return /\.(tsx?|js|html)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
      });
    });
    const users = files
      .filter((file) => LIGHT.test(readFileSync(join(root, file), "utf8")))
      .map((file) => file.replaceAll("\\", "/"));
    expect(users.sort()).toEqual(SCENERY);
  });

  for (const pkg of PURE_PACKAGES) {
    it(`${pkg} stays pure and deterministic`, () => {
      const problems: string[] = [];
      for (const file of sourceFiles(join(root, pkg))) {
        const text = readFileSync(file, "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|[^:])\/\/.*$/gm, "$1");
        for (const [re, why] of FORBIDDEN) if (re.test(text)) problems.push(`${relative(root, file)}: ${why}`);
      }
      expect(problems).toEqual([]);
    });
  }
});
