// The game server (ADR 0051): players connect over a WebSocket, meet in rooms, and play matches the server runs.
// Each player also gets a WebRTC connection to the server (peer.ts) once it says hello: the match's traffic goes
// over its data channels on UDP when they are open, and over the WebSocket when they are not.
//
// A dropped connection does not end the player's part (ADR 0055): its seat in the room and in the match is held for
// RESUME_GRACE_MS, the match paused meanwhile, and a new connection that shows the player's secret token (`resume`)
// takes it back. Every drop,
// return and seat given up is logged with what is known of why (the close code, the heartbeat, the client's report).
//
// Transport-free: a player's socket and peer come in as interfaces, so the tests drive it without a network.

import {
  CLOSE_TAKEN_OVER,
  MATCH_FOUND_MS,
  PROTOCOL_VERSION,
  MASTERS_SHOWN,
  RESUME_GRACE_MS,
  TEAM_SIZES,
  chatReaches,
  createChatLimiter,
  decode,
  isPlayablePick,
  isTeamSize,
  pickMatchArena,
  sanitizeArenaPool,
  sanitizeChatPacket,
  sanitizePlayerName,
  unpackInputs,
} from "@smash/protocol";
import { isChampionId, masteryLevel, totalXp, type ArenaId } from "@smash/content";
import type { ChampionPick, ClientMessage, DropReport, LobbyStats, MasteryXp, PlayerId, ServerErrorCode, ServerMessage, TeamSize } from "@smash/protocol";
import { isFinalSnapshot, snapshotJson, type GameSnapshot } from "@smash/netcode";
import { ServerMatch, type MatchPlayerLink } from "./match.ts";
import { RoomRegistry, type Room } from "./room.ts";
import type { PeerSignals } from "./peer.ts";
import type { Accounts } from "./accounts.ts";
import { masteryGain, matchResult, type MatchSetting } from "./results.ts";

/** What the server needs of a player's WebSocket. */
export interface PlayerSocket {
  send(text: string): void;
  /** Bytes handed to the socket and not yet sent. */
  bufferedAmount(): number;
  /** `code`: the close code the client sees (CLOSE_TAKEN_OVER for a connection whose seat went to a newer one). */
  close(code?: number): void;
}

/** How a player's WebSocket closed, as far as the server can tell (index.ts). */
export interface CloseInfo {
  /** The close code (1000 normal, 1001 the page went away, 1006 no closing handshake: a network drop). */
  code?: number;
  /** The server's heartbeat gave up on it: no answer to a ping for a whole beat. */
  heartbeat?: boolean;
}

/** What a player's connection hands on to the server: its messages, and its close. */
export interface PlayerConnection {
  receive(text: string): void;
  close(info?: CloseInfo): void;
}

/** What the server needs of a player's WebRTC connection (peer.ts). */
export interface PlayerPeer {
  readonly isOpen: boolean;
  signal(msg: { sdp?: unknown; packed?: unknown; candidate?: unknown; mid?: unknown }): void;
  canSendSnap(): boolean;
  /** The bytes it went out as, 0 when it could not go. */
  sendSnap(json: string): number;
  sendInputChannel(json: string): boolean;
  /** Round trip on the data path in milliseconds, once measured. */
  rtt?(): number | null;
  close(): void;
}

export type Path = "udp" | "tcp";

/** What has gone over each path since the server started (the metrics, metrics.ts). */
export interface Traffic {
  snapshots: Record<Path, number>;
  snapshotBytes: Record<Path, number>;
  inputPackets: Record<Path, number>;
}

export type PeerFactory = (playerId: string, signals: PeerSignals) => PlayerPeer | null;

/** Over the WebSocket, the server holds back a snapshot while more than this waits to go (TCP's own queue on top). */
const WS_SNAP_BACKLOG_BYTES = 64 * 1024;
/** Commands in one packet: the client sends its last four (p2p.ts's redundancy); more is a misbehaving client. */
const MAX_MESSAGE_CHARS = 64 * 1024;
/** The room list and the lobby's numbers go out at most this often while they change, in milliseconds. */
export const LIST_PUSH_MS = 500;
/** Rooms a browsing player is sent, at most: the newest. */
const LIST_MAX_ROOMS = 100;

/** The board of everyone's mastery is asked of the database at most this often, in milliseconds, however many look. */
export const MASTERS_KEPT_MS = 60_000;

/** An access token longer than this is not one. */
const MAX_TOKEN_CHARS = 8192;
/** Each token shown is a request to the account service: a player gets this many. */
const MAX_TOKENS_SHOWN = 20;

/** A player waiting for a quick match. */
interface QueueEntry {
  id: PlayerId;
  /** When it joined the queue, on the server's clock (ms). */
  since: number;
  arenas: ArenaId[];
  champion: ChampionPick;
}

/** A quick match found and showing its splash: its room and its players' places in the queue, should it fall through. */
interface FoundMatch {
  entries: QueueEntry[];
  /** The queue it came from, where its players go back. */
  size: TeamSize;
  cancel: () => void;
}

