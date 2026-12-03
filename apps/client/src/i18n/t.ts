// The interface's text in the language in force (ADR 0037). The English text is its own key: `t("Fight")` is
// "Fight" in English and whatever ru/ui.ts gives for "Fight" in Russian, so the source stays readable and a missing
// translation falls back to English. i18n.test.ts finds every call of `t` and `tKey` with a literal text in the client and holds the
// dictionary to them: none missing, none left over, the same {{placeholders}} on both sides.
//
//   {{name}}               a value passed in `vars`; a number is written the language's way (a decimal comma in Russian).
//   {{n:form|form|form}}   in a translation: a word that agrees with the number n (as the language agrees it: Russian has one, few, many).

import { translationOf } from "./languages.ts";
import { lang, type Lang } from "./locale.ts";

export type Vars = Readonly<Record<string, string | number>>;

/** A number as the language writes it: `1.5` in English, `1,5` in Russian. */
export function num(n: number, l: Lang = lang.get()): string {
  return withDecimal(String(n), l);
}

const withDecimal = (s: string, l: Lang): string => (translationOf(l)?.decimal === "," ? s.replace(".", ",") : s);

/** A number with a fixed count of decimals, as the language writes it: `1.0` in English, `1,0` in Russian. */
export const fixed = (n: number, digits: number, l: Lang = lang.get()): string => withDecimal(n.toFixed(digits), l);

const PLACEHOLDER = /\{\{(\w+)(?::([^{}]+))?\}\}/g;

function fill(text: string, vars: Vars, l: Lang): string {
  return text.replace(PLACEHOLDER, (whole, name: string, forms?: string) => {
    const v = vars[name];
    if (v === undefined) return whole;
    if (forms) {
      const f = forms.split("|");
      return translationOf(l)?.plural(Number(v), f) ?? f[0] ?? "";
    }
    return typeof v === "number" ? num(v, l) : v;
  });
}

/** The text in the language in force, its placeholders filled. */
export function t(text: string, vars?: Vars): string {
  const l = lang.get();
  const out = translationOf(l)?.ui[text] ?? text;
  return vars ? fill(out, vars, l) : out;
}

/**
 * Marks a text to be translated where it is shown, for a table built before the language is known (a list of modes,
 * a row of settings): `label: tKey("Vs bot")`, and `t(m.label)` where it is drawn. Returns the text as it is.
 */
export const tKey = (text: string): string => text;

/** The placeholders a text names, for the dictionary's test. */
export const placeholdersOf = (text: string): string[] => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!).sort();
