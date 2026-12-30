// The match score (docs/GAME_DESIGN.md §2 "Match score"): damage, protection, control and kills, each credited to the right
// champion from the sim's own events, and the MVP picked from them.
import { describe, expect, it } from "vitest";
import { rules, score, type AbilitySlot } from "@smash/content";
import { TICK_DT, createMatch, createRng, emptyInput, runBotMatch, scoreOf, step, summarizeLastRound, summarizeMatch, summarizeRounds, type ChampionUnit, type MatchState, type SimEvent } from "./index.ts";
import { tryCast } from "./abilities.ts";
import { shoveImpact } from "./impact.ts";
import { heal, hurt, knock, stun } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { foldEvents, recordStats } from "./stats.ts";
import { applyStatus, removeStatus } from "./status.ts";
import { BOT_MATCH_TIMEOUT_MS } from "./testLimits.ts";

/** A 2v2 in the middle of a fight: a and b (team 0) against c and d (team 1). */
function scene(hero = "pyra") {
  const state = createMatch({
    testGround: true,
    seed: 1,
    mode: "duel",
    players: [hero, "grakk", "hush", "cairn"].map((champion) => ({ champion, controller: "human" as const })),
  });
  state.phase = "fight";
  const [a, c, b, d] = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  // Each blow goes through the sim's own functions; what they emit is folded in as step() would.
  const run = (fn: (ctx: Ctx) => void) => {
    const ctx: Ctx = { state, events: [], rng: createRng(1), dt: TICK_DT };
    fn(ctx);
    foldEvents(state, ctx.events);
    return ctx.events;
  };
  // Time passes in the real sim (statuses run down, control is counted), with nobody pressing anything.
  const wait = (seconds: number) => {
    for (let i = Math.round(seconds / TICK_DT); i > 0; i--) step(state, []);
  };
  const of = (u: ChampionUnit) => state.stats.players.find((p) => p.unit === u.id)!;
  return { state, a: a!, b: b!, c: c!, d: d!, run, wait, of };
}

