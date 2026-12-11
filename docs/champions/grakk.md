# Grakk — Warrior, melee

> id `grakk` · data [`packages/content/src/champions/grakk.ts`](../../packages/content/src/champions/grakk.ts),
> the Hound in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/eSkills.test.ts` ("Grakk: Shield Bash and the Hound's links", "Leap to the Hound's quarry", "Shield
> Wall"), `packages/sim/src/crossKit.test.ts` (a hook meets the Shield Wall), `packages/sim/src/scenario.test.ts` (Cleave
> and the axe) · status: art and playtested, HP 205; the Leap's quarry and Shield Wall not yet playtested

The front of a shield line: he holds the blow off, sends the Hound after the one who runs and leaps to whoever it has
scented. His control is the Hound's pin, the Shield Wall's stun for a blow struck on it, the Axe Throw's slow and one
shove, Shield Bash. High health.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Cleave | A chop straight ahead, a narrow wedge. Every chop that lands takes 0.5 s off Axe Throw's cooldown | Wind-up 0.3 s (move ×0.8), 3 m, ±25°, 12 dmg, cd 0.4 s |
| RMB | Axe Throw | His heavy hit: throws his axe. Points the Hound, if it is out, at whoever it hits | Wind-up 0.65 s (move ×0.3), 38 m/s, 13 m, hitbox 0.45 m, 22 dmg + fading slow 60% over 1.5 s, cd 5 s |
| Shift+RMB | Hooked Axe (EX) | The same throw, and the target is dragged toward him, no further than up against him | 25 energy. 12 dmg, the slow, pull 3 m |
| Space | Leap | An arc jump with its landing marker shown; *Immaterial* in the air but for take-off and landing. Aimed at an enemy the Hound has `revealed`, it reaches further and lands beside them. The landing hits around him | Up to 8 m in 0.55 s; to a revealed enemy within 11 m whose body is within 2 m of the cursor, beside them. Landing r 2.4 m: 12 dmg, nothing held. cd 8 s |
| Q | Shield Wall | Raises his shield toward the cursor and walks behind it. Every hit from in front (±60°) stops on it whole: no damage, no status, no shove or pull; a shot ends on it, even one that passes through bodies. A blow struck on it (not a shot) stuns its dealer and sets the Hound on them. Ground strikes pass under it; he can't attack or cast while it is up | Raised in 0.1 s (move ×0.4), held 1.2 s, move ×0.4, turns 180°/s. Blow on it: stun 0.5 s + the Hound. cd 9 s |
| E | Shield Bash | A shield blow straight ahead; his free shove | Wind-up 0.25 s (move ×0.6), 3 m, ±35°, 12 dmg + knockback 3 m (0.25 s); on an enemy `revealed` (the Hound's quarry) also `stun` 0.5 s (`StatusSpec.ifOn`), cd 8 s |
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
- **The axe and the shield point the Hound, and the Hound points the Leap.** The Axe Throw (or the Hooked Axe) sets it
  on whoever it hits; a blow on the Shield Wall sets it on the one who struck. It breaks off, runs there and bites again
  (5 dmg and the scent), without a second pin, once a command. Whoever carries its scent (`revealed`, 4 s from a
  pounce or a bite) is in reach of the Leap from 11 m instead of 8, and he lands beside them: the hunter sent ahead,
  the sergeant on its heels (Battlerite's Raigon and Croak leap to a mark of their own the same way).
- **Shield Wall is a frontal block, not a counter** (Battlerite's Bulwark and Shield of Faith, not a parry): it lasts
  its 1.2 s whatever hits it, he walks behind it, and it answers only a blow struck on it, with a short stun. It is
  taken from the side or the back, by a strike on the ground, or by waiting it out; a shove does not break it, unlike
  a counter. It is the roster's one frontal shield.
- **Shield Bash stuns only the Hound's quarry**: control earned by a condition (the E button's rule 4). The hunt is
  one line: the Hound pounces (root, scent), the Leap reaches the scented further, the Bash stuns them. On anyone else
  it is a plain shove. A shove into a wall still ends in the rule's slam ([MECHANICS.md "Knockback and the slam"](../MECHANICS.md#knockback-and-the-slam)).
- **The Hooked Axe pulls instead of shoving**: with Shield Bash on E, the EX is "catches up and doesn't let go". It
  makes Lune's Undertow no longer the one pull in the roster.
- **Against him**: don't swing into the raised shield (a blow on it stuns you and brings the Hound); walk round it, hit
  the ground under it or wait out its 1.2 s; kill the Hound (35 HP, +20 energy for the killer), or keep its scent off
  you, and he can't reach you from beyond 8 m.

## Look

Model `assets/characters/grakk.glb`; the Hound is `assets/characters/hound.glb`, already drawn (model and `paw` icon) in the palette of
the huntress it goes to when the Hound kit is split off him (russet coat, spruce-green cloth, blackened silver;
`art-source/characters/huntsman/`). The thrown axe is his own, cut from his
model (`assets/characters/grakk_axe.glb`, a projectile with `visual.shape: "prop"`), drawn twice its size and spinning
flat. Spine: the Cleave's slash and hit, the axe's throw and hit, the Leap's landing, the old Counter's stance and answer (raised with the Shield Wall for now),
the Hound's bite and pin, the Whirlwind's loop, tick and end. In code (`render/vfx/grakk/`): a crescent on the floor, a
streak of air behind the axe and the Hooked Axe's chain, a wall of air
over Shield Bash, a ward of gold plates while the Shield Wall is up (with the guarded arc on the floor, and its burst
toward whoever strikes it), and a low wall of wind round the Whirlwind. Owed: the Shield Wall's own icon (it borrows the
Counter's) and a clip of the shield raised (the model holds its idle).

## Open

- Shield Wall's numbers (1.2 s, ±60°, a 0.5 s stun) are first guesses, not playtested; whether a 0.5 s stun is enough
  of a threat to make melee walk round, or whether a cheap damage reflect fits him better, is open.
- The Leap lost its slow; with the quarry reach it may now be too sure a gap-closer after a landed pounce.
- The whole hunt (pounce root 1 s, Leap, Bash stun 0.5 s with a shove) is 1.5 s of hard control off one R: within the
  control budget, or does the Bash's stun need the root to have ended first?

Voiceover: a grinning shield-line sergeant, loud and alive, his Whirlwind screamed, in the voice George
(`audio/voice/packs/grakk.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
