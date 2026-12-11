// The WebRTC connection from the server to one player (ADR 0051): two data channels over UDP, set up through the
// player's WebSocket, both unordered and never resent (ADR 0063). libdatachannel (node-datachannel) runs every connection on one UDP port (ICE UDP mux), so the
// host needs one port open, not a range: Fly.io routes UDP only to the ports it is told of.

import nodeDataChannel from "node-datachannel";
import { SERVER_CHANNELS } from "@smash/protocol";

const { PeerConnection, setSctpSettings } = nodeDataChannel;
type PeerConnection = InstanceType<typeof PeerConnection>;
type DataChannel = ReturnType<PeerConnection["createDataChannel"]>;

export interface UdpConfig {
  /** The one UDP port every connection uses. */
  port: number;
  /** The address to bind it to (Fly.io: the address of `fly-global-services`); all addresses when undefined. */
  bindAddress?: string;
  /** The address players reach the port at, written into the server's candidates in place of the bound one. */
  publicAddress?: string;
}

/** The server holds back a snapshot while more than this is still waiting to go (as the P2P host does, p2p.ts). */
const SNAP_BACKLOG_BYTES = 16 * 1024;

let sctpTuned = false;
/**
 * Resend sooner than SCTP's defaults, which are made for bulk transfers (a second or more before the first retry). The
 * match's own channels resend nothing (ADR 0063), but the connection's control does. Called once, before the first
 * connection.
 */
function tuneSctp(): void {
  if (sctpTuned) return;
  sctpTuned = true;
  setSctpSettings({ minRetransmitTimeout: 100, initialRetransmitTimeout: 300, maxRetransmitTimeout: 1000, delayedSackTime: 20 });
}

/** A host candidate's address replaced by the public one (`candidate:<f> <c> UDP <prio> <addr> <port> typ host`). */
export function publicCandidate(candidate: string, publicAddress: string | undefined): string {
  if (!publicAddress) return candidate;
  return candidate.replace(
    /^((?:a=)?candidate:\S+ \d+ (?:UDP|udp) \d+ )(\S+)( \d+ typ host)/,
    (_m, head: string, _addr: string, tail: string) => `${head}${publicAddress}${tail}`,
  );
}

export interface PeerSignals {
  /** The server's offer and its candidates, for the player's WebSocket. */
  signal(msg: { sdp?: string; type?: string; candidate?: string; mid?: string }): void;
  /** A message on the input channel (commands, pings). */
  input(text: string): void;
  /** The channels opened (the match's traffic moves onto them) or closed (it moves back to the WebSocket). */
  openChanged(open: boolean): void;
}

export class ServerPeer {
  private readonly pc: PeerConnection;
  private readonly input: DataChannel;
  private readonly snap: DataChannel;
  private closed = false;

  constructor(name: string, private readonly udp: UdpConfig, private readonly on: PeerSignals) {
    tuneSctp();
    this.pc = new PeerConnection(name, {
      iceServers: [],
      enableIceUdpMux: true,
      portRangeBegin: udp.port,
      portRangeEnd: udp.port,
      ...(udp.bindAddress ? { bindAddress: udp.bindAddress } : {}),
    });
    this.pc.onLocalDescription((sdp, type) => this.on.signal({ sdp, type }));
    this.pc.onLocalCandidate((candidate, mid) => {
      // Only UDP host candidates on our port: anything else could not be reached through the platform anyway.
      if (!/ typ host/.test(candidate) || !candidate.includes(` ${this.udp.port} typ`)) return;
      this.on.signal({ candidate: publicCandidate(candidate, this.udp.publicAddress), mid });
    });
    this.input = this.pc.createDataChannel(SERVER_CHANNELS.input.label, {
      negotiated: true,
      id: SERVER_CHANNELS.input.id,
      unordered: true,
      maxRetransmits: 0,
    });
    // Unordered and never resent (ADR 0063): each snapshot builds on one the player has confirmed, so one lost costs
    // nothing but itself, and none waits behind it.
    this.snap = this.pc.createDataChannel(SERVER_CHANNELS.snap.label, {
      negotiated: true,
      id: SERVER_CHANNELS.snap.id,
      unordered: true,
      maxRetransmits: 0,
    });
    this.input.onMessage((msg) => {
      if (typeof msg === "string") this.on.input(msg);
    });
    const changed = () => this.on.openChanged(this.isOpen);
    for (const dc of [this.input, this.snap]) {
      dc.onOpen(changed);
      dc.onClosed(changed);
      dc.onError(changed);
    }
    // Channels made before the description: the offer carries the data section. Made now, sent through `signal`.
    this.pc.setLocalDescription();
  }

  get isOpen(): boolean {
    return !this.closed && this.input.isOpen() && this.snap.isOpen();
  }

  /** The player's answer or one of its candidates. Malformed ones are dropped. */
  signal(msg: { sdp?: unknown; candidate?: unknown; mid?: unknown }): void {
    if (this.closed) return;
    try {
      if (typeof msg.sdp === "string" && msg.sdp.length < 16_384) this.pc.setRemoteDescription(msg.sdp, "answer");
      if (typeof msg.candidate === "string" && msg.candidate.length < 1024 && msg.candidate.length > 0) {
        this.pc.addRemoteCandidate(msg.candidate, typeof msg.mid === "string" ? msg.mid : "0");
      }
    } catch {
      // A description or candidate the library refuses: the WebSocket carries the match instead.
    }
  }

  canSendSnap(): boolean {
    return this.isOpen && this.snap.bufferedAmount() <= SNAP_BACKLOG_BYTES;
  }

  /** False when the channel is not open (the caller sends it over the WebSocket). */
  sendSnap(json: string): boolean {
    return this.send(this.snap, json);
  }

  sendInputChannel(json: string): boolean {
    return this.send(this.input, json);
  }

  /** Round trip on the data path, in milliseconds, when the library has measured it. */
  rtt(): number | null {
    try {
      const ms = this.pc.rtt();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    } catch {
      return null;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.input.close();
      this.snap.close();
      this.pc.close();
    } catch {
      // Already closed.
    }
  }

  private send(dc: DataChannel, json: string): boolean {
    if (this.closed || !dc.isOpen()) return false;
    try {
      return dc.sendMessage(json);
    } catch {
      return false;
    }
  }
}

/** Frees the library's threads (on shutdown). */
export function closeAllPeers(): void {
  nodeDataChannel.cleanup();
}
