# ADR 0056: Moonring is a pool, not a wall

Status: accepted and built on 7 December 2026 (the owner's call). Supersedes [ADR 0046](0046-a-wall-for-one-body.md).

## Context

ADR 0046 made Lune's E a ring that walled the enemy in: `ringed`, a wall to that one body, so that any shove into its
edge was a slam in the open. It needed a mechanic of its own in the sim (`OnHit.ring`, `MatchState.rings`,
`rings.ts`, a fourth kind of `Solid`, a `bodyId` on every query of what is solid, a clamp run twice a tick) for one
button. The owner wants her E plain: damage in an area, and a slow while one stands in it, with no wall to be thrown
into.

## Decision

1. **Moonring is a delayed area that leaves a zone** (`groundAoe` with `leaveZone`, as the Bog and Crab Ramen):
   after 0.5 s, a pool of 3 m for 3 s; every 0.5 s whoever stands in it takes 4 damage and a 35% `slow` for 0.6 s (a
   little longer than a tick, so it holds without a gap and lets go just after one steps out). The burst carries
   nothing of its own: the zone's first tick lands on the same tick.
2. **The ring mechanic is removed**: `OnHit.ring`, the status `ringed`, `MatchState.rings` and `MoonRing`,
   `packages/sim/src/rings.ts` (`raiseRing`, `holdInRings`, `ringContact`), the `Solid` and `SolidId` kind `ring`,
   `SolidsQuery.bodyId`, `rules.ring`, the `ringHold` and `ringHoldEnd` events. What is solid is again the same for
   every body (ADR 0041).
3. **Presentation**: `render/vfx/lune/Moonring.ts` keeps the moon in her hand and draws a pool of moonlight over the
   zone (her `pullDisc`, its streaks drifting slowly outward), in place of the wall.

## Consequences

- Her shoves depend on the map again: Ebb, Repulse and the Collapse slam only into what stands there. Moonring holds
  the enemy near a point instead (slowed, so a follow-up lands), and gives her a little steady damage.
- One mechanic, one status and one kind of solid fewer for players and for the code.

## Amended (8 December 2026)

On the owner's call the pool no longer slows: every 0.5 s it deals its 4 damage and leaves a stack of `light` (her
shards' own: up to 5, 2 s). Moonring is then not control; `content.test.ts` names it as the one E let off the rule of
[ADR 0021](0021-e-is-control.md).
