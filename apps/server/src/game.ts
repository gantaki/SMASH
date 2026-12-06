// The game server (ADR 0051): players connect over a WebSocket, meet in rooms, and play matches the server runs.
// Each player also gets a WebRTC connection to the server (peer.ts) once it says hello: the match's traffic goes
// over its data channels on UDP when they are open, and over the WebSocket when they are not.
//
// Transport-free: a player's socket and peer come in as interfaces, so the tests drive it without a network.

import { sanitizeChatPacket, chatReaches, createChatLimiter, decode, PROTOCOL_VERSION, sanitizePlayerName } from "@smash/protocol";
import type { ClientMessage, PlayerId, ServerErrorCode, ServerMessage } from "@smash/protocol";
import type { GameSnapshot } from "@smash/netcode";
import { ServerMatch, type MatchPlayerLink } from "./match.ts";
import { RoomRegistry, type Room } from "./room.ts";
import type { PeerSignals } from "./peer.ts";

/** What the server needs of a player's WebSocket. */
export interface PlayerSocket {
  send(text: string): void;
  /** Bytes handed to the socket and not yet sent. */
  bufferedAmount(): number;
  close(): void;
}

/** What the server needs of a player's WebRTC connection (peer.ts). */
export interface PlayerPeer {
  readonly isOpen: boolean;
  signal(msg: { sdp?: unknown; candidate?: unknown; mid?: unknown }): void;
  canSendSnap(): boolean;
  sendSnap(json: string): boolean;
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
const MAX_INPUTS_PER_PACKET = 8;
const MAX_MESSAGE_CHARS = 64 * 1024;

export interface GameServerOptions {
  randomInt: (n: number) => number;
  random: () => number;
  makePeer?: PeerFactory;
  /** A match started or ended: the caller runs the loop only while there are matches. */
  onMatchesChanged?: (count: number) => void;
}

class Player implements MatchPlayerLink {
  name = "Player";
  greeted = false;
  peer: PlayerPeer | null = null;
  readonly chat = createChatLimiter();

  constructor(readonly id: PlayerId, private readonly socket: PlayerSocket, private readonly traffic: Traffic) {}

  send(msg: ServerMessage): void {
    try {
      this.socket.send(JSON.stringify(msg));
    } catch {
      // The socket is closing; its close handler cleans up.
    }
  }

  sendSnapshot(snap: GameSnapshot): void {
    const json = JSON.stringify(snap);
    if (this.peer?.isOpen && this.peer.sendSnap(json)) return this.count("udp", json.length);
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
    if (this.peer?.isOpen) return this.peer.canSendSnap();
    return this.socket.bufferedAmount() <= WS_SNAP_BACKLOG_BYTES;
  }

  sendGo(matchId: number): void {
    this.send({ t: "go", matchId });
  }

  close(): void {
    this.peer?.close();
    this.peer = null;
    this.socket.close();
  }
}

export class GameServer {
  private readonly rooms: RoomRegistry;
  private readonly players = new Map<PlayerId, Player>();
  private readonly matches = new Map<Room, ServerMatch>();
  private nextId = 1;
  private readonly traffic: Traffic = {
    snapshots: { udp: 0, tcp: 0 },
    snapshotBytes: { udp: 0, tcp: 0 },
    inputPackets: { udp: 0, tcp: 0 },
  };
  /** Totals of the matches that are over; the running ones are added when asked (stats). */
  private readonly finished = { played: 0, abandoned: 0, ticks: 0, droppedTicks: 0, inputStarved: 0 };
  private matchesStarted = 0;

