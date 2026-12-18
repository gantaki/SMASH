// React hook managing the WebRTC P2P room lifecycle (create/join by /r/CODE, ready, match start, rematch, ping).

import { useCallback, useEffect, useRef, useState } from "react";
import { loadName } from "./playerName.ts";
import type { ServerLobby } from "./serverLobby.ts";
import { isArenaId, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import {
  chatReaches,
  generateRoomCode,
  isRoomCode,
  isMatchId,
  isOnlineMode,
  isBotDifficulty,
  type OnlineMode,
  resolvePeerRole,
  createChatLimiter,
  sanitizeChatPacket,
  sanitizePlayerName,
  type ChampionPick,
  type ChatPacket,
  type OnlineMatchConfig,
} from "@smash/protocol";
import { championOf } from "./championPick.ts";
import { tKey, type Vars } from "../i18n/t.ts";
import { guestSlotOf, pickCoopBots } from "@smash/netcode";
import { bindRoomControl } from "./roomControl.ts";
import { createP2PRoom, type ActiveOnlineMatch, type P2PRoom } from "./p2p.ts";
import {
  EMPTY_REMATCH,
  applyLocalChampionPick,
  applyLocalRematch,
  applyPeerRematch,
  applyPeerStateRematch,
  isPlayableChampionId,
  type RematchState,
} from "./rematch.ts";

/** What went wrong with the room, as an English text marked for translation (the lobby shows it through `t`). */
export interface RoomError {
  text: string;
  vars?: Vars;
}

export type { RematchState } from "./rematch.ts";

export type OnlineStatus = "idle" | "waiting" | "connected" | "disconnected";

/** A chat message for this player: `team` is the sender's when the room knows it (-1: a spectator). */
export type ChatListener = (packet: ChatPacket, from: string, team?: 0 | 1 | -1) => void;

export interface OnlinePlayer {
  id: string;
  name: string;
  /** Its pick: a server room shows the random pick as it is (the server draws it when the match starts). */
  champion: ChampionPick;
  ready: boolean;
  /** Its connection dropped: the server holds its seat until then (performance.now(), ms). Server rooms only. */
  awayUntil?: number;
}

/** This player, as the room shows it. */
export interface OnlineMe {
  name: string;
  champion: ChampionPick;
  ready: boolean;
}

/** The other player of a P2P room: its pick is always a champion (the random pick is drawn by the page that made it). */
type PeerPlayer = OnlinePlayer & { champion: ChampionId };

/** In a duel the host plays team 0 and the guest team 1; in co-op both play team 0. */
const selfTeam = (role: "host" | "guest" | null, mode: OnlineMode): 0 | 1 => (mode === "duel" && role === "guest" ? 1 : 0);
const peerTeam = (role: "host" | "guest" | null, mode: OnlineMode): 0 | 1 => (mode === "duel" && role !== "guest" ? 1 : 0);


export function codeFromUrl(): string | null {
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]+)\/?$/);
  const code = m?.[1]?.toUpperCase() ?? null;
  return code && isRoomCode(code) ? code : null;
}

/** Network callbacks can run back-to-back before React renders. Publish each change to both readers together. */
function useRoomState<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const current = useRef(initial);
  const publish = useCallback((next: T) => {
    current.current = next;
    setValue(next);
  }, []);
  return [value, publish, current] as const;
}

