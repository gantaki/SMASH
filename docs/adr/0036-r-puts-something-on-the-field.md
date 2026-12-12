# ADR 0036: R puts something on the field: not necessarily a companion

Status: accepted in December 2026, on the owner's call. A decision about what a slot means; no sim code changed.

## Context

Since ADR 0005 every champion has had "a unique companion" on R, and the documents, the icon recipe and the models all
read that word literally: a creature with a face that is sent somewhere. The first eight kits fit it (a hound, a
wisp, a moth), or nearly (a boulder, a jar, a mine with eyes).

Seven kits were drafted in December 2026, and three of their R's are things: Trill's tuning fork, Tenebra's snuffer over
a wax circle, Rosmar's anchor; two more are hardly creatures (Jana's double of herself, Senba's paper crane that is one
end of a gate). Drawn by the companion recipe, the fork and the snuffer came out with faces and wings: characters made
of objects, which the owner turned down. The slot's meaning, not the drawings, was what was off.

## Decision

1. **R is the ability that puts something on the field.** Not necessarily a companion in the literal sense. As a rule
   it sets something down in the arena: a spirit, a wisp, a totem, a living creature, a thing.
2. **What makes it an R** is what made a companion more than one more ability (GAME_DESIGN.md §5 "R"), said without the
   creature: it has **a physical presence on the field** (it stands, hangs or lies somewhere, both sides see it, and
   as a rule it has health, so it can be answered by killing it or by walking round it), and it has **properties of
   its own that some of the champion's other buttons combine with** (at least two of them, counted as the audit of
   §2.1 counts: what the data makes it do, not a combo any wall or any root would give).
3. **Everything else about the slot stands**: one command, a quarter of the energy bar, a cooldown of 10 to 15 s,
   not on the field until it is called, the price of its death, an extension of the kit and never a second fighter.
4. **A thing stays a thing.** It is not given a face, a voice or a will to make a pet of it: not on its icon
   (ART_STYLE §6: a creature is a portrait, a thing is the object itself), not on its model.
5. **The code keeps the word.** The slot is `companion`, its data a `CompanionDef`, its kind `companionCommand`, the
   unit a `CompanionUnit`; the documents go on saying "the companion" for short. Renaming them would touch every
   file of the sim for no change in behaviour.

## Consequences

- A new kit's R is designed from the kit's sentence, not from "which animal": the design guide (GAME_DESIGN §5) says so.
- Trill's Fork and Tenebra's Snuffer were redrawn as objects. The Snuffer's placeholder model still has wings; nothing
  else that is a thing does.
- Ability descriptions still open an R with "Companion." as they open an ultimate with "Ultimate.": the word names the
  slot there. If it reads wrong on a fork or an anchor in play, it is one word to change on fifteen descriptions.
- The interface says what R does in these terms (the Controls tab of the settings, a loading tip).
