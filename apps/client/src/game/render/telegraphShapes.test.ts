import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { isShared } from "./gfx.ts";
import { OUTLINE, arcBand, chevron, headFill, headLine, headSize, ringBand, stroke, teeth, toothCount } from "./telegraphShapes.ts";

const box = (g: THREE.BufferGeometry): THREE.Box3 => {
  g.computeBoundingBox();
  return g.boundingBox!;
};

describe("telegraph shapes", () => {
  it("lay a stroke flat on the floor, as wide as asked, round its corners", () => {
    const g = stroke([[0, 0], [0, 2], [1, 2]], 0.1);
    const b = box(g);
    expect(b.min.y).toBe(0);
    expect(b.max.y).toBe(0);
    // A straight run is as wide as the stroke; the corner's mitre stays within twice the width.
    expect(b.min.x).toBeCloseTo(-0.05);
    expect(b.max.z).toBeLessThanOrEqual(2 + 0.2 + 1e-6);
    expect(g.index!.count).toBe(2 * 6);
  });

  it("make a lane's head wider than the lane, its point ahead of its base", () => {
    for (const width of [0.5, 0.8, 1.4]) {
      const { wide, long } = headSize(width);
      expect(wide).toBeGreaterThan(width);
      const b = box(headLine(width, OUTLINE.core));
      // (The point's mitre runs on past it, at most twice the line's width.)
      expect(b.max.z).toBeGreaterThanOrEqual(long);
      expect(b.max.z).toBeLessThanOrEqual(long + 2 * OUTLINE.core + 1e-6);
      expect(b.max.x * 2).toBeGreaterThanOrEqual(wide - 1e-6);
      // Its barbs reach back past the base.
      expect(b.min.z).toBeLessThan(0);
    }
  });

  it("put teeth on a circle by its size, and none on a spot the size of a body", () => {
    expect(toothCount(0.6)).toBe(0);
    expect(toothCount(2.5)).toBeGreaterThan(toothCount(1.2));
    expect(toothCount(30)).toBeLessThanOrEqual(36);
    const g = teeth(2.5);
    expect(g.getAttribute("position").count).toBe(toothCount(2.5) * 3);
    // They stand inside the edge.
    expect(Math.max(box(g).max.x, box(g).max.z)).toBeLessThanOrEqual(2.5);
  });

  it("make each size once and share it: a size met again draws the same buffers", () => {
    for (const make of [() => headLine(0.8, OUTLINE.core), () => headFill(0.8), () => ringBand(2, 2.1), () => teeth(3), () => chevron(1.2, 0.08), () => arcBand(2.9, 3, 0.6)]) {
      const g = make();
      expect(make()).toBe(g);
      expect(isShared(g)).toBe(true);
    }
  });
});
