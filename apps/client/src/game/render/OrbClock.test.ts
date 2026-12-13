import { afterEach, describe, expect, it, vi } from "vitest";
import { arena, ARENA_IDS, arenas } from "@smash/content";
import { championOfTeam, createMatch, type MatchState } from "@smash/sim";
import { clockRadius, orbTiming } from "./OrbClock.ts";
import { OrbGlow, orbBurst } from "./OrbGlow.ts";
import { Particles } from "./Particles.ts";
import { seedRandom } from "./testRandom.ts";
import { Kit } from "./vfx/kit.ts";

function fight(): MatchState {
  const state = createMatch({
    mode: "duel", seed: 5, arena: "classic",
    players: [{ champion: "gulp", controller: "human" }, { champion: "grakk", controller: "human" }],
  });
  state.phase = "fight";
  return state;
}

describe("the dais and the orb", () => {
  afterEach(() => vi.restoreAllMocks());

  it("follows each arena's capture radius and leaves the lab bare", () => {
    const state = fight();
    for (const id of ARENA_IDS) {
      state.config.arena = id;
      expect(clockRadius(state)).toBe(arenas[id].orbDais);
    }
    const lab = createMatch({ ...state.config, mode: "training", lab: true });
    expect(clockRadius(lab)).toBeNull();
  });

  it("uses the two waits and recovers the right pulse on a replay seek", () => {
    const s = fight();
    s.roundTime = arena.orb.spawnAt / 2;
    expect(orbTiming(s)).toMatchObject({ progress: 0.5, warning: 0, spawn: 0, afterglow: 0 });
    s.roundTime = arena.orb.spawnAt - 1;
    expect(orbTiming(s).warning).toBeGreaterThan(0);
    s.orb.alive = true;
    s.roundTime = arena.orb.spawnAt + 2;
    expect(orbTiming(s)).toMatchObject({ progress: 1, spawn: 0, warning: 0 });
    s.roundTime = arena.orb.spawnAt + 0.1;
    expect(orbTiming(s).spawn).toBeGreaterThan(0);
    s.orb.alive = false;
    s.orb.nextAt = s.roundTime + arena.orb.respawnDelay;
    expect(orbTiming(s)).toMatchObject({ progress: 0, afterglow: 1, spawn: 0 });
    s.roundTime += arena.orb.respawnDelay / 2;
    expect(orbTiming(s)).toMatchObject({ progress: 0.5, afterglow: 0, spawn: 0 });
  });

  it("fades the spokes into spawn and the runes out at any break position", () => {
    const s = fight();
    s.roundTime = s.orb.nextAt;
    expect(orbTiming(s).warning).toBe(1);
    s.orb.alive = true;
    expect(orbTiming(s).warning).toBe(1);
    s.roundTime += 0.11;
    expect(orbTiming(s).warning).toBeCloseTo(0.5);

    s.orb.alive = false;
    s.orb.nextAt = s.roundTime + arena.orb.respawnDelay;
    s.roundTime += 0.225;
    const fading = orbTiming(s);
    expect(fading.afterglow).toBeCloseTo(0.5);
    expect(fading.progress).toBeGreaterThan(0);
    s.orb.x = clockRadius(s)! + 3;
    expect(orbTiming(s)).toEqual(fading);
    s.roundTime += 0.3;
    expect(orbTiming(s).afterglow).toBe(0);
  });

  it("keeps all runes lit through Big Gulp without restarting the clock on release", () => {
    const s = fight();
    s.roundTime = arena.orb.spawnAt + 3;
    const holder = championOfTeam(s, 0);
    holder.mouth = {
      time: 1, total: 2,
      content: { kind: "gulp", slot: "ultimate", units: [], obstacles: [], orb: true, tick: 0, hurt: 0 },
    };
    expect(orbTiming(s)).toMatchObject({ full: true, progress: 1, warning: 0, spawn: 0, afterglow: 0 });
    holder.mouth = null;
    s.orb.alive = true;
    expect(orbTiming(s).spawn).toBe(0);
  });

  it.each([false, true])("breaks into blue sparks off the dais without a floor mark (reduced %s)", (reduced) => {
    seedRandom(7);
    const particles = new Particles();
    const kit = new Kit(particles);
    orbBurst(kit, 8, -3, reduced);
    for (const effect of kit.group.children) {
      expect(effect.position.x).toBe(8);
      expect(effect.position.y).toBeGreaterThan(1);
      expect(effect.position.z).toBe(-3);
    }
    expect(kit.group.children).toHaveLength(reduced ? 0 : 1);
    kit.update(0.12, 0.12);
    expect(kit.group.children).toHaveLength(reduced ? 0 : 1);
    kit.update(0.21, 0.33);
    expect(kit.group.children).toHaveLength(0);
    particles.update(0);
    const geo = particles.points.geometry;
    const colors = geo.getAttribute("pcolor");
    expect(geo.drawRange.count).toBeGreaterThan(0);
    for (let i = 0; i < geo.drawRange.count; i++) {
      expect(colors.getZ(i)).toBeGreaterThan(colors.getX(i));
      expect(colors.getZ(i)).toBeGreaterThan(colors.getY(i));
    }
    if (!reduced) {
      const indices = Array.from({ length: geo.drawRange.count }, (_, i) => i);
      const reds = indices.map(i => colors.getX(i));
      expect(new Set(reds).size).toBeGreaterThan(3);
      expect(Math.max(...reds)).toBeGreaterThan(0.8);
      const sizes = indices.map(i => geo.getAttribute("size").getX(i));
      expect(Math.min(...sizes)).toBeLessThan(0.2);
      expect(Math.max(...sizes)).toBeGreaterThan(0.4);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(Math.fround(0.46));
    }

    // Once the fans have gone, only the fine falling sparks should remain.
    for (let i = 0; i < 36; i++) particles.update(1 / 60);
    expect(geo.drawRange.count > 0).toBe(!reduced);
    for (let i = 0; i < geo.drawRange.count; i++) {
      expect(geo.getAttribute("position").getY(i)).toBeLessThan(1.5);
      expect(geo.getAttribute("size").getX(i)).toBeLessThan(0.2);
    }
    particles.update(0.5);
    expect(geo.drawRange.count).toBe(0);
    particles.dispose();
  });

  it("clears a ram when the crystal disappears and suppresses the wake and shock in reduced motion", () => {
    const { orb } = fight();
    Object.assign(orb, { alive: true, hp: orb.maxHp, vx: 20 });
    for (const reduced of [false, true]) {
      const glow = new OrbGlow(reduced);
      const u = glow.mesh.material.uniforms;
      glow.ram();
      glow.update(orb, 20, 1, 1 / 60, 0);
      expect(u.uRam!.value > 0).toBe(!reduced);
      expect(u.uVelocity!.value.length() > 0).toBe(!reduced);
      glow.update({ ...orb, alive: false }, 0, 1, 1 / 60, 0);
      expect(u.uRam!.value).toBe(0);
      glow.mesh.material.dispose();
    }
  });
});
