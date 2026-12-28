import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { DETAIL_MAX_LENGTH, SHOVE_WORDS, STATUS_DESCRIPTION_MAX_LENGTH, STATUS_IDS, parseRich, playableChampions, type ArenaId, type Champion, type ChampionId, type ShoveWord, type StatusId, type SurfaceKind } from "@smash/content";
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

/** How a text reads its words: a light shove's word, and a term, as the English it stands for. */
interface Reader {
  word(text: string): ShoveWord | undefined;
  term(text: string): string;
}

/** What a description says, without its words: its numbers, metres, statuses and terms, sorted. */
function substance(src: string, read: Reader): string[] {
  return parseRich(src)
    .flatMap((s): string[] => {
      if (s.kind === "status") return [`status:${s.status}`];
      if (s.kind === "term") return [`term:${read.term(s.text)}`];
      if (s.kind !== "value") return [];
      if (s.metres !== undefined) return [`m:${s.metres}`];
      if (s.number !== null) return [`n:${s.number}`];
      const w = read.word(s.text);
      return [w ? `w:${w}` : `unknown:${s.text}`];
    })
    .sort();
}

const ENGLISH: Reader = { word: (w) => (Object.hasOwn(SHOVE_WORDS, w) ? (w as ShoveWord) : undefined), term: (t) => t };

/** Every name a champion's text may leave in English: its own, its buttons' and its companion's, and the other champions'. */
const NAMES = new Set(
  playableChampions.flatMap((c: Champion) => [c.name, c.companion?.name ?? "", ...Object.values(c.abilities).flatMap((a) => (a ? [a.name, a.ex?.name ?? ""] : []))]).filter(Boolean),
);
/**
 * The Latin words of a text, names joined up ("Lantern Moth" is one). A lone capital standing apart is a key (C
 * cancels), not a word; one that touches a Cyrillic letter is a typo inside a word ("Cтена" with a Latin C).
 */
const CYRILLIC = /[а-яё]/i;
const latinWords = (text: string): string[] =>
  [...text.matchAll(/[A-Za-z][A-Za-z'-]*(?: [A-Z][A-Za-z'-]*)*/g)]
    .filter((m) => !/^[A-Z]$/.test(m[0]) || CYRILLIC.test(text[m.index - 1] ?? "") || CYRILLIC.test(text[m.index + 1] ?? ""))
    .map((m) => m[0]);

// Translation may move the cast time ahead of the range. Keep the order within each
// unit, so swapping e.g. the radius and reach or the two hits cannot pass as the same set.
function claimsByUnit(src: string) {
  const groups: Record<string, number[]> = {};
  for (const s of parseRich(src)) {
    if (s.kind !== "value" || s.number === null) continue;
    const unit = s.metres !== undefined ? "m" : s.text.endsWith("%") ? "%" : s.text.endsWith("°") ? "°" : s.tone;
    (groups[unit] ??= []).push(s.number);
  }
  return groups;
}

