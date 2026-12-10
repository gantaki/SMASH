# ADR 0041: What is solid says what it is made of; only a strong shove makes an impact

Status: accepted and built on 4 December 2026, at the owner's call. Builds on [ADR 0029](0029-wood-gives.md) (a shove into wood is a bump, not a slam) and replaces its table `OBSTACLE_IMPACT`; amends the slam rule of `MECHANICS.md` "Knockback and the slam" ("every shove, from every champion, into anything hard").

## Context

ADR 0029 made the material decide what a shove ends in, and put the answer in one table. The table answered for obstacles only, and only that one question:

- **What a kit leaves on the field was not in it.** A companion lying as cover and the arena wall were a slam because the code said so, in four places. Rosmar's Anchor was hard by being in a loop over units in `cover` mode, not by anything its data said; a soft thing left by an R could not be declared at all. The check "a companion lying as cover" was written out 21 times in 9 files.
- **"What does this shove run into" was worked out four times**: by the shove (`moveForced`), by its forecast (`shoveOutcome`), by the bots' `wallBehind` (which looked only at where the shove would end, so a thin wall on the way was missed), and by Fold Over's `standsIn`. Two of them answered differently when two things were touched at once.
- **The rest of what an obstacle kind is was a list of kinds in each file that asked**: what breaks in `combat.ts`, what is tall in `geometry.ts` and again in `vision.ts`, spikes in three places. ADR 0029's "a bench is one row, nothing in `combat.ts`" was not true.
- **Every shove made an impact**, however short: a bumper's 2.2 m kick stunned against a wall beside it with nobody to credit, and so did the far end of Tala's Fanfire, which its own description calls a nudge.

The owner asked for a clear line between what is hard (a wall slam) and what is soft (a blow against a crate or other wood), one that what an R puts on the field falls under too (the Anchor is hard while it lies), with weak shoves making no impact, and for it to be changed in one place from now on.

## Decision

