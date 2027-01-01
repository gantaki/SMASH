// A player's history as the database gives it (`my_profile` in supabase/migrations) and what the profile counts of it.
// The database keeps champions and arenas by id, and may hold some this build no longer has.

import { isArenaId, isChampionId, type ArenaId, type ChampionId } from "@smash/content";
import type { Opponents } from "@smash/protocol";

export interface Tally {
  won: number;
  lost: number;
}

export interface ChampionRecord extends Tally {
  champion: ChampionId;
  vs: Opponents;
}

/** Another account met in matches against players. */
export interface Rival {
  name: string;
  /** On opposite teams: matches won against them and lost to them. */
  beat: number;
  lostTo: number;
  /** On the same team. */
  wonWith: number;
  lostWith: number;
}

export interface PastPlayer {
  name: string;
  champion: ChampionId | null;
  bot: boolean;
  left: boolean;
  me: boolean;
  ally: boolean;
}

export interface PastMatch {
  id: string;
  /** Milliseconds since 1970. */
  endedAt: number;
  arena: ArenaId | null;
  size: number;
  vs: Opponents;
  /** Null: neither won nor lost (a team-mate left). */
  won: boolean | null;
  /** The player left it. */
  left: boolean;
  /** Played out, not stopped by somebody leaving. */
  finished: boolean;
  /** "us : them". */
  score: [number, number];
  players: PastPlayer[];
}

export interface Profile {
  champions: ChampionRecord[];
  rivals: Rival[];
  recent: PastMatch[];
}

const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const opponents = (v: unknown): Opponents => (v === "bots" ? "bots" : "players");
const champion = (v: unknown): ChampionId | null => (typeof v === "string" && isChampionId(v) ? v : null);

export function readProfile(raw: unknown): Profile {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    champions: list(r.champions).flatMap((c) => {
      const id = champion(c.champion);
      return id ? [{ champion: id, vs: opponents(c.vs), won: count(c.won), lost: count(c.lost) }] : [];
    }),
    rivals: list(r.rivals).map((o) => ({ name: text(o.name), beat: count(o.beat), lostTo: count(o.lostTo), wonWith: count(o.wonWith), lostWith: count(o.lostWith) })),
    recent: list(r.recent).map((m) => {
      const score = Array.isArray(m.score) ? m.score : [];
      return {
        id: text(m.id),
        endedAt: Date.parse(text(m.endedAt)) || 0,
        arena: typeof m.arena === "string" && isArenaId(m.arena) ? m.arena : null,
        size: count(m.size),
        vs: opponents(m.vs),
        won: typeof m.won === "boolean" ? m.won : null,
        left: m.left === true,
        finished: m.finished === true,
        score: [count(score[0]), count(score[1])],
        players: list(m.players).map((p) => ({ name: text(p.name), champion: champion(p.champion), bot: p.bot === true, left: p.left === true, me: p.me === true, ally: p.ally === true })),
      };
    }),
  };
}

/** The champions' records against these opponents, most played first. */
export const recordsAgainst = (p: Profile, vs: Opponents): ChampionRecord[] =>
  p.champions.filter((c) => c.vs === vs).sort((a, b) => b.won + b.lost - (a.won + a.lost) || b.won - a.won);

export const total = (records: readonly Tally[]): Tally => records.reduce((sum, r) => ({ won: sum.won + r.won, lost: sum.lost + r.lost }), { won: 0, lost: 0 });

/** Whole percent of matches won; null before the first. */
export const winRate = ({ won, lost }: Tally): number | null => (won + lost === 0 ? null : Math.round((100 * won) / (won + lost)));
