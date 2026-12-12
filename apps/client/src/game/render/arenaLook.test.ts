import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ARENA_IDS } from "@smash/content";
import { ARENA_ART, ARENA_LOOKS, arenaArtUrl } from "./arenaLook.ts";

const assets = fileURLToPath(new URL("../../../../../assets", import.meta.url));

describe("arena looks", () => {
  it("has a look for every arena", () => {
    for (const id of ARENA_IDS) {
      expect(ARENA_LOOKS[id].scene).toBe(id);
      expect(ARENA_ART).toContain(`${id}-sky`);
    }
  });

  it("has every drawing it names on disk", () => {
    for (const id of ARENA_ART) expect(existsSync(assets + arenaArtUrl(id)), arenaArtUrl(id)).toBe(true);
  });

  it("paves an arena only with a drawing that exists", () => {
    for (const id of ARENA_IDS) {
      const paving = ARENA_LOOKS[id].paving;
      if (paving) expect(ARENA_ART).toContain(paving);
    }
  });
});
