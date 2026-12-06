# Cairn — Mason, melee

HP 240. Rebuilds the arena to suit him and drives the enemy into it: with every wall of the arena fixed, he is the one who changes its geometry. The toughest; no stun of his own: his damage is in his maul and in slams.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Maul | Ground smash, charges | Wind-up 0.4 s (move ×0.75; 0.45 s until 4 December 2026), then the maul comes down on a circle of r 1.8 m whose middle is 2 m in front of him (it reaches 3.8 m ahead and starts under his feet): 16 dmg, cd 0.45 s. **Charged every 7 s** (`charges`, December 2026; Battlerite's Ulric) **and by Stoneskin**: he is `empowered` (held 30 s), and the next Maul lands 20 dmg + `root` 0.6 s on r 2.2 m: a foe held where Ram or the Boulder finds it, his way of keeping one in reach now that no basic attack slows. **The charged blow winds up 0.55 s** (`empoweredCastTime`, December 2026): two-handed, the maul swung from behind his shoulders, so it is seen coming as the heavier blow it is. His two Maul clips are keyed by hand on his built model (`key_clips.py`, December 2026: the library swing put the maul's head beside his foot, in the air): the head lands flat on the floor in the middle of the circle, on the line of the aim. The clock stands while he is charged; the tag over him and a gold ring on the slot say so. Bats crates away from him (10 m/s: enough to hurt who they reach). **Knocks the resting Boulder on, 6 m away from him** (§2.1) |
| RMB | Raise Wall | Raised wall | Wind-up 0.35 s (move ×0.7), up to 6 m away, 3 m wide across the aim, 40 HP, stands 4 s, at most two (a third crumbles the oldest), cd 7.5 s |
| Space | Ram | Charge, held | **Wind-up 0.5 s** (move ×0.6) with its path drawn on the ground. **Held to go further**: 2 m on a tap, the full 7 m held for 0.9 s from the press (it goes on its own then), at 17.5 m/s. First enemy: 12 dmg, carried to the end of the charge and 1.5 m further, into whatever stands there (the rule's slam). Shoves crates (10 m/s). **Into the resting Boulder: it rolls 8 m along the charge and the charge ends there**, cd 8 s |
| Shift + Space | **Landslide** (EX Ram) | Charge, held, unstoppable | 25 energy. The same wind-up and held charge, 2–11 m (0.5 s at full length), and from the start of the wind-up to the end of the charge **no control takes hold** (no stun, no shove, no root). His way to a ranged champion; an 11 m carry ends in a wall more often than not, so the range is the number to watch |
| Q | Stoneskin | Brace | 1.2 s: no damage, no control, no movement; then r 3 m: 6 dmg + knockback 3 m (slam). **`shield` 25 for 3.5 s** from the start (`self`): the stone stays on him for the 2.3 s after the stance (December 2026: the shields of the supports outlasted his burst). **Charges the Maul** at once (`self`: `empowered`). The answer to a Leap or a Meteor, cd 10 s |
| E | **Fault Line** | Line shock + furrow | Wind-up 0.45 s (move ×0.2), the line and an arrow out to each side drawn. **10 m** along the aim from in front of him; within 1.2 m of the line: 14 dmg + **knockback 2.5 m straight out to the side they stand on** (on the line: one fixed side); crates go the same way. 0.25 s later (the shove has carried them out) **a furrow** 0.8 m wide opens on the line for 3 s: no walking, dashing, charging, rolling or scurrying across it; shots, sight, leaps and flight pass over; solid for a slam (the Ram carries an enemy into it), and the Boulder banks off it. Cannot be broken. cd 9 s |
| R | Boulder | Companion command | See §2.1 |
| X | Colosseum | Ring of walls | 100 energy, wind-up 0.4 s (move ×0), up to 6 m away, r 4.5 m, ten pieces of 40 HP, 4.5 s. A closed arena of stone: every slam inside is a wall's, no harder (`slamMultiplier` 1; it was ×2 until December 2026). At the edge of the arena the arena wall closes the ring |

## R (row moved from the companion table in GAME_DESIGN.md)

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Boulder** | Cairn | 55 | Curls up where it appears for at least 0.2 s and **for as long as R is held** (0.8 s held: the full roll; [ADR 0027](../adr/0027-hold-to-charge.md)), turned to the cursor, its path drawn on the ground and growing, then rolls at 10 m/s in a straight line, 4 m on a tap up to 12 m, bouncing off walls up to twice (each bounce adds 4 m): 14 dmg and a 3 m knockback (slam) to whoever it runs over; then lies there as solid cover for 5 s (blocks movement, enemy projectiles, and triggers slams). **While it lies, Cairn can knock it on**: the Maul sends it 6 m away from him, the Ram 8 m along the charge (and the charge ends there); it rolls as before (14 dmg, 3 m knockback, two bounces), without curling up, and the 5 s keep running: it lies for what is left, or is gone if the time ran out on the way. cd 12 s | **Billiards**: a wall raised at an angle sends it round a corner into the enemy, and the enemy into something solid; a Boulder that has stopped is a ball waiting for the cue |

## E draft (moved from GAME_DESIGN.md "E is control")

**Cairn's Fault Line, a draft** (1 December 2026, the owner's direction: Shatter becomes a furrow that bodies cannot cross and shots fly over, and its blow throws enemies out to either side). It fits his sentence: he is the one who changes the arena's geometry, and this is the first piece of it that cuts the floor instead of standing on it. Starting values:

