// What the client and the authoritative server say to each other (ADR 0051).
//
// One WebSocket per player (`/play`) carries the room (create, join, picks, ready, rematch, chat), the setup of a
// WebRTC connection to the server, and the match's control messages. The match's own traffic (the players' commands
// and the server's snapshots) goes over that WebRTC connection's data channels, on UDP; until they open, or if they
// never do, it goes over the WebSocket instead (`in`, `snap`).

import type { ArenaId, BotDifficulty, ChampionId } from "@smash/content";
import type { ChampionPick } from "./lobby.ts";
import type { ChatChannel, ChatPacket } from "./chat.ts";
import type { LobbyStats, RoomFormat, RoomSummary, RoomVisibility, TeamSize } from "./lobby.ts";
import type { InputPacket } from "./inputPacket.ts";
import type { OnlineMatchConfig, PingPacket } from "./net.ts";
import type { PlayerId } from "./index.ts";

/** The WebSocket path of the game server. */
export const PLAY_PATH = "/play";

/**
 * The data channels to the server, negotiated by both sides (no in-band announcement), both unordered and never
 * resent. `inp`: the player's commands (the last few in each packet, with the newest snapshot it applied) and pings,
 * both ways. `snap`: the server's snapshots, each a delta from one the player confirmed (ADR 0063).
 */
export const SERVER_CHANNELS = {
  input: { label: "inp", id: 100 },
  snap: { label: "snap", id: 101 },
} as const;

/**
 * How long the server holds a dropped player's seat (in the room and in its match) for it to come back with its
 * resume token, in milliseconds (ADR 0055). Meanwhile the match is paused (`hold`) and the other player is told.
 */
export const RESUME_GRACE_MS = 30_000;

/**
 * The close code the server gives a player's old connection when a newer one took its seat (`resume`): the page that
 * had it must not reconnect and take it back, or two pages would take it from each other in turn.
 */
export const CLOSE_TAKEN_OVER = 4002;

/** Players on the board of everyone's mastery, at most. */
export const MASTERS_SHOWN = 500;

/** A player as the room shows it to everyone in it. */
export interface RoomPlayer {
  id: PlayerId;
  name: string;
  /** Its pick: a champion, or the random pick (`RANDOM_PICK`), drawn when a match starts and shown to nobody before. */
  champion: ChampionPick;
  ready: boolean;
  /** At the end of a match: wants to play again. */
  rematch: boolean;
  /** Lost its connection: the server holds its seat for this many more milliseconds (as the message left). */
  away?: number;
  /**
   * Its side: team 0 or 1 (against bots, every seated player is team 0), or null for a spectator: whoever joins a room
   * starts there and takes a free seat on a team. A team's seats are its players in list order.
   */
  team: 0 | 1 | null;
  /** Its mastery of the champion it picked (ADR 0070); not there for a random pick or a player without an account. */
  level?: number;
}

/** A player's mastery: the experience it has of each champion it has played (ADR 0070; content's `masteryLevel`). */
export type MasteryXp = Readonly<Partial<Record<ChampionId, number>>>;

/** A player on the board of everyone's mastery (ADR 0071): the name they last played under, and their experience. */
export interface Master {
  name: string;
  xp: MasteryXp;
}

/**
 * What a client saw of the connection it lost, sent with `resume` so the server's log says why players drop (a tab
 * in the background, a network that changed, a server that stopped answering).
 */
export interface DropReport {
  /** The WebSocket's close code as the client saw it (1006: closed without a word, as a network drop is). */
  closeCode?: number;
  /** The tab was hidden when the connection closed. */
  hidden?: boolean;
  /** How long the tab had been hidden by then, in milliseconds. */
  hiddenMs?: number;
  /** The browser said it was offline at some point between the drop and the resume. */
  wentOffline?: boolean;
  /** Attempts before this one. */
  attempt?: number;
  /** The page was loaded again (a reload, or a tab the browser had discarded) and resumes from storage. */
  reloaded?: boolean;
}

export interface RoomState {
  code: string;
  name: string;
  visibility: RoomVisibility;
  /** The player who made the room: picks what it plays (format, arena, bots' level). */
  hostId: PlayerId;
  format: RoomFormat;
  arena: ArenaId;
  difficulty: BotDifficulty;
  players: RoomPlayer[];
  /** The id of the match being played or last played, 0 before the first. */
  matchId: number;
  /** The last match reached its result before the room reopened. */
  decided?: boolean;
  /** A match is being played (its loading screen included). */
  playing: boolean;
}

/** What the host's menu says the room plays: sent with its ready and its rematch, or alone (`settings`). */
export interface RoomSettings {
  arena?: ArenaId;
  difficulty?: BotDifficulty;
}

/** What the host can change in its room (`settings`); a format change takes back everyone's ready and seats them again. */
export interface RoomSetup extends RoomSettings {
  format?: RoomFormat;
  name?: string;
  visibility?: "public" | "private";
}


