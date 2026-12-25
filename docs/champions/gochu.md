# Gochu — Crab infiltrator, melee skirmisher

> id `gochu` · data [`packages/content/src/champions/gochu.ts`](../../packages/content/src/champions/gochu.ts),
> companion `kimchiJar` in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · status:
> art and animated model, HP 195

A small, wiry crab who stands upright on two legs and has four arms (one big claw, one dainty claw, a thin lower pair);
a runaway from a pot of chili ramen. One sentence: **burns from range, vanishes, strikes from the steam and slips away
sideways.**

Burn belongs to the ranged and lingering parts of the kit (Tteokbokki, sauce, broth); the close-range hits are about
the ambush. His shove is the Pinch Toss that throws an enemy over him into what is behind him; the Kimchi Jar is the
shell he hides in and the thing he throws.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Sear Claw | Melee cone, a **chain of three** after Battlerite's Jamila: right claw, left claw (7 dmg each, quick), then both claws at once (14 dmg) on a longer wind-up, the pause that announces it. A chain left for 1.2 s starts over. The first pinch out of Broth Steam is an **ambush**: 20 dmg + slow 45% for 1 s (not part of the chain) | Wind-up 0.15 s, the third 0.45 s (move ×0.85), after it 0.25 s, 3 m, ±55°, cd 0.25 s: 28 a chain in about 1.5 s |
| RMB | Spicy Tteokbokki | Projectile that **splashes** (`ProjectileSpec.splash`): where it stops on an enemy or against anything solid, every enemy within 2 m takes 14 dmg + burn 4/s for 3 s; not at the end of its range. Through his standing Kimchi Jar, it breaks the jar into brine | Wind-up 0.6 s (move ×0.2), 36 m/s, 12.5 m, hitbox 0.4 m, splash r 2 m, cd 6 s |
| Space | Side Scuttle | Scurry dash that slips past champions, *Immaterial* in the middle. Leaves 3 chili-sauce zones (r 1.3 m, 3 s): burn 3/s + slow 25% every 0.5 s, no damage of their own. Into his standing Kimchi Jar, it **hides him in it** | 3–8 m in 0.28 s, cd 6 s |
| Q | Broth Steam | Veil: unseen by enemies however close they stand, move ×1.2, arms the next Sear Claw until used. A steam cloud marks where it starts | Instant, 2.5 s, cd 9 s |
| E | Pinch Toss | Cone that **throws the enemy over him** to land 2.8 m behind him (a throw: light and adrift do not change it). The orb is thrown the same way, and so is an enemy's companion a shove moves (a Standard, a Boulder, an Anchor, a Fork, a Sun Disc): it passes through him. Anything hard on the way is a slam; the Kimchi Jar counts, and breaks into brine. His standing jar in the cone he **throws 7 m over himself**: 12 dmg + stun 0.6 s to the first enemy it meets, and it breaks; a thin trail of brine behind it (r 0.8 m every 1.4 m, 3 s: burn 3/s + slow 25%) | Wind-up 0.2 s (move ×0.6), 2.8 m, ±40°, 14 dmg, cd 7 s; the jar flies at 18 m/s |
| Shift+E | Crab Slide (EX) | A dash: he slides up to 4 m toward the aim and stops at the first body in his way (an enemy, the orb, a companion a shove moves), which takes 14 dmg and is **thrown over him 4.3 m** behind him, 1.5 m further than the toss. Nobody in the way: he only slides. It does not throw his jar | Wind-up 0.2 s (move ×0.6), 1.5–4 m in 0.25 s, 25 energy, E's cooldown |
| R | Kimchi Jar | 50 HP. Thrown up to 8 m, it stands as hard cover for 4 s. Hidden in it (Space), he takes no damage and no control and heals 4 every 0.5 s; Space again (no sooner than 0.5 s) climbs out in Broth Steam, whatever its cooldown, and the jar is gone. Broken by an enemy, it leaves brine and stuns him 1 s if he was inside | cd 12 s, 25 energy |
| X | Crab Ramen | Delayed falling AoE: a pot lands up to 11 m away, r 3.4 m, 28 dmg + burn 5/s for 3 s. Leaves a broth pool for 3.5 s: 6 dmg + burn 4/s + slow 35% every 0.5 s | 100 energy, wind-up 0.3 s (move ×0), delay 0.8 s |

A slam is the shared rule (stun 0.7 s, 10 dmg; [`MECHANICS.md`](../MECHANICS.md) "Knockback and the slam").

## How it plays

**The veil.** Broth Steam is part of fog of war ([ADR 0006](../adr/0006-fog-of-war.md), [`ARENAS.md`](../ARENAS.md)
"Fog of war"): a veiled Gochu is hidden from every enemy eye however close, line of sight or not (only the Owl's eye
makes him out, within 6 m), and a burn ticking on him does not give him away. Starting any other ability, a direct hit, a slam or a flying crate ends
it; burns and zones do not. Only Sear Claw spends the ambush. It stays ready after the veil ends. Online, the
host still sends his position to the guest (the same limit as the fog).

