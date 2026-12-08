# ADR 0059: A champion can hide inside his own companion

Status: accepted in December 2026, on the owner's call (Gochu's Kimchi Jar). Extends
[ADR 0031](0031-inside-another-unit.md) (a unit inside another).

## Context

Gochu's Kimchi Jar rolled at an enemy, knocked them back and then stood as cover: a Boulder in another colour, which
the owner found ordinary and out of the crab's concept. The new jar is a shell: he scuttles into it, is safe and heals
while he is in, and climbs out on his own press straight into Broth Steam. Enemies answer by breaking it, which stuns
him in the spilled brine. Pinch Toss can also throw the standing jar over him at the enemy behind.

ADR 0031 already has a unit inside another (`UnitBase.inside`, `onField`), but only a champion in an enemy's or an
ally's mouth, or a companion riding its host. Here the holder is the champion's own companion, a unit with health of
its own that the other team can kill. Its exit is a press of his own, and the exit plays another of his buttons.

## Decision

1. **The same `inside`, a clock of its own.** Gochu in his jar has `inside` set to the jar's id, so every chokepoint
   of ADR 0031 (`hurt`, `canReceive`, `controllable`, `hittables`, vision, zones, Big Gulp) leaves him alone with no
   new line. What only the jar knows is `ChampionUnit.hide` (`slot`, `time`, `tick`, `left`, `total`). `updateChampion`
   hands a hidden champion to `jar.ts hidden` instead of `mouth.ts carried`.
2. **Content says it once.** The companion command is a new kind, `jar` (`maxRange`, `coverTime`, `spill`, `hide`,
   `toss`). The buttons that use it say so with a flag: `hidesInCompanion` on the Space scurry, `tossesCompanion` on
   the E cone. Both are `COMPANION_LINK_FIELDS`, so the "Works with" lines follow from the data.
3. **The way out is a second press** read by `secondPressOf` like every other (the key and the window come from `hide`,
   open once `minTime` has passed), so the HUD ring and the marker over the head need no client code. `tryCast` asks
   `jarPress` before anything else, as it asks `mouthPress`.
4. **Climbing out plays a button for free.** `playFree(ctx, u, slot)` (`abilities.ts`) fires the base version of a
   slot at once: no wind-up, no cost, its cooldown neither asked nor started. It is only for an exit like this one,
   where the data names the slot (`hide.outSlot`).
5. **The holder lets him out, whatever ends it** (ADR 0031's rule 4): its time (out as by the press), its owner's side
   breaking it (Tteokbokki through it, a body thrown into it, the toss hitting: the spill, no stun) and an enemy
   killing it (`companionDie` calls `breakJar`: the spill and a `brokenStun` stun). The break is one function,
   `breakJar`.
6. **A thrown jar is a companion mode, `toss`**, flying low from where it stood and leaving trail zones. It stops on
   the first enemy (its `onHit`) or on anything `contactAt` calls solid, and breaks there. After a full flight it lands
   and stands again as cover for the time it had left.

## Consequences

- A champion inside his own jar is off the field for his own team as well: no ally's heal or shield reaches him. That
  was accepted, since the jar heals him on its own.
- A kit that puts its champion into something of its own takes these pieces (`inside`, a clock on the champion, a
  press read by `secondPressOf`, the holder letting him out from every end) rather than a status that blocks
  everything (ADR 0031's reasons hold).
- The roll and its knockback are gone from the game: `companionBounce` is no longer emitted by the jar, and Gochu's
  only shove is Pinch Toss.
- Not decided: whether the fog should hide which jar he is in from the other team (now the jar is plain to see, and so
  is the fact that he went in).
