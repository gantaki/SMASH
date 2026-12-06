# ADR 0034: A double is a unit of the sim; telling it from its champion is denied by the client

Status: accepted and built on 2 December 2026, as a first draft with Jana (docs/champions/jana.md). No playtest yet.

## Context

Jana's kit is played on doubles: a copy of her that the other team cannot tell from her until one of them is hit. Up
to six can stand at once (the Double of her command, a Switch's still image, four copies of her Hall of Mirrors). Three
things had to be decided: what a double is in the match state, who knows which one is real, and what "a companion" still
means when a champion can have several things of its own on the field.

## Decisions

1. **A double is a companion unit** (`CompanionUnit`, mode `double`, with `echo`: the share of their damage it repeats
   its champion's shots for). So everything that can hit a unit hits it, with no code of its own in any ability:
   projectiles stop in it, cones and blasts reach it, a Hound pounces on it. `hurt()` pops it on any damage, whatever
   its health; a pop is not a kill (no energy, no wait).
2. **A champion can own more than one companion unit.** The `double` command names its `spares`; `createMatch` makes
   that many extra units for the champion, all off the field until a button places one (`placeDouble`). The champion's
   `companion` is still one unit, the one its command sends: `companionOf` and everything written against "the
   companion" read that one. Code that needs all of them asks `doublesOf`. No unit is created or removed during a
   match, so ids stay stable for snapshots and rollback.
3. **The sim knows which is real and says so in the state.** The state, the snapshots and the events carry the truth
   (a unit of kind `companion`, def `double`), as they carry a unit hidden by the fog (ADR 0006). **Hiding it is the
   client's job**: for the other team a double is drawn with its champion's model, name, health bar, statuses and
   wind-up; its own team sees it see-through. Online, the host therefore still sends the truth to the guest: the same
   prototype limitation as the fog, to be closed by the same per-player filtering on the server.
4. **Events never say which is real beyond what the state holds.** The events of doubles (`doublePlace`, `doublePop`,
   `swap`, `fakeOut`, `mirrors`) name units and places; what is shown of each to which team is decided in `GameView`.
   A champion's secret moves (a fake-out stance, a switch) are not presented to the other team at all.
5. **What chooses a champion by itself is fooled by one** (`seemsChampion`): a Hound's pounce and search, a Ticker's
   acquire, a sentry's preference for champions. Bots pick between a champion and the doubles they see by lot
   (`BotState.doublePick`), drawn again when the set of doubles changes; difficulty does not make them wiser.
6. **A double is not a champion for the rules**: the dais, the shards, heals, the score and the end of a round count
   champions only, which a companion unit never was.
7. **A press's place can be fixed at the press**: `ChampionUnit.castAt` is where the cursor was when the last ability
   was started. The Hall of Mirrors stands round that point and its caster takes the place nearest the cursor when the
   wind-up ends, so that the choice is the player's and is not readable from where she stood.

## Consequences

- No ability kind needed to learn about doubles; three kinds and one command were added (`switch`, `fakeOut`,
  `mirrors`, the `double` command) and one status (`lure`, `walks: "toward"`).
- A champion with doubles costs six more units in the state and six more model views on the client for the whole
  match, used or not.
- The bluff holds only as far as the client hides it. What still gives a double away is listed in docs/champions/jana.md
  (Jana), and a cheating client reads it from the state.
- "One companion per champion" is no longer true of the state. Code that walks `state.units` for companions already
  filtered by what the companion is doing (its mode, its command's kind), which is why nothing else had to change.
