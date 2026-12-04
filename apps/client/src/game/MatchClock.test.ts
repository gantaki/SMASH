import { expect, it } from "vitest";
import { MatchClock } from "./MatchClock.ts";

it.each([15, 30, 60, 144])("runs 600 online ticks in ten seconds at %i FPS", (fps) => {
  const clock = new MatchClock(0, true);
  let ticks = 0;
  for (let frame = 1; frame <= fps * 10; frame++) {
    const result = clock.advance(frame * 1000 / fps, false, () => 1);
    ticks += result.ticks;
    expect(result.visualDt).toBeLessThanOrEqual(0.05);
  }
  expect(ticks).toBe(600);
});

it("bounds catch-up after suspending the tab and resumes without old time debt", () => {
  const clock = new MatchClock(0, true);
  expect(clock.advance(60000, false, () => 1).ticks).toBe(5);
  expect(clock.advance(60000 + 1000 / 60, false, () => 1).ticks).toBe(1);
});

it("honours the replay time scale and discards elapsed time on an offline pause", () => {
  expect(new MatchClock(0, true).advance(1000 / 15, false, () => 0.5).ticks).toBe(2);
  const offline = new MatchClock(0, false);
  expect(offline.advance(30000, true, () => 1).ticks).toBe(0);
  expect(offline.advance(30000 + 1000 / 60, false, () => 1).ticks).toBe(1);
});

it("tells the time scale the real time a slow frame took, not the clamped one", () => {
  const clock = new MatchClock(0, true);
  const seen: number[] = [];
  const result = clock.advance(800, false, (elapsed) => (seen.push(elapsed), 1));
  expect(seen).toEqual([0.8]);
  expect(result.visualDt).toBe(0.05);
  expect(new MatchClock(0, false).advance(800, true, (elapsed) => (seen.push(elapsed), 1)).ticks).toBe(0);
  expect(seen).toEqual([0.8, 0]);
});
