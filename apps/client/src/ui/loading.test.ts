import { describe, expect, it } from "vitest";
import { parseRich } from "@smash/content";
import { LOADING_MAX_S, LOADING_MIN_S, loadingAssets, loadingDone, loadingNeedsGesture, loadingProgress, loadingTips, menuPortraits } from "./loading.ts";
import { LOGO, PORTRAITS, PORTRAITS_SMALL, TILES } from "./art.ts";

describe("loading screen", () => {
  it("stays its minimum even when everything is in at once", () => {
    expect(loadingDone(0.5, 10, 10)).toBe(false);
    expect(loadingDone(LOADING_MIN_S, 10, 10)).toBe(true);
  });

  it("waits for the assets between the minimum and the maximum, and never past the maximum", () => {
    expect(loadingDone(LOADING_MIN_S + 1, 9, 10)).toBe(false);
    expect(loadingDone(LOADING_MAX_S, 0, 10)).toBe(true);
    // Long enough for the models on an ordinary line, never a wait without end.
    expect(LOADING_MAX_S).toBeGreaterThanOrEqual(10);
    expect(LOADING_MAX_S).toBeLessThanOrEqual(20);
  });

  it("fills the bar no faster than the time allows, and fills it when it goes", () => {
    expect(loadingProgress(0, 10, 10)).toBe(0);
    expect(loadingProgress(LOADING_MIN_S / 2, 10, 10)).toBeCloseTo(0.5);
    expect(loadingProgress(LOADING_MIN_S + 1, 5, 10)).toBeCloseTo(0.5);
    expect(loadingProgress(LOADING_MIN_S + 1, 10, 10)).toBe(1);
    expect(loadingProgress(LOADING_MAX_S, 1, 10)).toBe(1);
  });

  it("loads the menu's first screen: the logo, the tiles and the first champion's portrait", () => {
    const { images } = loadingAssets("pyra");
    expect(images).toContain(LOGO);
    for (const t of Object.values(TILES)) expect(images).toContain(t);
    expect(images).toContain(PORTRAITS.pyra);
    expect(images).not.toContain(PORTRAITS.grakk);
  });

  it("loads every champion's small portrait: any of them can stand on the loading screen before a fight", () => {
    const { images } = loadingAssets("pyra");
    expect(Object.keys(PORTRAITS_SMALL).sort()).toEqual(Object.keys(PORTRAITS).sort());
    for (const p of Object.values(PORTRAITS_SMALL)) expect(images).toContain(p);
  });

  it("leaves the other portraits to the menu, in the roster's order and without the one already shown", () => {
    expect(menuPortraits("grakk", ["pyra", "grakk", "cairn", "dummy"])).toEqual([PORTRAITS.pyra, PORTRAITS.cairn]);
    const roster = Object.keys(PORTRAITS);
    expect([...menuPortraits(roster[0]!, roster), PORTRAITS[roster[0]!]].sort()).toEqual(Object.values(PORTRAITS).sort());
  });

  it("waits for a click only when the browser holds the sound back and the player wants the music", () => {
    expect(loadingNeedsGesture(false, true)).toBe(true);
    expect(loadingNeedsGesture(true, true)).toBe(false);
    expect(loadingNeedsGesture(false, false)).toBe(false);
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