describe("per-player details", () => {
  function lane(hero: string) {
    const s = scene(hero);
    for (const [unit, x, z] of [[s.a, -6, 4.5], [s.b, -6, -5], [s.c, -2, 4.5], [s.d, 2, 4.5]] as const) {
      Object.assign(unit, { x, z, energy: 100 });
    }
    const press = (slot: AbilitySlot, x = 3, z = 4.5, ex = false) =>
      step(s.state, [{ ...emptyInput(), press: [slot], ex: ex ? [slot] : [], aim: { x, z } }]);
    const wait = (seconds: number) => {
      for (let i = Math.round(seconds / TICK_DT); i > 0; i--) step(s.state, [{ ...emptyInput(), aim: s.a.aim }]);
    };
    return { ...s, press, wait, row: s.of(s.a) };
  }

  it.each(["quill", "lune", "tally"])("credits one LMB release for a fan, volley or EX drum on %s", hero => {
    const s = lane(hero);
    s.c.x = -4;
    s.press("primary", 3, 4.5, hero === "tally");
    s.wait(1);
    expect(s.c.hp).toBeLessThan(s.c.maxHp);
    expect(s.row).toMatchObject({ basicCasts: 1, basicHits: 1 });
  });

  it("counts a piercing RMB once even when two champions take different damage", () => {
    const s = lane("tally");
    s.press("secondary");
    s.wait(1.4);
    expect(s.c.maxHp - s.c.hp).toBe(28);
    expect(s.d.maxHp - s.d.hp).toBe(21);
    expect(s.row).toMatchObject({ heavyCasts: 1, heavyHits: 1 });
  });

  it("keeps separate release ticks for overlapping shots through a snapshot", () => {
    const s = lane("tally");
    s.state.tuning.projectileSpeed = 0.2;
    s.press("primary");
    s.wait(0.18);
    s.press("primary");
    s.wait(0.08);
    expect(s.row).toMatchObject({ basicCasts: 2, basicHits: 0 });
    const snapshot = JSON.parse(JSON.stringify(s.state)) as MatchState;
    for (let i = 0; i < 55; i++) step(snapshot, []);
    expect(snapshot.stats.players[0]).toMatchObject({ basicCasts: 2, basicHits: 2 });
  });

  it("a miss, manual cancellation, switch and refused button have distinct outcomes", () => {
    const s = lane("pyra");
    s.press("primary", -6, 10);
    s.wait(1);
    s.press("secondary");
    step(s.state, [{ ...emptyInput(), cancel: true }]);
    s.press("secondary");
    s.press("mobility");
    s.wait(0.5);
    s.press("mobility");
    expect(s.row).toMatchObject({ basicCasts: 1, basicHits: 0, heavyCasts: 0, manualCancels: 1, replacements: 1 });
  });

  it("counts Fault Line as a heavy attack", () => {
    const s = lane("cairn");
    s.press("secondary");
    s.wait(1.2);
    expect(s.row).toMatchObject({ heavyCasts: 1, heavyHits: 1 });
  });

  it.each(["solara"])("excludes utility RMB from %s's accuracy", hero => {
    const s = lane(hero);
    s.press("secondary");
    s.wait(0.6);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(0);
    expect(s.row.heavyCasts).toBe(0);
  });

  it("a control cloud can hit an enemy after its first pulse and does not count a heal", () => {
    const s = lane("hush");
    s.b.z = 4.5;
    s.b.x = -4;
    s.b.hp -= 15;
    s.press("secondary", -6);
    s.wait(0.8);
    expect(s.row).toMatchObject({ heavyCasts: 1, heavyHits: 0, ultimateHealing: 0 });
    s.c.x = -5;
    s.wait(0.1);
    expect(s.row.heavyHits).toBe(1);
  });

  it("retains an ultimate's direct damage but counts each enemy only once across ticks", () => {
    const s = lane("grakk");
    s.c.x = -4;
    s.d.x = -8;
    s.press("ultimate");
    s.wait(0.8);
    expect(s.row).toMatchObject({ ultimates: 1, ultimateTargets: 2, ultimateDamage: 42 });
    expect(s.row.damage).toBe(s.row.ultimateDamage);
    s.press("mobility");
    s.wait(0.6);
    expect(s.row.ultimateDamage).toBe(42);
  });

  it("credits each Run to Ground bite while the hound stays on the same enemy", () => {
    const s = lane("borza");
    s.d.z = -6;
    s.press("ultimate", s.c.x);
    s.wait(2.7);
    expect(s.row.ultimateTargets).toBe(1);
    expect(s.row.ultimateDamage).toBeGreaterThan(10);
    expect(s.row.ultimateDamage).toBeCloseTo(s.c.maxHp - s.c.hp);
  });

  it("counts only effective healing from Vigil, keeps control targets separate from healing", () => {
    const s = lane("hush");
    s.b.x = -4;
    s.b.z = 3;
    s.b.hp -= 3;
    s.press("ultimate");
    s.wait(1.2);
    expect(s.row).toMatchObject({ ultimateTargets: 1, ultimateHealing: 3, ultimateDamage: 0 });
  });

  it("counts the first block once even if the stance catches multiple attacks", () => {
    const s = lane("grakk");
    s.press("q");
    s.wait(0.2);
    s.run(ctx => {
      for (let i = 0; i < 3; i++) hurt(ctx, s.a, 8, s.c, { from: s.c, shot: true });
    });
    expect(s.row).toMatchObject({ defenses: 1, defensesTriggered: 1 });
  });

  it.each([
    ["shield", 10, 10, false, 1], ["shield", 10, 9, false, 0], ["shield", 10, 20, false, 0],
    ["shield", 10, 11, true, 0], ["guard", 0.5, 14, false, 1], ["bubble", 12, 15, false, 0],
  ] as const)("credits only lethal damage prevented by an ally (%s %s vs %s, self %s)", (id, amount, damage, self, expected) => {
    const s = lane("trill");
    s.b.hp = 10;
    s.run(ctx => {
      applyStatus(ctx, s.b, { id, amount, duration: 2 }, { source: self ? s.b : s.a });
      hurt(ctx, s.b, damage, s.c);
    });
    expect(s.row.saves).toBe(expected);
    expect(s.of(s.b).saves).toBe(0);
  });

  it("credits a link that took a killing blow down, once, to the champion who gave it", () => {
    const s = lane("solara");
    s.b.hp = 10;
    s.b.z = 2;
    s.press("q", s.b.x, s.b.z);
    s.wait(0.2);
    s.run(ctx => { hurt(ctx, s.b, 14, s.c); });
    expect(s.b.hp).toBeCloseTo(1.6);
    expect(s.row.saves).toBe(1);
  });
});

