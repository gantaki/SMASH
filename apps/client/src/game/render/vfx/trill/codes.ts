// Trill's code effect ids: what an ability (or his Fork) names through `vfx.code`, the hooks, the module. All are drawn
// by his module (index.ts, the `kit` hook), from the parts in engine.ts and parts.ts.

import { abilityById, championList, type Ability } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const TRILL_CODES = {
  /**
   * An eighth note forming in his hand; the note in flight, bobbing, the stave opening behind it in a violet halo, notes
   * let go along the way; where it strikes a flash and a burst of magic, and round an enemy (lento) or a friend (tempo)
   * a ring, notes and a band of the stave in the status's colour; on a wall a soft ring of sound (Note.ts).
   */
  trill_note: { on: ["kit", "flight"], module: "trill/Note.ts" },
  /** A ring of beads spinning round his hand; the circle closing in as five voices come down into it; a column of light (Aria.ts). */
  trill_aria: { on: ["kit"], module: "trill/Aria.ts" },
  /** Wings of light beating in the air, a trail off them; haste on landing; Sforzando's wavy sound wave as he leaves (Flutter.ts). */
  trill_flutter: { on: ["kit"], module: "trill/Flutter.ts" },
  /** A run of five notes to the friend, the weight coming off in shards, haste; the shield's cage of the stave (Allegro.ts). */
  trill_allegro: { on: ["kit", "shell"], module: "trill/Allegro.ts" },
  /** A rest forming in the hand; the rest in flight; the sound shut off round the enemy, notes hanging still (Tacet.ts). */
  trill_tacet: { on: ["kit", "flight"], module: "trill/Tacet.ts" },
  /** The Fork's throw, its hum's rings of tempo on every beat, the bead's glow; rung, a soft shock and a crown of notes (Fork.ts). */
  trill_fork: { on: ["kit"], module: "trill/Fork.ts" },
  /** The conductor and the score written ahead; a wave of music with a river of notes playing it; lento's column on each enemy (Ritardando.ts). */
  trill_ritardando: { on: ["kit", "flight"], module: "trill/Ritardando.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type TrillCode = keyof typeof TRILL_CODES;

export const isTrillCode = (code: string | undefined): code is TrillCode => !!code && Object.hasOwn(TRILL_CODES, code);

/** The code effect of ability `id` when it is one of Trill's, else undefined. */
export function trillCode(id: string | null | undefined): TrillCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isTrillCode(code) ? code : undefined;
}

/** Aria and its EX: drawn as a chord (the Note's effect with a chord's glyph and two notes beside it). */
export const isChord = (id: string | null | undefined): boolean => id === "trill.aria" || id === "trill.aria.ex";

/** The ability that names code effect `code` (its numbers: the ultimate's width and range), if any champion has one. */
export function abilityWithCode(code: TrillCode): Ability | undefined {
  for (const c of championList) for (const a of Object.values(c.abilities)) if (a.vfx?.code === code) return a;
  return undefined;
}
