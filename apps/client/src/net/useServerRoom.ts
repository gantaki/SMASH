// React hook for the authoritative game server (ADR 0051, ADR 0058): the same handle as useOnlineRoom's P2P room, so
// the end screen and the game do not know which one they have, and beside it the lobby (serverLobby.ts): the numbers,
// the room list, the room with its seats and spectators, the quick-match queue. One connection carries all of it: it is
// opened while the menu shows, kept through a room and its matches, and left only on an error or when the page goes.

import { useCallback, useEffect, useRef, useState } from "react";
import { isArenaId, type ArenaId, type BotDifficulty } from "@smash/content";
import {
  RESUME_GRACE_MS,
  isBotDifficulty,
  isRoomCode,
  sanitizeChatPacket,
  type ChampionPick,
  type ChatPacket,
  type LobbyStats,
  type OnlineMode,
  type PlayerId,
  type RoomFormat,
  type RoomSetup,
  type RoomState,
  type RoomSummary,
  type ServerMessage,
  type TeamSize,
} from "@smash/protocol";
import { account } from "../account/account.ts";
import { tKey } from "../i18n/t.ts";
import type { ActiveOnlineMatch } from "./p2p.ts";
import { cleanName, loadName, saveName } from "./playerName.ts";
import { EMPTY_REMATCH, fightersAfterRoom, isPlayableChampionId, type RematchState } from "./rematch.ts";
import { SEAT_ALIVE_MS, forgetSeat, loadSeat, saveSeat } from "./reconnect.ts";
import { runningTimeout } from "./runningTimeout.ts";
import type { Masters, PlayerMastery, QueueState, ServerLobby } from "./serverLobby.ts";
import { SERVER_PEER_ID, ServerConnection, gameServerUrl } from "./serverLink.ts";
import { codeFromUrl, type ChatListener, type OnlineRoomHandle, type OnlinePlayer, type OnlineStatus, type RoomError } from "./useOnlineRoom.ts";

/** Waiting longer than this for the server's welcome, in time the page ran, counts as not reaching it. */
const CONNECT_TIMEOUT_MS = 8000;
/** The menu tries a server it could not reach, or lost, again after this long. */
const LOBBY_RETRY_MS = 5000;

function resolveServerUrl(): string {
  return gameServerUrl({
    configured: import.meta.env.VITE_GAME_SERVER as string | undefined,
    production: import.meta.env.PROD,
    hostname: location.hostname,
    secure: location.protocol === "https:",
  });
}

/** A room against bots reads as co-op to what knows only the P2P rooms' two modes, one against players as a duel. */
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
    case "team_full":
      return { text: tKey("That team is full.") };
    case "room_playing":
      return { text: tKey("The room is in a match: change it when it is over.") };
    default:
      return { text: tKey("Network error: {{msg}}"), vars: { msg: msg.message } };
  }
}

/**
 * Shows the server whose this player is (ADR 0068), when it keeps accounts. `create`: the player goes into a room or a
 * quick match, where an account is made if the browser has none; on the menu alone none is. The server takes the same
 * token said twice as said once.
 */
