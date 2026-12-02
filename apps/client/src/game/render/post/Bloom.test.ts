import { describe, expect, it } from "vitest";
import { BLOOM, bloomLevels } from "./Bloom.ts";

describe("bloom", () => {
  it("blurs through levels that halve, the first at half the screen", () => {
    expect(bloomLevels(1920, 1080)).toEqual([
      { width: 960, height: 540 },
      { width: 480, height: 270 },
      { width: 240, height: 135 },
      { width: 120, height: 67 },
    ]);
  });

  it("costs under a screen of pixels in all, down and up the chain", () => {
    for (const [w, h] of [[1920, 1080], [3840, 2160], [1280, 720]] as const) {
      const pixels = bloomLevels(w, h).reduce((sum, l) => sum + l.width * l.height, 0);
      // Every level is written once on the way down and all but the last once on the way up.
      expect((pixels * 2) / (w * h)).toBeLessThan(0.7);
    }
  });

  it("stops before a level too small to add anything, but always has one", () => {
    expect(bloomLevels(40, 30).length).toBeLessThan(BLOOM.levels);
    expect(bloomLevels(2, 2)).toEqual([{ width: 1, height: 1 }]);
  });
});
