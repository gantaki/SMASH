import { describe, expect, it } from "vitest";
import { TrailSpan } from "./TrailSpan.ts";

const out = { vx: 18, vz: 0, dist: 15 };

describe("visible projectile travel", () => {
  it.each([30, 60, 120])("grows at flight speed after a late first frame at %i Hz", hz => {
    const trail = new TrailSpan();
    for (let i = 0; i < hz / 2; i++) trail.update(out, i * 18 / hz, 2, 1 / hz);
    expect(trail.distance).toBeCloseTo(9);
  });

  it("never redraws a previous leg behind a warp, bounce or reflection", () => {
    const trail = new TrailSpan();
    trail.update(out, 0, 0, 1 / 60);
    expect(trail.distance).toBeCloseTo(0.3);
    trail.update(out, 10, 0, 1 / 60);
    expect(trail.distance).toBe(0);
    trail.update(out, 10.3, 0, 1 / 60);
    expect(trail.distance).toBeCloseTo(0.3);
    trail.update({ ...out, vx: -18 }, 10.1, 0, 1 / 60);
    expect(trail.distance).toBe(0);
    trail.update({ ...out, vx: -18 }, 9.8, 0, 1 / 60);
    expect(trail.distance).toBeCloseTo(0.3);
    trail.update({ ...out, vx: 0, vz: 18 }, 9.8, 0.2, 1 / 60);
    expect(trail.distance).toBe(0);
  });

  it("drops the wake of a paused or locked disc even if its previous velocity remains", () => {
    const trail = new TrailSpan();
    for (const phase of ["pause", "locked"] as const) {
      trail.update(out, 0, 0, 0.02);
      trail.update(out, 0.36, 0, 0.02);
      expect(trail.distance).toBeGreaterThan(0);
      trail.update({ ...out, disc: { phase } }, 0.36, 0, 0.02);
      expect(trail.distance).toBe(0);
    }
  });
});
