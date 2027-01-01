# Writing ability text

How a button's text is written: an ability's `description` (and its EX version's), a champion's `role` and `blurb`, in
English and in every translation. The markup itself is in `packages/content/src/rich.ts`; the rules of what a
description must hold to the data are in `docs/GAME_DESIGN.md` §5 "Descriptions". This guide is about the words.
Decided in [ADR 0045](adr/0045-plain-descriptions-in-metres.md).

The tests hold most of it (§10). What they cannot hold, the voice, is the first section, and the most important.

## 1. Voice: say what happens

A description is a rule card, not flavour. A player reads it mid-fight to learn what the button does, how far, for
how long and to whom. Write it as a referee would:

- **Plain verbs for mechanics.** *Deals*, *hits*, *blinks*, *dashes*, *throws*, *roots*, *ends*, *breaks*. Not
  *pops*, *bursts like a bubble*, *magically*, *it turns out*.
- **No story.** "The first direct hit ends the copy instead of her: no damage. She stands where it stood." Not "the hit
  pops her: it turns out it was the Double all along".
- **Present tense, no exclamation marks, no rhetorical turns** ("as if", "suddenly", "it seems").
- **One word for one thing, in every kit.** A copy that a hit ends *breaks* (*исчезает* in Russian), in every
  description of every kit that has copies. A wind-up is a *wind-up* (*подготовка*). See the word list (§8).
- **The subject is the champion**, left out where the sentence still reads ("Slams the ground ahead…"), or *she*/*he*
  as the kit says. No label of the slot in front ("Companion.", "Ultimate."): the card's key says it, and R is not
  always a companion (ADR 0036).
- **A status is its tag** (`[stun]`), not an adjective next to it ("stunned"). A mechanic, another button or a companion
  is a `*term*`.

The blurb (two lines in the menu) may have a voice: it says who the champion is. The rest of this guide still
applies to it: its terms (§5), no English word but a name in a translation (§7).

## 2. Order

1. What the press does: the wind-up if it has one, its shape and reach. `After a {0.3 s} wind-up, an axe chop straight ahead`.
2. What it does to whom it hits: damage, statuses, a shove. `: {13 damage}, [slow] {30%} for {1 s}`.
3. The conditions: a wall slam, the companion, a charge, what an ally gets. One clause each, most common first.

Cut what the player cannot use: how it looks, why it exists, what it is like. Never put two values side by side ("up to {13 m} {1 s} later"): they read as one; a word goes between them.

An **EX version** says only what is different, and names its button: `As *Fake Out*; the copy that breaks also leaves a
cloud of feathers within {3 m}: …`. It is read just under its button's text, never alone.

## 3. Numbers

Every number goes in a `{value}` with its unit; the unit gives it its colour (damage, time, healing). Each one is one
of the champion's own numbers. In `description.test.ts`, list the exact field and unit for each numeric
claim in English reading order. Keep claims of the same unit in the same order in Russian. When changing
a mechanic, check the conditions and both descriptions against the simulation.

| English | Russian | |
|---|---|---|
| `{11 damage}` | `{11 урона}` | damage |
| `{35 health}` | `{35 здоровья}` | healing |
| `{0.8 s}` | `{0,8 с}` | time (Russian: decimal comma) |
| `{25%}` | `{25%}` | a share |
| `{8 m}` | `{8 м}` | a distance (§4) |
| `{4}` | `{4}` | a count |

## 4. Distances: in metres

The player sees them: while the pointer rests on a slot in a fight, the floor shows the button's reach round the
champion and the area it strikes (`render/reach.ts`, `render/ReachPreview.ts`), read off the same data.

A distance is said in metres: `{8 m}`, `{8 м}`. It is one of the ability's own distances (a range, a radius, a wall's
length, a shove, how far a blink goes, blind's sight), exactly or rounded to the half metre (`{1 m}` for a radius of
1.15 m). A companion command may say its companion's.

What to give, when the ability has it:

- **A shot or a thrown thing: its range**, in brackets after the noun. `A paper dart ({10 m}): {10 damage}.`
- **An area: its radius**, said as "within". `{7 damage} to every enemy within {3 m}.` / `{7 урона} всем врагам в радиусе {3 м}.`
- **A blink or a dash: how far.** `Blinks {5 m}.` / `Переносится на {5 м}.`
- **A shove: always, where the description names its `*Knockback*`.** `*Knockback* {3 m}` / `*отбрасывание* на {3 м}`.
  It is what the player plans a wall slam by. A shove of fewer than 2.25 m (`KNOCKBACK_WEAK`, `rules.impact.minShove`)
  makes no impact on a wall: say `{weak}` before it (`a {weak} *Knockback* {2 m}`, `{слабое} *отбрасывание* на {2 м}`).
  Not "light": that is Lune's status, which can make a weak shove strong (0.5 m a stack).

Do not give a metre the player cannot use (a projectile's own width, how far behind the target a carry ends) unless the
kit is about it. The old scale of words ("mid range", "a wide circle", "недалеко") is gone: a test refuses it.

## 5. Terms

A `*term*` is a mechanic (`*Knockback*`, `*Wall slam*`, `*Unstoppable*`, `*Airborne*`, `*Immaterial*`), another button of the kit (`*Quick Feather*`),
or its companion (`*Double*`). Name a button exactly as its card is headed. Do not make a term of an ordinary word.

## 6. Length

A description fits the menu's four-line panel: `DESCRIPTION_MAX_LENGTH` (170) characters of plain text in English, 20
more in Russian (`fit` in `apps/client/src/i18n/languages.ts`). A blurb is 40–95 characters in either language. Aim for two lines about how the champion fights.
Too long: cut a condition the player meets rarely before you shorten the words of the main one.

## 7. Russian

The Russian text is written for a Russian player, not word for word from the English. Same register as §1: plain,
precise, a rule card.

- **Same substance.** The same numbers, metres, statuses and terms as the English (`i18n.test.ts` compares them).
  Word order and sentences may differ.
- **Terms in Russian.** A mechanic is said in Russian: `*отбрасывание*` (Knockback), `*удар о стену*` (Wall slam),
  `*неудержимость*` (Unstoppable), `*в воздухе*` (Airborne), `*бесплотен*` (Immaterial): the forms are in `apps/client/src/i18n/ru/terms.ts`. **A companion is said as the
  Russian noun it is**: `*двойник*` for Double, in the descriptions and the blurb; its forms go in the champion's file
  (`terms` in `ru/champions/<id>.ts`, lower case, every case the text uses). Its card is still headed by its English
  name, which is the button's name.
- **Names stay English**: champions and buttons (`*Quick Feather*`, `*Fake Out*`), as on the cards. A status stays its
  tag (`[blind]` draws BLIND). Anything else in Latin letters is a word left untranslated, and the test fails on it.
- **Units and numbers**: `с`, `урона`, `здоровья`, `м`, a decimal comma (`{0,8 с}`, `{2,5 м}`).
- **No calques and no bubble words**: not *лопает*, *лопнувший*, *оказывается*, *вдруг*, *словно* (`RU_NARRATIVE_WORDS`).

Before and after (Fake Out):

> ~~{0,8 с} первое прямое попадание лишь лопает её без урона: оказывается, это был *Double*, а она стоит на его месте.~~
>
> {0,8 с}: первое прямое попадание вместо неё уничтожает *двойника*, без урона, и она встаёт на его место.

## 8. Word list

One word for one thing, in every kit. Add a row when a new mechanic needs one.

| English | Russian | |
|---|---|---|
| wind-up | подготовка (`после подготовки {0,3 с}`) | the time before an ability goes off |
| blink | переносится, перенос | an instant move |
| dash | рывок | a move over time |
| range | дальность (`дальность {10 м}`), or the metres in brackets | how far a shot flies |
| within {3 m} | в радиусе {3 м} | an area round a point |
| breaks (a copy, a wall raised by an ability) | исчезает, разрушается | what a hit does to it |
| enemy / ally | враг / союзник | |
| direct hit | прямое попадание | a shot that hits, not an area |
| cooldown | перезарядка | |
| hold to charge | удерживайте, чтобы зарядить | |
| channel | поддерживаемое умение | held for its time, ends if interrupted |
| heals {8 health} | лечится на {8 здоровья} | healing always carries its unit |
| *Airborne* | *в воздухе* не достать | a jump (ADR 0067): nothing reaches it from the take-off to the landing. Not "неуязвим": that is the status `[invulnerable]` |
| *Immaterial* on the way / as she fades out | на ходу *бесплотен* / пока исчезает, *бесплотна* | immaterial frames (ADR 0047): said once, where the frames are; an EX with the same frames does not repeat it |

## 9. Details: Alt in a fight, the kit sheet in the menu

A kit has more rules than its descriptions have room for. A button's `details` (`AbilityCommon.details`, and the
language's `details` by ability id) are what the description leaves out: up to `DETAILS_MAX_LINES` lines, a rule each,
shown under the description: in a fight on the card over a slot while Alt is held, in the menu on the kit sheet that Tab
opens over the portrait.

- **A rule the player can use**, most useful first: what happens to R's thing, to an ally, to the orb; what it does when
  it hits nobody, a wall, wood; what ends it, what does not; a limit; what it does *not* do where a player would guess
  that it does.
- **Never the description over again**, and nothing true of every fight (what a wall slam is, what a status does: the
  words say it themselves). The walking speed through a wind-up and the shot's speed are added by the code
  (`abilityFacts`), and what works with R by its links.
- **Checked against the simulation**, not the data alone: read the code the field runs through.
- A whole sentence in the voice of §1, at most `DETAIL_MAX_LENGTH` characters (40 more in Russian); numbers, statuses
  and terms marked as in a description, every number the champion's own. Every button has at least one; an EX version
  only when it has a rule of its own.
- When a description strains at its length, the rarer condition moves here.

## 10. What the tests hold

- `packages/content/src/content.test.ts` ("ability descriptions"): every number marked and the champion's own; every
  `{… m}` one of the ability's distances; a named `*Knockback*` gives its metres, a weak one says `{weak}`; no word of
  the old distance scale; no `NARRATIVE_WORDS` (`rich.ts`); no two values side by side; a capital at the start, a full stop at the end; the length.
- `apps/client/src/i18n/i18n.test.ts` (per language): the same numbers, metres, statuses and terms as the English
  (terms read through the language's glossary); metres in the language's unit; no Latin word in the prose but a name
  or a key; no term of the glossary left in English; the champion's glossary holds only its own terms; no word of the
  language's narrative list; no two values side by side; the length; the blurb and role keep only names in Latin letters.
- `i18n.test.ts` also names a translation whose English changed since it was made: redo it, then `pnpm i18n:sync`.

Checklist for a new or changed description: §1 read aloud (would a referee say it?), §2 order, numbers and metres
from the data, the Russian redone from the new English, `pnpm check`.
