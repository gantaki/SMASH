// What a round is fought over besides the orb (docs/GAME_DESIGN.md §2 "Objectives"): the dais that charges energy, the
// shards away from it, and the heal cap that damage takes down.
import { describe, expect, it } from "vitest";
import { ARENA_IDS, arena, arenas, getChampion, lab, orbHp, playableChampions, rules, type ArenaId } from "@smash/content";
import { TICK_DT, champions, createMatch, createRng, daisRadius, emptyInput, essenceRadius, wallDistance, step, trainingCommand, type ChampionUnit, type MatchMode, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { breakable, heal, hurt, knock, strikeDown } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { applyStatus } from "./status.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

interface Scene {
  state: MatchState;
  units: ChampionUnit[];
  inputs: PlayerInput[];
  ctx: Ctx;
  run(seconds: number): SimEvent[];
}

/**
 * Humans who stand still, past the countdown, companions away. Two players are a duel, four a 2v2.
 * `bot`: the first player is a bot playing that champion instead.
 */
function scene(players = 2, arenaId?: ArenaId, mode: MatchMode = "duel", bot?: string): Scene {
  // On the tests' frozen ground unless an arena is named (ADR 0043).
  const state = createMatch({
    testGround: !arenaId,
    seed: 3,
    mode,
    arena: arenaId,
    players: Array.from({ length: players }, (_, i) =>
      bot && i === 0
        ? { champion: bot, controller: "bot" as const, difficulty: "normal" as const }
        : { champion: "grakk", controller: mode === "training" && i === 1 ? ("dummy" as const) : ("human" as const) },
    ),
  });
  const inputs = state.config.players.map(() => emptyInput());
  const s: Scene = {
    state,
    units: champions(state),
    inputs,
    ctx: { state, events: [], rng: createRng(1), dt: TICK_DT },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) out.push(...step(state, inputs));
      return out;
    },
  };
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  if (state.phase === "countdown") s.run(rules.countdown + TICK_DT);
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};

const rate = rules.energy.center.perSecond;

