// Records the English text each translation was made from (ADR 0037), once the translation has been redone:
//   pnpm i18n:sync          every language
//   pnpm i18n:sync ru       one language
// It writes apps/client/src/i18n/<lang>/translated-from.json from the content's English texts now
// (apps/client/src/i18n/sources.ts). Run it only after updating the translations i18n.test.ts named: the test then
// compares each English text with this record and fails on any that changed since.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { englishSources } from "../../apps/client/src/i18n/sources.ts";

const I18N = join(import.meta.dirname, "../../apps/client/src/i18n");
const LANGS = ["ru"]; // Every language of TRANSLATIONS (languages.ts); the test holds this list to it.

const asked = process.argv[2];
if (asked && !LANGS.includes(asked)) {
  console.error(`Unknown language "${asked}": one of ${LANGS.join(", ")}.`);
  process.exit(1);
}

const now = englishSources();
for (const lang of asked ? [asked] : LANGS) {
  const path = join(I18N, lang, "translated-from.json");
  let before: Record<string, string> = {};
  try {
    before = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
  } catch {
    // A first record.
  }
  const changed = Object.keys(now).filter((k) => before[k] !== now[k]);
  const dropped = Object.keys(before).filter((k) => !(k in now));
  writeFileSync(path, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`${lang}: ${changed.length} recorded anew, ${dropped.length} dropped${changed.length + dropped.length ? ":" : "."}`);
  for (const k of [...changed, ...dropped]) console.log(`  ${k}`);
}
