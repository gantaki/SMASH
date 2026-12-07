# ADR 0016: Wood breaks

Status: accepted. Amends decision 2 of [ADR 0012](0012-solid-arena-six-buttons.md) ("what an arena is built of does not break").

## Context

ADR 0012 made every structure of an arena permanent: concrete, stone, wood, spikes and bumpers lost their health, and only what is movable (crates, barrels) or made by an ability (a raised wall) could break. The reasons were that destructible cover ran out in a long round, and that a wall that might not be there cannot be planned around.

That left one rule that had to be learned instead of seen: a crate breaks and the wooden barrier beside it, made of the same planks, does not. On 30 November 2026 the owner asked for the rule to follow the material: everything wooden among the obstacles breaks (crates, walls, barricades).

## Decision

- **Wood has health; stone and concrete do not.** `breakable` (`packages/sim/src/combat.ts`) is true for crates and barrels, for wooden barriers (`kind: "wood"`) and for walls raised by an ability. Concrete walls, stone pillars, spiked walls (an iron-bound beam), bumpers, the floor and the arena wall stand for the whole match, as before.
- A wooden barrier's health is data on its definition (`hp`, 60 on both arenas: the number it had before ADR 0012). It takes damage from everything a crate does: a projectile it stops, a blow or a blast that reaches it (`damageStructuresInArea`), a body slammed into it (`rules.slam.structureDamage`).
- Broken, it is gone for the rest of the round and back, whole, in the next (as a crate is). It stays in `state.obstacles` with `alive: false`; nothing new is in the state.
- The client already drew a breaking barrier (splinters, a wave, the sound); it now also darkens as it wears.

## Why this does not bring back what ADR 0012 removed

- The fog of war is cut only by concrete, pillars and raised walls. None of the first two breaks, so the fog an arena starts with is still the fog it ends with.
- The structures a slam is planned around across a round (six concrete walls, the arena wall, the Forge's pillars and spiked walls) all stand. What can run out is two low barriers an arena.
- No floor, no falls, no per-movement rules over holes: nothing of the destructible floor returns.

## Consequences

- The cover in front of each spawn, which on the stone arena stands on the dais's edge, can be opened during a round: six basic attacks, or three bodies slammed into it.
- Bots shoot a barrier that stands between them and their target, as they do a crate (`breakable` is the one question they ask).
- `content.test.ts` holds a layout to the rule: an obstacle has health if and only if it is a crate or a wooden barrier, and a barrier has more than a crate.
- Open (`OPEN_QUESTIONS.md`): whether 60 is right, and whether the barriers go in the first exchange of every round.
