import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { gulp, playableChampions } from "@smash/content";
import { G } from "./gfx.ts";
import { TELEGRAPH, drawsWindUp, edgeRing, soften } from "./telegraph.ts";

describe("telegraphs", () => {
  it("draw no basic attack, and draw every other button, its EX and what a full mouth spits", () => {
    for (const c of playableChampions) {
      const primary = c.abilities.primary!;
      expect(drawsWindUp(c, "primary", primary), c.id).toBe(false);
      if (primary.ex) expect(drawsWindUp(c, "primary", primary.ex), c.id).toBe(true);
      for (const slot of ["secondary", "mobility", "q", "e", "ultimate"] as const) {
        const a = c.abilities[slot];
        if (a) expect(drawsWindUp(c, slot, a), `${c.id} ${slot}`).toBe(true);
      }
    }
    expect(drawsWindUp(gulp, "primary", gulp.mouth!.spit)).toBe(true);
  });

  it("keep a circle's edge thin whatever its radius", () => {
    for (const r of [0.6, 1, 2, 3.5, 5]) {
      const g = edgeRing(r);
      const inner = (g as THREE.RingGeometry).parameters.innerRadius;
      expect((1 - inner) * r, `r ${r}`).toBeLessThan(TELEGRAPH.edge * 2);
    }
    expect(edgeRing(5)).toBe(G.hairline);
  });

  it("soften a telegraph once, however often it is asked", () => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ opacity: 0.5, transparent: true }));
    group.add(mesh);
    soften(group);
    soften(group);
    expect((mesh.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0.5 * TELEGRAPH.alpha);
  });
});
