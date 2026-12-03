# Battlerite feel: numbers and how to use them

What Battlerite's own game data says about how it moves, aims and hits, and what to do with it when an ability, a
champion or a rule is made or retuned here. Read with `docs/BATTLERITE_REFERENCE.md` (what its champions do) and
`docs/GAME_DESIGN.md` §2 (the table of what we took and what we did not).

The numbers were read in December 2026 from two files of the shipped game the owner supplied (`Gameplay.go.bin`, the
gameplay object database, and `AbilityCastSettings.sjson`), by field name. They are read, not measured in play: a field
whose meaning was not certain says so. The game's files are not in the repository and must not be added to it.

**These are a reference, not a rule.** Nothing here is copied because Battlerite has it; it is the point a number is
moved from when there is a reason, and the reason goes next to the number (a comment in content, a line in
`GAME_DESIGN.md`). The owner's playtest beats this page, and so does a test of ours.

## 1. Units: compare by ratios

A Battlerite champion runs **3.75 units/s**; ours run **6.6 m/s** (`rules.movement.speed`). Never copy a speed or a
distance as it is: turn it into a multiple of the run speed, or into seconds of walking, and back.

- 1 Battlerite unit ≈ **1.76 m** here (6.6 / 3.75) when a distance must be carried over.
- Times (wind-ups, cooldowns, durations, air time) carry over as they are.
- A basic shot's reach in Battlerite is ≈2 s of walking (7.6 units at 3.75); Fire Bolt's 11 m is 1.7 s here.

## 2. Moving and the camera

| Field | Battlerite | Here |
|---|---|---|
| Run speed | 3.75 units/s, every champion close to it | 6.6 m/s, every champion the same (ADR 0022) |
| Acceleration | 150 units/s²: full speed in **25 ms** | `accelTime` 0.025 |
| Friction | 30/s: a stop in **125 ms** | `decelTime` 0.125 |
| The champion turns to | the cursor (`RotateTowardsAim`) | the same |
| Camera pitch | **66°** | 66° (`GameView.ts` `CAMERA`) |
| Camera follow | `PositionLerpLambda` **6** | `feel.ts` follow 6 |
| Lean toward the cursor | `HorizontalFloatiness` **0.43** of the way | lookAhead 0.43, held to 2.5 m (uncapped it feeds back on itself) |
| Second team | `FlipCameraForTeam2`: the view is turned half round | `turnedView.ts`; never on an arena drawn to be seen from one side |

## 3. Wind-ups, by button

`CastTime` is the wind-up; `PostCastTime` the moment after it fires before the next ability (movement free);
`MoveSpeedFractionCasting` the share of the run speed kept while winding up. Battlerite's slots: M1, M2, Space, Q, E,
R (a second skill), F (the ultimate). Ranges are min / median / max over its 28 champions.

| Button | Wind-up (s) | After it (s) | Move while winding up | Cooldown (s) |
|---|---|---|---|---|
| M1, ranged | 0.07 / **0.3** / 0.45 | 0.05 / **0.1** / 0.35 | 0 / **0.2** / 0.6 | 0 / 0.35 / 6 (a short cooldown, often none) |
| M1, melee | 0.15 / **0.35** / 0.4 | 0.1 / **0.25** / 0.35 | 0.7 / **0.8** / 0.8 | 0–0.15 |
| M2, projectile | 0.3 / **0.7** / 1.6 | **0.2** | 0 / **0.3** / 0.5 | 2 / **5** / 8 |
| Space | **0.1** (up to 0.8) | 0 / 0.2 / 0.5 | 0 (mostly) | 6 / **9** / 11 |
| Q (defence) | **0.1** (up to 0.4) | 0.2 | 0.4 | **8** |
| E, projectile | 0.2 / **0.6** / 0.8 | 0.2 | **≈0** | 6 / **8.5** / 10 |
| E, thrown (lands at a point) | 0.1 / **0.3** / 1.0 | 0.2 | 0.25 | 6 / **8** / 12 |
| F (ultimate) | 0.1 / **0.5** / 2.0 | 0.2 | 0 (mostly) | energy |

Global, from the `Ability` and `AbilityStateSystem` templates:

- **Global cooldown 0.2 s** (`GlobalCooldown`): after one ability, no other starts for 0.2 s. A few skip it
  (`IgnoreGlobalCooldown`: dashes, panic buttons).
