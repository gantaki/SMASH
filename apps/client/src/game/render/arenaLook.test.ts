import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ARENA_IDS } from "@smash/content";
import { ARENA_ART, ARENA_LOOKS, arenaArtUrl, pavingCrop } from "./arenaLook.ts";

const assets = fileURLToPath(new URL("../../../../../assets", import.meta.url));

describe("arena looks", () => {
  it("has a look for every arena", () => {
    for (const id of ARENA_IDS) {
      expect(ARENA_LOOKS[id].scene).toBe(id);
      expect(ARENA_ART).toContain(`${id}-sky`);
    }
  });

  it("uses each of the six dais drawings once", () => {
    expect(ARENA_IDS.map(id => ARENA_LOOKS[id].inlay).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("has every drawing it names on disk", () => {
    for (const id of ARENA_ART) expect(existsSync(assets + arenaArtUrl(id)), arenaArtUrl(id)).toBe(true);
  });

  it("covers the whole floor from one crop of the shipped paving, including in the lab", () => {
    for (const id of ARENA_IDS) {
      const paving = ARENA_LOOKS[id].paving;
      if (!paving) continue;
      expect(ARENA_ART).toContain(paving.art);
      // The measurements are in native pixels. A resized drawing needs a new fit.
      const b = readFileSync(assets + arenaArtUrl(paving.art));
      expect(b.toString("ascii", 12, 16)).toBe("VP8 ");
      const width = b.readUInt16LE(26) & 0x3fff;
      const height = b.readUInt16LE(28) & 0x3fff;
      for (const lab of [false, true]) {
        const [x, y, w, h] = pavingCrop(paving, lab);
        expect(Math.min(x, y, width - x - w, height - y - h), id).toBeGreaterThanOrEqual(0);
        expect(Math.min(w / width, h / height), id).toBeGreaterThan(0.9);
      }
    }
  });

  it("centres the garden socket in the lab and rounds the exposed course around the rune band", () => {
    const garden = ARENA_LOOKS.classic.paving!;
    // Opposite edges measured on floor-garden.webp. The inner stone and outer course are not concentric.
    for (const [lab, left, right, top, bottom] of [
      [true, 932, 1083, 956, 1105],
      [false, 730, 1279, 766, 1298],
    ] as const) {
      const [x, y, w, h] = pavingCrop(garden, lab);
      const radii = [(x + w / 2 - left) / w, (right - x - w / 2) / w, (y + h / 2 - top) / h, (bottom - y - h / 2) / h];
      expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(2 / 2048);
    }
  });
});
