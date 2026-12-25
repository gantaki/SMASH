import * as THREE from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getChampion, standard, type ChampionId } from "@smash/content";
import { createMatch } from "@smash/sim";
import { Particles } from "./Particles.ts";
import { CompanionView } from "./Units.ts";
import { release } from "./gfx.ts";

function summon(id: ChampionId) {
  const state = createMatch({
    mode: "duel", arena: "classic", seed: 6,
    players: [{ champion: id, controller: "human" }, { champion: "pyra", controller: "human" }],
  });
  const pet = state.units.find(u => u.kind === "companion")!;
  if (pet.kind !== "companion") throw new Error(id);
  pet.dead = false;
  const def = getChampion(id).companion!;
  const particles = new Particles();
  const view = new CompanionView(pet, true, def.flying, particles, def.id);
  const pose = { x: 0, z: 0, face: 0 };
  return { pet, view, pose, dispose() {
    view.dispose();
    release(view.root);
    particles.dispose();
  } };
}

beforeEach(() => {
  vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
});
afterEach(() => vi.restoreAllMocks());

it.each(["haul", "grakk", "fold", "tally", "quill", "gochu"] as const)("%s welds its moving parts and samples one atlas", id => {
  const { view, dispose } = summon(id);
  const mats = new Set<THREE.MeshToonMaterial>();
  let count = 0, triangles = 0;
  view.root.traverse(o => {
    if (!(o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial)) return;
    mats.add(o.material);
    count++;
    const uv = o.geometry.getAttribute("uv");
    triangles += uv.count / 3;
    for (let i = 0; i < uv.count; i += 3) {
      // Wrapping to a neighbouring square shows a different object's drawing.
      for (const axis of [0, 1]) {
        const cell = (j: number) => Math.floor(4 * uv.getComponent(i + j, axis));
        if (cell(0) < 0 || cell(0) > 3 || cell(1) !== cell(0) || cell(2) !== cell(0)) throw new Error("Atlas seam: " + id);
      }
    }
  });
  expect(mats.size).toBe(1);
  expect([...mats][0]!.map).toBeInstanceOf(THREE.Texture);
  expect(count).toBeLessThanOrEqual(7);
  expect(triangles).toBeLessThan(6000);
  dispose();
});

it("keeps the anchor chain on the floor and tucks the Hoglet's head and legs away on a roll", () => {
  for (const id of ["haul", "quill"] as const) {
    const { view, pet, pose, dispose } = summon(id);
    const movable = id === "haul" ? ["loose-chain"] : ["snout", "paw-0", "paw-3"];
    for (const rolling of [true, false]) {
      pet.mode = rolling ? "roll" : id === "haul" ? "cover" : "go";
      pet.modeTime = 0;
      pet.vx = rolling ? 6 : 0;
      view.update(pet, pose, 0.5, 0.2);
      for (const name of movable) expect(view.root.getObjectByName(name)!.visible).toBe(!rolling);
    }
    dispose();
  }
});

it("shows the full guard radius only after the standard lands", () => {
  const { pet, view, pose, dispose } = summon("grakk");
  if (standard.command.kind !== "post") throw new Error("Standard no longer plants");
  const radius = standard.command.aura!.radius;
  const guard = view.root.children.find(o => o.scale.x === radius)!;
  for (const mode of ["go", "cover"] as const) {
    pet.mode = mode;
    view.update(pet, pose, 1, 1 / 60);
    expect(guard.visible).toBe(mode === "cover");
  }
  dispose();
});
