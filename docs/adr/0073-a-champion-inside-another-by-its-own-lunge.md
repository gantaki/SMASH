# ADR 0073: A champion goes inside another by its own lunge, and a heal is paid for in blood

Status: accepted in January 2027 with Varga's first draft (the concept agreed with the owner on 1 January 2027). Beside
[ADR 0031](0031-inside-another-unit.md) (a unit inside another), [ADR 0059](0059-a-champion-inside-his-own-companion.md)
(a champion in his own jar) and [ADR 0065](0065-a-spirit-that-sits-without-being-inside.md).

## Context

Varga is a support after Bloodline Champions' Blood Priest: she lunges into a body, a foe's to shut it for a moment or a friend's to
be carried by, and her heals cost health unless her hits have paid for them. Three things had no place in the sim: a
champion inside another who did not swallow it, an enemy for a host, and health given up that is not damage.

## Decision

1. **Inside is inside.** In a body she is `UnitBase.inside`, off the field for everything, like whoever is in a mouth or a jar: no hit, zone or status reaches
   her, she holds no dais and is no eye. Nothing that asks `onField` had to learn about her.
2. **One field, three phases, one module.** `ChampionUnit.possess` is a `lunge` (on the field, to be hit and stopped), `in` or `out`
   (a slide past bodies), all in `packages/sim/src/possess.ts`. `endLunge` ends the two outer ones wherever a dash
   ends (a shove, a stun, `endMovement`).
3. **She looks at her host, not the other way round.** Every tick inside asks whether the host is on the field. Dead,
   swallowed, hidden in a jar or flown home, it is not, and she is out where it was. So no other kit has to let her go.
4. **An enemy host is stunned, by the `stun` there is.** Whatever turns or refuses a blow refuses the lunge: a raised
   shield, a fake, `unstoppable` (then she only strikes). Her way out of either is her key again, a second press like every
   other (`secondPressOf`), and the stun she brought ends as she leaves: staying is the hold, leaving is the dash. Where
   she would come out (`possessExit`) is shown to her side alone.
5. **Her own bat is a host she plays** (`intoCompanion`). Her champion stays inside, as in any body, and her input moves the
   bat (`mode: "ridden"`, `bat.ts`): `move` flies it. Its primary winds up and fires her ordinary ranged Blood Orb with a 70%
   cast-move factor. Updated 2 January 2027: when the clamped lunge endpoint is within its three-metre call radius, the bat
   quickly flies to meet it along a clear path. Earlier hosts and walls still stop the lunge. Nobody is turned into a bat, so a stun on it is
   the bat's, its death is not hers, and no other kit had to learn that a champion can change shape.
6. **An enemy can be walked in place of stunned** (`enemy.puppet`). It is a status of its own (`puppet`, `walks: "led"`), read where a
   fear and a lure are: the host walks on its own legs, over the floor as it is, and its keys are not read. Her input is the only thing lent.
7. **Blood is a count on the champion** (`Champion.blood`, `ChampionUnit.blood`, `blood.ts`), drawn by `OnHit.drawsBlood`
   off an enemy champion or the orb. What is `paysBlood` spends all of it and takes health for what is short. That
   health is **not damage**: no shield takes it, nobody is paid for it, and it never kills. The heal cap follows it down, as it
   follows every loss, so paying is not free healing room.

## Consequences

- A new kit that rides or takes over a body can use `possess` with its own numbers; one that leaves its rider on the field is
  ADR 0065's.
- A price in health is a penalty for what was missed, not the cost of a button. The owner took flat health costs off
  Solara; this is the version to compare it with.
- Muran and his glass dome, this placeholder's first kit, are in git history only (e2c253d): a place no enemy
  shot reaches was always best over the dais and the orb.
