// What is kept of a match once it is over (ADR 0068): who won, who left, what each champion did. Pure: game.ts hands it
// the match, accounts.ts sends it to the database (supabase/migrations: `record_match` reads these names).

import { masteryXp, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import type { RoomFormat } from "@smash/protocol";
import { TICK_DT, championOfSlot, type PlayerStats, type Team } from "@smash/sim";
import type { ServerMatch } from "./match.ts";

export interface PlayerResult {
  slot: number;
  team: Team;
  /** Null: a bot, or a player without an account. */
  account: string | null;
  bot: boolean;
  name: string;
  champion: ChampionId;
  /** Null: neither won nor lost (a team-mate left and the match stopped). */
  won: boolean | null;
  left: boolean;
  stats: Omit<PlayerStats, "unit">;
}

export interface MatchResult {
  arena: ArenaId;
  teamSize: number;
  vs: RoomFormat["vs"];
  difficulty: BotDifficulty | null;
  /** A quick match, not a room. */
  quick: boolean;
  /** Played out, not stopped by somebody leaving. */
  finished: boolean;
  winner: Team | null;
  /** Rounds won by team 0 and by team 1. */
  score: [number, number];
  seconds: number;
  players: PlayerResult[];
}

/** What the match adds to a player's mastery of its champion (ADR 0070): as `champions_played` will count it. */
export const masteryGain = (result: MatchResult, player: PlayerResult): number =>
  player.left ? 0 : masteryXp({ vs: result.vs, rounds: result.score[0] + result.score[1], wins: player.won ? 1 : 0 });

/** What the room played, and whose each slot is. */
export interface MatchSetting {
  format: RoomFormat;
  quick: boolean;
  arena: ArenaId;
  /** The account of each slot that has one. */
  accounts: ReadonlyMap<number, string>;
}

/**
 * The result of a match that is over, or null when there is nothing to keep: it stopped before the fight began, or
 * with nobody there to blame (`ServerMatch.left`).
 *
 * Leaving is losing: whoever left loses and the other team wins. Its own team-mates, left without a match, neither win
 * nor lose. With leavers on both teams nobody wins.
 */
export function matchResult(match: ServerMatch, setting: MatchSetting): MatchResult | null {
  const { state, config } = match;
  const finished = match.decided;
  if (!finished && match.left.length === 0) return null;
  const teamOf = (slot: number): Team => championOfSlot(state, slot)!.team;
  const leavers = new Set(finished ? [] : match.left);
  const losing = new Set([...leavers].map(teamOf));
  let winner: Team | null;
  if (finished) winner = state.winner === -1 ? null : state.winner;
  else winner = losing.size === 1 ? (losing.has(0) ? 1 : 0) : null;

  // An account plays one seat. Two pages of one browser share an account: neither's match counts for it, or a player
  // could win against themselves.
  const seats = new Map<string, number>();
  for (const account of setting.accounts.values()) seats.set(account, (seats.get(account) ?? 0) + 1);

  const bots = new Set(config.bots ?? []);
  return {
    arena: setting.arena,
    teamSize: setting.format.size,
    vs: setting.format.vs,
    difficulty: setting.format.vs === "bots" ? (config.difficulty ?? null) : null,
    quick: setting.quick,
    finished,
    winner,
    score: [state.score[0], state.score[1]],
    seconds: Math.round(match.ticks * TICK_DT),
    players: config.champions.map((champion, slot): PlayerResult => {
      const unit = championOfSlot(state, slot)!;
      const { unit: _unit, ...stats } = state.stats.players.find((p) => p.unit === unit.id)!;
      const account = setting.accounts.get(slot) ?? null;
      const left = leavers.has(slot);
      return {
        slot,
        team: unit.team,
        account: account !== null && seats.get(account) === 1 ? account : null,
        bot: bots.has(slot),
        name: config.playerNames?.[slot] ?? "",
        champion,
        won: left ? false : winner === null ? null : winner === unit.team ? true : finished ? false : null,
        left,
        stats,
      };
    }),
  };
}