  constructor(private readonly opts: GameServerOptions) {
    this.rooms = new RoomRegistry(opts.randomInt);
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

  /** Players by where they are: in a running match over UDP or over TCP, or not in one (a lobby, a menu). */
  playerPaths(): Record<"udp" | "tcp" | "lobby", number> {
    const out = { udp: 0, tcp: 0, lobby: 0 };
    for (const p of this.players.values()) {
      const room = this.rooms.roomOf(p.id);
      const match = room && this.matches.get(room);
      if (!match?.running) out.lobby++;
      else out[p.peer?.isOpen ? "udp" : "tcp"]++;
    }
    return out;
  }

  /** Running totals since the server started, the matches in progress included: they only ever grow. */
  totals() {
    const t = { ...this.finished, started: this.matchesStarted, traffic: this.traffic };
    for (const m of this.matches.values()) {
      t.ticks += m.ticks;
      t.droppedTicks += m.droppedTicks;
      t.inputStarved += m.inputStarved;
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

  /** A player connected: returns what its socket hands on (messages, close). */
  connect(socket: PlayerSocket): { receive(text: string): void; close(): void } {
    const id = `p${this.nextId++}-${this.opts.randomInt(1e9).toString(36)}`;
    const player = new Player(id, socket, this.traffic);
    this.players.set(id, player);
    player.send({ t: "welcome", playerId: id, version: PROTOCOL_VERSION });
    return {
      receive: (text) => this.receive(player, text),
      close: () => this.disconnect(player),
    };
  }

  /** Real time passes for every match. */
  advance(seconds: number): void {
    for (const match of [...this.matches.values()]) match.advance(seconds);
  }

  private receive(player: Player, text: string, viaPeer = false): void {
    if (text.length > MAX_MESSAGE_CHARS) return;
    const msg = decode<ClientMessage>(text);
    if (!msg) return this.error(player, "bad_message", "Unreadable message");
    // Only the match's own traffic may come over the data channel.
    if (viaPeer && msg.t !== "in" && msg.t !== "ping") return;
    if (!player.greeted && msg.t !== "hello") return this.error(player, "bad_message", "Say hello first");

    switch (msg.t) {
      case "hello": {
        if (msg.version !== PROTOCOL_VERSION) {
          return this.error(player, "bad_version", `This server speaks protocol v${PROTOCOL_VERSION}; reload the page`);
        }
        player.name = sanitizePlayerName(msg.name);
        if (!player.greeted) {
          player.greeted = true;
          player.peer = this.opts.makePeer?.(player.id, {
            signal: (s) => player.send({ t: "rtc", ...s }),
            input: (t) => this.receive(player, t, true),
            openChanged: () => {},
          }) ?? null;
        }
        return;
      }
      case "rtc":
        return player.peer?.signal(msg);
      case "create": {
        this.leaveRoom(player);
        const room = this.rooms.create(player.id, player.name, msg.champion, msg.mode);
        return this.broadcast(room);
      }
      case "join": {
        const code = String(msg.code ?? "").toUpperCase();
        const before = this.rooms.roomOf(player.id);
        const res = this.rooms.join(code, player.id, player.name, msg.champion);
        if (typeof res === "string") {
          return this.error(player, res, res === "room_full" ? "There are already two players in this room" : `No room ${code}`);
        }
        if (before && before !== res) this.afterLeave(before);
        return this.broadcast(res);
      }
      case "pick":
        return this.inRoom(player, (room) => room.pick(player.id, msg.champion) && this.broadcast(room));
      case "ready":
        return this.inRoom(player, (room) => {
          const start = room.setReady(player.id, msg.ready === true, msg);
          this.broadcast(room);
          if (start) this.startMatch(room);
        });
      case "mode":
        return this.inRoom(player, (room) => {
          if (room.setMode(player.id, msg.mode)) this.broadcast(room);
          else if (room.hostId !== player.id) this.error(player, "not_host", "Only the host picks what the room plays");
        });
      case "rematch":
        return this.inRoom(player, (room) => {
          const start = room.setRematch(player.id, msg.ready === true, msg.champion, msg);
          this.broadcast(room);
          if (start) this.startMatch(room);
        });
      case "leave":
        this.leaveRoom(player);
        return player.send({ t: "left" });
      case "chat":
        return this.chat(player, msg);
      case "loaded":
        return this.inMatch(player, (match) => match.loaded(player.id, msg.matchId));
      case "resync":
        return this.inMatch(player, (match) => match.resync(player.id, msg.matchId));
      case "in": {
        if (!Array.isArray(msg.inputs)) return;
        const inputs = msg.inputs.slice(-MAX_INPUTS_PER_PACKET);
        return this.inMatch(player, (match) => {
          this.traffic.inputPackets[viaPeer ? "udp" : "tcp"]++;
          for (const input of inputs) match.pushInput(player.id, input);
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

  private chat(player: Player, msg: Extract<ClientMessage, { t: "chat" }>): void {
    const room = this.rooms.roomOf(player.id);
    const packet = sanitizeChatPacket(msg);
    if (!room || !packet || !player.chat.take(Date.now())) return;
    const fromTeam = this.teamOf(room, player.id);
    for (const p of room.players) {
      if (p.id === player.id) continue;
      if (!chatReaches(packet.channel, fromTeam, this.teamOf(room, p.id))) continue;
      this.players.get(p.id)?.send({ t: "chat", from: player.name, ...packet });
    }
  }

  /** In a duel the host is team 0 and the other team 1; in co-op both are team 0. */
  private teamOf(room: Room, id: PlayerId): 0 | 1 {
    return room.mode === "duel" && id !== room.hostId ? 1 : 0;
  }

  private startMatch(room: Room): void {
    const seed = this.opts.randomInt(0xffffffff) >>> 0;
    const plan = room.startMatch(this.opts.random, seed);
    const seats = new Map<string, { slot: number; link: MatchPlayerLink }>();
    for (const [id, slot] of plan.slots) {
      const player = this.players.get(id);
      if (!player) continue;
      seats.set(id, { slot, link: player });
      player.send({ t: "matchStart", slot, ...plan.config });
    }
    const match = new ServerMatch(plan.config, seats, () => {
      if (this.matches.get(room) !== match) return;
      this.matches.delete(room);
      this.finished[match.decided ? "played" : "abandoned"]++;
      this.finished.ticks += match.ticks;
      this.finished.droppedTicks += match.droppedTicks;
      this.finished.inputStarved += match.inputStarved;
      room.endMatch();
      this.broadcast(room);
      this.opts.onMatchesChanged?.(this.matches.size);
    });
    this.matches.set(room, match);
    this.matchesStarted++;
    this.broadcast(room);
    this.opts.onMatchesChanged?.(this.matches.size);
  }

  private leaveRoom(player: Player): void {
    const room = this.rooms.leave(player.id);
    if (room) this.afterLeave(room);
  }

  /** Someone left the room: its match stops (a fighter cannot be replaced halfway), the rest are told. */
  private afterLeave(room: Room): void {
    this.matches.get(room)?.stop();
    if (!room.isEmpty) this.broadcast(room);
  }

  private disconnect(player: Player): void {
    if (!this.players.has(player.id)) return;
    this.leaveRoom(player);
    this.players.delete(player.id);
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
    const state = room.state();
    for (const p of room.players) this.players.get(p.id)?.send({ t: "room", room: state });
  }

  private error(player: Player, code: ServerErrorCode, message: string): void {
    player.send({ t: "error", code, message });
  }
}
