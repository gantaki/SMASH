// The match score (GAME_DESIGN §2 "Match score"): what each champion did over the match, counted from the events of
// every tick. It lives in MatchState so it is deterministic and reaches an online guest with the host's snapshots.
// The weights are content (`score` in packages/content/src/score.ts).

import { score as rulesOf, type StatusId } from "@smash/content";
import type { SimEvent } from "./events.ts";
import type { MatchState, Team } from "./state.ts";
import { TICK_DT } from "./tick.ts";

export interface PlayerStats {
  /** The champion's unit id. */
  unit: number;
  /** Damage dealt to enemy champions: what got through plus what a shield took. */
  damage: number;
  /** Health healed on yourself or an ally, plus damage your shields and guards took off a hit. */
  protection: number;
  /** Seconds of control put on enemy champions, weighted by how hard it is (score.control). */
  control: number;
  kills: number;
  deaths: number;
}

/** A stretch of control credited to `source`: taken back if the status comes off before `until`. */
interface ControlSpan {
  target: number;
  status: StatusId;
  source: number;
  from: number;
  until: number;
  weight: number;
}

export interface MatchStats {
  players: PlayerStats[];
  /** Who won each round so far, in order: a team, or -1 for a round both teams lost at once (replayed). */
  rounds: (Team | -1)[];
  /** Ledgers, by target unit id: the last enemy champion that hurt it, who gave its shield, its guard. */
  lastHit: Record<number, number>;
  shield: Record<number, number>;
  guard: Record<number, number>;
  control: ControlSpan[];
}

export function createStats(state: Pick<MatchState, "units">): MatchStats {
  const players = state.units
    .filter((u) => u.kind === "champion")
    .map((u) => ({ unit: u.id, damage: 0, protection: 0, control: 0, kills: 0, deaths: 0 }));
  return { players, rounds: [], lastHit: {}, shield: {}, guard: {}, control: [] };
}

const teamOf = (state: MatchState, id: number): Team | null => {
  const u = state.units.find((v) => v.id === id && v.kind === "champion");
  return u ? u.team : null;
};

/** Takes back the control on `target` (one status, or all of them) that was credited past `at`. */
function refund(stats: MatchStats, at: number, target: number | null, status: StatusId | null = null): void {
  stats.control = stats.control.filter((s) => {
    if ((target !== null && s.target !== target) || (status !== null && s.status !== status)) return true;
    if (s.until > at) {
      const p = stats.players.find((v) => v.unit === s.source);
      if (p) p.control -= (s.until - Math.max(s.from, at)) * s.weight;
    }
    return false;
  });
}

/** Folds one tick's events into `state.stats`. Called by step() at the end of every tick of a match. */
export function recordStats(state: MatchState, events: readonly SimEvent[]): void {
  const stats = state.stats;
  const now = state.tick * TICK_DT;
  const player = (id: number) => stats.players.find((p) => p.unit === id);
  // Spans that ran their whole length are settled: nothing can take them back any more.
  if (stats.control.length) stats.control = stats.control.filter((s) => s.until > now);
  // A shield that breaks is reported before the hit that broke it: who gave it is forgotten after the whole tick.
  const ended: [Record<number, number>, number][] = [];
  for (const e of events) {
    switch (e.t) {
      case "damage": {
        if (e.targetKind !== "champion") break;
        const team = teamOf(state, e.target);
        if (e.absorbed > 0) {
          const giver = player(stats.shield[e.target] ?? -1);
          if (giver && teamOf(state, giver.unit) === team) giver.protection += e.absorbed;
        }
        if (e.reduced > 0) {
          // A guard is credited to whoever gave it; a reduction without one is the champion's own stance.
          const giver = player(stats.guard[e.target] ?? e.target);
          if (giver && teamOf(state, giver.unit) === team) giver.protection += e.reduced;
        }
        const src = player(e.source);
        if (src && teamOf(state, src.unit) !== team) {
          src.damage += e.amount + e.absorbed;
          stats.lastHit[e.target] = src.unit;
        }
        break;
      }
      case "heal": {
        const src = player(e.source);
        if (src && teamOf(state, e.unit) === teamOf(state, src.unit)) src.protection += e.amount;
        break;
      }
      case "status": {
        for (const [id, ledger] of [["shield", stats.shield], ["guard", stats.guard]] as const) {
          if (e.status !== id || e.source < 0) continue;
          ledger[e.unit] = e.source;
          // A new one put on after the old one ended in this same tick stays.
          for (let i = ended.length - 1; i >= 0; i--) if (ended[i]![0] === ledger && ended[i]![1] === e.unit) ended.splice(i, 1);
        }
        if (e.status === "brace") break;
        const weight = rulesOf.control[e.status];
        const team = teamOf(state, e.unit);
        const src = player(e.source);
        if (!weight || team === null || !src || teamOf(state, src.unit) === team) break;
        // Only the time this application adds past what is already credited on the target counts.
        let covered = now;
        for (const s of stats.control) if (s.target === e.unit && s.status === e.status) covered = Math.max(covered, s.until);
        const until = now + e.duration;
        if (until <= covered) break;
        stats.control.push({ target: e.unit, status: e.status, source: src.unit, from: covered, until, weight });
        src.control += (until - covered) * weight;
        break;
      }
      case "statusEnd":
        if (e.status === "shield") ended.push([stats.shield, e.unit]);
        if (e.status === "guard") ended.push([stats.guard, e.unit]);
        refund(stats, now, e.unit, e.status);
        break;
      case "death": {
        const dead = player(e.unit);
        if (!dead) break;
        dead.deaths++;
        const killer = player(stats.lastHit[e.unit] ?? -1);
        if (killer) killer.kills++;
        // Death clears every status without a statusEnd event.
        refund(stats, now, e.unit);
        delete stats.lastHit[e.unit];
        delete stats.shield[e.unit];
        delete stats.guard[e.unit];
        break;
      }
      case "roundEnd":
        stats.rounds.push(e.winner);
        refund(stats, now, null);
        stats.lastHit = {};
        stats.shield = {};
        stats.guard = {};
        break;
    }
  }
  for (const [ledger, unit] of ended) delete ledger[unit];
}

/** A player's score: one number to compare who did the most (score in content). */
export function scoreOf(p: PlayerStats): number {
  return Math.round(
    p.damage * rulesOf.perDamage + p.protection * rulesOf.perProtection + p.control * rulesOf.perControlSecond + p.kills * rulesOf.perKill,
  );
}

export interface SummaryRow extends PlayerStats {
  champion: string;
  team: Team;
  /** The player slot (index in config.players). */
  slot: number;
  score: number;
  mvp: boolean;
}

/**
 * The end-of-match table: one row a champion, by team and then by score. The MVP is the best score on the winning
 * team (on both teams when there is no winner).
 */
export function summarizeMatch(state: MatchState): SummaryRow[] {
  const rows: SummaryRow[] = [];
  for (const p of state.stats.players) {
    const u = state.units.find((v) => v.id === p.unit);
    if (!u || u.kind !== "champion") continue;
    rows.push({ ...p, champion: u.champion, team: u.team, slot: u.slot, score: scoreOf(p), mvp: false });
  }
  rows.sort((a, b) => a.team - b.team || b.score - a.score);
  const pool = rows.filter((r) => state.winner === -1 || r.team === state.winner);
  const best = pool.reduce<SummaryRow | null>((m, r) => (!m || r.score > m.score ? r : m), null);
  if (best && best.score > 0) best.mvp = true;
  return rows;
}
