# Ferro

**Throw discs through the enemy, then choose what they come back to.**

Ferro is a magnetic automaton with 190 health: a core held in copper plates by a cyan field. Every disc he throws flies
out through enemies, stops, and flies back, hitting again on the way. Where it flies back to is the kit: to him, to his
Core when it is out, or to an enemy he has magnetised.

## Kit

| Key | Ability | Effect | Cooldown |
| --- | --- | --- | --- |
| LMB | Disc | 0.3 s wind-up. A disc flies 10.5 m through enemies for 8 damage, waits 0.25 s and returns for 6 damage. | 0.4 s |
| RMB | Polarity | 0.7 s wind-up. A heavy disc flies 13 m for 8 damage, waits 0.45 s, shows its way back for 0.3 s, then returns for 12 damage and a 3.5 m knockback. | 6.5 s |
| Space | Disassemble | Blink up to 6 m, immaterial for most of the 0.35 s wind-up. Enemies within 2.5 m of where he left get MAGNET for 2.5 s. | 7 s |
| Q | Plating | A 12 shield for 3 s. Enemies within 2.5 m are pushed back a weak 1.5 m and get MAGNET for 2.5 s. Each disc he catches himself adds 4 to the shield, up to 3 times. | 9 s |
| E | Flux | 0.5 s wind-up. A field 6 m across, up to 8 m away, for 3 s. On first contact each enemy gets GROUND for 1.5 s and a 50% SLOW for 1 s. | 9 s |
| Shift + E | Flux Gate | 25 energy. Flux 7 m across, magenta. Enemies also get MAGNET for 2.5 s. Each ally who crosses it, Ferro included, gets a 10 shield for 2 s. | Shared with Flux |
| R | Core | 25 energy. Sends the Core (30 health) up to 10 m away for 5 s. Press again to recall it. | 12 s |
| X | Singularity | 100 energy, 0.55 s wind-up. Five discs 20° apart fly 12 m and return after 1 s. The first to hit an enemy deals 30 damage and ROOT for 0.6 s, the rest 8 each. | Energy |

**Where a disc returns.** When a disc turns back it picks, in this order: the magnetised enemy nearest to it, his Core
if it is out, Ferro. The point is fixed at that moment, as every return is: whoever it flies at can step out of the way.
A disc drawn by an enemy is not caught by anyone, so it adds nothing to Plating.

**MAGNET** is Ferro's own status (a ring at the feet, magenta). It stops nothing its bearer does; it only draws his
returning discs. Plating, Disassemble and Flux Gate put it on.

## Playing the field

- A disc thrown past an enemy comes back through them anyway once they are magnetised: throw wide, magnetise, and the
  return lands from a side they were not watching.
- Disassemble away from a diver: the diver is magnetised where Ferro left, and every disc already out turns on them.
- Plating is the answer to a melee champion on top of him: the shove buys a step, the shield holds, and the magnet
  makes his next discs come back into them. Catching his own discs instead strengthens the shield; the two pull against
  each other.
- A magnetised enemy pulls the Singularity's whole fan to one point: five discs through one body, if it stays there.
- Flux Gate laid between him and the enemy shields whoever retreats through it and magnetises whoever chases.

## Open

- MAGNET lasts 2.5 s wherever it comes from; whether that is too long with a 0.4 s disc is for playtests.
- A disc drawn to a magnetised enemy hidden in the fog flies toward where they are, which tells Ferro's side where that is.
- Shields replace each other: Flux Gate's 10 replaces a bigger Plating shield on Ferro if he walks through his own gate.
  Discs he catches add to the gate's shield too (it is his).

## Look

Cyan field (`#18efd8`) and copper plates (`#ff9657`); MAGNET and Flux Gate in magenta (`#ff2e9a`).

[Champion data](../../packages/content/src/champions/ferro.ts) · [Simulation scenarios](../../packages/sim/src/ferro.test.ts)
