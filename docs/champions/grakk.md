# Grakk — Warrior, melee

> id `grakk` · data [`packages/content/src/champions/grakk.ts`](../../packages/content/src/champions/grakk.ts),
> the Hound in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/eSkills.test.ts` ("Grakk: Shield Bash and the Hound's links"), `packages/sim/src/scenario.test.ts`
> (Cleave and the axe) · status: art and playtested, HP 205

He closes the gap, slows, and doesn't let go. His control is the Hound's pin, the Counter's stun, two slows (the Axe
Throw, the Leap) and one shove, Shield Bash. High health.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Cleave | A chop straight ahead, a narrow wedge. Every chop that lands takes 0.5 s off Axe Throw's cooldown | Wind-up 0.3 s (move ×0.8), 3 m, ±25°, 12 dmg, cd 0.4 s |
| RMB | Axe Throw | His heavy hit: throws his axe. Points the Hound, if it is out, at whoever it hits | Wind-up 0.65 s (move ×0.3), 38 m/s, 13 m, hitbox 0.45 m, 22 dmg + fading slow 60% over 1.5 s, cd 5 s |
| Shift+RMB | Hooked Axe (EX) | The same throw, and the target is dragged toward him, no further than up against him | 25 energy. 12 dmg, the slow, pull 3 m |
| Space | Leap | An arc jump with its landing marker shown; *Immaterial* in the air but for take-off and landing. The landing hits around him | Up to 8 m in 0.55 s. Landing r 2.4 m: 12 dmg + slow 40% for 1.5 s. cd 8 s |
| Q | Counter | A stance. The next direct hit is blocked: the attacker is punished and the Hound goes for it. Nothing is empowered | Raised in 0.1 s, then 1 s, rooted (every counter). Attacker within 8 m: 12 dmg + stun 0.75 s. cd 9.5 s |
| E | Shield Bash | A shield blow straight ahead; his free shove | Wind-up 0.25 s (move ×0.6), 3 m, ±35°, 12 dmg + knockback 3 m (0.25 s), cd 8 s |
| R | Hound | Companion, 35 HP, runs at 6.5 m/s. Sprints to a point and pounces on the nearest enemy within 5 m: a pin and the scent (seen through fog and veils). Then fights | 25 energy, up to 10 m. Pounce: 5 dmg + root 1 s + revealed 4 s; then 5 dmg/s for 4 s (4 s of searching if it found nobody). cd 11 s |
| X | Whirlwind | A spin he walks with; *Unstoppable* | 100 energy, 2.4 s, move ×1.15, 7 dmg every 0.3 s within 3.2 m |

## How it plays

- **Staying on a foe is how he throws again.** Each Cleave that lands brings the axe 0.5 s sooner (as Battlerite's
  Bakko does), so the 5 s Axe Throw comes back faster the longer he chops: about every 3 s while every chop lands.
  It is his heavy hit ([ADR 0062](../adr/0062-rmb-is-the-heavy-hit.md)): 22 damage, almost two chops, after a wind-up
  long enough to be stepped out of.
- **The chop is narrow** (±25°): it rewards aim and costs him in human play more than against bots, which aim it almost
  perfectly.
- **The Hound holds the enemy where his narrow blows land.** A pinned enemy cannot step out of the Cleave's wedge or
  the Axe Throw's path.
- **The axe and the Counter point the Hound.** The Axe Throw (or the Hooked Axe) sets it on whoever it hits; a struck
  Counter sets it on the attacker. It breaks off, runs there and bites again (5 dmg and the scent), without a second
  pin, once a command.
- **Shield Bash has no stun of its own**: he already holds with the Hound's pin and the Counter's stun. A shove into a
  wall still ends in the rule's slam ([MECHANICS.md "Knockback and the slam"](../MECHANICS.md#knockback-and-the-slam)).
- **The Hooked Axe pulls instead of shoving**: with Shield Bash on E, the EX is "catches up and doesn't let go". It
  makes Lune's Undertow no longer the one pull in the roster.
- **Against him**: hold fire through the Counter's stance (the hit is blocked, and from within 8 m it stuns), or break through it with a directed shove (it lands whole and nothing is punished), and hit him once it is spent; kill the Hound (35 HP, +20
  energy for the killer) or dodge the axe that sends it.

## Look

Model `assets/characters/grakk.glb`; the Hound is `assets/characters/hound.glb`. The thrown axe is his own, cut from his
model (`assets/characters/grakk_axe.glb`, a projectile with `visual.shape: "prop"`), drawn twice its size and spinning
flat. Spine: the Cleave's slash and hit, the axe's throw and hit, the Leap's landing, the Counter's stance and answer,
the Hound's bite and pin, the Whirlwind's loop, tick and end. In code (`render/vfx/grakk/`): a crescent on the floor, a
streak of air behind the axe and the Hooked Axe's chain, a wall of air
over Shield Bash, a ward of gold plates for Counter, and a low wall of wind round the Whirlwind.

Voiceover: a grinning shield-line sergeant, loud and alive, his Whirlwind screamed, in the voice George
(`audio/voice/packs/grakk.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
