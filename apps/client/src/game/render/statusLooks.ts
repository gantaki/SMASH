// How a champion's model shows its statuses (the tag over the health bar shows one, statusTags.ts; the model shows the
// rest). Presentation only, pure: what is drawn where is decided here, statusBody.ts draws it.
//
// Every status has a place on the body (`mote` in packages/content/src/statuses.ts: feet, body or head) and a look
// there: a band of the body turned to a material (frost, vines, char...) running up from the feet, across the chest or
// down from the head, with a mark on the floor for some at the feet, or signs circling over the head. One status shows
// in each place: the one of highest rank, the table's order between equals (as the tag chooses). On top of the places,
// two layers of their own:
//
// - a rim round the whole model, only for a status of rank 4 (the unit can do nothing: stun, sleep, fear, lure,
//   bubble), with the body paled and its animation all but stopped where the status holds it still;
// - a shell round the body for a protection (an immunity, a guard, a parry, a shield, a bubble closed on it).
//
// A status drawn in its own way (quills standing out of the body, the glow of an empowered strike, a candle over the
// head...) is listed in BY_HAND. statusLooks.test.ts holds every status to a look or to BY_HAND, and each look to its
// place. Colours are always the status's own (`color`).

import { STATUSES, STATUS_IDS, type StatusId } from "@smash/content";
import { hasStatus, statusOf, statusStrength, type Unit } from "@smash/sim";

/** What a band of the body turns into (statusBody.ts draws each). */
export type BandKind = "frost" | "vines" | "char" | "stone" | "ink" | "fog" | "drain" | "streams" | "glow" | "steel";
/** The mark on the floor under the feet. */
export type FloorKind = "frost" | "vines" | "swirl" | "cracks" | "streaks" | "ring";
/** A sign over the head. */
export type Glyph = "star" | "z" | "drop" | "heart" | "eye" | "moon" | "spark";
/** A shell round the body: plain light, or cells (a guard). */
export type ShellKind = "plain" | "hex";
export type Place = "feet" | "body" | "head";

export interface StatusLook {
  /** A band of the body in the status's place. */
  band?: BandKind;
  /** At the feet: how far up the body the band reaches at full strength (a share of the model's height). */
  reach?: number;
  /** At the feet: its mark on the floor. */
  floor?: FloorKind;
  /** Over the head: the sign, and how many circle (the stacks of a status that has them, at most MAX_GLYPHS). */
  glyph?: Glyph;
  glyphs?: number;
  /** The band reaches as far as the status is strong (a fading slow melts away with it). */
  byStrength?: boolean;
  /** Embers rising off the body. */
  embers?: boolean;
  /** A shell round the body instead of a place. */
  shell?: ShellKind;
  /** Rank 4: how much the body is paled and darkened under the rim, and whether its animation all but stops. */
  pale?: number;
  dim?: number;
  freeze?: boolean;
}

/** Signs over the head at most (a status counted in stacks shows one a stack). */
export const MAX_GLYPHS = 5;

export const LOOKS: Partial<Record<StatusId, StatusLook>> = {
  stun: { glyph: "star", glyphs: 3, pale: 0.25, freeze: true },
  root: { band: "vines", reach: 0.36, floor: "vines" },
  silence: { band: "ink" },
  disarm: { band: "steel" },
  slow: { band: "frost", reach: 0.42, floor: "frost", byStrength: true },
  adrift: { band: "glow", reach: 0.3, floor: "swirl" },
  ground: { band: "stone", reach: 0.2, floor: "cracks" },
  sleep: { glyph: "z", glyphs: 2, pale: 0.4, dim: 0.25, freeze: true },
  fear: { glyph: "drop", glyphs: 3, pale: 0.3 },
  burn: { band: "char", embers: true },
  revealed: { glyph: "eye", glyphs: 1 },
  // One moon a stack.
  light: { glyph: "moon" },
  blind: { band: "fog" },
  weaken: { band: "drain" },
  haste: { band: "glow", reach: 0.22, floor: "streaks" },
  regen: { band: "streams" },
  shield: { shell: "plain" },
  unstoppable: { band: "glow", reach: 0.32, floor: "ring" },
  invulnerable: { shell: "plain" },
  guard: { shell: "hex" },
  counter: { shell: "plain" },
  // The drum being filled: the weapon arm can do nothing, like a disarm, in the brass of its colour.
  reload: { band: "steel" },
  lure: { glyph: "heart", glyphs: 2, pale: 0.3 },
  bubble: { shell: "plain", pale: 0.2 },
  // A trap on the bearer's own buttons, like a silence and a frenzy: ink running down from the head, in its colour.
  jinx: { band: "ink" },
  perch: { band: "glow", reach: 0.2 },
  frog: { band: "steel" },
  tempo: { glyph: "spark", glyphs: 2 },
  lento: { band: "stone" },
  frenzy: { band: "ink" },
};

/**
 * Statuses the model draws in its own way (Units.ts): quills standing out of the body, the glow of an empowered strike,
 * the steam of a veil, a champion lifted off the ground, a bristling back, the candle of a doom over the head.
 */
export const BY_HAND: readonly StatusId[] = ["quills", "empowered", "veil", "hover", "bristle", "doom"];

export const PLACES: readonly Place[] = ["feet", "body", "head"];

/** The place a status shows in (a shell is none of them). */
export const placeOf = (id: StatusId): Place | undefined => (LOOKS[id]?.shell ? undefined : STATUSES[id].mote);

/** Which status takes a place first: highest rank, then the table's order (the tag's own rule, statusTags.ts). */
const ORDER = [...STATUS_IDS].sort((a, b) => STATUSES[b].rank - STATUSES[a].rank || STATUS_IDS.indexOf(a) - STATUS_IDS.indexOf(b));

/** What the model shows now: the status in each place, the one with a rim (rank 4), the one with a shell. */
export interface Shown {
  feet?: StatusId;
  body?: StatusId;
  head?: StatusId;
  rim?: StatusId;
  shell?: StatusId;
}

/**
 * The statuses a champion's model shows, by place. `shellOk`: whether a status may have its shell drawn (a shield the
 * kit draws in its own effect gets none); the shell can also be one the caller adds (a brace is an immunity).
 */
export function shownOn(u: Unit, shellOk: (id: StatusId) => boolean = () => true): Shown {
  const out: Shown = {};
  for (const id of ORDER) {
    const look = LOOKS[id];
    // A held-off status (a slow under a haste) is not on, for this as for everything (status.ts statusOf).
    if (!look || !hasStatus(u, id)) continue;
    if (STATUSES[id].rank === 4 && !out.rim) out.rim = id;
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

/** How many signs a status over the head shows now. */
export function glyphCount(u: Unit, id: StatusId): number {
  const look = LOOKS[id];
  if (!look?.glyph) return 0;
  const n = look.glyphs ?? Math.round(statusOf(u, id)?.amount ?? 0);
  return Math.max(1, Math.min(MAX_GLYPHS, n));
}

/**
 * How far up a band at the feet reaches, as a share of its full reach: all of it, or, for a look that goes by
 * strength (a slow), as far as the status is strong (a fading slow melts down with it, never quite to nothing).
 */
export function reachOf(u: Unit, id: StatusId): number {
  const look = LOOKS[id];
  if (!look?.byStrength) return 1;
  return 0.3 + 0.7 * Math.min(1, statusStrength(u, id) / FULL_STRENGTH);
}
/** The strength of a status (a fraction) at which its band reaches all the way. */
const FULL_STRENGTH = 0.7;
