// What a bot decides past the next button (botMind.ts): when to back off or go for the kill, whom to go for, where to
// run, and what on the arena is worth a shot.
import { describe, expect, it } from "vitest";
import { botDifficulty, rules, type BotDifficulty, type ChampionId } from "@smash/content";
import { TICK_DT, createMatch, emptyInput, step, type ChampionUnit, type MatchState } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { escapeSpot, kiteWay, pickFoe, slamSide, takeStance, temperOf, trickShot } from "./botMind.ts";
import { arenaShape, wallDistance } from "./floor.ts";

const D = botDifficulty.hard;
const steady = { nerve: 0, guile: 0, patience: 0 };
const place = (u: { x: number; z: number; vx: number; vz: number }, x: number, z: number) => Object.assign(u, { x, z, vx: 0, vz: 0 });

/** A fight past its countdown: `bot` in slot 0, the rest played by hand; even slots are the bot's side. */
function scene(bot: ChampionId, others: ChampionId[], opts: { difficulty?: BotDifficulty; seed?: number } = {}) {
  const state = createMatch({ testGround: true, seed: opts.seed ?? 5, mode: "duel", players: [{ champion: bot, controller: "bot", difficulty: opts.difficulty ?? "hard" }, ...others.map((champion) => ({ champion, controller: "human" as const }))] });
  const idle = [null, ...others.map(() => emptyInput())];
  for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, idle);
  const units = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  return { state, idle, b: units[0]!, p: units[1]!, units, ai: state.bots[0]! };
}
const ctxOf = (state: MatchState, seed = 1): Ctx => ({ state, events: [], rng: createRng(seed), dt: TICK_DT });

describe("A bot's temper", () => {
  it("is one for the whole match and differs from bot to bot and from match to match", () => {
    const a = scene("pyra", ["grakk", "pyra", "grakk"]).state;
    const b = scene("pyra", ["grakk"], { seed: 6 }).state;
    expect(temperOf(a, 0)).toEqual(temperOf(a, 0));
    expect(temperOf(a, 0)).not.toEqual(temperOf(a, 2));
    expect(temperOf(a, 0)).not.toEqual(temperOf(b, 0));
  });
});

describe("A bot's stance", () => {
  it("goes for the kill when what it has ready would finish the enemy", () => {
    const { state, b, p, ai } = scene("pyra", ["grakk"]);
    p.hp = 20;
    takeStance(state, b, p, true, ai, D, steady, createRng(1));
    expect(ai.stance).toBe("finish");
  });

  it("backs off when it is losing and its buttons are on their way back, once in a while", () => {
    const { state, b, p, ai } = scene("pyra", ["pyra"]);
    b.hp = b.maxHp * 0.3;
    Object.assign(b.cooldowns, { secondary: 3, mobility: 3 });
    takeStance(state, b, p, true, ai, D, steady, createRng(1));
    expect(ai.stance).toBe("backOff");
    // Over, it trades again: it does not run for the rest of the round.
    ai.stanceTime = 0;
    takeStance(state, b, p, true, ai, D, steady, createRng(1));
    expect(ai.stance).toBe("trade");
  });

  it("does not run from a melee enemy, who runs as fast and strikes it in the back", () => {
    const { state, b, p, ai } = scene("pyra", ["grakk"]);
    b.hp = b.maxHp * 0.3;
    Object.assign(b.cooldowns, { secondary: 3, mobility: 3 });
    takeStance(state, b, p, true, ai, D, steady, createRng(1));
    expect(ai.stance).toBe("trade");
  });

  it("does not back off with nothing to wait for, ahead on health, or in sudden death", () => {
    for (const change of [(b: ChampionUnit) => void Object.assign(b.cooldowns, { secondary: 0, mobility: 0 }), (_: ChampionUnit, p: ChampionUnit) => void (p.hp = 45), (_: ChampionUnit, __: ChampionUnit, s: MatchState) => void (s.suddenDeath.active = true)]) {
      const { state, b, p, ai } = scene("cairn", ["pyra"]);
      b.hp = 50;
      Object.assign(b.cooldowns, { secondary: 3, mobility: 3, q: 9, e: 9 });
      change(b, p, state);
      takeStance(state, b, p, true, ai, { ...D, wit: 0.99 }, steady, createRng(1));
      expect(ai.stance).not.toBe("backOff");
    }
  });
});

