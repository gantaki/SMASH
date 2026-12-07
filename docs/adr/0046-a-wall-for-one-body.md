# ADR 0046: A wall for one body (Lune's Moonring)

Status: superseded on 7 December 2026 by [ADR 0056](0056-moonring-a-pool-not-a-wall.md) (the ring, `ringed` and `rings.ts` are gone; Moonring is a pool that hurts and slows). Was accepted on 6 December 2026, on the owner's call: Adrift replaced by a ring that walls the enemy in.

## Context

Lune's kit is built on shoves, and a shove pays off only in a slam, which needs something solid near the enemy. In
playtests with people she had no strong side: her throws went off in the open and did nothing. Adrift (no walking,
every shove ×1.5) was, by the owner's reading, the RMB again, and it shared the ×1.5 cap with `light`, so the two
buttons never added up.

What is solid was asked in one way only (`contactAt`, ADR 0041): obstacles, units lying as cover, the arena wall, the
same for every body. A ring that is a wall to its one prisoner and to nothing else (allies, Lune, shots walk and fly
through it) did not fit it.

## Decision

1. **`OnHit.ring`** (`radius`, `body`) raises a ring round an enemy champion, round the area's middle when the blow is
   an area's (Moonring is a delayed area: everyone it caught holds a ring there) and round where it stands otherwise
   (one caught at an area's edge is drawn inside at once), for as long as the hit's
   `ringed` status holds it (`MatchState.rings`, `packages/sim/src/rings.ts`). The status carries what a player sees
   and what can end it (a cleanse ends the ring); the ring carries where it stands. One ring a champion.
2. **`contactAt` takes the body it is asked about** (`SolidsQuery.bodyId`): a ring holding that body is solid to it,
   a `Solid` of its own kind (`what: "ring"`), of the body its on-hit names. A shove (`moveForced`) and its forecast
   (`shoveOutcome`, the bots) pass the body, so a shove into the edge ends as a shove into anything of that body: a
   hard ring is a slam. The ring itself takes nothing (`strike`), as the arena wall.
3. **Whatever else moves the prisoner is held at the edge**, without a slam: `holdInRings` runs after the units move
   and again after the grounds' drags (`match.ts`). A walk, a drag, a pull, a well's drift are all clamped there, and
   never into an obstacle across the edge (back inside, then out of what is solid; what is solid wins). Its own
   mobility under way when the ring closes (a leap, a dash, a scurry, a roll) ends there.
4. **The ring and its status never outlive each other**: the status gone takes the ring down; the ring taken down (its
   prisoner swallowed, or put further than `rules.ring.letGo` outside it all at once: a portal, a Fold Over) ends the
   status.
5. The ring is presentation-free in the sim; the client draws it from `state.rings` (`render/vfx/lune/Moonring.ts`).

## Consequences

- Lune's Ebb, Repulse and Collapse slam anywhere for 1.5 s after a Moonring: her shoves no longer depend on the map.
- Another kit can raise a ring of a soft or springy body (a bump, a bounce) with no sim code: a row of its on-hit.
- A query of what is solid that should know about rings must pass `bodyId`. The others (a companion's path, a raised
  wall's placement, a Fold Over's set-down) leave it out on purpose: the ring is no wall to them, and the clamp puts the
  prisoner back inside afterwards.