**The Kimchi Jar** is a shell he climbs into ([ADR 0059](../adr/0059-a-champion-inside-his-own-companion.md)).
Thrown, it stands as hard cover for 4 s. Side Scuttle that ends at it takes him in: while inside he is off the field
(nothing hits, shoves or holds him, Big Gulp cannot take him), heals 4 every 0.5 s and sees from where the jar stands.
Space again, after 0.5 s, climbs out in **Broth Steam**: the veil and its ambush at once, the Q's own cooldown neither
asked nor started, and the jar is spent. If the jar's time runs out with him inside, he climbs out the same way. The
answer to it is to break it: an enemy who brings its 50 HP down gets a **puddle of brine** where it stood (r 2.5 m,
3 s, burn 3/s + slow 30% every 0.5 s) and, with him inside, a crab stunned 1 s in the middle of it.

Two of his buttons spend it otherwise. His Tteokbokki through it breaks it into the same brine, with no stun for him;
Pinch Toss with the jar in the cone throws it 7 m over him, a low arc that hits the first enemy it meets for 12 damage and a 0.6 s stun and
breaks on them or on anything solid, laying a thin trail of brine (half the width of the scuttle's sauce) the whole way.
Thrown its whole way into nothing, it stands again as cover where it lands, for what is left of its time.

**Pinch Toss** turns the Side Scuttle around: after he scuttles through an enemy, the wall, the sauce or the jar behind
him is behind them once they are thrown, and the toss lands them in it.

Combos the kit is built around:

- **Ambush**: Q → walk in unseen → ambush Sear Claw (slow) → pinches while the slow holds.
- **Chain**: pinch, pinch, the pause, the blow of both claws; the ambush pinch out of the veil starts nothing and
  breaks nothing of the chain.
- **Slide and toss**: Shift+E at an enemy out of the toss's reach → thrown 4.3 m over him into the wall, the sauce or
  the jar behind him.
- **Orb**: Pinch Toss or Crab Slide sends the orb back over him, out of the enemy's reach.
- **Shell**: jar down → Side Scuttle into it → heal while they turn on the jar → Space out in the veil → ambush pinch on
  whoever stood at the jar.
- **Jar over the shoulder**: jar down in front → Pinch Toss throws it at the enemy behind him (12 dmg, stun 0.6 s) → Tteokbokki
  or a scuttle back through the brine.
- **Toss into the jar**: jar down behind him → Pinch Toss throws the enemy into it: a slam, and they stand up in the brine.
- **Pot finisher**: the jar's 0.6 s stun → Crab Ramen at once is too slow (0.3 + 0.8 s); it wants the ambush slow or a
  pinned-down enemy.
- **Through and away**: Side Scuttle through the enemy (sauce behind) → Tteokbokki from the other side while they walk
  out of the sauce.
- **Way out**: Tteokbokki from range, Side Scuttle away over the sauce, Broth Steam when they still follow.

How he is beaten: he is short-ranged outside his one projectile; an enemy who keeps a wall out of his reach, stays
within 2.5 m of where he vanished or hits him once in the veil can see him coming; a team that breaks the jar while
he hides in it gets 1 s on a stunned crab in brine. The veil no longer gives way to an enemy standing close: only a
hit, an Owl or his own next ability shows him.

## Open

- Sear Claw's chain timings (0.15 s, 0.15 s, then 0.45 s; 0.25 s after each) are a first set, for the owner to tune
  in the training range's Kit table (`combo.castTime`, `castTime`, `recovery`, `cooldown`, `combo.window`).
- The veil no longer shows him to an enemy close by, for every veil in the game (Fake Out's step too). An ambush from
  point blank is now sure to land; whether Broth Steam on 9 s is too strong for that is to watch.

- The jar now only defends: it lost the roll's knockback, so his one shove is Pinch Toss. Whether the shell and the
  toss's stun make up for it is for people to say.
- Side Scuttle lost its 20 shield (the Space pass: a shield as an extra on a Space made eight buttons alike). His
  jar is his shell now; whether he is too easy to burst on the way out is to watch.
- Tteokbokki is the one RMB that splashes (ADR 0062: no two RMBs share a shape; Pyra's Fireball is the single-target
  burn). As an area hit it carries less than a single one (14 + 12 burn a target, under the budget's 30), and it flies
  slower than a mage's shot (36 m/s). Does the splash make a wall worth aiming at, and is 2 m too wide? Unverified.
- Balance: bots play him among the weakest kits. No number moves before people have played him
  ([`OPEN_QUESTIONS.md`](../OPEN_QUESTIONS.md) "How to read a bot batch").

## Look

Animated model `assets/characters/gochu.glb` ([ADR 0008](../adr/0008-animated-champion-models.md)); Sear Claw's first two pinches swing `attack` (one clip for both: the model has no left-claw swing yet), its third the whole `heavy` gesture; Pinch Toss and Crab Slide use the `toss` cut of the heavy gesture. Scuttle uses the short `sidestep` loop, and he drops into a crouch (`duck`) as Broth Steam bursts out from under him.
The `pot` gesture sends out the jar. Steam is heard at departure and the jar rattles where it lands. The Kimchi Jar has a glazed leaf band, a checkered
skirt, a painted chili on the lid and a knotted cord, all turning together around the jar's middle. Effects are drawn in code
(`apps/client/src/game/render/vfx/gochu/`): two jaws closing with a snap and a sear (the ambush and the chain's blow
of both claws hotter), a glazed cake with a ribbon of heat, a glossy strip of chili sauce behind the scuttle, a steam
cloud and wake, dust where Crab Slide pushes off and the jaws closing on what it catches, a jar that tumbles through the air and rattles with steam while he hides in it, a thin brine
strip behind a tossed jar, brine where it breaks, and a cast-iron pot that falls, strikes white-hot, splashes past the edge of its circle and leaves its broth pool.
