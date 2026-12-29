import * as THREE from "three";
import { expect, it } from "vitest";
import { createMatch, type SimEvent } from "@smash/sim";
import { Particles } from "../Particles.ts";
import { release } from "../gfx.ts";
import { foldFx } from "./fold/index.ts";
import { gulpFx } from "./gulp/index.ts";
import { Kit } from "./kit.ts";
import type { FxCtx } from "./kits.ts";
import { wickFx } from "./wick/index.ts";
import { waxThread } from "./wick/Thread.ts";

function setup() {
  const state = createMatch({
    mode: "duel", arena: "classic", seed: 7,
    players: [{ champion: "wick", controller: "human" }, { champion: "fold", controller: "human" }],
  });
  const hidden = new Set<number>();
  const kit = new Kit(new Particles());
  const c: FxCtx = {
    state, kit, hidden, seen: id => !hidden.has(id), time: 1, pos: u => u, viewerTeam: 0,
    palette: () => ({ col: [[1, 1, 1], [1, 1, 1]], hex: "#ffffff" }), spine: () => false, fist: () => false,
  };
  const wax = wickFx(kit), paper = foldFx(kit);
  const visible = () => {
    let count = 0;
    kit.group.traverseVisible(o => { if (o instanceof THREE.Mesh) count++; });
    return count;
  };
  return { c, hidden, wax, paper, visible, dispose() {
    wax.clear();
    paper.clear();
    kit.clear();
    release(kit.group);
    kit.particles.dispose();
  } };
}

it("draws the wax burst only for visible casters and reuses the same markers after a reset", () => {
  const { c, wax, hidden, dispose } = setup();
  const unit = c.state.units[0]!.id;
  const rise: SimEvent = { t: "rise", unit, x: 2, z: 1, radius: 2.5, atCompanion: false, abilityId: "wick.melt" };
  const stamps = c.kit.group.children.filter(o => o instanceof THREE.Mesh && o.material.uniforms?.mode);
  expect(wax.claims!(rise, c)).toBe(true);
  for (const hide of [true, false, false]) {
    if (hide) hidden.add(unit);
    else hidden.clear();
    wax.event!(rise, c);
    wax.frame!(c, 0.08);
    const active = stamps.filter(o => o.visible);
    expect(active).toHaveLength(hide ? 0 : 1);
    if (!hide) expect(active[0]!.scale.x).toBe(rise.radius);
    wax.clear();
    expect(stamps.every(o => !o.visible)).toBe(true);
  }
  dispose();
});

it("follows a visible Jinx target, then drops the mark as it enters fog", () => {
  const { c, wax, hidden, dispose } = setup();
  const u = c.state.units[1]!;
  wax.event!({ t: "fizzle", unit: u.id, slot: "e", abilityId: "fold.paperFrog" }, c);
  u.x += 2;
  wax.frame!(c, 0.04);
  const mark = c.kit.group.children.find(o => o.visible && o instanceof THREE.Mesh && o.material.uniforms?.mode)!;
  expect(mark.position.x).toBe(u.x);
  hidden.add(u.id);
  wax.frame!(c, 0.04);
  expect(mark.visible).toBe(false);
  dispose();
});

it("fits the wax thread to both endpoints", () => {
  const thread = waxThread();
  expect(thread.mesh.visible).toBe(false);
  thread.set(3, -4, 0.3);
  const end = thread.mesh.localToWorld(new THREE.Vector3(0, 0, 1));
  expect(end.x).toBeCloseTo(3);
  expect(end.z).toBeCloseTo(-4);
  thread.mesh.material.dispose();
});

it("owns Senba's transitions, keeps unrelated releases and clears all paper after the return", () => {
  const { c, paper, visible, dispose } = setup();
  const gate = { id: 29, ax: 0, az: 1, bx: 2, bz: 3 };
  const ret: SimEvent = { t: "wellReturn", unit: c.state.units[1]!.id, id: 9, count: 5, x: 0, z: 0 };
  expect(paper.claims!({ t: "gateOpen", ...gate, radius: 1.1 }, c)).toBe(true);
  expect(paper.claims!({ t: "gateClose", ...gate }, c)).toBe(true);
  expect(paper.claims!(ret, c)).toBe(true);
  expect(paper.claims!({ ...ret, unit: c.state.units[0]!.id }, c)).toBe(false);
  paper.frame!(c, 0);
  const idle = visible();
  paper.event!(ret, c);
  paper.frame!(c, 0.075);
  expect(visible()).toBeGreaterThan(idle);
  paper.clear();
  paper.frame!(c, 0);
  expect(visible()).toBe(idle);
  dispose();
});


it("routes returned foreign shots to the new owner even before the first flight frame", () => {
  const { c, paper, dispose } = setup();
  const chanchu = gulpFx(c.kit);
  const senba = c.state.units.find(u => u.kind === "champion" && u.champion === "fold")!;
  const shot = { abilityId: "wick.jinx", owner: senba.id };
  expect(paper.returns!(shot, c.state)).toBe(true);
  expect(chanchu.returns!(shot, c.state)).toBe(false);
  expect(paper.returns!({ ...shot, abilityId: "fold.paperDart" }, c.state)).toBe(false);
  const state = createMatch({
    mode: "duel", arena: "classic", seed: 7,
    players: [{ champion: "gulp", controller: "human" }, { champion: "efua", controller: "human" }],
  });
  const toad = state.units.find(u => u.kind === "champion" && u.champion === "gulp")!;
  expect(chanchu.returns!({ abilityId: "efua.spiritRush", owner: toad.id }, state)).toBe(true);
  expect(chanchu.returns!({ abilityId: null, owner: toad.id }, state)).toBe(false);
  chanchu.clear();
  dispose();
});
