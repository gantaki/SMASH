import * as THREE from "three";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ARENA_IDS, arena, arenas } from "@smash/content";
import { createMatch } from "@smash/sim";
import { ARENA_LOOKS, arenaTexture } from "../arenaLook.ts";
import { Scenery } from "./Scenery.ts";
import { ThunderCourt } from "./ThunderCourt.ts";
import { ZONE, isZoned } from "../zone.ts";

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

it.each(ARENA_IDS)("leaves nothing of the %s scenery standing in sudden death's void", (id) => {
  const scene = new Scenery(ARENA_LOOKS[id].scene, arenas[id].shape ?? { kind: "circle", radius: arena.radius }, false);
  scene.group.updateMatrixWorld(true);
  const left: string[] = [];
  scene.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.ShaderMaterial;
    // The patch cuts it, or its own shader reads the void's radius (particles), or it is the sky behind everything.
    if (isZoned(m) || Object.values(m.uniforms ?? {}).includes(ZONE.uVoidR) || m.uniforms?.sky) return;
    // The void's floor is drawn over what lies under the arena's.
    if (new THREE.Box3().setFromObject(o).max.y <= 0) return;
    left.push(`${o.parent?.name}: ${Object.keys(m.uniforms ?? {}).join()}`);
  });
  expect(left).toEqual([]);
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

it.each(["thunder", "forge"] as const)("keeps the %s lower world in one batch below the fight", (id) => {
  const shape = arenas[id].shape!;
  const scene = new Scenery(id, shape, true);
  const world = scene.group.getObjectByName("LowerWorld")!;
  expect(world.children).toHaveLength(1);
  const mesh = world.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  expect(mesh.castShadow).toBe(false);
  const bounds = new THREE.Box3().setFromObject(world);
  expect(bounds.max.y).toBeLessThan(0);
  expect(bounds.min.y).toBeLessThan(-15);
  const sky = scene.group.children.find((o): o is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> =>
    o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial && !!o.material.uniforms.sky)!;
  expect(mesh.material.uniforms.mist!.value).toBe(sky.material.uniforms.mist!.value);
  scene.update(10, null);
  expect(mesh.material.uniforms.time!.value).toBe(0);
});

it("aligns the Thunder Court gates and stairs with just the two spawn sides", () => {
  const { shape, spawns } = arenas.thunder;
  if (shape?.kind !== "polygon" || spawns?.length !== 2) throw new Error("Expected a polygonal court with two spawns");
  const state = createMatch({
    seed: 5, mode: "duel", arena: "thunder",
    players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }],
  });
  const court = new ThunderCourt(state, false);
  const roofs = court.group.children.filter(o => o instanceof THREE.Mesh
    && o.material instanceof THREE.MeshToonMaterial && o.material.map === arenaTexture("roof-tiles"));
  const scene = new Scenery("thunder", shape, false);
  const lower = scene.group.getObjectByName("LowerWorld")!.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const maps = lower.material.uniforms;
  expect(maps.horizon!.value).toBe(arenaTexture("thunder-sky"));
  expect(maps.surfaceMap!.value).toBe(arenaTexture("roof-tiles"));
  expect(maps.wallMap!.value).toBe(arenaTexture("masonry"));
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  for (let i = 0; i < shape.sides; i++) {
    const angle = 2 * Math.PI * i / shape.sides;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const spawnSide = spawns.some(({ x, z }) => x * dx + z * dz > .999 * Math.hypot(x, z));
    const rim = shape.apothem + .5;
    ray.ray.origin.set(rim * dx, 5, rim * dz);
    expect(ray.intersectObjects(roofs).length > 0).toBe(spawnSide);
    let previous = 0;
    for (const distance of [2.3, 5.3, 8.3]) {
      const r = shape.apothem + distance;
      ray.ray.origin.set(r * dx, 1, r * dz);
      const hits = ray.intersectObject(lower);
      if (!spawnSide) {
        expect(hits.some(hit => hit.point.y > -6)).toBe(false);
        continue;
      }
      const height = hits[0]!.point.y;
      expect(height).toBeLessThan(previous);
      expect(height).toBeGreaterThan(-6);
      previous = height;
    }
  }
});

it.each(["classic", "frost", "press", "quay"] as const)("blends the %s lower level into its own horizon in one draw", (id) => {
  const shape = arenas[id].shape ?? {kind: "circle", radius: arena.radius};
  const scene = new Scenery(id, shape, false);
  const lower = scene.group.getObjectByName("Outskirts")!;
  expect(lower.children).toHaveLength(1);
  const mesh = lower.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  expect(mesh.castShadow).toBe(false);
  const { uniforms } = mesh.material;
  const sky = scene.group.children.find((o): o is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> =>
    o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial && !!o.material.uniforms.sky)!;
  expect(uniforms.horizon!.value).toBe(sky.material.uniforms.sky!.value);
  expect(uniforms.mist!.value).toBe(sky.material.uniforms.mist!.value);
  expect(uniforms.time).toBe(sky.material.uniforms.time);
  const pos = mesh.geometry.getAttribute("position");
  const r = shape.kind === "polygon" ? shape.apothem : shape.kind === "circle" ? shape.radius : 0;
  let clearance = Infinity;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < 0) continue;
    const x = Math.abs(pos.getX(i)), z = Math.abs(pos.getZ(i));
    const distance = shape.kind === "rect" ? Math.max(x-shape.halfWidth,z-shape.halfDepth)
      : shape.kind === "polygon" ? Math.max(x,z,(x+z)*Math.SQRT1_2)-r : Math.hypot(x,z)-r;
    clearance = Math.min(clearance, distance);
  }
  expect(clearance).toBeGreaterThan(0);
});

it("drives the Press pistons from wall travel, respecting reduced motion", () => {
  const shape = arenas.press.shape!;
  if (shape.kind !== "rect") throw new Error("The Press needs a rectangle");
  for (const reduced of [true, false]) {
    const scene = new Scenery("press", shape, reduced);
    const mesh = scene.group.getObjectByName("Outskirts")!.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const travel = mesh.material.uniforms.travel!;
    scene.update(3, { half: shape.halfWidth-3, step: 1, target: 9, warn: 0, struck: [] });
    expect(travel.value).toBeCloseTo(reduced ? 0 : 1.44);
    scene.update(4, null);
    expect(travel.value).toBe(0);
  }
});
