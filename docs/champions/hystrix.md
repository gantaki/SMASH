# Hystrix — Porcupine bruiser, close range

> id `quill` · data [`packages/content/src/champions/quill.ts`](../../packages/content/src/champions/quill.ts),
> companion `hoglet` in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · status:
> art and animated model; the kit is a first draft, tuned by the owner on the training range, HP 205

An upright porcupine with a crown of bone quills tipped with venom magenta. One sentence: **backs into the enemy: at
arm's length his quills land whole, a long quill nails them to whatever is behind them, and a hit in his back takes
a quarter and is answered.** The references are Dota's Bristleback and the animal itself (a porcupine attacks by running
backwards into what threatens it).

His reach is a shotgun's: more than a melee swing, far less than a ranged champion's. He is the roster's defensive
champion, with two buttons that cut damage ([`GAME_DESIGN.md`](../GAME_DESIGN.md) "Character design guide"), and his
defence has a stated hole: **it reduces damage and nothing else.** A shove throws him as far as anyone into the same
walls, a ground strike comes from below his quills, and a ranged champion who keeps beyond 7 m takes no quill at all.

**Quills in the enemy** (`barbs` in the data, status `quills`). Every hit of his leaves a quill stuck in the enemy, a
whole spray one: Quill Spray, the Bristle answer, Long Quill, Tumble, Quill Rain, the Hoglet's ball and ring,
Quillburst. Up to **5**, each hit refreshing them to **4 s**. The next slam or bump he causes drives them all in: per
quill **+2 dmg and +0.06 s of stun** (five: +10, +0.3 s). On a bump into wood ([ADR 0029](../adr/0029-wood-gives.md))
that is the only stun: 5 + 10 dmg and 0.3 s. Only his own quills count; his first hit replaces another champion's.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Quill Spray | Fan of 5 quills, 6° apart, 3 dmg each: all five land within about 4 m, three out to the full 7 m | Wind-up 0.3 s (move ×0.6), 32 m/s, 7 m, cd 0.45 s |
| RMB | Long Quill | Heavy projectile, 20 dmg, that **shoves nobody: it nails** (`OnHit.pin`). With anything solid within 2.5 m behind the target along its flight (a wall, a crate, the Hoglet, the arena wall), the target is driven into it: a slam with **stun 0.9 s** (a bump into wood), its quills driven in. With nothing there, only the damage | Wind-up 0.7 s (move ×0.2), 40 m/s, 11 m, r 0.3 m, cd 5 s |
| Space | Tumble | **Spins on the spot 0.2 s**, then rolls, under guard (50% less damage) from the press to the end. First enemy: 12 dmg + knockback 3 m; the roll ends there. Launches the curled Hoglet | 3–10 m in 0.5 s, recovery 0.2 s, cd 8 s (paid at the press) |
| Q | Bristle | Stance, his back to the cursor, turning at 100°/s. Direct hits into the 150° arc of his back: **−75%**, each answered with a Quill Spray. Ground strikes pass. No attacks, no abilities; C, a stun or a silence drops it | Wind-up 0.3 s (move ×0.6), 1.5 s at move ×0.6, an answer at most every 0.3 s, cd 9.5 s |
| Shift+Q | Barbed Bristle (EX) | The same stance, but a direct hit into his back loses **90%** (a shove and a status land whole); each answer is one Long Quill, which reaches a ranged attacker | 25 energy, an answer at most every 0.6 s; 14 dmg, the same nail (2.5 m) |
| E | Quill Rain | Delayed falling AoE: quills rise off his back and come down on a circle: 14 dmg + **root 1 s** + a quill | Wind-up 0.35 s (move ×0.4), up to 10 m, r 2.5 m, delay 0.9 s, cd 8 s |
| R | Hoglet | 40 HP. Runs to a point and curls up there as **spiked cover**: blocks movement and enemy projectiles; a slam into it deals 10 more, whoever threw the body; one thrown by an enemy takes 20 of its health | Up to 9 m, 5 s, cd 13 s, 25 energy |
| X | Quillburst | Ring of 16 long quills, 22.5° apart: 28 dmg + knockback 4.5 m, one quill a target. The curled Hoglet fires a ring too | 100 energy, wind-up 1 s standing still, 36 m/s, 10 m |

A slam is the shared rule (stun 0.7 s, 10 dmg; [`MECHANICS.md`](../MECHANICS.md) "Knockback and the slam"); the Long
Quill's own stun is 0.9 s before stuck quills. The same target cannot slam again for 0.2 s.

## How it plays

**The Hoglet** is a wall where there is none: a Long Quill nails the enemy to it, a Tumble or the Quillburst drives
them into it.
**Tumbled into, it goes off as a spiked ball**: 8 m straight at 24 m/s (faster than the roll behind it), 10 dmg +
knockback 3.5 m + a quill to everyone it runs over, then lies for the cover time it had left. **With the Quillburst it
fires a ring of 18** quills 20° apart, 8 m, 14 dmg + knockback 3.5 m: a second centre for the ultimate.

