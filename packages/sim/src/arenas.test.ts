// Arenas (docs/ARENAS.md "Arenas"): their layouts, and the orb that every arena's shoves can move.
import { flight, lend } from "./testKinds.ts";
import { describe, expect, it, onTestFinished } from "vitest";
import { ARENA_IDS, arena, arenas, getChampion, rules, surfaces, type ArenaId } from "@smash/content";
import {
  TICK_DT,
  arenaShape,
  championOfTeam,
  companionOf,
  createMatch,
  emptyInput,
  floorTiles,
  gateOf,
  hitsSolid,
  flowAt,
  labFits,
  obstacleDistance,
  polylineDistance,
  runBotMatch,
  shoveOutcome,
  sightLine,
  spawnZoneOf,
  step,
  surfaceAt,
  surfaceOfTile,
  tileAt,
  trainingCommand,
  wallDistance,
  wallInradius,
  wallReach,
  type ChampionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { damageObstacle, knock } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { applyStatus, hasStatus } from "./status.ts";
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
  it("is shoved by a knockback: Jana's Pincer sends it sliding further than it shoves a champion", () => {
    const s = scene("feint");
    orbOut(s.state);
    place(s.a, 0, 4, Math.PI);
    place(s.b, 12, 12);
    s.input.aim = { x: 0, z: 0 };
    s.input.press = ["secondary"];
    const events = s.run(2.5);
    expect(of(events, "orbShove").length).toBe(1);
    const pincer = getChampion("feint").abilities.secondary!;
    const distance = pincer.kind === "projectile" ? pincer.onHit.knockback!.distance : 0;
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
    // Straight at the whole wall across the north-east diagonal.
    orb.vx = orb.vz = 30 * Math.SQRT1_2;
    s.run(3);
    expect(Math.hypot(orb.x, orb.z)).toBeLessThanOrEqual(wallReach(arenaShape(s.state)) - arena.wallMargin - orb.radius + 1e-9);
    // The wall is in the way: it bounced back off it, and never got past it.
    const wall = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z > 0)!;
    expect(orb.x + orb.z).toBeLessThan(wall.x + wall.z);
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

  it("lays out four powder barrels, two mirrored pairs, standing free and blasting no spawn zone and not the dais", () => {
    for (const id of ARENA_IDS) {
      const s = scene("grakk", id);
      const barrels = s.state.obstacles.filter((o) => o.explosive);
      expect(barrels, id).toHaveLength(4);
      // What a blast reaches: its radius and half of a champion's body (explodeBarrel: areaBodyFactor).
      const blast = rules.barrel.radius + Math.max(s.a.radius, s.b.radius) * rules.areaBodyFactor;
      const shape = arenaShape(s.state);
      for (const o of barrels) {
        const at = `${id}: barrel at ${o.x},${o.z}`;
        expect(o.kind, at).toBe("crate");
        // Clear of every other structure and of the arena wall: nothing starts wedged.
        for (const q of s.state.obstacles) if (q !== o) expect(obstacleDistance(q, o.x, o.z) - o.radius, `${at} and ${q.kind} at ${q.x},${q.z}`).toBeGreaterThan(0.3);
        expect(wallDistance(shape, o.x, o.z).distance - o.radius, at).toBeGreaterThan(rules.obstacles.crateWallMargin);
        // The fight opens and the orb is fought over without one: a blast reaches neither a spawn zone nor the dais.
        for (const team of [0, 1] as const) {
          const zone = spawnZoneOf(s.state, team)!;
          expect(Math.hypot(o.x - zone.x, o.z - zone.z) - zone.radius, at).toBeGreaterThan(blast);
        }
        expect(Math.hypot(o.x, o.z) - blast, at).toBeGreaterThan(arenas[id].orbDais!);
      }
    }
  });

  it("blows a barrel up on every arena: hurt to half, it burns, then throws whoever stands by it", () => {
    for (const id of ARENA_IDS) {
      const s = scene("grakk", id);
      const barrel = s.state.obstacles.find((o) => o.explosive)!;
      // On the side of it toward the middle, and the shooter out of reach.
      const d = Math.hypot(barrel.x, barrel.z);
      place(s.b, barrel.x - (barrel.x / d) * 1.6, barrel.z - (barrel.z / d) * 1.6);
      place(s.a, -barrel.x, -barrel.z);
      const ctx: Ctx = { state: s.state, events: [], rng: createRng(1), dt: TICK_DT };
      damageObstacle(ctx, barrel, barrel.hp - rules.barrel.lightAt);
      expect(of(ctx.events, "barrelLit").map((e) => e.id), id).toEqual([barrel.id]);
      const before = { x: s.b.x, z: s.b.z };
      const boom = s.run(rules.barrel.lightAt / rules.barrel.burnRate + 0.4);
      expect(of(boom, "explosion").some((e) => e.id === barrel.id), id).toBe(true);
      expect(barrel.alive, id).toBe(false);
      expect(of(boom, "damage").some((e) => e.target === s.b.id && e.amount >= rules.barrel.onHit.damage), id).toBe(true);
      // Thrown away from it: the whole shove, or into whatever stood in the way (a blast is laid where it throws a body into something).
      const thrown = Math.hypot(s.b.x - barrel.x, s.b.z - barrel.z) - Math.hypot(before.x - barrel.x, before.z - barrel.z);
      const stopped = [...of(boom, "slam"), ...of(boom, "bump")].some((e) => e.unit === s.b.id);
      expect(stopped || thrown > rules.barrel.onHit.knockback!.distance * 0.8, `${id}: thrown ${thrown.toFixed(2)} m`).toBe(true);
      expect(thrown, id).toBeGreaterThan(0.3);
    }
  });

  it("is what the training range switches to from the lab", () => {
    for (const id of ARENA_IDS) {
      const state = createMatch({ seed: 1, mode: "training", lab: true, arena: id, players: [{ champion: "grakk", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
      // The lab is laid out for the round arena: a narrower one (the Mill Quay) has no room for it, and its range
      // opens on the arena itself.
      expect(state.training.lab, id).toBe(labFits(arenaShape(state)));
      trainingCommand(state, { t: "toggleLab" });
      expect(state.training.lab).toBe(false);
      expect(state.obstacles.map((o) => o.kind).sort()).toEqual(arenas[id].obstacles.map((o) => o.kind).sort());
      // And the switch back finds the lab only where it stands.
      trainingCommand(state, { t: "toggleLab" });
      expect(state.training.lab, id).toBe(labFits(arenaShape(state)));
    }
  });

  it("carries the same way seen from either team's end: its surfaces and its currents are point-symmetric to the meter", () => {
    for (const id of ARENA_IDS) {
      const s = scene("grakk", id);
      const reach = wallReach(arenaShape(s.state));
      for (let x = -reach; x <= reach; x += 0.9) {
        for (let z = -reach; z <= reach; z += 0.7) {
          expect(surfaceAt(s.state, -x, -z), `${id}: ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(surfaceAt(s.state, x, z));
          const here = flowAt(s.state, x, z);
          const there = flowAt(s.state, -x, -z);
          expect(there.x + here.x).toBeCloseTo(0, 9);
          expect(there.z + here.z).toBeCloseTo(0, 9);
        }
      }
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
    for (const sp of arenas.forge.spawns!) expect(wallDistance(shape, sp.x, sp.z).distance).toBeGreaterThan(5);
    // Nothing of it stands where the Stone Arena has something of the same kind.
    for (const o of arenas.forge.obstacles) expect(arenas.classic.obstacles.some((q) => q.kind === o.kind && Math.hypot(q.x - o.x, q.z - o.z) < 2), `${o.kind} at ${o.x},${o.z}`).toBe(false);
    expect(s.state.obstacles.filter((o) => o.kind === "concrete")).toHaveLength(4);
  });

  it("keeps the spawns, the ways to the orb and every structure clear of the fire", () => {
    const s = scene("grakk", "forge");
    const reach = rules.rifts.halfWidth + s.a.radius;
    const clear = (x: number, z: number) => s.state.rifts.every((r) => polylineDistance(r.points, x, z) > reach);
    const spawns = arenas.forge.spawns!;
    for (const sp of spawns) for (const side of [-1, 0, 1]) expect(clear(sp.x + (side * arena.spawnSpread) / 2, sp.z)).toBe(true);
    // Straight from a spawn and straight from a flank, all the way to the orb.
    for (let d = 0; d <= Math.abs(spawns[0].z); d += 0.5) for (const [x, z] of [[0, d], [0, -d], [d, 0], [-d, 0]] as const) expect(clear(x, z), `${x}, ${z}`).toBe(true);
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
    // The point of the trough beside the middle of the wall (a trough is straight), and the way from it to the wall.
    const from = rift.points[0]!;
    const to = rift.points[rift.points.length - 1]!;
    const along = ((wall.x - from.x) * (to.x - from.x) + (wall.z - from.z) * (to.z - from.z)) / ((to.x - from.x) ** 2 + (to.z - from.z) ** 2);
    const beside = { x: from.x + (to.x - from.x) * along, z: from.z + (to.z - from.z) * along };
    const gap = Math.hypot(wall.x - beside.x, wall.z - beside.z);
    const nx = (wall.x - beside.x) / gap;
    const nz = (wall.z - beside.z) / gap;
    // Pyra stands on the trough, Hystrix on the far side of her from the wall.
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

  it("has one spiked barrier before each spawn and no wood: a body shoved into it is slammed on its spikes, and it stands", () => {
    const s = scene("grakk", "forge");
    expect(s.state.obstacles.some((o) => o.kind === "wood")).toBe(false);
    const spawns = arenas.forge.spawns!;
    const barriers = s.state.obstacles.filter((o) => o.kind === "spikes" && o.x === 0);
    expect(barriers).toHaveLength(2);
    for (const sp of spawns) {
      const side = Math.sign(sp.z);
      const barrier = barriers.find((o) => Math.sign(o.z) === side)!;
      // Between the spawn and the dais, across the straight way: clear of both, and the way round it is open.
      expect(Math.abs(sp.z) - Math.abs(barrier.z)).toBeGreaterThan(rules.spawnZone.ahead + 1);
      expect(Math.abs(barrier.z) - barrier.halfDepth).toBeGreaterThan(arenas.forge.orbDais! + 3);
      expect(hitsSolid(s.state, barrier.halfWidth + s.a.radius + 0.3, barrier.z, s.a.radius)).toBe(false);
      // Shoved from the spawn's side into it.
      place(s.a, 0, barrier.z + side * 5);
      place(s.b, 0, barrier.z + side * (barrier.halfDepth + s.b.radius + 0.5));
      s.b.hp = s.b.maxHp;
      knock({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, 0, -side, 3, 0.2, s.a);
      const ev = s.run(0.4);
      expect(of(ev, "slam").some((e) => e.unit === s.b.id)).toBe(true);
      expect(s.b.hp).toBe(s.b.maxHp - rules.slam.damage - rules.spikes.slamDamage);
      expect(of(ev, "obstacleHit")).toHaveLength(0);
      expect(barrier.alive).toBe(true);
      s.run(2);
    }
  });

  it("bots finish a match on it", () => {
    const r = runBotMatch({ seed: 11, champions: ["grakk", "pyra"], arena: "forge" });
    expect(r.winner).not.toBe(-1);
  }, BOT_MATCH_TIMEOUT_MS);
});

describe("gate placement at the Stone Arena rim", () => {
  it("keeps both entire rings inside the arena and clear of each other", () => {
    const s = scene("fold", "classic");
    companionOf(s.state, s.a)!.respawn = 0;
    s.input.move = { x: 0, z: 1 };
    s.run(44 * TICK_DT);
    s.input.move = { x: 0, z: 0 };
    s.run(10 * TICK_DT);
    s.a.energy = 100;
    s.input.aim = { x: s.a.x, z: 23 };
    s.input.press = ["companion"];
    s.run(1.4);
    const gate = gateOf(s.state, s.a.id)!;
    expect(gate.open).toBe(true);
    expect(Math.hypot(gate.a.x - gate.b.x, gate.a.z - gate.b.z)).toBeGreaterThan(2 * gate.radius);
    for (const ring of [gate.a, gate.b]) expect(wallDistance(arenaShape(s.state), ring.x, ring.z).distance).toBeGreaterThanOrEqual(gate.radius);
  });
});

describe("the Stone Arena's hedges", () => {
  // The hedge on team 0's side, and the way out of it from the middle (its normal) and along it.
  const hedgeOf = (s: Scene) => {
    const hedge = s.state.obstacles.find((o) => o.kind === "hedge" && o.z > 0)!;
    const along = { x: Math.cos(hedge.rot), z: Math.sin(hedge.rot) };
    const out = { x: -along.z, z: along.x };
    // Pointing away from the middle.
    const sign = out.x * hedge.x + out.z * hedge.z > 0 ? 1 : -1;
    return { hedge, nx: out.x * sign, nz: out.z * sign };
  };

  it("hides like a wall: nobody sees through it", () => {
    const s = scene("grakk");
    const { hedge, nx, nz } = hedgeOf(s);
    expect(hedge).toBeDefined();
    expect(sightLine(s.state, { x: hedge.x - nx * 3, z: hedge.z - nz * 3 }, { x: hedge.x + nx * 3, z: hedge.z + nz * 3 })).toBe(false);
  });

  it("lets a shot through its leaves, and takes nothing from it", () => {
    const s = scene("pyra");
    const { hedge, nx, nz } = hedgeOf(s);
    place(s.a, hedge.x - nx * 3, hedge.z - nz * 3);
    place(s.b, hedge.x + nx * 3, hedge.z + nz * 3);
    const hp = s.b.hp;
    s.input.aim = { x: s.b.x, z: s.b.z };
    s.input.press = ["primary"];
    const ev = s.run(1.2);
    expect(of(ev, "damage").some((e) => e.target === s.b.id)).toBe(true);
    expect(s.b.hp).toBeLessThan(hp);
    expect(hedge.alive).toBe(true);
    expect(hedge.maxHp).toBe(0);
  });

  it("catches a line that reels its owner in: Atrax perches on it as on a wall", () => {
    const s = scene("latch");
    const { hedge, nx, nz } = hedgeOf(s);
    place(s.b, -15, -12);
    place(s.a, hedge.x - nx * 4, hedge.z - nz * 4);
    s.input.aim = { x: hedge.x, z: hedge.z };
    s.input.press = ["secondary"];
    const ev = s.run(1.5);
    expect(of(ev, "tether").map((e) => e.perch)).toEqual([true]);
    expect(s.a.perch).toMatchObject({ kind: "obstacle", id: hedge.id });
  });

  it("is a slam: a body shoved into its stone planter is stunned, and it stands", () => {
    const s = scene("grakk");
    const { hedge, nx, nz } = hedgeOf(s);
    place(s.a, hedge.x - nx * 5, hedge.z - nz * 5);
    place(s.b, hedge.x - nx * 1.6, hedge.z - nz * 1.6);
    const hp = s.b.hp;
    knock({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, nx, nz, 3, 0.2, s.a);
    const ev = s.run(0.3);
    expect(of(ev, "bump")).toHaveLength(0);
    expect(of(ev, "slam").some((e) => e.unit === s.b.id && e.into.kind === "obstacle" && e.into.id === hedge.id)).toBe(true);
    expect(hp - s.b.hp).toBe(rules.slam.damage);
    expect(hasStatus(s.b, "stun")).toBe(true);
    expect(hedge.alive).toBe(true);
  });
});

describe("the Stone Arena's jump pads", () => {
  const pad = arenas.classic.pads.find((p) => p.x > 0)!;
  const { onHit, radius } = rules.jumpPad;

  it("a ground companion can arm a pad on its own and land after a snapshot", () => {
    const s = scene("grakk");
    const pet = companionOf(s.state, s.a)!;
    Object.assign(pet, { dead: false, mode: "cover", modeTime: 5, x: pad.x, z: pad.z });
    s.run(1.2);
    expect(pet.padFlight).toBeDefined();
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    s.run(0.8);
    for (let i = 0; i < Math.round(0.8 / TICK_DT); i++) step(copy, [emptyInput(), null]);
    expect(pet.padFlight).toBeUndefined();
    expect(pet.x).toBeCloseTo(pad.to.x);
    expect(companionOf(copy, s.a)).toEqual(pet);
  });

  it("fires one second after a crate touches the edge and takes both late arrivals", () => {
    const s = scene("grakk");
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && !o.explosive)!;
    crate.x = pad.x + pad.radius + crate.radius - 0.05;
    crate.z = pad.z;
    s.run(0.5);
    place(s.a, pad.x, pad.z - 0.9);
    place(s.b, pad.x, pad.z + 0.9);
    expect(of(s.run(0.5), "pad")).toHaveLength(0);
    expect(crate.padFlight).toBeUndefined();
    expect(of(s.run(TICK_DT), "pad").map((e) => e.unit)).toEqual([s.a.id, s.b.id]);
    expect(crate.padFlight?.progress).toBe(0);
    s.run(0.4);
    expect(crate.padFlight?.progress).toBeGreaterThan(0.4);
    s.run(0.5);
    expect(crate.padFlight).toBeUndefined();
    expect(Math.hypot(crate.x - pad.to.x, crate.z - pad.to.z)).toBeLessThan(3);
  });

  it("leaves a departing hero behind and fires for the orb that replaced them", () => {
    const s = scene("grakk");
    place(s.a, pad.x, pad.z);
    s.run(0.25);
    place(s.a, 0, 10);
    s.run(0.5);
    Object.assign(s.state.orb, { alive: true, hp: 30, x: pad.x, z: pad.z });
    expect(of(s.run(0.3), "pad")).toHaveLength(0);
    expect(s.state.orb.padFlight).toBeDefined();
    s.run(pad.airTime);
    expect(s.state.orb.padFlight).toBeUndefined();
    expect(s.state.orb.x).toBeCloseTo(pad.to.x);
  });


  it("throws whoever steps on it over the flank's hedge onto the dais", () => {
    const s = scene("grakk");
    place(s.b, -15, -12);
    place(s.a, pad.x, pad.z);
    const ev = s.run(rules.jumpPad.delay + pad.airTime + 0.2);
    expect(of(ev, "pad")).toHaveLength(1);
    expect(of(ev, "padLand")).toHaveLength(1);
    expect(Math.hypot(s.a.x - pad.to.x, s.a.z - pad.to.z)).toBeLessThan(0.5);
    expect(Math.hypot(s.a.x, s.a.z)).toBeLessThan(arenas.classic.orbDais!);
  });

  it("comes down with a blow: the orb beside it is hurt and sent off, an enemy close by struck and thrown, crates sent off", () => {
    const s = scene("grakk");
    orbOut(s.state);
    const orb = s.state.orb;
    // Pyra past the landing spot, away from the orb; a crate on the other side of it.
    place(s.b, pad.to.x + 1.5, pad.to.z + 1);
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && !o.explosive)!;
    crate.x = pad.to.x;
    crate.z = pad.to.z - 1.8;
    const hp = s.b.hp;
    const from = { x: s.b.x, z: s.b.z };
    place(s.a, pad.x, pad.z);
    let ev = s.run(rules.jumpPad.delay + pad.airTime - 0.05);
    expect(of(ev, "padLand")).toHaveLength(0);
    ev = s.run(0.5);
    expect(of(ev, "padLand")).toHaveLength(1);
    expect(hp - s.b.hp).toBe(onHit.damage);
    // Thrown its distance away from where the pad set Grakk down.
    const away = { x: from.x - pad.to.x, z: from.z - pad.to.z };
    const moved = ((s.b.x - from.x) * away.x + (s.b.z - from.z) * away.z) / Math.hypot(away.x, away.z);
    expect(moved).toBeCloseTo(onHit.knockback!.distance, 0);
    expect(orb.maxHp - orb.hp).toBe(onHit.damage);
    // The orb is sent the other way: from the landing spot toward the middle and past it.
    expect(orb.x * pad.to.x + orb.z * pad.to.z).toBeLessThan(0);
    expect(crate.vz).toBeLessThan(0);
  });

  it("strikes nobody of its own side, and nobody further than its reach", () => {
    const s = scene("grakk");
    place(s.b, pad.to.x + radius + 1.5, pad.to.z + 1);
    const at = { x: s.b.x, z: s.b.z };
    const hp = s.b.hp;
    place(s.a, pad.x, pad.z);
    const ev = s.run(rules.jumpPad.delay + pad.airTime + 0.3);
    expect(of(ev, "padLand")).toHaveLength(1);
    expect(s.b.forced).toBeFalsy();
    expect(s.b.hp).toBe(hp);
    expect(Math.hypot(s.b.x - at.x, s.b.z - at.z)).toBeLessThan(0.01);
  });
});

describe("the Frost Gates", () => {
  it("Rosmar's Harpoon brings a barrel back through the gate that the shot crossed", () => {
    const s = scene("haul", "frost");
    place(s.a, 8, -8);
    const barrel = s.state.obstacles.find((o) => o.x === -7.1 && o.z === 7.1)!;
    s.input.aim = { x: 12, z: -12 };
    s.input.press = ["secondary"];
    const gates = of(s.run(3), "portal").filter((e) => e.unit === -1);
    expect(gates).toHaveLength(2);
    expect([gates[1]!.fromX, gates[1]!.fromZ]).toEqual([gates[0]!.toX, gates[0]!.toZ]);
    expect(Math.hypot(s.a.x - barrel.x, s.a.z - barrel.z)).toBeLessThan(4);
  });
  const frost = arenas.frost;
  const gate = frost.portals[0]!;
  const shape = frost.shape!;

  it("is an octagon with walls 17 m from the centre on every side", () => {
    expect(shape.kind).toBe("polygon");
    const s = scene("grakk", "frost");
    expect(arenaShape(s.state)).toEqual(shape);
    // Walk east along the middle to the side's wall (the ice wall at x = 8.5 is out of the way at z = 5).
    place(s.b, -12, -5);
    place(s.a, 12, 5);
    s.input.move = { x: 1, z: 0 };
    s.run(3);
    const side = shape.kind === "polygon" ? shape.apothem : 0;
    expect(side).toBe(17);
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
      // Two metres in from the wall behind the south spawn.
      place(s.b, 0, -(wallInradius(arenaShape(s.state)) - 2));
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

describe("the Mill Quay", () => {
  it("a blink into the building against the rim lands free and the caster can walk back", () => {
    const s = scene("pyra", "quay");
    s.input.move = { x: 0, z: 1 };
    s.run(46 * TICK_DT);
    s.input.move = { x: 0, z: 0 };
    s.input.aim = { x: s.a.x, z: 10.49 };
    s.input.press = ["mobility"];
    const blink = of(s.run(0.5), "blink")[0]!;
    expect(blink.unit).toBe(s.a.id);
    expect(hitsSolid(s.state, blink.toX, blink.toZ, s.a.radius)).toBe(false);
    const z = s.a.z;
    s.input.move = { x: 0, z: -1 };
    s.run(1);
    expect(s.a.z).toBeLessThan(z - 2);
  });
  const quay = arenas.quay;
  const shape = quay.shape!;
  const canal = surfaces.canal;
  // The quarter's measures, read off the layout: the street's bank, the canal's far edge, the yard.
  const canals = quay.surfaces.filter((p) => p.surface === "canal");
  const bank = Math.min(...canals.map((p) => (p.shape === "rect" ? Math.abs(p.z) - p.halfDepth : 0)));
  const farBank = Math.max(...canals.map((p) => (p.shape === "rect" ? Math.abs(p.z) + p.halfDepth : 0)));
  const yardPatch = quay.surfaces.find((p) => p.surface === "stone" && p.shape === "circle")!;
  const yard = yardPatch.shape === "circle" ? yardPatch.radius : 0;
  const side = shape.kind === "rect" ? shape.halfDepth : 0;

  it("is a street: a wall longer than it is wide, the teams at its two ends, facing each other", () => {
    expect(shape.kind).toBe("rect");
    if (shape.kind !== "rect") return;
    expect(shape.halfWidth).toBeGreaterThan(shape.halfDepth * 1.5);
    // The street between its canals is still narrower than it is long from the yard to a court.
    expect(bank * 2).toBeLessThan(shape.halfWidth);
    const s = scene("grakk", "quay");
    expect(arenaShape(s.state)).toEqual(shape);
    expect(s.a.x).toBeCloseTo(quay.spawns![0].x, 6);
    expect(s.b.x).toBeCloseTo(quay.spawns![1].x, 6);
    expect(s.a.z).toBeCloseTo(0, 6);
    // Each looks down the street at the other.
    expect(s.a.face).toBeCloseTo(Math.PI / 2, 6);
    expect(s.b.face).toBeCloseTo(-Math.PI / 2, 6);
    expect(wallReach(shape)).toBeCloseTo(Math.hypot(shape.halfWidth, shape.halfDepth), 9);
    // Narrower than the mechanics lab needs: the range opens on the quay itself.
    expect(labFits(shape)).toBe(false);
  });

  it("stands team-mates side by side across the street", () => {
    const state = createMatch({
      seed: 5,
      mode: "duel",
      arena: "quay",
      players: ["grakk", "pyra", "lune", "quill"].map((champion) => ({ champion, controller: "bot" as const })),
    });
    for (const team of [0, 1] as const) {
      const mates = state.units.filter((u): u is ChampionUnit => u.kind === "champion" && u.team === team);
      expect(mates).toHaveLength(2);
      expect(mates[0]!.x).toBeCloseTo(mates[1]!.x, 6);
      expect(Math.abs(mates[0]!.z - mates[1]!.z)).toBeCloseTo(arena.spawnSpread, 6);
    }
  });

  it("holds a body at its sides and at the end of a court", () => {
    const s = scene("grakk", "quay");
    if (shape.kind !== "rect") return;
    place(s.b, -13.5, 0);
    for (const [x, z, move, check] of [
      [27, 0, { x: 1, z: 0 }, () => expect(s.a.x).toBeCloseTo(shape.halfWidth - arena.wallMargin, 2)],
      [-27, 0, { x: -1, z: 0 }, () => expect(s.a.x).toBeCloseTo(-shape.halfWidth + arena.wallMargin, 2)],
      // Off the street, through the canal and over the far bank to the houses.
      [17, -8, { x: 0, z: -1 }, () => expect(s.a.z).toBeCloseTo(-shape.halfDepth + arena.wallMargin, 2)],
      [-17, 8, { x: 0, z: 1 }, () => expect(s.a.z).toBeCloseTo(shape.halfDepth - arena.wallMargin, 2)],
    ] as const) {
      place(s.a, x, z);
      s.input.move = move;
      s.run(4);
      check();
    }
  });

  it("runs into a dead-end court at each end, as wide as the street: no gate, and nothing juts into the way out", () => {
    const s = scene("grakk", "quay");
    // Nothing stands across the street: the only walls across it are the two half walls by the yard.
    const across = quay.obstacles.filter((o) => o.kind === "concrete" && Math.abs(o.rotDeg) === 90);
    expect(across).toHaveLength(2);
    for (const o of across) expect(Math.abs(o.x)).toBeLessThan(yard + 6);
    // The buildings round a court, and where the street ends.
    const blocks = s.state.obstacles.filter((o) => o.kind === "concrete" && o.x > 0 && Math.abs(o.rot) < 0.1);
    expect(blocks).toHaveLength(2);
    const court = blocks[0]!.x - blocks[0]!.halfWidth;
    for (const o of blocks) {
      // Flush with the bank, from the street's end to the end of the arena, out to its side.
      expect(Math.abs(o.z) - o.halfDepth).toBeCloseTo(bank, 9);
      expect(Math.abs(o.z) + o.halfDepth).toBeCloseTo(side, 9);
      expect(o.x + o.halfWidth).toBeCloseTo(shape.kind === "rect" ? shape.halfWidth : 0, 9);
    }
    expect(quay.spawns![1].x).toBeGreaterThan(court + 3);
    place(s.b, -13.5, 0);
    // Out of the court along either of its sides, a hand from the building: straight on, nothing to catch on.
    for (const sz of [-1, 1]) {
      const z = sz * (bank - s.a.radius - 0.1);
      place(s.a, quay.spawns![1].x, z);
      s.input.move = { x: -1, z: 0 };
      s.run(1.4);
      expect(s.a.x, `${sz}`).toBeLessThan(court - 0.5);
      expect(s.a.z, `${sz}`).toBeCloseTo(z, 6);
    }
    // The canals and the far banks end at the court's buildings.
    for (const z of [-(bank + farBank) / 2, (farBank + side) / 2]) {
      place(s.a, court - 3, z);
      s.input.move = { x: 1, z: 0 };
      s.run(2);
      expect(s.a.x, `${z}`).toBeLessThanOrEqual(court - s.a.radius + 1e-6);
    }
    // The court is closed in at its sides: a step off the street's line is a building.
    place(s.a, quay.spawns![1].x, 0);
    s.input.move = { x: 0, z: 1 };
    s.run(3);
    expect(s.a.z).toBeLessThan(bank);
    // The courts are dry. The street looks straight into one; a far bank does not.
    expect(surfaceAt(s.state, 26, bank - 1)).toBe(surfaces.stone);
    expect(sightLine(s.state, { x: 12, z: 0 }, { x: court + 4, z: 0 })).toBe(true);
    expect(sightLine(s.state, { x: court - 3.5, z: -(farBank + 1) }, { x: court + 5.5, z: -(farBank - 8) })).toBe(false);
  });

  it("has canals with straight banks from court to court, a far bank past each, and a round yard that bulges into them", () => {
    const s = scene("grakk", "quay");
    const on = (x: number, z: number) => surfaceAt(s.state, x, z);
    expect(farBank).toBeGreaterThan(bank + 4);
    // A far bank wide enough to walk and to fight on, between the water and the wall.
    expect(side - farBank).toBeGreaterThan(arena.wallMargin + 2);
    // The bank is the same line all the way along the quay, not the ragged edge of a ring of tiles.
    for (let x = -21; x <= 21; x += 1.3) {
      if (Math.abs(x) < yard + 0.5) continue;
      for (const sz of [-1, 1]) {
        expect(on(x, sz * (bank - 0.05)), `${x}`).toBe(surfaces.stone);
        expect(on(x, sz * (bank + 0.05)), `${x}`).toBe(canal);
        expect(on(x, sz * (farBank - 0.05)), `${x}`).toBe(canal);
        expect(on(x, sz * (farBank + 0.05)), `${x}`).toBe(surfaces.stone);
        expect(on(x, sz * (side - 0.1)), `${x}`).toBe(surfaces.stone);
      }
    }
    // The yard, and the neck of water past it.
    expect(yard).toBeGreaterThan(bank + 2);
    expect(on(0, yard - 0.1)).toBe(surfaces.stone);
    expect(on(0, yard + 0.1)).toBe(canal);
    expect(farBank - yard).toBeGreaterThan(2);
    expect(on(yard * 0.7, bank + 0.3)).toBe(canal);
  });

  it("breaks the line from court to court: a guardian between hedges each side of the dais, a wall across half the street beyond it", () => {
    const s = scene("grakk", "quay");
    const guardians = s.state.obstacles.filter((o) => o.kind === "stone");
    expect(guardians.map((o) => [o.x, o.z]).sort()).toEqual([[-10, 0], [10, 0]]);
    const walls = s.state.obstacles.filter((o) => o.kind === "concrete" && Math.abs(o.rot) > 1);
    expect(walls).toHaveLength(2);
    // A hedge against each guardian on either side: a whole line, no gap to slip through.
    const hedges = s.state.obstacles.filter((o) => o.kind === "hedge");
    expect(hedges).toHaveLength(4);
    const narrowest = Math.min(s.a.radius, s.b.radius);
    for (const g of guardians) {
      const beside = hedges.filter((h) => h.x === g.x);
      expect(beside.map((h) => Math.sign(h.z)).sort()).toEqual([-1, 1]);
      for (const h of beside) {
        expect(Math.abs(h.z) - h.halfWidth - g.radius).toBeLessThanOrEqual(0);
        expect(Math.hypot(h.halfDepth, Math.abs(h.z) - h.halfWidth) - g.radius).toBeLessThan(narrowest);
        // It ends well short of the bank: the way round the line is on the street, not through the water.
        expect(bank - (Math.abs(h.z) + h.halfWidth)).toBeGreaterThan(3);
      }
    }
    const lineEnd = Math.max(...hedges.map((h) => Math.abs(h.z) + h.halfWidth));
    // The line hides what is behind it, and stops a walk.
    expect(sightLine(s.state, { x: -14, z: -3 }, { x: -6, z: -3 })).toBe(false);
    place(s.b, 13.5, 0);
    place(s.a, -13, -3);
    s.input.move = { x: 1, z: 0 };
    s.run(1.5);
    s.input.move = { x: 0, z: 0 };
    expect(s.a.x).toBeLessThan(-10);
    // No straight look down the middle of the street, nor down the half a wall stands on; the other half is open as
    // far as the yard, past the end of the hedge.
    expect(sightLine(s.state, { x: -20, z: 0 }, { x: 20, z: 0 })).toBe(false);
    expect(sightLine(s.state, { x: -20, z: -(lineEnd + 0.8) }, { x: 0, z: -(lineEnd + 0.8) })).toBe(false);
    expect(sightLine(s.state, { x: -20, z: lineEnd + 0.8 }, { x: 0, z: lineEnd + 0.8 })).toBe(true);
    expect(sightLine(s.state, { x: 20, z: lineEnd + 0.8 }, { x: 0, z: lineEnd + 0.8 })).toBe(false);
    expect(s.state.obstacles.filter((o) => o.kind === "crate" && !o.explosive)).toHaveLength(6);
  });

  it("has two market stalls along the banks, in the quarters no wall stands in, their counters running with the current, not a mirror image", () => {
    const stalls = quay.obstacles.filter((o) => o.kind === "wood");
    expect(stalls).toHaveLength(2);
    const quarter = (o: { x: number; z: number }) => `${Math.sign(o.x)},${Math.sign(o.z)}`;
    expect(stalls.map(quarter).sort()).toEqual(["-1,1", "1,-1"]);
    // None by a wall: bots and bodies had nowhere to go between the two.
    const walled = quay.obstacles.filter((o) => o.kind === "concrete" && Math.abs(o.rotDeg) === 90).map(quarter);
    for (const o of stalls) expect(walled).not.toContain(quarter(o));
    for (const o of stalls) {
      if (o.kind !== "wood") continue;
      // Along the street, on dry stone, with room to walk between it and the water.
      expect(o.rotDeg).toBe(0);
      expect(bank - (Math.abs(o.z) + o.halfDepth)).toBeGreaterThan(Math.max(...["grakk", "pyra"].map((c) => getChampion(c).stats.radius)) * 2);
      expect(Math.abs(o.z)).toBeGreaterThan(bank / 2);
      // Fair (its image across the centre is a stall), but not a mirror: none stands straight across the street
      // or straight across the yard from another.
      expect(stalls.some((q) => q.x === -o.x && q.z === -o.z)).toBe(true);
      expect(stalls.some((q) => Math.abs(q.x - o.x) < 2 && q.z === -o.z)).toBe(false);
      expect(stalls.some((q) => Math.abs(q.x + o.x) < 2 && q.z === o.z)).toBe(false);
    }
  });

  it("lays the shards on the far banks: one of each kind on each bank, and one of each on each team's half", () => {
    const s = scene("grakk", "quay");
    expect(quay.shards).toHaveLength(4);
    for (const sh of quay.shards) {
      expect(Math.abs(sh.z)).toBeGreaterThan(farBank);
      expect(surfaceAt(s.state, sh.x, sh.z)).toBe(surfaces.stone);
      // Across the water from the street: whoever goes for one wades.
      expect(surfaceAt(s.state, sh.x, Math.sign(sh.z) * (bank + farBank) * 0.5)).toBe(canal);
    }
    for (const sz of [-1, 1]) expect(quay.shards.filter((sh) => Math.sign(sh.z) === sz).map((sh) => sh.kind).sort()).toEqual(["energy", "health"]);
    for (const sx of [-1, 1]) expect(quay.shards.filter((sh) => Math.sign(sh.x) === sx).map((sh) => sh.kind).sort()).toEqual(["energy", "health"]);
  });

  it("has a jump pad on each far bank that throws over the canal onto the dais, beside the orb, with a blow", () => {
    expect(quay.pads).toHaveLength(2);
    const widest = Math.max(...["grakk", "pyra"].map((c) => getChampion(c).stats.radius));
    for (const pad of quay.pads) {
      expect(quay.pads.some((q) => Math.abs(q.x + pad.x) < 1e-9 && Math.abs(q.z + pad.z) < 1e-9 && Math.abs(q.to.x + pad.to.x) < 1e-9 && Math.abs(q.to.z + pad.to.z) < 1e-9)).toBe(true);
      // On the bank, clear of its shards and of the wall; it lands on the dais beside the orb, never on it, on its
      // own side of it, and its blow reaches the orb and nothing that stands.
      expect(Math.abs(pad.z) - pad.radius).toBeGreaterThanOrEqual(farBank);
      expect(side - Math.abs(pad.z)).toBeGreaterThan(pad.radius);
      for (const sh of quay.shards) expect(Math.hypot(sh.x - pad.x, sh.z - pad.z)).toBeGreaterThan(pad.radius + rules.shards.radius + 2);
      const fromOrb = Math.hypot(pad.to.x, pad.to.z);
      expect(fromOrb).toBeLessThan(quay.orbDais!);
      expect(fromOrb).toBeGreaterThan(arena.orb.radius + widest);
      expect(fromOrb).toBeLessThan(rules.jumpPad.radius + arena.orb.radius * rules.areaBodyFactor);
      expect(Math.sign(pad.to.z)).toBe(Math.sign(pad.z));
      for (const o of quay.obstacles) {
        const reach = "radius" in o ? o.radius : Math.hypot(o.halfWidth, o.halfDepth);
        expect(Math.hypot(o.x - pad.to.x, o.z - pad.to.z) - reach, `${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(rules.jumpPad.radius);
        expect(Math.hypot(o.x - pad.x, o.z - pad.z) - reach - pad.radius, `${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(0);
      }
      const s = scene("grakk", "quay");
      orbOut(s.state);
      const orb = s.state.orb;
      // Pyra on the dais by the landing spot, on the far side of it from the orb.
      place(s.b, pad.to.x + Math.sign(pad.x) * 1.4, pad.to.z + Math.sign(pad.z) * 0.6);
      const hp = s.b.hp;
      place(s.a, pad.x, pad.z);
      const ev = s.run(rules.jumpPad.delay + pad.airTime + 0.5);
      expect(of(ev, "pad")).toHaveLength(1);
      expect(of(ev, "padLand")).toHaveLength(1);
      expect(Math.hypot(s.a.x - pad.to.x, s.a.z - pad.to.z)).toBeLessThan(0.5);
      expect(hp - s.b.hp).toBe(rules.jumpPad.onHit.damage);
      expect(orb.maxHp - orb.hp).toBe(rules.jumpPad.onHit.damage);
      expect(orb.x * pad.to.x + orb.z * pad.to.z).toBeLessThan(0);
    }
  });

  it("carries whoever stands in a canal: east in the far one, west in the near one, and nobody on stone", () => {
    const s = scene("grakk", "quay");
    const mid = (bank + farBank) / 2;
    const drift = (x: number, z: number) => {
      place(s.a, x, z);
      place(s.b, -x, -z);
      s.run(1);
      return { a: s.a.x - x, az: s.a.z - z, b: s.b.x + x };
    };
    // The far canal (-z) runs east, the near one west; the other team's champion, at the mirror place, goes the other way.
    const far = drift(-19.5, -mid);
    expect(far.a).toBeGreaterThan(canal.flow! * 0.94);
    expect(far.a).toBeLessThan(canal.flow! * 1.01);
    expect(far.az).toBeCloseTo(0, 6);
    expect(far.b).toBeCloseTo(-far.a, 6);
    // On the quay, in the yard and on a far bank nothing moves; past the yard, in the neck of water, it does.
    for (const [x, z] of [[-14, 5], [-2, -(yard - 0.8)], [3, -(farBank + 1.5)]] as const) {
      const still = drift(x, z);
      expect(still.a, `${x}, ${z}`).toBeCloseTo(0, 6);
    }
    expect(drift(0, -(yard + farBank) / 2).a).toBeGreaterThan(canal.flow! * 0.94);
  });

  it("slows a walk against the current to a crawl and speeds one with it", () => {
    const s = scene("grakk", "quay");
    // Down the far canal, on its far side: clear of the yard.
    const walk = (dir: number) => {
      place(s.a, 10 * -dir, -(farBank - 1.5));
      place(s.b, 0, 3);
      s.input.move = { x: dir, z: 0 };
      s.run(0.4);
      const from = s.a.x;
      s.run(1);
      return (s.a.x - from) * dir;
    };
    const down = walk(1);
    const up = walk(-1);
    s.input.move = { x: 0, z: 0 };
    expect(down - up).toBeCloseTo(canal.flow! * 2, 0);
    expect(up).toBeGreaterThan(0.5);
  });

  it("carries a crate down the canal until the yard holds it", () => {
    const s = scene("grakk", "quay");
    place(s.a, -13.5, 0);
    place(s.b, 13.5, 0);
    const crate = s.state.obstacles.find((o) => o.kind === "crate")!;
    const z = -(farBank - 1.5);
    crate.x = -16;
    crate.z = z;
    s.run(2);
    expect(crate.x - -16).toBeGreaterThan(canal.flow! * 2 * 0.94);
    expect(crate.z).toBeCloseTo(z, 1);
    // It beaches where the yard stands out into the canal: stone carries nothing.
    crate.x = -12;
    crate.z = -(yard - 0.8);
    s.run(5);
    expect(surfaceAt(s.state, crate.x, crate.z)).toBe(surfaces.stone);
    expect(Math.hypot(crate.x, crate.z)).toBeLessThan(yard + 0.01);
  });

  it("puts a burn out in the water", () => {
    const s = scene("grakk", "quay");
    place(s.a, -14, 5);
    place(s.b, 13.5, -3);
    applyStatus({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.a, { id: "burn", duration: 5, amount: 4 });
    s.run(0.2);
    expect(hasStatus(s.a, "burn")).toBe(true);
    place(s.a, -14, bank + 2);
    s.run(0.1);
    expect(hasStatus(s.a, "burn")).toBe(false);
  });

  it("closes the sudden death zone from its corners", () => {
    const s = scene("grakk", "quay");
    expect(s.state.suddenDeath.zoneRadius).toBeCloseTo(wallReach(shape), 6);
  });

  it("bots finish a match on it, and a 2v2", () => {
    expect(runBotMatch({ seed: 7, champions: ["grakk", "pyra"], arena: "quay" }).winner).not.toBe(-1);
    expect(runBotMatch({ seed: 8, champions: ["quill", "lune", "tally", "gochu"], arena: "quay" }).winner).not.toBe(-1);
  }, BOT_MATCH_TIMEOUT_MS * 2);
});

describe("Thunder Court", () => {
  const drum = (s: Scene, sign: number) => s.state.obstacles.find((o) => o.kind === "bumper" && o.x * sign > 0)!;
  function ring(s: Scene, sign = -1): SimEvent[] {
    const ctx = { state: s.state, events: [] as SimEvent[], rng: createRng(1), dt: TICK_DT };
    damageObstacle(ctx, drum(s, sign), 1, { by: s.a });
    return ctx.events;
  }

  it.each([-1, 1])("answers a Fire Bolt from the opposite drum and moves the orb once (side %i)", (sign) => {
    const s = scene("pyra", "thunder");
    const hit = drum(s, sign);
    const other = drum(s, -sign);
    expect(Math.abs(hit.x) - hit.radius).toBeCloseTo(arenas.thunder.echo!.reach);
    place(s.a, hit.x, 5, Math.PI);
    s.input.aim = { x: hit.x, z: 0 };
    s.input.press = ["primary"];
    orbOut(s.state);
    const initial = s.state.orb.hp;
    const events = s.run(3.5);
    expect(of(events, "drum")).toEqual([
      { t: "drum", id: hit.id, x: hit.x, answer: false },
      { t: "drum", id: other.id, x: other.x, answer: true },
    ]);
    expect(of(events, "orbShove")).toHaveLength(1);
    expect(s.state.orb.x * sign).toBeCloseTo(rules.echo.distance * rules.orbPush.distanceFactor, 0);
    expect(s.state.orb.pusher).toBe(s.a.id);
    expect(s.state.orb.hp).toBe(initial);
    expect(hit.alive && other.alive).toBe(true);
  });

  it("warns, then sweeps both teams in order, with a shared cooldown and no direct damage", () => {
    expect(rules.echo.cooldown).toBe(5);
    const s = scene("pyra", "thunder");
    place(s.a, -3, -1);
    place(s.b, 3, 1);
    const hp = [s.a.hp, s.b.hp];
    expect(of(ring(s), "drum")).toHaveLength(1);
    expect(ring(s, 1)).toHaveLength(0);
    expect(of(s.run(rules.echo.warn - TICK_DT), "drum")).toHaveLength(0);
    expect(of(s.run(TICK_DT), "drum")[0]?.answer).toBe(true);
    expect(s.state.echo?.hit).toEqual([]);
    s.run(rules.echo.travel / 2);
    expect(s.state.echo?.hit).toEqual([s.b.id]);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    s.run(1);
    for (let i = 0; i < Math.round(1 / TICK_DT); i++) step(copy, [emptyInput(), null]);
    expect(copy.echo).toEqual(s.state.echo);
    expect(copy.units).toEqual(s.state.units);
    expect(s.state.echo?.hit).toEqual([s.b.id, s.a.id]);
    expect(s.a.x).toBeCloseTo(-3 - rules.echo.distance, 1);
    expect(s.b.x).toBeCloseTo(3 - rules.echo.distance, 1);
    expect([s.a.hp, s.b.hp]).toEqual(hp);
    expect(ring(s)).toHaveLength(0);
    s.run(rules.echo.cooldown - rules.echo.warn - rules.echo.travel / 2 - 1);
    expect(s.state.echo).toBeNull();
    expect(of(ring(s, 1), "drum")).toHaveLength(1);
  });

  it("leaves the flanks clear and bounces a body off the struck drum while recharging", () => {
    const s = scene("pyra", "thunder");
    place(s.a, 0, 3.5);
    place(s.b, -5.3, 0);
    ring(s);
    const events = s.run(2.2);
    expect(s.state.echo?.hit).toEqual([s.b.id]);
    expect(of(events, "bumper").some((e) => e.unit === s.b.id)).toBe(true);
    expect(s.b.x).toBeGreaterThan(-4);
    expect(s.a.x).toBe(0);
  });

  it("keeps ordinary contact passive while the drums are ready", () => {
    const s = scene("pyra", "thunder");
    const o = drum(s, 1);
    place(s.a, o.x, o.z + o.radius + s.a.radius);
    const contact = s.run(.4);
    expect(of(contact, "bumper")).toHaveLength(1);
    expect(of(contact, "drum")).toHaveLength(0);
    expect(s.state.echo).toBeNull();
  });

  it("lets Lune fly over an answering wave", () => {
    onTestFinished(lend("lune", "mobility", flight));
    const s = scene("lune", "thunder");
    place(s.a, 0, 0);
    ring(s);
    s.input.press = ["mobility"];
    s.run(TICK_DT);
    expect(hasStatus(s.a, "hover")).toBe(true);
    expect(of(s.run(rules.echo.warn + rules.echo.travel), "drum")).toHaveLength(1);
    expect(s.state.echo?.hit).toEqual([]);
    expect(s.a.x).toBe(0);
  });

  it("cancels the warning when the void swallows the drums", () => {
    const s = scene("pyra", "thunder");
    place(s.a, -1, 0);
    place(s.b, 1, 0);
    const sd = arena.suddenDeath;
    const reach = wallReach(arenaShape(s.state));
    s.state.suddenDeath.active = true;
    s.state.suddenDeath.startedAt = s.state.roundTime - (reach + sd.void.gap - arenas.thunder.echo!.reach) / sd.zone.shrinkSpeed;
    expect(of(ring(s), "drum")).toHaveLength(1);
    const events = s.run(rules.echo.warn + TICK_DT);
    expect(of(events, "obstacleVoid").filter((e) => e.kind === "bumper")).toHaveLength(2);
    expect(of(events, "drum")).toHaveLength(0);
    expect(s.state.echo).toBeNull();
    expect(ring(s)).toHaveLength(0);
  });

  it("keeps the lab passive and clears the wave on reset", () => {
    const s = scene("pyra", "thunder");
    s.state.config.mode = "training";
    ring(s);
    trainingCommand(s.state, { t: "toggleLab" });
    expect(s.state.training.lab).toBe(true);
    expect(s.state.echo).toBeNull();
    expect(ring(s)).toHaveLength(0);
    trainingCommand(s.state, { t: "toggleLab" });
    expect(of(ring(s), "drum")).toHaveLength(1);
    trainingCommand(s.state, { t: "resetArena" });
    expect(s.state.echo).toBeNull();
  });
});