describe("end-screen details", () => {
  it("credits the interrupt and the hard impact separately, never a soft bump", () => {
    const s = scene();
    for (const body of ["hard", "soft"] as const) {
      s.run((ctx) => {
        expect(tryCast(ctx, s.a, "secondary")).toBe(true);
        knock(ctx, s.a, 1, 0, 4, 0.2, s.c);
        shoveImpact(ctx, s.a, { nx: -1, nz: 0, depth: 0, solid: { what: "wall" }, body, spiked: false });
      });
      s.wait(2);
    }
    expect(s.of(s.c)).toMatchObject({ slams: 1, interrupts: 2 });
    expect(s.of(s.a)).toMatchObject({ slams: 0, interrupts: 0 });
  });

  it("counts only credited enemy interruptions and triggered counters, without changing score", () => {
    const s = scene();
    s.run((ctx) => {
      expect(tryCast(ctx, s.a, "secondary")).toBe(true);
      stun(ctx, s.a, 1, s.c);
    });
    foldEvents(s.state, [
      { t: "channelEnd", unit: s.a.id, by: s.c.id },
      { t: "channelEnd", unit: s.a.id },
      { t: "channelEnd", unit: s.a.id, by: s.b.id },
      { t: "castCancel", unit: s.a.id, reason: "cancelled", slot: "secondary", abilityId: "pyra.fireball" },
      { t: "counter", unit: s.c.id, attacker: s.a.id },
      { t: "counterBroken", unit: s.c.id, attacker: s.a.id },
      { t: "companionDeath", unit: s.a.companion, killer: s.c.id },
      { t: "companionDeath", unit: s.b.companion, killer: s.a.id },
    ]);
    expect(s.of(s.c)).toMatchObject({ counters: 1, interrupts: 2, companionsKilled: 1 });
    expect(s.of(s.a).companionsKilled).toBe(0);
    expect(s.of(s.b).interrupts).toBe(0);
    expect(scoreOf(s.of(s.c))).toBe(0);
  });

  it("records paid R and EX only when they fire and splits them by round", () => {
    const s = scene();
    s.a.energy = rules.energy.max;
    s.run((ctx) => expect(tryCast(ctx, s.a, "companion")).toBe(true));
    foldEvents(s.state, [{ t: "roundEnd", winner: 0, score: [1, 0] }, { t: "phase", phase: "countdown", round: 2 }]);
    s.run((ctx) => expect(tryCast(ctx, s.a, "mobility", true)).toBe(true));
    expect(s.of(s.a).exEnergy).toBe(0);
    s.wait(0.5);
    foldEvents(s.state, [{ t: "roundEnd", winner: 0, score: [2, 0] }, { t: "matchEnd", winner: 0, score: [2, 0] }]);
    expect(s.of(s.a)).toMatchObject({ commandEnergy: rules.energy.commandCost, exEnergy: rules.energy.exCost });
    expect(summarizeRounds(s.state).map(rows => rows.find(r => r.unit === s.a.id))).toMatchObject([
      { commandEnergy: rules.energy.commandCost, exEnergy: 0 },
      { commandEnergy: 0, exEnergy: rules.energy.exCost },
    ]);
  });
});

