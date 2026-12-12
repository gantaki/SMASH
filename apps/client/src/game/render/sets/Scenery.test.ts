import * as THREE from "three";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ARENA_IDS, arena, arenas } from "@smash/content";
import { ARENA_LOOKS, arenaTexture } from "../arenaLook.ts";
import { Scenery } from "./Scenery.ts";

beforeAll(() => {
  vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
});
afterAll(() => { vi.restoreAllMocks(); });

it.each(ARENA_IDS)("builds %s scenery once, with a shared clock for the panorama and moving details", (id) => {
  const scene = new Scenery(ARENA_LOOKS[id].scene, arenas[id].shape ?? { kind: "circle", radius: arena.radius }, false);
  const geometry: THREE.BufferGeometry[] = [];
  const shaders: THREE.ShaderMaterial[] = [];
  scene.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    geometry.push(o.geometry);
    if (o.material instanceof THREE.ShaderMaterial) shaders.push(o.material);
  });
  const sky = shaders.find((m) => m.uniforms.sky)!;
  expect(sky.uniforms.mist?.value).toBeInstanceOf(THREE.DataTexture);
  scene.update(2.5, null);
  for (const m of shaders) {
    expect(m.uniforms.time?.value).toBe(2.5);
    if (m.uniforms.sky) expect(m.uniforms.mist?.value).toBe(sky.uniforms.mist?.value);
  }
  let i = 0;
  scene.group.traverse((o) => {
    if (o instanceof THREE.Mesh) expect(o.geometry).toBe(geometry[i++]);
  });
  expect(i).toBe(geometry.length);
});

it.each(["press", "quay"] as const)("batches the %s wheels and holds them still for reduced motion", (id) => {
  for (const reduced of [true, false]) {
    const scene = new Scenery(id, arenas[id].shape ?? { kind: "circle", radius: arena.radius }, reduced);
    const batches = scene.group.children.filter((o): o is THREE.InstancedMesh =>
      o instanceof THREE.InstancedMesh && o.material instanceof THREE.MeshToonMaterial);
    const wheels = batches[0]!;
    expect(batches.length).toBeGreaterThan(1);
    expect(wheels.count).toBe(id === "press" ? 4 : 2);
    const before = wheels.instanceMatrix.array.slice();
    scene.update(1, id === "press" ? { half: 11, step: 1, target: 9, warn: 0, struck: [] } : null);
    for (const batch of batches) {
      expect(batch.material).toHaveProperty("map", expect.any(THREE.Texture));
      expect(batch.instanceMatrix.array).toEqual(wheels.instanceMatrix.array);
    }
    if (reduced) expect(wheels.instanceMatrix.array).toEqual(before);
    else expect(wheels.instanceMatrix.array).not.toEqual(before);
  }
});

it.each(["classic", "frost", "quay"] as const)("projects the %s surroundings below the arena, with textured props", (id) => {
  const scene = new Scenery(id, arenas[id].shape ?? { kind: "circle", radius: arena.radius }, false);
  const terrain = scene.group.children.find((o): o is THREE.Mesh =>
    o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial && !!o.material.uniforms.sky)!;
  const flat = new THREE.Box3().setFromObject(terrain);
  expect(flat.max.y).toBeLessThan(0);
  expect(flat.min.y).toBeCloseTo(flat.max.y);
  expect(flat.max.x).toBeGreaterThan(60);
  expect(flat.max.z).toBeGreaterThan(60);
  const surfaces = new Set<THREE.Texture>();
  scene.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial && o.material.map) {
      surfaces.add(o.material.map);
    }
  });
  const main = { classic: "roses", frost: "glacial-ice", quay: "oak" } as const;
  expect(surfaces.has(arenaTexture(main[id]))).toBe(true);
});

it.each(["classic", "thunder", "forge", "press", "quay"] as const)("toggles %s scenery particles live in lightweight mode", (id) => {
  const scene = new Scenery(id, arenas[id].shape ?? { kind: "circle", radius: arena.radius }, false);
  function visible() {
    let particles = 0, surfaces = 0;
    scene.group.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.material instanceof THREE.ShaderMaterial && o.material.transparent) particles++;
      else surfaces++;
    });
    return { particles, surfaces };
  }
  const full = visible();
  expect(full.particles).toBeGreaterThan(0);
  scene.update(1, null, true);
  expect(visible()).toEqual({ particles: 0, surfaces: full.surfaces });
  scene.update(2, null, false);
  expect(visible()).toEqual(full);
});
