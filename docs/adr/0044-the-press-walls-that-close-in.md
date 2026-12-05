# ADR 0044: The Press: an arena whose walls close in

Status: accepted (December 2026, on the owner's call: spiked walls that close in instead of the void, the slam's own
numbers, no bites at the end and no crushing between a wall and what stands inside).

## Context

Sudden death is the same on every arena (ADR 0037): a zone that closes to nothing and a void 6 m behind it, past which
a champion takes 25 a tick. The owner wanted an arena where, instead of a void, spiked walls close in toward the
middle, so that a slam punishes hard at the end of a round.

Two things in the game said the arena wall does not move: ADR 0012 (the arena is solid) and ADR 0018 (the wall is a
shape, read off the layout), and every query of the wall (`wallPenetration`, `wallDistance`, the bots, a perch, a
ricochet, a raised wall, the client's rim, floor and fog) took it as fixed.

Three ways for the walls to close were weighed:

- **All round** (an iris: a polygon whose sides step in together). The danger is everywhere, so there is no side to
  keep an enemy on; it is the void drawn as a wall, and softer than the void (a wall only pushes).
- **Two opposite sides** of a rectangle. The danger has a direction: a shove sideways ends on the spikes, one along
  the hall does not. Where to stand, and where to put the enemy, is a decision.
- **In waves of bites** (walls lunging and drawing back on a clock at the end). Left out by the owner: one rule more,
  and the round ends by itself without it (below).

## Decision

1. **An arena may have a press** (`ArenaLayout.press`: an axis and its steps). Its shape is a rectangle; two of its
   sides (the two facing along the axis) close in, **step by step**, once sudden death starts. Each step has a time
   after sudden death's start and where the walls stand once it is done. The Press (`press`) is the first, and so far
   the only, arena with one: the side walls step to 11.5, 9, 7, 5 and 3.5 m, ten seconds apart.
2. **A step is warned**, then moves: `rules.press.warn` (1.5 s, a rift's warning) with the floor it will cover marked,
   then `rules.press.speed` (5 m/s, slower than the 6.6 m/s run). Whoever can walk gets out.
3. **The wall where it stands now is the arena wall.** `MatchState.press` holds where the moving walls stand, where the
   step under way takes them, its warning left and whom it has struck (so snapshots and a rollback carry it).
   `arenaShape(state)` is the wall now: the outline with the moving sides moved. Everything solid already asks it
   (`wallPenetration`, `contactAt`, `resolveSolid`, the bots' `wallDistance`, a perch's nearest wall, a ricochet), so a
   moving wall stops a shot, ends a shove in a slam and pushes a body like any wall, with no change to those.
   `arenaOutline(state)` is the wall as built: what is drawn round the arena (its rim, floor slab, fog, the quay's
   scene) and sudden death's zone go by it.
4. **Whoever a moving wall reaches is struck once a step** (`press.ts`, `pressStrike` in `impact.ts`): set back inside
   it, and a slam into it, the rule's own numbers (`rules.slam`, `rules.spikes` on a spiked wall), credited to nobody.
   No number of its own: the owner kept the slam as it is. A champion up on a perch is brought down first and
   struck; one in the air (a leap, a flier) is passed over and lands inside (its landing resolves it). The orb is
   pushed in. A shove already under way ends in the strike.
5. **No crushing between a wall and what stands inside.** What the walls pass is gone instead: an obstacle that
   reaches past a moving wall is crushed (the debris of a break; the arena's own are put out as the void puts them
   out, and the next round, or the range's switch, brings them back; what an ability raised is taken off). So a body
   is never caught between the wall and a pillar.
6. **The zone stays, the void does not.** On an arena with a press, sudden death's zone closes and hurts as everywhere
   (from the corners of the outline); the void is held past the wall. The round still ends: the sides close to a
   corridor 7 m wide and the zone eats it from its two ends.
7. **The bots** treat the band a step will cover, from its warning to the end of its move, as they treat the void:
   they walk out of it (`pressTarget`). They do not yet hold an enemy in it on purpose.
8. **The client** draws the moving sides as a block of iron per side that grows in from the rim to where the wall
   stands, spikes on its face, and the band a step will cover as a red mark on the floor (`render/PressWalls.ts`).
   Built with the world and moved by transforms: nothing is rebuilt and nothing compiles as the walls move. The
   static spikes of a spiked wall are not drawn on the moving sides.

## Consequences

- The arena wall can move: code that keeps a measure of the wall across ticks must read `arenaShape(state)` again
  (none does today); code that draws round the arena reads `arenaOutline`.
- A new arena with a press is a layout row (its axis and steps) on a rectangle; the iris (every side of a polygon) or
  bites at the end would be new rules, not rows.
- A slam into the wall late in a round on the Press is as strong as one on the Frost Gates; what makes the end harsh
  is how often a shove meets a wall in a corridor, not a bigger number. Whether that is enough is for play to say.
- Not done yet: a painting of the hall's floor, sounds of its own (the warning is a rift's, the move a stone
  breaking), a voice line for the walls (the announcer still says "The void closes in." among its sudden death
  lines), bots that use the press.
