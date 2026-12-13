# Battlerite feel: numbers and how to use them

What Battlerite's own game data says about how it moves, aims and hits, and what to do with it when an ability, a
champion or a rule is made or retuned here. Read with `docs/BATTLERITE_REFERENCE.md` (what its champions do) and
`docs/GAME_DESIGN.md` §3 "Movement and pacing" (the table of what we took and what we did not).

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
| Run speed | 3.75 units/s, every champion close to it | 6.6 m/s, every champion the same (ADR 0052) |
| Acceleration | 150 units/s²: full speed in **25 ms** | `accelTime` 0.025 |
| Friction | 30/s: a stop in **125 ms** | `decelTime` 0.125 |
| The champion turns to | the cursor (`RotateTowardsAim`) | the same |
| Camera pitch | **66°** | 66° (`GameView.ts` `CAMERA`) |
| Camera follow | `PositionLerpLambda` **6** | `feel.ts` follow 4.5 (a softer follow, the owner's pick) |
| Lean toward the cursor | `HorizontalFloatiness` **0.43** of the way | lookAhead 0.3, held to 5 m (a smaller share reaching further; uncapped it feeds back on itself) |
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

Here (the rule is `GAME_DESIGN.md` §5 "Character design guide"): a ranged basic shot keeps 0.2 of
the run, 0.1 from 10 damage, 0 from 14 or a shove; a melee basic attack 0.75–0.85; an E shot 0.1–0.2; an ultimate 0.
An RMB shot follows its budget (`GAME_DESIGN.md` §5 "RMB is the heavy hit", ADR 0062): 0.6–1.0 s at ×0–0.3, on 4–7 s,
around Battlerite's M2 median of 0.7 s at 0.3 and 5 s.

Global, from the `Ability` and `AbilityStateSystem` templates:

- **Global cooldown 0.2 s** (`GlobalCooldown`): after one ability, no other starts for 0.2 s. A few skip it
  (`IgnoreGlobalCooldown`: dashes, panic buttons). Here: `rules.afterCast` (below) covers it; nothing skips it yet.
- **Cancel cooldown 1 s** (`InterruptCooldown`): our C has the same.
- **Ability queue** (`EnableAbilityQueue`): a press is kept for 0.25 s while the cast in progress has at most 0.25 s
  left or the cooldown at most 0.1 s. Here: the cooldown part as it is (`rules.pressGrace` 0.1 s); the champion's own
  action is waited out whatever its length, more forgiving on purpose (ADR 0023, ADR 0038).
- **Lag compensation up to 0.15 s** (`MaxCompensatedLatency`).
- Some quick blows hide the cast bar (`HideCastBar`: swipes, rushes). Here: no basic attack has a cast bar.

The moment after a cast, here (`rules.afterCast`, ADR 0038): **0.2 s** after an ability, **0.1 s** after a basic shot,
**0.25 s** after a melee basic attack (the medians of the "After it" column). An ability with its own `recovery` keeps
it. Walking is free meanwhile; a press waits it out.

## 4. Shots

| Shot | Speed (units/s) | × run speed | Here, at 6.6 m/s |
|---|---|---|---|
| M1 | 17 / 18 / 21 | **4.5–5.6×** | 30–37 m/s |
| M2 | 21 / 24 / 30 | **5.6–8×** | 37–53 m/s |
| E | 18 / 24 / 32 | 4.8–8.5× | 32–56 m/s |
| Ultimate (the one with a speed) | 28 | 7.5× | 49 m/s |

Ranges: M1 6.3–10 units (median 7.6), M2 6–11.5 (9.5), E 7.5–10.5 (9).

What we have: a basic shot 26–36 m/s, a skill-shot 30–40, a big one 38–48. A step a tick is at most
0.8 m, which the thinnest wall and the smallest body still catch (`content.test.ts`); faster than ≈48 m/s would need a
swept hit test first.

Hit width: a shot hits a body when it passes within the body's radius (0.7 m) plus its own. Battlerite's radii are not
carried over here (no data). A ranged basic shot is 0.3–0.44 m (a playtest found
thinner basic shots too hard to land; the fan of Quill Spray is thinner). A target needs ≈0.16 s of
running to step out of a basic shot's line.

## 5. Shoves and kills

- **Knockback curve**: leaves at **2.5×** its average speed and eases to a stop (`rules.shove.launch` 2.5,
  `shoveProgress`).
- **Distances**: most of Battlerite's are short, 0.5–1.2 units (0.9–2 m here) in 0.15–0.25 s; the big ones 3–7 units in
  0.25–0.45 s. Ours are longer (3 m in 0.25 s is common) on purpose: walls and slams are what this game is about.
- **Their short ones are our weak ones**: a shove under **2.25 m** (`rules.impact.minShove`) is only stopped by what
  it runs into, with no slam and no bump, and its description says `{weak}` (`MECHANICS.md` "Knockback and the slam", ADR 0041). So
  Battlerite's 0.9–2 m nudges can be carried over as they are, as shoves that make room; a shove meant to use a wall
  starts at 2.25 m and is usually 3 m or more.
- **A kill slows the game**: 1 s at ≈8% speed, back in the last 0.2 s; the round's last kill 1.8 s at ≈2%. Ours is
  the same (`DEFAULT_FEEL` in `render/feel.ts`; `GAME_DESIGN.md` §3 "Death slow motion"), and
  there is no kill cam (ADR 0038).

## 6. What the floor shows

From `AimPreviewSettings`, the preview a player sees of their own aim:

- Colour and strength: aiming **α 0.5**, winding up **α 0.5**, a channel **α 0.15**.
- **An interrupted wind-up flashes**: the preview turns red (`InterruptColorIntense`) and fades over **0.2 s**
  (`PostInterruptDuration`).
- Shapes: circle, line, thick line, cone, leap arc, throw arc, charge.

The preview is the aimer's own: the other side does not see where a shot is aimed. The basic attack draws nothing on
the floor for anyone. Here (`render/telegraph.ts`):

- No telegraph and no cast bar for a basic attack (its EX and a Spit Out keep a telegraph): it is read off the
  champion, its swing and its sound. Nor a flash of its reach on the floor when a melee one lands: the
  swing's own effect stays. The training range can draw both (key 7, **LMB reach**), to see how far a basic attack
  reaches; no other match does.
- Only an area cast on the ground (a circle, a dome, a stripe or a shock along the floor, a wall's footprint, a blink's
  landing blast) is drawn for everyone (`seenByOthers`, `seesWindUp`). What goes from the caster along the aim (a
  skill-shot, a fan, a tongue, a spit, an Encore, a cone, a charge's path, a recoil, a throw, a blink's spot) is drawn
  for the caster alone, not for its allies either. Nothing is drawn under a shot in flight, and what a shot shows on
  its way (Ferro's discs' way back) is its own side's alone.
- A wind-up cut short (a stun, a shove, a silence; not a cancel) turns its telegraph and its cast bar red and fades
  them over 0.2 s (`INTERRUPT`).
- Every telegraph is drawn at 60% of the opacity it is made with; an ally's (the viewer's team, not the viewer's own)
  at half that again (`TELEGRAPH.ally`).
- The look follows Battlerite's, not to the letter (`render/telegraphShapes.ts`, `OUTLINE`): the outline carries it,
  the floor under it is faint. An edge is a bright line 7 cm wide over a faint glow 26 cm wide. A lane (a skill-shot,
  a charge's path, a roll, a throw) ends in a head whose sides step out past the lane in barbs and meet in a point;
  a charge's path has chevrons along it. A circle, and a cone's arc, has a finer second ring 30 cm inside its edge,
  and a circle of a metre or more small teeth on its edge pointing in. A held telegraph (a charged dash or shot, a
  roll curled up by holding) is a filled arrow that grows with the hold: lane, fill and head end at the reach the sim
  would give it if it were let go now (`chargedReach`), never at the longest it could go, and its head turns the
  ability's colour when the hold is full (`holdFull`: the sim lets a full hold go on the tick it fills, so one tick short
  counts as full). A double's copy of its champion's wind-up (Jana's) is drawn at `TELEGRAPH.double` (30%) of hers.
- A delayed area keeps one clock, the ring closing in on its edge; the edge does not pulse.
- An area that lies once it has landed holds its full look for 0.4 s, then settles over 0.3 s to a third of its edge
  and a little over half its fill, with an edge 4 cm wide (`LINGER`). Its particles stay as they are.
- A projectile has no mark on the floor, anybody's: a shot is read off the shot itself.

## 7. When you make or retune an ability

1. **Find its row** in §3 and §4: the button it is on, a shot or a thrown area, quick or heavy.
2. **Start from the median**, converted by §1. Move from it for a reason you can write down (readability, a counter,
   the kit's one trait), and write it next to the number.
3. **The heavier the effect, the longer and stiller the wind-up**: a shot that shoves or holds for long is 0.45 s or
   more at 40% speed or less; a big one 0.75 s or more, nearly rooted (`GAME_DESIGN.md` §5 "E is control" rule 3).
4. **A basic attack keeps its rate**: when its wind-up changes, its cooldown moves the other way, so the shots a second
   (and the description's damage a second) stay what they were.
5. **A faster shot needs a longer warning**, not a brighter line: the warning is the wind-up, the animation and the
   sound.
6. **A shove: decide strong or weak before the distance** (§5). Weak (under 2.25 m, `{weak}` in the description)
   makes room and can be quick; strong uses walls, so it gets the heavier wind-up of rule 3 and a telegraph.
7. **An RMB shot: read its row of the budget** (`GAME_DESIGN.md` §5 "RMB is the heavy hit") by what it carries
   besides damage.
8. **Check the test that holds shots to walls** (`projectiles do not pass through what they should hit`) before
   going past 48 m/s.

## 8. Taken, and what is left

Taken from Battlerite ([ADR 0038](adr/0038-battlerite-cast-rhythm.md)): the moment after a cast and the global
cooldown (§3), the queue's cooldown grace (§3), the interrupt flash and the shot line seen by its caster alone (§6), no
cast bar on a basic attack (§3), the kill slow motion at Battlerite's strength (§5); the kill cam is gone.

Left, for the owner to decide:

- **`IgnoreGlobalCooldown`**: a dash or a panic button that skips the moment after a cast. None does yet.
- **The queue's cast-left rule** (a press kept only in the last 0.25 s of a cast): ours waits out the whole action.
- **Shoves as short as Battlerite's** (§5): ours are longer on purpose.
