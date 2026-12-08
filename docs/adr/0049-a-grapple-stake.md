# ADR 0049: A grapple stake in place of the web

Status: accepted and built on 6 December 2026 (numbered 0047 on its branch; renumbered when merged beside ADR 0046 and 0047 of main) (the owner's call, after seeing the web in play). Supersedes [ADR 0048](0048-a-web-sticky-and-sieve.md). Builds on [ADR 0041](0041-solid-bodies-and-strong-shoves.md).

## Context

ADR 0048 gave Atrax's R a web: a 4 m wall of silk across the throw that stopped bodies but not shots or sight (`sieve`), torn by enemy shots, and held a body thrown into it (a fourth `Body`, `sticky`, its `Impact` `stick`: a root, no stun). In play it looked poor and read worse: a flat silk sheet nobody took for a wall, a body rule found nowhere else in the arena, and a second way through an obstacle for shots to learn. The owner's direction: Atrax is a man first, an assassin, and his R should be a tool: a tall iron stake he throws in an arc and perches on, with a flat top to crouch on.

## Decision

1. **The companion command `stake`** (`CompanionDef.command.kind`): the stake is thrown (`thrown`: it flies over anything) to a point up to `maxRange` (9 m), and where it lands it is driven in: an obstacle of kind `stake`, a circle of `radius` (0.4 m), `hp` (50), standing `duration` (5 s), `maxActive` (1) at a time, the oldest pulled out first (`driveStake` in `companions.ts`, built by `raisePost` in `combat.ts`, which shares `putUp` with `raiseWall`). It emits `stakeDrive`.
2. **The obstacle kind `stake`** is a row of `OBSTACLES`: `hard`, `breaks`, `tall`, not `movable`. Nothing else: a shove into it is a slam like any hard wall, it stops shots and cuts sight, and being tall it is a wall to Atrax through `perchable` (his line perches him on it, a leap beside it is off a wall), with no path of its own.
3. **Removed**: the `Body` `sticky`, the `Impact` `stick` and `rules.stick`; the obstacle trait `sieve` (its pass-through in `projectiles.ts`, its exception in `blocker` and `blocksSight`); the kind `web`, its command, the `webSpin` and `stick` events. `Body` is back to hard, soft and springy.
4. **Presentation**: `render/StakeModel.ts` (a faceted iron cone foot, a black lacquered shaft banded with iron, a flat hexagonal steel top with bone hooks at its rim and eight spider eyes engraved on it, a thing with no face); in flight it turns end over end on an arc (`Units.ts`), and the floor shows a ring where it will land (`Fx.ts`). Perched on a stake (as on any wall), Atrax is up on its top in the sim and drawn crouched there (`ChampionView.perchTop`).

## Consequences

- One fewer body and one fewer trait for players and for the code: every obstacle is again hard, soft or springy, and shots pass only what is low (`groundOnly`).
- The stake is a wall an ally slams enemies into (a stun), which the web avoided on purpose. It is one small post (0.8 m across), not a 4 m fence, so the shove has to be aimed; whether that is too generous is for play to say.
- It blocks shots, so it is also a little cover for him. 50 health and 5 s bound it.
- A new obstacle that holds without stunning would need its body back: a value of `Body` and an ADR, as `ADDING_CONTENT.md` says.
