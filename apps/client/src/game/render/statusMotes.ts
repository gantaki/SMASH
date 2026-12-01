// What the model shows for a status that has no drawing of its own: motes in the status's colour, at the place its
// row names (`mote` in packages/content/src/statuses.ts: feet, body or head).
//
// There is one slot for a tag over the health bar (statusTags.ts), so a status that another can take the slot from has
// to show on the model too. The ones drawn by hand are listed in DRAWN; every other status brings a `mote` from
// content, and so shows up without a line here. statusMotes.test.ts holds every status to one or the other.

import { STATUSES, STATUS_IDS, type StatusId } from "@smash/content";
import { hasStatus, type Unit } from "@smash/sim";
import { TAU, rand, rgb, type RGB } from "./gfx.ts";
import type { Particles } from "./Particles.ts";

/**
 * Statuses the model draws in its own way (Units.ts, Overlay.ts): stars for a stun, motes at the feet for a slow,
 * flames, moon motes, quills standing out of the body, a white stretch on the health bar and a bubble for a shield,
 * the glow of an empowered strike, a bubble for an immunity, a guard or a counter, the steam of a veil, a champion
 * lifted off the ground, a bristling back with its arc on the floor.
 */
export const DRAWN: readonly StatusId[] = ["stun", "slow", "burn", "light", "quills", "shield", "empowered", "invulnerable", "guard", "counter", "veil", "hover", "bristle"];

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

/**
 * The statuses on the unit that show as motes right now, in the table's order. `all`: for a model with no drawings of
 * its own (a companion), the statuses of DRAWN show this way too, wherever they have something to show (a rank).
 */
export const motesOn = (u: Unit, all = false): StatusId[] =>
  STATUS_IDS.filter((id) => (STATUSES[id].mote !== undefined || (all && STATUSES[id].rank > 0)) && hasStatus(u, id));

/**
 * Emits this frame's motes for a living unit standing at (x, z). `height`: where its head is, in meters (a champion's
 * is about two, a companion's about one). `all`: see motesOn.
 */
export function emitStatusMotes(particles: Particles, u: Unit, x: number, z: number, height: number, time: number, dt: number, all = false): void {
  for (const id of motesOn(u, all)) {
    if (Math.random() >= dt * RATE) continue;
    const [col, col2] = colorsOf(id);
    // A status drawn by hand on a champion has no place of its own: on a model without drawings it circles the head.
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