export type ClientMessage =
  /** The first message on a socket; said again later, it only changes the player's name. */
  | { t: "hello"; version: number; name: string }
  /**
   * In place of `hello` on a new connection: the player that held `token` (from its `welcome`) comes back to its seat.
   * `matchId`: the match the client still has (0 for none, as after a reload): another one is sent to it again.
   */
  | {
      t: "resume";
      version: number;
      token: string;
      matchId: number;
      report?: DropReport;
      /**
       * Take the seat only if its player is away: a token kept by another tab (localStorage) must not take over a
       * page that is still playing. The tab's own token (a drop, a reload) takes over a connection the server still
       * thinks open.
       */
      ifAway?: boolean;
    }
  | ({ t: "create"; champion: ChampionPick } & RoomSetup)
  | { t: "join"; code: string; champion: ChampionPick }
  | { t: "pick"; champion: ChampionPick }
  | ({ t: "ready"; ready: boolean } & RoomSettings)
  /** The host changes what the room plays (a format change takes back everyone's ready). */
  | ({ t: "settings" } & RoomSetup)
  /** The player takes a free seat on a team, or goes to the spectators (null). */
  | { t: "team"; team: 0 | 1 | null }
  /** The host starts a room against bots with whoever is seated (rooms against players start on everyone's ready). */
  | { t: "start" }
  /** The menu shows the room list (`on`) or stopped showing it: the server sends `rooms` while it is shown. */
  | { t: "browse"; on: boolean }
  /** The menu opened the board of everyone's mastery: answered with `masters`, by a server whose welcome has `accounts`. */
  | { t: "masters" }
  /** Joins the quick-match queue for a match of this team size against players, in one of these arenas (none: any). */
  | { t: "queue"; size: TeamSize; arenas?: ArenaId[]; champion: ChampionPick }
  | { t: "unqueue" }
  | ({ t: "rematch"; ready: boolean; champion?: ChampionPick } & RoomSettings)
  | { t: "leave" }
  | { t: "chat"; channel: ChatChannel; text: string }
  /** The loading screen is done (ADR 0028). */
  | { t: "loaded"; matchId: number }
  /** A snapshot was missed: the next one is full. */
  | { t: "resync"; matchId: number }
  /** Commands, the latest last, and the newest snapshot applied (inputPacket.ts, ADR 0063). */
  | InputPacket
  | ({ t: "ping" } & PingPacket)
  /**
   * Whose this player is: its account's access token (ADR 0068), said any time after hello to a server whose welcome
   * has `accounts`. Never answered: a player without an account, or with a token that does not hold, plays all the same.
   */
  | { t: "auth"; token: string }
  /**
   * WebRTC setup: the answer to the server's offer, or one of the player's ICE candidates. `packed`, with the answer: the
   * page can unpack, so the snapshots on the data channel are to come as raw deflate (ADR 0072).
   */
  | { t: "rtc"; sdp?: string; packed?: boolean; candidate?: string; mid?: string };

/** `resume_failed`: no seat is held for that token (the wait is over, or the server restarted). */
/**
 * `team_full`: that team has no free seat. `cannot_start`: nobody is seated, or a seated player is away. `room_playing`:
 * the room cannot be changed while its match is played.
 */
export type ServerErrorCode =
  | "bad_version"
  | "bad_message"
  | "room_not_found"
  | "room_full"
  | "room_playing"
  | "not_in_room"
  | "not_host"
  | "team_full"
  | "cannot_start"
  | "resume_failed";

export type ServerMessage =
  /**
   * `token`: secret, kept by the client to come back after a drop (`resume`); never shown to anyone else. `accounts`:
   * the server keeps the matches of players with an account, and takes `auth`.
   */
  | { t: "welcome"; playerId: PlayerId; version: number; token: string; accounts?: true }
  /** The connection took back the seat of the player that held the token: from now on it is `playerId`. */
  | { t: "resumed"; playerId: PlayerId }
  | { t: "room"; room: RoomState }
  /** The room was left (by this player, or closed). */
  | { t: "left" }
  /** The public rooms, while the player browses (`browse`), sent again when they change. */
  | { t: "rooms"; rooms: RoomSummary[] }
  /** Players online, searching and rooms open: sent on `browse` and with each list, and to the queue. */
  | { t: "lobby"; stats: LobbyStats }
  /** In the quick-match queue (`queued`: since when, on the server's clock, ms), or out of it. */
  | { t: "queue"; queued: boolean; size?: TeamSize; since?: number }
  /**
   * A quick match was found: the player is seated in its room (sent just before, `room`), and the match starts in
   * `inMs` (the splash), unless somebody leaves meanwhile.
   */
  | { t: "matchFound"; inMs: number }
  /** A match starts: its loading screen comes up; `slot` is the player's own. */
  | ({ t: "matchStart"; slot: number } & OnlineMatchConfig)
  /** Everyone has loaded (or the wait is over): the fight starts. */
  | { t: "go"; matchId: number }
  /**
   * The match is paused (`held`) while a player's connection is lost or its page loads the match again, and goes on
   * when it is back (ADR 0055). Nothing moves meanwhile: the server runs no tick, the players' pages none either.
   */
  | { t: "hold"; matchId: number; held: boolean }
  /**
   * The player's own mastery (ADR 0070): once its account is known, and after each match that added to it, with what
   * that match gave (`gained`).
   */
  | { t: "mastery"; xp: MasteryXp; gained?: { matchId: number; champion: ChampionId; xp: number } }
  /**
   * Everyone's mastery, the most experience first (the first `MASTERS_SHOWN`); null when it is not known now. `me`: the
   * place in it of the player asking.
   */
  | { t: "masters"; players: Master[] | null; me?: number }
  /** A snapshot, over the WebSocket while the data channel is not open. */
  | { t: "snap"; snap: unknown }
  | ({ t: "pong" } & PingPacket)
  /** `team`: the sender's (-1: a spectator), for the reader to tell its allies from the other side. */
  | ({ t: "chat"; from: string; team?: 0 | 1 | -1 } & ChatPacket)
  /** WebRTC setup: the server's offer, or one of its ICE candidates. */
  | { t: "rtc"; sdp?: string; type?: string; candidate?: string; mid?: string }
  | { t: "error"; code: ServerErrorCode; message: string };
