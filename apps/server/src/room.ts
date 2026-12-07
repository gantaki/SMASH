// A room of the authoritative server (ADR 0051): who is in it, what they picked, whether they are ready, and the
// match it plays next. Transport-free, so it can be tested without sockets; index.ts runs it, match.ts plays it.

import { getChampion, isArenaId, isChampionId, playableChampions, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import { guestSlotOf, pickCoopBots } from "@smash/netcode";
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  isBotDifficulty,
  isOnlineMode,
  isRoomCode,
  sanitizePlayerName,
  type OnlineMatchConfig,
  type OnlineMode,
  type PlayerId,
  type RoomPlayer,
  type RoomSettings,
  type RoomState,
} from "@smash/protocol";

/** Two players: a duel, or the two of them against two bots. */
export const ROOM_CAPACITY = 2;

export type JoinError = "room_not_found" | "room_full";

export const isPlayableChampion = (v: unknown): v is ChampionId =>
  typeof v === "string" && isChampionId(v) && getChampion(v).playable;

const FALLBACK_CHAMPION = (playableChampions[0]?.id ?? "pyra") as ChampionId;

/** A match the room starts: its config, and the slot each player plays. */
export interface MatchPlan {
  config: OnlineMatchConfig & { arena: ArenaId };
  slots: Map<PlayerId, number>;
}

export class Room {
  readonly players: RoomPlayer[] = [];
  mode: OnlineMode = "duel";
  private arena: ArenaId = "classic";
  private difficulty: BotDifficulty = "normal";
  matchId = 0;
  playing = false;
  /** Players whose connection dropped, and when (on the server's clock, ms) their seat stops being held (ADR 0055). */
  private readonly awayUntil = new Map<PlayerId, number>();

  constructor(readonly code: string, public hostId: PlayerId) {}

  /** `now`: the server's clock (ms), to say how long an away player's seat is still held. */
  state(now = 0): RoomState {
    return {
      code: this.code,
      hostId: this.hostId,
      mode: this.mode,
      players: this.players.map((p) => {
        const until = this.awayUntil.get(p.id);
        return until === undefined ? { ...p } : { ...p, away: Math.max(0, until - now) };
      }),
      matchId: this.matchId,
      playing: this.playing,
    };
  }

  get isEmpty(): boolean {
    return this.players.length === 0;
  }

  has(id: PlayerId): boolean {
    return this.players.some((p) => p.id === id);
  }

  add(id: PlayerId, name: string, champion: unknown): JoinError | null {
    if (this.has(id)) return null;
    // A match is not joined halfway: whoever comes in waits in the room for the next one (never, while it is full).
    if (this.players.length >= ROOM_CAPACITY) return "room_full";
    this.players.push({
      id,
      name: sanitizePlayerName(name),
      champion: isPlayableChampion(champion) ? champion : FALLBACK_CHAMPION,
      ready: false,
      rematch: false,
    });
    return null;
  }

  /** The player's connection dropped (`until`: when its seat stops being held), or it is back (null). */
  setAway(id: PlayerId, until: number | null): void {
    if (!this.has(id)) return;
    if (until === null) this.awayUntil.delete(id);
    else {
      this.awayUntil.set(id, until);
      // Nobody starts a match with a player who is not there.
      for (const p of this.players) p.ready = p.rematch = false;
    }
  }

  isAway(id: PlayerId): boolean {
    return this.awayUntil.has(id);
  }

  /** The player leaves; the next one in becomes the host. Everyone's ready is taken back. */
  remove(id: PlayerId): void {
    const at = this.players.findIndex((p) => p.id === id);
    if (at < 0) return;
    this.awayUntil.delete(id);
    this.players.splice(at, 1);
    if (this.hostId === id && this.players[0]) this.hostId = this.players[0].id;
    for (const p of this.players) p.ready = p.rematch = false;
  }

  pick(id: PlayerId, champion: unknown): boolean {
    const p = this.player(id);
    if (!p || !isPlayableChampion(champion)) return false;
    if (p.champion !== champion) p.rematch = false;
    p.champion = champion;
    p.ready = false;
    return true;
  }

  /** Returns whether everyone is ready now (the match starts). */
  setReady(id: PlayerId, ready: boolean, settings: RoomSettings = {}): boolean {
    const p = this.player(id);
    if (!p || this.playing) return false;
    p.ready = ready;
    if (id === this.hostId) this.applySettings(settings);
    return this.canStart("ready");
  }