export interface GameServerOptions {
  randomInt: (n: number) => number;
  random: () => number;
  makePeer?: PeerFactory;
  /** A match started or ended: the caller runs the loop only while there are matches. */
  onMatchesChanged?: (count: number) => void;
  /** The clock, in milliseconds (index.ts: the wall clock; the tests: their own). */
  now?: () => number;
  /** Runs `fn` after `ms` milliseconds unless the returned function is called first (index.ts: setTimeout). */
  schedule?: (ms: number, fn: () => void) => () => void;
  /** A player's secret resume token: unguessable (index.ts: crypto's random bytes). */
  newToken?: () => string;
  /** Accounts and the match history (ADR 0068); without it nobody has one and no match is kept. */
  accounts?: Accounts | null;
  /** One line of the server's log: what happened, and what is known of it (index.ts writes it as JSON). */
  log?: (event: string, fields: Record<string, unknown>) => void;
}

class Player implements MatchPlayerLink {
  name = "Player";
  greeted = false;
  /** Its account once the token it showed has been checked (ADR 0068); null: none, and its matches are nobody's. */
  account: string | null = null;
  /** Its experience of each champion (ADR 0070); null while not known. */
  mastery: MasteryXp | null = null;
  learning = false;
  /** The last token it showed, and how many it has. */
  accessToken = "";
  tokensShown = 0;
  peer: PlayerPeer | null = null;
  readonly chat = createChatLimiter();
  /** Null while the player is away (its connection dropped, its seat held). */
  socket: PlayerSocket | null;
  connectedAt: number;
  lastHeardAt: number;
  /** When the connection dropped, while the player is away. */
  awaySince: number | null = null;
  /** Gives the seat up when the wait is over; called off when the player is back. */
  cancelGrace: () => void = () => {};

  constructor(readonly id: PlayerId, readonly token: string, socket: PlayerSocket, private readonly traffic: Traffic, now: number) {
    this.socket = socket;
    this.connectedAt = this.lastHeardAt = now;
  }

  /** Its mastery of this champion, where there is one to show. */
  levelOf(champion: string): number | null {
    return this.mastery && isChampionId(champion) ? masteryLevel(this.mastery[champion] ?? 0).level : null;
  }

  send(msg: ServerMessage): void {
    try {
      this.socket?.send(JSON.stringify(msg));
    } catch {
      // The socket is closing; its close handler cleans up.
    }
  }

  sendSnapshot(snap: GameSnapshot): void {
    if (!this.socket) return;
    const json = snapshotJson(snap);
    const bytes = !isFinalSnapshot(snap) && this.peer?.isOpen ? this.peer.sendSnap(json) : 0;
    if (bytes > 0) return this.count("udp", bytes);
    this.count("tcp", json.length);
    // The snapshot is serialized once on either path: here it is wrapped as the `snap` message as it is.
    try {
      this.socket.send(`{"t":"snap","snap":${json}}`);
    } catch {
      // The socket is closing; its close handler cleans up.
    }
  }

  private count(path: Path, bytes: number): void {
    this.traffic.snapshots[path]++;
    this.traffic.snapshotBytes[path] += bytes;
  }

  canSendSnapshot(): boolean {
    if (!this.socket) return false;
    if (this.peer?.isOpen) return this.peer.canSendSnap();
    return this.socket.bufferedAmount() <= WS_SNAP_BACKLOG_BYTES;
  }

  sendGo(matchId: number): void {
    this.send({ t: "go", matchId });
  }

  sendHold(matchId: number, held: boolean): void {
    this.send({ t: "hold", matchId, held });
  }
}

/** A player in a match, kept past its leaving. */
interface Fighter {
  slot: number;
  player: Player;
  /** Whose the match is: the account known as the fight began. One shown later counts from the next match, or a player about to lose could put the match on another. */
  account: string | null;
}

/** A default resume token from `randomInt` (tests); the server passes crypto's. */
const tokenFrom = (randomInt: (n: number) => number) => () => Array.from({ length: 4 }, () => randomInt(2 ** 30).toString(36)).join("");

/** A client's drop report, cut to the fields the log takes and to sane values. */
function cleanReport(raw: unknown): DropReport {
  if (typeof raw !== "object" || raw === null) return {};
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(Math.round(v), 1e9)) : undefined);
  const out: DropReport = {};
  if (num(r.closeCode) !== undefined) out.closeCode = num(r.closeCode);
  if (typeof r.hidden === "boolean") out.hidden = r.hidden;
  if (num(r.hiddenMs) !== undefined) out.hiddenMs = num(r.hiddenMs);
  if (typeof r.wentOffline === "boolean") out.wentOffline = r.wentOffline;
  if (num(r.attempt) !== undefined) out.attempt = num(r.attempt);
  if (typeof r.reloaded === "boolean") out.reloaded = r.reloaded;
  return out;
}

/** The most experience first, without those who have none, cut to what the board shows. */
const ranked = <T extends { xp: MasteryXp }>(all: readonly T[]): T[] =>
  all
    .map((m) => ({ m, total: totalXp(m.xp) }))
    .filter(({ total }) => total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, MASTERS_SHOWN)
    .map(({ m }) => m);

