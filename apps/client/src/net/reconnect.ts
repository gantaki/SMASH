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

/** The seat a page loaded again tries to take back: the token of its connection, and the room it was in. */
export interface HeldSeat {
  token: string;
  code: string;
}

const SEAT_KEY = "smash.seat";

/** Where the seat is kept: the tab's sessionStorage, which a reload and a tab the browser discarded keep. */
export interface SeatStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserStorage(): SeatStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function saveSeat(seat: HeldSeat, storage = browserStorage()): void {
  try {
    storage?.setItem(SEAT_KEY, JSON.stringify(seat));
  } catch {
    // Storage full or refused: a reload then joins afresh.
  }
}

/** The seat kept for room `code`, if any. */
export function loadSeat(code: string, storage = browserStorage()): HeldSeat | null {
  try {
    const raw = storage?.getItem(SEAT_KEY);
    if (!raw) return null;
    const seat = JSON.parse(raw) as Partial<HeldSeat>;
    return typeof seat.token === "string" && seat.token && seat.code === code ? { token: seat.token, code } : null;
  } catch {
    return null;
  }
}

export function forgetSeat(storage = browserStorage()): void {
  try {
    storage?.removeItem(SEAT_KEY);
  } catch {
    // Nothing kept.
  }
}
