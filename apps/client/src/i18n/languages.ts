// Every language the game is translated into (ADR 0037), with all it needs: its dictionaries, how it writes a number
// and agrees a word with one, and how much of its text the menu's fixed panels hold. English is the source and has no
// row. A language of `LANGS` (locale.ts) without a row here does not compile; i18n.test.ts runs every check on each row.

import { DESCRIPTION_MAX_LENGTH, type ArenaId, type ChampionId, type DistanceWord, type SurfaceKind } from "@smash/content";
import type { Lang } from "./locale.ts";
import { RU_ARENAS } from "./ru/arenas.ts";
import { RU_CHAMPIONS } from "./ru/champions/index.ts";
import type { ChampionText } from "./ru/champions/types.ts";
import { RU_DISTANCE } from "./ru/distance.ts";
import { RU_KEYS } from "./ru/keys.ts";
import { ruPlural } from "./ru/plural.ts";
import { RU_SURFACES } from "./ru/surfaces.ts";
import { RU_UI } from "./ru/ui.ts";

export type { ChampionText };

export interface Translation {
  /** The interface, keyed by its English text (t.ts). */
  ui: Readonly<Record<string, string>>;
  /** Each champion's role, blurb and kit descriptions, by champion id. */
  champions: Partial<Readonly<Record<ChampionId, ChampionText>>>;
  arenas: Readonly<Record<ArenaId, { name: string; description: string }>>;
  surfaces: Readonly<Record<SurfaceKind, { name: string; description: string }>>;
  /** The language's distance words in a description, each standing for the English word of the same band. */
  distance: Readonly<Record<string, DistanceWord>>;
  /** A slot's key, where the language names it otherwise (ЛКМ for LMB). */
  keys: Readonly<Record<string, string>>;
  /** The decimal separator: `1,5` in Russian. */
  decimal: "." | ",";
  /** The form of a word that agrees with n, out of the forms a `{{n:a|b|c}}` gives. */
  plural(n: number, forms: readonly string[]): string;
  /** What the menu's panels hold, measured in the language: an ability description's length, a blurb's [min, max]. */
  fit: { descriptionMaxLength: number; blurbLength: readonly [number, number] };
}

export const TRANSLATIONS: Readonly<Record<Exclude<Lang, "en">, Translation>> = {
  ru: {
    ui: RU_UI,
    champions: RU_CHAMPIONS,
    arenas: RU_ARENAS,
    surfaces: RU_SURFACES,
    distance: RU_DISTANCE,
    keys: RU_KEYS,
    decimal: ",",
    plural: ruPlural,
    // Russian runs longer: `.kit-info` was measured to hold 20 characters more than the English limit; three lines of the 420 px `.hero-blurb`
    // hold 145 (143 fit, 150 did not).
    fit: { descriptionMaxLength: DESCRIPTION_MAX_LENGTH + 20, blurbLength: [110, 145] },
  },
};

/** The translation in force, or nothing for English. */
export const translationOf = (l: Lang): Translation | undefined => (l === "en" ? undefined : TRANSLATIONS[l]);
