import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ARENA_IDS } from "@smash/content";
import { ARENA_THUMBS, MODE_ART } from "./art.ts";

/** assets/, served at the site's root (vite's publicDir). */
const served = (path: string) => fileURLToPath(new URL(`../../../../assets${path}`, import.meta.url));

describe("menu art", () => {
  it("has a still for every arena and an icon for every door", () => {
    for (const id of ARENA_IDS) expect(existsSync(served(ARENA_THUMBS[id])), id).toBe(true);
    for (const path of Object.values(MODE_ART)) expect(existsSync(served(path)), path).toBe(true);
  });
});