  /** Only the host; takes back everyone's ready, so nobody starts a match they did not agree to. */
  setMode(id: PlayerId, mode: unknown): boolean {
    if (id !== this.hostId || this.playing || !isOnlineMode(mode)) return false;
    this.mode = mode;
    for (const p of this.players) p.ready = false;
    return true;
  }

  /** Returns whether everyone wants a rematch now (the match starts). */
  setRematch(id: PlayerId, ready: boolean, champion?: unknown, settings: RoomSettings = {}): boolean {
    const p = this.player(id);
    if (!p || this.playing || this.matchId === 0) return false;
    if (isPlayableChampion(champion)) p.champion = champion;
    p.rematch = ready;
    if (id === this.hostId) this.applySettings(settings);
    return this.canStart("rematch");
  }

  /** The next match: the host plays slot 0, the other the guest's slot (ADR 0017's layout, bots in co-op). */
  startMatch(random: () => number, seed: number): MatchPlan {
    const [host, other] = this.hostId === this.players[0]?.id ? this.players : [...this.players].reverse();
    if (!host || !other) throw new Error("A match needs two players");
    const otherSlot = guestSlotOf({ mode: this.mode });
    const bots = this.mode === "coop" ? pickCoopBots([host.champion, other.champion], random) : [];
    const champions = this.mode === "coop" ? [host.champion, bots[0]!, other.champion, bots[1]!] : [host.champion, other.champion];
    this.matchId++;
    this.playing = true;
    for (const p of this.players) p.ready = p.rematch = false;
    return {
      config: { matchId: this.matchId, seed, champions, mode: this.mode, difficulty: this.difficulty, arena: this.arena },
      slots: new Map([[host.id, 0], [other.id, otherSlot]]),
    };
  }

  /** The match ended (or was stopped): the room waits for a rematch. */
  endMatch(): void {
    this.playing = false;
    for (const p of this.players) p.ready = p.rematch = false;
  }

  private canStart(flag: "ready" | "rematch"): boolean {
    return !this.playing && this.awayUntil.size === 0 && this.players.length === ROOM_CAPACITY && this.players.every((p) => p[flag]);
  }

  private applySettings(settings: RoomSettings): void {
    if (settings.arena !== undefined && isArenaId(settings.arena)) this.arena = settings.arena;
    if (settings.difficulty !== undefined && isBotDifficulty(settings.difficulty)) this.difficulty = settings.difficulty;
  }

  private player(id: PlayerId): RoomPlayer | undefined {
    return this.players.find((p) => p.id === id);
  }
}

/** The rooms by code, and which room each player is in. */
export class RoomRegistry {
  private readonly rooms = new Map<string, Room>();
  private readonly playerRoom = new Map<PlayerId, Room>();

  constructor(private readonly randomInt: (n: number) => number) {}

  get roomCount(): number {
    return this.rooms.size;
  }

  roomOf(id: PlayerId): Room | undefined {
    return this.playerRoom.get(id);
  }

  create(id: PlayerId, name: string, champion: unknown, mode: unknown): Room {
    this.leave(id);
    const room = new Room(this.freshCode(), id);
    if (isOnlineMode(mode)) room.mode = mode;
    room.add(id, name, champion);
    this.rooms.set(room.code, room);
    this.playerRoom.set(id, room);
    return room;
  }

  join(code: string, id: PlayerId, name: string, champion: unknown): Room | JoinError {
    const room = isRoomCode(code) ? this.rooms.get(code) : undefined;
    if (!room) return "room_not_found";
    if (room.has(id)) return room;
    if (this.playerRoom.get(id) !== room) this.leave(id);
    const err = room.add(id, name, champion);
    if (err) return err;
    this.playerRoom.set(id, room);
    return room;
  }

  /** Returns the room the player left (closed when it is empty), if any. */
  leave(id: PlayerId): Room | null {
    const room = this.playerRoom.get(id);
    if (!room) return null;
    this.playerRoom.delete(id);
    room.remove(id);
    if (room.isEmpty) this.rooms.delete(room.code);
    return room;
  }

  private freshCode(): string {
    for (;;) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[this.randomInt(ROOM_CODE_ALPHABET.length)]!;
      if (!this.rooms.has(code)) return code;
    }
  }
}
