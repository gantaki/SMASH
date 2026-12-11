// WebRTC P2P room transport via trystero (Nostr signaling: our relay on Fly.io first, public relays beside it, ADR 0050).
// Exposes typed channels matching packages/protocol so the transport can be swapped later.

import { defaultRelayUrls, joinRoom, type JsonValue, type Room } from "trystero";
import type { ArenaId } from "@smash/content";
import type { ChatPacket, NetInput, OnlineMatchConfig, PeerControlMessage, PingPacket } from "@smash/protocol";
import { isFinalSnapshot, type GameSnapshot } from "@smash/netcode";
import { signalRelays } from "./signalRelays.ts";

// Incompatible gameplay packets must use separate rooms, including cached clients from before a deploy.
// Bumped when peers of two builds could not play together (v6: snapshots are patches down to a unit's fields).
const APP_ID = "smash-arena-p2p-v6";
/** SCTP channel id for unreliable/unordered fast input (high id avoids trystero's auto-assigned data channel). */
const FAST_INPUT_CHANNEL_ID = 100;
/** Number of most recent inputs bundled into each unreliable packet to absorb packet loss without HoL blocking. */
const INPUT_REDUNDANCY = 4;
/**
 * SCTP channel id for the snapshots: reliable and ordered (they are deltas), but a channel of our own, so the host can
 * see how much is still waiting to go. Trystero's shared channel queues without limit once its buffer passes 64 KB,
 * and sends a message over 16 KB as an offer it must wait for an answer to, so a large snapshot could arrive after the
 * next one and be thrown away as stale.
 */
const SNAP_CHANNEL_ID = 101;
/**
 * The host holds back a snapshot while more than this is still buffered (two or three snapshots of a duel): a link
 * that cannot carry 20 snapshots a second then gets fewer, instead of a backlog whose delay only grows.
 */
const SNAP_BACKLOG_BYTES = 16 * 1024;
/** A snapshot larger than this is not read (the first, full one is under 64 KB even with six champions). */
const MAX_SNAP_CHARS = 4 * 1024 * 1024;

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

function resolveIceServers(): RTCIceServer[] {
  const raw = import.meta.env.VITE_ICE_SERVERS as string | undefined;
  if (!raw) return DEFAULT_ICE_SERVERS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return [...DEFAULT_ICE_SERVERS, ...(parsed as RTCIceServer[])];
    }
  } catch {
    // Ignore invalid VITE_ICE_SERVERS JSON and fall back to public STUN servers.
  }
  return DEFAULT_ICE_SERVERS;
}

/** Running totals of the snapshot traffic since the room opened, and what is waiting to go now (NetMeter.ts). */
export interface NetCounters {
  snapsOut: number;
  snapBytesOut: number;
  snapsIn: number;
  snapBytesIn: number;
  /** Bytes of snapshots handed to the channel and not yet sent. */
  snapBuffered: number;
}

/**
 * What a running match (Game.ts) needs of its connection: a P2P room (here) or the authoritative server
 * (serverLink.ts), where the server plays the host's part and every player is a guest.
 */
export interface MatchLink {
  sendControl(msg: PeerControlMessage): void;
  onControl(fn: (msg: PeerControlMessage, fromId: string) => void): () => void;
  /**
   * `ack`: the tick of the newest snapshot the guest has applied (GuestSession.ackTick); the server builds its deltas
   * on it (ADR 0063). A P2P host sends over a reliable channel and needs none.
   */
  sendInput(input: NetInput, hostId: string, ack?: number): void;
  onInput(fn: (input: NetInput, fromId: string) => void): () => void;
  sendSnap(snap: GameSnapshot): void;
  /** False while earlier snapshots are still waiting to go: the host holds the next one (HostSession.stepTick). */
  canSendSnap(): boolean;
  netCounters(): NetCounters;
  onSnap(fn: (snap: GameSnapshot, fromId: string) => void): () => void;
  /** What carries the match now, for the network readout: "p2p", or the server over "udp" or "tcp". */
  path(): string;
}

export interface P2PRoom extends MatchLink {
  readonly code: string;
  readonly ready: Promise<string>;
  /** In-match chat. Untrusted on arrival: check with sanitizeChatPacket(). */
  sendChat(packet: ChatPacket): void;
  onChat(fn: (packet: unknown, fromId: string) => void): () => void;
  sendPing(p: PingPacket): void;
  onPing(fn: (p: PingPacket, fromId: string) => void): () => void;
  sendPong(p: PingPacket): void;
  onPong(fn: (p: PingPacket, fromId: string) => void): () => void;
  onPeerJoin(fn: (peerId: string) => void): () => void;
  onPeerLeave(fn: (peerId: string) => void): () => void;
  onError(fn: (message: string) => void): () => void;
  leave(): void;
}

