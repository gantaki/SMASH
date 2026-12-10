# ADR 0045: Plain descriptions, distances in metres, terms in the player's language

Status: accepted (December 2026, on the owner's call). Replaces "Distances in words" (`docs/GAME_DESIGN.md` §3) and
the distance words of a translation (ADR 0037, point 4).

## Context

Three things about ability text were not working, seen on Jana's Fake Out card in Russian:

1. **Distances in words.** A description said a distance as a word of one scale for every champion (`{mid range}`,
   `{a wide circle}`, `{heavy}`; in Russian `{средняя дистанция}`, `{недалеко}`), each standing for a band of metres.
   The bands were wide (a "short way" was anything from 0.5 to 7.25 m), the words did not fit their sentences (a
   blink "a short way", a cloud "around" itself, sight "short range"), and Russian had to decline each one, so the
   translation read like a form. A word told the player less than the number it stood for.
2. **A story instead of a rule.** Some descriptions told what happens as a scene ("the hit pops her: it turns out it
   was the Double"), and the Russian translated the scene word for word ("лопает", "оказывается"). A player reading a
   card mid-fight needs what the button does, how far and how long.
3. **English terms in Russian prose.** Terms stayed English in every language, so a Russian sentence read "её
   *Double* бросает…", the companion named by an English common noun among Russian words.

## Decision

1. **A distance is said in metres**: `{8 m}`, `{8 м}`. `content.test.ts` holds each one to the ability's own distances
   (its range, radius, shoves, blink, a companion command's companion, blind's sight), exactly or rounded to the half
   metre. A description that names its `*Knockback*` gives how far it throws. The scale (`DISTANCE_WORDS`) is gone;
   one word is left, `{light}` (`SHOVE_WORDS`), for a shove of fewer than 2.25 m, because it says something a number
   alone does not: that shove cannot slam (ADR 0041). `{heavy}` is gone: the metres say it.
2. **Descriptions are written plain**, as a referee would say them: `docs/WRITING.md`, the guide for the voice, the
   order, the numbers and metres, the terms, and Russian. A test refuses the commonest story words in each language
   (`NARRATIVE_WORDS` in `rich.ts`, `RU_NARRATIVE_WORDS` in `i18n/ru/terms.ts`) and an exclamation mark.
3. **A translation says the terms in its language.** A mechanic (`*Knockback*`: `*отбрасывание*`) is in the language's
   glossary (`i18n/ru/terms.ts`); a companion is said as the noun it is (`*двойник*` for Double), its forms in the
   champion's file (`ChampionText.terms`). The test reads a translated term through the glossary, so the translation
   is still held to the English terms, and fails on a glossary term left in English. **Names stay English**:
   champions and buttons, as their cards are headed. A status stays its tag. No other Latin word stands in a
   translated description's prose, or in its role or blurb, but a name.

## Consequences

- Every description and its translation were rewritten (all fifteen champions): metres, plain words, Russian terms.
- A balance change to a range or a shove now fails `content.test.ts` until the description's metres follow, as a
  change to damage always did; the band used to absorb small changes.
- A player cannot measure a metre on screen, so the floor shows it: while the pointer rests on a slot, its reach and
  its area are drawn round the champion (`render/ReachPreview.ts`, from `render/reach.ts`). A slot's label ("Companion.",
  "Ultimate.") is no longer written in front of a description: the key says it, and R is not always a companion.
- The test found what the old one let through: a key letter (C) in the prose is allowed, any other Latin word is not.
- A third language brings its own glossary, story words and unit of distance (`terms`, `shoveWords`, `narrative`,
  `metre` in its row of `TRANSLATIONS`).

## Amended (10 December 2026)

The one word left is `{weak}` (`SHOVE_WORDS`, `KNOCKBACK_WEAK`; Russian `{слабое}`), renamed from `{light}`: Lune's
status is `[light]`, and "a light *Knockback*; each stack of light…" read as one thing. See ADR 0041, amended the same day.
