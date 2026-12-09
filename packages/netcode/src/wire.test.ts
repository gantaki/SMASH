import { describe, expect, it } from "vitest";
import { SNAPSHOT_DECIMALS, snapshotJson } from "./wire.ts";

describe("snapshots on the wire (ADR 0061)", () => {
  it("writes fractional numbers to SNAPSHOT_DECIMALS places and leaves whole ones, text and the rest alone", () => {
    const json = snapshotJson({ x: 12.345678901234, z: -0.00004, n: 7, big: 4294967295, s: "1.23456789", a: [0.1 + 0.2, true, null], inf: Infinity });
    expect(SNAPSHOT_DECIMALS).toBe(4);
    expect(JSON.parse(json)).toEqual({ x: 12.3457, z: 0, n: 7, big: 4294967295, s: "1.23456789", a: [0.3, true, null], inf: null });
  });

  it("is shorter than plain JSON for a typical unit", () => {
    const unit = { x: -2.058063830258374, z: 19.130117234117822, vx: 5.1834453308562, vz: -4.0855715024980555, face: 3.0233823888457954 };
    expect(snapshotJson(unit).length).toBeLessThan(JSON.stringify(unit).length * 0.6);
  });
});
