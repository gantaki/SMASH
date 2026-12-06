# Chanchu — Toad swallower, support

**A first draft in the game since 2 December 2026** (`packages/content/src/champions/gulp.ts`, `packages/sim/src/mouth.ts`, `packages/sim/src/gulp.test.ts`): starting values from the approved mock-up, a placeholder model built in code, line icons, no portrait, no effects of its own, reused sounds, no voice; **no playtest and no bot batch yet**. HP 215 (205 until 4 December 2026), signature colour `#4d7dff` (a placeholder, not approved). One sentence: **swallows what comes at his friend (a shot, a crate, the friend himself) and decides where it comes out.**

The kit is played on his **mouth** ("A mouth, and being inside" in §2): one thing at a time, shown to everyone.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Spitball | Projectile | Wind-up 0.3 s (move ×0.1), 30 m/s, 10 m, r 0.4, **10 dmg**, cd 0.35 s (15.4 dmg/s) |
| LMB, mouth full | **Spit Out** | `spit` | Wind-up 0.5 s (move ×0), along the aim, cd 0.35 s. A shot flies on as his (several: a fan 10° apart); a crate at 14 m/s; an ally 5 m in 0.4 s, a landing without a blow, `shield` 15 for 2 s; the Tadpole as a shot (§2.1) |
| RMB | **Tongue** | Projectile with `tongue` | Wind-up 0.45 s (move ×0.35), to the cursor, max 9 m, 36 m/s, r 0.4. First enemy on the way: 12 dmg + **dragged 3 m toward him**, never past him, and **he heals 12** (`healsCaster`: Battlerite's Claw of the Wicked). A crate or his Tadpole it reaches, or the ally within 1.2 m of its tip: swallowed. cd 6 s (6.5 until 4 December 2026) |
| Space | Belly Flop | Leap that throws | Up to 7 m in 0.55 s, landing r 2.4 m: 10 dmg + knockback 3 m away from where he lands (slam). Leaps with a full mouth. cd 8 s. His one shove and his one escape |
| Q | **Open Wide** | `maw` | 0.8 s, move ×0.7, an arc of ±60° toward the aim, **reach 2 m**. The first enemy shot into it is swallowed (held, to spit back), which ends the stance; a direct blow that is not a shot, from inside the arc, is negated and its dealer `root`ed 0.8 s. cd 9.5 s |
| Shift + Q | **Wide Open** (EX) | `maw`, `every` | 25 energy. 1.2 s, and every shot into the arc is swallowed; all spat back at once as a fan |
| E | **Bog** | Delayed ground AoE that leaves a zone (data only) | Wind-up 0.3 s (move ×0.6), up to 8 m, r 3 m, opens 0.5 s after the cast, lasts 3.5 s: enemies in it get `slow` 30% and `ground`, put on every 0.5 s for 0.75 s. 0 damage. cd 10 s. The first user of `ground` |
| R | Tadpole | Companion command `ride` | 25 energy, cd 13 s. §2.1 |
| X | **Big Gulp** | `gulp` | 100 energy. Wind-up 0.5 s (move ×0), a cone 4 m, ±45°: every champion in it is inside him for up to 2 s. Radius ×1.4, `unstoppable`, walks ×0.85, cannot cast. Enemies inside: 7 dmg every 0.5 s. Allies: `regen` 10/s. X again or the time up: enemies thrown 5 m along the aim for 10 dmg (slam), allies beside him with `shield` 20 for 2 s. 40 damage taken while full, or his death: everyone out where he stands |

**Simplified against the mock-up, and decided where it was silent** (each is a line to play before it is trusted):

- **The orb cannot be swallowed** (left out as asked). The Tongue hits it like any shot and tugs it (the shove rule).
- **The drag is a tug, not a pull** (`knockback.toward`, as Lune's Undertow): never past him, but something solid on the way is a slam. A true pull (`OnHit.pull`) goes all the way to the puller and does not slam.
- **Open Wide has a reach** (2 m from his centre, his number): "a shot entering the arc" needed a size. A shot caught by the base stance ends the stance at once, so he can spit; melee is swallowed for as long as it lasts.
- **"A melee blow"** is any direct blow that is not a projectile and not a ground strike: a cone, a charge, a roll, a companion's bite, a blast around its caster. Its dealer is rooted wherever it stands.
- **The Tadpole on himself is taken off by a Tongue aimed at his own feet** (within 1.2 m of him); in flight the Tongue ignores it there, or it could never be thrown past himself. Without this a duel has no way to the petrify.
- **The Tadpole's host is the champion of his side nearest the cursor, himself included** (the mock-up read "himself if none"): otherwise he could never keep it with an ally near.
- **A Tadpole spat at nothing is spent** (a miss, a wall, an enemy companion): no bubble, no ride, no death penalty. Dropped from the mouth after 4 s, it rides him for the time it had left. Its ride time does not run while it is in the mouth.
- **The bubble takes all damage in its host's place**, burns and zones included; what a hit carries (a slow, a shove) still lands on the host. A parry on the host does not answer a blow the bubble took.
- **Big Gulp with something in the mouth drops it first** (the mock-up forbids only RMB and Q). It takes enemies as a shove does: not one that no control stops, nor one floating or in the air. With nobody in the cone the bar is spent on nothing.
- **Coughed up** (40 damage, his death): nobody is thrown and the allies get no shield.
- **A swallower that is swallowed** lets go of what it held where it stands.
- **The regen inside heals on the status's own clock**: the first tick comes 0.5 s after it is put on, so 2 s inside give about 15 health, not 20 (and the heal cap holds it back).
- **Bog under a diver** is, for the bot, the generic rule for a delayed circle (on the enemy, eagerly on one that is slowed or held).
- **What the other team sees** of the mouth is everything his own team sees. No sounds of his own, no code effects, no Spine.

What the kit added to the sim: `Champion.mouth` and `mouth.ts`; the kinds `maw`, `gulp`, `spit`; `tongue` on a projectile ability; the companion command `ride` (mode `ride`, `rideOn`, `riderOf`); the status `bubble`; `UnitBase.inside` and `onField` (ADR 0031); `HurtOptions.shot` and `.inside`; events `swallow`, `spit`, `mawBlock`, `companionRide`; bot rules (an open maw at a shot or a swing, the EX below the energy cap or at a volley, the Tongue at a badly hurt ally with an enemy on it and then a leap away and Spit Out on the far side, Spit Out at the target, the Tadpole on whoever was just hit, his own Tadpole licked off and spat at an enemy in reach, Big Gulp at an enemy in the cone and then let go toward something solid).

Open questions: the orb in the mouth; what a swallowed champion's side sees (inside, it is no eye for the fog; a duellist in a Big Gulp has no eye left on the field and so sees the whole arena for those 2 s); whether enemies should read the mouth's content at all; a counter to Big Gulp other than damage (40 in 2 s is a lot to ask of one enemy); whether Spit Out should keep the Spitball's 0.35 s cooldown; his palette and the status colour; his design (two concepts wait in `art-source/characters/gulp/`).

## R (row moved from the companion table in GAME_DESIGN.md)

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Tadpole**, flies | Chanchu | 35 | Drifts (12 m/s) to the champion of his side nearest the cursor within 10 m of him, himself included, and **rides on it for 5 s** inside a bubble: it is inside its host (not a target of its own), and **what would hurt the host hurts the Tadpole instead** (statuses and shoves still land on the host). Burst, it is dead like any companion (15 s, +20 energy to the killer). cd 13 s. A first draft, no playtest | **The Tongue takes it off its host** into his mouth (riding him: aim the Tongue at his own feet). **Spat at an enemy champion** (16 m/s, 9 m, r 0.4) its bubble closes on them: `bubble` 1.8 s with a shield of the health it had left, at most 20, and it is spent without the penalty of a death; **spat past an ally** it rides that ally for the time it had left. Left in the mouth for 4 s, it rides him |
