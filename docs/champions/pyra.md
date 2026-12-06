# Pyra — Fire Mage, ranged

HP 170. Kites, applies burn, punishes bad positioning.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Fire Bolt | Projectile, keeps a burn going | Wind-up 0.35 s (move ×0.1), 30 m/s, range 11 m, 11 dmg, cd 0.4 s, pushes crates (3 m/s). **On a foe that burns, the burn runs 1 s longer**, never past the length it was put on for (`OnHit.prolongs`, December 2026; Battlerite's Ashka keeps Ignite going the same way): what Fireball, Firewall and the Wisp light, her bolts keep alight; on a foe that does not burn it lights nothing. A hybrid effect: Spine `pyra_cast` and `pyra_bolt_hit`; in flight, in code, a small ball of fire with a ribbon of flame (`pyra_fire_bolt`, `render/vfx/FireShots.ts`), bigger once kindled |
| RMB | Fireball | Heavy projectile | Wind-up 0.75 s (move ×0.25), 38 m/s, range 13 m, 20 dmg + burn 4/s for 3 s, cd 5 s, pushes crates (8 m/s). Splits into 3 when passing through the Wisp. A hybrid effect: Spine `pyra_cast_big` on the release; in code (`pyra_fireball`, `FireShots.ts`) a ball gathered in her hand through the wind-up, a heavy ball of fire with a wide ribbon and smoke (smaller on the three shards), and a blast that cools over cracks of fire |
| Space | Blink | Teleport to cursor | **Wind-up 0.2 s** (move ×0.8; since November 2026: a beat to place the cursor, and it can be interrupted), up to 8 m, cd 7 s. The spot she will arrive at is drawn during the wind-up. A hybrid effect: Spine `pyra_blink_out` where she left and `pyra_blink_in` where she arrives, and in code three ribbons of fire braided along the jump (`pyra_blink`, `render/vfx/BlinkTrail.ts`); Flash Fire's blast is a ring of low flames rushing out |
| Shift + Space | **Flash Fire** (EX Blink) | Teleport, blast on arrival | 25 energy. The same Blink, and everyone within 2.5 m of where she arrives takes 6 dmg + knockback 3 m away from that point (the rule's slam); flings crates. The blast's reach is drawn during the wind-up. She has to land beside the enemy, on the side away from the wall, and has no Blink left to leave with |
| Q | Flame Shield | Knockback + shield | Instant. Enemies within 3.4 m: 6 dmg, knocked back **3 m** (slam); pushes crates; shield 25 for 2.5 s, cd 9.5 s. (It was 5 m at first: an instant, unannounced shove that long reaches a wall from anywhere.) Drawn in code (`pyra_flame_shield`, `render/vfx/FlameShield.ts`): a ring of low flames rushing out, and a shell of heat around her while the shield holds, bursting when it goes (in place of the plain shield bubble) |
| E | **Firewall** | Stripe of fire | Wind-up 0.3 s (move ×0.6), up to 4 m, **6 m long across the aim**, 0.8 m thick, 3.5 s, cd 10 s. Enemies in it: burn 3/s for 2 s + a fading slow 30%, on its own clock every 0.5 s. Blocks nothing. **Her shots that cross it are kindled**: a Fire Bolt adds burn 2/s; a Fireball is easier to land (hitbox 0.8 m) and burns 6/s, its split shards 4/s. **The Wisp that touches it is charged** for the rest of its time out: a 5-dmg spark every 0.7 s at 14.5 m/s (5 → 7.1 dmg/s); a spark that crosses it adds burn 2/s. Burns do not add up, so the gain is a floor under her damage, not a multiplier |
| R | Wisp | Companion command | See §2.1 |
| X | Meteor | Big delayed AoE | 100 energy, wind-up 0.2 s, max range 13 m, r 4 m, delay 1 s, 45 dmg + stun 0.8 s, pushes crates (14 m/s). Drawn in code from the cast to the smoke (`render/vfx/Meteor.ts`, §6) |

Her only stun is the Meteor's now (Ring of Fire, a second delayed blast on E, was cut): she controls by distance, burn and the shove on her shield, not by locking the enemy down.

## R (row moved from the companion table in GAME_DESIGN.md)

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Wisp**, flies | Pyra | 30 | Flies to a point (max 11 m) and holds it for 6 s as a sentry, shooting sparks (4 dmg every 0.8 s at 18 m/s, flying 6 m, at enemies within 6 m). cd 11 s | **Fireball through the Wisp splits into 3** (12 dmg + burn 3/s for 2 s each). **Through her Firewall it is charged**: a 5-dmg spark every 0.7 s at 14.5 m/s for the rest of its time out; a spark that crosses the wall burns 2/s |

## E draft (moved from GAME_DESIGN.md "E is control")

**Pyra's Firewall, a draft** (1 December 2026, the owner's direction: shots and the Wisp grow stronger through the wall, without a dramatic gain). The Wisp is her lens (the Fireball splits through it); the wall is her forge. Starting values, all to be played before they are trusted:

| | Value |
|---|---|
| The wall | Wind-up 0.3 s (move ×0.6), the stripe drawn on the ground; up to 4 m away, **6 m long across the aim**, 0.8 m thick; stands **3.5 s**; cd **10 s**. Blocks nothing: bodies and shots pass, sight is not cut |
| An enemy in it | `burn` 3/s for 2 s and a fading `slow` 30% over 1 s, put on again every 0.5 s while they stand in it. A shove through it (Flame Shield, Flash Fire) drags them across it |
| **Kindled Fire Bolt** (a bolt of hers that crosses it) | Adds `burn` 2/s for 2 s to its hit |
| **Kindled Fireball** | Hitbox 0.62 → 0.8 m (easier to land), its burn 4/s → 6/s (+6 dmg over 3 s). Kindled and then split by the Wisp, the three shards burn 3/s → 4/s |
| **Charged Wisp** (the Wisp flies through, or is out when the wall goes up on it) | For the rest of its time out: a spark every 0.8 → **0.7 s**, **4 → 5 dmg**, sparks fly 18 → 26 m/s. 5 → 7.1 dmg/s: at most about +12 damage over a whole command |
| **Kindled spark** (a spark that crosses the wall, charged Wisp or not) | Adds `burn` 2/s for 2 s, as a kindled bolt |

Why this is not dramatic:

- **Burns do not add up.** `burn` stacks as *most*: one burn runs, the one with more left to give. A kindled bolt or spark adds damage only while no bigger burn is running (between Fireballs), and kindled shards and a kindled ball do not burn three times over. The bonus is a floor under her damage, not a multiplier on it.
- **It asks for a geometry.** A shot is kindled only if the wall stands between her and the target; the Wisp only if it is sent through it. The enemy breaks it by walking round 6 m of stripe, by killing the Wisp (30 HP, +20 energy for the killer), or by fighting where the wall is not between them.
- **Size of the gain**: with the wall up 3.5 s of every 10 s, a cycle where everything lines up is worth about 10–20 extra damage (a kindled Fireball's +6, bolts' burn between balls, the charged Wisp's +12 at most): under half a health block, paid for with the button's cooldown and the Wisp's quarter of the bar.
- It is still **control first**: what it does alone is make a melee champion go round or arrive slowed and burning, and give her shoves something to throw into.

Open on the draft: kindle her ally's shots too in 2v2 (a plain `burn` 2/s), or only her own? Is the charged Wisp readable (it should burn brighter, and its sparks look like small Fire Bolts already)? Does the wall's slow hold a melee champion too long at the stripe?

Built, it needs: a stripe zone (the zones are circles now), a projectile's `throughFirewall` (what crossing its owner's wall does to it, like `throughCompanion`), a companion's `charged` state with the numbers it changes, a telegraph, a bot rule (put the wall between her and a melee champion, send the Wisp through it), and scenario tests for each kindle.