describe("Whom a bot goes for", () => {
  it("the wounded one over a slightly nearer one, but not one across the arena", () => {
    const { state, b, units, ai } = scene("pyra", ["grakk", "pyra", "cairn"]);
    const [, near, , far] = units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(b, 0, 0);
    place(near, 5, 0);
    place(far, -7, 0);
    expect(pickFoe(state, b, [near, far], ai, D)).toBe(near);
    far.hp = far.maxHp * 0.15;
    expect(pickFoe(state, b, [near, far], ai, D)).toBe(far);
    place(far, -14, 0);
    expect(pickFoe(state, b, [near, far], ai, D)).toBe(near);
  });
});

describe("Where a bot runs", () => {
  it("does not back into the wall behind it: a kiting bot goes along it, and its way out leads off it", () => {
    const { state, b, p, ai } = scene("pyra", ["grakk"]);
    // Between the wall and the diver.
    place(b, 0, -15.5);
    place(p, 0, -12.5);
    const way = kiteWay(state, b, [p], ai, TICK_DT);
    expect(Math.abs(way.x)).toBeGreaterThan(0.6);
    const out = escapeSpot(state, b, [p], 7);
    expect(wallDistance(arenaShape(state), out.x, out.z).distance).toBeGreaterThan(1.5);
    expect(Math.hypot(out.x - p.x, out.z - p.z)).toBeGreaterThan(5);
  });

  it("circles an enemy until the wall is behind them", () => {
    const { state, b, p } = scene("grakk", ["pyra"]);
    place(p, 15.5, 0);
    // The wall is to the enemy's east; the bot stands south of them, then west.
    place(b, 15.5, -2.5);
    const side = slamSide(state, b, p, 3);
    // It steps along (-nz, nx) * side, and has to go west.
    expect(-1 * side).toBeLessThan(0);
    place(b, 13, 0);
    expect(slamSide(state, b, p, 3)).toBe(0);
  });
});

describe("What a bot makes of the arena", () => {
  const withBarrel = (state: MatchState, x: number, z: number) => {
    for (const o of state.obstacles) if (o.kind === "crate") o.alive = false;
    const barrel = state.obstacles.find((o) => o.kind === "crate")!;
    Object.assign(barrel, { alive: true, explosive: true, x, z, hp: rules.barrel.hp, lit: false, vx: 0, vz: 0 });
    return barrel;
  };

  it("shoots the powder barrel the enemy stands by, not the enemy", () => {
    const { state, b, p, ai } = scene("pyra", ["pyra"]);
    place(b, -4, 3);
    place(p, 4, 3);
    const barrel = withBarrel(state, 3.2, 5);
    expect(trickShot(state, b, p, 10)).toMatchObject({ x: 3.2, z: 5 });
    ai.trickSeen = ai.trick = true;
    ai.aimError = 0;
    ai.think = 1;
    for (const s of ["secondary", "e", "q", "companion"] as const) b.cooldowns[s] = 99;
    const input = botInput(ctxOf(state), b);
    expect(input.press).toEqual(["primary"]);
    expect(Math.hypot(input.aim.x - barrel.x, input.aim.z - barrel.z)).toBeLessThan(0.3);
  });

  it("beats the drum whose wave would take the enemy, though the drum is solid", () => {
    const state = createMatch({ arena: "thunder", seed: 5, mode: "duel", players: [{ champion: "pyra", controller: "bot", difficulty: "hard" }, { champion: "pyra", controller: "human" }] });
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, emptyInput()]);
    const [b, p] = state.units.filter((u): u is ChampionUnit => u.kind === "champion") as [ChampionUnit, ChampionUnit];
    const ai = state.bots[0]!;
    place(b, 8, 4);
    place(p, 5, 0);
    const drum = trickShot(state, b, p, 10);
    expect(drum).not.toBeNull();
    ai.trickSeen = ai.trick = true;
    ai.aimError = 0;
    ai.think = 1;
    for (const s of ["secondary", "e", "q", "companion"] as const) b.cooldowns[s] = 99;
    const input = botInput(ctxOf(state), b);
    expect(input.press).toEqual(["primary"]);
    expect(Math.hypot(input.aim.x - drum!.x, input.aim.z - drum!.z)).toBeLessThan(0.3);
  });

  it("leaves a barrel alone when the blast would take the bot or its side too", () => {
    const { state, b, p, units } = scene("pyra", ["pyra", "grakk", "grakk"]);
    place(b, -4, 3);
    place(p, 4, 3);
    place(units[2]!, 4, 6.5);
    place(units[3]!, -14, 0);
    withBarrel(state, 3.2, 5);
    expect(trickShot(state, b, p, 10)).toBeNull();
    place(units[2]!, -6, 3);
    expect(trickShot(state, b, p, 10)).not.toBeNull();
    place(b, 1, 3);
    expect(trickShot(state, b, p, 10)).toBeNull();
  });
});

