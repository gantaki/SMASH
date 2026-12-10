// The broad tests in front of the box geometry (a circle round the box, ADR 0061's speed-up) only skip work: on any
// point or line, the answers are those of the exact test alone, the same to the last bit.

import { describe, expect, it } from "vitest";
import { obstaclePenetration, segmentHitsObstacle } from "./geometry.ts";
import { clamp } from "./math.ts";
import { createRng } from "./rng.ts";
import type { Obstacle } from "./state.ts";

const box = (x: number, z: number, halfWidth: number, halfDepth: number, rot: number) =>
  ({ id: 1, shape: "box", x, z, radius: 0, halfWidth, halfDepth, rot, alive: true }) as unknown as Obstacle;

/** The exact tests as they were written, with no broad test in front. */
function penetrationExact(o: Obstacle, x: number, z: number, r: number) {
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
  const dx = x - o.x;
  const dz = z - o.z;
  const lx = dx * co + dz * si;
  const lz = -dx * si + dz * co;
  const ex = lx - clamp(lx, -o.halfWidth, o.halfWidth);
  const ez = lz - clamp(lz, -o.halfDepth, o.halfDepth);
  return Math.hypot(ex, ez) < r;
}

function segmentExact(o: Obstacle, a: { x: number; z: number }, b: { x: number; z: number }, pad: number): boolean {
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
  const x0 = (a.x - o.x) * co + (a.z - o.z) * si;
  const z0 = -(a.x - o.x) * si + (a.z - o.z) * co;
  const x1 = (b.x - o.x) * co + (b.z - o.z) * si;
  const z1 = -(b.x - o.x) * si + (b.z - o.z) * co;
  let t0 = 0;
  let t1 = 1;
  for (const [p0, d, h] of [[x0, x1 - x0, o.halfWidth + pad], [z0, z1 - z0, o.halfDepth + pad]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p0 < -h || p0 > h) return false;
    } else {
      let ta = (-h - p0) / d;
      let tb = (h - p0) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
  }
  return true;
}

describe("box geometry behind its broad tests", () => {
  it("finds a body against a turned box exactly where the exact test alone does", () => {
    const rng = createRng(11);
    let touching = 0;
    for (let i = 0; i < 20000; i++) {
      const o = box(rng.range(-5, 5), rng.range(-5, 5), rng.range(0.2, 3), rng.range(0.2, 3), rng.range(-Math.PI, Math.PI));
      const r = rng.range(0.1, 1.5);
      const x = o.x + rng.range(-6, 6);
      const z = o.z + rng.range(-6, 6);
      const hit = obstaclePenetration(o, x, z, r) !== null;
      expect(hit).toBe(penetrationExact(o, x, z, r));
      if (hit) touching++;
    }
    expect(touching).toBeGreaterThan(2000);
  });

  it("finds a line across a turned box exactly where the exact test alone does", () => {
    const rng = createRng(12);
    let crossing = 0;
    for (let i = 0; i < 20000; i++) {
      const o = box(0, 0, rng.range(0.2, 3), rng.range(0.2, 3), rng.range(-Math.PI, Math.PI));
      const a = { x: rng.range(-8, 8), z: rng.range(-8, 8) };
      // Some lines short, some grazing a corner, some running straight through.
      const b = i % 3 === 0 ? { x: a.x + rng.range(-1, 1), z: a.z + rng.range(-1, 1) } : { x: rng.range(-8, 8), z: rng.range(-8, 8) };
      const pad = rng.range(0, 1);
      const hit = segmentHitsObstacle(o, a, b, pad);
      expect(hit).toBe(segmentExact(o, a, b, pad));
      if (hit) crossing++;
    }
    expect(crossing).toBeGreaterThan(2000);
  });
});
