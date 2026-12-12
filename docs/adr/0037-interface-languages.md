# ADR 0037: The interface in more than one language: English source, translations laid over it

Status: accepted in December 2026, on the owner's request (a language switch on the main menu, the interface and the
champions' texts in Russian).

## Context

Every text of the game was English (CLAUDE.md: "All text is English"), written where it is used: in the React
components, in the plain-DOM HUD, in the content's data (`role`, `blurb`, an ability's `description`, an arena's name).
The friends the game is shared with mostly read Russian, and the owner asked for a Russian interface, with the
champions, abilities, statuses and effects keeping their names.

## Decision

1. **English stays the source.** Code, comments, docs, commit messages and the content's data are written in English
   as before. A translation is laid over the English text where it is shown; a missing one falls back to English.
2. **The language is presentation only** (`apps/client/src/i18n/locale.ts`): picked in the settings panel (the
   Language row heading its Interface tab, `ui/Settings.tsx`; first on the main menu's toolbar), kept in the browser (`smash.lang`), set for a visit by `?lang=ru`, and on a
   first visit taken from the browser's language when the game has it. The sim, the content and the network never see
   it: two players in one room may play in two languages.
3. **The interface's text is keyed by its English text** (`i18n/t.ts`): `t("Fight")`, with `{{placeholders}}` for
   numbers (written the language's way: a decimal comma in Russian) and `{{n:one|few|many}}` for a word that agrees
   with one. A table built before the language is known marks its texts with `tKey` and shows them through `t`. The
   Russian dictionary is `i18n/ru/ui.ts`; `i18n.test.ts` finds every `t`/`tKey` call with a literal text in the client
   and holds the dictionary to them: nothing missing, nothing left over, the same placeholders.
4. **The content's text is translated by id** (`i18n/content.ts`, `i18n/ru/champions/<id>.ts`, `ru/arenas.ts`,
   `ru/surfaces.ts`): a champion's role and blurb, and every description of its kit (EX versions and a mouth's spit
   included) by ability id. A translated description is written in the same markup (`packages/content/src/rich.ts`),
   with Russian units (`{11 урона}`, `{0,35 с}`, `{8 м}`) and the game's terms in Russian (`i18n/ru/terms.ts`, a
   companion's in its champion's file; until ADR 0045, distance words and English terms). The test holds every
   translated description to the English one: the same numbers, metres, statuses and terms, so a translation cannot drift from the data; a change to a number in the
   content fails it until the translation follows.
5. **A translation remembers the English it was made from.** A content text can be reworded without a number
   changing, which the substance check above cannot see. So each language keeps `i18n/<lang>/translated-from.json`:
   for every content text (keys from `i18n/sources.ts`: `champion:<id>.role|blurb`, `ability:<id>`,
   `arena:<id>.name|description`, `surface:<kind>.name|description`) the English text its translation was made from.
   The test compares it with the English the content has now and, for each that changed, names the key, the file to
   update, the old and new English and the translation in force. Once the translation is redone, `pnpm i18n:sync`
   (`tools/i18n/sync.ts`) records the new English. Interface texts need no record: the English is their key, so a
   changed one is already a missing translation.
6. **Every language is one row** of `TRANSLATIONS` (`i18n/languages.ts`): its dictionaries, its decimal separator, how
   it agrees a word with a number and what the menu's panels hold of it. A language in `LANGS` without a row does not
   compile, and `i18n.test.ts` runs every check on every row.
7. **Names are not translated**: champions, abilities, companions, status tags and the terms of a description
   (`*Knockback*`, `*Wall slam*`). Voice lines stay as recorded.

## Consequences

- Changing an English interface text means changing its key in `ru/ui.ts` too (the test says which); changing an
  ability's description or numbers means changing its Russian text.
- Rewording an English content text means redoing its translation in every language, then `pnpm i18n:sync`; the test
  says which. Running the sync without redoing the translation defeats the check: it is a record of work done.
- A third language is a folder (`i18n/<lang>/`: dictionary, champion texts, arenas, surfaces, its glossary of terms, its
  `translated-from.json`), a row of `TRANSLATIONS`, a row of `LANGS` and its id in `tools/i18n/sync.ts`.
- `rich.ts` reads a value's tone from Russian units as well as English ones, and a decimal comma as a point.