export function useOnlineRoom(initialChampion: ChampionPick, arena: ArenaId = "classic", difficulty: BotDifficulty = "normal") {
  const arenaRef = useRef(arena);
  arenaRef.current = arena;
  const difficultyRef = useRef(difficulty);
  difficultyRef.current = difficulty;
  const [mode, setModeState, modeRef] = useRoomState<OnlineMode>("duel");
  const [name] = useState(loadName);
  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState<OnlineStatus>("idle");
  const [role, setRole, roleRef] = useRoomState<"host" | "guest" | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [me, setMe, meRef] = useRoomState<{ name: string; champion: ChampionId; ready: boolean }>({
    name,
    // A P2P room has no server to draw the random pick at the start: it is drawn here, and the other player sees it.
    champion: championOf(initialChampion),
    ready: false,
  });
  const [opponent, setOpponent, opponentRef] = useRoomState<PeerPlayer | null>(null);
  const [activeMatch, setActiveMatch, activeMatchRef] = useRoomState<ActiveOnlineMatch | null>(null);
  const [rematchState, setRematchState, rematchRef] = useRoomState<RematchState>(EMPTY_REMATCH);
  const [error, setError] = useState<RoomError | null>(null);

  const roomRef = useRef<P2PRoom | null>(null);
  const lastMatchId = useRef(0);
  const wantsHostRef = useRef(false);
  const pingListenerRef = useRef<((ms: number | null) => void) | null>(null);
  const chatListenerRef = useRef<ChatListener | null>(null);

  const startMatchAsHost = useCallback((room: P2PRoom, opp: PeerPlayer) => {
    const seed = (Math.random() * 0xffffffff) >>> 0;
    const mode = modeRef.current;
    const human = meRef.current.champion;
    const bots = mode === "coop" ? pickCoopBots([human, opp.champion], Math.random) : [];
    const match = {
      matchId: ++lastMatchId.current,
      seed,
      champions: mode === "coop" ? [human, bots[0]!, opp.champion, bots[1]!] : [human, opp.champion],
      mode, difficulty: difficultyRef.current,
      arena: arenaRef.current,
    } satisfies OnlineMatchConfig;
    room.sendControl({ t: "matchStart", ...match });
    const nextMe = { ...meRef.current, ready: false };
    setMe(nextMe);
    const nextOpp = { ...opp, ready: false };
    setOpponent(nextOpp);
    setRematchState(EMPTY_REMATCH);
    setActiveMatch({
      ...match, role: "host", localSlot: 0, room,
      playerNames: match.champions.map((_, i) => i === 0 ? nextMe.name : i === guestSlotOf(match) ? opp.name : null),
      peerIds: match.champions.map((_, i) => i === guestSlotOf(match) ? opp.id : null),
    });
  }, [setActiveMatch]);

  const clearPing = useCallback(() => {
    setPingMs(null);
    pingListenerRef.current?.(null);
  }, []);

  const teardownRoom = useCallback((resetUrl: boolean) => {
    const existing = roomRef.current;
    roomRef.current = null;
    lastMatchId.current = 0;
    if (existing) {
      try {
        existing.sendControl({ t: "leave" });
      } catch {
        // Ignore send errors while leaving.
      }
      existing.leave();
    }
    setCode(null);
    setStatus("idle");
    setRole(null);
    clearPing();
    setOpponent(null);
    setActiveMatch(null);
    setRematchState(EMPTY_REMATCH);
    const nextMe = { ...meRef.current, ready: false };
    setMe(nextMe);
    if (resetUrl && location.pathname.startsWith("/r/")) {
      history.replaceState(null, "", "/");
    }
  }, [clearPing, setActiveMatch]);

  const connectRoom = useCallback(
    (roomCode: string, wantsHost: boolean) => {
      teardownRoom(false);
      wantsHostRef.current = wantsHost;
      setCode(roomCode);
      setStatus("waiting");
      setRole(wantsHost ? "host" : null);
      setError(null);
      history.replaceState(null, "", `/r/${roomCode}?p2p=1`);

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
          mode: modeRef.current,
        });
      };

      room.onPeerJoin(() => {
        sendHello();
      });

      const disconnectOpponent = () => {
        // A new participant may fill an empty lobby, but cannot replace a fighter mid-match.
        if (activeMatchRef.current) {
          roomRef.current = null;
          room.leave();
        }
        const nextMe = { ...meRef.current, ready: false };
        setMe(nextMe);
        setOpponent(null);
        setStatus("disconnected");
        clearPing();
        setRematchState(EMPTY_REMATCH);
      };

      room.onError((msg) => {
        if (roomRef.current !== room) return;
        if (msg.includes("room full")) {
          setError({ text: tKey("There are already two players in this room.") });
        } else if (msg.includes("turn") || msg.includes("peer-connect")) {
          setError({ text: tKey("Could not open a direct P2P connection (possibly a strict NAT or firewall).") });
        } else {
          setError({ text: tKey("Network error: {{msg}}"), vars: { msg } });
        }
      });

      bindRoomControl(room, {
        currentRoom: () => roomRef.current,
        opponentId: () => opponentRef.current?.id,
        onLeave: disconnectOpponent,
        onMessage: (msg, fromId) => {
          if (msg.t === "hello") {
            const champion = isPlayableChampionId(msg.champion) ? msg.champion : (opponentRef.current?.champion ?? "pyra");
            const player = { id: fromId, name: sanitizePlayerName(msg.name), champion, ready: msg.ready };
            setOpponent(player);
            void room.ready.then((selfId) => {
              const opp = opponentRef.current;
              if (roomRef.current !== room || opp?.id !== fromId) return;
              const resolved = resolvePeerRole(selfId, wantsHostRef.current, fromId, msg.wantsHost);
              setRole(resolved);
              if (resolved === "guest" && isOnlineMode(msg.mode)) setModeState(msg.mode);
              setStatus("connected");
              setError(null);
              // Reply with current state so the peer always has our latest pick & ready flag.
              const cur = meRef.current;
              room.sendControl({ t: "state", name: cur.name, champion: cur.champion, ready: cur.ready, mode: modeRef.current });
              if (resolved === "host" && !activeMatchRef.current && cur.ready && opp.ready) {
                startMatchAsHost(room, opp);
              }
            });
            return;
          }

          if (msg.t === "state") {
            const prev = opponentRef.current;
            const champion = isPlayableChampionId(msg.champion) ? msg.champion : (prev?.champion ?? "pyra");
            const opp: PeerPlayer = {
              id: fromId,
              name: sanitizePlayerName(msg.name),
              champion,
              ready: msg.ready,
            };
            setOpponent(opp);
            if (roleRef.current === "guest" && isOnlineMode(msg.mode)) setModeState(msg.mode);
            setStatus("connected");
            const nextRematch = applyPeerStateRematch(prev, opp.champion, rematchRef.current);
            if (nextRematch !== rematchRef.current) {
              setRematchState(nextRematch);
            }
            if (!prev) sendHello();
            if (roleRef.current === "host" && !activeMatchRef.current && meRef.current.ready && opp.ready) {
              startMatchAsHost(room, opp);
            }
            return;
          }

          if (msg.t === "matchStart") {
            const mode = msg.mode === "coop" ? "coop" : "duel";
            if (roleRef.current === "host" || !Number.isSafeInteger(msg.seed) || !isMatchId(msg.matchId) || msg.matchId <= lastMatchId.current ||
                !Array.isArray(msg.champions) || msg.champions.length !== (mode === "coop" ? 4 : 2) || !msg.champions.every(isPlayableChampionId)) return;
            lastMatchId.current = msg.matchId;
            setModeState(mode);
            const nextMe = { ...meRef.current, ready: false };
            setMe(nextMe);
            const nextOpp = opponentRef.current ? { ...opponentRef.current, ready: false } : null;
            setOpponent(nextOpp);
            setRematchState(EMPTY_REMATCH);
            setActiveMatch({
              matchId: msg.matchId,
              seed: msg.seed,
              champions: msg.champions,
              arena: msg.arena && isArenaId(msg.arena) ? msg.arena : "classic",
              role: "guest",
              mode, difficulty: isBotDifficulty(msg.difficulty) ? msg.difficulty : "normal",
              localSlot: guestSlotOf({ mode }),
              playerNames: msg.champions.map((_, i) => i === 0 ? nextOpp?.name ?? null : i === guestSlotOf({ mode }) ? nextMe.name : null),
              peerIds: msg.champions.map((_, i) => i === 0 ? fromId : null),
              room,
            });
            return;
          }

          if (msg.t === "rematch") {
            if (!activeMatchRef.current || msg.matchId !== activeMatchRef.current.matchId) return;
            const res = applyPeerRematch(roleRef.current, opponentRef.current, rematchRef.current, msg);
            if (res.opponent && res.opponent !== opponentRef.current) {
              setOpponent(res.opponent);
            }
            setRematchState(res.rematch);
            if (res.shouldStartMatch && res.opponent) {
              startMatchAsHost(room, res.opponent);
            }
            return;
          }
        },
      });

      // A flood from the peer is dropped here, before it can re-render the app.
      const chatLimiter = createChatLimiter();
      room.onChat((raw, fromId) => {
        if (roomRef.current !== room) return;
        const opp = opponentRef.current;
        if (!opp || opp.id !== fromId) return;
        if (!chatLimiter.take(performance.now())) return;
        const packet = sanitizeChatPacket(raw);
        if (!packet || !chatReaches(packet.channel, peerTeam(roleRef.current, modeRef.current), selfTeam(roleRef.current, modeRef.current))) return;
        chatListenerRef.current?.(packet, opp.name);
      });

      room.onPing((p, id) => {
        if (roomRef.current === room && id === opponentRef.current?.id) room.sendPong(p);
      });
      room.onPong((p, id) => {
        if (roomRef.current !== room || id !== opponentRef.current?.id || !Number.isFinite(p?.sentAt)) return;
        const ms = Math.max(1, Math.round(performance.now() - p.sentAt));
        pingListenerRef.current?.(ms);
        // During an active match, HUD updates ping directly in DOM to avoid React re-rendering <App />.
        if (!activeMatchRef.current) setPingMs(ms);
      });
    },
    [clearPing, startMatchAsHost, teardownRoom, setActiveMatch],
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
      const room = roomRef.current;
      roomRef.current = null;
      try {
        room?.sendControl({ t: "leave" });
      } catch {
        // Ignore.
      }
      room?.leave();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      onUnload();
    };
  }, []);

  const createRoom = useCallback(
    (pick: ChampionPick) => {
      const nextMe = { ...meRef.current, champion: championOf(pick), ready: false };
      setMe(nextMe);
      const nextCode = generateRoomCode((n) => Math.floor(Math.random() * n));
      connectRoom(nextCode, true);
    },
    [connectRoom],
  );

  const joinRoomByCode = useCallback(
    (rawCode: string, pick: ChampionPick) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!isRoomCode(normalized)) {
        setError({ text: tKey("Wrong room code (it has 4 characters).") });
        return;
      }
      const nextMe = { ...meRef.current, champion: championOf(pick), ready: false };
      setMe(nextMe);
      connectRoom(normalized, false);
    },
    [connectRoom],
  );

  const leaveRoom = useCallback(() => {
    setError(null);
    teardownRoom(true);
  }, [teardownRoom]);

  const setChampion = useCallback((pick: ChampionPick) => {
    const res = applyLocalChampionPick(meRef.current, rematchRef.current, championOf(pick), activeMatchRef.current?.matchId);
    if (!res.changed) return;
    setMe(res.me);
    if (res.rematch !== rematchRef.current) {
      setRematchState(res.rematch);
    }
    for (const msg of res.outgoing) roomRef.current?.sendControl(msg);
  }, []);

  const setReady = useCallback(
    (ready: boolean) => {
      const next = { ...meRef.current, ready };
      setMe(next);
      const room = roomRef.current;
      if (!room) return;
      room.sendControl({ t: "state", name: next.name, champion: next.champion, ready, mode: modeRef.current });
      if (ready && roleRef.current === "host" && opponentRef.current?.ready && !activeMatchRef.current) {
        startMatchAsHost(room, opponentRef.current);
      }
    },
    [startMatchAsHost],
  );

  const setRematch = useCallback(
    (ready: boolean) => {
      const room = roomRef.current;
      const match = activeMatchRef.current;
      if (!room || !match || status !== "connected") return;
      const res = applyLocalRematch(roleRef.current, meRef.current, opponentRef.current, rematchRef.current, ready, match.matchId);
      setRematchState(res.rematch);
      room.sendControl(res.outgoing);
      if (res.shouldStartMatch && opponentRef.current) {
        startMatchAsHost(room, opponentRef.current);
      }
    },
    [startMatchAsHost, status],
  );

  const requestRematch = useCallback(() => setRematch(true), [setRematch]);

  /**
   * Picks what the room plays. Only before a room or as its host; a change in a room takes back our "ready" and
   * tells the guest, so nobody starts a match they did not agree to.
   */
  const setMode = useCallback((next: OnlineMode) => {
    if (next === modeRef.current || activeMatchRef.current) return;
    if (roomRef.current && roleRef.current !== "host") return;
    setModeState(next);
    const room = roomRef.current;
    if (!room) return;
    const cur = { ...meRef.current, ready: false };
    setMe(cur);
    room.sendControl({ t: "state", name: cur.name, champion: cur.champion, ready: false, mode: next });
  }, []);

  const clearActiveMatch = useCallback(() => {
    setActiveMatch(null);
    setRematchState(EMPTY_REMATCH);
  }, [setActiveMatch]);

  const setPingListener = useCallback((fn: ((ms: number | null) => void) | null) => {
    pingListenerRef.current = fn;
  }, []);

  const setChatListener = useCallback((fn: ChatListener | null) => {
    chatListenerRef.current = fn;
  }, []);

  /** Sends a chat message to the peer if it is for them (a team message never leaves for the other team). */
  const sendChat = useCallback((packet: ChatPacket) => {
    const room = roomRef.current;
    if (!room || !opponentRef.current) return;
    if (!chatReaches(packet.channel, selfTeam(roleRef.current, modeRef.current), peerTeam(roleRef.current, modeRef.current))) return;
    room.sendChat(packet);
  }, []);

  return {
    code,
    status,
    role,
    pingMs,
    me: me as OnlineMe,
    opponent: opponent as OnlinePlayer | null,
    activeMatch,
    rematchState,
    error,
    mode, setMode,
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
    /** Our connection to the game server dropped and is being taken back (server rooms only, ADR 0055). */
    reconnecting: false as boolean,
    /** The server paused the match for a player who is not there (server rooms only). */
    held: false as boolean,
    /** A seat the menu offers to go back to (server rooms only). */
    returnSeat: null as { code: string; until: number } | null,
    returnToMatch: () => {},
    /** What carries the room: a direct WebRTC connection between the players, or the game server (useServerRoom.ts). */
    transport: "p2p" as "p2p" | "server",
    /** The game server's lobby: rooms, seats, the queue (server rooms only, serverLobby.ts). */
    lobby: null as ServerLobby | null,
  };
}

export type OnlineRoomHandle = ReturnType<typeof useOnlineRoom>;
