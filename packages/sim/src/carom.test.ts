// The Carom table (ADR 0019): its layout, the balls that roll on it, the pockets, and the rules it is fought by.
import { describe, expect, it } from "vitest";
import { ARENA_IDS, arena, arenas, rosterFor, rules } from "@smash/content";
import {
  TICK_DT,
  caromOn,
  feedersOf,
  championOfTeam,
  createMatch,
  createRng,
  emptyInput,
  pocketAt,
  pocketRadius,
  pocketsOf,
  shoveGrowth,
  shoveOutcome,
  step,
  trainingCommand,
  wallDistance,
  arenaShape,
  type ChampionUnit,
  type MatchState,
  type Obstacle,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { hurt, knock } from "./combat.ts";
import type { Ctx } from "./context.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

const table = arenas.carom;
const side = table.pockets!.find((p) => p.z === 0 && p.x > 0)!;
const corner = table.pockets!.find((p) => p.x > 0 && p.z > 0)!;

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  input: PlayerInput;
  ctx: Ctx;
  run(seconds: number): SimEvent[];
}

/** A duel on the Carom table between two humans (Grakk and Pyra), already past the countdown, companions away. */
function scene(): Scene {
  const state = createMatch({
    seed: 9,
    mode: "duel",
    arena: "carom",
    players: [
      { champion: "grakk", controller: "human" },
      { champion: "pyra", controller: "human" },
    ],
  });
  const input = emptyInput();
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    input,
    ctx: { state, events: [], rng: createRng(1), dt: TICK_DT },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) out.push(...step(state, [input, emptyInput()]));
      return out;
    },
  };
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  s.run(rules.countdown + TICK_DT);
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};

const balls = (s: Scene): Obstacle[] => s.state.obstacles.filter((o) => o.kind === "ball");
/** Takes every ball off the table but `keep`, so a test sees only the ones it is about. */
const only = (s: Scene, ...keep: Obstacle[]) => {
  for (const o of balls(s)) if (!keep.includes(o)) o.alive = false;
};

describe("isolation from the ordinary game", () => {
  it("leaves every other arena as it was: no carom rules, no pockets, no feeders, no balls, no table champions", () => {
    for (const id of ARENA_IDS.filter((a) => a !== "carom")) {
      const state = createMatch({ seed: 1, mode: "duel", arena: id, players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }] });
      expect(caromOn(state), id).toBe(false);
      expect(pocketsOf(state), id).toHaveLength(0);
      expect(feedersOf(state), id).toHaveLength(0);
      expect(state.obstacles.some((o) => o.kind === "ball"), id).toBe(false);
      expect(rosterFor(id).some((c) => c.ruleset), id).toBe(false);
      expect(arenas[id].ruleset, id).toBeUndefined();
    }
  });
});

describe("the Carom table's layout", () => {
  it("is a square fought by the carom rules, with pockets in the corners and in the east and west cushions", () => {
    expect(table.ruleset).toBe("carom");
    expect(table.shape).toEqual({ kind: "polygon", sides: 4, apothem: expect.any(Number) });
    expect(table.pockets).toHaveLength(6);
    for (const p of table.pockets!) {
      // In point-symmetric pairs, like everything on an arena.
      expect(table.pockets!.some((q) => q.radius === p.radius && Math.abs(q.x + p.x) < 1e-9 && Math.abs(q.z + p.z) < 1e-9)).toBe(true);
    }
    // No orb and no shards: the balls are the objective. The dais is the spot in the middle (rules.carom.anchor).
    expect(table.orbDais).toBe(3);
    expect(table.shards).toHaveLength(0);
  });

  it("swallows a body pinned in a corner or against the middle of a side cushion", () => {
    const s = scene();
    const shape = arenaShape(s.state);
    // Where a body's centre stops against the cushions: arena.wallMargin inside them.
    const stop = (shape.kind === "polygon" ? shape.apothem : 0) - arena.wallMargin;
    expect(pocketAt(s.state, stop, stop)).toBe(corner);
    expect(pocketAt(s.state, stop, 0)).toBe(side);
    // The spawns are well clear of every pocket.
    for (const sp of table.spawns!) for (const p of table.pockets!) expect(Math.hypot(sp.x - p.x, sp.z - p.z)).toBeGreaterThan(p.radius + 6);
  });

  it("racks its balls at the start of every round: the wild one in the middle, light ones round it, heavy ones beside, all inside the cushions", () => {
    const s = scene();
    const bs = balls(s);
    expect(bs.filter((o) => o.ball === "heavy").length).toBeGreaterThan(0);
    expect(bs.filter((o) => o.ball === "light").length).toBeGreaterThan(0);
    expect(bs.find((o) => o.x === 0 && o.z === 0)?.ball).toBe("wild");
    for (const o of bs) {
      expect(o.radius).toBe(rules.carom.balls[o.ball!].radius);
      expect(wallDistance(arenaShape(s.state), o.x, o.z).distance).toBeGreaterThan(o.radius);
      expect(pocketAt(s.state, o.x, o.z)).toBeNull();
    }
  });

  it("has no orb", () => {
    const s = scene();
    s.run(arena.orb.spawnAt + 1);
    expect(s.state.orb.alive).toBe(false);
  });
});

