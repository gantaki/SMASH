import { createTickClock } from "@smash/sim";

/**
 * How far an online sim catches up at once after the page was held up (a long frame, a busy main thread), in ticks:
 * half a second. Time beyond it is dropped rather than run in one burst that would hold the page up again.
 */
export const ONLINE_CATCH_UP_TICKS = 30;
/** The longest frame the picture moves by: a longer one is drawn as this, so a hitch is not a jump. */
const MAX_VISUAL_DT = 0.05;

/**
 * Two clocks: the sim's, advanced by the frames and, online, by a ticker of its own between them (simTicker.ts), and the
 * picture's, advanced once a frame. Online the sim runs on real time; offline it follows the clamped frame (a hitch
 * slows the match instead of skipping it). `scaleFor` is told the real time that passed, unclamped: what runs on real
 * time (the death slow motion) must not last longer because the frames are slow.
 */
export class MatchClock {
  private readonly fixed;
  private lastSimMs: number;
  private lastFrameMs: number;

  constructor(nowMs: number, private readonly online: boolean) {
    this.fixed = createTickClock(online ? ONLINE_CATCH_UP_TICKS : undefined);
    this.lastSimMs = this.lastFrameMs = nowMs;
  }

  advanceSim(nowMs: number, paused: boolean, scaleFor: (elapsed: number) => number) {
    const elapsed = paused ? 0 : Math.max(0, (nowMs - this.lastSimMs) / 1000);
    this.lastSimMs = Math.max(this.lastSimMs, nowMs);
    const scale = scaleFor(elapsed);
    const ticks = this.fixed.advance((this.online ? elapsed : Math.min(MAX_VISUAL_DT, elapsed)) * scale);
    return { elapsed, scale, ticks };
  }

  advanceFrame(nowMs: number, paused: boolean) {
    const elapsed = paused ? 0 : Math.max(0, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = Math.max(this.lastFrameMs, nowMs);
    return { elapsed, visualDt: Math.min(MAX_VISUAL_DT, elapsed) };
  }

  /** How far into the next tick the sim is: the picture draws that far between the last two states. */
  get alpha(): number {
    return this.fixed.alpha;
  }

  /** Ticks of time dropped so far (ONLINE_CATCH_UP_TICKS). */
  get dropped(): number {
    return this.fixed.dropped;
  }
}
