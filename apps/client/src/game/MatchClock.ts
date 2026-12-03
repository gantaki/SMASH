import { createTickClock } from "@smash/sim";

/**
 * Rendering can smooth over a long frame. Online ticks use elapsed time up to the fixed clock's catch-up limit.
 * `scaleForFrame` is told the real time the frame took, unclamped: what runs on real time (the death slow motion)
 * must not last longer because the frames are slow.
 */
export class MatchClock {
  private readonly fixed = createTickClock();

  constructor(private lastMs: number, private readonly online: boolean) {}

  advance(nowMs: number, paused: boolean, scaleForFrame: (elapsed: number) => number) {
    const elapsed = paused ? 0 : Math.max(0, (nowMs - this.lastMs) / 1000);
    this.lastMs = nowMs;
    const visualDt = Math.min(0.05, elapsed);
    const scale = scaleForFrame(elapsed);
    const ticks = this.fixed.advance((this.online ? elapsed : visualDt) * scale);
    return { elapsed, visualDt, scale, ticks, alpha: this.fixed.alpha };
  }
}
