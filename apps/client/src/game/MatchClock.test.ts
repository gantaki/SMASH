import { expect, it } from "vitest";
import { MatchClock, ONLINE_CATCH_UP_TICKS } from "./MatchClock.ts";

const one = () => 1;

it.each([5, 15, 30, 60, 144])("runs 600 online ticks in ten seconds at %i FPS", (fps) => {
  const clock = new MatchClock(0, true);
  let ticks = 0;
  for (let frame = 1; frame <= fps * 10; frame++) {
    const now = (frame * 1000) / fps;
    ticks += clock.advanceSim(now, false, one).ticks;
    expect(clock.advanceFrame(now, false).visualDt).toBeLessThanOrEqual(0.05);
  }
  // At 5 FPS a frame is 12 ticks: the online sim keeps real time, it does not slow the match for the other player.
  expect(ticks).toBe(600);
});

it("keeps running online on the ticker alone, with no frames (a hidden tab)", () => {
  const clock = new MatchClock(0, true);
  let ticks = 0;
  for (let beat = 1; beat <= 1200; beat++) ticks += clock.advanceSim((beat * 1000) / 120, false, one).ticks;
  expect(ticks).toBe(600);
});

it("runs each tick once when the frames and the ticker both advance the sim", () => {
  const clock = new MatchClock(0, true);
  let ticks = 0;
  for (let ms = 1; ms <= 10_000; ms++) {
    if (ms % 8 === 0) ticks += clock.advanceSim(ms, false, one).ticks;
    if (ms % 17 === 0) ticks += clock.advanceSim(ms - 3, false, one).ticks; // a frame's time stamp can lag behind
  }
  expect(ticks).toBe(600);
});

it("bounds catch-up after the page was held up and resumes without old time debt", () => {
  const clock = new MatchClock(0, true);
  expect(clock.advanceSim(60000, false, one).ticks).toBe(ONLINE_CATCH_UP_TICKS);
  expect(clock.dropped).toBeGreaterThan(3000);
  expect(clock.advanceSim(60000 + 1000 / 60, false, one).ticks).toBe(1);
});

it("honours the time scale, follows the clamped frame offline and discards time on an offline pause", () => {
  expect(new MatchClock(0, true).advanceSim(1000 / 15, false, () => 0.5).ticks).toBe(2);
  expect(new MatchClock(0, false).advanceSim(800, false, one).ticks).toBe(3);
  const offline = new MatchClock(0, false);
  expect(offline.advanceSim(30000, true, one).ticks).toBe(0);
  expect(offline.advanceSim(30000 + 1000 / 60, false, one).ticks).toBe(1);
});

it("tells the time scale the real time that passed, not the clamped frame", () => {
  const clock = new MatchClock(0, true);
  const seen: number[] = [];
  clock.advanceSim(800, false, (elapsed) => (seen.push(elapsed), 1));
  expect(seen).toEqual([0.8]);
  expect(clock.advanceFrame(800, false).visualDt).toBe(0.05);
  expect(new MatchClock(0, false).advanceSim(800, true, (elapsed) => (seen.push(elapsed), 1)).ticks).toBe(0);
  expect(seen).toEqual([0.8, 0]);
});