export class GameServer {
  private readonly rooms: RoomRegistry;
  private readonly players = new Map<PlayerId, Player>();
  private readonly byToken = new Map<string, Player>();
  private readonly now: () => number;
  private readonly schedule: (ms: number, fn: () => void) => () => void;
  private readonly newToken: () => string;
  private readonly log: (event: string, fields: Record<string, unknown>) => void;
  private readonly matches = new Map<Room, ServerMatch>();
  /** Each room's last match once it was played out, until the next starts: shown to a player back after its end. */
  private readonly ended = new Map<Room, ServerMatch>();
  private nextId = 1;
  private readonly traffic: Traffic = {
    snapshots: { udp: 0, tcp: 0 },
    snapshotBytes: { udp: 0, tcp: 0 },
    inputPackets: { udp: 0, tcp: 0 },
  };
  /** Totals of the matches that are over; the running ones are added when asked (stats). */
  private readonly finished = { played: 0, abandoned: 0, ticks: 0, droppedTicks: 0, inputStarved: 0, pacedTicks: 0 };
  private matchesStarted = 0;
  /** Players looking at the room list (`browse`). */
  private readonly browsers = new Set<PlayerId>();
  /** The quick-match queue for each team size, the longest waiting first. */
  private readonly queues = new Map<TeamSize, QueueEntry[]>(TEAM_SIZES.map((n) => [n, []]));
  /** Quick matches showing their splash, by room. */
  private readonly found = new Map<Room, FoundMatch>();
  /** A push of the list and the numbers is due. */
  private listDue: (() => void) | null = null;
  /** The board of everyone's mastery as last asked for, and when (ADR 0071). */
  private masters: { at: number; board: ReturnType<Accounts["everyone"]> } | null = null;
  /** Connections lost and taken back since the server started (the metrics). */
  private readonly returns = { dropped: 0, resumed: 0, expired: 0 };

