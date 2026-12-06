# ADR 0029: Wood gives: a shove into something light is a bump, not a slam

Status: accepted and built on 2 December 2026; its table `OBSTACLE_IMPACT` was replaced by a `Body` on everything solid, and a weak shove makes no impact, in [ADR 0041](0041-solid-bodies-and-strong-shoves.md). Amends the slam rule of `MECHANICS.md` "Knockback and the slam" ("any knockback that drives a target into an obstacle … stuns for 0.6 s") and builds on [ADR 0016](0016-wood-breaks.md) (wood breaks).

## Context

Every shove into anything solid was a slam: a 0.6 s stun and 10 damage, the same against a concrete wall as against a crate or the low wooden barrier in front of a spawn. ADR 0016 made the material the rule a player can see for what breaks ("wood breaks, stone stands"); the slam did not follow it. A barrier that splinters under the body stunned like the arena wall, and the four crates in the open (two by the orb) were stun points in the middle of the arena, where nothing hard is meant to stand.

On 2 December 2026 the owner asked for the slam to follow the material too: a blow against a hard wall stays the slam it is; a blow against wood and other light things (benches and the like, later) is a fading slow and 5 damage instead of a stun.

## Decision

1. **What a body runs into decides the end of its shove, by what it is made of.** `Impact` in content is `slam` (hard), `bump` (light) or `bounce`; `OBSTACLE_IMPACT` (`packages/content/src/arena.ts`) gives it for every obstacle kind:
   - **slam**: stone pillars, concrete walls, spiked walls, raised walls (Cairn's walls are stone, and the Colosseum is a ring to be slammed into), furrows. Not obstacles but slams too: the arena wall and a companion lying as cover (the Boulder, the Kimchi Jar, the Hoglet are walls a kit brings, and Pinch Toss is built on throwing into the jar).
   - **bump**: wooden barriers, crates, powder barrels.
   - **bounce**: bumpers (unchanged).
   A new obstacle is one row there: a bench bumps, a statue slams.
2. **A bump** (`rules.bump`): the body stops against the obstacle, takes **5 damage** and a **fading slow of 60% over 0.6 s**, and is **not stunned**. It is one rule for every shove, like the slam: an ability's own slam numbers (`Knockback.slamStun`, `slamDamage`, the charge's carry) and the Colosseum's multiplier do not apply to it. **Amended the same day**: Hystrix's quills are driven in by a bump as by a slam, with their damage and their stun (per quill `barbs.slamStun`, the bump's only stun). The first batch showed Hystrix, whose kit is the quills, losing more to the melee kits (Grakk 75% → 98% and 88%); the quills are a status he has already put on the enemy, a condition earned (`GAME_DESIGN.md` §5 "E is control", rule 4), so wood does not take them from him.
3. **What the body does to the obstacle is the same either way** (`rules.impact`): 20 damage to what can break, and a crate is sent off the way the body was going, credited to the shover. `rules.slam` keeps only the stun and the damage.
4. **The sim tells them apart in its events**: a slam is `slam` (the "Wall slam!" text, the slam voice line, the slam counted in a batch), a bump is `bump` (smaller dust, a light shake, no text). Both carry the quills they drove in (`stacks`), and both show Hystrix's venom flare.
5. **Bots count only a slam**: `shoveOutcome` reports the `impact` and `slam` only for what is hard; `wallBehind` ignores wood. A bot does not spend a shove or an EX to throw an enemy into a crate.

## Why

- **The rule follows what a player sees**, as ADR 0016's does: stone stands and stuns, wood breaks and gives. One look at what is behind the enemy says what a shove will do.
- **The hard control of a slam belongs to the geometry that is always there.** Wood is gone halfway through a round; the stun points a player learns and plans around were already all stone and concrete. Now they are the only ones.
- **Wood still pays.** A bump is a hit, a slow that makes the next shot land, damage to the barrier and a crate sent flying (which can still ram and chain into a slam): a reason to shove toward it, not a combo of its own.

## Consequences

- Slams in the middle of the arena (the crates by the orb, the barriers before the spawns) become bumps; kits that slam by shoving into crates lose some stun. Whether the bots' slam counts per champion move much is for a bot batch to show, if the owner asks for one.
- Tests: `packages/sim/src/impact.test.ts` (the rule, the forecast), `content.test.ts` (what a layout lays out that breaks bumps, everything else of it slams).
- A future light obstacle (a bench, a stall) is a kind in `ObstacleDef`, a row in `OBSTACLE_IMPACT`, its drawing; nothing in `combat.ts`.