Decisions behind the numbers:

- **The stance has a side, and the side has to be earned.** With the cursor on the enemy the guarded arc is always
  toward them, so he turns at 100°/s while it lasts: a Blink behind him or a Side Scuttle through him gets at his
  belly, and so does a second enemy in 2v2.
- **The answer is the whole Quill Spray**, so not hitting the quills is the counter-play: a Whirlwind into them is
  answered five times (75 dmg if every quill lands) for about 9 dealt.
- **The stance needs 0.3 s**: it is put up before a trade, not on reflex against a Fire Bolt.
- **Tumble's spin is not a wind-up.** A wind-up that guards and costs nothing when cancelled would be free damage
  reduction every second; the cooldown is paid at the press. It is a way in, not a way out: 0.2 s on the spot, as
  short as the quickest charge's warning (`content.test.ts`), and he is guarded through it.
- **Quill Rain reaches 10 m**, into a kiter's 7–11 m. His defence names what it does not cover, a kiter, and this
  is the one button that reaches into that range: a delayed circle, dodged by a kiter who watches the floor. It roots
  and does not shove: he has four shoves already.
- **One quill of a ring a target**: point-blank three of them touch the same champion; without the rule the ultimate
  would hit three times there. Within about 5 m no gap between two quills is wide enough to stand in; further out it
  can be dodged.

Combos the kit is built around:

- **Nail and roll**: Long Quill nails an enemy to a wall (stun 0.9 s) → Tumble at once: the spin and the roll take
  0.7 s, and he arrives while the stun holds, into an enemy still against the wall (a second slam) → Quill Spray
  point-blank. Needs a wall and both cooldowns; the one to watch in playtests.
- **Pin cushion**: sprays point-blank (a quill each) → Long Quill with the wall behind them: the nail drives them all
  in. After a few sprays it hits for 20 + 10 + 10 at five stacks and nails for 1.2 s.
- **Rooted**: Quill Rain → the rooted enemy cannot walk out of a Long Quill's line or away from a Hoglet he is about to
  Tumble into, and its quill pays off on the next slam.
- **A wall of his own**: Hoglet behind the enemy → Long Quill, Tumble or Quillburst into it (slam + 10).
- **Come and hit me**: Bristle as a melee champion commits to a swing.
- **Bowling**: Hoglet down → Tumble into it: the ball goes ahead into the enemy, the roll follows into the same enemy.
- **Two centres**: Hoglet behind the enemy → Quillburst: thrown at the Hoglet by his ring, or caught by its ring.

## Open

- **The Hoglet**: the most a quarter of the bar buys in the roster (spiked cover, a launched ball, a second ring for
  the ultimate). Its first lever is pulled: the spiked slam bonus is its own 10 (`cover.spikeDamage`; spiked walls also deal
  10) and the ball hits for 10 (was 14). If it is still too much, the next is the ball's knockback (3.5 → 3 m).
- Is the Barbed Bristle too much: his back nearly shut (−90%) for 1.5 s, and up to three Long Quills a stance against a
  ranged kit? The answer to it is a shove, a status, a ground strike or his front; the first lever is the reduction.
- The Long Quill nails instead of shoving (ADR 0062: three RMBs were the same shove shot): 20 dmg, and a stun only with
  something solid within 2.5 m behind the target. He moves nobody from RMB now; his shoves are Tumble and the
  Quillburst, and the Hoglet is the wall he brings. Does he land the nail often enough? Its reach went 2 → 2.5 m; the next lever is the same.

## Look

Animated model `assets/characters/quill.glb` ([ADR 0008](../adr/0008-animated-champion-models.md);
how it is built: [`MODELS.md`](../MODELS.md)). Every ability has a clip of its own, keyed by hand (the long quill thrown
like a javelin, the bow that flings the Quill Rain off his back, a ball that bursts open for the Quillburst). His shots are **drawn as quills**
(`visual.shape: "quill"`: a venom tip, a dark band, a bone root, no halo), not as glowing balls; effects are in code
(`apps/client/src/game/render/vfx/quill/`). The portrait and select tile come from an earlier marksman design and are
kept. The Hoglet has a painted coat and three-part quills with dark bands and venom tips.
The paws and snout tuck away while the quilled back rolls around its own centre (`render/kit/CompanionModels.ts`).

The client adjusts toe clearance and thigh rotation during the run and plays `send` for the Hoglet.
One spray gives a single impact scaled by the number of early hits. The separate rising accent
reports the new quill count. A refresh at five keeps the timer alive without another stack cue.

Voiceover: a cunning, silky villain who purrs his threats and screams the Quillburst, in the voice Dracon
(`audio/voice/packs/quill.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
