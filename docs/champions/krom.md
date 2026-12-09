# Krom — Mason, melee

> id `cairn` · data [`packages/content/src/champions/cairn.ts`](../../packages/content/src/champions/cairn.ts),
> the Boulder in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/scenario.test.ts` ("Krom"), `packages/sim/src/charge.test.ts` (Ram, Boulder),
> `packages/sim/src/eSkills.test.ts` ("Krom's Fault Line") · status: art and playtested, HP 240

He rebuilds the arena to suit him and drives the enemy into it: with every wall of the arena fixed, he is the one who
changes its geometry (walls, a furrow, a ring of walls, a rolling Boulder). The toughest champion. No stun of his own:
his damage is in his maul and in slams.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Maul | A blow into the ground on a circle in front of him (from under his feet to 3.8 m ahead). Charged every 6 s and by Stoneskin: a slower, heavier blow that roots. Bats crates away; knocks the resting Boulder on, at the cursor | Wind-up 0.5 s (move ×0.75), r 1.8 m centred 2 m ahead, 16 dmg, cd 0.45 s. Charged: wind-up 0.6 s, r 2.2 m, 20 dmg + root 0.6 s; the charge waits 30 s. Boulder sent 6 m at the cursor |
| RMB | Raise Wall | A wall across the aim. Blocks shots, can be slammed into, breaks | Wind-up 0.35 s (move ×0.7), up to 7 m away, 4 m wide, 40 HP, 4 s, at most 2 (a third crumbles the oldest), cd 8 s |
| Space | Ram | A charge, held to go further, its path drawn during the wind-up. Carries the first enemy to the end and 1.5 m further, into whatever stands there. Into the resting Boulder: it rolls on and the charge ends there | Wind-up 0.5 s (move ×0.6). 2 m on a tap, 7 m held 0.9 s from the press, 0.4 s at full length. 12 dmg. Boulder rolls 8 m along the charge. cd 8 s |
| Shift+Space | Landslide (EX) | The same held charge, longer, and *Unstoppable* from the start of the wind-up to the end of the charge | 25 energy. 2–11 m, 0.5 s at full length |
| Q | Stoneskin | A brace: no damage, no control, no movement; then a blast round him. A shield from the start, and the Maul is charged at once | 1.2 s. Then r 3 m: 6 dmg + knockback 3 m. Shield 25 for 3.5 s. cd 10 s |
| E | Fault Line | A shock along the ground that pushes enemies out to the side they stand on (one fixed side for whoever stands on the line), then a furrow on the line | Wind-up 0.45 s (move ×0.2), 10 m long; within 1.2 m: 14 dmg + light knockback 2 m (no slam). Furrow 0.8 m wide, opens 0.25 s later, lasts 3 s. cd 9 s |
| R | Boulder | Companion, 55 HP. Curls up while R is held, turned to the cursor, its path drawn and growing, then rolls in a straight line, bouncing off walls. Then lies as solid cover. Hold to charge ([ADR 0027](../adr/0027-hold-to-charge.md)) | 25 energy. Curls at least 0.2 s; 4 m on a tap, 12 m held 0.8 s; 20 m/s, slowing over its last 2 m to a quarter of that; 2 bounces, each +4 m. 14 dmg + knockback 4 m. Lies 5 s. cd 12 s |
| X | Colosseum | A closed ring of stone walls round a point. At the edge of the arena the arena wall closes the ring | 100 energy, wind-up 0.4 s (move ×0), up to 3 m away, r 4.5 m, ten pieces of 40 HP, 4.5 s |

The furrow: no body walks, dashes, charges, rolls or scurries across it, his own and his ally's included. Shots, sight,
leaps and flight pass over it. It has no health and cannot be broken. Whoever still stands in its line when it opens is
set beside it, not slammed.

## How it plays

- **Billiards.** The Boulder is a ball after it stops: while it lies, the Maul knocks it 6 m at the cursor (a cursor
  short of it or behind it counts as half the roll ahead along his aim, so the way never jumps) and the Ram 8 m along
  the charge. Sent straight away from him, as it first was, it went the opposite way to the cursor: moving the cursor
  right moved the circle right, so the Boulder lay further left in it. It rolls as before (14 dmg, 3 m knockback, two bounces) without curling up, and its 5 s keep
  running. A wall raised at an angle sends it round a corner into the enemy, and the enemy into something solid. This
  is why the Maul is a blow into the ground and not a cone: a Boulder lying in front of him is something to hit.
- **The charged Maul keeps a foe in reach.** No basic attack of his slows; every 6 s (and after Stoneskin) the root
  holds a foe where the Ram or the Boulder finds it. Its longer, two-handed wind-up shows it coming. The charge clock
  stands while he is charged; the tag over him and a gold ring on the slot say so.
- **The furrow is a wall laid flat.** It is solid to bodies, so a Ram, a Stoneskin or a knocked-on Boulder that throws
  someone against it slams them (Fault Line's own shove is light: it moves them off the line and slams nobody), and the Boulder banks off it (each bounce counts toward its two). With Raise Wall
  across its end it makes a corner; inside a Colosseum it cuts the ring in half.
- **Raise Wall and the furrow do different jobs.** The wall is cover: it stops shots and sight, has health, is placed
  at range across the aim, stands 4 s. The furrow is a fence: it stops only walking, cannot be broken, starts at his
  feet and runs along the aim, comes with a shove, lasts 3 s. His answer to a kiter is to cut the path they kite along.
- **Stoneskin is the answer to a Leap or a Meteor**, and its shield stays on him for 2.3 s after the brace.
- **Landslide is his way to a ranged champion.** An 11 m carry ends in a wall more often than not, so its range is the
  number to watch.
- **The Colosseum's slams are a wall's, no harder** (`slamMultiplier` 1). Anyone can be slammed into its walls, Krom
  included.
- **Against him**: stay out of the charged Maul's circle, kill or avoid the Boulder (55 HP, +20 energy for the
  killer), and keep out of lines that end at a wall when the Ram is up.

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
