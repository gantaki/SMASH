// The connection to the authoritative game server (ADR 0051): a WebSocket for the room and the match's control, and a
// WebRTC connection whose data channels carry the match on UDP (the commands one way, the snapshots the other). Until
// the data channels open, or where UDP never gets through, the match goes over the WebSocket instead.

import type { GameSnapshot } from "@smash/netcode";
import {
  CLOSE_TAKEN_OVER,
  PLAY_PATH,
  PROTOCOL_VERSION,
  SERVER_CHANNELS,
  decode,
  packInputs,
  type ClientMessage,
  type DropReport,
  type NetInput,
  type PeerControlMessage,
  type ServerMessage,
} from "@smash/protocol";
import type { MatchLink, NetCounters } from "./p2p.ts";
import { ATTEMPT_TIMEOUT_MS, CLIENT_CLOSE, RESUME_ASK_AGAIN_MS, SilenceWatch, reconnectDelay, withinGrace } from "./reconnect.ts";
import { canUnpack, unpack } from "./unpack.ts";

/** The game server of the production build: the Fly.io app `smash-chr4pg` (fly.toml). */
export const HOSTED_GAME_SERVER = "wss://smash-chr4pg.fly.dev" + PLAY_PATH;
/** Every slot of a server match is fed by the server: Game.ts's `peerIds` hold this. */
export const SERVER_PEER_ID = "server";
/** Commands bundled into each unreliable packet (the latest last), so a lost packet costs nothing. */
const INPUT_REDUNDANCY = 4;
/** A snapshot longer than this is not read. */
const MAX_SNAP_CHARS = 4 * 1024 * 1024;

/** VITE_GAME_SERVER wins; else the hosted server in a production build, the dev server (`pnpm dev`) in development. */
export function gameServerUrl(env: { configured?: string; production: boolean; hostname: string; secure: boolean }): string {
  if (env.configured) return env.configured;
  if (env.production) return HOSTED_GAME_SERVER;
  return `${env.secure ? "wss" : "ws"}://${env.hostname}:2567${PLAY_PATH}`;
}

type Listener<T> = (value: T, fromId: string) => void;

class Listeners<T> {
  private readonly fns = new Set<Listener<T>>();
  on(fn: Listener<T>): () => void {
    this.fns.add(fn);
    return () => {
      this.fns.delete(fn);
    };
  }
  emit(value: T, fromId = SERVER_PEER_ID): void {
    for (const fn of [...this.fns]) fn(value, fromId);
  }
  clear(): void {
    this.fns.clear();
  }
}

export interface ServerConnectionEvents {
  /** The socket is open and the server said who we are: a new player (a resume from storage that was refused too). */
  welcome(playerId: string): void;
  /** The server gave this connection back its seat (after a drop, or from a page loaded again): we are `playerId`. */
  resumed(playerId: string): void;
  /** The connection was lost with a seat held: trying to take it back. `welcome`/`resumed` or `closed` follows. */
  reconnecting(): void;
  /** Anything about the room (room, left, matchStart, chat, error). */
  message(msg: ServerMessage): void;
  /**
   * The connection is gone for good (the server went away, or the seat could not be taken back). `takenOver`: another
   * page took the seat (it plays the match now), so this one must not take it back.
   */
  closed(takenOver: boolean): void;
  /** A round trip measured, in milliseconds. */
  ping(ms: number): void;
}

export interface ServerConnectionOptions {
  /**
   * Come back as the player of this token (kept in storage: a page loaded again, a tab closed and opened again, or the
   * menu's "Return to the match") instead of saying hello as a new one. It takes the seat only if its player is away,
   * never from a page still playing (a tab duplicated copies the token). `otherTab`: the token was kept by another tab
   * (else it is this tab's own, whose old socket may not be closed on the server yet: asked once more, a second later).
   * `fallback`: refused, the connection says hello as a new player (it joins the room afresh); without it, the refusal
   * is a `resume_failed` error and nothing more.
   */
  resume?: { token: string; otherTab: boolean; fallback: boolean };
  /** Whether the player holds a seat (it is in a room): a lost connection is then taken back, else just closed. */
  holdsSeat(): boolean;
  /** The match the page has, 0 for none: said when the seat is taken back. */
  matchId(): number;
}