/** The numbers of a plain text (an arena's or a surface's description), a decimal comma read as a point. */
const numbersOf = (text: string): number[] => [...text.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", "."))).sort((a, b) => a - b);

/** The text a translation gives for a key of sources.ts, or undefined. */
function translated(tr: Translation, key: string): string | undefined {
  const [kind, rest = ""] = key.split(":") as [string, string];
  const dot = rest.lastIndexOf(".");
  if (kind === "ability") return tr.champions[rest.split(".")[0] as ChampionId]?.abilities[rest];
  if (kind === "details") return tr.champions[rest.split(".")[0] as ChampionId]?.details?.[rest]?.join("\n");
  const [id, field] = [rest.slice(0, dot), rest.slice(dot + 1)];
  if (kind === "champion") return tr.champions[id as ChampionId]?.[field as "role" | "blurb"];
  if (kind === "arena") return tr.arenas[id as ArenaId]?.[field as "name" | "description"];
  if (kind === "surface") return tr.surfaces[id as SurfaceKind]?.[field as "name" | "description"];
  if (kind === "status") return tr.statuses[id as StatusId];
  return undefined;
}

it("finds a Latin letter typed inside a Russian word, and lets a key letter stand", () => {
  expect(latinWords("Cтена огня")).toEqual(["C"]);
  expect(latinWords("Атаковать нельзя; C — снять стойку.")).toEqual([]);
});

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

  it("says what every status does, in the language and within the popup", () => {
    expect(Object.keys(tr.statuses).sort()).toEqual([...STATUS_IDS].sort());
    for (const s of STATUS_IDS) {
      const text = tr.statuses[s];
      // A translation runs longer than the English, as a description does (`fit`).
      expect(text.length, `${s}: too long for the popup`).toBeLessThanOrEqual(STATUS_DESCRIPTION_MAX_LENGTH + 20);
      expect(latinWords(text), `${s}: write it in the language`).toEqual([]);
      expect(text, s).not.toMatch(/\d/);
    }
  });

  describe("the champions", () => {
    for (const c of playableChampions) {
      describe(c.id, () => {
        const text = tr.champions[c.id as ChampionId];
        const glossary: Record<string, string> = { ...tr.terms, ...text?.terms };
        const read: Reader = { word: (w) => tr.shoveWords[w.toLowerCase()], term: (t) => glossary[t.toLowerCase()] ?? t };
        // The English terms the language says in its own words: never left in English.
        const translatedTerms = new Set(Object.values(glossary));

        it("has a role and a blurb that fits the menu", () => {
          expect(text?.role.trim()).toBeTruthy();
          expect(text!.blurb.length).toBeGreaterThanOrEqual(tr.fit.blurbLength[0]);
          expect(text!.blurb.length).toBeLessThanOrEqual(tr.fit.blurbLength[1]);
        });

        it("leaves only names in English in its role and blurb, and not a term the language says in its own words", () => {
          for (const w of latinWords(`${text!.role} ${text!.blurb}`)) {
            expect(NAMES.has(w), `"${w}" is English and no name: write it in the language`).toBe(true);
            expect(translatedTerms.has(w), `"${w}" is said in the language (its glossary): write it so`).toBe(false);
          }
        });

        it("describes every button and nothing else", () => {
          expect(Object.keys(text?.abilities ?? {}).sort()).toEqual(abilitiesOf(c).map((a) => a.id).sort());
        });

        it("has a glossary whose every term is one of the English terms of its kit", () => {
          const english = new Set(abilitiesOf(c).flatMap((a) => [a.description, ...(a.details ?? [])].flatMap((d) => parseRich(d)).flatMap((s) => (s.kind === "term" ? [s.text] : []))));
          for (const [form, term] of Object.entries(text?.terms ?? {})) {
            expect(form, "a glossary form is lower case").toBe(form.toLowerCase());
            expect(english.has(term), `${form}: "${term}" is no term of ${c.name}'s descriptions`).toBe(true);
          }
        });

        for (const a of abilitiesOf(c)) {
          it(`${a.id} says what the English says, in the language`, () => {
            const d = text?.abilities[a.id];
            expect(d, "missing").toBeTruthy();
            // The same numbers, metres, statuses and terms: a translation cannot drift from the data.
            expect(substance(d!, read)).toEqual(substance(a.description, ENGLISH));
            if (id === "ru") expect(claimsByUnit(d!)).toEqual(claimsByUnit(a.description));
            const segments = parseRich(d!);
            for (const s of segments) {
              // A value with words in it is written in the language (its unit, a light shove's word), not left in English.
              if (s.kind === "value") expect(/[a-z]/i.test(s.text), `untranslated value in ${a.id}: {${s.text}}`).toBe(false);
              if (s.kind === "value" && s.metres !== undefined) expect(s.text.endsWith(` ${tr.metre}`), `${a.id}: {${s.text}} in ${tr.metre}`).toBe(true);
              // The prose is the language's: no English word in it but a name (best marked as a *term*) or a status tag.
              if (s.kind === "text") expect(latinWords(s.text).filter((w) => !NAMES.has(w) || translatedTerms.has(w)), `${a.id}: English in the prose`).toEqual([]);
              if (s.kind === "term") expect(translatedTerms.has(s.text), `${a.id}: *${s.text}* is said in the language (its glossary)`).toBe(false);
            }
            for (const w of tr.narrative) expect(d!, `${a.id}: "${w.source}" tells a story; say what happens (docs/WRITING.md)`).not.toMatch(w);
            expect(d!, `${a.id}: two values with nothing between them`).not.toMatch(/\{[^}]*\d[^}]*\}\s+\{[^}]*\d[^}]*\}/);
            expect(d!.length).toBeLessThanOrEqual(tr.fit.descriptionMaxLength);
          });

          it(`${a.id}: its details say what the English lines say, line for line`, () => {
            const lines = text?.details?.[a.id] ?? [];
            expect(lines.length).toBe(a.details?.length ?? 0);
            lines.forEach((line, i) => {
              // The numbers as they are; a term or a status once, however often either language names it.
              const facts = (src: string, r: Reader) => [...new Set(substance(src, r))];
              expect(facts(line, read), line).toEqual(facts(a.details![i]!, ENGLISH));
              for (const s of parseRich(line)) {
                if (s.kind === "value") expect(/[a-z]/i.test(s.text), `untranslated value in ${a.id}: {${s.text}}`).toBe(false);
                if (s.kind === "text") expect(latinWords(s.text).filter((w) => !NAMES.has(w) || translatedTerms.has(w)), `${a.id}: English in the prose`).toEqual([]);
                if (s.kind === "term") expect(translatedTerms.has(s.text), `${a.id}: *${s.text}* is said in the language (its glossary)`).toBe(false);
              }
              for (const w of tr.narrative) expect(line, `${a.id}: "${w.source}" tells a story`).not.toMatch(w);
              expect(line.length, line).toBeLessThanOrEqual(DETAIL_MAX_LENGTH + 40);
              expect(line, a.id).toMatch(/\.$/);
            });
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
