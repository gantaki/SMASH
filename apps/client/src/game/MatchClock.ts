import { createTickClock } from "@smash/sim";

/** Rendering can smooth over a long frame. Online ticks use elapsed time up to the fixed clock's catch-up limit. */
export class MatchClock {
  private readonly fixed = createTickClock();

  constructor(private lastMs: number, private readonly online: boolean) {}

  advance(nowMs: number, paused: boolean, scaleForFrame: (visualDt: number) => number) {
    const elapsed = paused ? 0 : Math.max(0, (nowMs - this.lastMs) / 1000);
    this.lastMs = nowMs;
    const visualDt = Math.min(0.05, elapsed);
    const scale = scaleForFrame(visualDt);
    const ticks = this.fixed.advance((this.online ? elapsed : visualDt) * scale);
    return { elapsed, visualDt, scale, ticks, alpha: this.fixed.alpha };
  }
}
