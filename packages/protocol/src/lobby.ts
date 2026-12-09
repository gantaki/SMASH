// What a room or a quick match plays (its format), how a room is listed, and the matchmaking queue's terms (ADR 0058).
// Shared by the authoritative server and the client; the P2P rooms keep their two modes (net.ts `OnlineMode`).

import { ARENA_IDS, getChampion, isArenaId, isChampionId, type ArenaId, type ChampionId } from "@smash/content";
import { sanitizeChatText } from "./chat.ts";
import type { OnlineMode } from "./net.ts";

/**
 * The random pick: a player who picks it plays a champion drawn when the match starts (by the server, as it draws the
 * bots' champions), and until then nobody knows which, the player included.
 */
export const RANDOM_PICK = "random";
/** What a player picked in a room or the queue: a champion, or the random pick. */
export type ChampionPick = ChampionId | typeof RANDOM_PICK;
/** A playable champion's id, or the random pick. */
export const isPlayablePick = (v: unknown): v is ChampionPick =>
  v === RANDOM_PICK || (typeof v === "string" && isChampionId(v) && getChampion(v).playable);

/** Champions on each team: a duel, 2v2 or 3v3 (the sim takes two, four or six players). */
export type TeamSize = 1 | 2 | 3;
export const TEAM_SIZES: readonly TeamSize[] = [1, 2, 3];
export const isTeamSize = (v: unknown): v is TeamSize => v === 1 || v === 2 || v === 3;

/** Who the room's players fight: other players (both teams are people), or bots (the players are one team). */
export type Opponents = "players" | "bots";
export const isOpponents = (v: unknown): v is Opponents => v === "players" || v === "bots";

export interface RoomFormat {
  size: TeamSize;
  vs: Opponents;
}

export const DEFAULT_FORMAT: RoomFormat = { size: 1, vs: "players" };

export const isRoomFormat = (v: unknown): v is RoomFormat =>
  typeof v === "object" && v !== null && isTeamSize((v as RoomFormat).size) && isOpponents((v as RoomFormat).vs);

/** Spectators a room holds besides its seats: newcomers wait there for a seat. */
export const ROOM_SPECTATORS = 6;

/** How many people a room of this format seats: both teams against players, one team against bots. */
export const seatsOf = (f: RoomFormat): number => (f.vs === "players" ? 2 * f.size : f.size);

/** How many seats a team has in this format: against bots, team 1 is all bots. */
export const teamSeatsOf = (f: RoomFormat, team: 0 | 1): number => (team === 1 && f.vs === "bots" ? 0 : f.size);

/** The team with a free seat that has fewer players (team 0 on a tie), or null when every seat is taken. */
export function freeTeamOf(f: RoomFormat, players: readonly { team: 0 | 1 | null }[]): 0 | 1 | null {
  const count = (team: 0 | 1) => players.filter((p) => p.team === team).length;
  const room = ([0, 1] as const).filter((team) => count(team) < teamSeatsOf(f, team));
  if (room.length === 0) return null;
  return room.reduce((best, team) => (count(team) < count(best) ? team : best));
}

/** The P2P rooms' two modes as formats: a duel is 1v1 against a player, co-op the two of them against two bots. */
export const formatOfMode = (mode: OnlineMode): RoomFormat => (mode === "coop" ? { size: 2, vs: "bots" } : { size: 1, vs: "players" });

/**
 * The simulation slot of a room's seat: team `team`, the `index`-th of its players. Slots alternate teams (even slots
 * team 0, odd team 1, `teamOfSlot` in the sim), so a team's players are slots team, team + 2, team + 4.
 */
export const slotOfSeat = (team: 0 | 1, index: number): number => 2 * index + team;

/** Who can see a room: anyone in the list, or only those given its code. A quick match's room is never listed. */
export type RoomVisibility = "public" | "private" | "matched";
export const isChosenVisibility = (v: unknown): v is "public" | "private" => v === "public" || v === "private";

export const ROOM_NAME_MAX_LENGTH = 28;

/** A room's name as the list shows it: one trimmed line, cut by characters; empty when nothing is left. */
export function sanitizeRoomName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return [...sanitizeChatText(raw)].slice(0, ROOM_NAME_MAX_LENGTH).join("");
}

/** A room as the list shows it, to whoever browses (only public rooms are listed). */
export interface RoomSummary {
  code: string;
  name: string;
  hostName: string;
  format: RoomFormat;
  arena: ArenaId;
  /** Who sits where: each seated player's team and pick, in seat order. */
  players: { team: 0 | 1; champion: ChampionPick }[];
  /** People watching, waiting for a seat. */
  spectators: number;
  /** A match is being played: whoever joins now waits in the room, as a spectator, for it to end. */
  playing: boolean;
}

/** What the menu shows of the server as a whole. */
export interface LobbyStats {
  /** Players connected (in a menu, a room or a match). */
  online: number;
  /** Players in the quick-match queue, by team size. */
  searching: Record<TeamSize, number>;
  /** Public rooms. */
  rooms: number;
}

/** The arenas a player is happy to play in a quick match: the known ones, each once; none or no known one is all. */
export function sanitizeArenaPool(raw: unknown): ArenaId[] {
  const pool = Array.isArray(raw) ? ARENA_IDS.filter((id) => raw.includes(id) && isArenaId(id)) : [];
  return pool.length > 0 ? pool : [...ARENA_IDS];
}

/**
 * The arena of a quick match: one of those every player's pool has, or, when no arena is in all of them, one of those
 * in any. `random` is in [0, 1).
 */
export function pickMatchArena(pools: readonly (readonly ArenaId[])[], random: () => number): ArenaId {
  const all = pools.length > 0 ? pools : [ARENA_IDS];
  const shared = ARENA_IDS.filter((id) => all.every((p) => p.includes(id)));
  const any = ARENA_IDS.filter((id) => all.some((p) => p.includes(id)));
  const from = shared.length > 0 ? shared : any.length > 0 ? any : ARENA_IDS;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))]!;
}

/** How long the "match found" splash stands before the match starts, in milliseconds. */
export const MATCH_FOUND_MS = 3000;