type Phase = "connecting" | "open" | "reconnecting" | "closed";

/**
 * One player's connection to the game server. If it drops while the player holds a seat, it opens new sockets until
 * the server gives the seat back (`resume`, ADR 0055) or holds it no longer, and the same `link` carries the match on:
 * the game never sees the connection change, only a full snapshot after the gap.
 */
export class ServerConnection {
  private ws: WebSocket | null = null;
  private phase: Phase = "connecting";
  private pc: RTCPeerConnection | null = null;
  private inputDc: RTCDataChannel | null = null;
  private snapDc: RTCDataChannel | null = null;
  private readonly control = new Listeners<PeerControlMessage>();
  private readonly snaps = new Listeners<GameSnapshot>();
  private readonly recentInputs: NetInput[] = [];
  private readonly counters: NetCounters = { snapsOut: 0, snapBytesOut: 0, snapsIn: 0, snapBytesIn: 0, snapBuffered: 0 };
  private pingTimer = 0;
  private pingSeq = 0;
  /** The seat's token: from the first welcome, or the one kept by a page loaded again. */
  private seatToken: string | null = null;
  /** The token this connection is taking a seat back with, while it does. */
  private resuming: { token: string; fromStorage: boolean; askedAgain?: boolean } | null = null;
  private resumeTimer = 0;
  /** The id and token the server gave this socket in its welcome: this page's own if a resume from storage is refused. */
  private freshId = "";
  private freshToken: string | null = null;
  /** What was seen of the drop, sent with the resume for the server's log. */
  private report: DropReport = {};
  private lostAt = 0;
  private attempts = 0;
  private retryTimer = 0;
  private attemptTimer = 0;
  private hiddenSince: number | null = null;
  private readonly watch = new SilenceWatch(performance.now());
  private watchTimer = 0;
  /** The last match this page said it had loaded: said again on a resume, in case the first was lost with the socket. */
  private loadedMatch = 0;
  private readonly onVisibility = () => {
    if (document.hidden) {
      this.hiddenSince ??= performance.now();
      return;
    }
    this.hiddenSince = null;
    // Back on the tab: a connection lost meanwhile is tried at once, not at the throttled timer's next beat.
    if (this.phase === "reconnecting") this.attemptNow();
  };
  private readonly onOnline = () => {
    if (this.phase === "reconnecting") this.attemptNow();
  };
  private readonly onOffline = () => {
    if (this.phase === "reconnecting") this.report.wentOffline = true;
  };
  /** What a running match is given (Game.ts). */
  readonly link: MatchLink;

  constructor(
    private readonly url: string,
    private name: string,
    private readonly on: ServerConnectionEvents,
    private readonly opts: ServerConnectionOptions,
  ) {
    if (opts.resume) {
      this.seatToken = opts.resume.token;
      // This tab's own seat: its old page's socket may still be open on the server, so it is asked again once.
      this.resuming = { token: opts.resume.token, fromStorage: true, askedAgain: opts.resume.otherTab };
      this.report = { reloaded: true };
    }
    this.hiddenSince = document.hidden ? performance.now() : null;
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("online", this.onOnline);
    window.addEventListener("offline", this.onOffline);
    this.watchTimer = window.setInterval(() => this.checkSilence(), 1000);
    this.link = this.makeLink();
    this.openSocket();
  }

  get open(): boolean {
    return this.phase === "open" && this.ws?.readyState === WebSocket.OPEN;
  }

  /** The seat's token, once the server has given one: kept by the page so a reload can come back (reconnect.ts). */
  get token(): string | null {
    return this.seatToken;
  }

  /** The server keeps the matches of players with an account, and takes `auth` (ADR 0068). */
  accounts = false;

  /** The match goes over the data channels (UDP) now. */
  get onUdp(): boolean {
    return this.inputDc?.readyState === "open" && this.snapDc?.readyState === "open";
  }

