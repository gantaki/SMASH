// How a champion shows its statuses besides the tag over its health bar (statusTags.ts shows one). Presentation only,
// pure: what is drawn where is decided here, statusMarks.ts draws it. Nothing is drawn on the model itself: no status
// changes its materials.
//
// Every status has a place (`mote` in packages/content/src/statuses.ts) and a look there:
//
// - at the feet, a mark on the floor (frost for a slow, vines for a root, cracks for a ground);
// - at the head, signs round it: stars circling a stun, Zs rising off a sleep, and nothing else (a sign for every
//   status at the head was noise; the tag over the bar says the rest);
// - on the body, embers rising off it (a burn), or drops falling off it (a bleed).
//
// One status shows in each place: the one of highest rank, the table's order between equals (as the tag chooses). A
// protection (an immunity, a parry, a shield, a bubble closed on it) is a shell round the body instead, a guard four
// shields circling it; a net is a shell too, drawn as cords. A stun or a sleep all but stops the model's animation.
//
// A status drawn in its own way (quills standing out of the body, the glow of an empowered strike, a candle over the
// head...) is listed in BY_HAND; one the tag alone shows, in TAG_ONLY. statusLooks.test.ts holds every status to
// exactly one of the three, and each look to its place. Colours are always the status's own (`color`).

import { STATUSES, STATUS_IDS, type StatusId } from "@smash/content";
import { hasStatus, statusStrength, type Unit } from "@smash/sim";

/** The mark on the floor under the feet. */
export type FloorKind = "frost" | "vines" | "swirl" | "cracks" | "streaks" | "ring" | "flight" | "mute" | "cross";
/** A sign round the head. */
export type Glyph = "star" | "z";
/** Round the body: a shell of plain light, shields circling it (a guard), or a net thrown over it. */
export type ShellKind = "plain" | "shields" | "net";
export type Place = "feet" | "body" | "head";

export interface StatusLook {
  /** At the feet: its mark on the floor. */
  floor?: FloorKind;
  /** At the head: the sign, and how many show. */
  glyph?: Glyph;
  glyphs?: number;
  /** On the body: embers rising off it. */
  embers?: boolean;
  /** On the body: drops falling off it, in the status's colour (a bleed). */
  drops?: boolean;
  /** The mark is as strong as the status (a fading slow's frost melts away with it). */
  byStrength?: boolean;
  /** A shell round the body instead of a place. */
  shell?: ShellKind;
  /** The model's animation all but stops (rank 4 only). */
  freeze?: boolean;
}

export const LOOKS: Partial<Record<StatusId, StatusLook>> = {
  stun: { glyph: "star", glyphs: 3, freeze: true },
  root: { floor: "vines" },
  fear: { floor: "flight" },
  silence: { floor: "mute" },
  disarm: { floor: "cross" },
  slow: { floor: "frost", byStrength: true },
  adrift: { floor: "swirl" },
  ground: { floor: "cracks" },
  sleep: { glyph: "z", glyphs: 2, freeze: true },
  burn: { embers: true },
  haste: { floor: "streaks" },
  shield: { shell: "plain" },
  unstoppable: { floor: "ring" },
  invulnerable: { shell: "plain" },
  guard: { shell: "shields" },
  counter: { shell: "plain" },
  bubble: { shell: "plain" },
  // A marked quarry: a ring at its feet in the mark's colour, seen by everyone who could shoot at it.
  prey: { floor: "ring" },
  // Magnetised for Ferro's discs: a ring at its feet in the status's colour, a target for whoever watches them turn.
  magnet: { floor: "ring" },
  // Drops of blood falling off a bleeding body.
  bleed: { drops: true },
  // An open wound drips as a bleed does, in its own colour.
  wound: { drops: true },
  // A pact: a thin shell of blood round whoever wears it.
  pact: { shell: "plain" },
  // Caught: a net over the whole body, and the model all but still under it.
  net: { shell: "net", freeze: true },
};

/**
 * Statuses the model draws in its own way (Units.ts): quills standing out of the body, the glow of an empowered strike,
 * the steam of a veil, a champion lifted off the ground (a float, a perch), a bristling back, a raised shield (its arc,
 * Fx.ts, and the plates of the kit that raises it), the candle of a doom; and
 * those drawn in their place by the kit that puts them on: a frog (Senba's module, vfx/fold/Frog.ts), the wire of a
 * lasso to its holder (Tala's, vfx/tally/Lasso.ts).
 */
export const BY_HAND: readonly StatusId[] = ["quills", "empowered", "veil", "hover", "bristle", "block", "doom", "perch", "frog", "tied", "maul"];

/**
 * Statuses the tag over the health bar alone shows: the rest of what lives at the head. A sign for each read as a row
 * of icons round every head in a fight; the owner had them all taken off but the stun's stars and the sleep's Zs.
 */
export const TAG_ONLY: readonly StatusId[] = [
  "revealed", "light", "blind", "weaken", "regen", "surge", "reload", "lure", "puppet", "jinx", "tempo", "lento", "frenzy",
];

/** Signs round the head at most, for the sprites made ahead. */
export const MAX_GLYPHS = Math.max(...Object.values(LOOKS).map((l) => l?.glyphs ?? 0));

export const PLACES: readonly Place[] = ["feet", "body", "head"];

/** The place a status shows in (a shell is none of them). */
export function placeOf(id: StatusId): Place | undefined {
  // Reserve the head for stun and sleep. Other control silhouettes share the existing floor mesh.
  if (LOOKS[id]?.floor) return "feet";
  return LOOKS[id]?.shell ? undefined : STATUSES[id].mote;
}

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
    const place = placeOf(id);
    if (place && !out[place]) out[place] = id;
  }
  return out;
}

/** How many signs a status at the head shows now. */
export const glyphCount = (id: StatusId): number => (LOOKS[id]?.glyph ? (LOOKS[id]?.glyphs ?? 1) : 0);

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