  constructor(private readonly opts: GameServerOptions) {
    this.rooms = new RoomRegistry(opts.randomInt);
    this.now = opts.now ?? (() => Date.now());
    this.schedule = opts.schedule ?? ((ms, fn) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    });
    this.newToken = opts.newToken ?? tokenFrom(opts.randomInt);
    this.log = opts.log ?? (() => {});
  }

  /** What the health check reports: what is happening now. */
  stats() {
    let udp = 0;
    for (const p of this.players.values()) if (p.peer?.isOpen) udp++;
    return {
      players: this.players.size,
      onUdp: udp,
      rooms: this.rooms.roomCount,
      matches: this.matches.size,
      // Of the matches running now (the total since the start is the metric smash_dropped_ticks_total).
      droppedTicks: [...this.matches.values()].reduce((n, m) => n + m.droppedTicks, 0),
    };
  }

  /** Players by where they are: in a running match over UDP or over TCP, not in one (a lobby, a menu), or away. */
  playerPaths(): Record<"udp" | "tcp" | "lobby" | "away", number> {
    const out = { udp: 0, tcp: 0, lobby: 0, away: 0 };
    for (const p of this.players.values()) {
      if (!p.socket) {
        out.away++;
        continue;
      }
      const room = this.rooms.roomOf(p.id);
      const match = room && this.matches.get(room);
      if (!match?.running) out.lobby++;
      else out[p.peer?.isOpen ? "udp" : "tcp"]++;
    }
    return out;
  }

  /** Running totals since the server started, the matches in progress included: they only ever grow. */
  totals() {
    const t = { ...this.finished, started: this.matchesStarted, traffic: this.traffic, returns: { ...this.returns } };
    for (const m of this.matches.values()) {
      t.ticks += m.ticks;
      t.droppedTicks += m.droppedTicks;
      t.inputStarved += m.inputStarved;
      t.pacedTicks += m.pacedTicks;
    }
    return t;
  }

  /** The round trip of each player whose data channels are open, in milliseconds. */
  peerRtts(): number[] {
    const out: number[] = [];
    for (const p of this.players.values()) {
      const ms = p.peer?.isOpen ? p.peer.rtt?.() : null;
      if (typeof ms === "number") out.push(ms);
    }
    return out;
  }

  get matchCount(): number {
    return this.matches.size;
  }

  /**
   * A player connected: returns what its socket hands on (messages, close). The connection starts as a new player;
   * a `resume` on it makes it the connection of the player it names, so `conn.player` can change.
   */
  connect(socket: PlayerSocket): PlayerConnection {
    const id = `p${this.nextId++}-${this.opts.randomInt(1e9).toString(36)}`;
    const token = this.newToken();
    const player = new Player(id, token, socket, this.traffic, this.now());
    this.players.set(id, player);
    this.byToken.set(token, player);
    player.send({ t: "welcome", playerId: id, version: PROTOCOL_VERSION, token, ...(this.opts.accounts ? { accounts: true } : {}) });
    this.listChanged();
    const conn = { player, socket };
    return {
      receive: (text) => {
        conn.player.lastHeardAt = this.now();
        this.receive(conn.player, text, false, conn);
      },
      // A connection whose player has moved on to a newer one closes without a word.
      close: (info) => {
        if (conn.player.socket === socket) this.dropped(conn.player, info ?? {});
      },
    };
  }

  /** Real time passes for every match. */
  advance(seconds: number): void {
    for (const match of [...this.matches.values()]) match.advance(seconds);
  }

  private receive(player: Player, text: string, viaPeer = false, conn?: { player: Player; socket: PlayerSocket }): void {
    if (text.length > MAX_MESSAGE_CHARS) return;
    const msg = decode<ClientMessage>(text);
    if (!msg) return this.error(player, "bad_message", "Unreadable message");
    // Only the match's own traffic may come over the data channel.
    if (viaPeer && msg.t !== "in" && msg.t !== "ping") return;
    if (msg.t === "resume") return conn ? this.resume(conn, msg) : undefined;
    if (!player.greeted && msg.t !== "hello") return this.error(player, "bad_message", "Say hello first");

    switch (msg.t) {
      case "hello": {
        if (msg.version !== PROTOCOL_VERSION) {
          return this.error(player, "bad_version", `This server speaks protocol v${PROTOCOL_VERSION}; reload the page`);
        }
        player.name = sanitizePlayerName(msg.name);
        if (!player.greeted) {
          player.greeted = true;
          this.openPeer(player);
          return;
        }
        // Said again: a new name, shown at once to whoever shares the room.
        const room = this.rooms.roomOf(player.id);
        if (room) {
          const seat = room.players.find((p) => p.id === player.id);
          if (seat) seat.name = player.name;
          this.broadcast(room);
        }
        return;
      }
      case "auth":
        return this.identify(player, msg.token);
      case "rtc":
        return player.peer?.signal(msg);
      case "create": {
        this.unqueue(player, false);
        this.leaveRoom(player);
        const room = this.rooms.create(player.id, player.name, msg.champion, msg);
        return this.broadcast(room);
      }
      case "join": {
        const code = String(msg.code ?? "").toUpperCase();
        const before = this.rooms.roomOf(player.id);
        const res = this.rooms.join(code, player.id, player.name, msg.champion);
        if (typeof res === "string") {
          return this.error(player, res, res === "room_full" ? "This room is full" : `No room ${code}`);
        }
        this.unqueue(player, false);
        if (before && before !== res) this.afterLeave(before, player.id);
        return this.broadcast(res);
      }
      case "pick": {
        // In the queue, the pick is the champion it will play.
        const entry = this.queueEntryOf(player.id);
        if (entry && isPlayablePick(msg.champion)) entry.champion = msg.champion;
        if (entry && !this.rooms.roomOf(player.id)) return;
        return this.inRoom(player, (room) => {
          if (!room.pick(player.id, msg.champion)) return;
          // A quick match on its splash: should it fall through, the player goes back to the queue with this pick.
          const found = this.found.get(room)?.entries.find((e) => e.id === player.id);
          if (found) found.champion = msg.champion;
          this.broadcast(room);
        });
      }
      case "ready":
        return this.inRoom(player, (room) => {
          const start = room.setReady(player.id, msg.ready === true, msg);
          this.broadcast(room);
          if (start) this.startMatch(room);
        });
      case "settings":
        return this.inRoom(player, (room) => {
          const refused = room.setup(player.id, msg);
          if (!refused) return this.broadcast(room);
          if (refused === "playing") return this.error(player, "room_playing", "The room is in a match: change it when it is over");
          if (refused === "matched") return this.error(player, "not_host", "A quick match plays what the queue drew");
          this.error(player, "not_host", "Only the host picks what the room plays");
        });
      case "team":
        return this.inRoom(player, (room) => {
          const res = room.setTeam(player.id, msg.team);
          if (res === "ok") return this.broadcast(room);
          if (res === "team_full") this.error(player, "team_full", "That team is full");
        });
      case "start":
        return this.inRoom(player, (room) => {
          if (room.start(player.id)) return this.startMatch(room);
          if (room.hostId !== player.id) return this.error(player, "not_host", "Only the host starts the match");
          this.error(player, "cannot_start", "Nobody is seated, or a seated player is away");
        });
      case "browse":
        if (msg.on === true) {
          this.browsers.add(player.id);
          return this.pushList([player]);
        }
        this.browsers.delete(player.id);
        return;
      case "masters":
        return void this.showMasters(player);
      case "queue":
        return this.enqueue(player, msg);
      case "unqueue": {
        // Called off as its match was found (the two crossed): that match is off, the others go back to the queue.
        const room = this.rooms.roomOf(player.id);
        if (room && this.found.has(room)) {
          this.leaveRoom(player);
          player.send({ t: "left" });
        }
        return this.unqueue(player, true);
      }
      case "rematch":
        return this.inRoom(player, (room) => {
          const start = room.setRematch(player.id, msg.ready === true, msg.champion, msg);
          this.broadcast(room);
          if (start) this.startMatch(room);
        });
      case "leave": {
        this.unqueue(player, false);
        const room = this.rooms.roomOf(player.id);
        if (room) this.log("leave", { player: player.id, room: room.code, ...this.matchFields(room) });
        this.leaveRoom(player);
        return player.send({ t: "left" });
      }
      case "chat":
        return this.chat(player, msg);
      case "loaded":
      case "resync": {
        const room = this.rooms.roomOf(player.id);
        if (!room) return;
        const match = this.matches.get(room);
        if (match) return match[msg.t](player.id, msg.matchId);
        const last = this.ended.get(room);
        if (last?.config.matchId === msg.matchId) last.sendFinal(player.id, player);
        return;
      }
      case "in": {
        const packet = unpackInputs(msg);
        if (!packet) return;
        return this.inMatch(player, (match) => {
          this.traffic.inputPackets[viaPeer ? "udp" : "tcp"]++;
          for (const input of packet.inputs) match.pushInput(player.id, input);
          if (packet.ack !== null && typeof packet.matchId === "number") match.ack(player.id, packet.matchId, packet.ack);
        });
      }
      case "ping": {
        if (!Number.isFinite(msg.id) || !Number.isFinite(msg.sentAt)) return;
        const pong = JSON.stringify({ t: "pong", id: msg.id, sentAt: msg.sentAt });
        // Answered on the path it came by, so the ping measures that path.
        if (viaPeer && player.peer?.sendInputChannel(pong)) return;
        return player.send({ t: "pong", id: msg.id, sentAt: msg.sentAt });
      }
      default:
        return this.error(player, "bad_message", "Unknown message type");
    }
  }

  /** The player shows whose it is: taken once the account service says so, whenever that is. */
  private identify(player: Player, token: unknown): void {
    const { accounts } = this.opts;
    if (!accounts || typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_CHARS) return;
    if (player.tokensShown >= MAX_TOKENS_SHOWN) return;
    if (token === player.accessToken) {
      // Shown again at every room: the time to ask again for a mastery that did not come.
      if (player.account && !player.mastery && !player.learning) {
        player.tokensShown++;
        void this.learnMastery(player, player.account);
      }
      return;
    }
    player.tokensShown++;
    player.accessToken = token;
    void accounts.verify(token).then((account) => {
      // A newer token was shown meanwhile: that one counts.
      if (player.accessToken !== token) return;
      // One that could not be checked may be shown again, and leaves an account already known as it was.
      if (account === null) player.accessToken = "";
      else if (account !== player.account) {
        player.account = account;
        player.mastery = null;
        void this.learnMastery(player, account);
      }
    });
  }

  /** Asks what the player's account has played, and shows it: to the player, and to the room it is in. */
  private async learnMastery(player: Player, account: string): Promise<void> {
    player.learning = true;
    const xp = await this.opts.accounts!.mastery(account);
    if (player.account !== account) return;
    player.learning = false;
    if (!xp) return;
    player.mastery = xp;
    player.send({ t: "mastery", xp });
    const room = this.rooms.roomOf(player.id);
    if (room) this.broadcast(room);
  }

  /** Sends the board of everyone's mastery: the accounts behind it stay here. */
  private async showMasters(player: Player): Promise<void> {
    const { accounts } = this.opts;
    if (!accounts) return player.send({ t: "masters", players: null });
    let kept = this.masters;
    if (!kept || this.now() - kept.at >= MASTERS_KEPT_MS) {
      const asked = { at: this.now(), board: accounts.everyone().then((all) => all && ranked(all)) };
      kept = this.masters = asked;
      // No answer is not kept: whoever asks next tries again.
      void asked.board.then((board) => {
        if (!board && this.masters === asked) this.masters = null;
      });
    }
    const board = await kept.board;
    const me = board && player.account ? board.findIndex((m) => m.account === player.account) : -1;
    player.send({ t: "masters", players: board && board.map(({ name, xp }) => ({ name, xp })), ...(me >= 0 ? { me } : {}) });
  }

  private openPeer(player: Player): void {
    player.peer = this.opts.makePeer?.(player.id, {
      signal: (s) => player.send({ t: "rtc", ...s }),
      input: (t) => this.receive(player, t, true),
      openChanged: () => {},
    }) ?? null;
  }

  /**
   * A new connection shows a player's token: it becomes that player's connection, the player is back in its room and
   * its match (the connection's own fresh player is dropped). A player whose old connection the server still thinks
   * open (the client saw the drop first) is taken over all the same: that one is closed.
   */
  private resume(conn: { player: Player; socket: PlayerSocket }, msg: Extract<ClientMessage, { t: "resume" }>): void {
    const fresh = conn.player;
    if (msg.version !== PROTOCOL_VERSION) {
      return this.error(fresh, "bad_version", `This server speaks protocol v${PROTOCOL_VERSION}; reload the page`);
    }
    // Only a connection that has not said hello yet can become another player's.
    if (fresh.greeted) return this.error(fresh, "bad_message", "Resume on a new connection");
    const report = cleanReport(msg.report);
    const target = typeof msg.token === "string" ? this.byToken.get(msg.token) : undefined;
    // A token from another tab takes only a seat whose player is away, never one still playing.
    const busy = msg.ifAway === true && target?.socket !== null && target?.socket !== undefined;
    if (!target || target === fresh || !target.greeted || busy) {
      this.log("resume_failed", { report, busy });
      return this.error(fresh, "resume_failed", "That seat is no longer held");
    }
    // The connection's own player goes: it never said hello, so it holds nothing.
    this.players.delete(fresh.id);
    this.byToken.delete(fresh.token);
    const now = this.now();
    const old = target.socket;
    const awayMs = target.awaySince === null ? 0 : now - target.awaySince;
    target.cancelGrace();
    target.cancelGrace = () => {};
    target.awaySince = null;
    target.socket = conn.socket;
    target.connectedAt = target.lastHeardAt = now;
    target.peer?.close();
    target.peer = null;
    conn.player = target;
    if (old && old !== conn.socket) old.close(CLOSE_TAKEN_OVER);
    this.returns.resumed++;
    target.send({ t: "resumed", playerId: target.id });
    // A page loaded again has forgotten it, and the same token shown again would not bring it.
    if (target.mastery) target.send({ t: "mastery", xp: target.mastery });
    this.openPeer(target);

    const room = this.rooms.roomOf(target.id);
    const match = room && this.matches.get(room);
    this.log("resume", { player: target.id, room: room?.code ?? null, awayMs, tookOver: old !== null, ...(room ? this.matchFields(room) : {}), report });
    if (!room) return;
    room.setAway(target.id, null);
    const last = this.ended.get(room);
    if (!match && last) {
      const slot = last.slotOf(target.id);
      if (last.config.matchId === msg.matchId) last.sendFinal(target.id, target);
      else if (msg.matchId === 0 && slot !== undefined) target.send({ t: "matchStart", slot, ...last.config });
    }
    if (match && !match.over) {
      const matchId = Number.isSafeInteger(msg.matchId) ? msg.matchId : 0;
      // A page that no longer has the match (loaded again) is sent its start once more, and loads it.
      if (!match.rejoin(target.id, target, matchId)) {
        const slot = match.slotOf(target.id);
        if (slot !== undefined) target.send({ t: "matchStart", slot, ...match.config });
      }
    }
    this.broadcast(room);
  }

  /** What the log says of a room's match: which, how far in. */
  private matchFields(room: Room): Record<string, unknown> {
    const match = this.matches.get(room);
    if (!match || match.over) return { inMatch: false };
    return { inMatch: true, matchId: match.config.matchId, running: match.running, tick: match.state.tick };
  }

  private chat(player: Player, msg: Extract<ClientMessage, { t: "chat" }>): void {
    const room = this.rooms.roomOf(player.id);
    const packet = sanitizeChatPacket(msg);
    if (!room || !packet || !player.chat.take(Date.now())) return;
    const fromTeam = this.teamOf(room, player.id);
    for (const p of room.players) {
      if (p.id === player.id) continue;
      if (!chatReaches(packet.channel, fromTeam, this.teamOf(room, p.id))) continue;
      this.players.get(p.id)?.send({ t: "chat", from: player.name, team: fromTeam, ...packet });
    }
  }

  /** The player's team in its room; a spectator's team chat reaches the other spectators (-1). */
  private teamOf(room: Room, id: PlayerId): 0 | 1 | -1 {
    return room.players.find((p) => p.id === id)?.team ?? -1;
  }

  private startMatch(room: Room): void {
    const seed = this.opts.randomInt(0xffffffff) >>> 0;
    const found = this.found.get(room);
    if (found) {
      found.cancel();
      this.found.delete(room);
    }
    const plan = room.startMatch(this.opts.random, seed);
    const levels = plan.config.champions.map((): number | null => null);
    for (const [id, slot] of plan.slots) levels[slot] = this.players.get(id)?.levelOf(plan.config.champions[slot]!) ?? null;
    plan.config.levels = levels;
    const seats = new Map<string, { slot: number; link: MatchPlayerLink }>();
    // Kept past their leaving: a player gone by the end still has the result.
    const fighters: Fighter[] = [];
    const format = { ...room.format };
    const quick = room.visibility === "matched";
    for (const [id, slot] of plan.slots) {
      const player = this.players.get(id);
      if (!player) continue;
      seats.set(id, { slot, link: player });
      fighters.push({ slot, player, account: null });
      player.send({ t: "matchStart", slot, ...plan.config });
    }
    this.ended.delete(room);
    const match = new ServerMatch(plan.config, seats, () => {
      if (this.matches.get(room) !== match) return;
      this.matches.delete(room);
      if (match.decided) this.ended.set(room, match);
      this.keep(match, { format, quick, arena: plan.config.arena }, fighters);
      this.finished[match.decided ? "played" : "abandoned"]++;
      this.finished.ticks += match.ticks;
      this.finished.droppedTicks += match.droppedTicks;
      this.finished.inputStarved += match.inputStarved;
      this.finished.pacedTicks += match.pacedTicks;
      room.endMatch(match.decided);
      this.broadcast(room);
      this.opts.onMatchesChanged?.(this.matches.size);
    }, () => {
      for (const f of fighters) f.account = f.player.account;
    });
    this.matches.set(room, match);
    this.matchesStarted++;
    this.broadcast(room);
    this.opts.onMatchesChanged?.(this.matches.size);
  }

  /** Writes the match down for the accounts that played it; one nobody has an account in is not kept. */
  private keep(match: ServerMatch, setting: Omit<MatchSetting, "accounts">, fighters: readonly Fighter[]): void {
    const { accounts } = this.opts;
    if (!accounts) return;
    const result = matchResult(match, { ...setting, accounts: new Map(fighters.flatMap(({ slot, account }) => (account ? [[slot, account] as const] : []))) });
    if (!result?.players.some((p) => p.account !== null)) return;
    void accounts.record(result);
    // Counted here as the database will count it: the player sees what the match gave at once, and nobody asks again.
    for (const { slot, player } of fighters) {
      const played = result.players[slot]!;
      const xp = masteryGain(result, played);
      if (!player.mastery || played.account === null || played.account !== player.account || xp === 0) continue;
      player.mastery = { ...player.mastery, [played.champion]: (player.mastery[played.champion] ?? 0) + xp };
      player.send({ t: "mastery", xp: player.mastery, gained: { matchId: match.config.matchId, champion: played.champion, xp } });
    }
  }

  /** Returns whether the player was in a room. */
  private leaveRoom(player: Player): boolean {
    const room = this.rooms.leave(player.id);
    if (room) this.afterLeave(room, player.id);
    return room !== null;
  }

  /** Someone left the room: its match stops (a fighter cannot be replaced halfway), the rest are told. */
  private afterLeave(room: Room, leaver: PlayerId): void {
    if (this.found.has(room)) return this.fallThrough(room);
    // A spectator leaving stops nothing.
    const match = this.matches.get(room);
    if (match?.slotOf(leaver) !== undefined) {
      if (match.decided) for (const p of room.players) {
        const remaining = this.players.get(p.id);
        if (remaining) match.sendFinal(p.id, remaining);
      }
      match.stop(leaver);
    }
    if (!room.isEmpty) this.broadcast(room);
    else {
      this.ended.delete(room);
      this.listChanged();
    }
  }

  /**
   * A player's connection closed. In a room, its seat is held for RESUME_GRACE_MS (its match paused meanwhile,
   * `ServerMatch.updateHold`) and the others are told; out of one, the player is gone.
   */
  private dropped(player: Player, info: CloseInfo): void {
    if (!this.players.has(player.id) || !player.socket) return;
    const now = this.now();
    player.socket = null;
    const path = player.peer?.isOpen ? "udp" : "tcp";
    player.peer?.close();
    player.peer = null;
    const room = this.rooms.roomOf(player.id);
    const fields = {
      player: player.id,
      room: room?.code ?? null,
      code: info.code ?? null,
      heartbeat: info.heartbeat === true,
      silentMs: now - player.lastHeardAt,
      connectedMs: now - player.connectedAt,
      path,
      ...(room ? this.matchFields(room) : {}),
    };
    if (!room || !player.greeted) {
      this.log("disconnect", fields);
      return this.forget(player);
    }
    // A quick match that has not started is not held for anybody: it falls through, the others back in the queue.
    if (this.found.has(room)) {
      this.log("disconnect", fields);
      return this.forget(player);
    }
    this.returns.dropped++;
    this.log("drop", { ...fields, holdMs: RESUME_GRACE_MS });
    player.awaySince = now;
    room.setAway(player.id, now + RESUME_GRACE_MS);
    this.matches.get(room)?.away(player.id);
    this.broadcast(room);
    player.cancelGrace = this.schedule(RESUME_GRACE_MS, () => {
      if (player.socket || !this.players.has(player.id)) return;
      this.returns.expired++;
      const at = this.rooms.roomOf(player.id);
      this.log("expire", { player: player.id, room: at?.code ?? null, awayMs: this.now() - (player.awaySince ?? now), ...(at ? this.matchFields(at) : {}) });
      this.forget(player);
    });
  }

  /** The player is gone for good: out of its room (its match stops), and its token is worth nothing. */
  private forget(player: Player): void {
    player.cancelGrace();
    this.unqueue(player, false);
    this.browsers.delete(player.id);
    this.listChanged();
    this.leaveRoom(player);
    this.players.delete(player.id);
    this.byToken.delete(player.token);
    player.peer?.close();
    player.peer = null;
  }

  private inRoom(player: Player, fn: (room: Room) => void): void {
    const room = this.rooms.roomOf(player.id);
    if (!room) return this.error(player, "not_in_room", "Join a room first");
    fn(room);
  }

  private inMatch(player: Player, fn: (match: ServerMatch) => void): void {
    const room = this.rooms.roomOf(player.id);
    const match = room && this.matches.get(room);
    if (match && !match.over) fn(match);
  }

  private broadcast(room: Room): void {
    const state = room.state(this.now());
    for (const p of state.players) {
      const level = this.players.get(p.id)?.levelOf(p.champion);
      if (level != null) p.level = level;
    }
    for (const p of room.players) this.players.get(p.id)?.send({ t: "room", room: state });
    // Throttled, and only while somebody looks: a room that went private must leave the list too.
    this.listChanged();
  }

  /** What the menu shows of the server. */
  lobbyStats(): LobbyStats {
    const searching = { 1: 0, 2: 0, 3: 0 } as Record<TeamSize, number>;
    for (const [n, q] of this.queues) searching[n] = q.length;
    return { online: this.players.size, searching, rooms: this.rooms.listed().length };
  }

  /** Something the list or the numbers show changed: they go out soon, once however many changes come meanwhile. */
  private listChanged(): void {
    if (this.listDue || (this.browsers.size === 0 && this.queuedCount() === 0)) return;
    this.listDue = this.schedule(LIST_PUSH_MS, () => {
      this.listDue = null;
      this.pushList();
    });
  }

  /** The list to those browsing it (or to `only`), and the numbers to them and to the queue. */
  private pushList(only?: Player[]): void {
    const stats = this.lobbyStats();
    const rooms = this.rooms.listed().slice(0, LIST_MAX_ROOMS).map((r) => r.summary());
    const browsing = only ?? [...this.browsers].flatMap((id) => this.players.get(id) ?? []);
    for (const p of browsing) {
      p.send({ t: "rooms", rooms });
      p.send({ t: "lobby", stats });
    }
    if (only) return;
    for (const q of this.queues.values()) for (const e of q) if (!this.browsers.has(e.id)) this.players.get(e.id)?.send({ t: "lobby", stats });
  }

  private queuedCount(): number {
    let n = 0;
    for (const q of this.queues.values()) n += q.length;
    return n;
  }

  private queueEntryOf(id: PlayerId): QueueEntry | undefined {
    for (const q of this.queues.values()) {
      const e = q.find((x) => x.id === id);
      if (e) return e;
    }
    return undefined;
  }

  /** Into the quick-match queue (out of its room and any other queue first); a match is made if enough are waiting. */
  private enqueue(player: Player, msg: Extract<ClientMessage, { t: "queue" }>): void {
    if (!isTeamSize(msg.size)) return this.error(player, "bad_message", "No such team size");
    const champion = isPlayablePick(msg.champion) ? msg.champion : null;
    if (!champion) return this.error(player, "bad_message", "Pick a champion first");
    this.unqueue(player, false);
    // Searching takes the player out of their room (the last quick match's, say), and they are told so.
    if (this.leaveRoom(player)) player.send({ t: "left" });
    const entry: QueueEntry = { id: player.id, since: this.now(), arenas: sanitizeArenaPool(msg.arenas), champion };
    this.queues.get(msg.size)!.push(entry);
    this.log("queue", { player: player.id, size: msg.size, waiting: this.queues.get(msg.size)!.length });
    player.send({ t: "queue", queued: true, size: msg.size, since: entry.since });
    this.tryMatch(msg.size);
    this.listChanged();
  }

  /** Out of the queue; `tell`: the player asked, and is told. */
  private unqueue(player: Player, tell: boolean): void {
    for (const q of this.queues.values()) {
      const at = q.findIndex((e) => e.id === player.id);
      if (at >= 0) {
        q.splice(at, 1);
        this.listChanged();
      }
    }
    if (tell) player.send({ t: "queue", queued: false });
  }

  /**
   * As many matches as the queue fills, the longest waiting first (no rules of matching yet): each is a room of its
   * own, never listed, whose players are told and whose match starts once the splash is over.
   */
  private tryMatch(size: TeamSize): void {
    const queue = this.queues.get(size)!;
    while (queue.length >= 2 * size) {
      const entries = queue.splice(0, 2 * size);
      // Who plays with whom is drawn: the queue's order says only who goes first.
      const order = [...entries];
      for (let i = order.length - 1; i > 0; i--) {
        const j = this.opts.randomInt(i + 1);
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      const arena = pickMatchArena(order.map((e) => e.arenas), this.opts.random);
      const room = this.rooms.createMatched(
        order.map((e) => ({ id: e.id, name: this.players.get(e.id)?.name ?? "", champion: e.champion })),
        { size, vs: "players" },
        arena,
      );
      this.log("match_found", { room: room.code, size, arena, waitedMs: this.now() - entries[0]!.since });
      const cancel = this.schedule(MATCH_FOUND_MS, () => {
        if (this.found.get(room)?.cancel !== cancel) return;
        // Nobody can leave a seat of a matched room, but should it not start, nobody is left waiting on the splash.
        if (room.readyAll()) this.startMatch(room);
        else this.fallThrough(room);
      });
      this.found.set(room, { entries, size, cancel });
      this.broadcast(room);
      for (const e of entries) {
        const p = this.players.get(e.id);
        p?.send({ t: "queue", queued: false });
        p?.send({ t: "matchFound", inMs: MATCH_FOUND_MS });
      }
    }
  }

  /**
   * Somebody left a quick match during its splash: the match is off, and the others go back to the front of the
   * queue, where they were, and are told.
   */
  private fallThrough(room: Room): void {
    const found = this.found.get(room)!;
    this.found.delete(room);
    found.cancel();
    const back = found.entries.filter((e) => room.has(e.id));
    const size = found.size;
    for (const e of back) {
      this.rooms.leave(e.id);
      const p = this.players.get(e.id);
      if (!p) continue;
      p.send({ t: "left" });
      p.send({ t: "queue", queued: true, size, since: e.since });
    }
    this.queues.get(size)!.unshift(...back.filter((e) => this.players.has(e.id)));
    this.log("match_fell_through", { room: room.code, back: back.length });
    this.tryMatch(size);
    this.listChanged();
  }

  private error(player: Player, code: ServerErrorCode, message: string): void {
    player.send({ t: "error", code, message });
  }
}