describe("energy", () => {
  it("charges the player on the lab floor even with an active sparring bot", () => {
    const state = createMatch({ seed: 5, mode: "training", lab: true, players: [
      { champion: "grakk", controller: "human" }, { champion: "pyra", controller: "bot" },
    ] });
    const player = champions(state)[0]!;
    const before = player.energy;
    for (let i = 0; i < 60; i++) step(state, [emptyInput()]);
    expect(player.energy).toBeCloseTo(before + rules.energy.center.perSecond);
  });
  it("does not come with time away from the dais", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 12);
    place(b, 0, -12);
    s.run(5);
    expect(a.energy).toBe(rules.energy.start);
    expect(b.energy).toBe(rules.energy.start);
  });

  it("charges for the one team on the dais, and for nobody while both stand on it", () => {
    for (const id of ARENA_IDS) {
      const s = scene(2, id);
      const [a, b] = s.units as [ChampionUnit, ChampionUnit];
      const r = daisRadius(s.state);
      expect(r).toBe(arenas[id].orbDais);
      // On a diagonal: nothing stands there on either arena.
      const k = Math.SQRT1_2;
      place(a, k * (r - 0.2), k * (r - 0.2));
      place(b, -k * (r + 0.2), -k * (r + 0.2));
      s.run(4);
      expect(a.energy, id).toBeCloseTo(rules.energy.start + rate * 4, 5);
      expect(b.energy, id).toBe(rules.energy.start);
      // The other steps on: contested.
      place(b, -k * (r - 0.2), -k * (r - 0.2));
      s.run(4);
      expect(a.energy, id).toBeCloseTo(rules.energy.start + rate * 4, 5);
      expect(b.energy, id).toBe(rules.energy.start);
      expect(s.state.stats.players[0]!.centerTicks * TICK_DT).toBeCloseTo(4);
      expect(s.state.stats.players[1]!.centerTicks).toBe(0);
      // The holder is driven off: now it is the other's.
      place(a, k * (r + 0.2), k * (r + 0.2));
      s.run(2);
      expect(b.energy, id).toBeCloseTo(rules.energy.start + rate * 2, 5);
    }
  });

  it("is not shared between team-mates on the dais: each one standing there charges the whole rate", () => {
    const s = scene(4);
    const [a0, b0, a1, b1] = s.units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    expect(a0.team).toBe(a1.team);
    place(a0, 1, 0);
    place(a1, -1, 0);
    place(b0, 5, -14);
    place(b1, -5, -14);
    s.run(4);
    expect(a0.energy).toBeCloseTo(rules.energy.start + rate * 4, 5);
    expect(a1.energy).toBeCloseTo(rules.energy.start + rate * 4, 5);
    // A team-mate off the dais charges nothing, though his team holds it.
    place(a1, -5, 14);
    s.run(2);
    expect(a0.energy).toBeCloseTo(rules.energy.start + rate * 6, 5);
    expect(a1.energy).toBeCloseTo(rules.energy.start + rate * 4, 5);
    // One enemy on it is enough to stop the whole team.
    place(a1, -1, 0);
    place(b0, 0, 3);
    s.run(2);
    expect(a0.energy).toBeCloseTo(rules.energy.start + rate * 6, 5);
    expect(a1.energy).toBeCloseTo(rules.energy.start + rate * 4, 5);
    expect(b0.energy).toBe(rules.energy.start);
    // A dead champion holds nothing and contests nothing.
    b0.dead = true;
    a1.dead = true;
    s.run(2);
    expect(a0.energy).toBeCloseTo(rules.energy.start + rate * 8, 5);
  });

  it("still comes from hits, wherever they land", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 12, 3);
    place(b, 13, 3);
    hurt(s.ctx, b, 20, a);
    expect(a.energy).toBeCloseTo(rules.energy.start + 20 * rules.energy.perDamage);
  });

  it("is paid for the health a blow takes: a killing blow pays for what was left, not for its whole size", () => {
    const s = scene(4);
    const [a, b, , b1] = s.units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, 12, 3);
    place(b, 13, 3);
    place(b1, -12, -3);
    b.hp = 5;
    hurt(s.ctx, b, 50, a, { exact: true });
    expect(b.dead).toBe(true);
    expect(a.energy).toBeCloseTo(rules.energy.start + 5 * rules.energy.perDamage);
  });

  it("the training range charges on the dais with the dummy standing on it, and has no dais on the lab", () => {
    const s = scene(2, "classic", "training");
    const [a, dummy] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 1);
    place(dummy, 0, -1);
    s.run(2);
    expect(a.energy).toBeCloseTo(rules.energy.start + rate * 2, 5);
    expect(dummy.energy).toBe(rules.energy.start);
    trainingCommand(s.state, { t: "toggleLab" });
    expect(daisRadius(s.state)).toBe(0);
    // The lab has no dais: the whole range charges, wherever the champion stands, so what costs energy can be tried.
    place(a, 9, 9);
    const before = a.energy;
    s.run(2);
    expect(a.energy).toBeCloseTo(before + rate * 2, 5);
    expect(dummy.energy).toBe(rules.energy.start);
  });
});

