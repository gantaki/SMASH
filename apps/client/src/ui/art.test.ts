import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ARENA_IDS, getChampion } from "@smash/content";
import { ABILITY_ART, ARENA_THUMBS, MODE_ART, PORTRAITS, PORTRAITS_SMALL, TILES } from "./art.ts";

/** assets/, served at the site's root (vite's publicDir). */
const served = (path: string) => fileURLToPath(new URL(`../../../../assets${path}`, import.meta.url));

/** The size of a WebP with alpha (the extended format, which a cutout is saved in), read from its header. */
function webpSize(path: string): [number, number] {
  const b = readFileSync(path);
  expect(b.toString("ascii", 12, 16), `${path} is an extended WebP`).toBe("VP8X");
  return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
}

describe("menu art", () => {
  it("has a still for every arena and an icon for every door", () => {
    for (const id of ARENA_IDS) expect(existsSync(served(ARENA_THUMBS[id])), id).toBe(true);
    for (const path of Object.values(MODE_ART)) expect(existsSync(served(path)), path).toBe(true);
  });
});

describe("Varga menu art", () => {
  it("uses a painted portrait, select tile and every ability icon instead of the prototype fallback", () => {
    for (const art of [PORTRAITS.varga, TILES.varga, PORTRAITS_SMALL.varga]) {
      expect(art).toBeTruthy();
      expect(existsSync(served(art!))).toBe(true);
    }
    const varga = getChampion("varga");
    for (const ability of Object.values(varga.abilities)) {
      if (!ability) continue;
      for (const icon of [ability.icon, ability.ex?.icon].filter(Boolean) as string[]) {
        expect(ABILITY_ART[icon], icon).toBeTruthy();
        expect(existsSync(served(ABILITY_ART[icon]!)), icon).toBe(true);
      }
    }
  });
});

describe("small portraits (pnpm portraits:small)", () => {
  // No record at all reads as no copy made: each champion's test then says what to run.
  const record = served("/art/portraits-small/made-from.json");
  const madeFrom = (existsSync(record) ? JSON.parse(readFileSync(record, "utf8")) : {}) as Record<string, string>;

  it.each(Object.keys(PORTRAITS))("%s has one, made from its portrait as it is now", (id) => {
    const small = served(PORTRAITS_SMALL[id]!);
    expect(existsSync(small), `${id} has no small portrait: run pnpm portraits:small`).toBe(true);
    const now = createHash("sha256").update(readFileSync(served(PORTRAITS[id]!))).digest("hex");
    expect(madeFrom[id], `${id}'s portrait was redrawn since its small copy was made: run pnpm portraits:small`).toBe(now);
  });

  it.each(Object.keys(PORTRAITS))("%s's is the loading screen's size and light", (id) => {
    const small = served(PORTRAITS_SMALL[id]!);
    expect(webpSize(small)).toEqual([400, 600]);
    // A line-up of six is fetched with the title screen: a small portrait is a fraction of the full one.
    expect(readFileSync(small).length).toBeLessThan(readFileSync(served(PORTRAITS[id]!)).length / 3);
  });

  it("keeps no record of a portrait that is gone", () => {
    expect(Object.keys(madeFrom).sort()).toEqual(Object.keys(PORTRAITS).sort());
  });
});
