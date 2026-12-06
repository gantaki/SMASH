# ADR 0052: No speed or weight stats: one run speed, and a shove moves everyone as far

Status: accepted and built on 1 December 2026.
Numbered 0022 when written, beside another ADR 0022; renumbered in the docs audit of December 2026.

## Context

A champion had three stats besides its radius: `hp`, `moveSpeed` and `weight`. Two of them did not earn their place:

- **Speed** ranged from 5.9 to 6.5 m/s, about 10%. That is too little for a player to feel or play around, yet it is
  the stat that matters most in a skill-shot duel (dodging, kiting, closing a gap) and the one a player can see least.
  The "tougher is slower" rule rested on a 0.6 m/s spread. Battlerite, the reference, gives every champion one speed and
  puts mobility in the buttons: a dash or a leap is seen, has a cooldown, and can be answered.
- **Weight** (0.85 to 1.25) divided every shove: the same 3 m was 2.4 m on Cairn and 3.5 m on Lune. It was defended
  while the wall slam was the game's core, but the slam is now one mechanic among several (§2.3), and the number was
  shown nowhere: whether a shove reaches the wall, which the player is meant to read, hung on a hidden stat.

At the same time the training range had tuned the run speed up by 8% as a global multiplier, so the numbers in the
champion files no longer said how fast anyone ran.

## Decisions

1. **One run speed.** `rules.movement.speed` (6.6 m/s) is every champion's top speed. `ChampionStats.moveSpeed` is gone.
   `Tuning.moveSpeed` stays as the training range's multiplier, 1 by default. Companions keep their own speeds.
2. **No weight.** `ChampionStats.weight` is gone; a shove, tug or drag moves every champion the distance on the ability,
   changed only by the floor and by statuses (`rules.displacement`).
3. **Lune's `light` is restated without weight**: each stack carries a shove 15% further (linear, 1.15 / 1.30 / 1.45),
   where it took 10% off the weight (1.11 / 1.25 / 1.43); the same cap of ×1.5 with `adrift`.
4. **The training dummy keeps its own pace** (`training.dummy.strafeSpeed`, 4.2 m/s), slower than a champion so it can be
   learned on.

## Consequences

- The one stat the player sees is health. A tough champion pays in reach, in its escape or in damage, not in a slower
  walk. Cairn (240 HP) and Grakk (212 HP) lost both their slower walk and their resistance to shoves, the price of their
  health: worth watching in play and in a bot batch.
- The Ticker (6.5 m/s) is now a little slower than every champion rather than as fast as the fastest: it still catches
  nobody who simply walks, as designed.
- Kits are compared by their buttons: a champion's mobility is its Space and whatever else of its kit moves it.