| | Value |
|---|---|
| Wind-up | 0.45 s (move ×0.5): the line and an arrow out to each side of it drawn on the ground. (Old Shatter: 0.4 s. A shove needs a warning: `content.test.ts`) |
| The shock | **10 m** straight from in front of him along the aim (8 m until 2 December 2026, lengthened at the owner's request). Everyone within **1.2 m of the line**: **16 dmg** + **knockback 2.5 m straight away from the line, to the side they stand on** (on the line itself: to his right, so the rule is deterministic); a wall slam as any shove. Crates are flung the same way |
| The furrow | Opens along the line as the shock passes: **0.8 m wide, 3 s**. **No body walks, dashes, charges, rolls or scurries across it** (theirs or anybody's, his and his ally's too); a blink, a leap and a flight pass over it. **Shots fly over it**, and sight is not cut: it is a crack, not a wall. It has no health and cannot be broken |
| Cooldown | **9 s** (Shatter: 8 s) |

What it does with the rest of the kit:

- **It is solid for bodies, so it is something to slam into**: a Ram that carries an enemy into it slams them, and a Stoneskin or a Maul-knocked Boulder that throws someone against it does too. The furrow is a wall laid flat.
- **The Boulder banks off it** as off a wall (each bounce counts toward its two): billiards on lines he draws himself.
- **With Raise Wall it makes a corner**: wall across the end of the furrow and the enemy on that side has two ways out instead of four. **Inside a Colosseum** it cuts the ring in half.

Why it does not duplicate Raise Wall: the wall is **cover** (it stops shots and sight, has health, is placed at range across the aim, stands 4 s); the furrow is a **fence** (it stops only walking, cannot be broken, starts at his feet and runs along the aim, comes with a shove, lasts 3 s). One answers a ranged kit's shots, the other where anybody can walk.

Budget (§3 "E is control"): a shove, which is free control and needs no rule beyond its wind-up; no stun of his own, which his sentence keeps ("his damage is in his maul and in slams"); terrain for 3 s, which holds nobody, only shapes where they can go. Compared with Shatter it loses the 35% slow and 6 damage, and gains a shove and a fence: his answer to a kiter is now to cut the path they are kiting along, not to slow them.

Edge cases to settle when built: a unit that cannot be pushed out of the footprint (pinned by something within 0.4 m) is placed on the nearest free side, so nobody stands inside a furrow; an unstoppable unit is not shoved, and the furrow does not hold a unit that was already in it until it steps out; the orb is thrown like a body and stopped like one.

Open: is 3 s of a fence too little to matter or too much in a 36 m arena (the furrow is a quarter of its width)? Should it block his ally in 2v2 (the walls do; §8 asks the same)? Does the side shove read, or do people expect it to throw along the line?

Built, it needs: a fence obstacle that blocks movement and not projectiles or sight (obstacles now block both or neither), its shape on the line, the side shove (`knockback` away from a line, a new direction rule beside `toward`), a telegraph, a bot rule (walk round it; aim it along a kiter's path or between the enemy and the dais), and scenario tests (both sides thrown, a slam into it, a Ram stopped by it, the Boulder banking off it, a shot flying over it).
