import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { DISTANCE_WORDS, parseRich, playableChampions, type ArenaId, type ChampionId, type DistanceWord, type SurfaceKind } from "@smash/content";
import { TRANSLATIONS, type Translation } from "./languages.ts";
import { LANGS, LangStore, initialLang } from "./locale.ts";
import { ruPlural } from "./ru/plural.ts";
import { abilitiesOf, englishSources, translationFile } from "./sources.ts";
import { placeholdersOf } from "./t.ts";

const CLIENT = join(import.meta.dirname, "..");
const LANGUAGES = Object.entries(TRANSLATIONS) as [string, Translation][];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every literal text passed to t() or tKey() in the client, with where it was found. A language's own folder is skipped. */
function sourceTexts(): Map<string, string> {
  const found = new Map<string, string>();
  const CALL = /\bt(?:Key)?\(\s*("(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;
  for (const file of sources(CLIENT)) {
    if (LANGUAGES.some(([id]) => file.includes(join("i18n", id, "")))) continue;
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

/** The numbers of a plain text (an arena's or a surface's description), a decimal comma read as a point. */
const numbersOf = (text: string): number[] => [...text.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", "."))).sort((a, b) => a - b);

/** The text a translation gives for a key of sources.ts, or undefined. */
function translated(tr: Translation, key: string): string | undefined {
  const [kind, rest = ""] = key.split(":") as [string, string];
  const dot = rest.lastIndexOf(".");
  if (kind === "ability") return tr.champions[rest.split(".")[0] as ChampionId]?.abilities[rest];
  const [id, field] = [rest.slice(0, dot), rest.slice(dot + 1)];
  if (kind === "champion") return tr.champions[id as ChampionId]?.[field as "role" | "blurb"];
  if (kind === "arena") return tr.arenas[id as ArenaId]?.[field as "name" | "description"];
  if (kind === "surface") return tr.surfaces[id as SurfaceKind]?.[field as "name" | "description"];
  return undefined;
}

it("translates into every language the picker offers, and only those", () => {
  expect(LANGUAGES.map(([id]) => id).sort()).toEqual(LANGS.filter((l) => l.id !== "en").map((l) => l.id).sort());
  // tools/i18n/sync.ts writes the record of each of them.
  expect(readFileSync(join(import.meta.dirname, "../../../../tools/i18n/sync.ts"), "utf8")).toContain(`const LANGS = ${JSON.stringify(LANGUAGES.map(([id]) => id))};`);
});

describe.each(LANGUAGES)("%s", (id, tr) => {
  describe("the interface", () => {
    const texts = sourceTexts();

    it("finds the texts it checks", () => {
      expect(texts.size).toBeGreaterThan(100);
    });

    it("translates every text the client marks", () => {
      const missing = [...texts].filter(([en]) => !Object.hasOwn(tr.ui, en)).map(([en, file]) => `${file}: ${en}`);
      expect(missing, `add these to i18n/${id}/ui.ts`).toEqual([]);
    });

    it("keeps no translation of a text the client no longer has", () => {
      expect(Object.keys(tr.ui).filter((en) => !texts.has(en)), `an English text was changed or removed: change or remove its line in i18n/${id}/ui.ts`).toEqual([]);
    });

    it("fills the same placeholders as the English text", () => {
      const wrong = Object.entries(tr.ui).filter(([en, text]) => placeholdersOf(en).join() !== placeholdersOf(text).join());
      expect(wrong).toEqual([]);
    });

    it("leaves nothing empty", () => {
      expect(Object.entries(tr.ui).filter(([, text]) => !text.trim())).toEqual([]);
    });
  });

  describe("the content's texts", () => {
    const now = englishSources();
    const recordPath = join(import.meta.dirname, id, "translated-from.json");
    const record = JSON.parse(readFileSync(recordPath, "utf8")) as Record<string, string>;

    it("translates every text of the content", () => {
      const missing = Object.keys(now).filter((key) => !translated(tr, key)?.trim()).map((key) => `${key} (${translationFile(id, key)})`);
      expect(missing).toEqual([]);
    });

    it("was translated from the English the content has now", () => {
      // Each translation was made from the English text recorded in <lang>/translated-from.json. When the English
      // changes (a reworded description, a new role, a renamed arena), the translation has to be redone: update it in
      // the file named below, then run `pnpm i18n:sync` to record the new English.
      const stale = Object.keys(now)
        .filter((key) => record[key] !== now[key])
        .map((key) => `${key} — update ${translationFile(id, key)}, then run \`pnpm i18n:sync ${id}\`\n    was: ${record[key] ?? "(new)"}\n    now: ${now[key]}\n    ${id}:  ${translated(tr, key) ?? "(none)"}`);
      expect(stale, "English texts changed since they were translated").toEqual([]);
    });

    it("records no text the content no longer has", () => {
      expect(Object.keys(record).filter((key) => !(key in now)), `run \`pnpm i18n:sync ${id}\``).toEqual([]);
    });

    it("keeps the numbers of the arenas' and surfaces' descriptions", () => {
      const keys = Object.keys(now).filter((k) => /^(arena|surface):.*\.description$/.test(k));
      const wrong = keys.filter((k) => numbersOf(translated(tr, k) ?? "").join() !== numbersOf(now[k]!).join());
      expect(wrong).toEqual([]);
    });
  });

  describe("the champions", () => {
    const own = (w: string): DistanceWord | undefined => tr.distance[w.toLowerCase()];
    for (const c of playableChampions) {
      describe(c.id, () => {
        const text = tr.champions[c.id as ChampionId];

        it("has a role and a three-line blurb", () => {
          expect(text?.role.trim()).toBeTruthy();
          expect(text!.blurb.length).toBeGreaterThanOrEqual(tr.fit.blurbLength[0]);
          expect(text!.blurb.length).toBeLessThanOrEqual(tr.fit.blurbLength[1]);
        });

        it("describes every button and nothing else", () => {
          expect(Object.keys(text?.abilities ?? {}).sort()).toEqual(abilitiesOf(c).map((a) => a.id).sort());
        });

        for (const a of abilitiesOf(c)) {
          it(`${a.id} says what the English says`, () => {
            const d = text?.abilities[a.id];
            expect(d, "missing").toBeTruthy();
            // The same numbers, distances, statuses and terms: a translation cannot drift from the data.
            expect(substance(d!, own)).toEqual(substance(a.description, englishDistance));
            // A value with words in it is written in the language (its unit, its distance word), not left in English.
            const english = new Set(parseRich(a.description).flatMap((s) => (s.kind === "value" && /[a-z]/i.test(s.text) ? [s.text] : [])));
            for (const s of parseRich(d!)) if (s.kind === "value") expect(english.has(s.text), `untranslated value in ${a.id}: {${s.text}}`).toBe(false);
            expect(d!.length).toBeLessThanOrEqual(tr.fit.descriptionMaxLength);
          });
        }
      });
    }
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
