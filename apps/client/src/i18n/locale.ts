// The interface's language (ADR 0037): picked on the main menu, kept in the browser like the settings, and readable
// from the page's address for a visit (`?lang=ru`). Presentation only: the sim, the content's data and the voices never
// see it. English is the source text everywhere; a translation is laid over it (t.ts, content.ts).

import { useSyncExternalStore } from "react";

export type Lang = "en" | "ru";

/** The languages the picker offers, in its order: the code shown on the button and the language's own name. */
export const LANGS: readonly { id: Lang; short: string; name: string }[] = [
  { id: "en", short: "EN", name: "English" },
  { id: "ru", short: "RU", name: "Русский" },
];

const STORAGE_KEY = "smash.lang";

const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.id === v);

/** Where the choice is kept: the browser's storage, or nothing (a private window, a test). */
export interface LangStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * The language a first visit opens in: the page's address, then what was picked before, then the browser's own
 * language when the game has it, then English.
 */
export function initialLang(stored: string | null, search: string, browser: readonly string[]): Lang {
  const asked = new URLSearchParams(search).get("lang")?.toLowerCase();
  if (isLang(asked)) return asked;
  if (isLang(stored)) return stored;
  for (const tag of browser) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLang(base)) return base;
  }
  return "en";
}

export class LangStore {
  private current: Lang;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly storage: LangStorage | null,
    search = "",
    browser: readonly string[] = [],
  ) {
    let stored: string | null = null;
    try {
      stored = storage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      // Unreadable: as on a first visit.
    }
    this.current = initialLang(stored, search, browser);
  }

  get = (): Lang => this.current;

  set(lang: Lang): void {
    if (lang === this.current) return;
    this.current = lang;
    try {
      this.storage?.setItem(STORAGE_KEY, lang);
    } catch {
      // Storage full or forbidden: the language holds for this visit.
    }
    for (const fn of this.listeners) fn();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
}

function browserStorage(): LangStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** The one store of the running client. */
export const lang = new LangStore(
  browserStorage(),
  typeof location === "undefined" ? "" : location.search,
  // Only a browser's: Node has a navigator too, and a test must not open in the language of the machine it runs on.
  typeof document === "undefined" ? [] : (navigator.languages ?? [navigator.language]),
);

/** The language in force, for a React component: it renders again when the language changes. */
export function useLang(): Lang {
  return useSyncExternalStore(lang.subscribe, lang.get);
}