describe("the carom rules", () => {
  it("a direct hit deals nothing, an impact deals all of it", () => {
    const { a, b, ctx } = scene();
    const hp = b.hp;
    // A direct hit still lands (whatever it carries goes on), but takes nothing off.
    expect(hurt(ctx, b, 30, a)).toBe(true);
    expect(b.hp).toBe(hp);
    // A slam, a ram, a blast: an impact (a blow that is not a direct hit).
    hurt(ctx, b, 30, a, { dot: true, blow: true });
    expect(b.hp).toBe(hp - 30);
    // A burn or a zone tick is not an impact either.
    hurt(ctx, b, 30, null, { dot: true });
    expect(b.hp).toBe(hp - 30);
  });

  it("a shove does not break a wind-up: the blow goes off from wherever it carried the caster", () => {
    const s = scene();
    only(s);
    place(s.a, 0, 6);
    place(s.b, -8, -6);
    s.input.aim = { x: 0, z: 3 };
    s.input.press = ["primary"];
    s.run(TICK_DT);
    s.input.press = [];
    expect(s.a.cast).not.toBeNull();
    knock(s.ctx, s.a, 1, 0, 3, 0.2, s.b);
    const events = s.run(0.4);
    expect(of(events, "castCancel")).toHaveLength(0);
    expect(of(events, "abilityFire").some((e) => e.unit === s.a.id && e.slot === "primary")).toBe(true);
  });

  it("damage does not kill: a champion with no health left is shoved the furthest", () => {
    const { a, b, ctx, state } = scene();
    expect(shoveGrowth(state, b)).toBe(1);
    knock(ctx, b, 1, 0, 2, 0.2, a);
    const full = Math.hypot(b.forced!.vx, b.forced!.vz);
    b.forced = null;
    hurt(ctx, b, b.maxHp * 10, a, { dot: true, blow: true });
    expect(b.hp).toBe(0);
    expect(b.dead).toBe(false);
    expect(shoveGrowth(state, b)).toBeCloseTo(1 + rules.carom.knockbackGrowth, 9);
    knock(ctx, b, 1, 0, 2, 0.2, a);
    expect(Math.hypot(b.forced!.vx, b.forced!.vz)).toBeCloseTo(full * (1 + rules.carom.knockbackGrowth), 6);
  });

  it("a champion shoved into a pocket falls in and loses the round for its team", () => {
    const s = scene();
    only(s);
    place(s.b, side.x - side.radius - 1.5, 0);
    knock(s.ctx, s.b, 1, 0, 4, 0.2, s.a);
    const events = s.run(0.5);
    const fall = of(events, "pocket");
    expect(fall).toHaveLength(1);
    expect(fall[0]).toMatchObject({ unit: s.b.id, by: s.a.id });
    expect(s.b.dead).toBe(true);
    expect(of(events, "roundEnd")[0]?.winner).toBe(0);
  });

  it("a pocket is a hole: a champion who walks into one falls, with nobody credited", () => {
    const s = scene();
    only(s);
    place(s.a, corner.x - 4, corner.z - 4);
    s.input.move = { x: Math.SQRT1_2, z: Math.SQRT1_2 };
    const events = s.run(2);
    expect(of(events, "pocket")).toEqual([expect.objectContaining({ unit: s.a.id, by: -1 })]);
    expect(s.a.dead).toBe(true);
    expect(of(events, "roundEnd")[0]?.winner).toBe(1);
  });

  it("a pull passes over a pocket: only where it ends counts", () => {
    const s = scene();
    only(s);
    // Pulled across the side pocket's mouth, toward a puller on the far side of it.
    place(s.b, side.x, side.radius + 1.2);
    place(s.a, side.x - 1, -side.radius - 3);
    s.b.forced = { vx: -1 * 5, vz: -(side.radius * 2 + 2.2) * 5, time: 0.2, kind: "pull", source: s.a.id, slamStun: 0, slamDamage: 0 };
    let over = false;
    for (let i = 0; i < 12; i++) {
      s.run(TICK_DT);
      over ||= !!pocketAt(s.state, s.b.x, s.b.z) && !s.b.dead;
    }
    expect(over).toBe(true);
    expect(s.b.dead).toBe(false);
    expect(pocketAt(s.state, s.b.x, s.b.z)).toBeNull();
  });

  it("a pull that ends over a pocket drops the body, credited to the puller", () => {
    const s = scene();
    only(s);
    place(s.b, side.x - 0.5, side.radius + 1.5);
    s.b.forced = { vx: 0, vz: -(side.radius + 1.5) * 5, time: 0.2, kind: "pull", source: s.a.id, slamStun: 0, slamDamage: 0 };
    const events = s.run(0.4);
    expect(of(events, "pocket")).toEqual([expect.objectContaining({ unit: s.b.id, by: s.a.id })]);
  });

  it("a bot does not walk into a pocket", () => {
    const state = createMatch({
      seed: 4,
      mode: "duel",
      arena: "carom",
      players: [
        { champion: "grakk", controller: "bot", difficulty: "hard" },
        { champion: "pyra", controller: "human" },
      ],
    });
    for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
    for (const o of state.obstacles) if (o.kind === "ball") o.alive = false;
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, []);
    // The enemy across the side pocket from it: the straight way to them runs over the hole.
    place(bot, side.x - 1, side.radius + 2.5);
    place(foe, side.x - 1, -side.radius - 2.5);
    for (let i = 0; i < Math.round(6 / TICK_DT); i++) {
      step(state, [null, emptyInput()]);
      place(foe, side.x - 1, -side.radius - 2.5);
      if (bot.dead) break;
    }
    expect(bot.dead).toBe(false);
  });

  it("widens the pockets from 25 s into the round (sudden death on the table), in place of the shrinking zone", () => {
    const s = scene();
    only(s);
    expect(pocketRadius(s.state, side)).toBe(side.radius);
    // Both champions out of the way, where a zone would have burnt them by now.
    place(s.a, -9, 4);
    place(s.b, 9, -4);
    const hp = [s.a.hp, s.b.hp];
    const events = s.run(rules.carom.pocketGrowth.startAt + 10);
    expect(of(events, "suddenDeath")).toHaveLength(1);
    expect(pocketRadius(s.state, side)).toBeCloseTo(side.radius + 10 * rules.carom.pocketGrowth.rate, 1);
    expect([s.a.hp, s.b.hp]).toEqual(hp);
    s.run(60);
    expect(pocketRadius(s.state, side)).toBeCloseTo(side.radius + rules.carom.pocketGrowth.max, 9);
  });

  it("are off on the training range's lab, which is not the table", () => {
    const state = createMatch({ seed: 1, mode: "training", arena: "carom", players: [{ champion: "grakk", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
    expect(pocketsOf(state)).toHaveLength(6);
    trainingCommand(state, { t: "toggleLab" });
    expect(pocketsOf(state)).toHaveLength(0);
    expect(state.obstacles.some((o) => o.kind === "ball")).toBe(false);
  });
});

describe("the balls", () => {
  it("roll far, bounce off the cushion and keep most of their speed", () => {
    const s = scene();
    const ball = balls(s).find((o) => o.ball === "light")!;
    only(s, ball);
    place(s.a, -10, 10);
    place(s.b, 10, -10);
    ball.x = 0;
    ball.z = -3;
    ball.vx = 0;
    ball.vz = -10;
    let bumped = false;
    for (let i = 0; i < 120 && !bumped; i++) bumped = of(s.run(TICK_DT), "ballCushion").length > 0;
    // A crate thrown as fast would have stopped within 4 m; the ball has run 10 m to the cushion.
    expect(bumped).toBe(true);
    // Off the south cushion, now rolling north with most of the speed it came in at.
    const incoming = Math.sqrt(10 ** 2 - 2 * rules.carom.balls.light.friction * Math.abs(ball.z + 3));
    expect(ball.vz).toBeGreaterThan(incoming * rules.carom.balls.light.bounce * 0.9);
  });

  it("knock each other on: a light ball into a resting heavy one sends it off and comes back", () => {
    const s = scene();
    const light = balls(s).find((o) => o.ball === "light")!;
    const heavy = balls(s).find((o) => o.ball === "heavy")!;
    only(s, light, heavy);
    heavy.x = 0;
    heavy.z = 0;
    light.x = 0;
    light.z = 3;
    light.vx = 0;
    light.vz = -10;
    light.pusher = s.a.id;
    light.pusherTeam = s.a.team;
    s.run(0.4);
    expect(heavy.vz).toBeLessThan(0);
    // Lighter than what it hit: it bounces back.
    expect(light.vz).toBeGreaterThan(0);
    // The heavy ball rolls on as the shooter's.
    expect(heavy.pusher).toBe(s.a.id);
  });

  it("ram an enemy of whoever moved them, harder the faster they go", () => {
    const hitAt = (speed: number): number => {
      const s = scene();
      const ball = balls(s).find((o) => o.ball === "heavy")!;
      only(s, ball);
      place(s.b, 0, 0);
      ball.x = 0;
      ball.z = 2.5;
      ball.vx = 0;
      ball.vz = -speed;
      ball.pusher = s.a.id;
      ball.pusherTeam = s.a.team;
      const hp = s.b.hp;
      const events = s.run(0.3);
      expect(of(events, "crateHit").length).toBe(1);
      return hp - s.b.hp;
    };
    const slow = hitAt(6);
    const fast = hitAt(12);
    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(slow * 1.5);
  });

  it("drop into a pocket: energy to the shooter, and a while later one is shot back in out of a feeder, after a warning", () => {
    const s = scene();
    const ball = balls(s).find((o) => o.ball === "light")!;
    only(s, ball);
    const home = { x: ball.x, z: ball.z };
    ball.x = side.x - 4;
    ball.z = 0;
    ball.vx = 10;
    ball.vz = 0;
    ball.pusher = s.a.id;
    ball.pusherTeam = s.a.team;
    const energy = s.a.energy;
    const events = s.run(1);
    expect(of(events, "potted")).toEqual([expect.objectContaining({ id: ball.id, by: s.a.id })]);
    expect(ball.alive).toBe(false);
    expect(s.a.energy).toBe(Math.min(rules.energy.max, energy + rules.carom.ballEnergy));
    void home;
    const warned = s.run(rules.carom.ballRespawn);
    const warn = of(warned, "ballFeedWarn");
    expect(warn).toHaveLength(1);
    expect(ball.alive).toBe(false);
    // The warning comes from one of the table's feeders.
    expect(table.feeders!.some((f) => f.x === warn[0]!.x && f.z === warn[0]!.z)).toBe(true);
    const fed = of(s.run(rules.carom.feed.warn + TICK_DT), "ballFeed");
    expect(fed).toHaveLength(1);
    expect(ball.alive).toBe(true);
    // Fast, inward, and nobody's: it rams whoever is in its way.
    expect(Math.hypot(fed[0]!.vx, fed[0]!.vz)).toBeCloseTo(rules.carom.feed.speed, 6);
    expect(fed[0]!.x * fed[0]!.vx).toBeLessThan(0);
    expect(ball.pusherTeam).toBe(-1);
  });

  it("have a wild one: no friction, faster off every cushion, and it rams either side", () => {
    const s = scene();
    const wild = balls(s).find((o) => o.ball === "wild")!;
    only(s, wild);
    place(s.a, -9, 8);
    place(s.b, 9, -8);
    Object.assign(wild, { x: 0, z: 3, vx: 0, vz: -8 });
    const before = 8;
    let bumped = 0;
    for (let i = 0; i < 120 && !bumped; i++) bumped = of(s.run(TICK_DT), "ballCushion").length;
    expect(bumped).toBeGreaterThan(0);
    // Nothing slowed it on the way, and the cushion sent it back faster.
    expect(wild.vz).toBeCloseTo(before * rules.carom.balls.wild.bounce, 6);
    // Sent at Pyra by her own side or not, it rams her.
    place(s.b, wild.x, wild.z + 5);
    wild.pusher = s.b.id;
    wild.pusherTeam = s.b.team;
    const hit = s.run(1.2);
    expect(of(hit, "crateHit").some((e) => e.target === s.b.id)).toBe(true);
  });

  it("a wild ball knocking another one on loses no speed: it comes off faster", () => {
    const s = scene();
    const wild = balls(s).find((o) => o.ball === "wild")!;
    const heavy = balls(s).find((o) => o.ball === "heavy")!;
    only(s, wild, heavy);
    place(s.a, -9, 8);
    place(s.b, 9, -8);
    Object.assign(heavy, { x: 0, z: 0, vx: 0, vz: 0 });
    Object.assign(wild, { x: 0, z: 3, vx: 0, vz: -10 });
    s.run(0.35);
    expect(Math.hypot(heavy.vx, heavy.vz)).toBeGreaterThan(0);
    expect(Math.hypot(wild.vx, wild.vz)).toBeCloseTo(10 * rules.carom.balls.wild.bounce, 6);
  });

  it("are shot back in onto the table, on every feeder in point-symmetric pairs, inward", () => {
    for (const f of table.feeders!) {
      expect(table.feeders!.some((q) => Math.abs(q.x + f.x) < 1e-9 && Math.abs(q.z + f.z) < 1e-9 && Math.abs(((q.dirDeg - f.dirDeg + 360) % 360) - 180) < 1e-9)).toBe(true);
      const dx = Math.sin((f.dirDeg * Math.PI) / 180);
      expect(dx * f.x).toBeLessThan(0);
    }
  });

  it("are sent off by any blow, a basic attack that pushes no crate included", () => {
    const s = scene();
    const ball = balls(s).find((o) => o.ball === "light")!;
    only(s, ball);
    // Grakk's Cleave pushes no crate; on the table it is a cue all the same.
    place(s.a, 0, 3);
    s.a.face = Math.PI;
    ball.x = 0;
    ball.z = 1.5;
    s.input.aim = { x: 0, z: -5 };
    s.input.press = ["primary"];
    s.run(TICK_DT);
    s.input.press = [];
    s.run(0.4);
    expect(ball.vz).toBeLessThan(-rules.carom.cueSpeed / 2);
    expect(ball.pusher).toBe(s.a.id);
  });

  it("take the speed of a body thrown into them, and the body flies on: a ball is no wall, no stun", () => {
    const s = scene();
    const ball = balls(s).find((o) => o.ball === "light")!;
    only(s, ball);
    place(s.b, 0, 2);
    ball.x = 0;
    ball.z = 0;
    knock(s.ctx, s.b, 0, -1, 3, 0.2, s.a);
    const events = s.run(0.25);
    expect(of(events, "slam")).toHaveLength(0);
    expect(s.b.status.stun).toBeUndefined();
    expect(ball.vz).toBeLessThan(-rules.carom.cueSpeed / 2);
    expect(ball.pusher).toBe(s.a.id);
    // On through where the ball lay.
    expect(s.b.z).toBeLessThan(0.5);
  });
});
