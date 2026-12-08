// React hook for a room on the authoritative game server (ADR 0051): the same handle as useOnlineRoom's P2P room, so
// the lobby, the end screen and the game do not know which one they have. The server keeps the room and runs the
// match; this hook mirrors the room it reports and hands the match's connection (serverLink.ts) to the game.

import { useCallback, useEffect, useRef, useState } from "react";
import { isArenaId, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import { formatOfMode, freeTeamOf, isBotDifficulty, isRoomCode, sanitizeChatPacket, type ChatPacket, type OnlineMode, type RoomFormat, type RoomState, type ServerMessage } from "@smash/protocol";
import { tKey } from "../i18n/t.ts";
import type { ActiveOnlineMatch } from "./p2p.ts";
import { EMPTY_REMATCH, isPlayableChampionId, type RematchState } from "./rematch.ts";
import { RESUME_GRACE_MS } from "@smash/protocol";
import { forgetSeat, loadSeat, saveSeat } from "./reconnect.ts";
import { runningTimeout } from "./runningTimeout.ts";
import { SERVER_PEER_ID, ServerConnection, gameServerUrl } from "./serverLink.ts";
import { codeFromUrl, type OnlineRoomHandle, type OnlinePlayer, type OnlineStatus, type RoomError } from "./useOnlineRoom.ts";

/** Waiting longer than this for the server's welcome, in time the page ran, counts as not reaching it. */
const CONNECT_TIMEOUT_MS = 8000;

function resolveServerUrl(): string {
  return gameServerUrl({
    configured: import.meta.env.VITE_GAME_SERVER as string | undefined,
    production: import.meta.env.PROD,
    hostname: location.hostname,
    secure: location.protocol === "https:",
  });
}

/**
 * The menu's two online modes as the server's formats (ADR 0057): what this lobby can show until the menu picks formats
 * of its own. A room against bots reads as co-op, one against players as a duel.
 */
const modeOfFormat = (f: RoomFormat): OnlineMode => (f.vs === "bots" ? "coop" : "duel");

function errorOf(msg: Extract<ServerMessage, { t: "error" }>, code: string | null): RoomError {
  switch (msg.code) {
    case "room_full":
      return { text: tKey("This room is full.") };
    case "room_not_found":
      return { text: tKey("There is no room {{code}}: check the code, or make a room of your own."), vars: { code: code ?? "" } };
    case "bad_version":
      return { text: tKey("The game server has been updated: reload the page.") };
    case "resume_failed":
      return { text: tKey("That match is no longer waiting for you.") };
    default:
      return { text: tKey("Network error: {{msg}}"), vars: { msg: msg.message } };
  }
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

export function useServerRoom(initialChampion: ChampionId, arena: ArenaId = "classic", difficulty: BotDifficulty = "normal"): OnlineRoomHandle {
  const arenaRef = useRef(arena);
  arenaRef.current = arena;
  const difficultyRef = useRef(difficulty);
  difficultyRef.current = difficulty;
  const [name] = useState(() => `Player${Math.floor(Math.random() * 900 + 100)}`);
  const [mode, setModeState, modeRef] = useRoomState<OnlineMode>("duel");
  const [code, setCode, codeRef] = useRoomState<string | null>(null);
  const [status, setStatus, statusRef] = useRoomState<OnlineStatus>("idle");
  const [role, setRole] = useState<"host" | "guest" | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [me, setMe, meRef] = useRoomState<{ name: string; champion: ChampionId; ready: boolean }>({ name, champion: initialChampion, ready: false });
  const [opponent, setOpponent, opponentRef] = useRoomState<OnlinePlayer | null>(null);
  const [activeMatch, setActiveMatch, activeMatchRef] = useRoomState<ActiveOnlineMatch | null>(null);
  const [rematchState, setRematchState, rematchRef] = useRoomState<RematchState>(EMPTY_REMATCH);
  const [error, setError] = useState<RoomError | null>(null);
  /** Our connection dropped and is being taken back (ADR 0055): the match is paused meanwhile. */
  const [reconnecting, setReconnecting] = useState(false);
  /** The server has paused the match for a player who is not there (ADR 0055). */
  const [held, setHeld] = useState(false);
  /**
   * A seat this browser held in a room it is no longer in (a tab closed, or another tab's), that the server may still
   * hold: the menu offers to go back to it until `until` (performance.now(), ms).
   */
  const [returnSeat, setReturnSeat] = useState<{ code: string; until: number } | null>(null);

  const connRef = useRef<ServerConnection | null>(null);
  const playerIdRef = useRef<string | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const pingListenerRef = useRef<((ms: number | null) => void) | null>(null);
  const chatListenerRef = useRef<((packet: ChatPacket, from: string) => void) | null>(null);

  const clearPing = useCallback(() => {
    setPingMs(null);
    pingListenerRef.current?.(null);
  }, []);

  const resetRoom = useCallback(() => {
    roomRef.current = null;
    setCode(null);
    setStatus("idle");
    setRole(null);
    clearPing();
    setOpponent(null);
    setActiveMatch(null);
    setRematchState(EMPTY_REMATCH);
    setHeld(false);
    setMe({ ...meRef.current, ready: false });
  }, [clearPing]);

  const teardown = useCallback(
    (resetUrl: boolean) => {
      const conn = connRef.current;
      connRef.current = null;
      playerIdRef.current = null;
      // Left on purpose (or for another room): this seat is not offered again.
      if (conn?.token) forgetSeat(conn.token);
      conn?.close();
      setReconnecting(false);
      resetRoom();
      if (resetUrl && location.pathname.startsWith("/r/")) history.replaceState(null, "", "/");
    },
    [resetRoom],
  );

  /** The room as the server reports it: who is in it, their picks and flags, and whether a match runs. */
  const applyRoom = useCallback((room: RoomState) => {
    const myId = playerIdRef.current;
    const prev = roomRef.current;
    roomRef.current = room;
    const mine = room.players.find((p) => p.id === myId);
    if (!mine) return;
    // This lobby has no spectators' list yet: a newcomer takes the free seat at once.
    if (mine.team === null && !room.playing) {
      const team = freeTeamOf(room.format, room.players);
      if (team !== null) connRef.current?.send({ t: "team", team });
    }
    const other = room.players.find((p) => p.id !== myId) ?? null;
    if (codeRef.current !== room.code) {
      setCode(room.code);
      history.replaceState(null, "", `/r/${room.code}`);
    }
    // Kept for a reload, a tab the browser discarded or one closed and opened again to take the seat back.
    const token = connRef.current?.token;
    if (token) saveSeat({ token, code: room.code });
    if (!room.playing) setHeld(false);
    setRole(room.hostId === myId ? "host" : "guest");
    setModeState(modeOfFormat(room.format));
    setMe({ ...meRef.current, champion: mine.champion, ready: mine.ready });
    setOpponent(other && {
      id: other.id,
      name: other.name,
      champion: other.champion,
      ready: other.ready,
      // The server holds its seat this much longer: counted down on our own clock.
      ...(typeof other.away === "number" ? { awayUntil: performance.now() + other.away } : {}),
    });
    if (other) setStatus("connected");
    else if (prev && prev.players.length > 1) {
      // The other player left: a match in progress cannot go on (the server has stopped it).
      setStatus("disconnected");
      clearPing();
    } else if (statusRef.current !== "disconnected") setStatus("waiting");
    // A rematch asked for while the server was still closing the match (it ignores it then) is asked again.
    const match = activeMatchRef.current;
    if (!room.playing && match && match.matchId === room.matchId && rematchRef.current.mine && !mine.rematch && other) {
      connRef.current?.send({ t: "rematch", ready: true, champion: meRef.current.champion, arena: arenaRef.current, difficulty: difficultyRef.current });
    }
    setRematchState({ mine: rematchRef.current.mine || mine.rematch, theirs: other?.rematch ?? false });
    if (!other) setRematchState(EMPTY_REMATCH);
  }, [clearPing]);

  const onMessage = useCallback(
    (conn: ServerConnection, msg: ServerMessage) => {
      if (connRef.current !== conn) return;
      switch (msg.t) {
        case "room":
          setError(null);
          return applyRoom(msg.room);
        case "left":
          return resetRoom();
        case "matchStart": {
          const { t: _t, slot, ...cfg } = msg;
          // The server names the bots' slots: a match with bots is co-op to this lobby.
          const mode: OnlineMode = cfg.bots && cfg.bots.length > 0 ? "coop" : "duel";
          if (!Array.isArray(cfg.champions) || !cfg.champions.every(isPlayableChampionId) || !Number.isInteger(slot)) return;
          setRematchState(EMPTY_REMATCH);
          setHeld(false);
          setMe({ ...meRef.current, ready: false });
          setActiveMatch({
            ...cfg,
            mode,
            arena: cfg.arena && isArenaId(cfg.arena) ? cfg.arena : "classic",
            difficulty: isBotDifficulty(cfg.difficulty) ? cfg.difficulty : "normal",
            // The server is the host: every player predicts its own champion and follows the server's snapshots.
            role: "guest",
            localSlot: slot,
            peerIds: cfg.champions.map(() => SERVER_PEER_ID),
            room: conn.link,
          });
          return;
        }
        case "hold":
          if (msg.matchId === activeMatchRef.current?.matchId) setHeld(msg.held === true);
          return;
        case "chat": {
          const packet = sanitizeChatPacket(msg);
          if (packet) chatListenerRef.current?.(packet, msg.from);
          return;
        }
        case "error": {
          const err = errorOf(msg, codeRef.current);
          setError(err);
          // A room that could not be joined leaves nothing behind.
          if (msg.code === "room_not_found" || msg.code === "room_full" || msg.code === "bad_version" || msg.code === "resume_failed") {
            teardown(msg.code !== "bad_version");
          }
          return;
        }
        default:
      }
    },
    [applyRoom, resetRoom, teardown],
  );

  /** Offers in the menu a seat this browser's page left mid-fight, for as long as the server may hold it. */
  const offerSeat = useCallback(() => {
    const seat = loadSeat();
    setReturnSeat(seat?.left ? { code: seat.code, until: performance.now() + Math.max(0, seat.aliveAt + RESUME_GRACE_MS - Date.now()) } : null);
  }, []);

  /**
   * Opens a connection to the server and, once it has welcomed us, says what we came for. `resume`: a seat kept in
   * storage (reconnect.ts), taken back if the server still holds it (`first` is then not needed; it runs if refused).
   */
  const connect = useCallback(
    (first: (conn: ServerConnection) => void, pendingCode: string | null, resume?: { token: string; otherTab: boolean; fallback: boolean }) => {
      setReturnSeat(null);
      teardown(false);
      setError(null);
      setStatus("waiting");
      setCode(pendingCode);
      let welcomed = false;
      let cancelTimeout = () => {};
      const conn: ServerConnection = new ServerConnection(resolveServerUrl(), meRef.current.name, {
        welcome: (playerId) => {
          if (connRef.current !== conn) return;
          welcomed = true;
          cancelTimeout();
          playerIdRef.current = playerId;
          first(conn);
        },
        resumed: (playerId) => {
          if (connRef.current !== conn) return;
          welcomed = true;
          cancelTimeout();
          playerIdRef.current = playerId;
          setReconnecting(false);
          setError(null);
        },
        reconnecting: () => {
          if (connRef.current !== conn) return;
          setReconnecting(true);
          clearPing();
        },
        message: (msg) => onMessage(conn, msg),
        closed: (takenOver) => {
          if (connRef.current !== conn) return;
          connRef.current = null;
          // A seat another page took is that page's to keep.
          if (conn.token && !takenOver) forgetSeat(conn.token);
          setReconnecting(false);
          setHeld(false);
          const hadMatch = activeMatchRef.current !== null;
          setError({
            text: takenOver
              ? tKey("The match was taken over by another tab.")
              : welcomed
                ? tKey("Lost the connection to the game server.")
                : tKey("Could not reach the game server. Try again in a minute."),
          });
          if (hadMatch) {
            // The game shows its own "disconnected" screen; the room is gone with the connection.
            setStatus("disconnected");
            setOpponent(null);
            clearPing();
          } else resetRoom();
        },
        ping: (ms) => {
          if (connRef.current !== conn) return;
          pingListenerRef.current?.(ms);
          // During a match the HUD shows the ping itself, so <App /> does not re-render every two seconds.
          if (!activeMatchRef.current) setPingMs(ms);
        },
      }, {
        resume,
        holdsSeat: () => roomRef.current !== null,
        matchId: () => activeMatchRef.current?.matchId ?? 0,
      });
      connRef.current = conn;
      // Running time, not the wall clock: a page still loading on a slow device must not give up on a server that
      // answered while its main thread was busy (runningTimeout.ts).
      cancelTimeout = runningTimeout(CONNECT_TIMEOUT_MS, () => {
        if (connRef.current !== conn || welcomed) return;
        connRef.current = null;
        conn.close();
        resetRoom();
        setError({ text: tKey("Could not reach the game server. Try again in a minute.") });
      });
    },
    [clearPing, onMessage, resetRoom, teardown],
  );

  const createRoom = useCallback(
    (champion: ChampionId) => {
      setMe({ ...meRef.current, champion, ready: false });
      connect((conn) => conn.send({ t: "create", champion, format: formatOfMode(modeRef.current) }), null);
    },
    [connect],
  );

  const joinRoom = useCallback(
    (rawCode: string, champion: ChampionId) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!isRoomCode(normalized)) {
        setError({ text: tKey("Wrong room code (it has 4 characters).") });
        return;
      }
      setMe({ ...meRef.current, champion, ready: false });
      history.replaceState(null, "", `/r/${normalized}`);
      connect((conn) => conn.send({ t: "join", code: normalized, champion }), normalized);
    },
    [connect],
  );

  // Auto-join from /r/CODE on the first mount.
  const autoJoined = useRef(false);
  useEffect(() => {
    if (autoJoined.current) return;
    autoJoined.current = true;
    const urlCode = codeFromUrl();
    if (!urlCode) {
      // Not sent to a room: the menu offers a seat this browser may still hold (a tab closed mid-match).
      offerSeat();
      return;
    }
    // A seat this browser held in the room (a reload, a tab discarded, or closed and opened again): it first.
    const seat = loadSeat(urlCode);
    if (seat) {
      const champion = meRef.current.champion;
      connect((conn) => conn.send({ t: "join", code: urlCode, champion }), urlCode, { token: seat.token, otherTab: seat.otherTab, fallback: true });
    } else joinRoom(urlCode, meRef.current.champion);
  }, [connect, joinRoom, offerSeat]);

  // A menu already open in another tab is offered the seat the moment a tab playing a match goes away.
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.storageArea === localStorage && !connRef.current) offerSeat();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [offerSeat]);

  // The offer to go back goes when the server would hold the seat no longer.
  useEffect(() => {
    if (!returnSeat) return;
    const id = window.setTimeout(() => setReturnSeat(null), Math.max(0, returnSeat.until - performance.now()));
    return () => window.clearTimeout(id);
  }, [returnSeat]);

  /**
   * The menu's "Return to the match": takes the seat back. Refused (the wait ran out, the match ended, or a page plays
   * it), it says so; it does not join the room as someone new.
   */
  const returnToMatch = useCallback(() => {
    const seat = loadSeat();
    setReturnSeat(null);
    if (!seat?.left) {
      setError({ text: tKey("That match is no longer waiting for you.") });
      return;
    }
    history.replaceState(null, "", `/r/${seat.code}`);
    connect(() => {}, seat.code, { token: seat.token, otherTab: seat.otherTab, fallback: false });
  }, [connect]);

  // While in a room the seat is said to be alive now and then, so a tab closed mid-match is offered for as long as
  // the server holds its seat, and no longer.
  useEffect(() => {
    const id = window.setInterval(() => {
      const conn = connRef.current;
      const room = roomRef.current;
      if (conn?.token && room) saveSeat({ token: conn.token, code: room.code });
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  // The socket closes with the tab. Out of a match the room is left at once; in one, the seat is held for a reload
  // to take back (ADR 0055), so a page reloaded mid-fight does not lose it.
  useEffect(() => {
    const onUnload = () => {
      const conn = connRef.current;
      connRef.current = null;
      const room = roomRef.current;
      if (activeMatchRef.current) {
        // Alive until now: the seat is offered for the server's whole wait from here (by the menu only if the fight
        // was still going: a decided match is not one to go back to).
        if (conn?.token && room) saveSeat({ token: conn.token, code: room.code, left: room.playing });
        conn?.drop();
      } else {
        if (conn?.token) forgetSeat(conn.token);
        conn?.close();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      onUnload();
    };
  }, []);

  const leaveRoom = useCallback(() => {
    setError(null);
    teardown(true);
  }, [teardown]);

  const setChampion = useCallback((champion: ChampionId) => {
    const cur = meRef.current;
    if (cur.champion === champion && !cur.ready) return;
    setMe({ ...cur, champion, ready: false });
    const conn = connRef.current;
    if (!conn || !roomRef.current) return;
    // A new pick takes back the ready, and a rematch asked for with another champion (the server does the same).
    if (rematchRef.current.mine && cur.champion !== champion) setRematchState({ ...rematchRef.current, mine: false });
    conn.send({ t: "pick", champion });
  }, []);

  const setReady = useCallback((ready: boolean) => {
    setMe({ ...meRef.current, ready });
    const conn = connRef.current;
    conn?.send({ t: "ready", ready, arena: arenaRef.current, difficulty: difficultyRef.current });
    // Against bots the host starts the match: this lobby's ready stands for its Start.
    const room = roomRef.current;
    if (ready && room?.format.vs === "bots" && room.hostId === playerIdRef.current) {
      conn?.send({ t: "settings", arena: arenaRef.current, difficulty: difficultyRef.current });
      conn?.send({ t: "start" });
    }
  }, []);

  const setRematch = useCallback(
    (ready: boolean) => {
      const conn = connRef.current;
      if (!conn || !activeMatchRef.current || status !== "connected") return;
      setRematchState({ ...rematchRef.current, mine: ready });
      conn.send({ t: "rematch", ready, champion: meRef.current.champion, arena: arenaRef.current, difficulty: difficultyRef.current });
    },
    [status],
  );

  const requestRematch = useCallback(() => setRematch(true), [setRematch]);

  /** Picks what the room plays: before a room, or as its host (the server takes back everyone's ready). */
  const setMode = useCallback((next: OnlineMode) => {
    if (next === modeRef.current || activeMatchRef.current) return;
    const room = roomRef.current;
    if (room && room.hostId !== playerIdRef.current) return;
    setModeState(next);
    if (room) connRef.current?.send({ t: "settings", format: formatOfMode(next) });
  }, []);

  const clearActiveMatch = useCallback(() => {
    setActiveMatch(null);
    setRematchState(EMPTY_REMATCH);
  }, []);

  const setPingListener = useCallback((fn: ((ms: number | null) => void) | null) => {
    pingListenerRef.current = fn;
  }, []);

  const setChatListener = useCallback((fn: ((packet: ChatPacket, from: string) => void) | null) => {
    chatListenerRef.current = fn;
  }, []);

  /** The server passes it on to whom it is for (a team message never reaches the other team). */
  const sendChat = useCallback((packet: ChatPacket) => {
    if (!opponentRef.current) return;
    connRef.current?.send({ t: "chat", channel: packet.channel, text: packet.text });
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
    mode,
    setMode,
    createRoom,
    joinRoom,
    leaveRoom,
    setChampion,
    setReady,
    setRematch,
    requestRematch,
    clearActiveMatch,
    setPingListener,
    setChatListener,
    sendChat,
    reconnecting,
    held,
    returnSeat,
    returnToMatch,
    transport: "server",
  };
}
