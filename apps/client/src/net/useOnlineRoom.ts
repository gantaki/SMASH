// React hook managing the WebRTC P2P room lifecycle (create/join by /r/CODE, ready, match start, rematch, ping).

import { useCallback, useEffect, useRef, useState } from "react";
import { isArenaId, type ArenaId, type ChampionId } from "@smash/content";
import {
  chatReaches,
  generateRoomCode,
  isRoomCode,
  resolvePeerRole,
  createChatLimiter,
  sanitizeChatPacket,
  sanitizePlayerName,
  type ChatPacket,
  type PeerControlMessage,
} from "@smash/protocol";
import { createP2PRoom, type P2PRoom } from "./p2p.ts";
import {
  EMPTY_REMATCH,
  applyLocalChampionPick,
  applyLocalRematch,
  applyPeerRematch,
  applyPeerStateRematch,
  isPlayableChampionId,
  type RematchState,
} from "./rematch.ts";

export type { RematchState } from "./rematch.ts";

export type OnlineStatus = "idle" | "waiting" | "connected" | "disconnected";

export interface OnlinePlayer {
  id: string;
  name: string;
  champion: ChampionId;
  ready: boolean;
}

export interface ActiveOnlineMatch {
  seed: number;
  hostChampion: ChampionId;
  guestChampion: ChampionId;
  arena: ArenaId;
  role: "host" | "guest";
  room: P2PRoom;
}

/** In a 1v1 room the host plays team 0 and the guest team 1. */
const selfTeam = (role: "host" | "guest" | null): 0 | 1 => (role === "guest" ? 1 : 0);
const peerTeam = (role: "host" | "guest" | null): 0 | 1 => (role === "guest" ? 0 : 1);

export function codeFromUrl(): string | null {
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]+)\/?$/);
  const code = m?.[1]?.toUpperCase() ?? null;
  return code && isRoomCode(code) ? code : null;
}

