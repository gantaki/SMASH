// How a champion shows its statuses besides the tag over its health bar (statusTags.ts shows one). Presentation only,
// pure: what is drawn where is decided here, statusMarks.ts draws it. Nothing is drawn on the model itself: no status
// changes its materials.
//
// Every status has a place (`mote` in packages/content/src/statuses.ts) and a look there:
//
// - at the feet, a mark on the floor (frost for a slow, vines for a root, cracks for a ground);
// - at the head, signs circling round it (stars for a stun, Zs rising for a sleep);
// - on the body, embers rising off it (a burn).
//
// One status shows in each place: the one of highest rank, the table's order between equals (as the tag chooses). A
// protection (an immunity, a guard, a parry, a shield, a bubble closed on it) is a shell round the body instead. A
// stun or a sleep all but stops the model's animation.
//
// A status drawn in its own way (quills standing out of the body, the glow of an empowered strike, a candle over the
// head...) is listed in BY_HAND. statusLooks.test.ts holds every status to a look or to BY_HAND, and each look to its
// place. Colours are always the status's own (`color`).

import { STATUSES, STATUS_IDS, type StatusId } from "@smash/content";
import { hasStatus, statusOf, statusStrength, type Unit } from "@smash/sim";

/** The mark on the floor under the feet. */
export type FloorKind = "frost" | "vines" | "swirl" | "cracks" | "streaks" | "ring";
/** A sign round the head. */
export type Glyph =
  | "star"
  | "z"
  | "drop"
  | "heart"
  | "eye"
  | "moon"
  | "spark"
  | "ban"
  | "blind"
  | "spiral"
  | "claw"
  | "down"
  | "cross"
  | "plus"
  | "hourglass";
/** A shell round the body: plain light, or cells (a guard). */
export type ShellKind = "plain" | "hex";
export type Place = "feet" | "body" | "head";

export interface StatusLook {
  /** At the feet: its mark on the floor. */
  floor?: FloorKind;
  /** At the head: the sign, and how many show (the stacks of a status that has them, at most MAX_GLYPHS). */
  glyph?: Glyph;
  glyphs?: number;
  /** On the body: embers rising off it. */
  embers?: boolean;
  /** The mark is as strong as the status (a fading slow's frost melts away with it). */
  byStrength?: boolean;
  /** A shell round the body instead of a place. */
  shell?: ShellKind;
  /** The model's animation all but stops (rank 4 only). */
  freeze?: boolean;
}

/** Signs round the head at most (a status counted in stacks shows one a stack). */
export const MAX_GLYPHS = 5;

export const LOOKS: Partial<Record<StatusId, StatusLook>> = {
  stun: { glyph: "star", glyphs: 3, freeze: true },
  root: { floor: "vines" },
  silence: { glyph: "ban", glyphs: 1 },
  disarm: { glyph: "cross", glyphs: 1 },
  slow: { floor: "frost", byStrength: true },
  adrift: { floor: "swirl" },
  ground: { floor: "cracks" },
  sleep: { glyph: "z", glyphs: 2, freeze: true },
  fear: { glyph: "drop", glyphs: 3 },
  burn: { embers: true },
  revealed: { glyph: "eye", glyphs: 1 },
  // One moon a stack.
  light: { glyph: "moon" },
  blind: { glyph: "blind", glyphs: 1 },
  weaken: { glyph: "down", glyphs: 1 },
  haste: { floor: "streaks" },
  regen: { glyph: "plus", glyphs: 2 },
  shield: { shell: "plain" },
  unstoppable: { floor: "ring" },
  invulnerable: { shell: "plain" },
  guard: { shell: "hex" },
  counter: { shell: "plain" },
  // The drum being filled: a wait, like the slower clock of a lento, in its own colour.
  reload: { glyph: "hourglass", glyphs: 1 },
  lure: { glyph: "heart", glyphs: 2 },
  bubble: { shell: "plain" },
  jinx: { glyph: "spiral", glyphs: 1 },
  // No button but the basic attack: no attack at all, like a disarm, in its own colour.
  frog: { glyph: "cross", glyphs: 1 },
  tempo: { glyph: "spark", glyphs: 2 },
  lento: { glyph: "hourglass", glyphs: 1 },
  frenzy: { glyph: "claw", glyphs: 1 },
};

/**
 * Statuses the model draws in its own way (Units.ts): quills standing out of the body, the glow of an empowered strike,
 * the steam of a veil, a champion lifted off the ground (a float, a perch), a bristling back, the candle of a doom.
 */
export const BY_HAND: readonly StatusId[] = ["quills", "empowered", "veil", "hover", "bristle", "doom", "perch"];

export const PLACES: readonly Place[] = ["feet", "body", "head"];

/** The place a status shows in (a shell is none of them). */
export const placeOf = (id: StatusId): Place | undefined => (LOOKS[id]?.shell ? undefined : STATUSES[id].mote);

/** Which status takes a place first: highest rank, then the table's order (the tag's own rule, statusTags.ts). */
const ORDER = [...STATUS_IDS].sort((a, b) => STATUSES[b].rank - STATUSES[a].rank || STATUS_IDS.indexOf(a) - STATUS_IDS.indexOf(b));

/** What a champion shows now: the status in each place, and the one with a shell. */
export interface Shown {
  feet?: StatusId;
  body?: StatusId;
  head?: StatusId;
  shell?: StatusId;
}

/**
 * The statuses a champion shows, by place. `shellOk`: whether a status may have its shell drawn (a shield the kit
 * draws in its own effect gets none).
 */
export function shownOn(u: Unit, shellOk: (id: StatusId) => boolean = () => true): Shown {
  const out: Shown = {};
  for (const id of ORDER) {
    const look = LOOKS[id];
    // A held-off status (a slow under a haste) is not on, for this as for everything (status.ts statusOf).
    if (!look || !hasStatus(u, id)) continue;
    if (look.shell) {
      // A shield is on while it still has something to take.
      if (!out.shell && shellOk(id) && (id !== "shield" || statusStrength(u, id) > 0)) out.shell = id;
      continue;
    }
    const place = STATUSES[id].mote;
    if (place && !out[place]) out[place] = id;
  }
  return out;
}

/** How many signs a status at the head shows now. */
export function glyphCount(u: Unit, id: StatusId): number {
  const look = LOOKS[id];
  if (!look?.glyph) return 0;
  const n = look.glyphs ?? Math.round(statusOf(u, id)?.amount ?? 0);
  return Math.max(1, Math.min(MAX_GLYPHS, n));
}

/**
 * How strong a status's mark is drawn, 0..1: all of it, or, for a look that goes by strength (a slow), as far as the
 * status is strong (a fading slow's frost melts away with it, never quite to nothing).
 */
export function markStrength(u: Unit, id: StatusId): number {
  const look = LOOKS[id];
  if (!look?.byStrength) return 1;
  return 0.3 + 0.7 * Math.min(1, statusStrength(u, id) / FULL_STRENGTH);
}
/** The strength of a status (a fraction) at which its mark is drawn whole. */
const FULL_STRENGTH = 0.7;

/** Whether a status all but stops the model's animation. */
export const freezes = (id: StatusId | undefined): boolean => !!id && !!LOOKS[id]?.freeze;
