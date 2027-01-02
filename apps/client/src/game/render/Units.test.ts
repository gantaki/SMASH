import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { championOfTeam, createMatch } from "@smash/sim";
import { Particles } from "./Particles.ts";
import { launchFor, type RagdollWorld } from "./Ragdoll.ts";
import { ChampionView, actionMark, sameAction, slideCarriesOn } from "./Units.ts";

const world: RagdollWorld = { collide: () => null, impact: () => undefined };

function setup() {
  const state = createMatch({ seed: 1, mode: "duel", players: [{ champion: "grakk", controller: "bot" }, { champion: "pyra", controller: "bot" }] });
  const unit = championOfTeam(state, 1);
  const scene = new THREE.Scene();
  const view = new ChampionView(unit, false, new Particles());
  scene.add(view.root);
  return { unit, scene, view };
}

describe("champion view", () => {
  it("starts the ragdoll where the champion died, not where it was last drawn", () => {
    const { unit, scene, view } = setup();
    // Last drawn here…
    view.update(unit, { x: -6, z: 2, face: 0 }, 0, 1 / 60);
    // …but it died somewhere else (several ticks in one frame: the death is handled without drawing the ticks before it).
    unit.dead = true;
    view.startRagdoll(scene, launchFor(10, 0, 1), world, { x: 4, z: -3, face: 1 });
    const c = view.ragdollCenter!;
    expect(Math.hypot(c.x - 4, c.z + 3)).toBeLessThan(0.1);
    // The ragdoll owns the model from here on: a later pose does not drag the body back.
    view.update(unit, { x: -6, z: 2, face: 0 }, 0.1, 1 / 60);
    expect(view.ragdollCenter!.x).toBeGreaterThan(3);
  });

  it("puts the model back on its feet when the champion is alive again", () => {
    const { unit, scene, view } = setup();
    view.update(unit, { x: 0, z: 0, face: 0 }, 0, 1 / 60);
    unit.dead = true;
    view.startRagdoll(scene, launchFor(30, 1, 0), world, { x: 0, z: 0, face: 0 });
    for (let i = 0; i < 30; i++) view.update(unit, { x: 0, z: 0, face: 0 }, i / 60, 1 / 60);
    unit.dead = false;
    view.update(unit, { x: 2, z: 5, face: 0 }, 1, 1 / 60);
    expect(view.ragdollCenter).toBeNull();
    expect(view.root.position.x).toBe(2);
    expect(view.root.position.z).toBe(5);
  });

  it("lets the death's own blow take over a ragdoll started without it, and nothing else", () => {
    const { unit, scene, view } = setup();
    unit.dead = true;
    // Found dead before the death was handled (an online guest): it crumples on the spot.
    view.startRagdoll(scene, { x: 0, z: 0, up: 0 }, world, { x: 0, z: 0, face: 0 }, true);
    // Another provisional start changes nothing.
    view.startRagdoll(scene, launchFor(60, 1, 0), world, { x: 50, z: 0, face: 0 }, true);
    expect(view.ragdollCenter!.x).toBeLessThan(1);
    for (let i = 0; i < 6; i++) view.update(unit, { x: 0, z: 0, face: 0 }, i / 60, 1 / 60);
    // The real blow lands on the body where it is: it is not put back on its feet where the death was reported.
    view.startRagdoll(scene, launchFor(60, 1, 0), world, { x: -20, z: 0, face: 0 });
    expect(Math.abs(view.ragdollCenter!.x)).toBeLessThan(1);
    for (let i = 0; i < 30; i++) view.update(unit, { x: 0, z: 0, face: 0 }, i / 60, 1 / 60);
    const thrown = view.ragdollCenter!.x;
    expect(thrown).toBeGreaterThan(2);
    // Once the real blow has thrown it, a late provisional start does not take it back.
    view.startRagdoll(scene, { x: 0, z: 0, up: 0 }, world, { x: 0, z: 0, face: 0 }, true);
    expect(view.ragdollCenter!.x).toBe(thrown);
  });

  it("gives a dead champion a ragdoll every frame it lacks one: its own death's if known, else a provisional one", () => {
    const { unit, scene, view } = setup();
    // Alive: nothing.
    view.ensureRagdoll(unit, scene, world, { x: 0, z: 0, face: 0 });
    expect(view.ragdolling).toBe(false);
    // Found dead before the death was handled: crumples where it is drawn, and a blow can still take it over.
    unit.dead = true;
    view.ensureRagdoll(unit, scene, world, { x: 3, z: 1, face: 0 });
    expect(Math.hypot(view.ragdollCenter!.x - 3, view.ragdollCenter!.z - 1)).toBeLessThan(0.3);
    unit.dead = false;
    view.update(unit, { x: 0, z: 0, face: 0 }, 0, 1 / 60);
    // A view rebuilt while its body flew: the death it had is thrown again, from the spot where it happened.
    unit.dead = true;
    view.ensureRagdoll(unit, scene, world, { x: 9, z: 9, face: 0 }, { impulse: launchFor(60, 1, 0), at: { x: -4, z: 0, face: 0 } });
    expect(Math.abs(view.ragdollCenter!.x + 4)).toBeLessThan(0.3);
    for (let i = 0; i < 30; i++) view.update(unit, { x: 9, z: 9, face: 0 }, i / 60, 1 / 60);
    expect(view.ragdollCenter!.x).toBeGreaterThan(-2);
    // That one was not provisional: a late death event does not throw it again.
    const x = view.ragdollCenter!.x;
    view.startRagdoll(scene, launchFor(60, -1, 0), world, { x: 0, z: 0, face: 0 });
    for (let i = 0; i < 20; i++) view.update(unit, { x: 9, z: 9, face: 0 }, 1 + i / 60, 1 / 60);
    expect(view.ragdollCenter!.x).toBeGreaterThanOrEqual(x - 0.05);
  });

  it("gives a placeholder's parts back to the model when the view goes away", () => {
    const { unit, scene, view } = setup();
    const before = scene.children.length;
    unit.dead = true;
    view.startRagdoll(scene, launchFor(10, 1, 0), world, { x: 0, z: 0, face: 0 });
    expect(scene.children.length).toBeGreaterThan(before);
    view.dispose();
    expect(scene.children.length).toBe(before);
  });

  it("carries a slide on with its wind-up's clip only while that clip drives the whole body", () => {
    const playing = (current: string | null, full: boolean) => ({ current, full });
    expect(slideCarriesOn("kickback", true, playing("kickback", true))).toBe(true);
    // Wound up on the move (upper half only): the slide starts it again, legs and all.
    expect(slideCarriesOn("kickback", true, playing("kickback", false))).toBe(false);
    // Another clip replaced it, or none plays any more.
    expect(slideCarriesOn("kickback", true, playing("hit", true))).toBe(false);
    expect(slideCarriesOn("kickback", true, playing(null, false))).toBe(false);
    // Not led into by its own wind-up, or the slide has no clip of its own.
    expect(slideCarriesOn("kickback", false, playing("kickback", true))).toBe(false);
    expect(slideCarriesOn(undefined, true, playing("kickback", true))).toBe(false);
  });
});