function identify(conn: ServerConnection, create: boolean): void {
  if (!account || !conn.accounts) return;
  void account.token(create).then((token) => {
    if (token) conn.send({ t: "auth", token });
  });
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

export function useServerRoom(initialChampion: ChampionPick, _arena: ArenaId = "classic", _difficulty: BotDifficulty = "normal"): OnlineRoomHandle {
  const [mode, setModeState] = useState<OnlineMode>("duel");
  const [code, setCode, codeRef] = useRoomState<string | null>(null);
  const [status, setStatus, statusRef] = useRoomState<OnlineStatus>("idle");
  const [role, setRole] = useState<"host" | "guest" | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [me, setMe, meRef] = useRoomState<{ name: string; champion: ChampionPick; ready: boolean }>({ name: loadName(), champion: initialChampion, ready: false });
  const [opponent, setOpponent] = useState<OnlinePlayer | null>(null);
  const [activeMatch, setActiveMatch, activeMatchRef] = useRoomState<ActiveOnlineMatch | null>(null);
  const [rematchState, setRematchState, rematchRef] = useRoomState<RematchState>(EMPTY_REMATCH);
  // The rematch this client asked for. `early`: asked while the room still played, which the server ignores, so it is
  // asked again once the match is over. `confirmed`: the server has it; taken back after that (the host changed the
  // room, a seat changed hands), it is the player's to ask again, not this client's.
  const rematchAskRef = useRef<{ early: boolean; confirmed: boolean } | null>(null);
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
  // The lobby (serverLobby.ts).
  const [up, setUp] = useState(false);
  const [down, setDown] = useState(false);
  const [stats, setStats] = useState<LobbyStats | null>(null);
  const [rooms, setRooms] = useState<readonly RoomSummary[]>([]);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [myId, setMyId] = useState<PlayerId | null>(null);
  const [queue, setQueue, queueRef] = useRoomState<QueueState | null>(null);
  // The search the player asked for, from Quick match to Cancel or its match's start. The server's own news of it (the
  // queue, the room it was matched into) does not end it: a match called off during its splash goes on searching from
  // when it began, and news of a match found for a search called off meanwhile is not shown.
  const searchRef = useRef<QueueState | null>(null);
  // A search asked for while the connection opens: sent once it is up, unless cancelled meanwhile.
  const pendingSearchRef = useRef<QueueState | null>(null);
  // Kept through a lost connection: the account is the same one.
  const [mastery, setMastery] = useState<PlayerMastery | null>(null);
  const [masters, setMasters] = useState<Masters | null>(null);
  const [foundUntil, setFoundUntil] = useState<number | null>(null);

  const connRef = useRef<ServerConnection | null>(null);
  /** The connection's welcome has come: messages can be sent on it. */
  const welcomedRef = useRef(false);
  const playerIdRef = useRef<string | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  /** The players seated when the match started: one of them gone means the match is over for everyone. */
  const matchSeatsRef = useRef<readonly PlayerId[]>([]);
  const browsingRef = useRef(false);
  const retryRef = useRef(0);
  const lobbyRef = useRef<() => void>(() => {});
  const pingListenerRef = useRef<((ms: number | null) => void) | null>(null);
  const chatListenerRef = useRef<ChatListener | null>(null);

  const clearPing = useCallback(() => {
    setPingMs(null);
    pingListenerRef.current?.(null);
  }, []);

  const resetRoom = useCallback(() => {
    roomRef.current = null;
    matchSeatsRef.current = [];
    setRoom(null);
    setCode(null);
    setStatus("idle");
    setRole(null);
    setOpponent(null);
    setActiveMatch(null);
    rematchAskRef.current = null;
    setRematchState(EMPTY_REMATCH);
    setHeld(false);
    setFoundUntil(null);
    setMe({ ...meRef.current, ready: false });
  }, []);

  const teardown = useCallback(
    (resetUrl: boolean) => {
      const conn = connRef.current;
      connRef.current = null;
      welcomedRef.current = false;
      playerIdRef.current = null;
      setMyId(null);
      setUp(false);
      // Left on purpose (or for another room): this seat is not offered again.
      if (conn?.token) forgetSeat(conn.token);
      conn?.close();
      setReconnecting(false);
      searchRef.current = null;
      setQueue(null);
      clearPing();
      resetRoom();
      if (resetUrl && location.pathname.startsWith("/r/")) history.replaceState(null, "", "/");
    },
    [clearPing, resetRoom],
  );

  /** The room as the server reports it: who is in it, their picks and flags, and whether a match runs. */
  const applyRoom = useCallback((next: RoomState) => {
    const id = playerIdRef.current;
    const before = roomRef.current;
    roomRef.current = next;
    setRoom(next);
    const mine = next.players.find((p) => p.id === id);
    if (!mine) return;
    setQueue(null);
    if (before?.code !== next.code && connRef.current) identify(connRef.current, true);
    if (codeRef.current !== next.code) {
      setCode(next.code);
      history.replaceState(null, "", `/r/${next.code}`);
    }
    // Kept for a reload, a tab the browser discarded or one closed and opened again to take the seat back.
    const token = connRef.current?.token;
    if (token) saveSeat({ token, code: next.code });
    if (!next.playing) setHeld(false);
    setRole(next.hostId === id ? "host" : "guest");
    setModeState(modeOfFormat(next.format));
    setMe({ ...meRef.current, champion: mine.champion, ready: mine.ready });
    // The others who play: the one first away, else the first of them, is what the banners and the end screen name.
    const others = next.players.filter((p) => p.id !== id && p.team !== null);
    const shown = others.find((p) => typeof p.away === "number") ?? others[0] ?? null;
    setOpponent(shown && {
      id: shown.id,
      name: shown.name,
      champion: shown.champion,
      ready: shown.ready,
      // The server holds its seat this much longer: counted down on our own clock.
      ...(typeof shown.away === "number" ? { awayUntil: performance.now() + shown.away } : {}),
    });
    const match = activeMatchRef.current;
    // A match taken back (a reload, "Return to the match") starts before its room is known: its fighters are the room's
    // seated players as it first arrives.
    if (match && next.playing && next.matchId === match.matchId && matchSeatsRef.current.length === 0) {
      matchSeatsRef.current = next.players.filter((p) => p.team !== null).map((p) => p.id);
    }
    // Somebody who played the match left the room: while it was being played, it cannot go on.
    let interrupted = false;
    if (match) {
      const after = fightersAfterRoom(matchSeatsRef.current, next, before?.playing === true);
      matchSeatsRef.current = [...after.fighters];
      interrupted = after.interrupted;
    }
    if (interrupted) {
      setStatus("disconnected");
      clearPing();
    } else if (statusRef.current !== "disconnected") setStatus("connected");
    const seated = next.players.filter((p) => p.team !== null);
    const othersAsk = seated.filter((p) => p.id !== id);
    const ask = rematchAskRef.current;
    if (ask && mine.rematch) ask.confirmed = true;
    else if (ask && !next.playing) {
      if (ask.confirmed) rematchAskRef.current = null;
      else if (ask.early && match && match.matchId === next.matchId && mine.team !== null) {
        // Asked while the server was still closing the match (it ignored it then): asked again, alone against bots too.
        ask.early = false;
        connRef.current?.send({ t: "rematch", ready: true, champion: meRef.current.champion });
      }
    }
    const mineAsks = rematchAskRef.current !== null || mine.rematch;
    // A player seated since the match asks with Ready, in the room: the server counts it as a rematch.
    setRematchState({
      mine: mineAsks,
      theirs: othersAsk.length > 0 && othersAsk.every((p) => p.rematch || p.ready),
      asking: seated.filter((p) => p.rematch || p.ready || (p.id === id && mineAsks)).length,
      seated: seated.length,
    });
  }, [clearPing]);

  const onMessage = useCallback(
    (conn: ServerConnection, msg: ServerMessage) => {
      if (connRef.current !== conn) return;
      switch (msg.t) {
        case "room":
          setError(null);
          return applyRoom(msg.room);
        case "left":
          // Out of the room (a quick match called off): the address no longer names it.
          if (location.pathname.startsWith("/r/")) history.replaceState(null, "", "/");
          return resetRoom();
        case "rooms":
          return setRooms(Array.isArray(msg.rooms) ? msg.rooms : []);
        case "lobby":
          return setStats(msg.stats);
        case "mastery":
          return setMastery({ xp: msg.xp, ...(msg.gained ? { gained: msg.gained } : {}) });
        case "masters":
          return setMasters({ players: Array.isArray(msg.players) ? msg.players : null, ...(typeof msg.me === "number" ? { me: msg.me } : {}) });
        case "queue":
          if (!msg.queued || !msg.size) return setQueue(null);
          identify(conn, true);
          {
            // Put back after a match called off: the search goes on from when it began.
            const before = searchRef.current;
            searchRef.current = before?.size === msg.size ? before : { size: msg.size, since: performance.now() };
            setQueue(searchRef.current);
          }
          return;
        case "matchFound":
          // Crossed a cancel: the server calls that match off when the cancel reaches it, and says so ("left").
          if (!searchRef.current) return;
          setQueue(null);
          setFoundUntil(performance.now() + Math.max(0, msg.inMs));
          return;
        case "matchStart": {
          const { t: _t, slot, ...cfg } = msg;
          // The server names the bots' slots: a match with bots is co-op to what knows only the two P2P modes.
          const matchMode: OnlineMode = cfg.bots && cfg.bots.length > 0 ? "coop" : "duel";
          if (!Array.isArray(cfg.champions) || !cfg.champions.every(isPlayableChampionId) || !Number.isInteger(slot)) return;
          matchSeatsRef.current = roomRef.current?.players.filter((p) => p.team !== null).map((p) => p.id) ?? [];
          searchRef.current = null;
          setFoundUntil(null);
          // What the last match gave: the next room counts its matches from 1 again, and would show it as its own.
          setMastery((m) => m && { xp: m.xp });
          rematchAskRef.current = null;
          setRematchState(EMPTY_REMATCH);
          setHeld(false);
          setStatus("connected");
          setMe({ ...meRef.current, ready: false });
          setActiveMatch({
            ...cfg,
            mode: matchMode,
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
          const team = msg.team === 0 || msg.team === 1 || msg.team === -1 ? msg.team : undefined;
          if (packet) chatListenerRef.current?.(packet, msg.from, team);
          return;
        }
        case "error": {
          const err = errorOf(msg, codeRef.current);
          setError(err);
          // A room that could not be joined leaves the address; a server too new for this page leaves the connection.
          if (msg.code === "room_not_found" || msg.code === "room_full") {
            if (!roomRef.current) {
              setStatus("idle");
              setCode(null);
              if (location.pathname.startsWith("/r/")) history.replaceState(null, "", "/");
            }
          } else if (msg.code === "bad_version") teardown(false);
          else if (msg.code === "resume_failed") teardown(true);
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
   * `quiet`: only the lobby's numbers were wanted, so failing to reach the server is no error to show. `joining`: the
   * connection is opened to get into a room (its code, null for a new one): the page says so while it connects.
   * `searching`: it is opened for the quick match, shown as searching (and cancellable) while it connects.
   */
  const connect = useCallback(
    (
      first: (conn: ServerConnection) => void,
      resume?: { token: string; otherTab: boolean; fallback: boolean },
      quiet = false,
      joining?: string | null,
      searching?: QueueState,
    ) => {
      window.clearTimeout(retryRef.current);
      teardown(false);
      // After the teardown, which forgets any room and search: what this connection is for.
      if (joining !== undefined) {
        setStatus("waiting");
        setCode(joining);
      }
      if (searching) {
        searchRef.current = searching;
        setQueue(searching);
      }
      let welcomed = false;
      let cancelTimeout = () => {};
      const retryLater = () => {
        if (browsingRef.current) retryRef.current = window.setTimeout(() => lobbyRef.current(), LOBBY_RETRY_MS);
      };
      const opened = (playerId: string) => {
        welcomed = true;
        welcomedRef.current = true;
        cancelTimeout();
        playerIdRef.current = playerId;
        setMyId(playerId);
        setUp(true);
        setDown(false);
        if (browsingRef.current) conn.send({ t: "browse", on: true });
        identify(conn, false);
      };
      const unreachable = () => {
        setDown(true);
        if (!quiet) setError({ text: tKey("Could not reach the game server. Try again in a minute.") });
        retryLater();
      };
      const conn: ServerConnection = new ServerConnection(resolveServerUrl(), meRef.current.name, {
        welcome: (playerId) => {
          if (connRef.current !== conn) return;
          opened(playerId);
          first(conn);
        },
        resumed: (playerId) => {
          if (connRef.current !== conn) return;
          opened(playerId);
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
          welcomedRef.current = false;
          setUp(false);
          // A seat another page took is that page's to keep.
          if (conn.token && !takenOver) forgetSeat(conn.token);
          setReconnecting(false);
          setHeld(false);
          const hadMatch = activeMatchRef.current !== null;
          // Only the numbers were lost: nobody asked for anything, so nothing is said.
          const busy = roomRef.current !== null || queueRef.current !== null || hadMatch;
          if (!welcomed) unreachable();
          else {
            if (busy || takenOver) setError({ text: takenOver ? tKey("The match was taken over by another tab.") : tKey("Lost the connection to the game server.") });
            if (!takenOver) retryLater();
          }
          searchRef.current = null;
          setQueue(null);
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
        // A search waiting on this connection goes with it.
        searchRef.current = null;
        pendingSearchRef.current = null;
        setQueue(null);
        unreachable();
      });
    },
    [clearPing, onMessage, resetRoom, teardown],
  );

  /** The connection the menu keeps for the lobby's numbers, opened if there is none. */
  const openLobby = useCallback(() => {
    if (!connRef.current) connect(() => {}, undefined, true);
  }, [connect]);
  lobbyRef.current = openLobby;

  /** Runs `then` on the open connection, opening one first if there is none. `joining`, `searching`: as `connect` takes them. */
  const withConnection = useCallback(
    (then: (conn: ServerConnection) => void, joining?: string | null, searching?: QueueState) => {
      setReturnSeat(null);
      setError(null);
      const conn = connRef.current;
      if (conn && welcomedRef.current && conn.open) then(conn);
      else connect(then, undefined, false, joining, searching);
    },
    [connect],
  );

  const createRoom = useCallback(
    (setup: RoomSetup) => {
      const champion = meRef.current.champion;
      setMe({ ...meRef.current, ready: false });
      setStatus("waiting");
      withConnection((conn) => conn.send({ t: "create", champion, ...setup }), null);
    },
    [withConnection],
  );

  const joinRoom = useCallback(
    (rawCode: string) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!isRoomCode(normalized)) {
        setError({ text: tKey("Wrong room code (it has 4 characters).") });
        return;
      }
      const champion = meRef.current.champion;
      setMe({ ...meRef.current, ready: false });
      setStatus("waiting");
      setCode(normalized);
      history.replaceState(null, "", `/r/${normalized}`);
      withConnection((conn) => conn.send({ t: "join", code: normalized, champion }), normalized);
    },
    [withConnection],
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
    if (!seat) return joinRoom(urlCode);
    const champion = meRef.current.champion;
    setStatus("waiting");
    setCode(urlCode);
    connect((conn) => conn.send({ t: "join", code: urlCode, champion }), { token: seat.token, otherTab: seat.otherTab, fallback: true }, false, urlCode);
  }, [connect, joinRoom, offerSeat]);

  // A menu already open in another tab is offered the seat the moment a tab playing a match goes away.
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.storageArea === localStorage && !roomRef.current) offerSeat();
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
    setStatus("waiting");
    setCode(seat.code);
    connect(() => {}, { token: seat.token, otherTab: seat.otherTab, fallback: false }, false, seat.code);
  }, [connect]);

  // While in a room the seat is said to be alive now and then, so a tab closed mid-match is offered for as long as
  // the server holds its seat, and no longer.
  useEffect(() => {
    const id = window.setInterval(() => {
      const conn = connRef.current;
      const current = roomRef.current;
      if (conn?.token && current) saveSeat({ token: conn.token, code: current.code });
    }, SEAT_ALIVE_MS);
    return () => window.clearInterval(id);
  }, []);

  // The socket closes with the tab. Out of a match the room is left at once; in one, the seat is held for a reload
  // to take back (ADR 0055), so a page reloaded mid-fight does not lose it.
  useEffect(() => {
    const onUnload = () => {
      const conn = connRef.current;
      connRef.current = null;
      window.clearTimeout(retryRef.current);
      const current = roomRef.current;
      if (activeMatchRef.current) {
        // Alive until now: the seat is offered for the server's whole wait from here (by the menu only if the fight
        // was still going: a decided match is not one to go back to).
        if (conn?.token && current) saveSeat({ token: conn.token, code: current.code, left: current.playing });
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

  /** Out of the room; the connection stays for the lobby. */
  const leaveRoom = useCallback(() => {
    setError(null);
    const conn = connRef.current;
    // Not connected yet, or taking a dropped connection back: a leave could not be sent, and a resume would bring the
    // match back. The connection is ended instead (the server frees the seat when its hold runs out).
    if (!conn || !welcomedRef.current || !conn.open) {
      teardown(true);
      return;
    }
    conn.send({ t: "leave" });
    if (conn.token) forgetSeat(conn.token);
    resetRoom();
    if (location.pathname.startsWith("/r/")) history.replaceState(null, "", "/");
  }, [resetRoom, teardown]);

  const setChampion = useCallback((champion: ChampionPick) => {
    const cur = meRef.current;
    if (cur.champion === champion && !cur.ready) return;
    setMe({ ...cur, champion, ready: false });
    const conn = connRef.current;
    if (!conn) return;
    // A new pick takes back the ready, and a rematch asked for with another champion (the server does the same).
    if (rematchRef.current.mine && cur.champion !== champion) {
      rematchAskRef.current = null;
      setRematchState({ ...rematchRef.current, mine: false });
    }
    // Also while searching: the quick match plays the champion picked last.
    if (roomRef.current || queueRef.current) conn.send({ t: "pick", champion });
  }, []);

  const setReady = useCallback((ready: boolean) => {
    setMe({ ...meRef.current, ready });
    connRef.current?.send({ t: "ready", ready });
  }, []);

  const setRematch = useCallback(
    (ready: boolean) => {
      const conn = connRef.current;
      // Not while the connection is being taken back: the request would be dropped, and shown as asked.
      if (!conn?.open || !activeMatchRef.current || status !== "connected") return;
      rematchAskRef.current = ready ? { early: roomRef.current?.playing === true, confirmed: false } : null;
      setRematchState({ ...rematchRef.current, mine: ready });
      conn.send({ t: "rematch", ready, champion: meRef.current.champion });
    },
    [status],
  );

  const requestRematch = useCallback(() => setRematch(true), [setRematch]);

  /** The P2P rooms' mode switch: a room here has a format, changed through `lobby.configure`. */
  const setMode = useCallback((_next: OnlineMode) => {}, []);

  const clearActiveMatch = useCallback(() => {
    setActiveMatch(null);
    rematchAskRef.current = null;
    setRematchState(EMPTY_REMATCH);
  }, []);

  const setPingListener = useCallback((fn: ((ms: number | null) => void) | null) => {
    pingListenerRef.current = fn;
  }, []);

  const setChatListener = useCallback((fn: ChatListener | null) => {
    chatListenerRef.current = fn;
  }, []);

  /** The server passes it on to whom it is for (a team message never reaches the other team). */
  const sendChat = useCallback((packet: ChatPacket) => {
    if (!roomRef.current) return;
    connRef.current?.send({ t: "chat", channel: packet.channel, text: packet.text });
  }, []);

  const setName = useCallback((raw: string) => {
    const name = cleanName(raw);
    saveName(name);
    void account?.rememberName(name);
    setMe({ ...meRef.current, name });
    connRef.current?.rename(name);
  }, []);

  const setBrowsing = useCallback(
    (on: boolean) => {
      if (browsingRef.current === on) return;
      browsingRef.current = on;
      const conn = connRef.current;
      if (conn && welcomedRef.current) conn.send({ t: "browse", on });
      else if (on && !conn) openLobby();
      if (!on) window.clearTimeout(retryRef.current);
    },
    [openLobby],
  );

  const askMasters = useCallback(() => {
    setMasters((m) => (m?.players ? m : null));
    if (welcomedRef.current) connRef.current?.send({ t: "masters" });
  }, []);

  const sit = useCallback((team: 0 | 1 | null) => {
    if (roomRef.current) connRef.current?.send({ t: "team", team });
  }, []);

  const configure = useCallback((setup: RoomSetup) => {
    const current = roomRef.current;
    if (current && current.hostId === playerIdRef.current) connRef.current?.send({ t: "settings", ...setup });
  }, []);

  const start = useCallback(() => {
    if (roomRef.current) connRef.current?.send({ t: "start" });
  }, []);

  const findMatch = useCallback(
    (size: TeamSize, arenas: readonly ArenaId[]) => {
      // Shown at once, also while a connection opens; the server's answer confirms it. Cancelled before the
      // connection is up, it is never sent.
      const search: QueueState = { size, since: performance.now() };
      searchRef.current = search;
      pendingSearchRef.current = search;
      setQueue(search);
      withConnection(
        (conn) => {
          if (pendingSearchRef.current !== search) return;
          pendingSearchRef.current = null;
          conn.send({ t: "queue", size, champion: meRef.current.champion, arenas: [...arenas] });
        },
        undefined,
        search,
      );
    },
    [withConnection],
  );

  const cancelSearch = useCallback(() => {
    searchRef.current = null;
    pendingSearchRef.current = null;
    setQueue(null);
    connRef.current?.send({ t: "unqueue" });
  }, []);

  const lobby: ServerLobby = {
    up,
    down,
    stats,
    rooms,
    room,
    myId,
    queue,
    foundUntil,
    mastery,
    masters,
    name: me.name,
    setName,
    setBrowsing,
    askMasters,
    createRoom,
    joinRoom,
    sit,
    configure,
    start,
    findMatch,
    cancelSearch,
  };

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
    createRoom: (_champion: ChampionPick) => createRoom({}),
    joinRoom: (raw: string, _champion: ChampionPick) => joinRoom(raw),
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
    lobby,
  };
}
