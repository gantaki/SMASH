// Arenas (GAME_DESIGN §2.7): their layouts, and the orb that every arena's shoves can move.
import { describe, expect, it, onTestFinished } from "vitest";
import { ARENA_IDS, arena, arenas, getChampion, rules, surfaces, type ArenaId } from "@smash/content";
import {
  TICK_DT,
  arenaShape,
  championOfTeam,
  createMatch,
  emptyInput,
  floorTiles,
  polylineDistance,
  runBotMatch,
  shoveOutcome,
  step,
  surfaceAt,
  surfaceOfTile,
  tileAt,
  trainingCommand,
  wallDistance,
  wallReach,
  type ChampionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { knock } from "./combat.ts";
import { createRng } from "./rng.ts";
import { harpoon, lendHarpoon } from "./testHarpoon.ts";
import { BOT_MATCH_TIMEOUT_MS } from "./testLimits.ts";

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

describe("the orb", () => {
  it("is shoved by a knockback: Lune's Ebb sends it sliding further than it shoves a champion", () => {
    const s = scene("lune");
    orbOut(s.state);
    place(s.a, 0, 4, Math.PI);
    place(s.b, 12, 12);
    s.input.aim = { x: 0, z: 0 };
    s.input.press = ["secondary"];
    const events = s.run(2.5);
    expect(of(events, "orbShove").length).toBe(1);
    const ebb = getChampion("lune").abilities.secondary!;
    const distance = ebb.kind === "projectile" ? ebb.onHit.knockback!.distance : 0;
    expect(distance).toBeGreaterThan(0);
    // Along the shot, about distanceFactor × the shove.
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

  it("bounces off structures and the arena wall, and is back in the middle when it respawns", () => {
    const s = scene("grakk");
    orbOut(s.state);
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

describe("every arena", () => {
  it("is point-symmetric, tile for tile and structure for structure", () => {
    for (const id of ARENA_IDS) {
      const s = scene("grakk", id);
      floorTiles.forEach((t, i) => {
        const j = tileAt(-t.x, -t.z);
        expect(surfaceOfTile(s.state, j), `${id}: tile ${i} at ${t.x.toFixed(1)},${t.z.toFixed(1)}`).toBe(surfaceOfTile(s.state, i));
      });
      // Every rift has its mirror image, erupting at the same moment.
      for (const r of arenas[id].rifts) {
        expect(
          arenas[id].rifts.some((q) => q.delay === r.delay && q.points.length === r.points.length && q.points.every((p, i) => Math.abs(p.x + r.points[i]!.x) < 1e-9 && Math.abs(p.z + r.points[i]!.z) < 1e-9)),
          `${id}: rift from ${r.points[0]!.x},${r.points[0]!.z}`,
        ).toBe(true);
      }
      // Every portal pair ends where its mirror pair does: a pair is its own mirror, or another pair is.
      const portals = arenas[id].portals;
      const mirrored = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.abs(p.x + q.x) < 1e-9 && Math.abs(p.z + q.z) < 1e-9;
      for (const p of portals) {
        expect(
          portals.some((q) => q.radius === p.radius && ((mirrored(p.a, q.a) && mirrored(p.b, q.b)) || (mirrored(p.a, q.b) && mirrored(p.b, q.a)))),
          `${id}: portal ${p.a.x},${p.a.z} ↔ ${p.b.x},${p.b.z}`,
        ).toBe(true);
      }
      const spawns = arenas[id].spawns ?? arena.spawns;
      expect(mirrored(spawns[0], spawns[1]), `${id}: spawns`).toBe(true);
      const obstacles = arenas[id].obstacles;
      for (const o of obstacles) {
        expect(
          obstacles.some((q) => q.kind === o.kind && Math.abs(q.x + o.x) < 1e-9 && Math.abs(q.z + o.z) < 1e-9 && JSON.stringify({ ...q, x: 0, z: 0 }) === JSON.stringify({ ...o, x: 0, z: 0 })),
          `${id}: ${o.kind} at ${o.x},${o.z}`,
        ).toBe(true);
      }
    }
  });

  it("is what the training range switches to from the lab", () => {
    for (const id of ARENA_IDS) {
      const state = createMatch({ seed: 1, mode: "training", lab: true, arena: id, players: [{ champion: "grakk", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
      expect(state.training.lab).toBe(true);
      trainingCommand(state, { t: "toggleLab" });
      expect(state.training.lab).toBe(false);
      expect(state.obstacles.map((o) => o.kind).sort()).toEqual(arenas[id].obstacles.map((o) => o.kind).sort());
    }
  });
});

describe("the Forge", () => {
  const cycle = rules.rifts.cycle;

  it("has rifts from the start of a round, the classic arena none", () => {
    expect(scene("grakk").state.rifts).toHaveLength(0);
    const s = scene("grakk", "forge");
    expect(s.state.rifts).toHaveLength(arenas.forge.rifts.length);
    expect(s.state.rifts.every((r) => r.phase === "dormant")).toBe(true);
  });

  it("is a hexagon with a flat side behind each spawn, not the round arena", () => {
    const shape = arenas.forge.shape!;
    expect(shape).toEqual({ kind: "polygon", sides: 6, apothem: expect.any(Number) });
    // The grid of floor tiles lies inside its wall, all of it.
    expect(shape.kind === "polygon" && shape.apothem).toBeGreaterThanOrEqual(arena.radius);
    const s = scene("grakk", "forge");
    for (const sp of arena.spawns) expect(wallDistance(shape, sp.x, sp.z).distance).toBeGreaterThan(5);
    // Nothing of it stands where the Stone Arena has something of the same kind.
    for (const o of arenas.forge.obstacles) expect(arenas.classic.obstacles.some((q) => q.kind === o.kind && Math.hypot(q.x - o.x, q.z - o.z) < 2), `${o.kind} at ${o.x},${o.z}`).toBe(false);
    expect(s.state.obstacles.filter((o) => o.kind === "concrete")).toHaveLength(4);
  });

  it("keeps the spawns, the ways to the orb and every structure clear of the fire", () => {
    const s = scene("grakk", "forge");
    const reach = rules.rifts.halfWidth + s.a.radius;
    const clear = (x: number, z: number) => s.state.rifts.every((r) => polylineDistance(r.points, x, z) > reach);
    for (const sp of arena.spawns) for (const side of [-1, 0, 1]) expect(clear(sp.x + (side * arena.spawnSpread) / 2, sp.z)).toBe(true);
    // Straight from a spawn and straight from a flank, all the way to the orb.
    for (let d = 0; d <= 12; d += 0.5) for (const [x, z] of [[0, d], [0, -d], [d, 0], [-d, 0]] as const) expect(clear(x, z), `${x}, ${z}`).toBe(true);
    // A round structure by its radius; a wall by its outline, walked every 0.2 m (an anvil wall stands along a trough).
    for (const o of s.state.obstacles) {
      const round = o.kind === "stone" || o.kind === "crate";
      const cos = Math.cos(o.rot);
      const sin = Math.sin(o.rot);
      const outline: [number, number][] = [];
      if (!round) for (let t = -o.halfWidth; t <= o.halfWidth; t += 0.2) for (const d of [-o.halfDepth, o.halfDepth]) outline.push([o.x + cos * t - sin * d, o.z + sin * t + cos * d]);
      for (const r of s.state.rifts) {
        if (round) expect(polylineDistance(r.points, o.x, o.z), `${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(rules.rifts.halfWidth + o.radius);
        else for (const [x, z] of outline) expect(polylineDistance(r.points, x, z), `${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(rules.rifts.halfWidth);
      }
    }
  });

  it("erupts in turn: opposite rifts together, the two pairs half a cycle apart", () => {
    const s = scene("grakk", "forge");
    place(s.a, 0, 12);
    place(s.b, 0, -12);
    const first = Math.min(...arenas.forge.rifts.map((r) => r.delay));
    const erupted = of(s.run(first + cycle.warn + 0.1), "riftErupt").map((e) => e.id);
    expect(erupted).toHaveLength(2);
    const [a, b] = erupted.map((id) => s.state.rifts.find((r) => r.id === id)!);
    a!.points.forEach((p, i) => {
      expect(b!.points[i]!.x).toBeCloseTo(-p.x);
      expect(b!.points[i]!.z).toBeCloseTo(-p.z);
    });
    const rest = of(s.run((cycle.dormant + cycle.warn + cycle.erupt) / 2), "riftErupt").map((e) => e.id);
    expect(rest).toHaveLength(2);
    expect(rest.some((id) => erupted.includes(id))).toBe(false);
  });

  it("a body shoved across a trough into the anvil wall along it is stunned on the trough's edge", () => {
    const s = scene("quill", "forge");
    const wall = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z > 0)!;
    const rift = s.state.rifts.reduce((best, r) => (polylineDistance(r.points, wall.x, wall.z) < polylineDistance(best.points, wall.x, wall.z) ? r : best));
    // The point of the trough beside the middle of the wall, and the way from it to the wall.
    const beside = rift.points.reduce((best, p) => (Math.hypot(p.x - wall.x, p.z - wall.z) < Math.hypot(best.x - wall.x, best.z - wall.z) ? p : best));
    const gap = Math.hypot(wall.x - beside.x, wall.z - beside.z);
    const nx = (wall.x - beside.x) / gap;
    const nz = (wall.z - beside.z) / gap;
    // Pyra stands on the trough, Quill on the far side of her from the wall.
    place(s.b, beside.x, beside.z);
    place(s.a, beside.x - 2.2 * nx, beside.z - 2.2 * nz, Math.atan2(nx, nz));
    const erupting = 0.4 + 0.3 + cycle.erupt;
    Object.assign(rift, { phase: "erupt", time: erupting, total: erupting });
    s.input.aim = { x: wall.x, z: wall.z };
    s.input.press = ["secondary"];
    const ev = s.run(erupting);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(polylineDistance(rift.points, s.b.x, s.b.z)).toBeLessThan(rules.rifts.halfWidth + s.b.radius * rules.areaBodyFactor);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id && e.source === -1).length).toBeGreaterThanOrEqual(2);
  });

  it("bots finish a match on it", () => {
    const r = runBotMatch({ seed: 11, champions: ["grakk", "pyra"], arena: "forge" });
    expect(r.winner).not.toBe(-1);
  }, BOT_MATCH_TIMEOUT_MS);
});

describe("the Frost Gates", () => {
  const frost = arenas.frost;
  const gate = frost.portals[0]!;
  const shape = frost.shape!;

  it("is an octagon wider than the round arenas: a body stands further out than 18 m, and the wall holds it on every side", () => {
    expect(shape.kind).toBe("polygon");
    const s = scene("grakk", "frost");
    expect(arenaShape(s.state)).toEqual(shape);
    // Walk east along the middle to the side's wall (the ice wall at x = 8.5 is out of the way at z = 5).
    place(s.b, -12, -5);
    place(s.a, 12, 5);
    s.input.move = { x: 1, z: 0 };
    s.run(3);
    const side = shape.kind === "polygon" ? shape.apothem : 0;
    expect(s.a.x).toBeGreaterThan(arena.radius - arena.wallMargin + 0.5);
    expect(s.a.x).toBeCloseTo(side - arena.wallMargin, 2);
    // Straight at the north side, and at the north-west corner side well clear of its gate: held there too.
    const k = Math.SQRT1_2;
    for (const [x, z, move] of [
      [0, 12, { x: 0, z: 1 }],
      [-2, 10, { x: -k, z: k }],
    ] as const) {
      place(s.a, x, z);
      s.input.move = move;
      s.run(3);
      expect(wallDistance(shape, s.a.x, s.a.z).distance).toBeCloseTo(arena.wallMargin, 2);
    }
  });

  it("is ice from wall to wall, the corners beyond the tiles too, but for the stone of the dais and the spawns", () => {
    const s = scene("grakk", "frost");
    expect(surfaceAt(s.state, 0, 0)).toBe(surfaces.stone);
    for (const spawn of frost.spawns!) expect(surfaceAt(s.state, spawn.x, spawn.z)).toBe(surfaces.stone);
    expect(surfaceAt(s.state, 7, 7)).toBe(surfaces.ice);
    // Past the grid of tiles (18 m), in a corner and against a side.
    expect(tileAt(0, 18.6)).toBe(-1);
    expect(surfaceAt(s.state, 0, 18.6)).toBe(surfaces.ice);
    expect(surfaceAt(s.state, 13.5, 13.5)).toBe(surfaces.ice);
    // Its teams start on their spawns.
    expect(s.a.z).toBeCloseTo(frost.spawns![0].z, 0);
    expect(s.b.z).toBeCloseTo(frost.spawns![1].z, 0);
  });

  it("has a spiked wall all round: a slam into it hurts as much as one into a spiked wall, on the classic arena it does not", () => {
    const slamDamage = (id: ArenaId) => {
      const s = scene("grakk", id);
      place(s.b, 0, -16.4);
      place(s.a, 8, 8);
      const hp = s.b.hp;
      knock({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, 0, -1, 3, 0.2, null);
      const ev = s.run(0.4);
      expect(of(ev, "slam"), id).toHaveLength(1);
      return hp - s.b.hp;
    };
    expect(slamDamage("frost") - slamDamage("classic")).toBe(rules.spikes.slamDamage);
  });

  it("throws a body shoved into a corner out of the opposite gate, still sliding the same way, back toward the middle", () => {
    const s = scene("grakk", "frost");
    const k = Math.SQRT1_2;
    // Pyra a step in front of the north-east gate, shoved toward it from the middle side.
    place(s.a, -8, 8);
    place(s.b, gate.a.x - 2.6 * k, gate.a.z - 2.6 * k);
    const ctx = { state: s.state, events: [], rng: createRng(1), dt: TICK_DT };
    // The forecast follows it through.
    const forecast = shoveOutcome(s.state, s.b, k, k, 3);
    expect(forecast.slam).toBe(false);
    expect(Math.hypot(forecast.x - gate.b.x, forecast.z - gate.b.z)).toBeLessThan(4);
    knock(ctx, s.b, k, k, 3, 0.2, s.a);
    const ev = s.run(0.2 + TICK_DT);
    expect(of(ev, "portal").map((e) => e.unit)).toEqual([s.b.id]);
    expect(of(ev, "slam")).toHaveLength(0);
    // Out of the south-west gate where the forecast said, and sliding on north-east, into the arena.
    expect(Math.hypot(s.b.x - forecast.x, s.b.z - forecast.z)).toBeLessThan(0.3);
    expect(s.b.mvx).toBeGreaterThan(0);
    expect(s.b.mvz).toBeGreaterThan(0);
    s.run(1);
    expect(Math.hypot(s.b.x, s.b.z)).toBeLessThan(Math.hypot(gate.b.x, gate.b.z) - 1);
    expect(wallDistance(shape, s.b.x, s.b.z).distance).toBeGreaterThan(arena.wallMargin);
  });

  it("lets a shot through a gate: fired into one, it flies on out of the other", () => {
    const s = scene("pyra", "frost");
    const k = Math.SQRT1_2;
    place(s.a, gate.a.x - 4 * k, gate.a.z - 4 * k, Math.PI / 4);
    // Pyra's enemy stands just past the south-west gate, on the shot's line.
    place(s.b, gate.b.x + 2.4 * k, gate.b.z + 2.4 * k);
    s.input.aim = { x: gate.a.x, z: gate.a.z };
    s.input.press = ["primary"];
    const ev = s.run(1.5);
    expect(of(ev, "portal").some((e) => e.unit === -1)).toBe(true);
    expect(of(ev, "damage").some((e) => e.target === s.b.id && e.source === s.a.id)).toBe(true);
  });

  it("closes the sudden death zone from its corners", () => {
    const s = scene("grakk", "frost");
    expect(s.state.suddenDeath.zoneRadius).toBeCloseTo(wallReach(shape), 6);
    expect(wallReach(shape)).toBeGreaterThan(arena.radius);
  });

  it("bots finish a match on it, and a 2v2", () => {
    expect(runBotMatch({ seed: 7, champions: ["grakk", "pyra"], arena: "frost" }).winner).not.toBe(-1);
    expect(runBotMatch({ seed: 8, champions: ["quill", "lune", "tally", "gochu"], arena: "frost" }).winner).not.toBe(-1);
  }, BOT_MATCH_TIMEOUT_MS * 2);
});
