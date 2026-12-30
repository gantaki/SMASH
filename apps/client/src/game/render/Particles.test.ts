import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { Particles } from "./Particles.ts";
import { Kit } from "./vfx/kit.ts";
import { ARENA_LOOKS } from "./arenaLook.ts";
import { bumpBurst, impactSurface, projectileDebris, shockwave, slamBurst } from "./vfx/impacts.ts";

const white: [number, number, number] = [1, 1, 1];

describe("particle pool", () => {
  it("curves around the emission point without changing range, height or the next burst", () => {
    const p = new Particles();
    const pos = p.points.geometry.getAttribute("position");
    const opts = { spd: 4, dx: 1, dz: 0, cone: 0, life: 1, grav: 4, col: white };
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      p.emit(8, 2, -3, { ...opts, swirl: 0.55 });
      p.emit(8, 2, -3, opts);
      p.update(0.3);
      const dx = pos.getX(0) - 8, dz = pos.getZ(0) + 3;
      expect(dz).toBeGreaterThan(0);
      expect(Math.atan2(dz, dx)).toBeLessThan(0.55);
      expect(Math.hypot(dx, dz)).toBeCloseTo(pos.getX(1) - 8);
      expect(pos.getY(0)).toBe(pos.getY(1));
      p.clear();
      p.emit(8, 2, -3, opts);
      p.update(0.3);
      expect(pos.getZ(0)).toBe(-3);
    } finally {
      random.mockRestore();
      p.dispose();
    }
  });

  it("moves survivors into holes and uploads the live prefix even after several updates without a draw", () => {
    const p = new Particles();
    const geo = p.points.geometry;
    expect(geo.drawRange.count).toBe(0);
    p.emit(0, 2, 0, { n: 3, life: 0.01, col: white });
    p.emit(7, 2, 0, { n: 2, life: 2, col: white });
    p.update(0);
    expect(geo.drawRange.count).toBe(5);
    p.update(0.1);
    expect(geo.drawRange.count).toBe(2);
    for (const a of Object.values(geo.attributes)) {
      expect((a as THREE.BufferAttribute).updateRanges).toEqual([{ start: 0, count: 2 * a.itemSize }]);
    }
    expect(geo.getAttribute("position").getX(0)).toBe(7);
    expect(geo.getAttribute("position").getX(1)).toBe(7);
    p.update(3);
    expect(geo.drawRange.count).toBe(0);
    p.dispose();
  });

  it("keeps new hits when full and starts a fresh round with no stale particles", () => {
    const p = new Particles();
    const geo = p.points.geometry;
    const capacity = geo.getAttribute("position").count;
    p.emit(0, 1, 0, { n: capacity, col: white });
    p.emit(9, 1, 0, { col: white });
    p.update(0);
    expect(p.crowded).toBe(true);
    expect(geo.drawRange.count).toBe(capacity);
    expect(geo.getAttribute("position").getX(0)).toBe(9);
    p.clear();
    expect(p.crowded).toBe(false);
    expect(geo.drawRange.count).toBe(0);
    p.emit(3, 1, 0, { col: white });
    p.update(0);
    expect(geo.drawRange.count).toBe(1);
    expect(geo.getAttribute("position").getX(0)).toBe(3);
    p.dispose();
  });

  it.each([[true, 0.26], [false, 0.19]] as const)(
    "expands a single shockwave towards the victim and clears it on time (hard=%s)",
    (hard, duration) => {
      const p = new Particles();
      const kit = new Kit(p);
      shockwave(kit, 3, -1, -0.5, 0, 0xffae52, hard);
      const wave = kit.group.children[0]!;
      expect(kit.group.children).toHaveLength(1);
      expect(wave.rotation.y).toBeCloseTo(-Math.PI / 2);
      const start = wave.scale.x;
      const height = wave.position.y;
      kit.update(duration / 2, duration / 2);
      const middle = wave.scale.x;
      expect(wave.position.y).toBeLessThan(height);
      kit.update(duration / 2, duration);
      expect(middle - start).toBeGreaterThan(wave.scale.x - middle);
      expect(wave.scale.x).toBeGreaterThan(middle);
      expect(kit.group.children).toHaveLength(0);
      p.dispose();
    },
  );

  it("sends the bump back from the wood even with flashes suppressed", () => {
    const p = new Particles();
    const kit = new Kit(p);
    bumpBurst(kit, 0, 0, 0, 1, false);
    p.update(0.15);
    expect(kit.group.children).toHaveLength(0);
    expect(p.points.geometry.drawRange.count).toBe(16);
    const pos = p.points.geometry.getAttribute("position");
    for (let i = 0; i < 16; i++) expect(pos.getZ(i)).toBeGreaterThan(0);
    p.dispose();
  });

  it("spends the same 30 points on a directional slam with flashes suppressed", () => {
    const p = new Particles();
    const kit = new Kit(p);
    const iron = impactSurface(ARENA_LOOKS.press, "concrete");
    expect(iron).toBe(impactSurface(ARENA_LOOKS.forge, "rim"));
    expect(iron).not.toBe(impactSurface(ARENA_LOOKS.frost, "concrete"));
    expect(impactSurface(ARENA_LOOKS.frost, "wall")).toBe(impactSurface(ARENA_LOOKS.classic, "stone"));
    slamBurst(kit, 0, 0, -1, 0, iron, false);
    p.update(0.1);
    expect(kit.group.children).toHaveLength(0);
    expect(p.points.geometry.drawRange.count).toBe(30);
    const pos = p.points.geometry.getAttribute("position");
    for (let i = 0; i < 30; i++) expect(pos.getX(i)).toBeLessThan(0);
    p.dispose();
  });
});

it("attenuates local debris during overlap without hiding a distant fight or priority sparks", () => {
  const p = new Particles();
  const alpha = p.points.geometry.getAttribute("alpha");
  p.emit(0, 1, 0, { col: white, life: 2 });
  p.emit(0, 1, 0, { col: white, life: 2, signal: true });
  p.emit(17, 1, 0, { col: white, life: 2 });
  p.contact(0, 0, true);
  p.update(0);
  expect(alpha.getX(0)).toBe(1);
  p.contact(1, 0, false);
  p.contact(17, 0, false);
  p.update(0);
  expect(alpha.getX(0)).toBeLessThan(0.7);
  expect(alpha.getX(1)).toBe(1);
  expect(alpha.getX(2)).toBe(1);
  p.update(0.34);
  expect(alpha.getX(0)).toBe(1);
  p.dispose();
});

it("throws a chip through wood on pierce and back from iron on stop", () => {
  const emit = vi.fn<Particles["emit"]>();
  const flight = { dx: 1, dz: 0 };
  for (const surface of ["wood", "stake", "wall", "stone", "hedge", "rim"] as const) {
    projectileDebris({ emit }, ARENA_LOOKS.classic, 0, 0, surface, flight, surface === "wood", false);
  }
  const hits = emit.mock.calls.filter(([, y]) => y > 1).map(([, , , options]) => options);
  expect(hits[0]!.dx).toBe(1);
  expect(hits[1]!.dx).toBe(-1);
  expect(hits[1]!.spd).toBeGreaterThan(hits[0]!.spd!);
  expect(hits[2]!.vy).toBeGreaterThan(hits[3]!.vy!);
  expect(hits[4]!.col).not.toEqual(hits[5]!.col);
});
