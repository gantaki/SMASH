# Grakk — Warrior, melee

> id `grakk` · data [`packages/content/src/champions/grakk.ts`](../../packages/content/src/champions/grakk.ts),
> the Standard in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/eSkills.test.ts` ("Grakk: Shield Bash and his Standard", "Grakk: Leap to his Standard", "Shield
> Wall"), `packages/sim/src/crossKit.test.ts` (a hook meets the Shield Wall), `packages/sim/src/scenario.test.ts` (Cleave
> and the axe) · status: art and playtested, HP 205; the Standard and the slowed Bash not yet
> playtested

A legion veteran, the front of a shield line: he plants his standard and fights round it, slows a runner with a thrown
axe and leaps after it, stops the answer with his shield. His control is the axe's slow, Shield Bash's shove and its
stun on a slowed enemy, and the Shield Wall's stun for a blow struck on it. High health. The Hound and the hunt were
his until they were split off into Borza ([borza](borza.md)).

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Cleave | A chop straight ahead, a narrow wedge. Every chop that lands takes 0.5 s off Axe Throw's cooldown, 1 s within his Standard's ring | Wind-up 0.3 s (move ×0.8), 3 m, ±25°, 12 dmg, cd 0.4 s; 1 s off within 4 m of the Standard |
| RMB | Axe Throw | His heavy hit: throws his axe, and the slow it leaves sets up the Bash's stun | Wind-up 0.65 s (move ×0.3), 38 m/s, 13 m, hitbox 0.45 m, 22 dmg + fading slow 60% over 1.5 s, cd 5 s |
| Shift+RMB | Hooked Axe (EX) | The same throw, and the target is dragged toward him, no further than up against him | 25 energy. 22 dmg, the slow, pull 3 m (a strong shove toward him: a wall or his Standard in the way slams) |
| Space | Leap | An arc jump with its landing marker shown; *Immaterial* in the air but for take-off and landing. Aimed at his Standard, it reaches further and lands beside it. The landing hits around him | Up to 8 m in 0.55 s; to his Standard within 11 m when the cursor is within 2 m of it, beside it. Landing r 2.4 m: 12 dmg, nothing held. cd 8 s |
| Q | Shield Wall | Raises his shield toward the cursor and walks behind it. Every hit from in front (±60°) stops on it whole: no damage, no status, no shove or pull; a shot ends on it, even one that passes through bodies. A blow struck on it (not a shot) stuns its dealer. Ground strikes pass under it; he can't attack or cast while it is up | Raised in 0.1 s (move ×0.4), held 1.2 s, move ×0.4, turns 180°/s. Blow on it: stun 0.5 s. cd 9 s |
| E | Shield Bash | A shield blow straight ahead; his free shove | Wind-up 0.25 s (move ×0.6), 3 m, ±35°, 12 dmg + knockback 3 m (0.25 s); on an enemy under a `slow` also `stun` 0.5 s (`StatusSpec.ifOn`), cd 8 s |
| R | Standard | His legion's standard, thrown and planted: hard cover (a wall to slam into) with a ring of guard round it for his side | 25 energy, up to 9 m, stands 5 s, 60 HP (an enemy's throw into it takes 20, his own side's nothing; an enemy's shove moves it). Within 4 m: `guard` 25% for him and his allies. cd 12 s |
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
- **The Standard is where he fights.** Planted up to 9 m away, it is a wall of his own choosing (a Bash into it
  slams), a 25% guard for his side within 4 m, a faster axe for his Cleave within its ring, and a place to leap to from
  11 m. Thrown ahead it is a line to hold; thrown behind, a way back.
- **Shield Wall is a frontal block, not a counter** (Battlerite's Bulwark and Shield of Faith, not a parry): it lasts
  its 1.2 s whatever hits it, he walks behind it, and it answers only a blow struck on it, with a short stun. It is
  taken from the side or the back, by a strike on the ground, or by waiting it out; a shove does not break it, unlike
  a counter. It is the roster's one frontal shield.
- **The Hooked Axe pulls instead of shoving**: with Shield Bash on E, the EX is "catches up and doesn't let go".
- **Against him**: don't swing into the raised shield (a blow on it stuns you); walk round it, hit the ground under it
  or wait out its 1.2 s; dodge the axe and the Bash is only a shove; fight him away from his Standard, or break it
  (60 HP).

## Look

Model `assets/characters/grakk.glb`. The Standard has a brass-tipped oak pole and two-sided, folded red cloth with a
gold crest and two pennants (`render/kit/CompanionModels.ts`). Its guard ring stays on the floor. A wave spreads out
when it lands, and the gold shields along the inside of the ring catch light on each refresh of the guard
(`render/vfx/grakk/Standard.ts`). The thrown axe is his own, cut from his
model (`assets/characters/grakk_axe.glb`, a projectile with `visual.shape: "prop"`), drawn twice its size and spinning
flat. Spine: the Cleave's slash and hit, the axe's throw and hit, the Leap's landing, the old Counter's stance and answer (raised with the Shield Wall for now),
the Whirlwind's loop, tick and end. In code (`render/vfx/grakk/`): a crescent on the floor, a
streak of air behind the axe and the Hooked Axe's chain, a wall of air
over Shield Bash, a ward of gold plates while the Shield Wall is up (with the guarded arc on the floor, and its burst
toward whoever strikes it), and a low wall of wind round the Whirlwind. Shield Wall raises and holds the shield in `guard`. Shield Bash uses `shove` and the Standard uses
`plant`. A shot stops with a short metallic sound and a punished melee hit adds a higher ring.
Shield Wall still borrows the Counter icon.

## Open

- Shield Wall's numbers (1.2 s, ±60°, a 0.5 s stun) are first guesses, not playtested; whether a 0.5 s stun is enough
  of a threat to make melee walk round, or whether a cheap damage reflect fits him better, is open.
- The Standard's numbers (9 m, 5 s, 25% guard in 4 m, 60 HP) are first guesses. Whether the guard ring is enough of a
  reason to fight where it stands, or it needs a second property, is the question to playtest.
- The Leap to the Standard is a way out as much as a way in; whether 11 m is too sure an escape is open.
- His voice lines still speak to a dog ("Good dog", "Hold them, boy"): they want rewriting for the Standard.

Voiceover: a grinning shield-line sergeant, loud and alive, his Whirlwind screamed, in the voice George
(`audio/voice/packs/grakk.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
