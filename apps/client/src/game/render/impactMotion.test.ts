import type { SimEvent } from "@smash/sim";
import { describe, expect, it } from "vitest";
import { cameraWeight, directContact, ImpactMotion, strongestKick } from "./impactMotion.ts";

const hit: Extract<SimEvent, { t: "damage" }> = {
  t: "damage", source: 1, target: 2, targetKind: "champion", dot: false, amount: 20, absorbed: 0,
  reduced: 0, fromX: 0, fromZ: 0, x: 1, z: 0,
};

describe("combat reactions", () => {
  it("uses direct damage, shield and mitigation without flinching for a burn", () => {
    expect(directContact(hit)).toBe("heavy");
    expect(directContact({ ...hit, amount: 4 })).toBe("light");
    expect(directContact({ ...hit, amount: 0, absorbed: 20 })).toBe("guard");
    expect(directContact({ ...hit, amount: 2, reduced: 18 })).toBe("guard");
    expect(directContact({ ...hit, dot: true })).toBeNull();
    expect(cameraWeight({ ...hit, amount: 0, absorbed: 20 })).toBe(7);
    expect(cameraWeight({ ...hit, dot: true })).toBe(0);
  });

  it("chooses one strong hit without summing a fan or kicking for ticks and the orb", () => {
    expect(strongestKick([hit, { ...hit, dot: true, amount: 100 }, { ...hit, amount: 50, targetKind: "orb" },
      { ...hit, source: 2, amount: 50 }, { ...hit, amount: 19 }, { ...hit, amount: 21, x: 0 }], 1)).toBe(hit);
    expect(strongestKick([hit, hit, hit], 1)).toBe(hit);
    expect(strongestKick([hit], 2)).toBeUndefined();
  });

  it("bends in the direction of contact in model space, even while casting", () => {
    const motion = new ImpactMotion();
    motion.hit("heavy", 1, 0);
    motion.update(0.045, Math.PI / 2, true, null, false);
    expect(motion.x).toBeCloseTo(0);
    expect(motion.z).toBeCloseTo(0.255 * 0.55);
    motion.update(0.4, 0, false, null, false);
    expect(motion.z).toBe(0);
    expect(motion.x).toBe(0);
  });

  it("holds the wall accent for 70 ms and eases out of stun without moving the simulation", () => {
    const motion = new ImpactMotion();
    motion.hit("wall", 1, 0);
    motion.update(0.032, 0, false, null, false);
    const peak = motion.x;
    motion.hit("light", 0, -1);
    motion.update(0.07, 0, false, null, false);
    expect(motion.x).toBeCloseTo(peak);
    motion.update(0.32, 0, false, null, true);
    expect(motion.x).toBe(0);
    expect(motion.z).toBeGreaterThan(0.2);
    motion.update(1, 0, false, null, false);
    expect(motion.z).toBeCloseTo(0);
  });

  it.each([["wall", 0.07, 0.83], ["wood", 0.025, 0.9]] as const)(
    "%s compresses, rebounds and holds only the overlapping part of each frame",
    (kind, hold, compressed) => {
      const motion = new ImpactMotion();
      motion.hit(kind, 0, 1);
      motion.update(0.04, 0, false, null, false);
      expect(motion.squash).toBeCloseTo(compressed);
      const first = motion.heldTime;
      motion.update(0.16, 0, false, null, false);
      expect(first + motion.heldTime).toBeCloseTo(hold);
      expect(motion.squash).toBeGreaterThan(1);
      motion.update(0.4, 0, false, null, false);
      expect(motion.squash).toBe(1);
      motion.hit(kind, 0, 1);
      motion.update(0.1, 0, true, null, false);
      expect(motion.heldTime).toBe(0);
    },
  );

  it("trails a strong knock, leaving weak displacement alone", () => {
    const motion = new ImpactMotion();
    const push = { kind: "knock", source: 1, vx: 6, vz: 0, total: 0.2, time: 0.1, slamStun: 1, slamDamage: 10 } as const;
    motion.update(1 / 60, 0, false, push, false);
    expect(motion.x).toBeCloseTo(-0.18);
    motion.update(1 / 60, 0, false, { ...push, weak: true }, false);
    expect(motion.x).toBe(0);
  });
});
