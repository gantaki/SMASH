import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { abilityById, gulp, playableChampions, pyra, rules } from "@smash/content";
import { G } from "./gfx.ts";
import { supportBand, ringBand } from "./telegraphShapes.ts";
import { LINGER, TELEGRAPH, clockRadius, isSupportArea, zoneLook, drawsWindUp, edgeRing, holdFull, hush, isBasicAttack, lingerLook, seenByOthers, seesWindUp, soften, telegraphVoice } from "./telegraph.ts";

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

  it("show the other side an area cast on the ground, and nothing that goes from the caster along the aim", () => {
    const every = playableChampions.flatMap((c) => Object.values(c.abilities).flatMap((a) => (a ? [a, ...(a.ex ? [a.ex] : [])] : [])));
    const direct = new Set(["projectile", "encore", "spit", "cone", "gulp", "heave", "recoil", "dash", "bristle", "block"]);
    for (const a of every) if (direct.has(a.kind)) expect(seenByOthers(a), a.id).toBe(false);
    for (const a of every) if (a.kind === "groundAoe" || a.kind === "trap" || a.kind === "firewall" || a.kind === "smash") expect(seenByOthers(a), a.id).toBe(true);
    // A blink: its spot is the caster's aim; the circle of a blast it lands in is an area.
    const blink = pyra.abilities.mobility!;
    expect(seenByOthers(blink)).toBe(false);
    expect(seenByOthers(blink.ex!)).toBe(true);
  });

  it("show a shot's line to its caster alone, and where a blow lands to everyone", () => {
    expect(seenByOthers(pyra.abilities.secondary!)).toBe(false);
    expect(seenByOthers(gulp.mouth!.spit)).toBe(false);
    expect(seenByOthers(pyra.abilities.ultimate!)).toBe(true);
    expect(seenByOthers(pyra.abilities.e!)).toBe(true);
    const shot = pyra.abilities.secondary!;
    const area = pyra.abilities.ultimate!;
    // The viewer (champion 1, team 0): its own line, not an ally's (2) nor an enemy's (4).
    expect(seesWindUp(shot, 0, 1, 0, 1)).toBe(true);
    expect(seesWindUp(shot, 0, 2, 0, 1)).toBe(false);
    expect(seesWindUp(shot, 1, 4, 0, 1)).toBe(false);
    expect(seesWindUp(area, 0, 2, 0, 1)).toBe(true);
    expect(seesWindUp(area, 1, 4, 0, 1)).toBe(true);
    // No viewer's champion: its team's lines.
    expect(seesWindUp(shot, 0, 2, 0, null)).toBe(true);
    expect(seesWindUp(shot, 1, 4, 0, null)).toBe(false);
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

  it("uses elapsed zone time and never drops the live edge at the handoff", () => {
    const edge = (time: number) => zoneLook({ duration: 3.5, time }).edge;
    expect(edge(3.5)).toBeGreaterThan(0);
    expect(edge(3.3)).toBeCloseTo(LINGER.loud.edge);
    expect(edge(2.95)).toBeCloseTo(0.6);
    expect(edge(0.2)).toBeCloseTo(LINGER.quiet.edge);
    expect(edge(0.001)).toBeCloseTo(LINGER.quiet.edge);
  });

  it("keeps the countdown inside the hit area and meets the rim exactly at the burst", () => {
    expect(clockRadius(4, 0)).toBeLessThan(clockRadius(4, 0.6));
    expect(clockRadius(4, 0.6)).toBeLessThan(4);
    expect(clockRadius(4, 1)).toBe(4);
    expect(clockRadius(4, 1.01)).toBe(4);
  });

  it("distinguishes a friendly landing or heal from a hit, even a zero-damage blind", () => {
    for (const id of ["solara.gift", "trill.flutter", "trill.flutter.ex"]) {
      expect(isSupportArea(abilityById(id)!), id).toBe(true);
    }
    for (const id of ["hush.moonpollen", "grakk.leap", "gulp.bellyFlop", "solara.rise"]) {
      expect(isSupportArea(abilityById(id)!), id).toBe(false);
    }
  });

  it("leaves visible gaps in a heal even without colour and shares its geometry across casts", () => {
    const heal = supportBand(2.5);
    expect(heal).toBe(supportBand(2.5));
    expect(heal.index!.count).toBeGreaterThan(0);
    expect(heal.index!.count).toBeLessThan(ringBand(2.43, 2.5).index!.count);
  });

  it("draw a hold as full from one tick short of it, the last share the sim lets anyone see", () => {
    const time = 0.9;
    const tick = 1 / rules.tickRate;
    // The share on the last tick a hold is still wound up: the next one fills it and lets it go.
    const last = Math.round(time / tick - 1) * tick / time;
    expect(holdFull(last, time)).toBe(true);
    expect(holdFull(1, time)).toBe(true);
    expect(holdFull(last - tick / time, time)).toBe(false);
    expect(holdFull(0, time)).toBe(false);
  });
});
