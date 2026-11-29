// Arenas (GAME_DESIGN §2.7): the glass hall's layout and objectives, and the orb that every arena's shoves can move.
import { describe, expect, it, onTestFinished } from "vitest";
import { arena, arenas, getChampion, rules, surfaces, type ArenaId } from "@smash/content";
import { damageFloor, damageObstacle } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import {
  TICK_DT,
  championOfTeam,
  createMatch,
  emptyInput,
  floorTiles,
  solidAt,
  step,
  surfaceOfTile,
  tileAt,
  trainingCommand,
  type ChampionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { harpoon, lendHarpoon } from "./testHarpoon.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  input: PlayerInput;
  run(seconds: number): SimEvent[];
}

/** A duel between two humans (team 0 plays `champ`, team 1 Pyra), already past the countdown, companions away. */
function scene(champ: string, arenaId: ArenaId = "classic"): Scene {
  const state = createMatch({
    seed: 5,
    mode: "duel",
    arena: arenaId,
    players: [
      { champion: champ, controller: "human" },
      { champion: "pyra", controller: "human" },
    ],
  });
  const input = emptyInput();
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    input,
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, [input, null]));
        input.press = [];
      }
      return out;
    },
  };
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: ChampionUnit, x: number, z: number, facing = 0) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
  u.face = facing;
};

const orbOut = (state: MatchState) => {
  const orb = state.orb;
  orb.alive = true;
  orb.hp = orb.maxHp;
  orb.x = orb.z = orb.vx = orb.vz = 0;
};

const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });

describe("the orb", () => {
  it("is shoved by a knockback: Shield Bash sends it sliding further than it shoves a champion", () => {
    const s = scene("grakk");
    orbOut(s.state);
    place(s.a, 0, 2.2, Math.PI);
    place(s.b, 12, 12);
    s.input.aim = { x: 0, z: 0 };
    s.input.press = ["e"];
    const events = s.run(2);
    expect(of(events, "orbShove").length).toBe(1);
    const bash = getChampion("grakk").abilities.e!;
    const distance = bash.kind === "cone" ? bash.onHit.knockback!.distance : 0;
    expect(distance).toBeGreaterThan(0);
    // Straight away from Grakk, about distanceFactor × the shove.
    expect(Math.abs(s.state.orb.x)).toBeLessThan(0.05);
    expect(-s.state.orb.z).toBeCloseTo(distance * rules.orbPush.distanceFactor, 0);
    expect(Math.hypot(s.state.orb.vx, s.state.orb.vz)).toBe(0);
    expect(s.state.orb.hp).toBeLessThan(s.state.orb.maxHp);
  });

  it("is dragged in by a hook (Harpoon) and stops short of the puller", () => {
    onTestFinished(lendHarpoon());
    const s = scene("grakk");
    orbOut(s.state);
    // Clear of the wood barrier and the crates.
    place(s.a, -5, -7);
    place(s.b, 12, 12);
    s.input.aim = { x: 0, z: 0 };
    s.input.press = ["secondary"];
    s.run(3);
    const stop = harpoon.onHit.pull.stopDistance;
    const orb = s.state.orb;
    expect(Math.hypot(orb.x, orb.z)).toBeGreaterThan(4);
    // Its edge ends about `stop` from Grakk's centre (the body in the way may hold it a little further out).
    const gap = Math.hypot(s.a.x - orb.x, s.a.z - orb.z) - orb.radius;
    expect(gap).toBeGreaterThan(stop - 0.1);
    expect(gap).toBeLessThan(stop + s.a.radius);
  });

  it("does not move for a hit that does not shove (a basic Fire Bolt)", () => {
    const s = scene("pyra");
    orbOut(s.state);
    place(s.a, 0, 6, Math.PI);
    place(s.b, 12, -12);
    s.input.aim = { x: 0, z: 0 };
    s.input.press = ["primary"];
    const events = s.run(1.5);
    expect(of(events, "damage").some((e) => e.targetKind === "orb")).toBe(true);
    expect(of(events, "orbShove").length).toBe(0);
    expect(s.state.orb.x).toBe(0);
    expect(s.state.orb.z).toBe(0);
  });

  it("rams the first enemy of whoever shoved it, throwing them along its way, and spares that champion's side", () => {
    const s = scene("grakk");
    orbOut(s.state);
    // Off the line of the concrete wall at x = 8, so the shove is not also a slam.
    place(s.a, 0, -3);
    place(s.b, 3, 5);
    const orb = s.state.orb;
    orb.z = 5;
    orb.vx = 9;
    orb.pusher = s.a.id;
    orb.pusherTeam = s.a.team;
    const hp = s.b.hp;
    const events = s.run(0.4);
    expect(of(events, "orbHit").map((e) => e.target)).toEqual([s.b.id]);
    expect(hp - s.b.hp).toBe(rules.orbPush.hit.damage);
    expect(s.b.x).toBeGreaterThan(3.5);

    // The same orb rolling into the shover's own side does nothing.
    orbOut(s.state);
    place(s.b, 12, 12);
    place(s.a, 3, 0);
    orb.vx = 9;
    orb.pusher = s.a.id;
    orb.pusherTeam = s.a.team;
    const own = s.a.hp;
    expect(of(s.run(0.4), "orbHit").length).toBe(0);
    expect(s.a.hp).toBe(own);
  });

  it("bounces off structures and stays inside the ring even where the wall is gone, and is back in the middle when it respawns", () => {
    const s = scene("grakk");
    orbOut(s.state);
    s.state.rim.fill(0);
    place(s.a, 0, 12);
    place(s.b, 0, -12);
    const orb = s.state.orb;
    orb.vx = 30;
    s.run(3);
    expect(Math.hypot(orb.x, orb.z)).toBeLessThanOrEqual(arena.radius - arena.wallMargin - orb.radius + 1e-9);
    // The concrete wall at x = 8 is in the way: it bounced back off it.
    expect(orb.x).toBeLessThan(8);
    orb.alive = false;
    orb.nextAt = s.state.roundTime;
    expect(of(s.run(0.1), "orbSpawn").length).toBe(1);
    expect([orb.x, orb.z, orb.vx, orb.vz]).toEqual([0, 0, 0, 0]);
  });
});