export function useOnlineRoom(initialChampion: ChampionId, arena: ArenaId = "classic") {
  const arenaRef = useRef(arena);
  arenaRef.current = arena;
  const [name] = useState(() => `Player${Math.floor(Math.random() * 900 + 100)}`);
  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState<OnlineStatus>("idle");
  const [role, setRole] = useState<"host" | "guest" | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [me, setMe] = useState<{ name: string; champion: ChampionId; ready: boolean }>({
    name,
    champion: initialChampion,
    ready: false,
  });
  const [opponent, setOpponent] = useState<OnlinePlayer | null>(null);
  const [activeMatch, setActiveMatch] = useState<ActiveOnlineMatch | null>(null);
  const [rematchState, setRematchState] = useState<RematchState>(EMPTY_REMATCH);
  const [error, setError] = useState<string | null>(null);

  const roomRef = useRef<P2PRoom | null>(null);
  const wantsHostRef = useRef(false);
  const roleRef = useRef<"host" | "guest" | null>(null);
  const meRef = useRef(me);
  const opponentRef = useRef<OnlinePlayer | null>(opponent);
  const activeMatchRef = useRef<ActiveOnlineMatch | null>(activeMatch);
  const rematchRef = useRef(rematchState);
  const pingListenerRef = useRef<((ms: number | null) => void) | null>(null);
  const chatListenerRef = useRef<((packet: ChatPacket, from: string) => void) | null>(null);

  meRef.current = me;
  opponentRef.current = opponent;
  activeMatchRef.current = activeMatch;
  rematchRef.current = rematchState;
  roleRef.current = role;

  const startMatchAsHost = useCallback((room: P2PRoom, opp: OnlinePlayer) => {
    const seed = (Math.random() * 0xffffffff) >>> 0;
    const hostChampion = meRef.current.champion;
    const guestChampion = opp.champion;
    const arena = arenaRef.current;
    room.sendControl({ t: "matchStart", seed, hostChampion, guestChampion, arena });
    const nextMe = { ...meRef.current, ready: false };
    meRef.current = nextMe;
    setMe(nextMe);
    const nextOpp = { ...opp, ready: false };
    opponentRef.current = nextOpp;
    setOpponent(nextOpp);
    rematchRef.current = EMPTY_REMATCH;
    setRematchState(EMPTY_REMATCH);
    setActiveMatch({ seed, hostChampion, guestChampion, arena, role: "host", room });
  }, []);

  const clearPing = useCallback(() => {
    setPingMs(null);
    pingListenerRef.current?.(null);
  }, []);

  const teardownRoom = useCallback((resetUrl: boolean) => {
    const existing = roomRef.current;
    if (existing) {
      try {
        existing.sendControl({ t: "leave" });
      } catch {
        // Ignore send errors while leaving.
      }
      existing.leave();
      roomRef.current = null;
    }
    setCode(null);
    setStatus("idle");
    setRole(null);
    clearPing();
    opponentRef.current = null;
    setOpponent(null);
    setActiveMatch(null);
    rematchRef.current = EMPTY_REMATCH;
    setRematchState(EMPTY_REMATCH);
    const nextMe = { ...meRef.current, ready: false };
    meRef.current = nextMe;
    setMe(nextMe);
    if (resetUrl && location.pathname.startsWith("/r/")) {
      history.replaceState(null, "", "/");
    }
  }, [clearPing]);

  const connectRoom = useCallback(
    (roomCode: string, wantsHost: boolean) => {
      teardownRoom(false);
      wantsHostRef.current = wantsHost;
      setCode(roomCode);
      setStatus("waiting");
      setRole(wantsHost ? "host" : null);
      setError(null);
      opponentRef.current = null;
      setOpponent(null);
      setActiveMatch(null);
      rematchRef.current = EMPTY_REMATCH;
      setRematchState(EMPTY_REMATCH);
      const resetMe = { ...meRef.current, ready: false };
      meRef.current = resetMe;
      setMe(resetMe);
      history.replaceState(null, "", `/r/${roomCode}`);

      const room = createP2PRoom(roomCode);
      roomRef.current = room;

      const sendHello = () => {
        const cur = meRef.current;
        room.sendControl({
          t: "hello",
          name: cur.name,
          champion: cur.champion,
          ready: cur.ready,
          wantsHost: wantsHostRef.current,
        });
      };

      room.onPeerJoin(() => {
        sendHello();
      });

      room.onPeerLeave((peerId) => {
        if (roomRef.current !== room) return;
        if (opponentRef.current?.id === peerId) {
          opponentRef.current = null;
          setOpponent(null);
          setStatus("disconnected");
          clearPing();
          rematchRef.current = EMPTY_REMATCH;
          setRematchState(EMPTY_REMATCH);
        }
      });

      room.onError((msg) => {
        if (roomRef.current !== room) return;
        if (msg.includes("turn") || msg.includes("peer-connect")) {
          setError("Could not open a direct P2P connection (possibly a strict NAT or firewall).");
        } else {
          setError(`Network error: ${msg}`);
        }
      });

      room.onControl((msg: PeerControlMessage, fromId: string) => {
        if (roomRef.current !== room) return;
        if (opponentRef.current && opponentRef.current.id !== fromId) return;

        if (msg.t === "hello") {
          void room.ready.then((selfId) => {
            if (roomRef.current !== room) return;
            const resolved = resolvePeerRole(selfId, wantsHostRef.current, fromId, msg.wantsHost);
            const champion = isPlayableChampionId(msg.champion) ? msg.champion : (opponentRef.current?.champion ?? "pyra");
            const opp: OnlinePlayer = {
              id: fromId,
              name: sanitizePlayerName(msg.name),
              champion,
              ready: msg.ready,
            };
            roleRef.current = resolved;
            opponentRef.current = opp;
            setRole(resolved);
            setOpponent(opp);
            setStatus("connected");
            setError(null);
            // Reply with current state so the peer always has our latest pick & ready flag.
            const cur = meRef.current;
            room.sendControl({ t: "state", name: cur.name, champion: cur.champion, ready: cur.ready });
            if (resolved === "host" && !activeMatchRef.current && cur.ready && opp.ready) {
              startMatchAsHost(room, opp);
            }
          });
          return;
        }

        if (msg.t === "state") {
          const prev = opponentRef.current;
          const champion = isPlayableChampionId(msg.champion) ? msg.champion : (prev?.champion ?? "pyra");
          const opp: OnlinePlayer = {
            id: fromId,
            name: sanitizePlayerName(msg.name),
            champion,
            ready: msg.ready,
          };
          opponentRef.current = opp;
          setOpponent(opp);
          setStatus("connected");
          const nextRematch = applyPeerStateRematch(prev, opp.champion, rematchRef.current);
          if (nextRematch !== rematchRef.current) {
            rematchRef.current = nextRematch;
            setRematchState(nextRematch);
          }
          if (!prev) sendHello();
          if (roleRef.current === "host" && !activeMatchRef.current && meRef.current.ready && opp.ready) {
            startMatchAsHost(room, opp);
          }
          return;
        }

        if (msg.t === "matchStart") {
          const nextMe = { ...meRef.current, ready: false };
          meRef.current = nextMe;
          setMe(nextMe);
          const nextOpp = opponentRef.current ? { ...opponentRef.current, ready: false } : null;
          opponentRef.current = nextOpp;
          setOpponent(nextOpp);
          rematchRef.current = EMPTY_REMATCH;
          setRematchState(EMPTY_REMATCH);
          setActiveMatch({
            seed: msg.seed,
            hostChampion: msg.hostChampion,
            guestChampion: msg.guestChampion,
            arena: msg.arena && isArenaId(msg.arena) ? msg.arena : "classic",
            role: "guest",
            room,
          });
          return;
        }

        if (msg.t === "rematch") {
          const res = applyPeerRematch(roleRef.current, opponentRef.current, rematchRef.current, msg);
          if (res.opponent && res.opponent !== opponentRef.current) {
            opponentRef.current = res.opponent;
            setOpponent(res.opponent);
          }
          rematchRef.current = res.rematch;
          setRematchState(res.rematch);
          if (res.shouldStartMatch && res.opponent) {
            startMatchAsHost(room, res.opponent);
          }
          return;
        }

        if (msg.t === "leave") {
          opponentRef.current = null;
          setOpponent(null);
          setStatus("disconnected");
          clearPing();
          rematchRef.current = EMPTY_REMATCH;
          setRematchState(EMPTY_REMATCH);
        }
      });

      // A flood from the peer is dropped here, before it can re-render the app.
      const chatLimiter = createChatLimiter();
      room.onChat((raw, fromId) => {
        if (roomRef.current !== room) return;
        const opp = opponentRef.current;
        if (!opp || opp.id !== fromId) return;
        if (!chatLimiter.take(performance.now())) return;
        const packet = sanitizeChatPacket(raw);
        if (!packet || !chatReaches(packet.channel, peerTeam(roleRef.current), selfTeam(roleRef.current))) return;
        chatListenerRef.current?.(packet, opp.name);
      });

      room.onPing((p) => {
        room.sendPong(p);
      });
      room.onPong((p) => {
        const ms = Math.max(1, Math.round(performance.now() - p.sentAt));
        pingListenerRef.current?.(ms);
        // During an active match, HUD updates ping directly in DOM to avoid React re-rendering <App />.
        if (!activeMatchRef.current) setPingMs(ms);
      });
    },
    [clearPing, startMatchAsHost, teardownRoom],
  );

  // Periodic ping while connected.
  useEffect(() => {
    if (status !== "connected" || !roomRef.current) return;
    const room = roomRef.current;
    let seq = 0;
    const send = () => room.sendPing({ id: ++seq, sentAt: performance.now() });
    send();
    const timer = window.setInterval(send, 2000);
    return () => window.clearInterval(timer);
  }, [status, code]);

  // Auto-join from /r/CODE on initial mount.
  const autoJoined = useRef(false);
  useEffect(() => {
    if (autoJoined.current) return;
    autoJoined.current = true;
    const urlCode = codeFromUrl();
    if (urlCode) connectRoom(urlCode, false);
  }, [connectRoom]);

  // Clean up on unmount / tab close.
  useEffect(() => {
    const onUnload = () => {
      try {
        roomRef.current?.sendControl({ t: "leave" });
      } catch {
        // Ignore.
      }
      roomRef.current?.leave();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      onUnload();
    };
  }, []);

  const createRoom = useCallback(
    (champion: ChampionId) => {
      const nextMe = { ...meRef.current, champion, ready: false };
      meRef.current = nextMe;
      setMe(nextMe);
      const nextCode = generateRoomCode((n) => Math.floor(Math.random() * n));
      connectRoom(nextCode, true);
    },
    [connectRoom],
  );

  const joinRoomByCode = useCallback(
    (rawCode: string, champion: ChampionId) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!isRoomCode(normalized)) {
        setError("Wrong room code (it has 4 characters).");
        return;
      }
      const nextMe = { ...meRef.current, champion, ready: false };
      meRef.current = nextMe;
      setMe(nextMe);
      connectRoom(normalized, false);
    },
    [connectRoom],
  );

  const leaveRoom = useCallback(() => {
    setError(null);
    teardownRoom(true);
  }, [teardownRoom]);

  const setChampion = useCallback((champion: ChampionId) => {
    const res = applyLocalChampionPick(meRef.current, rematchRef.current, champion);
    if (!res.changed) return;
    meRef.current = res.me;
    setMe(res.me);
    if (res.rematch !== rematchRef.current) {
      rematchRef.current = res.rematch;
      setRematchState(res.rematch);
    }
    for (const msg of res.outgoing) roomRef.current?.sendControl(msg);
  }, []);

  const setReady = useCallback(
    (ready: boolean) => {
      const next = { ...meRef.current, ready };
      meRef.current = next;
      setMe(next);
      const room = roomRef.current;
      if (!room) return;
      room.sendControl({ t: "state", name: next.name, champion: next.champion, ready });
      if (ready && roleRef.current === "host" && opponentRef.current?.ready && !activeMatchRef.current) {
        startMatchAsHost(room, opponentRef.current);
      }
    },
    [startMatchAsHost],
  );

  const setRematch = useCallback(
    (ready: boolean) => {
      const room = roomRef.current;
      if (!room || status !== "connected") return;
      const res = applyLocalRematch(roleRef.current, meRef.current, opponentRef.current, rematchRef.current, ready);
      rematchRef.current = res.rematch;
      setRematchState(res.rematch);
      room.sendControl(res.outgoing);
      if (res.shouldStartMatch && opponentRef.current) {
        startMatchAsHost(room, opponentRef.current);
      }
    },
    [startMatchAsHost, status],
  );

  const requestRematch = useCallback(() => setRematch(true), [setRematch]);

  const clearActiveMatch = useCallback(() => {
    setActiveMatch(null);
    rematchRef.current = EMPTY_REMATCH;
    setRematchState(EMPTY_REMATCH);
  }, []);

  const setPingListener = useCallback((fn: ((ms: number | null) => void) | null) => {
    pingListenerRef.current = fn;
  }, []);

  const setChatListener = useCallback((fn: ((packet: ChatPacket, from: string) => void) | null) => {
    chatListenerRef.current = fn;
  }, []);

  /** Sends a chat message to the peer if it is for them (a team message never leaves for the other team). */
  const sendChat = useCallback((packet: ChatPacket) => {
    const room = roomRef.current;
    if (!room || !opponentRef.current) return;
    if (!chatReaches(packet.channel, selfTeam(roleRef.current), peerTeam(roleRef.current))) return;
    room.sendChat(packet);
  }, []);

  return {
    code,
    status,
    role,
    pingMs,
    me,
    opponent,
    activeMatch,
    rematchState,
    error,
    createRoom,
    joinRoom: joinRoomByCode,
    leaveRoom,
    setChampion,
    setReady,
    setRematch,
    requestRematch,
    clearActiveMatch,
    setPingListener,
    setChatListener,
    sendChat,
  };
}

export type OnlineRoomHandle = ReturnType<typeof useOnlineRoom>;
