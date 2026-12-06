# ADR 0031: A unit can be inside another: off the field without being dead

Status: accepted (a first draft with Chanchu; no playtest yet). Touches [ADR 0009](0009-status-system.md) (statuses) and
[ADR 0003](0003-webrtc-p2p-prototype.md) (what a snapshot carries).

## Context

Chanchu (docs/champions/chanchu.md) swallows things: an allied champion with his Tongue, everybody in front of him with his ultimate,
and his companion rides on a champion inside a bubble. Until now a unit was either on the field or `dead` (a champion:
killed; a companion: not summoned). A swallowed champion is neither: it is alive (the round is not over, it does not
respawn, its cooldowns run), and nothing on the field may reach it (no hit, no status, no zone, no shard, no dais).

Three ways were weighed:

- **Mark it `dead` while it is inside.** Every system already skips the dead, but `dead` also means the round can end,
  the training range respawns it, the client throws a ragdoll, and bots treat the fight as won.
- **A status** (`swallowed`, blocking everything). A status says what a unit cannot do; it cannot say that the unit is
  not there. Every area, every shot and every objective would still find it, and each would need its own exception.
- **Take it out of `state.units`.** Ids, snapshots and the client's views are all keyed on that list never changing.

## Decision

1. **`UnitBase.inside`**: the id of the unit this one is inside, or -1. It is plain match state, carried in snapshots
   like everything else (`PROTOCOL_VERSION` 7). One field covers a champion in a mouth and a companion riding its host.
2. **`onField(u)` is the question** (`state.ts`: alive and not inside). The chokepoints ask it, so that most of the sim
   needs no line of its own: `hittables` and `enemiesOf` (everything that targets), `hurt` (nothing lands on a unit that
   is inside unless the blow says it reaches in: `HurtOptions.inside`), `canReceive` (no control, no debuff),
   `controllable` (no shove, pull or drag), `offGround` / `isAirborne` (it stands on nothing: no zone, rift, surface,
   crate, orb or shard), `collide`, the dais (`centerHold`), sudden death, the fog (`watchers`: it is no eye for its
   side; `visibleTo`: it is seen exactly when its holder is), and a bot's choice of enemy.
3. **A unit that is inside does nothing of its own** (`updateChampion` hands it to `mouth.ts carried`; `tryCast` asks
   `mouthPress` first): it is carried with its holder, its statuses and cooldowns run, and the only press it has is the
   one its holder's rule gives it (an ally held by a tongue leaves with its own mobility key).
4. **Whoever puts a unit inside is responsible for letting it out**: on a clock, on its own death (`die` calls
   `mouthOnDeath`), and when it stops holding it for any reason (`carried` frees a unit nothing holds any more). A
   round's start resets it with everything else.
5. **Presentation reads the field**: the client does not draw a champion that is inside, nor its health bar; a rider is
   drawn as the bubble round its host.

## Consequences

- New code that walks `state.units` for something that happens on the field should ask `onField(u)`, not `!u.dead`.
  Loops that were left on `!u.dead` are safe as far as hits go (`hurt` refuses) but may still count such a unit (an
  ally's buff or a lantern's light in range reaches a friend inside the mouth beside the caster). That was left on
  purpose: harmless, and fewer lines of shared code changed in a first draft.
- A side whose every champion is inside somebody has no eyes on the field, and by the fog's own rule then sees
  everything (it is watching, not playing): a duellist in a Big Gulp sees the whole arena for those two seconds.
- `dead` keeps its one meaning. Nothing about round flow, respawn or ragdolls changed.
- A rider is not a target of its own: what would hurt its host hurts it (`riderOf` in `hurt`). An area that covers the
  host therefore hits the rider once, not twice.
- Not decided here: whether the orb can be swallowed (it is not a unit; left out), and what the fog of war shows of a
  mouth's content to the other team (now: everything the holder shows).
