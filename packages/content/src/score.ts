// The match score: a short summary shown when a match ends, to name the MVP and compare who played well
// (docs/GAME_DESIGN.md §2 "Match score"). Counted by packages/sim/src/stats.ts.

import type { StatusId } from "./statuses.ts";

export const score = {
  /** Points per damage dealt to enemy champions (what got through and what a shield took). */
  perDamage: 1,
  /** Points per protection: health healed on yourself or an ally, and damage your shields and guards took off them. */
  perProtection: 1,
  /** Points per second of control (weighted by `control` below) put on enemy champions. */
  perControlSecond: 20,
  /** Points per kill (the last enemy champion to have hurt the one who died). */
  perKill: 50,
  /**
   * How much a second of each control status counts. Hard control (nothing can be done) is a full second; control
   * that leaves some actions open counts for less. A status with a fraction (a slow) counts its weight times its
   * strength at that moment: a 50% slow is 0.3 a second. Under two at once, only the strongest counts. Every status of
   * category "control" has a weight (content.test.ts).
   */
  control: {
    stun: 1,
    sleep: 1,
    fear: 1,
    silence: 1,
    root: 0.6,
    // A root that also carries every shove further; counted by its strength (50%), as a slow is.
    adrift: 1,
    ground: 0.6,
    disarm: 0.6,
    slow: 0.6,
    lure: 1,
    puppet: 1,
    // A rope holds nothing until its end, where it snaps into a root (counted as a root): little on its own.
    tied: 0.2,
    // A stun with a shield on the victim: nothing can be done under it for as long as it holds.
    bubble: 1,
    // No abilities and no basic attack, but it walks: a silence and a disarm at once.
    frog: 1,
    // A stun that damage cuts short.
    net: 1,
  } satisfies Partial<Record<StatusId, number>> as Partial<Record<StatusId, number>>,
};
