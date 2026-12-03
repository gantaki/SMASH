// WebRTC P2P room transport via trystero (public Nostr signaling).
// Exposes typed channels matching packages/protocol so the transport can be swapped later.

import { joinRoom, type JsonValue, type Room } from "trystero";
import type { ArenaId } from "@smash/content";
import type { ChatPacket, NetInput, OnlineMatchConfig, PeerControlMessage, PingPacket } from "@smash/protocol";
import type { GameSnapshot, KillCamPacket } from "./reconcile.ts";

// Incompatible gameplay packets must use separate rooms, including cached clients from before a deploy.
const APP_ID = "smash-arena-p2p-v3";
/** SCTP channel id for unreliable/unordered fast input (high id avoids trystero's auto-assigned data channel). */
const FAST_INPUT_CHANNEL_ID = 100;
/** Number of most recent inputs bundled into each unreliable packet to absorb packet loss without HoL blocking. */
const INPUT_REDUNDANCY = 4;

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

export interface P2PRoom {
  readonly code: string;
  readonly ready: Promise<string>;
  sendControl(msg: PeerControlMessage): void;
  onControl(fn: (msg: PeerControlMessage, fromId: string) => void): () => void;
  sendInput(input: NetInput, hostId: string): void;
  onInput(fn: (input: NetInput, fromId: string) => void): () => void;
  sendSnap(snap: GameSnapshot): void;
  onSnap(fn: (snap: GameSnapshot, fromId: string) => void): () => void;
  /** Host → guest when a round is decided: the replay for the kill cam. Untrusted on arrival: check with isReplay(). */
  sendKillCam(packet: KillCamPacket): void;
  onKillCam(fn: (packet: unknown, fromId: string) => void): () => void;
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
  /** The room owns these assignments. The local slot has no remote peer. */
  peerIds: readonly (string | null)[];
  room: P2PRoom;
}

function makeChannel<T>(room: Room, name: string) {
  const action = room.makeAction<JsonValue>(name);
  const listeners = new Set<(data: T, fromId: string) => void>();
  const unsub = action.onMessage((data, ctx) => {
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

export function createP2PRoom(code: string): P2PRoom {
  const room = joinRoom(
    {
      appId: APP_ID,
      identity: "none",
      maxUsers: 2,
      rtcConfig: { iceServers: resolveIceServers() },
    },
    code,
  );

  const ready = room.getSelf().then((self) => self.peerId);

  const control = makeChannel<PeerControlMessage>(room, "ctrl");
  const input = makeChannel<NetInput>(room, "inp");
  const snap = makeChannel<GameSnapshot>(room, "snap");
  const killCam = makeChannel<KillCamPacket>(room, "kcam");
  const chat = makeChannel<ChatPacket>(room, "chat");
  const ping = makeChannel<PingPacket>(room, "ping");
  const pong = makeChannel<PingPacket>(room, "pong");

  const joinListeners = new Set<(peerId: string) => void>();
  const leaveListeners = new Set<(peerId: string) => void>();
  const errorListeners = new Set<(message: string) => void>();
  const fastChannels = new Map<string, RTCDataChannel>();
  const recentInputs: NetInput[] = [];

  const closeFastChannel = (dc: RTCDataChannel) => {
    dc.onclose = dc.onmessage = null;
    try {
      dc.close();
    } catch {
      // Ignore close errors.
    }
  };

  const attachFastInput = (peerId: string) => {
    if (fastChannels.has(peerId)) return;
    const pc = room.getPeers()[peerId]?.connection;
    if (!pc) return;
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
    const dc = fastChannels.get(peerId);
    if (dc) {
      closeFastChannel(dc);
      fastChannels.delete(peerId);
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
    sendSnap: snap.send,
    onSnap: snap.on,
    sendKillCam: killCam.send,
    onKillCam: killCam.on,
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
      for (const dc of fastChannels.values()) closeFastChannel(dc);
      fastChannels.clear();
      recentInputs.length = 0;
      control.dispose();
      input.dispose();
      snap.dispose();
      killCam.dispose();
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
