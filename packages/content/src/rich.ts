// Rich text for ability descriptions: a small markup the menu draws with emphasis, and that a tooltip reads as plain
// text. Pure data parsing: the client decides how each piece looks (apps/client/src/ui/RichText.tsx).
// How a description is written (plain words, what to say, in what order): docs/WRITING.md.
//
//   {0.8 s}        a value. Every number of a description goes in one; content.test.ts checks that it is one of the
//                  champion's own numbers, so a description cannot drift from the data it describes.
//                  Its tone comes from its unit: "… damage" is damage, "… s" is a time, "… health" is healing.
//   {8 m}          a distance, in metres ("8 м" in Russian): content.test.ts checks that the ability has that distance
//                  (a reach, a radius, a shove), or one that rounds to it to the half metre.
//   {weak}         the one word a value may be: a shove too short to make an impact on its own (SHOVE_WORDS).
//   [stun]         a status, by its id in statuses.ts: drawn as the tag the unit gets over its health bar.
//   *Knockback*    a term: a mechanic, another ability or a companion named in the text.

import { STATUSES, type StatusId } from "./statuses.ts";

export type RichTone = "damage" | "time" | "heal" | "value";

/**
 * The words a value may be instead of a number. Only one is left: `{weak}`, said of a *Knockback* of fewer metres than
 * KNOCKBACK_WEAK, which makes no impact on what it runs into (a weak shove cannot slam, unless Lune's light carries it
 * past that line: rules.displacement) and interrupts no wind-up, volley or channel. Not `light`, which is her status.
 * Every other distance is said
 * in metres (docs/WRITING.md "Distances"), each word standing for the band of metres it may be said of.
 */
export const SHOVE_WORDS = {
  weak: [0.5, 2.25],
} as const satisfies Record<string, readonly [min: number, max: number]>;

export type ShoveWord = keyof typeof SHOVE_WORDS;

/**
 * A shove of fewer metres than this is a weak one: a description that names its *Knockback* says `{weak}`, and it
 * makes no impact on what it runs into (rules.impact.minShove is this number: content.test.ts).
 */
export const KNOCKBACK_WEAK = SHOVE_WORDS.weak[1];

/** The units a distance is said in: metres, in English and in the client's translations ("8 м"). */
const METRES = /^(\d+(?:[.,]\d+)?) (m|м)$/;

/**
 * A distance said in metres stands for one the data has if it is that distance, or that distance rounded to the half
 * metre ({1 m} for a radius of 1.15 m): a player reads a reach, not a centimetre.
 */
export const saysDistance = (said: number, has: number): boolean => Math.abs(said - has) < 1e-6 || Math.abs(said - Math.round(has * 2) / 2) < 1e-6;

const isShoveWord = (w: string): w is ShoveWord => Object.hasOwn(SHOVE_WORDS, w);

export type RichSegment =
  | { kind: "text"; text: string }
  | {
      kind: "value";
      text: string;
      tone: RichTone;
      /** The number it starts with (a percentage as a fraction), if any. */
      number: number | null;
      /** Metres, if it is a distance ({8 m}, {2,5 м}). */
      metres?: number;
      /** A word of SHOVE_WORDS, if it is one. */
      word?: ShoveWord;
    }
  | { kind: "status"; status: StatusId; text: string }
  | { kind: "term"; text: string };

/**
 * Words an ability description does not use (docs/WRITING.md "Voice"): they tell a story about the button instead of
 * saying what it does. "Pops" is a soap bubble, not a rule: a copy that a hit ends *breaks* or *is gone*.
 * content.test.ts holds every English description to it; a translation has its own list (apps/client/src/i18n/languages.ts).
 */
export const NARRATIVE_WORDS: readonly RegExp[] = [
  /\bturns? out\b/i,
  /\bsuddenly\b/i,
  /\bas if\b/i,
  /\bseems?\b/i,
  /\bmagic/i,
  /\bpop(s|ped|ping)?\b/i,
  /\bvoil[aà]\b/i,
  /\bwhoosh|\bpoof\b/i,
  /!/,
];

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
      const m = METRES.exec(value);
      if (m) seg.metres = Number(m[1]!.replace(",", "."));
      if (isShoveWord(value)) seg.word = value;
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