1. **Everything solid declares what it is to a body thrown into it: its `Body`**, `hard`, `soft` or `springy` (`packages/content/src/types.ts`). Once per thing, in content:
   - an obstacle kind: a row of `OBSTACLES` (`arena.ts`), which holds everything else the rules ask of a kind as well (`breaks`, `tall`, `movable`, `spiked`, `groundOnly`);
   - the arena wall: `ARENA_WALL` (whether it is spiked stays the layout's);
   - what an R leaves lying: `CompanionDef.cover`. The Anchor, the Boulder and the Kimchi Jar are hard, the Hoglet hard and spiked (`spiked` moved in here);
   - an effigy: `EffigyAbility.cover` (Tenebra's is hard, the owner's call: wax, but it stands like a wall).
   `content.test.ts` holds that every companion that lies as cover says what it is and no other does.
2. **`BODY_IMPACT` turns a body into an outcome**: hard is a slam, soft a bump, springy a bounce. The numbers stay where they were (`rules.slam`, `rules.bump`, `rules.spikes`, `rules.bumper`, `rules.impact`).
3. **One query asks what is solid**: `contactAt` in `packages/sim/src/solids.ts` gives what a body at a point touches (an obstacle, a unit lying as cover, the arena wall), how to set it back, and what that thing is made of. A unit is solid only while it lies as cover, and `liesAsCover` (`state.ts`) is the one place that is read. The shove, its forecast, the bots' `wallBehind` (now the forecast with a little slack, in `bot.ts`; it is told when what it asks about is a carry or a throw), Fold Over and a slide's "what stops me" all ask it.
4. **One outcome**: `packages/sim/src/impact.ts`. `shoveImpact` is what a body thrown (or dragged, for the one pull that slams) into something gets; `setDownImpact` what a body put down inside something gets (Fold Over: the rule's alone, as before). Both events say what the body met (`into`: an obstacle, a unit or the wall).
5. **Of two things touched in the same tick, the one the body is deepest into decides** (it ran into that one first); of equals, the harder. For a body set down, which came from no direction, the hardest (as `standsIn` had it).
6. **Only a strong shove makes an impact.** A shove of fewer than `rules.impact.minShove` meters (2.25) is weak: what it runs into only stops it. No slam, no bump, no bounce, and the thing takes nothing and is not sent off.
   - The distance is **the one its ability gives it** (after a `falloff`), not what the body's light, adrift or the floor then make of it: the line is read off the button.
   - It is **where `{light}` ends in a description** (`KNOCKBACK_LIGHT` in `rich.ts`): a button that says "a light *Knockback*" cannot slam, and `content.test.ts` holds that a shove that weak is said `{light}`.
   - **What carries or throws a body is always strong**: a charge's carry, a throw over the thrower (Pinch Toss, Keelhaul), a throw to the wall (Snag).

## Why

- **One place per answer.** A new obstacle is a member of `ObstacleDef` and a row; a new thing an R leaves lying is one field on its definition; a change to what counts as solid is in `contactAt`, and to what an impact does in `impact.ts`. The forecast and the shove cannot disagree on what is solid or what it is made of, because the forecast does not work that out a second time. (They can still differ on a graze, as before: the forecast walks in 0.1 m steps, the shove in ticks; about 1 shove in 100 of a random sample.)
- **The line of a weak shove is the declared distance, not the speed at the wall.** Speed is the physical answer, but nobody can read it in a fight: the same button would slam from two steps and not from three. A distance on the button, said in the word the description already uses, is a rule a player can know before pressing.
- **A weak shove is stopped rather than softened** (no small bump of its own): a third outcome between a bump and nothing would be one more thing to read for a shove that is, by its own description, a nudge.
- **Nothing moves in the kits.** Every shove a champion has is 2.5 m or more. What is weak today: a bumper's kick (2.2 m; its bounce, 4.5 m, is strong) and the far end of Fanfire (under 2.25 m beyond about 6.9 m of its 8.5).

## Consequences

- A kit can now be given a nudge that moves without stunning (a `{light}` *Knockback*), which the slam rule made impossible.
- What changes in play beside the weak shove: a body touching two things at once is decided by depth, not by the order of the obstacle list; a bot's wall check sees a wall on the way, not only one where the shove would end; a body thrown into an effigy no longer spills its owner's jar; a shot whose shove fades with distance and that a deflect turned back is measured from where it turned (it was always at its weakest before, which the new rule would have made a shove that never slams).
- `OBSTACLE_IMPACT`, `standsIn`, `slamInPlace`, `bumpInPlace` and the `obstacle` field of the `bump` event are gone (`into` replaces it).
- Crates are still asked for by kind where a rule is about crates as such (what an ability pushes, what flies and rams): `movable` is read where a thrown body meets one.
- Tests: `packages/sim/src/solids.test.ts` (the query, the Anchor, the single outcome, where the rules meet: a weak shove into cover and the arena wall, depth deciding, the jar, a carry for the bots), `impact.test.ts` (the weak shove), `content.test.ts` (the table, the companions' `cover`, the line and the word `{light}`).
- The bots have not played it: a cross-kit smoke run would be worth one, if the owner asks (CLAUDE.md, rule 6).

## Amended (10 December 2026)

On the owner's call Lune's `light` adds meters instead of a share (0.5 m a stack, `rules.displacement.lightPerStack`),
and **those meters count toward the line**: a shove is strong when the distance its ability gives plus what the
target's light adds reaches `rules.impact.minShove`. Adrift and the floor still do not count. So her 1 m Ebb is weak on
its own and strong on three stacks (`litDistance` in `packages/sim/src/status.ts`, read by `knock`, `shoveOutcome` and
the bots' `wallBehind`). A drag has no distance to add to: each stack makes it 10% faster (`dragPerStack`). The word a
description says a weak shove with is now `{weak}` (`{слабое}`), not `{light}`, which read as her status.
