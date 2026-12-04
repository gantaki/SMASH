// Rich text for ability descriptions: a small markup the menu draws with emphasis, and that a tooltip reads as plain
// text. Pure data parsing: the client decides how each piece looks (apps/client/src/ui/RichText.tsx).
//
//   {0.8 s}        a value. Every number of a description goes in one; content.test.ts checks that it is one of the
//                  champion's own numbers, so a description cannot drift from the data it describes.
//                  Its tone comes from its unit: "… damage" is damage, "… s" is a time, "… health" is healing.
//   {mid range}    a distance, in a word of DISTANCE_WORDS (never in metres: a player cannot see a metre on screen).
//                  content.test.ts checks that the ability has a distance in that word's band, as it checks numbers.
//   [stun]         a status, by its id in statuses.ts: drawn as the tag the unit gets over its health bar.
//   *Knockback*    a term: a mechanic, another ability or a companion named in the text.

import { STATUSES, type StatusId } from "./statuses.ts";

export type RichTone = "damage" | "time" | "heal" | "value";

/**
 * The words a description says a distance in, each with the band of metres it stands for (docs/GAME_DESIGN.md §3
 * "Distances in words"). One scale for every champion: the same word is the same reach in every kit. The bands meet,
 * so every distance has a word; a band starts at 0.5 m so a projectile's own size (a few tenths) is never one.
 */
export const DISTANCE_WORDS = {
  // How far: a shot, a blink or a dash, a point it can be cast at.
  "short range": [0.5, 7.25],
  "a short way": [0.5, 7.25],
  "mid range": [7.25, 9.75],
  "a fair way": [7.25, 9.75],
  "long range": [9.75, 13.5],
  "very long range": [13.5, 40],
  // How big: an area round the caster or a point, a wall's length.
  close: [0.5, 2.75],
  "close by": [0.5, 2.75],
  "right around": [0.5, 2.75],
  "a small circle": [0.5, 2.75],
  around: [2.75, 3.75],
  nearby: [2.75, 3.75],
  "a wide circle": [3.75, 7],
  wide: [3.75, 7],
  // How hard a shove: a plain *Knockback* is the usual one (`KNOCKBACK_HEAVY` and up must say heavy).
  light: [0.5, 2.25],
  heavy: [3.75, 40],
} as const satisfies Record<string, readonly [min: number, max: number]>;

export type DistanceWord = keyof typeof DISTANCE_WORDS;

/**
 * A shove of fewer metres than this is a light one: a description that names its *Knockback* says `{light}`, and it
 * makes no impact on what it runs into (rules.impact.minShove is this number: content.test.ts).
 */
export const KNOCKBACK_LIGHT = DISTANCE_WORDS.light[1];

/** A shove of at least this many metres is a heavy one: a description that names its *Knockback* says `{heavy}`. */
export const KNOCKBACK_HEAVY = DISTANCE_WORDS.heavy[0];

const isDistanceWord = (w: string): w is DistanceWord => Object.hasOwn(DISTANCE_WORDS, w);

export type RichSegment =
  | { kind: "text"; text: string }
  | {
      kind: "value";
      text: string;
      tone: RichTone;
      /** The number it starts with (a percentage as a fraction), if any. */
      number: number | null;
      /** A distance word (DISTANCE_WORDS), if it is one. */
      distance?: DistanceWord;
    }
  | { kind: "status"; status: StatusId; text: string }
  | { kind: "term"; text: string };

/** An ability's description fits four lines of the menu's ability panel with its name and cost in front (measured: 166 characters take at most four): plain text, at most this long. */
export const DESCRIPTION_MAX_LENGTH = 170;

/**
 * A champion's blurb is three lines in the menu, every champion's: no fewer (the panel would look half empty next to
 * another champion's) and no more (the third line is the last one shown). Measured in the menu's 420 px column:
 * English prose of 120 to 150 characters makes three lines (the shortest two-line blurbs were 77 to 80).
 */
export const BLURB_MIN_LENGTH = 120;
export const BLURB_MAX_LENGTH = 150;

const TOKEN = /\{([^{}]+)\}|\[([a-z]+)\]|\*([^*]+)\*/g;

// The units a value's tone is read from, in English and in the client's translations (apps/client/src/i18n: "11 урона",
// "35 здоровья", "0,35 с"); a translated description is written in the same markup.
function toneOf(text: string): RichTone {
  if (/\bdamage$|(^|\s)урона?$/.test(text)) return "damage";
  if (/\bhealth$|(^|\s)здоровья$/.test(text)) return "heal";
  if (/\d (s|с)$/.test(text)) return "time";
  return "value";
}

/** A decimal comma (a translation's "0,35 с") reads as a point. */
function numberOf(text: string): number | null {
  const m = /^[+−-]?(\d+(?:[.,]\d+)?)(%?)/.exec(text);
  if (!m) return null;
  const n = Number(m[1]!.replace(",", "."));
  return m[2] === "%" ? n / 100 : n;
}

const isStatusId = (id: string): id is StatusId => Object.hasOwn(STATUSES, id);

/** Splits marked-up text into segments. Throws on a status id that does not exist. */
export function parseRich(src: string): RichSegment[] {
  const out: RichSegment[] = [];
  let at = 0;
  for (const m of src.matchAll(TOKEN)) {
    if (m.index > at) out.push({ kind: "text", text: src.slice(at, m.index) });
    const [, value, status, term] = m;
    if (value !== undefined) {
      const seg: RichSegment = { kind: "value", text: value, tone: toneOf(value), number: numberOf(value) };
      if (isDistanceWord(value)) seg.distance = value;
      out.push(seg);
    }
    else if (status !== undefined) {
      if (!isStatusId(status)) throw new Error(`Unknown status in rich text: [${status}]`);
      out.push({ kind: "status", status, text: STATUSES[status].label });
    } else if (term !== undefined) out.push({ kind: "term", text: term });
    at = m.index + m[0].length;
  }
  if (at < src.length) out.push({ kind: "text", text: src.slice(at) });
  return out;
}

/** The text without its markup, for a tooltip or a screen reader: a status reads as its tag word. */
export const richToPlain = (src: string): string => parseRich(src).map((s) => s.text).join("");
