# ADR 0019: The Carom table, a ruleset of its own

- **Status:** accepted (experimental)
- **Date:** 2026-11-30
- Builds on [ADR 0010](0010-arena-layouts.md) (arena layouts), [ADR 0012](0012-solid-arena-six-buttons.md) (the solid arena) and [ADR 0018](0018-arena-shapes.md) (arena shapes).

## Context

Playtests found the most fun in shoving companions and bodies into walls and into each other: the slam played through something else. The question is whether that carries a game of its own, between an arena brawler, billiards and pinball (GAME_DESIGN §2.7, the Carom table). The cheapest honest test is a playable prototype inside SMASH, on the deterministic sim that already has shoves, slams, crates and bumpers, without forking the game or touching how the ordinary arenas play.

## Decisions

1. **A ruleset belongs to an arena.** `ArenaLayout.ruleset?: Ruleset` (only `"carom"` for now); left out, the ordinary fight. Picking the arena picks the rules, so the menu, the online lobby, snapshots and replays need nothing new. `caromOn(state)` (floor.ts) is the one question; it is off on the training range's lab, which is not the table.
2. **Only impacts hurt.** In `hurt()`, a hit that is not both `dot` and `blow` (a direct hit, a burn, a zone tick) deals `rules.carom.directDamage` of its damage on a unit; impacts (slams, rams, blasts, a counter's punish) deal all of it. Whatever else a hit carries (a shove, a status) still lands.
3. **Damage does not kill; a pocket does.** A champion's health stops at 0 without dying, and `knock()` (and its forecast, `shoveOutcome`) carry a champion `1 + knockbackGrowth × (1 - hp / maxHp)` times as far (`shoveGrowth`, carom.ts). A body moved by `moveForced` over a pocket falls in (`fallIntoPocket`, combat.ts): a champion dies, a companion is killed. `resolveSolid`, `hitsSolid` and a companion's push-out keep a body on its own feet at the pocket's lip.
4. **Pockets are layout fixtures** (`LayoutConfig.pockets`), like rifts and portals: generic, so any layout could have them; the ruleset only decides what else changes. Their width widens from the start of sudden death (`pocketRadius`), computed from the round clock, so nothing extra is stored.
5. **A ball is an obstacle that slides.** `ObstacleDef` `ball` with a `weight`; in the state, `Obstacle.kind: "ball"` with `ball` and `back` (a pot's respawn clock). `slides(o)` (crate or ball) replaces the crate checks wherever something is moved (abilities, charges, rolls, hooks, conveyors, portals, gravity wells), so every way to move a crate moves a ball. Balls have their own physics in `obstacles.ts`: rolling friction, a reflection with restitution off cushions and obstacles, momentum-sharing collisions by mass, a bumper boost, a ram scaled by speed, potting. `cueSpeed` makes any blow that reaches a ball send it at least `rules.carom.cueSpeed`, so a basic attack that pushes no crate is still a cue.
6. **No orb on the table** (`updateOrb` returns), and the zone never closes there (`updateSuddenDeath` starts sudden death for the clock and the pockets, and stops there).
7. **Bots get one lesson**: a pocket on a shove's path counts as a payoff (`ShoveOutcome.pocket`, `shovePays`, `wallBehind`). They do not aim balls.

## Consequences

- The ordinary arenas are unchanged: every carom rule is behind `caromOn`, and the shared changes (`slides`, `cueSpeed`) are no-ops for crates.
- A potted ball's spot can be taken when it is due back; it waits until it is free.
- Numbers in `rules.carom` are first guesses: tuning them toward a bot batch would be meaningless (bots play it as a brawl).
- If the experiment holds, the next step is kits designed for the table (how a fighter changes the physics: spin, weight, sticky blows) rather than reusing kits built around damage; if it does not, removing it is deleting the arena, `carom.ts`, the ball branch in `obstacles.ts` and the `caromOn` checks.
