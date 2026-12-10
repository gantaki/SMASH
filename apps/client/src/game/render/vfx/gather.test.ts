import { describe, expect, it } from "vitest";
import { GATHER, gatherFade, gatherGone, gatherLook, gatherWeight } from "./gather.ts";

describe("the wind-up gathers", () => {
  it("grows and brightens from a third of its size, the core lighting last", () => {
    const start = gatherLook(0, 1);
    expect(start.size).toBeCloseTo(GATHER.start);
    expect(start.glow).toBeCloseTo(GATHER.dim);
    expect(start.core).toBe(0);
    expect(gatherLook(GATHER.coreFrom, 1).core).toBe(0);
    let last = start;
    for (let i = 1; i <= 100; i++) {
      const now = gatherLook(i / 100, 1);
      expect(now.size).toBeGreaterThanOrEqual(last.size);
      expect(now.glow).toBeGreaterThanOrEqual(last.glow);
      expect(now.core).toBeGreaterThanOrEqual(last.core);
      last = now;
    }
    expect(last.glow).toBe(1);
    expect(last.core).toBe(1);
    expect(last.pull).toBe(1);
  });

  it("swells once in the last 0.15 s of a long wind-up and holds", () => {
    const total = 0.8;
    expect(gatherLook(1 - 0.2 / total, total).ready).toBe(0);
    expect(gatherLook(1 - 0.075 / total, total).ready).toBeCloseTo(0.5);
    const end = gatherLook(1, total);
    expect(end.ready).toBe(1);
    expect(end.size).toBeCloseTo(gatherWeight(total) * (1 + GATHER.swell));
    // Held past its time (a charge on a key): still full, still swollen.
    expect(gatherLook(1.4, total)).toEqual(end);
  });

  it("gives a short wind-up no swell: all of it is the cue", () => {
    for (const k of [0, 0.5, 1]) expect(gatherLook(k, 0.3).ready).toBe(0);
  });

  it("gathers something bigger for a longer wind-up", () => {
    expect(gatherWeight(0.15)).toBeCloseTo(GATHER.light);
    expect(gatherWeight(0.3)).toBeCloseTo(GATHER.light);
    expect(gatherWeight(0.6)).toBeGreaterThan(gatherWeight(0.45));
    expect(gatherWeight(0.9)).toBe(1);
    expect(gatherWeight(1.6)).toBe(1);
    expect(gatherLook(1, 1).size).toBeGreaterThan(gatherLook(1, 0.35).size);
  });

  it("puffs out in 0.2 s when cut short: spreading, fading, drawing nothing in", () => {
    const from = gatherLook(0.7, 0.8);
    const mid = gatherFade(from, GATHER.fade / 2);
    expect(mid.size).toBeGreaterThan(from.size);
    expect(mid.glow).toBeLessThan(from.glow);
    expect(mid.pull).toBe(0);
    const end = gatherFade(from, GATHER.fade);
    expect(end.glow).toBe(0);
    expect(end.core).toBe(0);
    expect(gatherGone(GATHER.fade / 2)).toBe(false);
    expect(gatherGone(GATHER.fade)).toBe(true);
  });
});
