import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { gulp, playableChampions, pyra } from "@smash/content";
import { G } from "./gfx.ts";
import { LINGER, TELEGRAPH, drawsWindUp, edgeRing, hush, isBasicAttack, lingerLook, projectileMark, seenByEnemies, soften, telegraphVoice } from "./telegraph.ts";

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

  it("draw a basic attack all the same while the range's switch is on", () => {
    for (const c of playableChampions) {
      const primary = c.abilities.primary!;
      expect(isBasicAttack(c, "primary", primary), c.id).toBe(true);
      expect(drawsWindUp(c, "primary", primary, true), c.id).toBe(true);
      if (primary.ex) expect(isBasicAttack(c, "primary", primary.ex), c.id).toBe(false);
    }
    expect(isBasicAttack(gulp, "primary", gulp.mouth!.spit)).toBe(false);
  });

  it("show a shot's line to its caster's side only, and where a blow lands to everyone", () => {
    expect(seenByEnemies(pyra.abilities.secondary!)).toBe(false);
    expect(seenByEnemies(gulp.mouth!.spit)).toBe(false);
    expect(seenByEnemies(pyra.abilities.ultimate!)).toBe(true);
    expect(seenByEnemies(pyra.abilities.e!)).toBe(true);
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

  it("draw an ally's telegraphs quieter than the viewer's own and the other team's", () => {
    expect(telegraphVoice(0, 1, 0, 1)).toBe(1);
    expect(telegraphVoice(1, 4, 0, 1)).toBe(1);
    expect(telegraphVoice(0, 2, 0, 1)).toBe(TELEGRAPH.ally);
    expect(TELEGRAPH.ally).toBeLessThan(1);
    // No viewer's champion: the whole team is drawn as its own.
    expect(telegraphVoice(0, 2, 0, null)).toBe(1);
  });

  it("hush a telegraph once, however often it is asked", () => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ opacity: 0.5, transparent: true }));
    group.add(mesh);
    hush(group, 0.5);
    hush(group, 0.5);
    expect((mesh.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0.25);
  });

  it("let a lasting area say where it landed, then settle to a faint mark that holds still", () => {
    const landed = lingerLook(LINGER.intro);
    const settled = lingerLook(LINGER.intro + LINGER.settle);
    expect(landed.edge).toBeCloseTo(LINGER.loud.edge);
    expect(settled.edge).toBeCloseTo(LINGER.quiet.edge);
    expect(settled.fill).toBeCloseTo(LINGER.quiet.fill);
    expect(settled.edge).toBeLessThan(landed.edge / 2);
    expect(lingerLook(30)).toEqual(settled);
    expect(lingerLook(0).edge).toBe(0);
    // Its edge is thinner than a wind-up's.
    expect(LINGER.edge).toBeLessThan(TELEGRAPH.edge);
  });

  it("mark the floor under the other team's ability shots only", () => {
    const basic = pyra.abilities.primary!.id;
    const skill = pyra.abilities.secondary!.id;
    expect(projectileMark({ team: 1, abilityId: skill }, pyra, 0)).toBe("rim");
    expect(projectileMark({ team: 1, abilityId: basic }, pyra, 0)).toBe("none");
    expect(projectileMark({ team: 0, abilityId: skill }, pyra, 0)).toBe("none");
    expect(projectileMark({ team: 1, abilityId: null }, pyra, 0)).toBe("none");
  });
});
