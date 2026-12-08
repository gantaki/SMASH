// Coming back to the game server after a lost connection (ADR 0055): when to try again, how to tell a connection that
// died without closing, and where the seat's token is kept so a page loaded again can come back too. Pure but for the
// storage it is handed, so the tests run it without a browser.

import { RESUME_GRACE_MS } from "@smash/protocol";

/**
 * Close codes the client gives its own WebSocket, so the server's log tells them from a drop (1006) or a page the
 * browser closed (1001): the watchdog gave up on a silent connection; the page went away in a match (the seat is kept).
 */
export const CLIENT_CLOSE = { silent: 4000, pageLeft: 4001 } as const;

/** Waits before each attempt to reconnect, in milliseconds: the first at once, then backing off to a few seconds. */
const RETRY_DELAYS_MS = [0, 500, 1000, 2000, 3000];

/** How long to wait before attempt `n` (0 for the first). */
export function reconnectDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(Math.max(0, attempt), RETRY_DELAYS_MS.length - 1)]!;
}

/** Whether a connection lost at `lostAt` (wall clock, ms) can still be taken back at `now`: the server holds the seat. */
export function withinGrace(lostAt: number, now: number): boolean {
  return now - lostAt < RESUME_GRACE_MS;
}

/**
 * A page loaded again whose seat is refused asks once more after this long: the socket of the page it replaces may not
 * have been closed on the server yet (a reload is quick), and a seat still played is not given away.
 */
export const RESUME_ASK_AGAIN_MS = 1000;

/** An attempt that has not got its seat back in this long (a network that does not answer) is dropped for the next. */
export const ATTEMPT_TIMEOUT_MS = 5000;

/** Nothing heard from the server for this long (the pings are every 2 s) while the page runs: the connection is dead. */
export const SILENCE_MS = 8000;
/** Checks further apart than this mean the page itself was stopped (busy, throttled, hidden): no verdict then. */
const STALL_MS = 2500;

/**
 * Tells a connection that died without the browser noticing (a network gone under a socket that still looks open):
 * `heard` on every message, `check` now and then; `check` says when it has been silent too long. Time counts only while
 * the page ran and was shown: a main thread busy loading, or a hidden tab, gets no verdict.
 */
export class SilenceWatch {
  private lastHeard: number;
  private lastCheck: number;

  constructor(now: number) {
    this.lastHeard = this.lastCheck = now;
  }

  heard(now: number): void {
    this.lastHeard = now;
  }

  /** True once the server has been silent for SILENCE_MS of running, shown time. */
  check(now: number, shown: boolean): boolean {
    const gap = now - this.lastCheck;
    this.lastCheck = now;
    if (!shown || gap > STALL_MS) {
      // The page did not run (or was not looked at): what was not heard meanwhile may still be waiting to be read.
      this.lastHeard = now;
      return false;
    }
    return now - this.lastHeard > SILENCE_MS;
  }
}

/** The seat a page tries to take back: the token of its connection, the room it was in, and when it was last there. */
export interface HeldSeat {
  token: string;
  code: string;
  /** Wall clock (ms) when the page holding the seat was last alive: the server holds it RESUME_GRACE_MS after that. */
  aliveAt: number;
  /**
   * The page holding it went away in the middle of a match (closed, or reloaded): only such a seat is offered by the
   * menu, never one a page still plays, or one held in a lobby.
   */
  left: boolean;
}

/** A seat found in storage. `otherTab`: kept by another tab (or one closed), not this one. */
export interface FoundSeat extends HeldSeat {
  otherTab: boolean;
}

const SEAT_KEY = "smash.seat";

/** A page in a room says its seat is alive this often (`saveSeat`). */
export const SEAT_ALIVE_MS = 5000;
/**
 * A seat not left and said alive within this long is a page still in its room. Long, because a page drawing its match
 * in a starved browser (software rendering, another tab compiling) can miss its beats for half a minute; a page that
 * went away without saying so (its tab crashed) is taken for one in its room this long at most.
 */
const IN_ROOM_MS = 60_000;

/** Where a seat is kept. */
export interface SeatStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * The tab's own sessionStorage (a reload and a tab the browser discarded keep it), then the browser's localStorage
 * (a tab closed and opened again, another tab): the first is this tab's seat, the second may be another's.
 */
export interface SeatStores {
  tab: SeatStorage | null;
  browser: SeatStorage | null;
}

function browserStores(): SeatStores {
  const get = (name: "sessionStorage" | "localStorage") => {
    try {
      return typeof window === "undefined" ? null : window[name];
    } catch {
      return null;
    }
  };
  return { tab: get("sessionStorage"), browser: get("localStorage") };
}

function read(storage: SeatStorage | null): HeldSeat | null {
  try {
    const raw = storage?.getItem(SEAT_KEY);
    if (!raw) return null;
    const seat = JSON.parse(raw) as Partial<HeldSeat>;
    if (typeof seat.token !== "string" || !seat.token || typeof seat.code !== "string" || typeof seat.aliveAt !== "number") return null;
    return { token: seat.token, code: seat.code, aliveAt: seat.aliveAt, left: seat.left === true };
  } catch {
    return null;
  }
}

/** Keeps the seat (or says it is still alive): called while the page is in a room, and as it unloads (`left`). */
export function saveSeat(seat: { token: string; code: string; left?: boolean }, now = Date.now(), stores = browserStores()): void {
  const json = JSON.stringify({ token: seat.token, code: seat.code, aliveAt: now, left: seat.left === true });
  for (const storage of [stores.tab, stores.browser]) {
    try {
      storage?.setItem(SEAT_KEY, json);
    } catch {
      // Storage full or refused: a reload then joins afresh.
    }
  }
}

/** A seat the server may still hold (its page was alive within RESUME_GRACE_MS), this tab's first; for room `code` only, if given. */
export function loadSeat(code: string | null = null, now = Date.now(), stores = browserStores()): FoundSeat | null {
  for (const [storage, otherTab] of [[stores.tab, false], [stores.browser, true]] as const) {
    const seat = read(storage);
    if (seat && (code === null || seat.code === code) && withinGrace(seat.aliveAt, now)) return { ...seat, otherTab };
  }
  return null;
}

/**
 * The seat is given up (left on purpose, or no longer held): neither this tab nor another offers it again. `token`:
 * only that seat (another tab may have kept its own since); all of them when not given.
 */
export function forgetSeat(token: string | null = null, stores = browserStores()): void {
  for (const storage of [stores.tab, stores.browser]) {
    try {
      if (token !== null && read(storage)?.token !== token) continue;
      storage?.removeItem(SEAT_KEY);
    } catch {
      // Nothing kept.
    }
  }
}

/**
 * Another tab of this browser is in a room now: the seat kept in localStorage is not this tab's, was not left, and was
 * said alive within IN_ROOM_MS. The menu of this tab then leaves the graphics card to that tab's match (the arena
 * warm-up waits, ADR 0054).
 */
export function roomInAnotherTab(now = Date.now(), stores = browserStores()): boolean {
  const theirs = read(stores.browser);
  if (!theirs || theirs.left || now - theirs.aliveAt > IN_ROOM_MS) return false;
  return read(stores.tab)?.token !== theirs.token;
}
