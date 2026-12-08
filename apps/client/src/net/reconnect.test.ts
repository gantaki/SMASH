import { describe, expect, it } from "vitest";
import { RESUME_GRACE_MS } from "@smash/protocol";
import {
  SEAT_ALIVE_MS,
  SILENCE_MS,
  SilenceWatch,
  forgetSeat,
  loadSeat,
  reconnectDelay,
  roomInAnotherTab,
  saveSeat,
  withinGrace,
  type SeatStorage,
} from "./reconnect.ts";

function memoryStorage(): SeatStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

describe("reconnecting to the game server", () => {
  it("tries at once, then backs off to a few seconds", () => {
    expect(reconnectDelay(0)).toBe(0);
    expect(reconnectDelay(1)).toBeGreaterThan(0);
    expect(reconnectDelay(50)).toBe(reconnectDelay(4));
    expect(reconnectDelay(50)).toBeLessThanOrEqual(3000);
  });

  it("tries only while the server holds the seat", () => {
    expect(withinGrace(1000, 1000 + RESUME_GRACE_MS - 1)).toBe(true);
    expect(withinGrace(1000, 1000 + RESUME_GRACE_MS)).toBe(false);
  });

  it("calls a connection dead after a silence of running, shown time only", () => {
    const watch = new SilenceWatch(0);
    let t = 0;
    const run = (ms: number, shown = true) => {
      let dead = false;
      for (const end = t + ms; t < end; ) {
        t += 1000;
        dead ||= watch.check(t, shown);
      }
      return dead;
    };
    expect(run(SILENCE_MS - 1000)).toBe(false);
    watch.heard(t);
    expect(run(SILENCE_MS)).toBe(false);
    expect(run(2000)).toBe(true);
    // Hidden, nothing is judged; a page that stalled for a minute is not dead for it either.
    const hidden = new SilenceWatch(0);
    t = 0;
    for (let i = 1; i <= 30; i++) expect(hidden.check(i * 1000, false)).toBe(false);
    const stalled = new SilenceWatch(0);
    expect(stalled.check(60_000, true)).toBe(false);
    expect(stalled.check(61_000, true)).toBe(false);
  });

  it("keeps the seat for this tab first, then for the browser, while the server may still hold it", () => {
    const stores = { tab: memoryStorage(), browser: memoryStorage() };
    const now = 1_000_000;
    expect(loadSeat("ABCD", now, stores)).toBeNull();
    saveSeat({ token: "t0k", code: "ABCD" }, now, stores);
    expect(loadSeat("ABCD", now + 1000, stores)).toEqual({ token: "t0k", code: "ABCD", aliveAt: now, left: false, otherTab: false });
    expect(loadSeat(null, now + 1000, stores)?.code).toBe("ABCD");
    expect(loadSeat("WXYZ", now, stores)).toBeNull();
    expect(loadSeat("ABCD", now + RESUME_GRACE_MS, stores)).toBeNull();
    // A new tab (no sessionStorage of its own) finds the browser's copy, marked as another tab's.
    const fresh = { tab: memoryStorage(), browser: stores.browser };
    expect(loadSeat("ABCD", now, fresh)?.otherTab).toBe(true);
    // Only a page that went away mid-match says so: the menu offers no seat a page still plays.
    expect(loadSeat("ABCD", now, fresh)?.left).toBe(false);
    saveSeat({ token: "t0k", code: "ABCD", left: true }, now, stores);
    expect(loadSeat("ABCD", now, fresh)?.left).toBe(true);
    // Another tab's seat is not forgotten with this one's.
    forgetSeat("other", stores);
    expect(loadSeat("ABCD", now, stores)).not.toBeNull();
    forgetSeat("t0k", stores);
    expect(loadSeat("ABCD", now, stores)).toBeNull();
    stores.tab.setItem("smash.seat", "{broken");
    expect(loadSeat("ABCD", now, stores)).toBeNull();
  });

  it("tells a tab that another tab of the browser is in a room, while that tab says so", () => {
    const playing = { tab: memoryStorage(), browser: memoryStorage() };
    const menu = { tab: memoryStorage(), browser: playing.browser };
    const now = 1_000_000;
    expect(roomInAnotherTab(now, menu)).toBe(false);
    saveSeat({ token: "t0k", code: "ABCD" }, now, playing);
    expect(roomInAnotherTab(now + SEAT_ALIVE_MS, menu)).toBe(true);
    // The tab in the room is not told about itself.
    expect(roomInAnotherTab(now, playing)).toBe(false);
    // A tab starved for half a minute is still in its room; one silent for over a minute is not.
    expect(roomInAnotherTab(now + 30_000, menu)).toBe(true);
    expect(roomInAnotherTab(now + 61_000, menu)).toBe(false);
    // A tab that went away mid-match plays nothing any more.
    saveSeat({ token: "t0k", code: "ABCD", left: true }, now, playing);
    expect(roomInAnotherTab(now, menu)).toBe(false);
    saveSeat({ token: "t0k", code: "ABCD" }, now, playing);
    forgetSeat("t0k", playing);
    expect(roomInAnotherTab(now, menu)).toBe(false);
  });
});
