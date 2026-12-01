import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { championOfTeam, createMatch } from "@smash/sim";
import { Particles } from "./Particles.ts";
import { launchFor, type RagdollWorld } from "./Ragdoll.ts";
import { ChampionView, slideCarriesOn } from "./Units.ts";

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
    // …but it died somewhere else (a skipped kill cam replay handles the death without drawing the ticks before it).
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
    // Another provisional start changes nothing; the real blow throws the body.
    view.startRagdoll(scene, launchFor(60, 1, 0), world, { x: 50, z: 0, face: 0 }, true);
    expect(view.ragdollCenter!.x).toBeLessThan(1);
    view.startRagdoll(scene, launchFor(60, 1, 0), world, { x: 0, z: 0, face: 0 });
    for (let i = 0; i < 30; i++) view.update(unit, { x: 0, z: 0, face: 0 }, i / 60, 1 / 60);
    const thrown = view.ragdollCenter!.x;
    expect(thrown).toBeGreaterThan(2);
    // Once the real blow has thrown it, a late provisional start does not take it back.
    view.startRagdoll(scene, { x: 0, z: 0, up: 0 }, world, { x: 0, z: 0, face: 0 }, true);
    expect(view.ragdollCenter!.x).toBe(thrown);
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