- **Cancel cooldown 1 s** (`InterruptCooldown`): our C has the same.
- **Ability queue** (`EnableAbilityQueue`): a press is kept for 0.25 s while the cast in progress has at most 0.25 s
  left or the cooldown at most 0.1 s. We have none (ADR 0023): a deliberate difference, open to revisiting.
- **Lag compensation up to 0.15 s** (`MaxCompensatedLatency`).
- Some quick blows hide the cast bar (`HideCastBar`: swipes, rushes).

## 4. Shots

| Shot | Speed (units/s) | × run speed | Here, at 6.6 m/s |
|---|---|---|---|
| M1 | 17 / 18 / 21 | **4.5–5.6×** | 30–37 m/s |
| M2 | 21 / 24 / 30 | **5.6–8×** | 37–53 m/s |
| E | 18 / 24 / 32 | 4.8–8.5× | 32–56 m/s |
| Ultimate (the one with a speed) | 28 | 7.5× | 49 m/s |

Ranges: M1 6.3–10 units (median 7.6), M2 6–11.5 (9.5), E 7.5–10.5 (9).

What we have (December 2026): a basic shot 26–36 m/s, a skill-shot 30–40, a big one 38–48. A step a tick is at most
0.8 m, which the thinnest wall and the smallest body still catch (`content.test.ts`); faster than ≈48 m/s would need a
swept hit test first.

## 5. Shoves and kills

- **Knockback curve**: leaves at **2.5×** its average speed and eases to a stop (`rules.shove.launch` 2.5,
  `shoveProgress`).
- **Distances**: most of Battlerite's are short, 0.5–1.2 units (0.9–2 m here) in 0.15–0.25 s; the big ones 3–7 units in
  0.25–0.45 s. Ours are longer (3 m in 0.25 s is common) on purpose: walls and slams are what this game is about.
- **A kill slows the game**: 1 s at ≈8% speed, back in the last 0.2 s; the round's last kill 1.8 s at ≈2%. Ours is
  softer by choice (`GAME_DESIGN.md` §6 "Death slow motion").

## 6. What the floor shows

From `AimPreviewSettings`, the preview a player sees of their own aim:

- Colour and strength: aiming **α 0.5**, winding up **α 0.5**, a channel **α 0.15**.
- **An interrupted wind-up flashes**: the preview turns red (`InterruptColorIntense`) and fades over **0.2 s**
  (`PostInterruptDuration`).
- Shapes: circle, line, thick line, cone, leap arc, throw arc, charge.

The basic attack draws nothing on the floor for anyone: it is read off the champion, the cast bar and the sound. Here
(`render/telegraph.ts`): no telegraph for a basic attack (its EX and a Spit Out keep one); every other telegraph is
drawn at 60% of the opacity it is made with, and a circle's edge is about 8 cm wide whatever its radius.

## 7. When you make or retune an ability

1. **Find its row** in §3 and §4: the button it is on, a shot or a thrown area, quick or heavy.
2. **Start from the median**, converted by §1. Move from it for a reason you can write down (readability, a counter,
   the kit's one trait), and write it next to the number.
3. **The heavier the effect, the longer and stiller the wind-up**: a shot that shoves or holds for long is 0.45 s or
   more at 40% speed or less; a big one 0.75 s or more, nearly rooted (`GAME_DESIGN.md` §3 "E is control" rule 3).
4. **A basic attack keeps its rate**: when its wind-up changes, its cooldown moves the other way, so the shots a second
   (and the description's damage a second) stay what they were.
5. **A faster shot needs a longer warning**, not a brighter line: the warning is the wind-up, the animation and the
   sound.
6. **Check the test that holds shots to walls** (`projectiles do not pass through what they should hit`) before
   going past 48 m/s.

## 8. Not taken yet (candidates)

What the data has that we do not, for the owner to decide:

- **The moment after a cast** (`PostCastTime` 0.1–0.25 s) and **the global cooldown** (0.2 s): no two abilities in
  the same instant. Ours: `recovery` exists, but nearly every ability has none, and there is no global cooldown.
- **The interrupt flash** (§6): a wind-up cut short turns red for 0.2 s.
- **A basic attack with no cast bar**, as Battlerite's swipes.
- **The ability queue** (§3), against ADR 0023.
- **The kill slow-motion at Battlerite's strength** (§5).
