# ADR 0068: A glass dome stops shots alone, on the way in

Status: accepted in January 2027 with Muran's first draft (the concept agreed with the owner on 1 January 2027). Beside
[ADR 0012](0012-solid-arena-six-buttons.md) and [ADR 0041](0041-solid-bodies-and-strong-shoves.md) (what is solid) and
[ADR 0036](0036-r-puts-something-on-the-field.md) (R puts something on the field).

## Context

The owner asked for a support who sets up protective or slowing domes and walls, after Battlerite's Pearl and Oldur. What the
sim had to offer stopped too much or the wrong thing: an obstacle (Krom's walls) stops both sides, bodies and shots; a
gravity well (Senba's Pleat) swallows shots that touch it from either way for two seconds; the shelved `slowDome` stops nothing. Muran's Cloche is
a place his side shoots out of and the enemy does not shoot into, and can walk into.

## Decision

1. **The glass is not an obstacle.** It is not in `state.obstacles` and not asked by `contactAt`: no body meets it, so
   there is no slam into it, no path round it, no sight behind it to lose. It is a circle that shots ask about, in one
   module, `packages/sim/src/glass.ts` (`glassShells`, `throughGlass`).
2. **Only a crossing counts, and only inward.** An enemy shot ends on the glass when it was outside a tick ago and is
   inside now. One fired from under the dome is never stopped, in or out: whoever walks in has earned it. A
   shot just fired counts as coming from its shooter, not from its muzzle, so standing against the glass is not a way
   through it. A shot a gate puts down inside crossed nothing (Senba answers a dome), a shot in the middle of a jump is over it,
   and a thrown weapon on its way back to its owner's hand is stopped by nothing, as by any wall.
3. **Area strikes, blows and bodies pass.** That is its answer, and half the roster has one.
4. **The dome on R is a companion with a body.** It is the knob in the middle: the shots the glass stops are dealt to
   its health, whoever is inside can strike it directly, and energy is paid as for any companion. Nothing shoves it
   (`movable`), because the whole dome would slide with it. The Glasshouse is the same glass with no body
   (`MatchState.glass`): nothing breaks it, it only runs out.
5. **His buttons read the dome by fields of their own**: `ProjectileAbility.throughGlass`, `BlinkAbility.intoGlass`,
   `ConeAbility.blowsGlass`, listed in `COMPANION_LINK_FIELDS`. The blink and the breath read the Cloche alone, so R
   and X stay independent; a shard gains by any glass of his.

## Consequences

- A new dome (a one-way wall, a dome that lets only allies in) is a shell in `glassShells`, if it is a circle. One that stops bodies is a
  different thing: it belongs with what is solid, and needs the client's prediction and the bots' way-finding.
- Bots do not see glass: a ranged bot shoots at who is under it until it breaks, a melee bot walks in as it would
  anyway.
