// What the game server offers the menu beyond a room's match (ADR 0058): the lobby's numbers, the list of rooms, the
// room this player is in with its seats and spectators, the quick-match queue. useServerRoom.ts gives it; the P2P room
// (useOnlineRoom.ts) has none, and the menu then offers only its old lobby.

import type { ArenaId, ChampionId } from "@smash/content";
import type { LobbyStats, Master, MasteryXp, PlayerId, RoomSetup, RoomState, RoomSummary, TeamSize } from "@smash/protocol";

export interface QueueState {
  size: TeamSize;
  /** When the search began, performance.now() (ms). */
  since: number;
}

/** The player's mastery (ADR 0070), and what the last match that counted gave. */
export interface PlayerMastery {
  xp: MasteryXp;
  gained?: { matchId: number; champion: ChampionId; xp: number };
}

/** The board of everyone's mastery (ADR 0071), the most experience first; `players` null: the server does not know now. */
export interface Masters {
  players: readonly Master[] | null;
  /** This player's place in it, from 0. */
  me?: number;
}

export interface ServerLobby {
  /** Connected to the server and welcomed. */
  up: boolean;
  /** The server was tried and could not be reached (the menu shows it offline and tries again by itself). */
  down: boolean;
  stats: LobbyStats | null;
  /** The public rooms, newest first, while the list is asked for. */
  rooms: readonly RoomSummary[];
  /** The room this player is in, as the server last reported it. */
  room: RoomState | null;
  myId: PlayerId | null;
  queue: QueueState | null;
  /** A quick match was found: its match starts at this time, performance.now() (ms). */
  foundUntil: number | null;
  /** The player's own mastery; null without an account, or until the server has said. */
  mastery: PlayerMastery | null;
  /** Everyone's mastery as last asked for; null while nothing has come. */
  masters: Masters | null;
  /** The player's name, kept in this browser (playerName.ts). */
  name: string;
  setName(name: string): void;
  /** The menu is open: the server sends the lobby's numbers and rooms meanwhile. */
  setBrowsing(on: boolean): void;
  /** Asks the server for `masters`; what is there already stays until the answer. */
  askMasters(): void;
  createRoom(setup: RoomSetup): void;
  joinRoom(code: string): void;
  /** Takes a free seat on a team, or (null) gives the seat up to watch. */
  sit(team: 0 | 1 | null): void;
  /** The host's changes to its room. */
  configure(setup: RoomSetup): void;
  /** The host starts a room against bots. */
  start(): void;
  findMatch(size: TeamSize, arenas: readonly ArenaId[]): void;
  cancelSearch(): void;
}
