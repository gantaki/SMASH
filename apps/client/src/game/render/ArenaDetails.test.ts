import * as THREE from "three";
import { afterEach, expect, it, vi } from "vitest";
import { arenas, rules, type ArenaId } from "@smash/content";
import { createMatch } from "@smash/sim";
import { FLOOR_MARK_ORDER } from "./gfx.ts";
import { Hazards } from "./Hazards.ts";
import { crateGeometry } from "./kit/crate.ts";
import { Particles } from "./Particles.ts";
import { PressWalls } from "./PressWalls.ts";

function fight(arena: ArenaId, lab = false) {
  const state = createMatch({
    mode: "training", seed: 5, arena, lab,
    players: [{ champion: "gulp", controller: "human" }, { champion: "grakk", controller: "human" }],
  });
  state.phase = "fight";
  return state;
}

afterEach(() => vi.restoreAllMocks());

it("emits the same number of jets per second across refresh rates, with a quieter reduced-motion mode", () => {
  function count(hz: number, reduced = false) {
    const state = fight("forge");
    const particles = new Particles();
    const hazards = new Hazards(particles, state, reduced);
    state.rifts[0]!.phase = "erupt";
    for (let i = 0; i < hz / 2; i++) hazards.update(state, i / hz, 1 / hz);
    // Count all emissions, without ageing out the earlier particles.
    particles.update(0);
    const total = particles.points.geometry.drawRange.count;
    particles.dispose();
    return total;
  }
  const counts = [30, 60, 144].map(hz => count(hz));
  expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(3); // one fractional jet
  const quiet = count(60, true);
  expect(quiet).toBeGreaterThan(0);
  expect(quiet).toBeLessThan(Math.min(...counts));
});

it("reuses warmed rifts, switches paths for the lab and follows fresh eruption IDs", () => {
  const state = fight("forge");
  const lab = fight("forge", true);
  expect(lab.training.lab).toBe(true);
  const particles = new Particles();
  const hazards = new Hazards(particles, state);
  const warmed = [...hazards.group.children];
  for (const s of [state, lab, state]) {
    hazards.update(s, 1, 0);
    const marks = warmed.filter(o => o.renderOrder === FLOOR_MARK_ORDER && o.visible);
    expect(marks).toHaveLength(s.rifts.length);
    expect(hazards.group.children).toHaveLength(warmed.length);
  }
  const crack = state.rifts[0]!;
  const old = crack.id;
  crack.id += 1000;
  hazards.update(state, 1, 0);
  hazards.erupt(old);
  particles.update(0);
  expect(particles.points.geometry.drawRange.count).toBe(0);
  hazards.erupt(crack.id);
  particles.update(0);
  expect(particles.points.geometry.drawRange.count).toBeGreaterThan(0);
  particles.dispose();
});

it("keeps the Press warning between the current and final wall faces on both sides", () => {
  vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
  const state = fight("press");
  const walls = PressWalls.of(state)!;
  const p = state.press!;
  const particles = new Particles();
  const marks = walls.group.children.filter(o => o.renderOrder === FLOOR_MARK_ORDER);
  expect(marks).toHaveLength(2);
  p.target = arenas.press.press!.steps[0]!.half;
  p.warn = rules.press.warn / 2;
  for (const fraction of [0, 0.5, 1]) {
    p.half += fraction * (p.target - p.half);
    walls.update(state, particles);
    for (const mark of marks) {
      const sign = Math.sign(mark.position.x);
      expect(mark.visible).toBe(fraction < 1);
      if (mark.visible) {
        expect(mark.localToWorld(new THREE.Vector3(-0.5, 0, 0)).x).toBeCloseTo(sign * p.half);
        expect(mark.localToWorld(new THREE.Vector3(0.5, 0, 0)).x).toBeCloseTo(sign * p.target);
      }
    }
    p.warn = 0;
  }
  particles.dispose();
});

it("keeps the crate brace on its unit bounds and recesses both solid panels", () => {
  const mesh = new THREE.Mesh(crateGeometry, new THREE.MeshBasicMaterial());
  const top = (x: number, z: number) =>
    new THREE.Raycaster(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0)).intersectObject(mesh)[0]!.point.y;
  expect(top(0, 0)).toBeCloseTo(0.5);
  for (const k of [-0.25, 0.25]) {
    expect(top(k, k)).toBeLessThan(0.5);
    expect(top(k, k)).toBeGreaterThan(0.4);
  }
  mesh.material.dispose();
});
