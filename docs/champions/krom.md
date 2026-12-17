# Krom — Mason, melee

> id `cairn` · data [`packages/content/src/champions/cairn.ts`](../../packages/content/src/champions/cairn.ts),
> the Boulder in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/scenario.test.ts` ("Krom"), `packages/sim/src/charge.test.ts` (Ram, Boulder),
> `packages/sim/src/eSkills.test.ts` ("Krom's Fault Line") · status: art and playtested, HP 240

He rebuilds the arena to suit him and drives the enemy into it: with every wall of the arena fixed, he is the one who
changes its geometry (walls, a furrow, a ring of walls, a rolling Boulder). Fault Line stuns before the furrow opens. He can use the opening to set up a wall slam.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Maul | Strike a circle centred 2 m ahead. Tall hard walls block the strike. Bats crates away and sends the resting Boulder 6 m toward the cursor. | Wind-up 0.6 s at 65% movement, radius 1.8 m, 16 damage, cooldown 0.5 s. POWER every 5 s or when Stoneskin breaks. POWER lasts until release. It winds up for 0.9 s at 40% movement, roots for 0.6 s and deals 26 damage at the centre falling linearly to 12 at 2.8 m. |
| RMB | Fault Line | Leap in place after 0.16 s. Ground effects pass underneath until impact. Shots can still hit. On landing, stun enemies and shove them sideways. A furrow opens 0.25 s later. | Wind-up 0.8 s, length 11 m, hit half-width 1.2 m, 16 damage, 0.6 s stun, 2 m weak shove. Furrow width 0.8 m, duration 3 s. Cooldown 9 s. |
| Space | Ram | Hold to charge. Carry the first enemy hit to the end and 1.5 m further. Hitting the resting Boulder sends it rolling 8 m and ends the dash. | Minimum wind-up 0.3 s at 20% movement. Reach 2 m on tap or 8 m after holding 0.4 s from the press. Full dash lasts 0.4 s. 10 damage, cooldown 8 s. |
| Shift + Space | Landslide (EX) | Longer Ram with control immunity through wind-up and dash. | 25 energy, range 2–11 m, 0.5 s at full length. |
| Q | Stoneskin | Brace in place with a 30 HP shield and control immunity. Damage that breaks the shield grants POWER. Excess damage hits health. | Shield and immunity last 1 s. Control immunity continues if the shield breaks early. Cooldown 10 s. |
| E | Raise Wall | Raise solid cover across the aim. The wall blocks shots and can take slams. | Wind-up 0.35 s at 70% movement. Up to 7 m away, width 4 m, 40 HP, duration 3 s. Two charges, one restored every 9 s. |
| R | Boulder | Hold to roll a 55 HP boulder. After rolling it lies as solid cover for 5 s. | 25 energy. Curls for at least 0.2 s. Range 4 m on tap, 11 m after 0.8 s. Two bounces add 3 m each. 12 damage and 4 m knockback. Cooldown 12 s. |
| X | Colosseum | Raise a ring of spiked stone walls. The arena boundary closes gaps near the edge. | 100 energy, stationary wind-up 0.4 s, range 3 m, radius 4.5 m, ten segments of 40 HP, duration 4.5 s. |

The furrow: no body walks, dashes, charges, rolls or scurries across it, his own and his ally's included. Shots, sight,
leaps and flight pass over it. It has no health and cannot be broken. Whoever still stands in its line when it opens is
set beside it, not slammed.

## How it plays

- Hit the resting Boulder with Maul or Ram to send it rolling again. Its remaining lifetime keeps running.
- The charged Maul roots enemies across its whole circle. Aim the centre for maximum damage.
- Aim Fault Line along an escape route. Place a wall across the end of the furrow to make a corner.
- Save Stoneskin for a heavy attack. A partial hit or an expired shield gives no POWER.
- A slam into a Colosseum segment adds the standard spike damage, including when Krom hits it. Other walls inside the ring keep their own damage.

## Open

- Is a 3 s fence too little to matter, or too much (the furrow is a large share of the arena's width)?
- Should the furrow (and his walls) block his ally in 2v2?
- Does Fault Line's side shove read, or do people expect it to throw along the line? Light since its knockback went
  to 2 m: is it still worth the button without a slam of its own?
- What do people do with knocking the Boulder on, beyond the cases where it happens to lie between him and the enemy?

## Look

Model `assets/characters/cairn.glb`; his two Maul clips (the plain swing and the two-handed charged blow) are keyed by
hand so that the maul's head lands flat in the middle of the circle. The Boulder is a rock with plates on a round back,
built in code. All his effects are in code, as stone (`render/vfx/`): the Maul splits the ground in cracks of his light
(`Maul.ts`), a seam of light raises the wall (`RaiseWall.ts`), a bow wave and a scrape for the Ram and slabs for
Landslide (`Ram.ts`), slabs and runes round Stoneskin (`Stoneskin.ts`), a crack of light and a trench for Fault Line
(`FaultLine.ts`), a scrape and dust behind the rolling Boulder (`Boulder.ts`; the rock turns over about its own middle, eases round on a
bounce, squashes on a knock and settles upright when it stops, `Units.ts`), rings and runes for the Colosseum
(`Colosseum.ts`).

Voiceover: slow and unhurried, every line drawn out with pauses, never loud except the Colosseum, which he roars; in the
voice Mossbeard (`audio/voice/packs/cairn.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
