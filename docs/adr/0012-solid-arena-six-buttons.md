# ADR 0012: A solid arena and six buttons

Status: accepted; decision 2 is amended by [ADR 0016](0016-wood-breaks.md) (wooden barriers break again); decision 7 is reversed on 8 December 2026, on the owner's call (a round starts with an empty bar, so the dais decides who has R first; `GAME_DESIGN.md` §4). Supersedes [ADR 0004](0004-destructible-arena.md) (the destructible arena); changes the layout contract of [ADR 0010](0010-arena-layouts.md) (no surfaces or flags that exist only for destruction; rifts are part of a layout).

## Context

By November 2026 the game had grown three systems on top of its Battlerite-like core: a floor and a wall that broke apart over an abyss (ADR 0004), seven ability slots a champion, and a stock of ability kinds kept in the sim after the kits that used them had changed. The question put to the design was whether the game had become too complicated for what it is: a duel started from a link, in a browser, in fifteen seconds.

What the data and the code said:

- **Destruction decided little.** In bot batches a ring-out ended 2–6% of rounds; Grakk mirrors lost no tiles at all; most rounds were over before the floor mattered. The document called it the second half of the core mechanic.
- **It cost a lot.** Each movement kind had its own rule over a hole (a shove falls, a pull flies over, a charge skims, a slow drag does not), `terrain.ts` ran after everything else to settle falls, bots predicted their own path to stay on the floor, every ground strike carried a `floorDamage` to tune, snapshots carried floor deltas, and the client had a floor renderer, a fall kill cam and a drop ragdoll.
- **It undercut the slam.** With walls and the arena wall breaking as well, a long round ran out of things to slam into: the interaction that does happen every round.
- **A fall was all or nothing**: death at full health from one 3 m shove, whatever shield or counter was up.
- **Seven slots** meant two cooldown buttons with the same job in most kits (two delayed blasts on Pyra, two shoves on Lune, a poke beside the signature skill on Grakk and Gochu).
- **Seven ability kinds had no champion** (lift, swap, ricochet/pierce, charged shot, recoil, reflect, trap), each with a behaviour, a bot rule, a telegraph, events and scenario tests that every change to the sim had to keep working.

## Decisions

1. **The arena is solid.** No tile health, no crumbling, no holes, no falls. The arena wall is one unbroken ring (`wallPenetration`, a function of the radius again). `terrain.ts`, `Forced.skim`, `draggedBy`, the rim sections, `floorDamage` on abilities and the floor/rim/fall events are removed. The tile grid stays, as the grid surfaces are painted on.
2. **What an arena is built of does not break.** Concrete, stone, wood, spikes and bumpers have no health. Only what is movable (crates, barrels) or made by an ability (a raised wall) breaks (`breakable` in `combat.ts`). Stable geometry is what makes slams and the fog of war learnable.
3. **The glass hall is removed**: its one mechanic was the breaking floor. So are the surfaces that existed only for destruction (glass, tempered glass, grate, dais, pit) and the resonator.
4. **Six slots.** `AbilitySlot` loses `e`, and the ability that was on E is cut from every kit: Ring of Fire (Pyra), Shield Bash (Grakk), Shatter (Cairn), Surge (Lune), Spicy Crab (Gochu), Back Drop (Hystrix). Keys: LMB, RMB, Space, Q, **E = companion, R = ultimate**. (The first version of this change cut by role, so that every kit kept a shove: it took Axe Throw and Spicy Tteokbokki and moved Shield Bash and Spicy Crab to RMB. It was reversed a day later in favour of keeping both ranged attacks.)
5. **Ability kinds without a champion are deleted**, with their state, events, bot rules, telegraphs and tests: lift, swap, charged shot, recoil, reflect, trap, the ricochet and pierce flags, and the ground line (Shatter was its only user). Git keeps what is needed to bring one back. Kept without a champion: the hook (it is small and the orb's pull depends on it), `buff` (data only) and the Owl.
6. **Rifts move from sudden death to the layout.** `LayoutConfig.rifts` + `rules.rifts`: a rift runs its cycle (dormant, warn, erupt) for the whole round. Sudden death is the shrinking zone alone. **The Forge** is a second arena built on them: four rifts round the orb erupting in turn, a pillar right behind each.
7. **A round starts with a quarter of the energy bar** (`rules.energy.start`): one companion command from the first second.
8. **The slam is shown before it happens.** `packages/sim/src/preview.ts` (`shoveOutcome`, `slamCues`) forecasts, read-only, where a shove would take a unit and which of a champion's shoves would slam an enemy as it is aimed now; the client draws it for the viewer. It lives in the sim so that it uses the sim's own geometry, and it is tested against what the sim then does. *(The cue itself was removed on 30 November 2026 at the owner's call; `shoveOutcome` stays, for the bots.)*

## What the game is after this

Close to Battlerite, on purpose: that game is no longer developed, and "Battlerite from a link in the browser" is a product, not a lack of ideas. What is its own:

- **Every champion is two.** The companion is on E, costs a quarter of the bar and leaves something on the field that the champion's other buttons use (a wall to slam into, a ball to knock on, a lens to shoot through).
- **The slam is a rule of the arena, not of a few abilities.** Every shove into anything solid, a companion included. Five of the six kits have one; **Grakk has none** since Shield Bash was cut, and Gochu's is his companion's roll. `content.test.ts` names the exception. This weakens the claim and is an open question in `GAME_DESIGN.md` §8.

Arenas with one mechanic each are variety, not identity; they are added one at a time.

## Consequences

- The code got smaller: about 4,800 lines removed and 1,400 added across the sim, the content, the client and their tests (the additions are mostly the Forge, the slam cue and their tests).
- **Balance is unverified.** Every win rate in `GAME_DESIGN.md` predates the cuts. Each kit lost a damage button; Grakk and Gochu lost the one that shoved (and Grakk a stun); Lune lost both of her floor tools' second purpose. A bot batch on both arenas was run on 30 November 2026; its strong skews, and how much weight a batch gets (little: people play nothing like the bots), are in `GAME_DESIGN.md` §8.
- The slam is now the only payoff of a shove. If 0.6 s and 10 damage prove too little, the levers are the default stun and damage, spiked walls and rifts, not a new system.
- `MatchState` lost `floor`, `rim`, `traps` and the per-unit fall bookkeeping; snapshots lost the floor delta (`NetSnapshot.floorPatch`). Rifts are in the state from the start of a round on a layout that has them.
- Some art is no longer used and was left on disk for a later decision: the painted icons of the cut abilities in `assets/art/abilities/` (`ring`, `bash`, `shatter`, `surge`, `spicycrab`, and the older `hook`, `lift`, `swap`, `longshot`, `trap`, `pot`), and the `ring_burst` and `bash_hit` animations inside the shared Spine files.
- A pit could come back as one arena's static hazard, with a fall that costs health rather than the round; that would be a layout feature like the rifts, not the system of ADR 0004.