describe("shards", () => {
  const cfg = rules.shards;

  it("lie on every arena in point-symmetric pairs of a kind, away from the dais, clear of structures and spawns", () => {
    for (const id of ARENA_IDS) {
      const layout = arenas[id];
      const widest = Math.max(...playableChampions.map((c) => c.stats.radius)) * 2;
      expect(layout.shards.filter((s) => s.kind === "health").length, id).toBeGreaterThan(0);
      expect(layout.shards.filter((s) => s.kind === "energy").length, id).toBeGreaterThan(0);
      for (const sh of layout.shards) {
        expect(layout.shards.some((q) => q.kind === sh.kind && Math.abs(q.x + sh.x) < 1e-9 && Math.abs(q.z + sh.z) < 1e-9), `${id}: ${sh.kind} at ${sh.x},${sh.z}`).toBe(true);
        const out = Math.hypot(sh.x, sh.z);
        // Not something to pick up on the way to the middle, and reachable without hugging the wall.
        expect(out, id).toBeGreaterThan((layout.orbDais ?? 0) + 4);
        expect(wallDistance(layout.shape ?? { kind: "circle", radius: arena.radius }, sh.x, sh.z).distance, id).toBeGreaterThan(arena.wallMargin + widest / 2);
        for (const sp of layout.spawns ?? arena.spawns) expect(Math.hypot(sh.x - sp.x, sh.z - sp.z), id).toBeGreaterThan(arena.spawnSpread);
        // A champion can stand on it: no structure within a body's width of it.
        for (const o of layout.obstacles) {
          const reach = "radius" in o ? o.radius : Math.hypot(o.halfWidth, o.halfDepth);
          if ("radius" in o) expect(Math.hypot(o.x - sh.x, o.z - sh.z), `${id}: ${o.kind}`).toBeGreaterThan(reach + cfg.radius);
          else {
            const a = (o.rotDeg * Math.PI) / 180;
            const dx = sh.x - o.x;
            const dz = sh.z - o.z;
            const lx = Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) - o.halfWidth;
            const lz = Math.abs(-dx * Math.sin(a) + dz * Math.cos(a)) - o.halfDepth;
            expect(Math.max(lx, lz), `${id}: ${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(widest / 2);
          }
        }
      }
    }
    expect(lab.shards.length).toBeGreaterThan(0);
  });

  it("appear a while into the round, are taken by walking over them and come back on their own clock", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 12);
    place(b, 0, -12);
    expect(s.state.shards).toHaveLength(arenas.classic.shards.length);
    expect(s.state.shards.some((sh) => sh.alive)).toBe(false);
    const spawned = of(s.run(cfg.firstAt + 0.1), "shardSpawn");
    expect(spawned).toHaveLength(s.state.shards.length);
    expect(s.state.shards.every((sh) => sh.alive)).toBe(true);

    const energy = s.state.shards.find((sh) => sh.kind === "energy")!;
    const before = a.energy;
    place(a, energy.x, energy.z);
    const taken = of(s.run(0.1), "shardTake");
    expect(taken).toEqual([{ t: "shardTake", id: energy.id, kind: "energy", unit: a.id, amount: cfg.energy, x: energy.x, z: energy.z }]);
    expect(a.energy).toBeCloseTo(before + cfg.energy);
    expect(energy.alive).toBe(false);
    // Gone until its own clock brings it back; the others are still out.
    s.run(cfg.respawn - 0.5);
    expect(energy.alive).toBe(false);
    expect(s.state.shards.filter((sh) => sh.alive)).toHaveLength(s.state.shards.length - 1);
    place(a, 0, 12);
    expect(of(s.run(0.6), "shardSpawn").map((e) => e.id)).toEqual([energy.id]);
  });

  it("a health shard is left lying by a champion that cannot use the whole of it; an energy shard only by a full bar", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(b, 0, -12);
    s.run(cfg.firstAt + 0.1);
    const health = s.state.shards.find((sh) => sh.kind === "health")!;
    const energy = s.state.shards.find((sh) => sh.kind === "energy")!;
    place(a, health.x, health.z);
    s.run(0.5);
    expect(health.alive).toBe(true);
    a.energy = rules.energy.max;
    place(a, energy.x, energy.z);
    s.run(0.5);
    expect(energy.alive).toBe(true);
    // A little short of full is enough for energy: the last points before the ultimate, and the rest is lost.
    a.energy = rules.energy.max - 1;
    expect(of(s.run(0.1), "shardTake")).toEqual([expect.objectContaining({ kind: "energy", amount: 1 })]);
    expect(a.energy).toBe(rules.energy.max);
    expect(s.state.stats.players[0]!.shards).toBe(1);
    // Health a little short of full is not: one scratch does not let whoever is ahead walk a shard away.
    place(a, health.x, health.z);
    hurt(s.ctx, a, cfg.health - 1, null);
    s.run(0.5);
    expect(health.alive).toBe(true);
    // Missing a whole shard's worth, it is his: he does not have to step off it and on again, and none is wasted.
    hurt(s.ctx, a, 1, null);
    const ev = s.run(0.1);
    expect(of(ev, "shardTake").map((e) => e.kind)).toEqual(["health"]);
    expect(a.hp).toBe(a.maxHp);
  });

  it("are gone where sudden death's void has come, and none comes back there while it lasts", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 1);
    place(b, 0, -1);
    // Nobody dies of the zone's ticks while the clocks run.
    for (const u of [a, b]) u.maxHp = u.hp = 1e6;
    s.run(cfg.firstAt + 0.1);
    expect(s.state.shards.every((sh) => sh.alive)).toBe(true);
    s.state.roundTime = arena.suddenDeath.startAt;
    s.run(0.05);
    // The void at the last circle: every shard further out than it is gone.
    s.state.suddenDeath.startedAt -= 1000;
    const ev = s.run(0.05);
    const out = s.state.suddenDeath.voidRadius;
    const far = s.state.shards.filter((sh) => Math.hypot(sh.x, sh.z) + cfg.radius > out);
    expect(far.length).toBeGreaterThan(0);
    for (const sh of far) expect(sh.alive).toBe(false);
    expect(of(ev, "shardVoid").map((e) => e.id).sort()).toEqual(far.map((sh) => sh.id).sort());
    expect(of(ev, "shardTake")).toHaveLength(0);
    // Their clocks run out, and still none comes back in the void.
    expect(of(s.run(cfg.respawn + 1), "shardSpawn").filter((e) => far.some((sh) => sh.id === e.id))).toHaveLength(0);
  });

  it("start every round afresh", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 12);
    place(b, 0, -12);
    s.run(cfg.firstAt + 0.1);
    hurt(s.ctx, b, b.maxHp + 1, a);
    s.run(rules.roundEndDelay + rules.countdown + 0.2);
    expect(s.state.round).toBe(2);
    expect(s.state.shards.some((sh) => sh.alive)).toBe(false);
  });
});

describe("the essence of the fallen", () => {
  /** A 2v2 with everybody well away from the dais and the shards: a0 and a1 one team, b0 and b1 the other. */
  const twoOnTwo = () => {
    const s = scene(4);
    const [a0, b0, a1, b1] = s.units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a0, -8, 8);
    place(a1, 8, 8);
    place(b0, 8, -8);
    place(b1, -8, -8);
    return { s, a0, b0, a1, b1 };
  };
  const kill = (s: Scene, u: ChampionUnit, by: ChampionUnit) => {
    hurt(s.ctx, u, u.hp + 1000, by, { exact: true });
    expect(u.dead).toBe(true);
  };

  it("lies where a champion fell while a team-mate stands, with its energy rounded up to a step", () => {
    for (const [had, holds] of [[0, 0], [1, 25], [30, 50], [50, 50], [74.9, 75], [100, 100]] as const) {
      const { s, b0, a1 } = twoOnTwo();
      a1.energy = had;
      kill(s, a1, b0);
      expect(s.state.essences, `${had}`).toHaveLength(1);
      const e = s.state.essences[0]!;
      expect(e.energy, `${had}`).toBe(holds);
      expect([e.x, e.z, e.team, e.from]).toEqual([a1.x, a1.z, a1.team, a1.id]);
      expect(of(s.ctx.events, "essenceDrop")).toHaveLength(1);
    }
  });

  it("is wider the more energy it holds", () => {
    expect(essenceRadius({ energy: 0 })).toBe(rules.essence.radius);
    expect(essenceRadius({ energy: 100 })).toBeCloseTo(rules.essence.radius + 4 * rules.essence.radiusPerStep);
  });

  it("is left by nobody in a duel: the round is over", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    a.energy = 60;
    kill(s, a, b);
    expect(s.state.essences).toHaveLength(0);
  });

  it("is taken by a team-mate walking over it, not by an enemy: health past the heal cap and its energy", () => {
    const { s, a0, b0, a1 } = twoOnTwo();
    a1.energy = 40;
    kill(s, a1, b0);
    const e = s.state.essences[0]!;
    // An enemy stands on it: it stays.
    b0.hp = 50;
    place(b0, e.x, e.z);
    s.run(0.5);
    expect(s.state.essences).toHaveLength(1);
    expect(b0.hp).toBe(50);
    place(b0, 8, -8);
    // The team-mate, hurt below its heal cap's reach, walks onto it.
    hurt(s.ctx, a0, 100, b0, { exact: true });
    a0.energy = 10;
    // Healed as far as its heal cap lets it: a heal would give nothing more.
    a0.healCap = a0.hp;
    const hp = a0.hp;
    place(a0, e.x + essenceRadius(e) + a0.radius - 0.05, e.z);
    const took = of(s.run(TICK_DT * 2), "essenceTake");
    expect(took).toHaveLength(1);
    expect(took[0]!.unit).toBe(a0.id);
    expect(a0.hp).toBeCloseTo(hp + rules.essence.health);
    expect(took[0]!.health).toBeCloseTo(rules.essence.health);
    expect(a0.energy).toBeCloseTo(10 + 50);
    expect(took[0]!.energy).toBeCloseTo(50);
    expect(s.state.essences).toHaveLength(0);
  });

  it("is left lying by a team-mate that can use none of it; what does not fit is lost", () => {
    const { s, a0, b0, a1 } = twoOnTwo();
    a1.energy = 75;
    kill(s, a1, b0);
    const e = s.state.essences[0]!;
    a0.hp = a0.maxHp;
    a0.energy = rules.energy.max;
    place(a0, e.x, e.z);
    s.run(0.5);
    expect(s.state.essences).toHaveLength(1);
    // Room for 10 energy, full health: it takes the essence, and 10 of its 75.
    place(a0, -8, 8);
    a0.energy = rules.energy.max - 10;
    place(a0, e.x, e.z);
    const took = of(s.run(TICK_DT * 2), "essenceTake");
    expect(took).toHaveLength(1);
    expect(took[0]!.energy).toBeCloseTo(10);
    expect(took[0]!.health).toBe(0);
    expect(a0.energy).toBe(rules.energy.max);
  });

  it("lies where its holder stands when the champion fell inside one", () => {
    const { s, b0, a1 } = twoOnTwo();
    a1.inside = b0.id;
    place(a1, 0, 0);
    // Nothing hurts a champion inside another: it dies there only by what kills outright.
    strikeDown(s.ctx, a1, b0);
    const e = s.state.essences[0]!;
    expect([e.x, e.z]).toEqual([b0.x, b0.z]);
  });

  it("is gone untaken where the arena's wall stands now (the Press's, closing in)", () => {
    const { s, b0, a1 } = twoOnTwo();
    kill(s, a1, b0);
    // Past the wall as if it had closed over it.
    s.state.essences[0]!.x = 1000;
    const gone = of(s.run(TICK_DT * 2), "essenceVoid");
    expect(gone).toHaveLength(1);
    expect(s.state.essences).toHaveLength(0);
  });

  it("is gone untaken where sudden death's void has come", () => {
    const { s, a0, b0, a1, b1 } = twoOnTwo();
    // Nobody else dies of the zone's ticks meanwhile.
    for (const u of [a0, b0, b1]) u.maxHp = u.hp = u.healCap = 1e6;
    place(a1, 11, 11);
    kill(s, a1, b0);
    const e = s.state.essences[0]!;
    s.state.roundTime = arena.suddenDeath.startAt;
    s.run(0.05);
    expect(s.state.essences).toHaveLength(1);
    // The void at the last circle.
    s.state.suddenDeath.startedAt -= 1000;
    const gone = of(s.run(0.05), "essenceVoid");
    expect(Math.hypot(e.x, e.z) + essenceRadius(e)).toBeGreaterThan(s.state.suddenDeath.voidRadius);
    expect(gone.map((g) => g.id)).toEqual([e.id]);
    expect(s.state.essences).toHaveLength(0);
  });
});

describe("the orb", () => {
  it("has more health the bigger the teams: 40 in a duel, 10 more for each champion a team has beyond one", () => {
    for (const [players, hp] of [[2, 40], [4, 50], [6, 60]] as const) {
      const s = scene(players);
      expect(orbHp(players)).toBe(hp);
      s.run(arena.orb.spawnAt - s.state.roundTime + 0.1);
      expect(s.state.orb.alive, `${players}`).toBe(true);
      expect(s.state.orb.maxHp, `${players}`).toBe(hp);
      expect(s.state.orb.hp, `${players}`).toBe(hp);
    }
  });
});

describe("the heal cap", () => {
  const margin = rules.healCap.margin;

  it("follows the health down: a heal gives back at most the margin above the lowest health of the round", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 12);
    place(b, 0, -12);
    expect(a.healCap).toBe(a.maxHp);
    // A scratch does not touch it.
    hurt(s.ctx, a, margin - 10, b);
    expect(a.healCap).toBe(a.maxHp);
    hurt(s.ctx, a, 60, b);
    const low = a.maxHp - (margin - 10) - 60;
    expect(a.hp).toBe(low);
    expect(a.healCap).toBe(low + margin);
    expect(heal(s.ctx, a, 500, null)).toBe(margin);
    expect(a.hp).toBe(low + margin);
    // Healed up and hit again for less than the margin: the cap stays where the lowest point put it.
    hurt(s.ctx, a, 15, b);
    expect(a.healCap).toBe(low + margin);
    // Regeneration is a heal like any other.
    applyStatus(s.ctx, a, { id: "regen", duration: 5, amount: 20 });
    s.run(5.2);
    expect(a.hp).toBe(low + margin);
  });

  it("does not hold back what the arena gives: the orb and a health shard raise it by as much", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 12);
    place(b, 0, -12);
    hurt(s.ctx, a, 120, b);
    heal(s.ctx, a, 500, null);
    const top = a.maxHp - 120 + margin;
    expect(a.hp).toBe(top);
    s.state.orb.alive = true;
    s.state.orb.hp = 1;
    hurt(s.ctx, "orb", 5, a);
    expect(a.hp).toBe(top + arena.orb.reward.heal);
    expect(a.healCap).toBe(top + arena.orb.reward.heal);
    s.run(rules.shards.firstAt);
    const health = s.state.shards.find((sh) => sh.kind === "health")!;
    place(a, health.x, health.z);
    s.run(0.1);
    expect(a.hp).toBe(top + arena.orb.reward.heal + rules.shards.health);
    expect(a.healCap).toBe(a.hp);
    // Never above max health.
    hurt(s.ctx, "orb", 0, a);
    for (let i = 0; i < 10; i++) {
      s.state.orb.alive = true;
      s.state.orb.hp = 1;
      hurt(s.ctx, "orb", 5, a);
    }
    expect(a.hp).toBe(a.maxHp);
    expect(a.healCap).toBe(a.maxHp);
  });

  it("is whole again in the next round, and for every champion is its max health", () => {
    for (const c of playableChampions) expect(getChampion(c.id).stats.hp, c.id).toBeGreaterThan(margin * 2);
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    hurt(s.ctx, a, 100, b);
    hurt(s.ctx, b, b.maxHp + 1, a);
    s.run(rules.roundEndDelay + rules.countdown + 0.2);
    expect(a.hp).toBe(a.maxHp);
    expect(a.healCap).toBe(a.maxHp);
  });
});

describe("wood", () => {
  const barrier = (s: Scene) => s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;

  it("a wooden barrier takes every hit that lands on it and is gone for the round when its health runs out", () => {
    for (const id of ARENA_IDS) {
      // The Forge has iron before its spawns. Thunder Court leaves the path to the orb clear.
      if (!arenas[id].obstacles.some((o) => o.kind === "wood")) {
        expect(["forge", "thunder"]).toContain(id);
        continue;
      }
      const s = scene(2, id);
      const [a, b] = s.units as [ChampionUnit, ChampionUnit];
      const wood = barrier(s);
      expect(wood.maxHp, id).toBeGreaterThan(0);
      expect(wood.hp).toBe(wood.maxHp);
      // Grakk on the middle's side of it, swinging into it; the other champion out of the way.
      place(a, wood.x, wood.z - 1.6);
      place(b, 14, -6);
      s.inputs[0]!.aim = { x: wood.x, z: wood.z };
      s.inputs[0]!.holdPrimary = true;
      const first = s.run(1);
      expect(of(first, "obstacleHit").some((e) => e.id === wood.id), id).toBe(true);
      expect(wood.hp).toBeLessThan(wood.maxHp);
      const rest = s.run(8);
      expect(of(rest, "obstacleBreak").map((e) => e.id), id).toEqual([wood.id]);
      expect(wood.alive).toBe(false);
      // Nothing stands there any more: he walks through where it was (slow to get going where it stood on ice).
      s.inputs[0]!.holdPrimary = false;
      s.inputs[0]!.move = { x: 0, z: 1 };
      s.run(1.5);
      expect(a.z, id).toBeGreaterThan(wood.z + 1);
    }
  });

  it("a body shoved into a barrier damages it (a bump: wood gives), and stone and concrete take nothing", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    const wood = barrier(s);
    place(a, 0, 0);
    place(b, wood.x, wood.z - 1.5);
    knock(s.ctx, b, 0, 1, 3, 0.2, a);
    const ev = s.run(0.4);
    expect(of(ev, "bump").some((e) => e.unit === b.id && e.into.kind === "obstacle" && e.into.id === wood.id)).toBe(true);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(wood.hp).toBe(wood.maxHp - rules.impact.structureDamage);
    // On the Forge, which has all three: nothing of stone, concrete or iron has health, and a slam into a spiked
    // wall hurts the body and leaves the wall as it was.
    for (const id of ARENA_IDS) for (const o of scene(2, id).state.obstacles) if (o.kind !== "crate" && o.kind !== "wood") expect(breakable(o) || o.maxHp > 0, `${id}: ${o.kind}`).toBe(false);
    const f = scene(2, "forge");
    const [fa, fb] = f.units as [ChampionUnit, ChampionUnit];
    const spikes = f.state.obstacles.find((o) => o.kind === "spikes" && o.x > 0)!;
    const pillar = f.state.obstacles.find((o) => o.kind === "stone")!;
    expect(spikes).toBeDefined();
    expect(pillar).toBeDefined();
    place(fa, spikes.x - 5, spikes.z);
    place(fb, spikes.x - 1.6, spikes.z);
    knock(f.ctx, fb, 1, 0, 3, 0.2, fa);
    const hit = f.run(0.4);
    expect(of(hit, "slam").some((e) => e.unit === fb.id)).toBe(true);
    expect(fb.hp).toBe(fb.maxHp - rules.slam.damage - rules.spikes.slamDamage);
    expect(of(hit, "obstacleHit")).toHaveLength(0);
    expect(of(hit, "obstacleBreak")).toHaveLength(0);
    expect(spikes.alive && pillar.alive).toBe(true);
  });

  it("is back whole in the next round", () => {
    const s = scene();
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    const wood = barrier(s);
    wood.alive = false;
    wood.hp = 0;
    hurt(s.ctx, b, b.maxHp + 1, a);
    s.run(rules.roundEndDelay + rules.countdown + 0.2);
    expect(s.state.round).toBe(2);
    expect(wood.alive).toBe(true);
    expect(wood.hp).toBe(wood.maxHp);
  });
});

describe("bots and the objectives", () => {
  /** The human stands where it is put and cannot be killed: the bot is what is watched. */
  const immortal = (u: ChampionUnit) => {
    u.maxHp = u.hp = u.healCap = 1e6;
  };
  const shardsOut = (s: Scene) => {
    for (const sh of s.state.shards) sh.alive = true;
  };

  it("a bot out of the fight goes round the wall to a shard it can use, instead of walking into the wall", () => {
    const s = scene(2, "classic", "duel", "grakk");
    const [bot, foe] = s.units as [ChampionUnit, ChampionUnit];
    immortal(foe);
    shardsOut(s);
    const health = s.state.shards.find((sh) => sh.kind === "health" && sh.x > 0)!;
    const wall = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z > 0)!;
    // On the middle's side of the diagonal wall, the shard right behind it; the enemy far across the arena.
    place(bot, wall.x * 0.7, wall.z * 0.7);
    place(foe, -12, -12);
    bot.hp = bot.maxHp - 60;
    expect(Math.hypot(wall.x, wall.z)).toBeLessThan(Math.hypot(health.x, health.z));
    const ev = s.run(6);
    expect(of(ev, "shardTake").some((e) => e.unit === bot.id && e.kind === "health")).toBe(true);
  });

  it("a bot out of the fight goes to take a fallen team-mate's essence", () => {
    const s = scene(4, undefined, "duel", "grakk");
    const [bot, foe, mate, foe2] = s.units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    expect(mate.team).toBe(bot.team);
    for (const u of [foe, foe2]) immortal(u);
    place(bot, -6, 10);
    place(mate, -1, 12);
    place(foe, 10, -12);
    place(foe2, 12, -10);
    mate.energy = 60;
    hurt(s.ctx, mate, mate.hp + 1000, foe, { exact: true });
    expect(s.state.essences).toHaveLength(1);
    bot.hp = bot.maxHp - 40;
    const ev = s.run(4);
    expect(of(ev, "essenceTake").some((e) => e.unit === bot.id && e.energy > 0)).toBe(true);
  });

  it("a bot in a fight does not leave it for a shard", () => {
    const s = scene(2, "classic", "duel", "pyra");
    const [bot, foe] = s.units as [ChampionUnit, ChampionUnit];
    immortal(foe);
    shardsOut(s);
    const energy = s.state.shards.find((sh) => sh.kind === "energy" && sh.x > 0)!;
    // The energy shard is close and the bot could use it, but the enemy is in sight and within its reach.
    // (No crate between them: the bot would be shooting that open.)
    for (const o of s.state.obstacles) if (o.kind === "crate") o.alive = false;
    place(bot, 13.5, -6);
    place(foe, 13.5, 3);
    expect(Math.hypot(energy.x - bot.x, energy.z - bot.z)).toBeLessThan(8);
    let nearest = Infinity;
    for (let i = 0; i < 12; i++) {
      s.run(0.25);
      nearest = Math.min(nearest, Math.hypot(energy.x - bot.x, energy.z - bot.z));
    }
    expect(energy.alive).toBe(true);
    expect(nearest).toBeGreaterThan(3);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  it("a melee bot goes round the wooden barrier in front of its spawn: it cannot shoot it down", () => {
    const s = scene(2, "classic", "duel", "grakk");
    const [bot, foe] = s.units as [ChampionUnit, ChampionUnit];
    immortal(foe);
    const wood = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    place(bot, arena.spawns[0].x, arena.spawns[0].z);
    place(foe, arena.spawns[1].x, arena.spawns[1].z);
    // The barrier is on the straight line between them. Past it within a few seconds, and it still stands whole.
    let passed = -1;
    for (let i = 0; i < 16 && passed < 0; i++) {
      s.run(0.25);
      if (bot.z < wood.z - 1.5) passed = (i + 1) * 0.25;
    }
    expect(passed).toBeGreaterThan(0);
    expect(passed).toBeLessThanOrEqual(2.5);
    expect(wood.hp).toBe(wood.maxHp);
  });

  it("a bot leans toward the dais while it keeps its range", () => {
    const s = scene(2, "classic", "duel", "pyra");
    const [bot, foe] = s.units as [ChampionUnit, ChampionUnit];
    immortal(foe);
    // The enemy holds the middle; the bot starts at the far end of its range, where nothing but the lean moves it in.
    place(foe, 0, 0);
    place(bot, 4.6, 11.1);
    const from = Math.hypot(bot.x, bot.z);
    s.run(6);
    expect(Math.hypot(bot.x, bot.z)).toBeLessThan(from - 1.5);
  });
});
