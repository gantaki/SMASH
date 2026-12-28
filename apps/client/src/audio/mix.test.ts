import { describe, expect, it } from "vitest";
import { distanceGain, placeSound, sourceGain } from "./mix.ts";

describe("listener mix", () => {
  it("holds through 12 metres, halves amplitude at 21 and is silent from 30", () => {
    expect([0, 6, 12, 21, 30, 52].map(distanceGain)).toEqual([1, 1, 1, 0.5, 0, 0]);
    let prev = 1;
    for (let i = 1; i <= 1800; i++) {
      const gain = distanceGain(12 + i / 100);
      expect(gain).toBeLessThan(prev);
      expect(prev - gain).toBeLessThan(0.001);
      prev = gain;
    }
    expect(1 - distanceGain(12.01)).toBeLessThan(0.000001);
    expect(distanceGain(29.99)).toBeLessThan(0.000001);
  });

  it("measures both ground axes from the hero, mirroring only the pan", () => {
    const me = { x: -8, z: 12 };
    expect(placeSound(me, -8, 12, true)).toMatchObject({ volume: 1 });
    expect(placeSound(me, -8, -9, false)).toEqual({ volume: 0.5, pan: 0 });
    expect(placeSound(me, 10, -12, false)).toEqual({ volume: 0, pan: 0.8 });
    expect(placeSound(me, 10, -12, true)).toEqual({ volume: 0, pan: -0.8 });
    expect(placeSound(me, 0, 6, true)).toEqual({ volume: 1, pan: -0.5 });
  });

  it("uses amplitude decibels and keeps both teams' ultimates in front", () => {
    expect(sourceGain("local")).toBe(1);
    expect(sourceGain("ultimate")).toBe(sourceGain("local"));
    expect(20 * Math.log10(sourceGain("ally"))).toBeCloseTo(-2.5);
    expect(20 * Math.log10(sourceGain("enemy"))).toBeCloseTo(-5);
    expect(sourceGain("ultimate") * distanceGain(30)).toBe(0);
  });
});
