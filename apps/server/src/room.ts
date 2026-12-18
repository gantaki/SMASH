// A room of the authoritative server (ADR 0051, ADR 0058): who is in it and on which team, what they picked, whether
// they are ready, what the room plays (its format, arena, bots) and the match it plays next. Transport-free, so it can
// be tested without sockets; game.ts runs it, match.ts plays it.

import { isArenaId, playableChampions, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import { pickBots } from "@smash/netcode";
import {
  DEFAULT_FORMAT,
  RANDOM_PICK,
  ROOM_SPECTATORS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  isBotDifficulty,
  isChosenVisibility,
  isPlayablePick,
  isRoomCode,
  isRoomFormat,
  sanitizePlayerName,
  sanitizeRoomName,
  seatsOf,
  slotOfSeat,
  type ChampionPick,
  type OnlineMatchConfig,
  type PlayerId,
  type RoomFormat,
  type RoomPlayer,
  type RoomSettings,
  type RoomSetup,
  type RoomState,
  type RoomSummary,
  type RoomVisibility,
} from "@smash/protocol";

export type JoinError = "room_not_found" | "room_full";
/** Why a host's change was refused: not the host, or a match runs. */
/** Why a change of the room was refused: not the host, a match being played, or a quick match's room (fixed). */
export type SetupError = "not_host" | "playing" | "matched";

const FALLBACK_CHAMPION = (playableChampions[0]?.id ?? "pyra") as ChampionId;

/** The random picks among a match's slots, each replaced by a champion drawn among those not picked (in place). */
export function resolvePicks(slots: (ChampionPick | null)[], random: () => number): void {
  const randomSlots = slots.flatMap((c, slot) => (c === RANDOM_PICK ? [slot] : []));
  if (randomSlots.length === 0) return;
  const picked = slots.filter((c): c is ChampionId => c !== null && c !== RANDOM_PICK);
  const drawn = pickBots(picked, randomSlots.length, random);
  randomSlots.forEach((slot, i) => (slots[slot] = drawn[i]!));
}

/** A match the room starts: its config, and the slot each player plays. */
export interface MatchPlan {
  config: OnlineMatchConfig & { arena: ArenaId };
  slots: Map<PlayerId, number>;
}

export class Room {
  readonly players: RoomPlayer[] = [];
  format: RoomFormat = DEFAULT_FORMAT;
  /** Empty: the client names it after its host. */
  name = "";
  visibility: RoomVisibility = "public";
  arena: ArenaId = "classic";
  difficulty: BotDifficulty = "normal";
  matchId = 0;
  playing = false;
  private decided = false;
  /** Players whose connection dropped, and when (on the server's clock, ms) their seat stops being held (ADR 0055). */
  private readonly awayUntil = new Map<PlayerId, number>();
  /** Who played the last match: against bots, whoever sat down since comes along with its rematch. */
  private lastSeats: ReadonlySet<PlayerId> = new Set();

  constructor(readonly code: string, public hostId: PlayerId) {}

  /** `now`: the server's clock (ms), to say how long an away player's seat is still held. */
  state(now = 0): RoomState {
    return {
      code: this.code,
      name: this.name,
      visibility: this.visibility,
      hostId: this.hostId,
      format: { ...this.format },
      arena: this.arena,
      difficulty: this.difficulty,
      players: this.players.map((p) => {
        const until = this.awayUntil.get(p.id);
        return until === undefined ? { ...p } : { ...p, away: Math.max(0, until - now) };
      }),
      matchId: this.matchId,
      playing: this.playing,
      ...(this.decided ? { decided: true } : {}),
    };
  }

  /** The room as the list shows it. */
  summary(): RoomSummary {
    return {
      code: this.code,
      name: this.name,
      hostName: this.player(this.hostId)?.name ?? "",
      format: { ...this.format },
      arena: this.arena,
      players: this.seated().map((p) => ({ team: p.team as 0 | 1, champion: p.champion })),
      spectators: this.players.length - this.seated().length,
      playing: this.playing,
    };
  }

  get isEmpty(): boolean {
    return this.players.length === 0;
  }

  /** Every seat and every spectator's place is taken. */
  get isFull(): boolean {
    return this.players.length >= seatsOf(this.format) + ROOM_SPECTATORS;
  }

  /** The players on a team's seat (not spectating). */
  seated(): RoomPlayer[] {
    return this.players.filter((p) => p.team !== null);
  }

  has(id: PlayerId): boolean {
    return this.players.some((p) => p.id === id);
  }

  /** Players on that team, or the spectators (null). */
  onTeam(team: 0 | 1 | null): RoomPlayer[] {
    return this.players.filter((p) => p.team === team);
  }

  add(id: PlayerId, name: string, champion: unknown): JoinError | null {
    if (this.has(id)) return null;
    // A match is not joined halfway: whoever comes in waits in the room for the next one (never, while it is full).
    if (this.isFull) return "room_full";
    // The room's maker takes the first seat; everyone else starts as a spectator and takes a free seat.
    this.players.push({
      id,
      name: sanitizePlayerName(name),
      champion: isPlayablePick(champion) ? champion : FALLBACK_CHAMPION,
      ready: false,
      rematch: false,
      team: this.players.length === 0 ? 0 : null,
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
      if (this.player(id)?.team !== null) for (const p of this.players) p.ready = p.rematch = false;
    }
  }

  isAway(id: PlayerId): boolean {
    return this.awayUntil.has(id);
  }

  /**
   * The player leaves; the first seated player (or the first spectator) becomes the host. A seated player leaving takes
   * back everyone's ready; a spectator leaving changes nothing.
   */
  remove(id: PlayerId): void {
    const at = this.players.findIndex((p) => p.id === id);
    if (at < 0) return;
    this.awayUntil.delete(id);
    const [gone] = this.players.splice(at, 1);
    const next = this.seated()[0] ?? this.players[0];
    if (this.hostId === id && next) this.hostId = next.id;
    if (gone?.team !== null) for (const p of this.players) p.ready = p.rematch = false;
  }

  pick(id: PlayerId, champion: unknown): boolean {
    const p = this.player(id);
    if (!p || !isPlayablePick(champion)) return false;
    if (p.champion !== champion) p.rematch = false;
    p.champion = champion;
    p.ready = false;
    return true;
  }

  /** Returns whether everyone seated is ready now (the match starts). A spectator has no ready. */
  setReady(id: PlayerId, ready: boolean, settings: RoomSettings = {}): boolean {
    const p = this.player(id);
    if (!p || this.playing || p.team === null) return false;
    if (id === this.hostId && this.applySettings(settings)) this.takeBackOthers(id);
    p.ready = ready;
    return this.canStart("ready");
  }

  /**
   * The host changes what the room plays. A change of format, arena or bots takes back everyone's ready (nobody starts
   * a match they did not agree to); a new format seats everyone again. Returns null when it is applied.
   */
  setup(id: PlayerId, setup: RoomSetup): SetupError | null {
    if (id !== this.hostId) return "not_host";
    if (this.playing) return "playing";
    // A quick match's room plays what the queue drew: its format (the queue it came from) and its arena stay.
    if (this.visibility === "matched") return "matched";
    const format = isRoomFormat(setup.format) ? { size: setup.format.size, vs: setup.format.vs } : this.format;
    const before = JSON.stringify([this.format, this.arena, this.difficulty]);
    if (format.size !== this.format.size || format.vs !== this.format.vs) {
      this.format = format;
      this.reseat();
    }
    this.applySettings(setup);
    if (setup.name !== undefined) this.name = sanitizeRoomName(setup.name);
    if (isChosenVisibility(setup.visibility)) this.visibility = setup.visibility;
    // What was agreed to (Ready, or Rematch on the score screen) was for the room as it was.
    if (JSON.stringify([this.format, this.arena, this.difficulty]) !== before) for (const p of this.players) p.ready = p.rematch = false;
    return null;
  }

  /**
   * The player takes the last free seat of a team, or goes to the spectators (null). Refused during a match, in a
   * quick match's room (the queue drew the teams), for team 1 against bots, or with that team full. A seat taken or
   * given up takes back everyone's ready, and every rematch agreed to: the next match is not the one they agreed to.
   */
  setTeam(id: PlayerId, team: 0 | 1 | null): "ok" | "team_full" | "refused" {
    const p = this.player(id);
    if (!p || this.playing || this.visibility === "matched" || (team !== 0 && team !== 1 && team !== null)) return "refused";
    if (team === 1 && this.format.vs === "bots") return "refused";
    if (p.team === team) return "ok";
    if (team !== null && this.onTeam(team).length >= this.format.size) return "team_full";
    this.players.splice(this.players.indexOf(p), 1);
    p.team = team;
    this.players.push(p);
    for (const q of this.players) q.ready = q.rematch = false;
    return "ok";
  }

  /** The host starts a room against bots with whoever is seated. Returns whether it can start. */
  start(id: PlayerId): boolean {
    if (id !== this.hostId || this.format.vs !== "bots") return false;
    return this.canStart(null);
  }

  /** Returns whether everyone seated wants a rematch now (the match starts). */
  setRematch(id: PlayerId, ready: boolean, champion?: unknown, settings: RoomSettings = {}): boolean {
    const p = this.player(id);
    if (!p || this.playing || this.matchId === 0 || p.team === null) return false;
    if (isPlayablePick(champion)) p.champion = champion;
    if (id === this.hostId && this.applySettings(settings)) this.takeBackOthers(id);
    p.rematch = ready;
    return this.canStart("rematch");
  }

  /** Everyone is marked ready (a quick match's room, once its splash is over). Returns whether it can start. */
  readyAll(): boolean {
    for (const p of this.seated()) p.ready = true;
    return this.canStart("ready");
  }

  /**
   * The next match. Each seated player plays its seat's slot (a team's players in list order, `slotOfSeat`); bots play
   * every other slot, with champions none of the players picked. Spectators play nothing. A player on the random pick
   * plays a champion drawn here, as the bots' are: one nobody else picked, while there are enough.
   */
  startMatch(random: () => number, seed: number): MatchPlan {
    if (this.seated().length === 0) throw new Error("A match needs a player");
    const total = 2 * this.format.size;
    const champions: (ChampionPick | null)[] = Array.from({ length: total }, () => null);
    const slots = new Map<PlayerId, number>();
    const playerNames = Array<string | null>(total).fill(null);
    for (const team of [0, 1] as const) {
      this.onTeam(team).forEach((p, i) => {
        const slot = slotOfSeat(team, i);
        champions[slot] = p.champion;
        playerNames[slot] = p.name;
        slots.set(p.id, slot);
      });
    }
    resolvePicks(champions, random);
    const bots = champions.flatMap((c, slot) => (c === null ? [slot] : []));
    const botChampions = pickBots(champions.filter((c): c is ChampionId => c !== null), bots.length, random);
    bots.forEach((slot, i) => (champions[slot] = botChampions[i]!));
    this.matchId++;
    this.decided = false;
    this.playing = true;
    this.lastSeats = new Set(slots.keys());
    for (const p of this.players) p.ready = p.rematch = false;
    return {
      config: { matchId: this.matchId, seed, champions: champions as ChampionId[], playerNames, bots, difficulty: this.difficulty, arena: this.arena },
      slots,
    };
  }

  /** The match ended (or was stopped): the room waits for a rematch. */
  endMatch(decided = true): void {
    this.playing = false;
    this.decided = decided;
    for (const p of this.players) p.ready = p.rematch = false;
  }

  /**
   * Whether the match can start: nobody seated is away, and against players every seat is taken, against bots at least
   * one (an empty seat on their team is a bot). `flag`: every seated player has said so (null: the host's Start).
   * Between matches Ready (in the room) and Rematch (on the score screen) both ask for the next match, so a player who
   * took a seat after the last one is asked the same as those who played it; against bots, where nobody but the host
   * is asked in the room, a player seated since the last match comes along with the rematch of those who played it.
   */
  private canStart(flag: "ready" | "rematch" | null): boolean {
    const seated = this.seated();
    if (this.playing || seated.length === 0 || seated.some((p) => this.awayUntil.has(p.id))) return false;
    if (this.format.vs === "players" && seated.length < seatsOf(this.format)) return false;
    if (flag === null) return true;
    const comesAlong = (p: RoomPlayer) => flag === "rematch" && this.format.vs === "bots" && !this.lastSeats.has(p.id);
    return seated.every((p) => p.ready || p.rematch || comesAlong(p));
  }

  /**
   * After a format change, the seated players keep their places where they fit: against bots all on team 0, against
   * players on their own team (alternating, when the teams do not fit); whoever has no seat left goes to the spectators.
   */
  private reseat(): void {
    const seated = this.seated();
    if (this.format.vs === "bots") seated.forEach((p, i) => (p.team = i < this.format.size ? 0 : null));
    else {
      const fits = this.onTeam(0).length <= this.format.size && this.onTeam(1).length <= this.format.size;
      if (!fits) seated.forEach((p, i) => (p.team = (i % 2) as 0 | 1));
      for (const team of [0, 1] as const) this.onTeam(team).forEach((p, i) => i >= this.format.size && (p.team = null));
    }
    // Spectators go after the seated, in the order they came.
    this.players.sort((a, b) => Number(a.team === null) - Number(b.team === null));
  }

  /** Returns whether the arena or the bots changed. */
  private applySettings(settings: RoomSettings): boolean {
    if (this.visibility === "matched") return false;
    const before = [this.arena, this.difficulty].join();
    if (settings.arena !== undefined && isArenaId(settings.arena)) this.arena = settings.arena;
    if (settings.difficulty !== undefined && isBotDifficulty(settings.difficulty)) this.difficulty = settings.difficulty;
    return [this.arena, this.difficulty].join() !== before;
  }

  /** The host changed what the next match plays: what the others agreed to was for the room as it was. */
  private takeBackOthers(host: PlayerId): void {
    for (const p of this.players) if (p.id !== host) p.ready = p.rematch = false;
  }

  private player(id: PlayerId): RoomPlayer | undefined {
    return this.players.find((p) => p.id === id);
  }
}

/** A quick match's player, as the registry seats it. */
export interface MatchedPlayer {
  id: PlayerId;
  name: string;
  champion: ChampionPick;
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

  /** The rooms anyone may see: the public ones, newest first. */
  listed(): Room[] {
    return [...this.rooms.values()].filter((r) => r.visibility === "public").reverse();
  }

  create(id: PlayerId, name: string, champion: unknown, setup: RoomSetup = {}): Room {
    this.leave(id);
    const room = new Room(this.freshCode(), id);
    room.add(id, name, champion);
    room.setup(id, setup);
    this.rooms.set(room.code, room);
    this.playerRoom.set(id, room);
    return room;
  }

  /**
   * A quick match's room: never listed, its players seated team by team in the order given (the first `size` on team
   * 0), the first of them its host.
   */
  createMatched(players: readonly MatchedPlayer[], format: RoomFormat, arena: ArenaId): Room {
    const first = players[0];
    if (!first) throw new Error("A match needs a player");
    for (const p of players) this.leave(p.id);
    const room = new Room(this.freshCode(), first.id);
    room.visibility = "matched";
    room.format = { ...format };
    room.arena = arena;
    players.forEach((p, i) => {
      room.add(p.id, p.name, p.champion);
      room.players[i]!.team = format.vs === "bots" || i < format.size ? 0 : 1;
      this.playerRoom.set(p.id, room);
    });
    this.rooms.set(room.code, room);
    return room;
  }

  join(code: string, id: PlayerId, name: string, champion: unknown): Room | JoinError {
    const room = isRoomCode(code) ? this.rooms.get(code) : undefined;
    // A quick match's room is not joined from outside, even by its code.
    if (!room || (room.visibility === "matched" && !room.has(id))) return "room_not_found";
    if (room.has(id)) return room;
    // Checked before the player leaves the room they are in: a refused join leaves them where they were.
    if (room.isFull) return "room_full";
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
