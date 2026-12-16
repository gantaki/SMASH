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
| Shift + RMB or F | Crosscut | 25 energy. Two discs fly on arcs and meet at a small circle 13 m ahead. Each deals 10 on the way out. Both hitting the same enemy on that leg apply MAGNET for 3 s. After 0.45 s they return for 4 each, without a shove. | Shared with Polarity |
| Space | Disassemble | Blink up to 8 m, immaterial for most of the 0.35 s wind-up. Enemies within 3 m of where he left get MAGNET for 2.5 s. | 7 s |
| Q | Plating | A 12 shield for 3 s. Enemies within 2.5 m are pushed back a weak 1.5 m. Each disc he catches himself adds 3 to the shield, up to 3 times. | 9 s |
| E | Flux | 0.5 s wind-up. A field 6 m across, up to 8 m away, for 3 s. On first contact each enemy gets a 50% SLOW for 1 s and MAGNET for 2.5 s. | 9 s |
| Shift + E | Flux Gate | 25 energy. Flux 8 m across, thicker, magenta, and GROUND for 1.2 s as well. Each ally who crosses it, Ferro included, gets a 10 shield for 2 s. His discs that fly through it turn magenta: 3 more damage on every hit, both ways, and MAGNET on whoever they hit. | Shared with Flux |
| R | Core | 25 energy. Sends the Core (30 health) up to 10 m away for 5 s. Once deployed, slows enemies within 4 m by 30% at the edge up to 60% within 1 m. Press again to recall. On recall or expiry, each disc caught grants 3 shield for 3 s, uncapped. | 12 s |
| X | Singularity | 100 energy, 0.55 s wind-up. Five discs 20° apart fly 12 m and return after 1 s. The first to hit an enemy deals 28 damage and ROOT for 0.6 s, the rest 6 each. | Energy |

**Aim.** The cursor sets direction only. Disc, Polarity and Crosscut fly their full range unless blocked.

**Where a disc returns.** When a disc turns back it picks, in this order: the magnetised enemy nearest to it, his Core
if it is out, Ferro. The point is fixed at that moment, as every return is: whoever it flies at can step out of the way.
A disc drawn by an enemy is not caught by anyone, so it adds nothing to Plating.

**MAGNET** is Ferro's own status (a ring at the feet, magenta). It stops nothing its bearer does; it only draws his
returning discs. Crosscut, Disassemble, Flux, Flux Gate and a disc through Flux Gate put it on. Plating does not: the shield is
fed by discs he catches, and a magnet takes them away from him.

**What the other side sees.** A disc is a skill-shot: the enemy gets no telegraph of it, nor of the way back the heavy
disc and Singularity mark before they return (that line is his own side's). They read the disc stopping and turning,
and the sound of the lock. Flux and Flux Gate are areas on the ground and are drawn for everyone.

**Core catches.** Each disc must reach the Core. A fan can give five catches. A disc headed for a marked enemy
cannot be caught, even if it overlaps the Core. The field stops on recall. A destroyed Core loses its stored catches.
A return without catches leaves existing shields alone. With catches the shield follows the usual replacement rule.

## Playing the field

- A disc thrown past an enemy comes back through them anyway once they are magnetised: throw wide, magnetise, and the
  return lands from a side they were not watching.
- Disassemble away from a diver: the diver is magnetised where Ferro left, and every disc already out turns on them.
- Plating is the answer to a melee champion on top of him: the shove buys a step and the shield holds while he
  catches his discs. A magnet he has put on someone pulls those discs away from him, so the two pull against each
  other: magnetise to deal damage, keep the enemy clean to grow the shield.
- A magnetised enemy pulls the Singularity's whole fan to one point: five discs through one body, if it stays there.
- Flux Gate laid between him and the enemy shields whoever retreats through it, grounds whoever chases, and every
  disc he throws through it comes back into whoever it hit.

- Place the Core on a retreat path to slow pursuit. Recall early to cash in catches before the enemy destroys it,
  or leave it out to cover the retreat and collect more discs.

## Open

- MAGNET lasts 2.5 s or 3 s from Crosscut; whether that is too long with a 0.4 s disc is for playtests.
- A disc drawn to a magnetised enemy hidden in the fog flies toward where they are, which tells Ferro's side where that is.
- Shields replace each other: Flux Gate's 10 replaces a bigger Plating shield on Ferro if he walks through his own gate.
  Discs he catches add to the gate's shield too (it is his).
- A disc through Flux Gate magnetises what it hits and so comes back into it: about 20 damage a basic disc while the
  gate stands. Watch whether that is the gate's whole value.

## Look

Cyan field (`#18efd8`) and copper plates (`#ff9657`); MAGNET and Flux Gate in magenta (`#ff2e9a`).

Ferro hovers with one hand raised. He alternates hands for Disc and stacks three rings for Polarity. His plates separate
during Disassemble, then lock back together. Plating brings the rings in front of him. Flux spreads them sideways and
Flux Gate raises them into a wider arch. The magnetic threads stay connected at the empty socket while the Core is out.
Singularity opens two extra rings into a five-disc fan. A hit briefly knocks the plates out of alignment.
Disc alternates three sound takes. Each Singularity fan plays one lock, one collapse and one catch
when those phases occur, even if its discs arrive on different frames. A quick Core recall can
interrupt the deployment gesture. The Core glow and filings switch off as he falls and return on respawn.
See the [rig and clip guide](../../tools/ferro/README.md) for contact frames and viewer controls.

[Champion data](../../packages/content/src/champions/ferro.ts) · [Simulation scenarios](../../packages/sim/src/ferro.test.ts)
