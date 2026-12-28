// The English texts of the content that a translation is laid over (ADR 0037), each under a key of its own:
// a champion's role and blurb, every description of its kit, an arena's and a surface's name and description, what
// a status does.
// The interface's own texts are not here: they are their own keys (t.ts), so a changed one is a missing translation.
//
// A language keeps, in `i18n/<lang>/translated-from.json`, the English text each of its translations was made from.
// i18n.test.ts holds that file to these texts: when an English text changes, the test names the key, the old and the
// new English, until the translation is redone and the file is written again (`pnpm i18n:sync`).
// Pure: no DOM, no React, so tools/i18n/sync.ts runs it under Node.

import { ARENA_IDS, STATUSES, STATUS_IDS, arenas, playableChampions, surfaces, type Ability, type Champion, type SurfaceKind } from "@smash/content";

/** Every text of a kit: its buttons, their EX versions, and what a full mouth turns the basic attack into. */
export function abilitiesOf(c: Champion): Ability[] {
  const out: Ability[] = [];
  for (const a of Object.values(c.abilities)) {
    if (!a) continue;
    out.push(a);
    if (a.ex) out.push(a.ex);
  }
  if (c.mouth) out.push(c.mouth.spit);
  return out;
}

/** Key → the English text in the content now. Keys: `champion:<id>.role|blurb`, `ability:<id>`, `details:<id>` (its lines), `arena:<id>.name|description`, `surface:<kind>.name|description`, `status:<id>.description`. */
export function englishSources(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of playableChampions) {
    out[`champion:${c.id}.role`] = c.role;
    out[`champion:${c.id}.blurb`] = c.blurb;
    for (const a of abilitiesOf(c)) {
      out[`ability:${a.id}`] = a.description;
      if (a.details) out[`details:${a.id}`] = a.details.join("\n");
    }
  }
  for (const id of ARENA_IDS) {
    out[`arena:${id}.name`] = arenas[id].name;
    out[`arena:${id}.description`] = arenas[id].description;
  }
  for (const k of Object.keys(surfaces) as SurfaceKind[]) {
    out[`surface:${k}.name`] = surfaces[k].name;
    out[`surface:${k}.description`] = surfaces[k].description;
  }
  for (const id of STATUS_IDS) out[`status:${id}.description`] = STATUSES[id].description;
  return out;
}

/** Where a key's translation is written, for the test's message. */
export function translationFile(lang: string, key: string): string {
  const [kind, rest = ""] = key.split(":");
  const owner = rest.split(".")[0];
  if (kind === "champion" || kind === "ability" || kind === "details") return `i18n/${lang}/champions/${owner}.ts`;
  if (kind === "arena") return `i18n/${lang}/arenas.ts`;
  if (kind === "status") return `i18n/${lang}/statuses.ts`;
  return `i18n/${lang}/surfaces.ts`;
}
