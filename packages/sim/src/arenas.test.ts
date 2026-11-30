// Arenas (GAME_DESIGN §2.7): their layouts, and the orb that every arena's shoves can move.
import { describe, expect, it, onTestFinished } from "vitest";
import { ARENA_IDS, arena, arenas, getChampion, rules, type ArenaId } from "@smash/content";
import {
  TICK_DT,
  championOfTeam,
  createMatch,
  emptyInput,
  floorTiles,
  polylineDistance,
  runBotMatch,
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

  it("keeps the spawns, the ways to the orb and every structure clear of the fire", () => {
    const s = scene("grakk", "forge");
    const reach = rules.rifts.halfWidth + s.a.radius;
    const clear = (x: number, z: number) => s.state.rifts.every((r) => polylineDistance(r.points, x, z) > reach);
    for (const sp of arena.spawns) for (const side of [-1, 0, 1]) expect(clear(sp.x + (side * arena.spawnSpread) / 2, sp.z)).toBe(true);
    // Straight from a spawn and straight from a flank, all the way to the orb.
    for (let d = 0; d <= 12; d += 0.5) for (const [x, z] of [[0, d], [0, -d], [d, 0], [-d, 0]] as const) expect(clear(x, z), `${x}, ${z}`).toBe(true);
    for (const o of s.state.obstacles) expect(s.state.rifts.every((r) => polylineDistance(r.points, o.x, o.z) > rules.rifts.halfWidth + o.radius), `${o.kind} at ${o.x},${o.z}`).toBe(true);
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

  it("a body nailed to the pillar behind a rift is stunned on the rift's edge", () => {
    const s = scene("quill", "forge");
    const pillar = s.state.obstacles.find((o) => o.kind === "stone" && o.x > 0 && o.z > 0)!;
    const k = Math.SQRT1_2;
    // Pyra stands on the rift, Quill on the orb's side of her; the pillar is right behind her.
    place(s.b, 4.7, 4.7);
    place(s.a, 4.7 - 2.2 * k, 4.7 - 2.2 * k, Math.PI / 4);
    const rift = s.state.rifts.find((r) => polylineDistance(r.points, s.b.x, s.b.z) < 0.2)!;
    const erupting = 0.4 + 0.3 + cycle.erupt;
    Object.assign(rift, { phase: "erupt", time: erupting, total: erupting });
    s.input.aim = { x: pillar.x, z: pillar.z };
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
