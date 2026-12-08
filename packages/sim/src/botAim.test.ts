import { describe, expect, it } from "vitest";
import { botDifficulty, getChampion, rules, type BotDifficulty } from "@smash/content";
import { TICK_DT, createMatch, emptyInput, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { hurt } from "./combat.ts";

const ctxOf = (state: MatchState, seed = 1): Ctx => ({ state, events: [], rng: createRng(seed), dt: TICK_DT });
const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.vx = 0;
  u.vz = 0;
};

/** A duel on the test ground, past the countdown: a bot (slot 0) of `difficulty` against a player who does nothing. */
function duel(bot: string, foe: string, difficulty: BotDifficulty = "normal", seed = 5) {
  const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: bot, controller: "bot", difficulty }, { champion: foe, controller: "human" }] });
  for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, emptyInput()]);
  const [b, p] = state.units.filter((u): u is ChampionUnit => u.kind === "champion") as [ChampionUnit, ChampionUnit];
  return { state, b, p, ai: state.bots[b.slot]! };
}

/** The first press of `slot` the bot makes within `ticks` decisions (the world standing still), or null. */
function firstPress(ctx: Ctx, b: ChampionUnit, slot: string, ticks: number, before?: () => void): PlayerInput | null {
  for (let i = 0; i < ticks; i++) {
    before?.();
    const input = botInput(ctx, b);
    if (input.press.includes(slot as never)) return input;
  }
  return null;
}

describe("Bot aim", () => {
  it("leads an enemy who has just turned the way they were walking: a turn is made out late", () => {
    const { state, b, p, ai } = duel("pyra", "pyra");
    place(b, -4, 3);
    place(p, 4, 3);
    // The enemy walked north, and has this moment turned south.
    const input = firstPress(ctxOf(state), b, "primary", 120, () => {
      ai.trackId = p.id;
      ai.trackVx = 0;
      ai.trackVz = 6;
      ai.think = 1;
      ai.aimError = 0;
      p.vz = -6;
    });
    expect(input).not.toBeNull();
    expect(input!.aim.z).toBeGreaterThan(p.z + 0.2);
  });

  it("makes the turn out after a while, and a harder bot sooner", () => {
    const madeOut = (difficulty: BotDifficulty): number => {
      const { state, p, ai, b } = duel("pyra", "pyra", difficulty);
      place(b, -4, 3);
      place(p, 4, 3);
      ai.trackId = p.id;
      ai.trackVz = 6;
      p.vz = -6;
      const ctx = ctxOf(state);
      for (let i = 0; i < Math.round(0.15 / TICK_DT); i++) {
        p.vz = -6;
        botInput(ctx, b);
      }
      return ai.trackVz;
    };
    // A moment on (0.15 s), the hard bot leads the new way; the easy one still the old.
    expect(madeOut("hard")).toBeLessThan(0);
    expect(madeOut("easy")).toBeGreaterThan(0);
    expect(botDifficulty.easy.tracking).toBeGreaterThan(botDifficulty.normal.tracking);
    expect(botDifficulty.normal.tracking).toBeGreaterThan(botDifficulty.hard.tracking);
  });

  it("misses a still enemy more often on easy than on hard (aim error)", () => {
    const spread = (difficulty: BotDifficulty): number => {
      let worst = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const { state, b, p, ai } = duel("pyra", "pyra", difficulty);
        place(b, -4, 3);
        place(p, 4, 3);
        ai.think = 0;
        const input = firstPress(ctxOf(state, seed), b, "primary", 1);
        if (input) worst = Math.max(worst, Math.abs(input.aim.z - p.z));
      }
      return worst;
    };
    const easy = spread("easy");
    // At 8 m the easy bot is off by more than a body and a bolt (it can miss a target that stands still); hard is not.
    expect(easy).toBeGreaterThan(getChampion("pyra").stats.radius + 0.44);
    expect(spread("hard")).toBeLessThan(easy / 2);
  });
});

describe("Bots use their whole kit", () => {
  it("a heal thrown at a hurt friend stays on the friend through its wind-up, not on the enemy", () => {
    const players = [{ champion: "hush", controller: "bot" as const }, ...["grakk", "pyra", "cairn"].map((champion) => ({ champion, controller: "human" as const }))];
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players });
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, emptyInput(), emptyInput(), emptyInput()]);
    const [bot, foe, ally, far] = state.units.filter((u): u is ChampionUnit => u.kind === "champion") as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    const pin = () => {
      place(ally, -3, 1);
      place(foe, 0, 7);
      place(far, -12, -8);
    };
    place(bot, -8, 4.5);
    pin();
    hurt(ctxOf(state), ally, 60, foe);
    const spawns: Extract<SimEvent, { t: "groundSpawn" }>[] = [];
    for (let i = 0; i < 400 && !spawns.some((e) => e.abilityId === "hush.moonpollen"); i++) {
      for (const e of step(state, [null, emptyInput(), emptyInput(), emptyInput()])) if (e.t === "groundSpawn") spawns.push(e);
      pin();
    }
    const heal = spawns.find((e) => e.abilityId === "hush.moonpollen");
    expect(heal).toBeDefined();
    expect(Math.hypot(heal!.x - ally.x, heal!.z - ally.z)).toBeLessThan(0.5);
  });

  it("Pyra's bot raises Flame Shield against a shot about to land", () => {
    let raised = false;
    for (let seed = 1; seed <= 12 && !raised; seed++) {
      const { state, b, p } = duel("pyra", "pyra", "hard", seed);
      place(b, -3, 2);
      place(p, 6, 2);
      // No way out but the shield, and nothing of its own under way when the shot comes.
      for (const s of ["primary", "secondary", "mobility", "e", "companion"] as const) b.cooldowns[s] = 99;
      const shoot = emptyInput();
      shoot.press = ["primary"];
      shoot.aim = { x: b.x, z: b.z };
      step(state, [null, shoot]);
      for (let i = 0; i < Math.round(1 / TICK_DT) && !raised; i++) {
        for (const e of step(state, [null, emptyInput()])) if ((e.t === "abilityFire" || e.t === "castStart") && e.unit === b.id && e.slot === "q") raised = true;
        place(p, 6, 2);
      }
    }
    expect(raised).toBe(true);
  });

  it("Pyra's bot lays Firewall between itself and a ranged enemy at the edge of its shot", () => {
    const { state, b, p } = duel("pyra", "lune", "hard");
    place(b, -4.75, 3);
    place(p, 4.75, 3);
    // Only the wall is free.
    for (const s of ["primary", "secondary", "q", "companion", "mobility"] as const) b.cooldowns[s] = 99;
    const input = firstPress(ctxOf(state), b, "e", 600);
    expect(input).not.toBeNull();
    expect(input!.aim.x).toBeGreaterThan(b.x);
    expect(input!.aim.x).toBeLessThan(p.x);
  });

  it("Tenebra's bot throws Jinx at an enemy in her reach whose way out is spent", () => {
    const { state, b, p } = duel("wick", "pyra", "hard");
    place(b, -3.5, 3);
    place(p, 3.5, 3);
    for (const s of ["primary", "secondary", "q", "companion", "mobility"] as const) b.cooldowns[s] = 99;
    p.cooldowns.mobility = 99;
    expect(firstPress(ctxOf(state), b, "e", 900)).not.toBeNull();
  });
});
