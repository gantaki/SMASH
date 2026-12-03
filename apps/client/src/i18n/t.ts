// The interface's text in the language in force (ADR 0037). The English text is its own key: `t("Fight")` is
// "Fight" in English and whatever ru/ui.ts gives for "Fight" in Russian, so the source stays readable and a missing
// translation falls back to English. i18n.test.ts finds every call of `t` and `tKey` with a literal text in the client and holds the
// dictionary to them: none missing, none left over, the same {{placeholders}} on both sides.
//
//   {{name}}               a value passed in `vars`; a number is written the language's way (a decimal comma in Russian).
//   {{n:form|form|form}}   in a translation: a word that agrees with the number n (Russian: one, few, many).

import { lang, type Lang } from "./locale.ts";
import { RU_UI } from "./ru/ui.ts";

export type Vars = Readonly<Record<string, string | number>>;

const DICTIONARIES: Record<Lang, Readonly<Record<string, string>> | null> = { en: null, ru: RU_UI };

/** A number as the language writes it: `1.5` in English, `1,5` in Russian. */
export function num(n: number, l: Lang = lang.get()): string {
  const s = String(n);
  return l === "ru" ? s.replace(".", ",") : s;
}

/** A number with a fixed count of decimals, as the language writes it: `1.0` in English, `1,0` in Russian. */
export const fixed = (n: number, digits: number, l: Lang = lang.get()): string => {
  const s = n.toFixed(digits);
  return l === "ru" ? s.replace(".", ",") : s;
};

/** Which of three forms a Russian noun takes after the number n: 1 убийство, 2 убийства, 5 убийств. */
export function ruPlural(n: number, forms: readonly [one: string, few: string, many: string]): string {
  const abs = Math.abs(n);
  if (!Number.isInteger(abs)) return forms[1];
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

const PLACEHOLDER = /\{\{(\w+)(?::([^{}]+))?\}\}/g;

function fill(text: string, vars: Vars, l: Lang): string {
  return text.replace(PLACEHOLDER, (whole, name: string, forms?: string) => {
    const v = vars[name];
    if (v === undefined) return whole;
    if (forms) {
      const f = forms.split("|");
      const n = Number(v);
      return f.length === 3 ? ruPlural(n, f as [string, string, string]) : (f[0] ?? "");
    }
    return typeof v === "number" ? num(v, l) : v;
  });
}

/** The text in the language in force, its placeholders filled. */
export function t(text: string, vars?: Vars): string {
  const l = lang.get();
  const out = DICTIONARIES[l]?.[text] ?? text;
  return vars ? fill(out, vars, l) : out;
}

/**
 * Marks a text to be translated where it is shown, for a table built before the language is known (a list of modes,
 * a row of settings): `label: tKey("Vs bot")`, and `t(m.label)` where it is drawn. Returns the text as it is.
 */
export const tKey = (text: string): string => text;

/** The placeholders a text names, for the dictionary's test. */
export const placeholdersOf = (text: string): string[] => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!).sort();
