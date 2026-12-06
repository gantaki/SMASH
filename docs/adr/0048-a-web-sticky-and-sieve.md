# ADR 0048: A web: a body that holds, an obstacle shots pass

Status: superseded on 6 December 2026 by [ADR 0049](0049-a-grapple-stake.md) (the web, the `sticky` body and the `sieve` trait are gone). Was accepted and built on 5 December 2026 (numbered 0046 on its branch), with Atrax's rework (the owner's call: Web on R, Silk Spray on E, Frenzy on X). Builds on [ADR 0041](0041-solid-bodies-and-strong-shoves.md) (what is solid says what it is made of) and adds to it a fourth `Body`, which `GAME_DESIGN.md` §3 "Adding content" says needs an ADR.

## Context

Atrax's R had been the Kite: a spiderling hanging in the air that was a wall to him alone (his line stuck to it, a leap beside it was off a wall), cover to nobody, and hit through by shots. It needed three special paths in the sim (a perch on a unit, `CompanionDef.shotsPass`, the `hang` command) and nobody reading the field could tell what it was. The owner kept one idea of the brainstorm: a web he throws, which stands for 5 s.

A web had to be three things nothing in the arena is:

- **A wall for bodies, not for shots.** If it stopped shots it would be one more raised wall (Cairn's), cover for Atrax on top of a counter and a leap. If it stopped nothing it would be the Kite again.
- **Something a body thrown into is held by, not stunned by.** A slam into it would hand every ally's shove a free stun beside the arena's own walls; a bump would make it wood. What silk does is hold.
- **A wall to his kit**: his line perches on it, his leap from beside it is off a wall.

## Decision

1. **A fourth `Body`, `sticky`**, and its `Impact`, `stick` (`BODY_IMPACT`). A body thrown into something sticky stops there with `rules.stick`: **root 1 s and 5 damage**, no stun. Quills are driven in by it, as by a bump. Like every impact, only a strong shove makes it (ADR 0041). Of two things touched at once, sticky ranks between hard and soft (`HARDNESS` in `solids.ts`). `setDownImpact` (Fold Over) gives a stick too.
2. **An obstacle trait, `sieve`** (`ObstacleTraits.sieve`, a row of `OBSTACLES`): it stops bodies (walking, shoved, leaping into it), but **not shots and not sight**. A shot flies through it, and **a shot of the other side tears it** (its damage off the obstacle's health) as it passes, once. A tether (Atrax's Dragline) is the one shot that sticks to it. `blocker` (`geometry.ts`) skips a sieve unless asked about walking or about a line; `blocksSight` (`vision.ts`) skips it.
3. **The obstacle kind `web`**: `sticky`, `sieve`, `breaks`, `tall`, not `movable`. Tall makes it a wall to Atrax through the one predicate that already said what he perches on and leaps off (`perchable`), with no path of its own.
4. **The companion command `web`**: the companion is a ball thrown to the point, which on arrival raises a `web` obstacle across the throw through `raiseWall` (moved to `combat.ts` and shared with the raised wall), then leaves. `maxActive` of its owner's stand at once. What an ability raised is now asked one way, `raised(o)` (`o.source !== ""`), where the sim used to list `wall` and `furrow`.

The Kite's paths are removed: the perch on a unit (`PerchOn` `unit`, `anchorOf`), `CompanionDef.shotsPass`, the `hang` command.

## Consequences

- A new soft-but-holding thing (a net, a bog of tar standing up) is a row: `body: "sticky"`, and `sieve` if shots pass it.
- An ally's shove into a web is a root, not a stun: the web makes a fight in the open look like a fight at a wall for the shove's owner, at a lower price than a slam. Whether that is too much (every kit has a shove) is for playtests.
- Shots and sight pass, so a web is never cover. A ranged enemy tears it with a few shots (40 HP); that is its counterplay.
- The bots' forecast (`shoveOutcome`) reads the body like any other, so a bot can foresee throwing someone into a web.