export interface ActiveOnlineMatch extends OnlineMatchConfig {
  arena: ArenaId;
  role: "host" | "guest";
  localSlot: number;
  /** The room owns these assignments. The local slot has no remote peer (a server match: the server, every slot). */
  peerIds: readonly (string | null)[];
  room: MatchLink;
}

function makeChannel<T>(room: Room, name: string, onArrive?: (data: T) => void) {
  const action = room.makeAction<JsonValue>(name);
  const listeners = new Set<(data: T, fromId: string) => void>();
  const unsub = action.onMessage((data, ctx) => {
    onArrive?.(data as unknown as T);
    for (const fn of [...listeners]) fn(data as unknown as T, ctx.peerId);
  });
  return {
    send(data: T, target?: string): void {
      void action.send(data as unknown as JsonValue, { target }).catch(() => {});
    },
    emit(data: T, fromId: string): void {
      for (const fn of [...listeners]) fn(data, fromId);
    },
    on(fn: (data: T, fromId: string) => void): () => void {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    dispose(): void {
      listeners.clear();
      unsub();
    },
  };
}

function resolveSignalRelays(): string[] {
  return signalRelays(
    APP_ID,
    {
      configured: import.meta.env.VITE_SIGNAL_RELAYS as string | undefined,
      production: import.meta.env.PROD,
      hostname: location.hostname,
    },
    defaultRelayUrls,
  );
}

export function createP2PRoom(code: string): P2PRoom {
  const room = joinRoom(
    {
      appId: APP_ID,
      identity: "none",
      maxUsers: 2,
      rtcConfig: { iceServers: resolveIceServers() },
      // A relay that is down (ours asleep or redeploying) is retried quietly; the others carry the room meanwhile.
      relayConfig: { urls: resolveSignalRelays(), warnOnRelayFailure: false },
    },
    code,
  );

  const ready = room.getSelf().then((self) => self.peerId);

  const control = makeChannel<PeerControlMessage>(room, "ctrl");
  const input = makeChannel<NetInput>(room, "inp");
  const counters: NetCounters = { snapsOut: 0, snapBytesOut: 0, snapsIn: 0, snapBytesIn: 0, snapBuffered: 0 };
  const countIn = (bytes: number) => {
    counters.snapsIn++;
    counters.snapBytesIn += bytes;
  };
  // Trystero's channel: only when ours is not open (a rare fallback), so measuring its size costs little.
  const snap = makeChannel<GameSnapshot>(room, "snap", (data) => countIn(JSON.stringify(data)?.length ?? 0));
  const chat = makeChannel<ChatPacket>(room, "chat");
  const ping = makeChannel<PingPacket>(room, "ping");
  const pong = makeChannel<PingPacket>(room, "pong");

  const joinListeners = new Set<(peerId: string) => void>();
  const leaveListeners = new Set<(peerId: string) => void>();
  const errorListeners = new Set<(message: string) => void>();
  const fastChannels = new Map<string, RTCDataChannel>();
  const snapChannels = new Map<string, RTCDataChannel>();
  const recentInputs: NetInput[] = [];

  const closeFastChannel = (dc: RTCDataChannel) => {
    dc.onclose = dc.onmessage = null;
    try {
      dc.close();
    } catch {
      // Ignore close errors.
    }
  };

  const attachSnapChannel = (peerId: string, pc: RTCPeerConnection) => {
    if (snapChannels.has(peerId)) return;
    try {
      const dc = pc.createDataChannel("snap", { ordered: true, negotiated: true, id: SNAP_CHANNEL_ID });
      dc.onmessage = (ev) => {
        if (typeof ev.data !== "string" || ev.data.length > MAX_SNAP_CHARS) return;
        countIn(ev.data.length);
        try {
          snap.emit(JSON.parse(ev.data) as GameSnapshot, peerId);
        } catch {
          // Ignore malformed snapshots.
        }
      };
      dc.onclose = () => {
        if (snapChannels.get(peerId) === dc) snapChannels.delete(peerId);
      };
      snapChannels.set(peerId, dc);
    } catch {
      // Snapshots stay on trystero's reliable channel.
    }
  };

  const attachFastInput = (peerId: string) => {
    const pc = room.getPeers()[peerId]?.connection;
    if (!pc) return;
    attachSnapChannel(peerId, pc);
    if (fastChannels.has(peerId)) return;
    try {
      // Negotiated out-of-band so trystero's pc.ondatachannel never fires or closes its main channel.
      const dc = pc.createDataChannel("inp-fast", {
        ordered: false,
        maxRetransmits: 0,
        negotiated: true,
        id: FAST_INPUT_CHANNEL_ID,
      });
      dc.onmessage = (ev) => {
        if (typeof ev.data !== "string") return;
        try {
          const batch: unknown = JSON.parse(ev.data);
          if (!Array.isArray(batch) || batch.length > INPUT_REDUNDANCY * 2) return;
          for (const item of batch) input.emit(item as NetInput, peerId);
        } catch {
          // Ignore malformed unreliable packets.
        }
      };
      dc.onclose = () => {
        if (fastChannels.get(peerId) === dc) fastChannels.delete(peerId);
      };
      fastChannels.set(peerId, dc);
    } catch {
      // Fall back to trystero's reliable channel if the browser refuses extra negotiated channels.
    }
  };

  const unsubJoin = room.onPeerJoin(
    ({ peerId }) => {
      attachFastInput(peerId);
      for (const fn of [...joinListeners]) fn(peerId);
    },
    { replay: true },
  );
  const unsubLeave = room.onPeerLeave(({ peerId }) => {
    for (const channels of [fastChannels, snapChannels]) {
      const dc = channels.get(peerId);
      if (dc) {
        closeFastChannel(dc);
        channels.delete(peerId);
      }
    }
    for (const fn of [...leaveListeners]) fn(peerId);
  });
  const unsubError = room.onError((err) => {
    for (const fn of [...errorListeners]) fn(err.message);
  });

  let left = false;

  return {
    code,
    ready,
    sendControl: control.send,
    onControl: control.on,
    sendInput(inp: NetInput, hostId: string) {
      if (recentInputs[0]?.matchId !== inp.matchId) recentInputs.length = 0;
      recentInputs.push(inp);
      if (recentInputs.length > INPUT_REDUNDANCY) recentInputs.shift();
      const dc = fastChannels.get(hostId);
      if (dc?.readyState === "open") {
        try {
          dc.send(JSON.stringify(recentInputs));
          return;
        } catch {
          // Use the same recipient on the reliable channel if the fast one just closed.
        }
      }
      input.send(inp, hostId);
    },
    onInput: input.on,
    sendSnap(data: GameSnapshot) {
      const wire = JSON.stringify(data);
      for (const peerId of Object.keys(room.getPeers())) {
        counters.snapsOut++;
        counters.snapBytesOut += wire.length;
        const dc = snapChannels.get(peerId);
        const maxSize = room.getPeers()[peerId]?.connection?.sctp?.maxMessageSize ?? 0;
        if (!isFinalSnapshot(data) && dc?.readyState === "open" && (maxSize === 0 || wire.length <= maxSize)) {
          try {
            dc.send(wire);
            continue;
          } catch {
            // Fall through to the reliable trystero channel if ours just closed.
          }
        }
        snap.send(data, peerId);
      }
    },
    netCounters() {
      let buffered = 0;
      for (const dc of snapChannels.values()) if (dc.readyState === "open") buffered += dc.bufferedAmount;
      return { ...counters, snapBuffered: buffered };
    },
    canSendSnap() {
      for (const dc of snapChannels.values()) {
        if (dc.readyState === "open" && dc.bufferedAmount > SNAP_BACKLOG_BYTES) return false;
      }
      return true;
    },
    onSnap: snap.on,
    path: () => "p2p",
    sendChat: chat.send,
    onChat: chat.on,
    sendPing: ping.send,
    onPing: ping.on,
    sendPong: pong.send,
    onPong: pong.on,
    onPeerJoin(fn) {
      joinListeners.add(fn);
      return () => {
        joinListeners.delete(fn);
      };
    },
    onPeerLeave(fn) {
      leaveListeners.add(fn);
      return () => {
        leaveListeners.delete(fn);
      };
    },
    onError(fn) {
      errorListeners.add(fn);
      return () => {
        errorListeners.delete(fn);
      };
    },
    leave() {
      if (left) return;
      left = true;
      for (const dc of [...fastChannels.values(), ...snapChannels.values()]) closeFastChannel(dc);
      fastChannels.clear();
      snapChannels.clear();
      recentInputs.length = 0;
      control.dispose();
      input.dispose();
      snap.dispose();
      chat.dispose();
      ping.dispose();
      pong.dispose();
      joinListeners.clear();
      leaveListeners.clear();
      errorListeners.clear();
      unsubJoin();
      unsubLeave();
      unsubError();
      void room.leave().catch(() => {});
    },
  };
}