describe("the glass hall", () => {
  it("is point-symmetric, tile for tile and structure for structure", () => {
    const s = scene("grakk", "glass");
    floorTiles.forEach((t, i) => {
      const j = tileAt(-t.x, -t.z);
      expect(surfaceOfTile(s.state, j), `tile ${i} at ${t.x.toFixed(1)},${t.z.toFixed(1)}`).toBe(surfaceOfTile(s.state, i));
    });
    for (const o of arenas.glass.obstacles) {
      expect(arenas.glass.obstacles.some((q) => q.kind === o.kind && Math.abs(q.x + o.x) < 1e-9 && Math.abs(q.z + o.z) < 1e-9 && JSON.stringify({ ...q, x: 0, z: 0 }) === JSON.stringify({ ...o, x: 0, z: 0 }))).toBe(true);
    }
  });

  it("is mostly glass, with spawns that never break, a stone island under the orb and a stone way round", () => {
    const s = scene("grakk", "glass");
    const kinds = floorTiles.map((_, i) => surfaceOfTile(s.state, i));
    expect(kinds.filter((k) => k === "tempered").length / kinds.length).toBeGreaterThan(0.5);
    for (const sp of arena.spawns) {
      for (const side of [-1, 0, 1]) expect(surfaceOfTile(s.state, tileAt(sp.x + (side * arena.spawnSpread) / 2, sp.z))).toBe("grate");
    }
    expect(surfaceOfTile(s.state, tileAt(0, 0))).toBe("stone");
    // The girders: stone all the way along the diamond from a spawn to a flank.
    for (let k = 0.1; k < 0.9; k += 0.05) expect(surfaceOfTile(s.state, tileAt(12 * k, 12 * (1 - k))), `at ${k}`).not.toBe("tempered");
    // Glass starts weaker than stone; the classic arena has none of it.
    const glassTile = kinds.indexOf("tempered");
    expect(s.state.floor.hp[glassTile]).toBe(arena.floor.hp * surfaces.tempered.hp);
    const classic = scene("grakk");
    expect(floorTiles.every((_, i) => surfaceOfTile(classic.state, i) !== "tempered")).toBe(true);
    expect(classic.state.obstacles.some((o) => o.resonator)).toBe(false);
  });

  it("keeps the classic arena's orb dais whole: the middle never breaks, the floor around it does", () => {
    const s = scene("grakk");
    const ctx = ctxOf(s.state);
    const dais = floorTiles.map((_, i) => surfaceOfTile(s.state, i) === "dais");
    // The slab and the first three rings, nothing further out.
    floorTiles.forEach((t, i) => expect(dais[i], `tile ${i}, ring ${t.ring}`).toBe(t.ring <= 3));
    expect(Math.max(...floorTiles.filter((_, i) => dais[i]).map((t) => t.r1))).toBeGreaterThanOrEqual(5);
    // A blast that would open any other floor: the dais stays full, the ring outside it crumbles.
    damageFloor(ctx, 0, 0, 7, arena.floor.hp);
    floorTiles.forEach((t, i) => {
      if (Math.hypot(t.x, t.z) >= 7) return;
      if (dais[i]) expect(s.state.floor.hp[i]).toBe(arena.floor.hp);
      else expect(s.state.floor.hp[i], `tile ${i}`).toBe(0);
    });
    expect(s.state.floor.crumbling.length).toBeGreaterThan(0);
    // Once the ring outside has dropped, the dais is an island: solid all the way to its edge.
    s.run(arena.floor.crumbleTime + 0.1);
    for (const [x, z] of [[0, 0], [3, 0], [0, -5], [-3.5, 3.5]] as const) expect(solidAt(s.state, x, z), `${x}, ${z}`).toBe(true);
    expect(solidAt(s.state, 0, 6.5)).toBe(false);
  });

  it("cracks under a champion who stands on the glass, and a shove slides further on it", () => {
    const s = scene("grakk", "glass");
    const i = floorTiles.findIndex((t, k) => surfaceOfTile(s.state, k) === "tempered" && Math.hypot(t.x - 14, t.z - 6) < 1.5);
    expect(i).toBeGreaterThanOrEqual(0);
    const t = floorTiles[i]!;
    place(s.a, t.x, t.z);
    place(s.b, -12, 0);
    const start = s.state.floor.hp[i]!;
    s.run(2);
    expect(start - s.state.floor.hp[i]!).toBeCloseTo(surfaces.tempered.wear! * 2, 0);
    expect(surfaces.tempered.knockback).toBeGreaterThan(1);
  });

  it("has resonators that ring out when broken: everyone near is thrown, the glass around shatters, stone only cracks", () => {
    const s = scene("grakk", "glass");
    const res = s.state.obstacles.find((o) => o.resonator && o.x > 0)!;
    place(s.a, -12, 12);
    place(s.b, res.x + 1.8, res.z);
    const hp = s.b.hp;
    const ctx = ctxOf(s.state);
    damageObstacle(ctx, res, res.maxHp);
    expect(res.alive).toBe(false);
    expect(of(ctx.events, "resonator").length).toBe(1);
    expect(hp - s.b.hp).toBe(rules.resonator.onHit.damage);
    expect(s.b.forced?.kind).toBe("knock");
    const { floorRadius, floorDamage } = rules.resonator;
    floorTiles.forEach((t, i) => {
      if (Math.hypot(t.x - res.x, t.z - res.z) >= floorRadius) return;
      const kind = surfaceOfTile(s.state, i);
      const max = arena.floor.hp * surfaces[kind].hp;
      if (surfaces[kind].indestructible) expect(s.state.floor.hp[i]).toBe(max);
      else expect(s.state.floor.hp[i], `${kind} tile ${i}`).toBe(Math.max(0, max - floorDamage));
    });
    expect(s.state.floor.crumbling.length).toBeGreaterThan(0);
  });

  it("is what the training range switches to from the lab when the match is set on it", () => {
    const state = createMatch({ seed: 1, mode: "training", lab: true, arena: "glass", players: [{ champion: "grakk", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
    expect(state.obstacles.some((o) => o.resonator)).toBe(false);
    trainingCommand(state, { t: "toggleLab" });
    expect(state.training.lab).toBe(false);
    expect(state.obstacles.filter((o) => o.resonator).length).toBe(2);
    expect(surfaceOfTile(state, tileAt(0, 6))).toBe("tempered");
  });
});
