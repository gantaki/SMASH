# Gochu — Crab infiltrator, melee skirmisher

> id `gochu` · data [`packages/content/src/champions/gochu.ts`](../../packages/content/src/champions/gochu.ts),
> companion `kimchiJar` in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · status:
> art and animated model, HP 180

A small, wiry crab who stands upright on two legs and has four arms (one big claw, one dainty claw, a thin lower pair);
a runaway from a pot of chili ramen. One sentence: **burns from range, vanishes, strikes from the steam and slips away
sideways.**

Burn belongs to the ranged and lingering parts of the kit (Tteokbokki, sauce, broth); the close-range hits are about
the ambush. His shoves are the Kimchi Jar's roll and the Pinch Toss that throws an enemy over him into what is behind
him.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Sear Claw | Melee cone. The first pinch out of Broth Steam is an **ambush**: 20 dmg + slow 45% for 1 s | Wind-up 0.25 s (move ×0.85), 2.75 m, ±55°, 10 dmg, cd 0.3 s |
| RMB | Spicy Tteokbokki | Projectile: 12 dmg + burn 4/s for 3 s. Through his standing Kimchi Jar, it breaks the jar into brine | Wind-up 0.5 s (move ×0.1), 28 m/s, 11 m, cd 7 s |
| Space | Side Scuttle | Scurry dash that slips past champions, *Immaterial* in the middle. Shield 20 for 2 s (his shell). Leaves 3 chili-sauce zones (r 1.5 m, 3 s): burn 3/s + slow 25% every 0.5 s, no damage of their own | 3–7 m in 0.28 s, cd 7 s |
| Q | Broth Steam | Veil: unseen by enemies farther than 2.5 m (closer, they see a shimmer), move ×1.25, empowers the next Sear Claw for 3.5 s. A steam cloud marks where it starts | Instant, 2.2 s, cd 9 s |
| Shift+Q | Pepper Ambush (EX) | The same veil; its ambush pinch deals 18 dmg + blind 2.5 s (they see 4 m) instead of 26 dmg + slow | 25 energy |
| E | Pinch Toss | Cone that **throws the enemy over him** to land 2.8 m behind him (a throw: light and adrift do not change it). Anything hard on the way is a slam; the Kimchi Jar counts, and breaks into brine | Wind-up 0.2 s (move ×0.6), 2.8 m, ±40°, 14 dmg, cd 7 s |
| R | Kimchi Jar | 65 HP. Curls 0.3 s, then rolls 4–12 m, bouncing off walls up to twice: 16 dmg + knockback 3 m to the first enemy. Then stands as hard cover for 5 s | cd 12 s, 25 energy |
| X | Crab Ramen | Delayed falling AoE: a pot lands up to 11 m away, r 3.4 m, 28 dmg + burn 5/s for 3 s. Leaves a broth pool for 3.5 s: 6 dmg + burn 4/s + slow 35% every 0.5 s | 100 energy, wind-up 0.3 s (move ×0), delay 0.8 s |

A slam is the shared rule (stun 0.6 s, 10 dmg; [`MECHANICS.md`](../MECHANICS.md) "Knockback and the slam").

## How it plays

**The veil.** Broth Steam is part of fog of war ([ADR 0006](../adr/0006-fog-of-war.md), [`ARENAS.md`](../ARENAS.md)
"Fog of war"): a veiled Gochu is hidden from every enemy farther than the reveal range, line of sight or not, and a
burn ticking on him does not give him away. Starting any other ability, a direct hit, a slam or a flying crate ends
it; burns and zones do not. Ending it loses the unspent ambush with it: only Sear Claw spends the ambush. Online, the
host still sends his position to the guest (the same limit as the fog).

**The Kimchi Jar** is a wall he chooses to break. Rolled at an enemy with a wall behind them it is a slam; where it
stops it is cover. Broken by his side (his Tteokbokki through it, or a body his Pinch Toss throws into it), it leaves a
**puddle of brine** where it stood: r 2.5 m, 3 s, burn 3/s + slow 30% every 0.5 s, his sauce's numbers. It is gone
without counting as killed. Broken by enemy damage, it leaves nothing, so the puddle is his decision, not a trap
anybody springs. Two buttons act on it (RMB, E), which keeps it apart from Cairn's Boulder: the Boulder is a ball he
plays billiards with, the jar is a wall he trades for a zone.

**Pinch Toss** turns the Side Scuttle around: after he scuttles through an enemy, the wall, the sauce or the jar behind
him is behind them once they are thrown, and the toss lands them in it.

Combos the kit is built around:

- **Ambush**: Q → walk in unseen → ambush Sear Claw (slow) → pinches while the slow holds.
- **Pepper**: Shift+Q → blind ambush → a second veil, or a jar they do not see coming.
- **Jar into the wall**: Kimchi Jar rolled at an enemy with a wall behind them (slam, 0.6 s stun) → Tteokbokki or the
  ambush lands on a target that cannot step aside.
- **Toss into the jar**: jar down → Pinch Toss throws the enemy into it: a slam, and they stand up in the brine.
- **Pot finisher**: a jar slam → Crab Ramen at once is too slow (0.3 + 0.8 s against a 0.6 s stun); it wants the
  ambush slow or a pinned-down enemy.
- **Through and away**: Side Scuttle through the enemy (sauce behind) → Tteokbokki from the other side while they walk
  out of the sauce.
- **Way out**: Tteokbokki from range, Side Scuttle away over the sauce, Broth Steam when they still follow.

How he is beaten: he is short-ranged outside his one projectile; an enemy who keeps a wall out of his reach, stays
within 2.5 m of where he vanished or hits him once in the veil takes the ambush away.

## Open

- Balance: bots play him among the weakest kits. No number moves before people have played him
  ([`OPEN_QUESTIONS.md`](../OPEN_QUESTIONS.md) "How to read a bot batch").

## Look

Animated model `assets/characters/gochu.glb` ([ADR 0008](../adr/0008-animated-champion-models.md)); Pinch Toss borrows
the Sear Claw clip until it has its own. The Kimchi Jar is a placeholder built in code. Effects are drawn in code
(`apps/client/src/game/render/vfx/gochu/`): two jaws closing with a snap and a sear (the ambush hotter), a glazed cake
with a ribbon of heat, a glossy strip of chili sauce behind the scuttle, a steam cloud and wake (chili haze for Pepper
Ambush), dust and brine round the jar, and a cast-iron pot that falls, splashes and leaves its broth pool.
