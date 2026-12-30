// How high a champion is drawn over a leap: the sim's leap is a straight line on the floor. Presentation only.
import type { Ability } from "@smash/content";

/** The top of a leap's arc (m). */
const ARC = 2;
/** A flight to an ally (LeapAbility.toAlly): how high it goes, and the share of its time it is on its way up. */
const FLIGHT = 6;
const RISE = 0.5;

/** The height (m) `k` (0..1) of the way through `a`'s leap: an arc; a flight shoots up, hangs a moment and falls hard. */
export function leapHeight(k: number, a?: Ability): number {
  if (a?.kind !== "leap" || !a.toAlly) return Math.sin(k * Math.PI) * ARC;
  const up = Math.min(1, k / RISE);
  const down = Math.max(0, (k - RISE) / (1 - RISE));
  return FLIGHT * (1 - (1 - up) ** 2.5) * (1 - down ** 2.5);
}