  /** Sent only while the server knows this socket as the player: not while a seat is being taken back. */
  send(msg: ClientMessage): void {
    if (this.phase === "open") this.sendRaw(msg);
  }

  private sendRaw(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** A new name: said to the server now, and with every hello after (a connection taken back). */
  rename(name: string): void {
    if (name === this.name) return;
    this.name = name;
    this.send({ t: "hello", version: PROTOCOL_VERSION, name });
  }

  /** Leaves on purpose: the server frees the seat at once. */
  close(): void {
    if (this.phase === "closed") return;
    if (this.phase === "open") this.send({ t: "leave" });
    this.shutdown(false);
  }

  /** The page goes away in a match: the socket closes without leaving, so the seat is held for a reload to take back. */
  drop(): void {
    this.shutdown(false, CLIENT_CLOSE.pageLeft);
  }

  private openSocket(): void {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.watch.heard(performance.now());
      if (typeof ev.data === "string") this.receive(ev.data);
    };
    ws.onclose = (ev) => {
      if (this.ws === ws) this.socketLost(ev.code);
    };
    ws.onerror = () => ws.close();
  }

  /** The socket closed (or the watchdog gave up on it). */
  private socketLost(code: number): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onmessage = ws.onclose = ws.onerror = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close(CLIENT_CLOSE.silent);
    }
    window.clearTimeout(this.attemptTimer);
    window.clearTimeout(this.resumeTimer);
    this.stopPing();
    this.closePeer();
    if (this.phase === "closed") return;
    // A newer page has the seat now: taking it back would take it from that page, and that page from this one.
    if (code === CLOSE_TAKEN_OVER) return this.shutdown(true, 1000, true);
    if (this.phase === "open" && this.seatToken && this.opts.holdsSeat()) {
      const now = performance.now();
      this.phase = "reconnecting";
      this.lostAt = Date.now();
      this.attempts = 0;
      this.report = { closeCode: code, hidden: document.hidden, ...(this.hiddenSince !== null ? { hiddenMs: Math.round(now - this.hiddenSince) } : {}) };
      this.resuming = { token: this.seatToken, fromStorage: false };
      this.on.reconnecting();
      this.scheduleAttempt();
      return;
    }
    if (this.phase === "reconnecting") return this.scheduleAttempt();
    this.shutdown(true);
  }

  private scheduleAttempt(): void {
    // Wall clock: the server's wait goes on while this page is hidden and its timers are slowed.
    if (!withinGrace(this.lostAt, Date.now())) return this.shutdown(true);
    window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.attemptNow(), reconnectDelay(this.attempts));
  }

  private attemptNow(): void {
    window.clearTimeout(this.retryTimer);
    if (this.phase !== "reconnecting" || this.ws) return;
    if (!withinGrace(this.lostAt, Date.now())) return this.shutdown(true);
    this.report.attempt = this.attempts++;
    this.openSocket();
    const ws = this.ws;
    // A network that does not answer leaves a socket connecting for a long time: the next attempt goes instead.
    this.attemptTimer = window.setTimeout(() => {
      if (this.ws === ws && this.phase === "reconnecting") this.socketLost(CLIENT_CLOSE.silent);
    }, ATTEMPT_TIMEOUT_MS);
  }

  private checkSilence(): void {
    if (this.phase !== "open" || !this.ws) return;
    if (this.watch.check(performance.now(), !document.hidden)) this.socketLost(CLIENT_CLOSE.silent);
  }

  /** Asks for the seat back. From storage only if its player is away: never from a page still playing it. */
  private askResume(): void {
    if (!this.resuming || this.phase === "closed") return;
    this.sendRaw({
      t: "resume",
      version: PROTOCOL_VERSION,
      token: this.resuming.token,
      matchId: this.opts.matchId(),
      report: this.report,
      ...(this.resuming.fromStorage ? { ifAway: true } : {}),
    });
  }

  private shutdown(notify: boolean, code = 1000, takenOver = false): void {
    if (this.phase === "closed") return;
    this.phase = "closed";
    window.clearInterval(this.watchTimer);
    window.clearTimeout(this.resumeTimer);
    window.clearTimeout(this.retryTimer);
    window.clearTimeout(this.attemptTimer);
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("online", this.onOnline);
    window.removeEventListener("offline", this.onOffline);
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onmessage = ws.onclose = ws.onerror = null;
      ws.close(code);
    }
    this.closePeer();
    this.control.clear();
    this.snaps.clear();
    if (notify) this.on.closed(takenOver);
  }

  private closePeer(): void {
    for (const dc of [this.inputDc, this.snapDc]) dc?.close();
    this.pc?.close();
    this.pc = this.inputDc = this.snapDc = null;
  }

  private receive(raw: string): void {
    const msg = decode<ServerMessage>(raw);
    if (!msg) return;
    switch (msg.t) {
      case "welcome":
        this.accounts = msg.accounts === true;
        this.freshId = msg.playerId;
        this.freshToken = typeof msg.token === "string" ? msg.token : null;
        if (this.resuming) return this.askResume();
        this.seatToken = this.freshToken;
        return this.greet();
      case "resumed":
        if (!this.resuming) return;
        window.clearTimeout(this.attemptTimer);
        this.resuming = null;
        this.phase = "open";
        this.attempts = 0;
        this.startPing();
        // The fight's start was said while the socket was down: said again (the server takes it once).
        if (this.loadedMatch && this.loadedMatch === this.opts.matchId()) this.send({ t: "loaded", matchId: this.loadedMatch });
        this.on.resumed(msg.playerId);
        return;
      case "error":
        if (msg.code === "resume_failed" && this.resuming) {
          const resuming = this.resuming;
          if (resuming.fromStorage && !resuming.askedAgain) {
            resuming.askedAgain = true;
            this.resumeTimer = window.setTimeout(() => this.askResume(), RESUME_ASK_AGAIN_MS);
            return;
          }
          this.resuming = null;
          if (resuming.fromStorage) {
            // A page loaded again whose seat is gone carries on as a new player (it joins its room afresh); the menu's
            // return is told it was refused (and forgets the seat: `token` is still the refused one).
            if (this.opts.resume?.fallback) {
              this.seatToken = this.freshToken;
              return this.greet();
            }
            this.on.message(msg);
            return;
          }
          // …a connection lost in a room whose seat is gone has nothing to come back to.
          return this.shutdown(true);
        }
        this.on.message(msg);
        return;
      case "rtc":
        void this.rtc(msg);
        return;
      case "snap":
        if (raw.length <= MAX_SNAP_CHARS) this.snapArrived(msg.snap as GameSnapshot, raw.length);
        return;
      case "go":
        this.control.emit({ t: "go", matchId: msg.matchId });
        return;
      case "pong":
        this.pong(msg.sentAt);
        return;
      default:
        this.on.message(msg);
    }
  }

  /** Says hello as a new player. */
  private greet(): void {
    this.phase = "open";
    this.send({ t: "hello", version: PROTOCOL_VERSION, name: this.name });
    this.startPing();
    this.on.welcome(this.freshId);
  }

  /** The server offers a WebRTC connection; we answer. A browser that cannot keeps the match on the WebSocket. */
  private async rtc(msg: Extract<ServerMessage, { t: "rtc" }>): Promise<void> {
    if (this.phase !== "open") return;
    try {
      if (msg.sdp && msg.type === "offer") {
        this.pc?.close();
        const pc = new RTCPeerConnection({ iceServers: [] });
        this.pc = pc;
        this.inputDc = pc.createDataChannel(SERVER_CHANNELS.input.label, {
          negotiated: true,
          id: SERVER_CHANNELS.input.id,
          ordered: false,
          maxRetransmits: 0,
        });
        // Unordered and never resent, as the server sends them (ADR 0063): a lost snapshot is passed over.
        this.snapDc = pc.createDataChannel(SERVER_CHANNELS.snap.label, {
          negotiated: true,
          id: SERVER_CHANNELS.snap.id,
          ordered: false,
          maxRetransmits: 0,
        });
        this.inputDc.onmessage = (ev) => {
          this.watch.heard(performance.now());
          const m = typeof ev.data === "string" ? decode<ServerMessage>(ev.data) : null;
          if (m?.t === "pong") this.pong(m.sentAt);
        };
        this.snapDc.binaryType = "arraybuffer";
        this.snapDc.onmessage = async (ev: MessageEvent<string | ArrayBuffer>) => {
          this.watch.heard(performance.now());
          try {
            // One that is unpacked after a newer one is passed over, as one that came late is.
            const json = typeof ev.data === "string" ? ev.data : await unpack(ev.data);
            if (json.length > MAX_SNAP_CHARS) return;
            this.snapArrived(JSON.parse(json) as GameSnapshot, typeof ev.data === "string" ? json.length : ev.data.byteLength);
          } catch {
            // A malformed snapshot is dropped; the next one builds on one we have.
          }
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate?.candidate) this.send({ t: "rtc", candidate: ev.candidate.candidate, mid: ev.candidate.sdpMid ?? "0" });
        };
        await pc.setRemoteDescription({ type: "offer", sdp: msg.sdp });
        await pc.setLocalDescription();
        if (pc.localDescription) this.send({ t: "rtc", sdp: pc.localDescription.sdp, packed: canUnpack() });
      } else if (msg.candidate && this.pc) {
        await this.pc.addIceCandidate({ candidate: msg.candidate, sdpMid: msg.mid ?? "0" });
      }
    } catch {
      // No WebRTC here, or the server's description was refused: the WebSocket carries the match.
    }
  }

  private snapArrived(snap: GameSnapshot, chars: number): void {
    this.counters.snapsIn++;
    this.counters.snapBytesIn += chars;
    this.snaps.emit(snap);
  }

  private startPing(): void {
    const ping = () => {
      const msg: ClientMessage = { t: "ping", id: ++this.pingSeq, sentAt: performance.now() };
      // Over the path the match takes, so the ping is what the match feels.
      if (this.onUdp) {
        try {
          this.inputDc!.send(JSON.stringify(msg));
          return;
        } catch {
          // The channel just closed: the WebSocket.
        }
      }
      this.send(msg);
    };
    this.stopPing();
    ping();
    this.pingTimer = window.setInterval(ping, 2000);
  }

  private stopPing(): void {
    window.clearInterval(this.pingTimer);
    this.pingTimer = 0;
  }

  private pong(sentAt: unknown): void {
    if (typeof sentAt !== "number" || !Number.isFinite(sentAt)) return;
    this.on.ping(Math.max(1, Math.round(performance.now() - sentAt)));
  }

  private makeLink(): MatchLink {
    return {
      sendControl: (msg) => {
        if (msg.t === "loaded") this.loadedMatch = msg.matchId;
        if (msg.t === "loaded" || msg.t === "resync") this.send({ t: msg.t, matchId: msg.matchId });
      },
      onControl: (fn) => this.control.on(fn),
      sendInput: (input, _hostId, ack = -1) => {
        // A packet holds commands of consecutive seqs (InputPacket): another match, or a gap, starts it over.
        const last = this.recentInputs[this.recentInputs.length - 1];
        if (last && (last.matchId !== input.matchId || last.seq + 1 !== input.seq)) this.recentInputs.length = 0;
        this.recentInputs.push(input);
        if (this.recentInputs.length > INPUT_REDUNDANCY) this.recentInputs.shift();
        if (this.onUdp) {
          try {
            this.inputDc!.send(JSON.stringify(packInputs(this.recentInputs, ack)));
            return;
          } catch {
            // The channel just closed: the WebSocket.
          }
        }
        // The WebSocket loses nothing: the latest command is enough.
        this.send(packInputs([input], ack));
      },
      // The server sends the snapshots; a player never receives commands.
      onInput: () => () => {},
      sendSnap: () => {},
      canSendSnap: () => true,
      netCounters: () => ({ ...this.counters, snapBuffered: 0 }),
      onSnap: (fn) => this.snaps.on(fn),
      path: () => (this.onUdp ? "udp" : "tcp"),
    };
  }
}
