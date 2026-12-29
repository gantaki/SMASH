# Grakk — Warrior, melee

> id `grakk` · data [`packages/content/src/champions/grakk.ts`](../../packages/content/src/champions/grakk.ts),
> the Standard in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/eSkills.test.ts` ("Grakk: Shield Bash and his Standard", "Grakk: the Standard's chain", "Grakk: Leap
> to his Standard", "Grakk: Shield Wall"), `packages/sim/src/crossKit.test.ts` (a hook meets the Shield Wall),
> `packages/sim/src/scenario.test.ts` (Cleave and the axe) · status: art, HP 220; the chain and the stored shield not yet
> playtested

A legion veteran, the front of a shield line: he chains the enemy to his standard and outlasts them beside it. What his
shield stops, it gives back to him. His control is the chain, the axe's slow, and Shield Bash's shove with its stun on a
slowed enemy. High health. The Hound and the hunt were his until they were split off into Borza ([borza](borza.md)).

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Cleave | A chop straight ahead, a narrow wedge. Every chop that lands takes 0.5 s off Axe Throw's cooldown, 1 s within his Standard's ring | Wind-up 0.3 s (move ×0.8), 3 m, ±25°, 12 dmg, cd 0.4 s; 1 s off within 4 m of the Standard |
| RMB | Axe Throw | His heavy hit: throws his axe, and the slow it leaves lets him catch up and sets up the Bash's stun | Wind-up 0.65 s (move ×0.3), 38 m/s, 13 m, hitbox 0.45 m, 22 dmg + fading slow 70% over 2 s, cd 5 s |
| Shift+RMB | Hooked Axe (EX) | The same throw, and the target is dragged toward him, no further than up against him | 25 energy. 22 dmg, the slow, pull 3 m (a strong shove toward him: a wall or his Standard in the way slams) |
| Space | Leap | An arc jump with its landing marker shown; *Airborne*. Aimed at his Standard, it reaches further and lands beside it. The landing hits around him | Up to 8 m in 0.55 s; to his Standard within 11 m when the cursor is within 2 m of it, beside it. Landing r 2.4 m: 12 dmg, nothing held. cd 8 s |
| Q | Shield Wall | Raises his shield toward the cursor and advances behind it. Every hit from in front (±60°) stops on it whole: no damage, no status, no shove or pull; a shot ends on it, even one that passes through bodies. When it ends, however it ends, he gets a shield worth half the damage it stopped. Ground strikes pass under it; he can't attack or cast while it is up | Raised in 0.1 s, held 1.2 s, move ×0.7, turns 180°/s. `shield`: 50% of the damage stopped, up to 30, for 2.5 s (`BlockAbility.stores`). cd 9 s |
| E | Shield Bash | A shield blow straight ahead; his free shove | Wind-up 0.25 s (move ×0.6), 3 m, ±35°, 12 dmg + knockback 3 m (0.25 s); on an enemy under a `slow` also `stun` 0.5 s (`StatusSpec.ifOn`), cd 8 s |
| R | Standard | His legion's standard, thrown and planted: it chains the enemies it lands beside to itself, is hard cover (a wall to slam into) and holds a ring of guard round it for his side | 25 energy, up to 9 m, stands 5 s, 60 HP (an enemy's throw into it takes 20, his own side's nothing; an enemy's shove moves it). Landing within 2.5 m: `tied` 2.5 s to the Standard by 4 m, snapping into a 0.6 s `root` (`command.chain`; a ground strike). Within 4 m: `guard` 40% for him and his allies. cd 12 s |
| X | Whirlwind | A spin he walks with; *Unstoppable* | 100 energy, 2.4 s (Leap or Shield Wall pressed during it ends it; the Standard can be planted), move ×1.15, 7 dmg every 0.3 s within 3.2 m (9 ticks including both endpoints, 63 total) |

## How it plays

- **Staying on a foe is how he throws again.** Each Cleave that lands brings the axe 0.5 s sooner (as Battlerite's
  Bakko does), 1 s within 4 m of his Standard, so the 5 s Axe Throw comes back faster the longer he chops, and fastest
  where he chose to stand. It is his heavy hit ([ADR 0062](../adr/0062-rmb-is-the-heavy-hit.md)): 22 damage, almost two
  chops, after a wind-up long enough to be stepped out of.
- **The chop is narrow** (±25°): it rewards aim and costs him in human play more than against bots, which aim it almost
  perfectly.
- **The axe sets up the Bash.** The Axe Throw's fading slow is the condition Shield Bash stuns on: axe, then bash, is
  a 0.5 s stun earned by a hit that could have been stepped out of (the E button's rule 4). On anyone else the Bash is
  a plain shove; into a wall, or into his Standard, it still ends in the slam
  ([MECHANICS.md "Knockback and the slam"](../MECHANICS.md#knockback-and-the-slam)).
- **The Standard says where the fight is.** Thrown onto an enemy, it chains them: for 2.5 s they fight inside the ring, where
  he takes 40% less, or walk out and stand rooted for 0.6 s. The chain is as long as the ring is wide, so one circle on the
  floor says both. His own Bash can throw them out of it: that snaps the chain too. It is also a wall of his own choosing
  (a Bash into it slams), a faster axe for his Cleave within its ring, and a place to leap to from 11 m.
- **Shield Wall banks what it stops.** It is a frontal block, not a counter: it lasts its 1.2 s whatever hits it and hurts
  nobody. The harder he is hit while it is up, the bigger the shield he walks out with, so it wants to be raised into a
  heavy hit, not before one. It is taken from the side or the back, by a strike on the ground, or by holding fire: nothing
  stopped, nothing gained. It is the roster's one frontal shield besides Tenebra's Wax Seal.
- **The axe is what catches a runner.** Its wind-up costs him about 3 m, its slow gives back about 4.6 m.
- **The Hooked Axe pulls instead of shoving**: with Shield Bash on E, the EX is "catches up and doesn't let go".
- **Against him**: hold fire while the shield is up, walk round it or hit the ground under it; step out of the ring on the
  floor before the Standard lands, or jump it; once chained, break the Standard (60 HP: the chain goes with no root) or
  take the short root early, before he is beside you; dodge the axe and the Bash is only a shove.

## Look

Model `assets/characters/grakk.glb`. The Standard has a brass-tipped oak pole and two-sided, folded red cloth with a
gold crest and two pennants (`render/kit/CompanionModels.ts`). Its guard ring stays on the floor. A wave spreads out
when it lands, and the gold shields along the inside of the ring catch light on each refresh of the guard
(`render/vfx/grakk/Standard.ts`). While it flies, a ring on the floor shows how far its chain will reach; the chain is gold
links from the pole to the waist of whoever it holds, brighter as it runs out. The thrown axe is his own, cut from his
model (`assets/characters/grakk_axe.glb`, a projectile with `visual.shape: "prop"`), drawn twice its size and spinning
flat. Spine: the Cleave's slash and hit, the axe's throw and hit, the Leap's landing, the old Counter's stance and answer (raised with the Shield Wall for now),
the Whirlwind's loop, tick and end. In code (`render/vfx/grakk/`): a crescent on the floor, a
streak of air behind the axe and the Hooked Axe's chain, a wall of air
over Shield Bash, a ward of gold plates while the Shield Wall is up (with the guarded arc on the floor), brighter the more
it has stored, and a ring that closes on him as it comes down, and a low wall of wind round the Whirlwind. Shield Wall raises and holds the shield in `guard`. Shield Bash uses `shove` and the Standard uses
`plant`. A hit stops with a short metallic sound; a higher ring says the stored shield is on.
Shield Wall still borrows the Counter icon.

## Open

- Shield Wall's numbers (half of what it stops, up to 30, for 2.5 s) are first guesses. An enemy who holds fire gives him
  nothing: is walking behind it at ×0.7 enough of a use then?
- The chain's numbers (2.5 m, 2.5 s, 4 m of chain, a 0.6 s root) and the 40% guard are first guesses. Chain, axe slow, Bash
  stun in a row: does it hold one enemy too long? The first lever is the chain's 2.5 s.
- He was made tougher and stickier at once (220 HP, the guard, the stored shield, the slow): if it is too much, the health
  goes back first.
- The Leap to the Standard is a way out as much as a way in; whether 11 m is too sure an escape is open.
- His voice lines still speak to a dog ("Good dog", "Hold them, boy"): they want rewriting for the Standard.

Voiceover: a grinning shield-line sergeant, loud and alive, his Whirlwind screamed, in the voice George
(`audio/voice/packs/grakk.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
