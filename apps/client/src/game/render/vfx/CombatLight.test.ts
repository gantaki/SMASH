import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { exBaseOf, playableChampions } from "@smash/content";
import type { SimEvent } from "@smash/sim";
import { Particles } from "../Particles.ts";
import { CombatLight, combatLook } from "./CombatLight.ts";
import { Kit } from "./kit.ts";

const hit: Extract<SimEvent, { t: "damage" }> = {
  t: "damage", source: 1, target: 2, targetKind: "champion", x: 2, z: 4,
  amount: 10, reduced: 0, absorbed: 0, dot: false, fromX: -1, fromZ: 4,
};
const direction = { dx: 1, dz: 0 };

function scene(reduced = false) {
  const p = new Particles();
  const kit = new Kit(p);
  const cues = new CombatLight(kit, reduced);
  const count = () => {
    p.update(0);
    return p.points.geometry.drawRange.count;
  };
  return { p, kit, cues, count };
}

describe("champion combat light", () => {
  it.each(playableChampions)("covers $name including the EX version and releases every cue", (champion) => {
    const look = combatLook(champion.id)!;
    expect(look).toBeDefined();
    const base = Object.values(champion.abilities).find((a) => a?.ex)!;
    expect(exBaseOf(base.ex!.id)).toBe(base);
    const { kit, p, cues, count } = scene();
    cues.power(0, 0, 0, look);
    expect(count()).toBe(2 * look.rays);
    cues.hit(hit, 0.6, direction, look);
    cues.hit({ ...hit, amount: 0, absorbed: 10 }, 0.6, direction, look);
    expect(kit.group.children).toHaveLength(3);
    cues.heal(2, 2, 4, 10);
    expect(count()).toBe(2 * look.rays + 14 + 12);
    const before = count();
    cues.spray(2, 4, 0, look, true);
    expect(count() - before).toBeLessThan(80);
    expect(count() - before).toBeGreaterThan(12);
    kit.update(2, 2);
    p.update(2);
    expect(kit.group.children).toHaveLength(0);
    expect(count()).toBe(0);
    p.dispose();
  });

  it("uses the incoming side and coalesces volleys, separately for shields and health", () => {
    const { kit, p, cues, count } = scene();
    const look = combatLook("lune");
    for (let i = 0; i < 8; i++) cues.hit(hit, 0.75, direction, look);
    expect(count()).toBe(7);
    const flash = kit.group.children[0]!;
    expect(flash.position.x).toBe(1.25);
    cues.hit({ ...hit, absorbed: 3 }, 0.75, direction, look);
    const ripple = kit.group.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(ripple.position.x).toBe(2);
    expect(ripple.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(ripple.material.uniforms.uShield!.value).toBe(1);
    kit.update(0.15, 0.15);
    expect(flash.parent).toBeNull();
    cues.hit(hit, 0.75, direction, look);
    expect(kit.group.children).toHaveLength(2);
    kit.clear();
    p.dispose();
  });

  it("skips ticks, directionless damage, bubbles, companions and zero recovery", () => {
    const { kit, p, cues, count } = scene();
    cues.hit({ ...hit, dot: true }, 0.7, direction);
    cues.hit(hit, 0.7, null);
    cues.hit({ ...hit, amount: 0, absorbed: 2, bubbleAbsorbed: 2 }, 0.7, direction);
    cues.hit({ ...hit, targetKind: "companion" }, 0.7, direction);
    cues.heal(2, 0, 0, 0);
    expect(count()).toBe(0);
    expect(kit.group.children).toHaveLength(0);
    p.dispose();
  });

  it("limits repeated heals per target and forgets limits between rounds", () => {
    const { p, cues, count } = scene();
    for (const id of [1, 1, 2]) cues.heal(id, 0, 0, 2);
    expect(count()).toBe(12);
    cues.clear();
    cues.heal(1, 0, 0, 2);
    expect(count()).toBe(18);
    p.dispose();
  });

  it("avoids extra meshes when motion is reduced or the pool is crowded", () => {
    for (const reduced of [true, false]) {
      const { kit, p, cues, count } = scene(reduced);
      const look = combatLook("fold")!;
      if (!reduced) p.emit(0, 0, 0, { n: 2500, col: look.hot });
      const before = count();
      cues.hit(hit, 0.7, direction, look);
      cues.heal(2, 0, 0, 10);
      cues.power(0, 0, 0, look);
      expect(count() - before).toBe(13);
      expect(kit.group.children).toHaveLength(0);
      p.dispose();
    }
  });
});

it("lets stronger hits through a volley and clears their light before the body recovers", () => {
  const { kit, p, cues, count } = scene();
  const look = combatLook("pyra");
  cues.hit({ ...hit, abilityId: "pyra.fireBolt" }, 0.6, direction, look);
  cues.hit({ ...hit, abilityId: "pyra.fireball" }, 0.6, direction, look);
  cues.hit({ ...hit, impactId: "pyra.meteor" }, 0.6, { dx: 0, dz: 0 }, look);
  cues.hit({ ...hit, abilityId: "pyra.fireball" }, 0.6, direction, look);
  expect(count()).toBe(7 + 11 + 16);
  kit.update(0.01, 0.01);
  const flashes = kit.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  expect(flashes.map(m => m.material.uniforms.uLevel!.value)).toEqual([1, 2, 3]);
  expect(flashes[0]!.scale.x).toBeLessThan(flashes[1]!.scale.x);
  expect(flashes[1]!.scale.x).toBeLessThan(flashes[2]!.scale.x);
  expect(flashes[2]!.material.uniforms.uRadial!.value).toBe(1);
  expect(flashes[2]!.position.x).toBe(hit.x);
  kit.update(0.12, 0.13);
  expect(kit.group.children).toHaveLength(2);
  kit.update(0.08, 0.21);
  expect(kit.group.children).toHaveLength(1);
  kit.update(0.1, 0.31);
  expect(kit.group.children).toHaveLength(0);
  p.dispose();
});

describe("overlap and defence", () => {
  it("keeps a nearby EX contact when crowded and respects reduced motion", () => {
    for (const reduced of [false, true]) {
      const { kit, p, cues } = scene(reduced);
      p.emit(0, 0, 0, { n: 2400, col: [1, 1, 1] });
      cues.hit({ ...hit, abilityId: "grakk.axeThrow.ex" }, .6, direction, combatLook("grakk"), "heavy", true);
      expect(kit.group.children).toHaveLength(reduced ? 0 : 1);
      const mesh = kit.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      if (!reduced) expect(mesh.material.uniforms.uEX!.value).toBe(1);
      kit.clear();
      p.dispose();
    }
  });

  it("splits the shield arc only on a leak, retaining the damage cue on a heavy hit", () => {
    const { kit, p, cues } = scene();
    cues.hit({ ...hit, absorbed: 12, amount: 0 }, 0.7, direction);
    cues.hit({ ...hit, target: 3, absorbed: 5, amount: 20 }, 0.7, direction);
    const flashes = kit.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
    expect(flashes.map(m => m.material.uniforms.uLeak!.value)).toEqual([0, 1, 0]);
    expect(flashes.map(m => m.material.uniforms.uLevel!.value)).toEqual([0, 0, 2]);
    kit.clear();
    p.dispose();
  });

  it("coalesces cleansing several debuffs with a haste, and lets a rescue through a regen tick", () => {
    const { kit, p, cues } = scene();
    cues.support("cleanse", 1, 0, 0);
    cues.support("cleanse", 1, 0, 0);
    cues.support("buff", 1, 0, 0);
    cues.support("buff", 2, 0, 0);
    cues.heal(1, 0, 0, 1);
    cues.heal(1, 0, 0, 12, true);
    cues.heal(2, 0, 0, 12);
    cues.counter(3, 1, 0.6);
    cues.shieldBreak(0, 0);
    const list = kit.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
    expect(list.map(m => m.material.uniforms.uForm!.value)).toEqual([3, 6, 5, 4, 2, 1]);
    kit.update(1, 1);
    p.update(1);
    expect(list).toHaveLength(0);
    cues.clear();
    cues.support("buff", 1, 0, 0);
    expect(list).toHaveLength(1);
    kit.clear();
    p.dispose();
  });
});
