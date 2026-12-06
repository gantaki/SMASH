import { describe, expect, it } from "vitest";
import { runningTimeout, type RunningTimeoutClock } from "./runningTimeout.ts";

/** A clock moved by hand: `advance` runs the interval's ticks; `stall` moves time with no tick, a busy thread. */
function manualClock() {
  let t = 0;
  let tick: { fn: () => void; ms: number; next: number } | null = null;
  const clock: RunningTimeoutClock = {
    now: () => t,
    setInterval: (fn, ms) => {
      tick = { fn, ms, next: t + ms };
      return 1;
    },
    clearInterval: () => {
      tick = null;
    },
  };
  return {
    clock,
    advance(ms: number) {
      const end = t + ms;
      while (tick && tick.next <= end) {
        t = tick.next;
        tick.next += tick.ms;
        tick.fn();
      }
      t = end;
    },
    stall(ms: number) {
      t += ms;
      // The ticks that came due while the thread was busy run as one when it frees.
      if (tick && tick.next <= t) {
        tick.next = t + tick.ms;
        tick.fn();
      }
    },
  };
}

describe("runningTimeout", () => {
  it("times out after the given time of a page that runs", () => {
    const c = manualClock();
    let fired = 0;
    runningTimeout(8000, () => fired++, { clock: c.clock });
    c.advance(7900);
    expect(fired).toBe(0);
    c.advance(200);
    expect(fired).toBe(1);
    c.advance(10_000);
    expect(fired).toBe(1);
  });

  it("does not count a stall of the main thread", () => {
    const c = manualClock();
    let fired = 0;
    runningTimeout(8000, () => fired++, { clock: c.clock });
    c.advance(1000);
    c.stall(15_000);
    expect(fired).toBe(0);
    c.advance(6000);
    expect(fired).toBe(0);
    c.advance(1000);
    expect(fired).toBe(1);
  });

  it("is cancelled", () => {
    const c = manualClock();
    let fired = 0;
    const cancel = runningTimeout(8000, () => fired++, { clock: c.clock });
    c.advance(4000);
    cancel();
    c.advance(10_000);
    expect(fired).toBe(0);
  });
});
