# ADR 0032: An undo reads a short history kept in match state

Status: accepted and built on 2 December 2026, with Trill's first draft (his ultimate, Da Capo). No playtest yet.

## Context

Trill's Da Capo takes him and his allies back to where they stood and the health they had three seconds ago. Until
now match state held only the present: nothing in the sim could ask what a unit was a moment ago. The state is also
what an online host sends its guests in snapshots and what the kill cam replays from, so whatever the undo reads has
to be in it, deterministic, and small.

The same kit needed two more pieces of memory and one new number: which button a champion used last (his Encore
gives it back), and how fast cooldowns run (his `tempo` and `lento`).

## Decisions

1. **The history is in `MatchState`, on the champion** (`ChampionUnit.past`): a list of samples, the oldest first,
   each a position, a health and a heal cap. Not a copy of past states, and not kept by the client: the undo is a
   gameplay rule, so the sim owns what it reads, a JSON copy of the state continues identically (`trill.test.ts`), and
   an online guest predicts it from the host's snapshots like everything else.
2. **Only where an undo can read it.** A champion's history is kept only on a team that has a `rewind` ability in a
   kit (`rewindOf` in `abilities.ts`); every other match carries empty lists. So the cost is paid by the matches that
   have the champion, and a second undo in another kit needs nothing new.
3. **Coarse, and bounded by the ability's own data.** A sample every `sampleInterval` (0.1 s: every sixth tick, on
   the match's tick count), no further back than `seconds` (3 s): at most 31 samples a champion. Positions are kept
   to the centimetre (they travel as text); health and the heal cap exactly. `content.test.ts` holds the interval to
   at least 0.1 s and to at most a tenth of the reach back. The undo goes to the oldest sample kept, so "three seconds
   ago" is 3.0 to 3.1 s, and less in the first seconds of a round (the history starts with the round).
4. **What is restored is listed, not "everything"**: place (beside whatever stands there now), health and heal cap
   (never lowered), control and debuffs off. Energy, cooldowns, companions and what lies on the field are the
   present's. An undo that restored a whole unit would also undo what its player did in those seconds.
5. **The order the cooldown buttons were used in is on the champion too** (`ChampionUnit.recent`, the latest first;
   RMB, Space, Q and E: `COOLDOWN_SLOTS` in content), written where an ability fires. Four entries at most.
6. **How fast cooldowns run is a status stat** (`StatusStat` `cooldownRate`, ADR 0014): `statFactor(u,
   "cooldownRate")` scales the tick every cooldown of the champion is run down by, in the one place they tick
   (`updateChampion`). No per-button rates, no hidden haste: what changes it is a visible, timed status.
7. `PROTOCOL_VERSION` goes up: the snapshotted state gained fields (`past`, `recent`, `MatchState.domes`, a
   projectile's `allyCooldown` and `encore`, a companion's `ringLock`).

## Consequences

- A snapshot of a match with Trill is larger by up to 31 small samples for each champion of his team (about 1.5 kB of
  JSON a champion). If snapshots are ever packed (the protocol's planned binary codecs), a sample is four numbers.
- Any later ability that needs "a moment ago" (a ghost, a recall to a mark, a replayed blow) reads the same list, or
  adds a field to `PastSample`; it must name its own `seconds` and `sampleInterval`.
- Something that changes cooldowns has two tools now and should pick one: a status with `cooldownRate` (over time, for
  everything), or a jump on named buttons (`allyCooldown`, an Encore).
- Rolling a match back (the netcode's M2 rollback) restores the history with the state, so an undo inside a rolled-back
  window replays the same.