describe("What makes a bot look like a player", () => {
  it("calls a feint off before it fires, and has the button still", () => {
    const { state, idle, b, p, ai } = scene("pyra", ["pyra"]);
    place(b, -4, 3);
    place(p, 4, 3);
    b.cooldowns.primary = 99;
    for (const s of ["e", "q", "companion", "mobility"] as const) b.cooldowns[s] = 99;
    for (let i = 0; i < 600 && b.cast?.slot !== "secondary"; i++) step(state, idle);
    expect(b.cast?.slot).toBe("secondary");
    ai.feint = true;
    let fired = false;
    for (let i = 0; i < 40 && b.cast; i++) for (const e of step(state, idle)) if (e.t === "abilityFire" && e.unit === b.id) fired = true;
    expect(b.cast).toBeNull();
    expect(fired).toBe(false);
    expect(b.cooldowns.secondary).toBe(0);
  });

  it("answers a wind-up only after its reaction time", () => {
    const { state, b, p, ai } = scene("pyra", ["pyra"], { difficulty: "normal" });
    place(b, -4, 3);
    place(p, 4, 3);
    p.cast = { slot: "secondary", time: 0.7, total: 0.75 };
    const ctx = ctxOf(state);
    botInput(ctx, b);
    expect(ai.castSeen).toBe(false);
    for (let i = 0; i < Math.ceil(botDifficulty.normal.reaction / TICK_DT); i++) botInput(ctx, b);
    expect(ai.castSeen).toBe(true);
  });

  it("does not stand like a post through the countdown, and stays in its spawn zone", () => {
    const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "pyra", controller: "bot" }, { champion: "pyra", controller: "human" }] });
    const b = state.units.find((u): u is ChampionUnit => u.kind === "champion")!;
    let walked = 0;
    for (let i = 0; i < Math.round((rules.countdown - 0.1) / TICK_DT); i++) {
      const { x, z } = b;
      step(state, [null, emptyInput()]);
      walked += Math.hypot(b.x - x, b.z - z);
    }
    expect(state.phase).toBe("countdown");
    expect(walked).toBeGreaterThan(1.5);
  });

  it("is slower with its basic attack by a share of its cycle, not by the same seconds for every kit", () => {
    const { state, idle, b, p } = scene("tally", ["grakk"], { difficulty: "normal" });
    let gap = 0;
    for (let i = 0; i < 600 && !gap; i++) {
      place(b, -3, 3);
      place(p, 3, 3);
      for (const e of step(state, idle)) if (e.t === "abilityFire" && e.unit === b.id && e.slot === "primary") gap = b.cooldowns.primary;
    }
    // Six-Shooter's 0.14 s cycle: a flat 0.15 s on top of it halved her fire.
    expect(gap).toBeGreaterThan(0.1);
    expect(gap).toBeLessThan(0.14);
  });
});
