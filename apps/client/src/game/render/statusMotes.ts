// What a companion shows for its statuses: motes in each status's colour, at the place its row names (`mote` in
// packages/content/src/statuses.ts: feet, body or head; a status without one circles the head). A champion's model
// shows its statuses in its own way (statusLooks.ts, statusMarks.ts); a companion is too small for that, and its tag
// shows one status only, so the rest show here.

import { STATUSES, STATUS_IDS, type StatusId } from "@smash/content";
import { hasStatus, type Unit } from "@smash/sim";
import { TAU, rand, rgb, type RGB } from "./gfx.ts";
import type { Particles } from "./Particles.ts";

/** Motes a second, for each status showing this way. */
const RATE = 20;
/** The second colour of a mote, as a share of the first: it darkens as it dies. */
const FADE_TO = 0.35;
/** How far out of the body's middle the motes at the feet and round the head appear, in meters. */
const RING = 0.55;

const colors = new Map<StatusId, [RGB, RGB]>();
function colorsOf(id: StatusId): [RGB, RGB] {
  let c = colors.get(id);
  if (!c) {
    const a = rgb(STATUSES[id].color);
    c = [a, [a[0] * FADE_TO, a[1] * FADE_TO, a[2] * FADE_TO]];
    colors.set(id, c);
  }
  return c;
}

/** The statuses on the unit that show as motes right now, in the table's order: every one that is seen (a place or a rank). */
export const motesOn = (u: Unit): StatusId[] => STATUS_IDS.filter((id) => (STATUSES[id].mote !== undefined || STATUSES[id].rank > 0) && hasStatus(u, id));

/**
 * Emits this frame's motes for a living unit standing at (x, z). `height`: where its head is, in meters (a companion's
 * is about one).
 */
export function emitStatusMotes(particles: Particles, u: Unit, x: number, z: number, height: number, time: number, dt: number): void {
  for (const id of motesOn(u)) {
    if (Math.random() >= dt * RATE) continue;
    const [col, col2] = colorsOf(id);
    // A status with no place of its own circles the head.
    const where = STATUSES[id].mote ?? "head";
    if (where === "feet") {
      // Round the feet, creeping out along the floor.
      const a = Math.random() * TAU;
      particles.emit(x + Math.cos(a) * RING * 0.6, 0.15, z + Math.sin(a) * RING * 0.6, { spd: 0.7, vy: 0.5, col, col2, life: 0.6, size: 0.44, jit: 0.6 });
    } else if (where === "body") {
      // Rising off the body.
      particles.emit(x, rand(0.25, 0.7) * height, z, { spd: 0.5, vy: 1.1, col, col2, life: 0.6, size: 0.44, jit: 0.6 });
    } else {
      // Circling the head.
      const a = time * 4 + Math.random() * TAU;
      particles.emit(x + Math.cos(a) * RING, height, z + Math.sin(a) * RING, { spd: 0.2, vy: 0.35, col, col2, life: 0.6, size: 0.42 });
    }
  }
}
