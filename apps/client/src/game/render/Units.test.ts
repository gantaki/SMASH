import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { championOfTeam, createMatch } from "@smash/sim";
import { Particles } from "./Particles.ts";
import { launchFor, type RagdollWorld } from "./Ragdoll.ts";
import { ChampionView } from "./Units.ts";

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

  it("spins the body through a channel and turns it on to face ahead again when the channel ends", () => {
    const { unit, view } = setup();
    const body = view.root.children[0]!;
    const face = 0.7;
    const dt = 1 / 60;
    unit.channel = { slot: "ultimate", time: 1, tick: 0 };
    for (let i = 0; i < 40; i++) view.update(unit, { x: 0, z: 0, face }, i * dt, dt);
    const turned = body.rotation.y - face;
    expect(turned).toBeGreaterThan(1);
    unit.channel = null;
    let last = body.rotation.y;
    for (let i = 0; i < 120; i++) {
      view.update(unit, { x: 0, z: 0, face }, 1 + i * dt, dt);
      // It never turns back against the spin (reaching the whole turn puts the angle back to the facing itself).
      if (body.rotation.y !== face) expect(body.rotation.y).toBeGreaterThanOrEqual(last - 1e-9);
      last = body.rotation.y;
    }
    expect(body.rotation.y).toBe(face);
  });
});
