import { describe, expect, it } from "vitest";
import { parseRich } from "@smash/content";
import { LOADING_MAX_S, LOADING_MIN_S, loadingAssets, loadingDone, loadingProgress, loadingTips } from "./loading.ts";
import { LOGO, PORTRAITS, TILES } from "./art.ts";

describe("loading screen", () => {
  it("stays its minimum even when everything is in at once", () => {
    expect(loadingDone(0.5, 10, 10)).toBe(false);
    expect(loadingDone(LOADING_MIN_S, 10, 10)).toBe(true);
  });

  it("waits for the assets between the minimum and the maximum, and never past the maximum", () => {
    expect(loadingDone(LOADING_MIN_S + 1, 9, 10)).toBe(false);
    expect(loadingDone(LOADING_MAX_S, 0, 10)).toBe(true);
    expect(LOADING_MAX_S).toBeLessThanOrEqual(5);
  });

  it("fills the bar no faster than the time allows, and fills it when it goes", () => {
    expect(loadingProgress(0, 10, 10)).toBe(0);
    expect(loadingProgress(LOADING_MIN_S / 2, 10, 10)).toBeCloseTo(0.5);
    expect(loadingProgress(LOADING_MIN_S + 1, 5, 10)).toBeCloseTo(0.5);
    expect(loadingProgress(LOADING_MIN_S + 1, 10, 10)).toBe(1);
    expect(loadingProgress(LOADING_MAX_S, 1, 10)).toBe(1);
  });

  it("loads the menu's first screen: the logo, the tiles, the first champion's portrait and the menu track", () => {
    const { images, audio } = loadingAssets("pyra");
    expect(images).toContain(LOGO);
    for (const t of Object.values(TILES)) expect(images).toContain(t);
    expect(images).toContain(PORTRAITS.pyra);
    expect(images).not.toContain(PORTRAITS.grakk);
    expect(audio).toEqual(["/music/main_menu.ogg"]);
  });

  it("has tips that are one short line each, with every number filled in", () => {
    const tips = loadingTips();
    expect(tips.length).toBeGreaterThan(3);
    for (const t of tips) {
      expect(t).not.toMatch(/undefined|NaN/);
      expect(() => parseRich(t)).not.toThrow();
      expect(t.length, t).toBeLessThanOrEqual(110);
    }
  });
});