describe("an action's clip across snapshots (online, ADR 0051)", () => {
  it("is the same wind-up in a state rebuilt from a snapshot, not a new one", () => {
    const { unit } = setup();
    unit.cast = { slot: "primary", time: 0.3, total: 0.3 };
    const before = actionMark(unit, unit.cast);
    // The next frame's state is a copy (structuredClone of the snapshot, inputs replayed): a tick further on.
    const rebuilt = structuredClone(unit);
    rebuilt.cast!.time -= 1 / 60;
    expect(rebuilt.cast).not.toBe(unit.cast);
    expect(sameAction(before, actionMark(rebuilt, rebuilt.cast))).toBe(true);
    // A correction of a few ticks back is still the same wind-up.
    rebuilt.cast!.time = 0.3 + 3 / 60;
    expect(sameAction(before, actionMark(rebuilt, rebuilt.cast))).toBe(true);
  });

  it("is a new one when the button is pressed again, or another starts", () => {
    const { unit } = setup();
    unit.cast = { slot: "primary", time: 0.02, total: 0.3 };
    const ending = actionMark(unit, unit.cast);
    // The next shot's wind-up, begun before a frame saw the first one end.
    unit.cast = { slot: "primary", time: 0.3, total: 0.3 };
    expect(sameAction(ending, actionMark(unit, unit.cast))).toBe(false);
    unit.cast = { slot: "secondary", time: 0.02, total: 0.3 };
    expect(sameAction(ending, actionMark(unit, unit.cast))).toBe(false);
    expect(sameAction(ending, null)).toBe(false);
    expect(sameAction(null, null)).toBe(true);
  });

  it("keeps a roll one action from its spin to its run, not the other way", () => {
    const { unit } = setup();
    unit.roll = { slot: "mobility", phase: "spin", time: 0.01, vx: 0, vz: 0 };
    const spin = actionMark(unit, unit.roll);
    unit.roll = { slot: "mobility", phase: "go", time: 0.5, vx: 1, vz: 0 };
    const go = actionMark(unit, unit.roll);
    expect(sameAction(spin, go)).toBe(true);
    expect(sameAction(go, spin)).toBe(false);
  });

  it("keeps possession travel through snapshots but separates entry from exit", () => {
    const { unit } = setup();
    unit.possess = { slot: "mobility", phase: "lunge", time: 0.3, total: 0.3, vx: 20, vz: 0 };
    const lunge = actionMark(unit, unit.possess);
    const rebuilt = structuredClone(unit);
    rebuilt.possess!.time -= 1 / 60;
    expect(sameAction(lunge, actionMark(rebuilt, rebuilt.possess))).toBe(true);
    rebuilt.possess = { ...rebuilt.possess!, phase: "out", time: 0.2, total: 0.2 };
    expect(sameAction(lunge, actionMark(rebuilt, rebuilt.possess))).toBe(false);
    expect(actionMark(rebuilt, rebuilt.possess)).toMatchObject({ field: "possess", phase: "out" });
  });

  it("marks a melt and a counter stance as their own actions", () => {
    const { unit } = setup();
    unit.melt = { slot: "mobility", time: 1.2 };
    const melt = actionMark(unit, unit.melt);
    expect(melt?.field).toBe("melt");
    unit.melt = { slot: "mobility", time: 1.2 - 1 / 60 };
    expect(sameAction(melt, actionMark(unit, unit.melt))).toBe(true);
    unit.melt = null;
    unit.status.counter = { time: 1, total: 1, amount: 0, fading: false, source: -1, slot: "q", tick: 0 };
    const counter = actionMark(unit, unit.status.counter);
    expect(counter).toMatchObject({ field: "counter", slot: "q" });
    expect(sameAction(melt, counter)).toBe(false);
  });
});
