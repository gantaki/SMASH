// The connection to the authoritative game server (ADR 0051): a WebSocket for the room and the match's control, and a
// WebRTC connection whose data channels carry the match on UDP (the commands one way, the snapshots the other). Until
// the data channels open, or where UDP never gets through, the match goes over the WebSocket instead.

import type { GameSnapshot } from "@smash/netcode";
import {
  PLAY_PATH,
  PROTOCOL_VERSION,
  SERVER_CHANNELS,
  decode,
  type ClientMessage,
  type NetInput,
  type PeerControlMessage,
  type ServerMessage,
} from "@smash/protocol";
import type { MatchLink, NetCounters } from "./p2p.ts";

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
  /** The socket is open and the server said who we are. */
  welcome(playerId: string): void;
  /** Anything about the room (room, left, matchStart, chat, error). */
  message(msg: ServerMessage): void;
  /** The socket closed (the server went away, or we left). */
  closed(): void;
  /** A round trip measured, in milliseconds. */
  ping(ms: number): void;
}

export class ServerConnection {
  private readonly ws: WebSocket;
  private pc: RTCPeerConnection | null = null;
  private inputDc: RTCDataChannel | null = null;
  private snapDc: RTCDataChannel | null = null;
  private readonly control = new Listeners<PeerControlMessage>();
  private readonly snaps = new Listeners<GameSnapshot>();
  private readonly recentInputs: NetInput[] = [];
  private readonly counters: NetCounters = { snapsOut: 0, snapBytesOut: 0, snapsIn: 0, snapBytesIn: 0, snapBuffered: 0 };
  private pingTimer = 0;
  private pingSeq = 0;
  private closed = false;
  /** What a running match is given (Game.ts). */
  readonly link: MatchLink;

  constructor(url: string, private readonly name: string, private readonly on: ServerConnectionEvents) {
    this.ws = new WebSocket(url);
    this.ws.onmessage = (ev) => typeof ev.data === "string" && this.receive(ev.data);
    this.ws.onclose = () => this.shutdown(true);
    this.ws.onerror = () => this.ws.close();
    this.link = this.makeLink();
  }

  get open(): boolean {
    return !this.closed && this.ws.readyState === WebSocket.OPEN;
  }

  /** The match goes over the data channels (UDP) now. */
  get onUdp(): boolean {
    return this.inputDc?.readyState === "open" && this.snapDc?.readyState === "open";
  }

  send(msg: ClientMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close(): void {
    if (this.closed) return;
    this.send({ t: "leave" });
    this.shutdown(false);
    this.ws.close();
  }

  private shutdown(notify: boolean): void {
    if (this.closed) return;
    this.closed = true;
    window.clearInterval(this.pingTimer);
    for (const dc of [this.inputDc, this.snapDc]) dc?.close();
    this.pc?.close();
    this.pc = this.inputDc = this.snapDc = null;
    this.control.clear();
    this.snaps.clear();
    if (notify) this.on.closed();
  }

  private receive(raw: string): void {
    const msg = decode<ServerMessage>(raw);
    if (!msg) return;
    switch (msg.t) {
      case "welcome":
        this.send({ t: "hello", version: PROTOCOL_VERSION, name: this.name });
        this.startPing();
        this.on.welcome(msg.playerId);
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

  /** The server offers a WebRTC connection; we answer. A browser that cannot keeps the match on the WebSocket. */
  private async rtc(msg: Extract<ServerMessage, { t: "rtc" }>): Promise<void> {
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
        this.snapDc = pc.createDataChannel(SERVER_CHANNELS.snap.label, { negotiated: true, id: SERVER_CHANNELS.snap.id, ordered: true });
        this.inputDc.onmessage = (ev) => {
          const m = typeof ev.data === "string" ? decode<ServerMessage>(ev.data) : null;
          if (m?.t === "pong") this.pong(m.sentAt);
        };
        this.snapDc.onmessage = (ev) => {
          if (typeof ev.data !== "string" || ev.data.length > MAX_SNAP_CHARS) return;
          try {
            this.snapArrived(JSON.parse(ev.data) as GameSnapshot, ev.data.length);
          } catch {
            // A malformed snapshot is dropped; the next delta asks for a full one.
          }
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate?.candidate) this.send({ t: "rtc", candidate: ev.candidate.candidate, mid: ev.candidate.sdpMid ?? "0" });
        };
        await pc.setRemoteDescription({ type: "offer", sdp: msg.sdp });
        await pc.setLocalDescription();
        if (pc.localDescription) this.send({ t: "rtc", sdp: pc.localDescription.sdp });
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
    ping();
    this.pingTimer = window.setInterval(ping, 2000);
  }

  private pong(sentAt: unknown): void {
    if (typeof sentAt !== "number" || !Number.isFinite(sentAt)) return;
    this.on.ping(Math.max(1, Math.round(performance.now() - sentAt)));
  }

  private makeLink(): MatchLink {
    return {
      sendControl: (msg) => {
        if (msg.t === "loaded" || msg.t === "resync") this.send({ t: msg.t, matchId: msg.matchId });
      },
      onControl: (fn) => this.control.on(fn),
      sendInput: (input) => {
        if (this.recentInputs[0]?.matchId !== input.matchId) this.recentInputs.length = 0;
        this.recentInputs.push(input);
        if (this.recentInputs.length > INPUT_REDUNDANCY) this.recentInputs.shift();
        if (this.onUdp) {
          try {
            this.inputDc!.send(JSON.stringify({ t: "in", inputs: this.recentInputs }));
            return;
          } catch {
            // The channel just closed: the WebSocket.
          }
        }
        // The WebSocket loses nothing: the latest command is enough.
        this.send({ t: "in", inputs: [input] });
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
