# Gochu — Crab infiltrator, melee skirmisher

HP 190. A small, wiry crab who stands upright on two legs and has four arms (one big claw, one dainty claw, a thin lower pair); a runaway from a pot of chili ramen. One sentence: **burns from range, vanishes, strikes from the steam and slips away sideways.**

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Sear Claw | Melee cone | Wind-up 0.21 s (move ×0.85), range 2.75 m, ±55°, 12 dmg, cd 0.30 s. **Ambush** (empowered by Broth Steam): 26 dmg + slow 45% (1 s) |
| RMB | Spicy Tteokbokki | Projectile | Wind-up 0.45 s (move ×0.4), 32 m/s, range 12 m, 21 dmg + burn 4/s for 3 s, cd 4 s (4.2 until 4 December 2026). Was 18 dmg at 17.5 m/s: he was the weakest bot in every pairing |
| Space | Side Scuttle | Scurry dash | 2.5–6.5 m in 0.28 s, slips through champions, leaves 3 chili-sauce zones (r 1.5 m, 3 s: 5 dmg + burn 3/s + slow 25% every 0.5 s); **`shield` 20 for 2 s** as he goes, his shell (`self`, December 2026), cd 5.5 s |
| Q | Broth Steam | Veil (stealth) | Instant. A steam cloud where it starts; unseen by enemies for 2.2 s unless one is within 2.5 m (they see a shimmer), move ×1.25, empowers the next Sear Claw for 3 s. Starting any other ability, a direct hit, a slam or a flying crate ends it (burns and zones do not), and with it the unspent ambush: only Sear Claw spends it. cd 9 s |
| Shift + Q | **Crab Ambush** (EX Broth Steam) | Veil, ambush that throws | 25 energy. The same veil; the Sear Claw out of it is the lunge that was Spicy Crab: 18 dmg + knockback 4 m, **slam: stun 1 s** (+10 dmg, the Kimchi Jar counts as a wall). Less damage than the plain ambush unless it ends in something solid |
| E | **Pinch Toss** | Cone, throws over him | Wind-up 0.3 s (move ×0.6), the cone and the way over him drawn. Range 2.4 m, ±40°: 14 dmg, and the enemy is **thrown over him to 2.5 m behind him**, whatever its light or adrift (a throw, not a shove); anything solid on the way is a slam (the Kimchi Jar counts, and breaks into brine). cd 7 s (12 dmg on 8 s before the batch of 1 December 2026). After a Side Scuttle through an enemy, the wall behind him is theirs |
| R | Kimchi Jar | Companion command | See §2.1 |
| X | Crab Ramen | Delayed AoE + zone | 100 energy, wind-up 0.3 s, max range 11 m, r 3.4 m, delay 0.8 s, 28 dmg + burn 5/s, leaves 3.5 s broth zone (6 dmg + burn 4/s + slow 35% every 0.5 s) |

Spicy Crab, a lunge that shoved 4 m (E), was the ability cut with the seventh slot, and with it the combos built on it (the lunge into a wall, into the jar, back across the sauce). His shoves now are the Kimchi Jar's roll and, since the EX abilities, the lunge itself as the ambush out of the EX veil (Crab Ambush). Burn belongs to the ranged and lingering parts of the kit (Tteokbokki, sauce, broth); the close-range hits are about the ambush.

Combos the kit is built around:

- **Ambush**: Q → walk in unseen → Ambush Sear Claw (slow) → pinches while the slow holds.
- **Jar into the wall**: Kimchi Jar rolled at an enemy with a wall behind them (slam, 0.6 s stun) → Tteokbokki or the Ambush lands on a target that cannot step aside.
- **Pot finisher**: with a full bar, a jar slam → Crab Ramen at once is too slow (0.3 + 0.8 s against a 0.6 s stun); it wants the Ambush slow or a pinned-down enemy instead.
- **Through and away**: Side Scuttle through the enemy (sauce behind) → Tteokbokki from the other side while they walk out of the sauce.
- **Way out**: Tteokbokki from range, Side Scuttle away over the sauce, Broth Steam when they still follow.

Stealth rules: the veil is part of fog of war (ADR 0006). `visibleTo` hides a veiled champion from every enemy eye further than the reveal range, line of sight or not, and before the 1 s reveal that damage gives (so a burn ticking on it does not show it). Bots therefore chase it to where they last saw it; the client hides its model, bar, edge arrow and damage numbers, draws a shimmer for an enemy within the reveal range and a see-through model for its own side. Online, the host still sends its position to the guest (the same prototype limitation as the fog).

## R (row moved from the companion table in GAME_DESIGN.md)

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Kimchi Jar** | Gochu | 65 | Curls for 0.3 s, then rolls up to 12 m bouncing off walls up to twice: 16 dmg + knockback 3 m; then stands as solid cover for 5 s (blocks movement, enemy projectiles, and triggers slams). cd 12 s | Rolled at an enemy with a wall behind them it is a slam, and where it stops it is cover to duck behind after a Side Scuttle. **Broken by his side it spills**: his Tteokbokki through it, or a body his Pinch Toss throws into it, leaves brine (r 2.5 m, 3 s: burn 3/s + slow 30%) where it stood; broken by enemy damage, nothing |

## E draft (moved from GAME_DESIGN.md "E is control")

**Gochu's Pinch Toss** (recommended). Wind-up **0.3 s** (move ×0.6): the cone and an arrow over him to the spot behind him drawn on the ground. Range **2.4 m**, ±40°: **12 dmg**, and the enemy is **thrown over him to 2.5 m behind him** (the side away from his aim); whatever solid is on the way is a slam (stun 1 s, +10 dmg; the Kimchi Jar counts). cd **8 s**. After a Side Scuttle through an enemy he faces them with the wall, the sauce or the jar behind himself, and throws them into it. **EX: Pepper Ambush** instead of the Crab Ambush, whose lunge was the cut Spicy Crab and would be a second shove: the same veil, and the Sear Claw out of it is **18 dmg + `blind` 2.5 s** (they see 4 m) instead of 26 dmg + slow: chili in the eyes, for a second veil or for a jar they do not see coming. With the jar: a body thrown into it breaks it into a puddle of brine (§2.1, the audit of the companions).
