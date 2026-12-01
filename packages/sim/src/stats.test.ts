// The match score (GAME_DESIGN §2 "Match score"): damage, protection, control and kills, each credited to the right
// champion from the sim's own events, and the MVP picked from them.
import { describe, expect, it } from "vitest";
import { score } from "@smash/content";
import { TICK_DT, createMatch, createRng, runBotMatch, scoreOf, summarizeMatch, type ChampionUnit, type MatchState, type SimEvent } from "./index.ts";
import { heal, hurt, stun } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { recordStats } from "./stats.ts";
import { applyStatus, removeStatus } from "./status.ts";

/** A 2v2 in the middle of a fight: a and b (team 0) against c and d (team 1). */
function scene() {
  const state = createMatch({
    seed: 1,
    mode: "duel",
    players: ["pyra", "grakk", "hush", "cairn"].map((champion) => ({ champion, controller: "human" as const })),
  });
  state.phase = "fight";
  const [a, c, b, d] = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  // Each blow goes through the sim's own functions; what they emit is folded in as step() would.
  const run = (fn: (ctx: Ctx) => void) => {
    const ctx: Ctx = { state, events: [], rng: createRng(1), dt: TICK_DT };
    fn(ctx);
    recordStats(state, ctx.events);
    return ctx.events;
  };
  const wait = (seconds: number) => (state.tick += Math.round(seconds / TICK_DT));
  const of = (u: ChampionUnit) => state.stats.players.find((p) => p.unit === u.id)!;
  return { state, a: a!, b: b!, c: c!, d: d!, run, wait, of };
}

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

  it("counts control by the time it held, weighted, without counting an overlap twice", () => {
    const s = scene();
    s.run((ctx) => stun(ctx, s.c, 1, s.a));
    s.wait(0.5);
    // b's stun overlaps a's last half second: only its last half second is new.
    s.run((ctx) => stun(ctx, s.c, 1, s.b));
    expect(s.of(s.a).control).toBeCloseTo(1);
    expect(s.of(s.b).control).toBeCloseTo(0.5);
    // Cleansed 0.25 s into b's own part: b keeps 0.25 s, a keeps all of its own second.
    s.wait(0.75);
    s.run((ctx) => removeStatus(ctx, s.c, "stun", "cleansed"));
    expect(s.of(s.a).control).toBeCloseTo(1);
    expect(s.of(s.b).control).toBeCloseTo(0.25);
    // A slow counts at its weight.
    s.run((ctx) => applyStatus(ctx, s.d, { id: "slow", duration: 2, amount: 0.3 }, { source: s.a }));
    expect(s.of(s.a).control).toBeCloseTo(1 + 2 * score.control.slow!);
  });

  it("gives the kill to the last enemy that hurt the champion, and takes back control cut short by its death", () => {
    const s = scene();
    s.run((ctx) => stun(ctx, s.c, 2, s.b));
    s.run((ctx) => hurt(ctx, s.c, 10, s.b, { exact: true }));
    s.wait(0.5);
    const events: SimEvent[] = s.run((ctx) => hurt(ctx, s.c, 999, s.a, { exact: true }));
    expect(events.some((e) => e.t === "death" && e.unit === s.c.id)).toBe(true);
    expect(s.of(s.a).kills).toBe(1);
    expect(s.of(s.b).kills).toBe(0);
    expect(s.of(s.c).deaths).toBe(1);
    expect(s.of(s.b).control).toBeCloseTo(0.5);
  });

  it("scores by the content's weights and names the best of the winning team MVP", () => {
    const s = scene();
    s.run((ctx) => hurt(ctx, s.c, 40, s.a, { exact: true }));
    s.run((ctx) => hurt(ctx, s.a, 80, s.d, { exact: true }));
    s.run((ctx) => stun(ctx, s.c, 1, s.b));
    expect(scoreOf(s.of(s.a))).toBe(40 * score.perDamage);
    expect(scoreOf(s.of(s.b))).toBe(Math.round(score.control.stun! * score.perControlSecond));
    (s.state as MatchState).winner = 0;
    const rows = summarizeMatch(s.state);
    expect(rows.map((r) => r.team)).toEqual([0, 0, 1, 1]);
    // d scored the most, but on the losing team.
    expect(rows.filter((r) => r.mvp).map((r) => r.unit)).toEqual([s.a.id]);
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
    expect(play(false).stats).toEqual(state.stats);
  });
});
