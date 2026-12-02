// Runs matches without a renderer: bot-vs-bot batches for balance checks and scripted scenarios for tests.

import type { ArenaId, BotDifficulty } from "@smash/content";
import type { SimEvent } from "./events.ts";
import { step } from "./match.ts";
import { createMatch, type MatchState } from "./state.ts";
import { TICK_DT } from "./tick.ts";

export interface MatchResult {
  winner: 0 | 1 | -1;
  score: [number, number];
  /** Fight time of each finished round, seconds. */
  roundTimes: number[];
  /** Damage dealt to champions, by the dealing team; index 2 = environment (zone, rifts). */
  damage: [number, number, number];
  /** Damage dealt by rifts and the zone alone is damage[2]; rounds that reached sudden death: */
  suddenDeathRounds: number;
  /** Champions slammed into something hard by a shove, over the whole match. */
  slams: number;
  /** Champions bumped into something light (wood) by a shove, over the whole match (ADR 0029). */
  bumps: number;
  ticks: number;
  events: Record<string, number>;
}

export interface BotMatchOptions {
  seed: number;
  /** Champion of each player slot: two for a duel, four for 2v2 (even slots are team 0, odd ones team 1). */
  champions: readonly string[];
  /** One difficulty for everyone, or one per team. */
  difficulty?: BotDifficulty | readonly [BotDifficulty, BotDifficulty];
  /** The stone arena when left out. */
  arena?: ArenaId;
  /** Safety cap in simulated seconds. */
  maxSeconds?: number;
  onEvent?: (e: SimEvent, state: MatchState) => void;
}

export function runBotMatch(opts: BotMatchOptions): MatchResult {
  const diff = opts.difficulty ?? "normal";
  const [d0, d1] = typeof diff === "string" ? [diff, diff] : diff;
  const state = createMatch({
    seed: opts.seed,
    mode: "duel",
    arena: opts.arena,
    players: opts.champions.map((champion, slot) => ({ champion, controller: "bot", difficulty: slot % 2 ? d1 : d0 })),
  });
  const result: MatchResult = { winner: -1, score: [0, 0], roundTimes: [], damage: [0, 0, 0], suddenDeathRounds: 0, slams: 0, bumps: 0, ticks: 0, events: {} };
  const champion = new Set(state.units.filter((u) => u.kind === "champion").map((u) => u.id));
  const teamOf = new Map(state.units.map((u) => [u.id, u.team]));
  const maxTicks = Math.round((opts.maxSeconds ?? 900) / TICK_DT);
  while (state.phase !== "matchEnd" && result.ticks < maxTicks) {
    const roundTime = state.roundTime;
    for (const e of step(state, [])) {
      result.events[e.t] = (result.events[e.t] ?? 0) + 1;
      if (e.t === "damage" && e.targetKind === "champion") result.damage[e.source < 0 ? 2 : (teamOf.get(e.source) ?? 2)] += e.amount;
      if (e.t === "roundEnd") result.roundTimes.push(Math.max(roundTime, state.roundTime));
      if (e.t === "suddenDeath") result.suddenDeathRounds++;
      if (e.t === "slam" && champion.has(e.unit)) result.slams++;
      if (e.t === "bump" && champion.has(e.unit)) result.bumps++;
      opts.onEvent?.(e, state);
    }
    result.ticks++;
  }
  result.winner = state.winner;
  result.score = [state.score[0], state.score[1]];
  return result;
}
