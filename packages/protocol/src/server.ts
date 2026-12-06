// What the client and the authoritative server say to each other (ADR 0051).
//
// One WebSocket per player (`/play`) carries the room (create, join, picks, ready, rematch, chat), the setup of a
// WebRTC connection to the server, and the match's control messages. The match's own traffic (the players' commands
// and the server's snapshots) goes over that WebRTC connection's data channels, on UDP; until they open, or if they
// never do, it goes over the WebSocket instead (`in`, `snap`).

import type { ArenaId, BotDifficulty, ChampionId } from "@smash/content";
import type { ChatChannel, ChatPacket } from "./chat.ts";
import type { NetInput, OnlineMatchConfig, OnlineMode, PingPacket } from "./net.ts";
import type { PlayerId } from "./index.ts";

/** The WebSocket path of the game server. */
export const PLAY_PATH = "/play";

/**
 * The data channels to the server, negotiated by both sides (no in-band announcement). `inp`: the player's commands
 * (the last few in each packet) and pings, both ways, unordered and never resent. `snap`: the server's snapshots,
 * reliable and ordered (they are deltas).
 */
export const SERVER_CHANNELS = {
  input: { label: "inp", id: 100 },
  snap: { label: "snap", id: 101 },
} as const;

/** A player as the room shows it to everyone in it. */
export interface RoomPlayer {
  id: PlayerId;
  name: string;
  champion: ChampionId;
  ready: boolean;
  /** At the end of a match: wants to play again. */
  rematch: boolean;
}

export interface RoomState {
  code: string;
  /** The player who made the room: picks what it plays (mode, arena, bots' level). */
  hostId: PlayerId;
  mode: OnlineMode;
  players: RoomPlayer[];
  /** The id of the match being played or last played, 0 before the first. */
  matchId: number;
  /** A match is being played (its loading screen included). */
  playing: boolean;
}

/** What the host's menu says the room plays: sent with its ready and its rematch. */
export interface RoomSettings {
  arena?: ArenaId;
  difficulty?: BotDifficulty;
}

/** Commands, the latest last; the server plays those it has not had yet. */
export interface InputBundle {
  t: "in";
  inputs: NetInput[];
}

export type ClientMessage =
  | { t: "hello"; version: number; name: string }
  | { t: "create"; champion: ChampionId; mode: OnlineMode }
  | { t: "join"; code: string; champion: ChampionId }
  | { t: "pick"; champion: ChampionId }
  | ({ t: "ready"; ready: boolean } & RoomSettings)
  /** The host changes what the room plays (takes back everyone's ready). */
  | { t: "mode"; mode: OnlineMode }
  | ({ t: "rematch"; ready: boolean; champion?: ChampionId } & RoomSettings)
  | { t: "leave" }
  | { t: "chat"; channel: ChatChannel; text: string }
  /** The loading screen is done (ADR 0028). */
  | { t: "loaded"; matchId: number }
  /** A snapshot was missed: the next one is full. */
  | { t: "resync"; matchId: number }
  | InputBundle
  | ({ t: "ping" } & PingPacket)
  /** WebRTC setup: the answer to the server's offer, or one of the player's ICE candidates. */
  | { t: "rtc"; sdp?: string; candidate?: string; mid?: string };

export type ServerErrorCode = "bad_version" | "bad_message" | "room_not_found" | "room_full" | "not_in_room" | "not_host";

export type ServerMessage =
  | { t: "welcome"; playerId: PlayerId; version: number }
  | { t: "room"; room: RoomState }
  /** The room was left (by this player, or closed). */
  | { t: "left" }
  /** A match starts: its loading screen comes up; `slot` is the player's own. */
  | ({ t: "matchStart"; slot: number } & OnlineMatchConfig)
  /** Everyone has loaded (or the wait is over): the fight starts. */
  | { t: "go"; matchId: number }
  /** A snapshot, over the WebSocket while the data channel is not open. */
  | { t: "snap"; snap: unknown }
  | ({ t: "pong" } & PingPacket)
  | ({ t: "chat"; from: string } & ChatPacket)
  /** WebRTC setup: the server's offer, or one of its ICE candidates. */
  | { t: "rtc"; sdp?: string; type?: string; candidate?: string; mid?: string }
  | { t: "error"; code: ServerErrorCode; message: string };
