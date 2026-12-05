# ADR 0035: Gate pairs in the match state: a champion's portals run through the layout's rules

Status: accepted as part of Senba's first draft (December 2026). No playtest yet.

## Context

A portal pair was a fixture of a layout (`PortalDef`, the mechanics lab's): it never changes during a match, so it is
derived from content and not stored in the state, like the surfaces (`surfaces.ts`). Senba's kit is played on a pair
of gates that her companion opens for a few seconds, wherever she sends it. That is the same mechanic with an owner and
a lifetime, so it has to be in the state: snapshots, the kill cam's replay and the online prediction must carry it.

## Decisions

1. **A gate pair is state**: `MatchState.gates`, a list of `Gate { id, owner, team, a, b, radius, open }`. `a` is the
   ring under the companion, `b` the ring where its owner stood when it was sent. It is plain data like everything
   else in the state, and is emptied with the round.
2. **One set of rules.** `openPortals(state)` in `surfaces.ts` is the layout's own portals followed by the gate pairs
   that are open; `travel`, `updatePortalsAndPads` and `portalProjectile` walk that list. Nothing about how a portal
   takes a traveller is written twice, and a layout with no gate on it is walked exactly as before (`lab.test.ts` is
   untouched). The forecast of a shove (`shoveOutcome`) reads the same list.
3. **A pair follows its companion, it has no clock of its own.** It is made when the companion is commanded (`aimGate`:
   the rings laid, not open), opens when the companion hangs over its ring (mode `gate`), is shut while the companion is
   sent on to another place, and is removed when the companion is off the field for any reason (`updateGates`). So
   "killed, both close" and "its time is up" are one rule, and nothing can leave a pair behind.
4. **What stands in a ring when the pair opens is marked as inside** (`inPortal`), by the existing rule that a
   traveller has to leave the ring before a portal takes it again. Its owner, standing in her own ring, is not thrown
   to the other end the moment it opens.
5. **A ring is laid only where its whole radius is clear** of what is solid (`resolveSolid` with the ring's radius: the
   nearest free place), and the two rings of a pair are kept apart by at least their width.
6. **Other state the kit added**, each beside what it extends: `MatchState.folds` (creases of a fold-over waiting out
   their delay, as `grounds` hold delayed circles) and `GravityWell.returns` / `kept` (the shots a well that gives back
   has swallowed, kept as they went in). `PROTOCOL_VERSION` went up with the seven kits (to 7, after the 6 an EX cooldown of its own took): the snapshotted state gained fields.

## Consequences

- Any companion can be given a gate pair by data (`CompanionCommand` `gate`); a pair owned by something other than a
  companion (an ability with a timer) would need its own line in `updateGates`.
- Bots keep clear of a layout's portals (`portalsOf`) as before; they do not avoid a champion's gates. Only their
  owner's bot reads them (`gateOf`).
- The client draws gate pairs from the state (`Fx.ts`), not from content as `Lab.ts` draws a layout's.
- The orb is not a traveller for a layout's portals and is not one for gates either.
