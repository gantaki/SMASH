# ADR 0014: What a status row can say: modifiers, hooks, and a stacking rule for what acts over time

Status: accepted

## Context

ADR 0009 made a status a row of data, and for a status that only blocks something or ticks on a clock that held: a row, and nothing else. A review in November 2026 (which statuses the kits use, which are missing, whether the system is ready to grow) found where it stopped holding.

- **Two bugs in `replace` stacking, for burns.** A weaker burn replaced a stronger one: a 4-a-second burn for 3 s (Gochu's Tteokbokki) became 3 a second for 1.5 s the moment the target stepped into his chili trail, and a 5-a-second burn for 3 s could be cut to 3 a second for 2 s. And `applyStatus` started the tick clock over every time, so a burn put on again more often than its 0.5 s tick dealt nothing at all (measured: every 0.4 s for 4 s, 0 damage). The zones worked only because they tick every 0.5 s exactly and units are updated before zones. `surfaces.ts` already worked round both by writing a burn's state by hand, against decision 4 of ADR 0009.
- **Modifiers were named in the sim.** `statusSpeedFactor` knew `slow` and `haste`, `damageTaken` knew `guard`. Any new status that changes a number meant editing the sim.
- **Nothing could end a status but time, a cleanse or its own spender**, and nothing happened when one ended: no sleep that a hit breaks, no delayed blow.
- **Stacks were written twice**, once for `mark` and once for `quills`, down to the "another champion's are replaced" rule.
- **Half of how a status reads was not data.** The tag was (`label`, `color`, `rank`); the visual on the model, which ADR 0009 requires of a status another can hide, was a line per status in `Units.ts`, and `root` (in two kits), `silence`, `disarm`, `haste`, `regen`, `revealed` and `unstoppable` had none. The HUD did not show that a button was forbidden: under a silence a press simply did nothing.
- Seven statuses had tests and no kit using them.

## Decisions

1. **A fourth stacking rule, `most`, for what acts over time** (burn, regen): the one with more left to give (`amount` × seconds left) stays, and the clock of the ticks is never reset. A small burn never puts a big one out; a big one always takes over; an equal one put on again (a puddle's tick) takes over with fresh time and its own credit, without holding a tick back. `surfaces.ts` goes through `applyStatus` again: hot stone takes an enemy's burn over only once the floor's has more left to deal, so the credit follows the burn that is running. Considered: keeping the larger of both amounts and both times (what `surfaces.ts` did). It lets a weak burn extend a strong one for ever, so standing in a 3-a-second puddle would keep a 5-a-second burn alive. `strongest` was considered too: it throws a long weak burn away entirely when it lands in the last instant of a short strong one.
2. **What a status's strength changes is data**: `modifies: { moveSpeed | damageTaken | damageDealt: "less" | "more" }`, with `amount` a fraction. One query, `statFactor(unit, stat)`, multiplies in every status that changes that number. `slow`, `haste` and `guard` are rows now and give the same numbers as before, to the bit. A bristle stance still does not multiply with a guard: the stronger one counts (`damageTaken`).
3. **Three hooks, each a field**: `breaksOnDamage` (any damage ends it; read by `hurt()`, after the damage, so the hit that puts a status on does not break it), `onExpire: "damage"` (its time running out, and only that, deals `amount`, credited to the source; read where statuses run down), `walks: "away"` (the champion walks by itself away from the source, facing where it goes; read by `walk()` in `units.ts` through `drivenWalk`).
4. **Stacks are counted in one place**: `addStacks(ctx, unit, id, count, max, duration, source)` and `stacksOf(unit, id, owner)`. `addMark` and `addBarbs` are thin wrappers that keep their own events. What *spends* stacks stays the status's own rule in `combat.ts`: that is what makes a mark a mark.
5. **The visual on the model is data for every status that has no drawing of its own**: `mote: "feet" | "body" | "head"`, drawn as motes in the status's colour by `render/statusMotes.ts`. The statuses drawn by hand (stars, flames, a bubble, quills…) are listed there in `DRAWN`, and a test holds every status to exactly one of the two, so a new status cannot arrive invisible. Companions, which have no drawings, show everything as motes.
6. **A forbidden button says so.** `abilityBlocker(unit, slot, ability)` names the status that forbids a press; the HUD strikes the slot through in that status's colour.
7. **Six new statuses**, none of them in a kit yet:

   | Status | What it is | What it needed |
   |---|---|---|
   | `ground` | No mobility; walking and casting go on | a row |
   | `sleep` | A stun that any damage ends | a row (`breaksOnDamage`) |
   | `fear` | Walks away from its source, can do nothing else | a row (`walks`) |
   | `weaken` | Direct hits deal `amount` less | a row (`modifies`), and one line in `hurt()` that reads `damageDealt` |
   | `doom` | `amount` damage when its time runs out | a row (`onExpire`) |
   | `blind` | Sees only `amount` meters | a row, `sightRange` (one line), and the reach of an eye in `vision.ts` and the fog shader |

8. **The top tag rank is "can do nothing of its own"**, not "stun": `stun`, `sleep` and `fear` share rank 4. The test that said nothing ranks with a stun now says exactly which statuses do (cannot act, and cannot walk where it wants).
9. **Two unused statuses go into kits**, as the smallest change that gives each a user: the Hound's pounce leaves its prey `revealed` for 3 s (the roster's first answer to Gochu's veil), and Maelstrom adds a 1 s `silence` to its root.

## Not done, and why

- **`vulnerable` (takes more damage).** ADR 0009 calls it a design change, and it is: with a multiplier on a slam combo, "the same hit always takes the same number off" is gone. `weaken` is on the other side of that line for the same reason `guard` is: it makes a hit smaller, visibly and for a time.
- **`haste` and `disarm` in a kit.** No kit has a hole they fill, and a speed buff or a disarm chosen without playing it is a balance change made blind. They stay ready.
- **`taunt` (walks toward its source).** `walks` has one value. A second is one more branch in `drivenWalk` and a row, when a kit wants it.
- **More than one of a status on a unit**, each with its own source. `unit.status` holds one of each, so in a team fight a second Lune's mark replaces the first's, and a burn's credit goes to whichever burn is running. That is right for a duel and for 2v2 with bots (which draw different champions). It becomes wrong with online teams that can pick the same champion twice; changing it then means a list per status in the state, the snapshots and every query.
- **A sound per status.** Only a stun has one. A status's row could name an `sfx` id the way an ability does; no sounds were made for this change.
- **Area or chain effects on expiry** (a doom that explodes on those nearby). `onExpire` has one value, damage to the carrier.

## Consequences

- Burns deal what their descriptions say when they overlap. Gochu and Pyra deal a little more than before in exactly the cases that were broken (a strong burn followed by a weak one); nothing else changes for the kits. A bot batch was not run for this change (CLAUDE.md rule 6): it would be worth one, together with the two kit changes of decision 9.
- The bot reads "held where it stands" and "cannot use mobility" from the table (`blocked(…, "move")`, `blocked(…, "mobility")`), which for the statuses that existed is what it read before by name. It does not plan around the new statuses: it will hit a sleeping enemy with whatever comes up, and does not know it is weakened or blind beyond what `visibleTo` tells it.
- **A Flight is mobility** (`isMobility` counts `hover`). It was not, so a `ground` did nothing to Lune, and a rooted Lune could still lift off out of a shove's reach. Now a root and a ground keep her down, as they keep everyone else's way out; a status put on while she is already in the air does not bring her down. A small nerf to Lune under a root (the Hound's pin).
- `fear` does not end a ground dash already under way (it blocks mobility, not moving), as a `root` does not: what has started finishes.
- The new statuses' balance is untested, like that of the unused ones in ADR 0009.