describe("match score", () => {
  it("credits damage to enemy champions to the one who dealt it", () => {
    const s = scene();
    expect([s.a.team, s.b.team, s.c.team, s.d.team]).toEqual([0, 0, 1, 1]);
    s.run((ctx) => hurt(ctx, s.c, 30, s.a, { exact: true }));
    s.run((ctx) => hurt(ctx, s.a, 12, s.d, { exact: true }));
    expect(s.of(s.a).damage).toBe(30);
    expect(s.of(s.d).damage).toBe(12);
    expect(s.of(s.b).damage).toBe(0);
  });

  it("credits only actual shield absorption when an enemy bubble covers the same ally", () => {
    const s = scene();
    s.run((ctx) => applyStatus(ctx, s.a, { id: "shield", duration: 4, amount: 20 }, { source: s.b }));
    s.run((ctx) => applyStatus(ctx, s.a, { id: "bubble", duration: 4, amount: 25 }, { source: s.d }));
    s.run((ctx) => hurt(ctx, s.a, 20, s.d, { exact: true }));
    expect(s.of(s.b).protection).toBe(0);
    s.run((ctx) => hurt(ctx, s.a, 10, s.d, { exact: true }));
    expect(s.of(s.b).protection).toBe(5);
    expect(s.of(s.d).damage).toBe(30);
  });

  it("counts a heal on an ally and what an ally's shield took as protection", () => {
    const s = scene();
    s.run((ctx) => applyStatus(ctx, s.a, { id: "shield", duration: 3, amount: 20 }, { source: s.b }));
    s.run((ctx) => hurt(ctx, s.a, 30, s.c, { exact: true }));
    // The shield's 20 is the giver's protection; the attacker still dealt all 30.
    expect(s.of(s.b).protection).toBe(20);
    expect(s.of(s.c).damage).toBe(30);
    let healed = 0;
    s.run((ctx) => (healed = heal(ctx, s.a, 6, s.b)));
    expect(healed).toBeGreaterThan(0);
    expect(s.of(s.b).protection).toBe(20 + healed);
    // Healing an enemy is no protection.
    s.run((ctx) => hurt(ctx, s.c, 20, s.a, { exact: true }));
    s.run((ctx) => heal(ctx, s.c, 5, s.b));
    expect(s.of(s.b).protection).toBe(20 + healed);
  });

  it("forgets the giver of a shield an uncredited one replaced", () => {
    const s = scene();
    s.run((ctx) => applyStatus(ctx, s.a, { id: "shield", duration: 3, amount: 20 }, { source: s.b }));
    s.run((ctx) => applyStatus(ctx, s.a, { id: "shield", duration: 3, amount: 20 }));
    s.run((ctx) => hurt(ctx, s.a, 30, s.c, { exact: true }));
    expect(s.of(s.b).protection).toBe(0);
  });

  it("counts control by the time it held, at the strongest weight, once", () => {
    const s = scene();
    const close = (u: ChampionUnit, v: number) => expect(s.of(u).control).toBeCloseTo(v, 1);
    s.run((ctx) => stun(ctx, s.c, 1, s.a));
    s.wait(0.5);
    close(s.a, 0.5);
    // b's longer stun takes over: the rest of the time is b's.
    s.run((ctx) => stun(ctx, s.c, 1, s.b));
    s.wait(1.2);
    close(s.a, 0.5);
    close(s.b, 1);
    // A slow under a stun adds nothing: the stun is the stronger.
    s.run((ctx) => stun(ctx, s.d, 1, s.a));
    s.run((ctx) => applyStatus(ctx, s.d, { id: "slow", duration: 1, amount: 0.5 }, { source: s.b }));
    s.wait(1.2);
    close(s.a, 1.5);
    close(s.b, 1);
    // A slow alone counts its weight times its strength.
    s.run((ctx) => applyStatus(ctx, s.d, { id: "slow", duration: 1, amount: 0.5 }, { source: s.b }));
    s.wait(1.2);
    close(s.b, 1 + score.control.slow! * 0.5);
    // Cleansed after half a second: the rest is never counted.
    s.run((ctx) => stun(ctx, s.c, 2, s.a));
    s.wait(0.5);
    s.run((ctx) => removeStatus(ctx, s.c, "stun", "cleansed"));
    s.wait(1);
    close(s.a, 2);
  });

  it("counts no control outside a fight", () => {
    const s = scene();
    s.run((ctx) => stun(ctx, s.c, 2, s.a));
    s.state.phase = "roundEnd";
    for (let i = 0; i < 60; i++) recordStats(s.state, []);
    expect(s.of(s.a).control).toBe(0);
  });

  it("gives the kill to the last enemy that hurt the champion, and stops its control at the death", () => {
    const s = scene();
    s.run((ctx) => stun(ctx, s.c, 2, s.b));
    s.run((ctx) => hurt(ctx, s.c, 10, s.b, { exact: true }));
    s.wait(0.5);
    const events: SimEvent[] = s.run((ctx) => hurt(ctx, s.c, 999, s.a, { exact: true }));
    expect(events.some((e) => e.t === "death" && e.unit === s.c.id)).toBe(true);
    expect(s.of(s.a).kills).toBe(1);
    expect(s.of(s.b).kills).toBe(0);
    expect(s.of(s.c).deaths).toBe(1);
    s.wait(1);
    expect(s.of(s.b).control).toBeCloseTo(0.5, 1);
  });

  it("scores by the content's weights and names the best of the winning team MVP", () => {
    const s = scene();
    s.run((ctx) => hurt(ctx, s.c, 40, s.a, { exact: true }));
    s.run((ctx) => hurt(ctx, s.a, 80, s.d, { exact: true }));
    s.run((ctx) => stun(ctx, s.c, 1, s.b));
    s.wait(1.2);
    expect(scoreOf(s.of(s.a))).toBe(40 * score.perDamage);
    expect(Math.abs(scoreOf(s.of(s.b)) - score.control.stun! * score.perControlSecond)).toBeLessThanOrEqual(1);
    (s.state as MatchState).winner = 0;
    const rows = summarizeMatch(s.state);
    expect(rows.map((r) => r.team)).toEqual([0, 0, 1, 1]);
    // d scored the most, but on the losing team.
    expect(rows.filter((r) => r.mvp).map((r) => r.unit)).toEqual([s.a.id]);
  });

  it("splits the score by round, a round's closing delay counted in it, its MVP on the team that won it", () => {
    const s = scene();
    s.run((ctx) => hurt(ctx, s.c, 40, s.a, { exact: true }));
    foldEvents(s.state, [
      { t: "roundEnd", winner: 0, score: [1, 0] },
      { t: "phase", phase: "roundEnd", round: 1 },
    ]);
    // A blow that lands while the round is closing is still that round's.
    s.run((ctx) => hurt(ctx, s.c, 5, s.a, { exact: true }));
    foldEvents(s.state, [{ t: "phase", phase: "countdown", round: 2 }]);
    s.run((ctx) => hurt(ctx, s.a, 30, s.d, { exact: true }));
    s.run((ctx) => hurt(ctx, s.c, 10, s.a, { exact: true }));
    foldEvents(s.state, [
      { t: "roundEnd", winner: 1, score: [1, 1] },
      { t: "phase", phase: "roundEnd", round: 2 },
      { t: "matchEnd", winner: 1, score: [1, 1] },
    ]);
    const rounds = summarizeRounds(s.state);
    expect(rounds).toHaveLength(2);
    const dealt = (r: number, u: ChampionUnit) => rounds[r]!.find((row) => row.unit === u.id)!.damage;
    expect([dealt(0, s.a), dealt(0, s.d)]).toEqual([45, 0]);
    expect([dealt(1, s.a), dealt(1, s.d)]).toEqual([10, 30]);
    expect(rounds[0]!.filter((r) => r.mvp).map((r) => r.unit)).toEqual([s.a.id]);
    expect(rounds[1]!.filter((r) => r.mvp).map((r) => r.unit)).toEqual([s.d.id]);
    // The match table is still the whole match.
    expect(summarizeMatch(s.state).find((r) => r.unit === s.a.id)!.damage).toBe(55);
  });

  it("gives the round just decided its own table while it closes, for the round card", () => {
    const s = scene();
    s.run((ctx) => hurt(ctx, s.c, 40, s.a, { exact: true }));
    expect(summarizeLastRound(s.state)).toBeNull();
    foldEvents(s.state, [
      { t: "roundEnd", winner: 0, score: [1, 0] },
      { t: "phase", phase: "roundEnd", round: 1 },
    ]);
    const first = summarizeLastRound(s.state)!;
    expect(first.find((r) => r.unit === s.a.id)!.damage).toBe(40);
    expect(first.filter((r) => r.mvp).map((r) => r.unit)).toEqual([s.a.id]);
    foldEvents(s.state, [{ t: "phase", phase: "countdown", round: 2 }]);
    expect(summarizeLastRound(s.state)).toBeNull();
    s.run((ctx) => hurt(ctx, s.a, 30, s.d, { exact: true }));
    foldEvents(s.state, [
      { t: "roundEnd", winner: 1, score: [1, 1] },
      { t: "phase", phase: "roundEnd", round: 2 },
    ]);
    // The second round alone: what the first gave is not in it.
    const second = summarizeLastRound(s.state)!;
    expect(second.find((r) => r.unit === s.a.id)!.damage).toBe(0);
    expect(second.filter((r) => r.mvp).map((r) => r.unit)).toEqual([s.d.id]);
  });

  it("matches the damage events of a whole bot match and stays deterministic", () => {
    const champions = ["pyra", "quill", "hush", "grakk"];
    const dealt = new Map<number, number>();
    const play = (track: boolean) => {
      let last: MatchState | null = null;
      runBotMatch({
        seed: 7,
        champions,
        onEvent: (e, state) => {
          last = state;
          if (!track || e.t !== "damage" || e.targetKind !== "champion" || e.source < 0) return;
          const team = (id: number) => state.units.find((u) => u.id === id)!.team;
          if (team(e.source) !== team(e.target)) dealt.set(e.source, (dealt.get(e.source) ?? 0) + e.amount + e.absorbed);
        },
      });
      return last! as MatchState;
    };
    const state = play(true);
    expect(state.phase).toBe("matchEnd");
    for (const p of state.stats.players) expect(p.damage).toBeCloseTo(dealt.get(p.unit) ?? 0, 6);
    const total = (k: "kills" | "deaths") => state.stats.players.reduce((n, p) => n + p[k], 0);
    expect(total("deaths")).toBeGreaterThan(0);
    expect(total("kills")).toBeLessThanOrEqual(total("deaths"));
    expect(state.stats.players.some((p) => p.control > 0)).toBe(true);
    expect(summarizeMatch(state).filter((r) => r.mvp)).toHaveLength(1);
    // The round history adds up to the final score.
    expect(([0, 1] as const).map((t) => state.stats.rounds.filter((w) => w === t).length)).toEqual(state.score);
    // One table a round, and the rounds add up to the match.
    const rounds = summarizeRounds(state);
    expect(rounds).toHaveLength(state.stats.rounds.length);
    for (const p of state.stats.players) {
      for (const k of Object.keys(p) as (keyof typeof p)[]) {
        if (k === "unit") continue;
        const sum = rounds.reduce((n, rows) => n + rows.find((r) => r.unit === p.unit)![k], 0);
        expect(sum, k).toBeCloseTo(p[k], 6);
      }
    }
    expect(play(false).stats).toEqual(state.stats);
    // Two whole 2v2 bot matches.
  }, BOT_MATCH_TIMEOUT_MS);
});
