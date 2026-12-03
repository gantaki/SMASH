import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARENA_IDS,
  DESCRIPTION_MAX_LENGTH,
  DISTANCE_WORDS,
  parseRich,
  playableChampions,
  type Ability,
  type Champion,
  type ChampionId,
  type DistanceWord,
} from "@smash/content";
import { LangStore, initialLang } from "./locale.ts";
import { RU_ARENAS } from "./ru/arenas.ts";
import { RU_CHAMPIONS } from "./ru/champions/index.ts";
import { RU_DISTANCE } from "./ru/distance.ts";
import { RU_UI } from "./ru/ui.ts";
import { placeholdersOf, ruPlural } from "./t.ts";

const CLIENT = join(import.meta.dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every literal text passed to t() or tKey() in the client, with where it was found. */
function sourceTexts(): Map<string, string> {
  const found = new Map<string, string>();
  const CALL = /\bt(?:Key)?\(\s*("(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;
  for (const file of sources(CLIENT)) {
    if (file.includes(join("i18n", "ru"))) continue;
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(CALL)) {
      const lit = m[1]!;
      if (lit.startsWith("`") && lit.includes("${")) throw new Error(`${relative(CLIENT, file)}: t() takes {{placeholders}}, not a template literal with \${}: ${lit}`);
      const value = lit.startsWith("`") ? lit.slice(1, -1) : (JSON.parse(lit) as string);
      found.set(value, relative(CLIENT, file));
    }
  }
  return found;
}

describe("the interface's Russian", () => {
  const texts = sourceTexts();

  it("finds the texts it checks", () => {
    expect(texts.size).toBeGreaterThan(100);
  });

  it("translates every text the client marks", () => {
    const missing = [...texts].filter(([en]) => !Object.hasOwn(RU_UI, en)).map(([en, file]) => `${file}: ${en}`);
    expect(missing).toEqual([]);
  });

  it("keeps no translation of a text the client no longer has", () => {
    expect(Object.keys(RU_UI).filter((en) => !texts.has(en))).toEqual([]);
  });

  it("fills the same placeholders as the English text", () => {
    const wrong = Object.entries(RU_UI).filter(([en, ru]) => placeholdersOf(en).join() !== placeholdersOf(ru).join());
    expect(wrong).toEqual([]);
  });

  it("leaves nothing empty", () => {
    expect(Object.entries(RU_UI).filter(([, ru]) => !ru.trim())).toEqual([]);
  });
});

/** Every text of a kit: its buttons, their EX versions, and what a full mouth turns the basic attack into. */
function abilitiesOf(c: Champion): Ability[] {
  const out: Ability[] = [];
  for (const a of Object.values(c.abilities)) {
    if (!a) continue;
    out.push(a);
    if (a.ex) out.push(a.ex);
  }
  if (c.mouth) out.push(c.mouth.spit);
  return out;
}

const bandOf = (w: DistanceWord): string => DISTANCE_WORDS[w].join("–");

/** What a description says, without its words: its numbers, distances (as bands), statuses and terms, sorted. */
function substance(src: string, distance: (word: string) => DistanceWord | undefined): string[] {
  return parseRich(src)
    .flatMap((s): string[] => {
      if (s.kind === "status") return [`status:${s.status}`];
      if (s.kind === "term") return [`term:${s.text}`];
      if (s.kind !== "value") return [];
      if (s.number !== null) return [`n:${s.number}`];
      const w = distance(s.text);
      return [w ? `d:${bandOf(w)}` : `unknown:${s.text}`];
    })
    .sort();
}

const englishDistance = (w: string): DistanceWord | undefined => (Object.hasOwn(DISTANCE_WORDS, w) ? (w as DistanceWord) : undefined);
const russianDistance = (w: string): DistanceWord | undefined => RU_DISTANCE[w.toLowerCase()];

/** A Russian description may run a little longer than an English one: the menu's panel is measured to hold it (`.kit-info`). */
const RU_DESCRIPTION_MAX_LENGTH = DESCRIPTION_MAX_LENGTH + 20;
/** Three lines of the menu's 420 px column (`.hero-blurb`): Russian words run longer, so fewer characters fill them (measured: 143 fit, 150 did not). */
const RU_BLURB = [110, 145] as const;

describe("the champions' Russian", () => {
  for (const c of playableChampions) {
    describe(c.id, () => {
      const ru = RU_CHAMPIONS[c.id as ChampionId];

      it("has a role and a three-line blurb", () => {
        expect(ru?.role.trim()).toBeTruthy();
        expect(ru!.blurb.length).toBeGreaterThanOrEqual(RU_BLURB[0]);
        expect(ru!.blurb.length).toBeLessThanOrEqual(RU_BLURB[1]);
      });

      it("describes every button and nothing else", () => {
        expect(Object.keys(ru?.abilities ?? {}).sort()).toEqual(abilitiesOf(c).map((a) => a.id).sort());
      });

      for (const a of abilitiesOf(c)) {
        it(`${a.id} says what the English says`, () => {
          const text = ru?.abilities[a.id];
          expect(text, "missing").toBeTruthy();
          // The same numbers, distances, statuses and terms: a translation cannot drift from the data.
          expect(substance(text!, russianDistance)).toEqual(substance(a.description, englishDistance));
          // A number is written with its Russian unit, and a value without one is a distance word of RU_DISTANCE.
          for (const s of parseRich(text!)) if (s.kind === "value") expect(s.text, `untranslated value in ${a.id}`).not.toMatch(/[a-z]/i);
          expect(text!.length).toBeLessThanOrEqual(RU_DESCRIPTION_MAX_LENGTH);
        });
      }
    });
  }

  it("translates every arena", () => {
    for (const id of ARENA_IDS) expect(RU_ARENAS[id].name && RU_ARENAS[id].description).toBeTruthy();
  });
});

describe("the language store", () => {
  it("opens in the address's language, then the stored one, then the browser's, then English", () => {
    expect(initialLang("en", "?lang=ru", ["en-US"])).toBe("ru");
    expect(initialLang("ru", "", ["en-US"])).toBe("ru");
    expect(initialLang(null, "", ["de-DE", "ru-RU"])).toBe("ru");
    expect(initialLang(null, "", ["de-DE"])).toBe("en");
    expect(initialLang("xx", "?lang=zz", [])).toBe("en");
  });

  it("keeps a pick and tells whoever listens", () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    const store = new LangStore(storage, "", ["en"]);
    let heard = 0;
    store.subscribe(() => heard++);
    store.set("ru");
    expect(store.get()).toBe("ru");
    expect(heard).toBe(1);
    expect(new LangStore(storage, "", ["en"]).get()).toBe("ru");
  });

  it("agrees a Russian noun with its number", () => {
    const forms = ["убийство", "убийства", "убийств"] as const;
    expect([1, 2, 5, 11, 21, 22, 25, 112].map((n) => ruPlural(n, forms))).toEqual(["убийство", "убийства", "убийств", "убийств", "убийство", "убийства", "убийств", "убийств"]);
  });
});
