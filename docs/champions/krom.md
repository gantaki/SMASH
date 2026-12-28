# Krom — Mason, melee

> id `cairn` · data [`packages/content/src/champions/cairn.ts`](../../packages/content/src/champions/cairn.ts),
> the Boulder in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/scenario.test.ts` ("Krom"), `packages/sim/src/charge.test.ts` (Ram, Boulder),
> `packages/sim/src/eSkills.test.ts` ("Krom's Fault Line") · status: art and playtested, HP 230

He rebuilds the arena to suit him and drives the enemy into it: with every wall of the arena fixed, he is the one who
changes its geometry (walls, a ring of walls, a rolling Boulder). Fault Line stuns on impact. Its own shove is weak and slams nobody unless they carry Lune's light: he follows it up with Ram, the Boulder or a charged Maul.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Maul | Strike a circle centred 2 m ahead. Tall hard walls block the strike. Bats crates away and sends the resting Boulder 6 m toward the cursor. | Wind-up 0.6 s at 65% movement, radius 1.8 m, 16 damage, cooldown 0.5 s. POWER every 5 s or when Stoneskin breaks. POWER lasts until release. It winds up for 0.9 s at 40% movement, roots for 0.6 s and deals 26 damage at the centre falling linearly to 12 at 2.8 m. |
| RMB | Fault Line | Leap in place after 0.16 s. Ground effects pass underneath until impact. Shots can still hit. On landing, stun enemies and shove them sideways. | Wind-up 0.8 s, length 11 m, hit half-width 1.2 m, 16 damage, 0.6 s stun, 2 m weak shove, 3 s barrier. Cooldown 9 s. |
| Space | Ram | Hold to charge. Carry the first enemy hit to the end and 1.5 m further. Hitting the resting Boulder sends it rolling 8 m and ends the dash. | Minimum wind-up 0.3 s at 20% movement. Reach 2 m on tap or 8 m after holding 0.4 s from the press. Full dash lasts 0.4 s. 10 damage, cooldown 8 s. |
| Shift + Space | Landslide (EX) | Longer Ram with control immunity through wind-up and dash. | 25 energy, range 2–11 m, 0.5 s at full length. |
| Q | Stoneskin | Brace in place with a 30 HP shield and control immunity. Damage that breaks the shield grants POWER. Excess damage hits health. | Shield and immunity last 1 s. Control immunity continues if the shield breaks early. Cooldown 10 s. |
| E | Raise Wall | Raise solid cover across the aim. The wall blocks shots and can take slams. | Wind-up 0.35 s at 70% movement. Up to 7 m away, width 4 m, 40 HP, duration 3 s. Two charges, one restored every 9 s. |
| R | Boulder | Hold to roll a 55 HP boulder. After rolling it lies as solid cover for 5 s. | 25 energy. Curls for at least 0.2 s. Range 4 m on tap, 11 m after 0.8 s. Two bounces add 3 m each. 12 damage and 4 m knockback. Cooldown 12 s. |
| X | Colosseum | Raise a ring of spiked stone walls. The arena boundary closes gaps near the edge. | 100 energy, stationary wind-up 0.4 s, range 3 m, radius 4.5 m, ten segments of 40 HP, duration 4.5 s. |

After the sideways shove (0.25 s), the ridge blocks ground movement for 3 s. A knockback into it causes a slam. Shots, sight and leaps pass over it. The crystals sink and the crack fades over the last 0.5 s.

## How it plays

- Hit the resting Boulder with Maul or Ram to send it rolling again. Its remaining lifetime keeps running.
- The charged Maul roots enemies across its whole circle. Aim the centre for maximum damage.
- Aim Fault Line along an escape route. The line runs under walls, so it reaches an enemy behind one.
- Save Stoneskin for a heavy attack. A partial hit or an expired shield gives no POWER.
- A slam into a Colosseum segment adds the standard spike damage, including when Krom hits it. Other walls inside the ring keep their own damage.

## Open

- Does Fault Line's side shove read, or do people expect it to throw along the line? Weak since its knockback went
  to 2 m: is it still worth the button without a slam of its own?
- What do people do with knocking the Boulder on, beyond the cases where it happens to lie between him and the enemy?

## Look

Model `assets/characters/cairn.glb`; both Maul swings use the two-handed slam. The short overhead cut and POWER reach ground contact on release. The jade details share a palette and geometry in `render/vfx/jade.ts`.

- Maul spreads fine jade cracks. POWER adds jade fangs and throws debris that bounces off the ground and walls for 0.9 s (`Maul.ts`). Fault Line leaves a raised jade ridge (`FaultLine.ts`).
- Ram and Landslide wind up on the left knee with the right foot forward. Jade streaks gather at the grounded hammer head (`FaultCharge.ts`). Ram trails light. Landslide adds two rows of short crystals and a central fissure (`Ram.ts`).
- During Stoneskin, Krom plants the hammer head on the ground with both hands on the handle. Jade fissures light up his armour. The glowing seals disappear when its shield breaks. The slabs stay until control immunity ends (`Stoneskin.ts`).
- Raise Wall has a flat jade inlay. Colosseum has long jade teeth on both faces of each segment (`World.ts`).
- He calls the Boulder with a stamp and an open hand that draws it up out of the floor (the `call` clip, `actionClips.ts`). It rolls with short jade spikes (`Units.ts`). Jade sparks and dust trace its path (`Boulder.ts`).

Voiceover: slow and unhurried, every line drawn out with pauses, never loud except the Colosseum, which he roars; in the
voice Mossbeard (`audio/voice/packs/cairn.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
