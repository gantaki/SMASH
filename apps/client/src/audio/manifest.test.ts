import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MENU_MUSIC, MUSIC, MUSIC_IDS } from "./manifest.ts";

const ASSETS = fileURLToPath(new URL("../../../../assets", import.meta.url));

describe("music", () => {
  it("has a file for every track", () => {
    for (const def of Object.values(MUSIC)) expect(existsSync(ASSETS + def.file), def.file).toBe(true);
  });

  it("keeps the menu's track out of the battle tracks a match picks from", () => {
    expect(MUSIC[MENU_MUSIC]).toBeDefined();
    expect(MUSIC_IDS).not.toContain(MENU_MUSIC);
    expect(MUSIC_IDS.length).toBeGreaterThan(0);
  });
});
