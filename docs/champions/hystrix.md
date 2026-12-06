# Hystrix — Porcupine bruiser, close range

HP 205. An upright porcupine with a crown of bone quills tipped with venom magenta. One sentence: **backs into the enemy: at arm's length his quills land whole, a long quill nails them to whatever is behind them, and a hit in his back takes half and is answered.** The reference is Dota's Bristleback and the animal itself (a porcupine attacks by running backwards into what threatens it).

His reach is a shotgun's: more than a melee swing, far less than a ranged champion's. He is the roster's defensive champion, with two buttons that cut damage (§3 "Character design guide"), and his defence has a stated hole: **it reduces damage and nothing else.** A shove throws him as far as anyone into the same walls, a ground strike comes from below his quills, and a ranged champion who keeps away takes one quill in five.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Quill Spray | Projectile **fan of 5**, 9° apart | Wind-up 0.3 s (move ×0.6), 32 m/s, range 7 m, **4 dmg a quill**, cd 0.45 s. All five land within about 2.7 m (20 dmg, 26.7 dmg/s: a little above the melee champions, and only from inside their reach), three within 5.5 m (12), one further out (4) |
| RMB | Long Quill | Projectile, shoves | Wind-up 0.6 s (move ×0.3), heavy, 40 m/s, range 11 m, hitbox r 0.3 m, 14 dmg + knockback 3 m along its flight; **slam: stun 1 s** ("nailed"). cd 5.5 s. Mechanically close to Lune's Ebb; what is his own is the longer slam stun |
| Space | Tumble | Roll | **Spins on the spot 0.35 s**, then rolls 3–9 m (to the cursor as it is then) in 0.4 s; **takes 50% less damage** from the press to the end of the roll (`guard`). First enemy: 12 dmg + knockback 3 m the way he rolls, and the roll ends there. Cooldown 8 s, paid at the press. It is a way in, not a way out: 0.35 s on the spot is announced, and he is guarded through it (0.6 s before the owner's tuning of 2 December 2026) |
| Q | Bristle | Bristle stance | Wind-up 0.3 s (move ×0.6: he turns his back to the cursor), then 1.5 s, move ×0.6, turning at 100°/s. Direct hits from the 150° arc he has turned to the aim: **−50%**, and each is answered with a **Quill Spray** along his facing, at most once per 0.3 s (five in a stance at most). Ground strikes pass. He cannot attack or cast; C drops the stance. cd 9.5 s |
| Shift + Q | **Barbed Bristle** (EX Bristle) | Bristle stance, long answer | 25 energy. The same stance, but each answer is one **Long Quill** along his facing (11 m, 14 dmg, knockback 3 m, slam: stun 1 s, leaves a quill), at most once per 0.6 s. The answer reaches a ranged attacker, which the spray's 7 m never did |
| E | **Quill Rain** | Delayed ground AoE that falls | Wind-up 0.35 s (move ×0.4): **he turns his back** and a sheaf of quills rises from it. They come down 0.9 s later on a circle of r 2.5 m **up to 8 m away**: **14 dmg + root 1 s + a quill** (r 2.2 m, 6.5 m and 12 dmg before the owner's tuning of 2 December 2026; 8 m now reaches the near edge of a kiter's 7–11 m). cd 8 s (9 s before the batch of 1 December 2026). Not animated in flight: the launch from his back, the circle, and new quills falling on it |
| R | Hoglet | Companion command | See §2.1 |
| X | Quillburst | Projectile **ring of 16** | 100 energy, wind-up 1 s (he stands still: he curls into a ball that spins faster and faster while the quills stand out of it; when they fly they are gone from him, and his coat grows back over 3 s, a look only), then 16 long quills 22.5° apart, 36 m/s, range 10 m, hitbox r 0.3 m: 28 dmg + knockback 4.5 m, and a quill that a slam drives in. One quill a target, thrown straight away from him. Within about 5 m no gap between two quills is wide enough to stand in; further out it can be dodged. With the Hoglet curled up somewhere, it fires its ring of 18 at the same moment |

**Quills in the enemy** (`barbs`, status `quills`). Every hit of his leaves a quill stuck in the enemy, a whole spray one: Quill Spray, the Bristle answer, Long Quill, Tumble, the Hoglet's ball and ring, Quillburst. Up to **5**, each hit refreshing them to **4 s**. The next slam or bump he causes drives them all in: per quill **+3 damage and +0.06 s of stun** (five: +15, +0.3 s; on a bump into wood, [ADR 0029](../adr/0029-wood-gives.md), that is the only stun: 5 + 15 damage and 0.3 s). A Long Quill into a wall after a few sprays hits for 14 + 10 + 15 and nails for 1.3 s. They are spent on the slam or the bump, and only his own count (another champion's slam does not spend them, and his first hit replaces anyone else's).

Changed from the first draft (a marksman: a ricochet shot, a charged Longshot, a Recoil, a reflecting Hystrix Coat, a Spike Trap, the Owl, a piercing Impaler). Nothing in that kit but the Coat had to do with being covered in quills, and a sniper wants nobody near him while a porcupine wants to be touched. The kinds it used were removed from the sim later (§2 "Ability archetypes"). Back Drop, a backward leap that threw (E), was cut with the seventh slot.

Art, as it stands. The portrait and the select tile were made for the marksman and are kept. The body was remade in Tripo (23 k triangles, rigged there and cleaned up by `tools/blender/tripo_rig.py`: the tail cut off, the limbs' weight kept to the limbs, the head on its own bone) and keeps only the idle, walk, run and flinch of the marksman's clips, carried over (`tools/blender/retarget_clips.py`). Every ability's clip is his own, keyed by hand from a few poses (`tools/blender/key_clips.py`; `characters.ts` maps them): Quill Spray shoves both paws out ahead together, open and a little apart, the fan of quills leaving from between them (the wind-up's held quills and the release's flares in both paws, `vfx/quill/Spray.ts`); Long Quill pulls a quill out of the crown on his back and throws it like a javelin, the left paw pointing at the mark (the held quill rides the right paw along its measured path, `vfx/quill/LongQuill.ts`); Quill Rain rears up and whips into a deep bow that flings the sheaf off his back; Bristle hunches over the crown, forearms crossed, while the view turns his back to the aim; Tumble holds a tuck for the view to roll; Quillburst crouches into a ball through its wind-up (the view tips it and spins it) and bursts open when the quills fly. His shots are **drawn as quills** (`visual.shape: "quill"`: a long venom tip, a dark band and a short bone root, turned to the way it flies, with no halo and only a wisp of a trail), not as glowing balls. Drawn icons: Quill Spray, Long Quill and Tumble use icons of the first set (`spray`, `needle`, `tumble`), the ultimate keeps the great spike (`impaler`); Bristle and the Hoglet have line icons, and the Hoglet a placeholder model, until theirs are made. Not made yet: the trap on the portrait's belt.

Decisions behind the numbers:

- **The stance has a side, and the side has to be earned.** With the cursor on the enemy the guarded arc is always toward them, so he turns at 100°/s while it lasts: a Blink behind him or a Side Scuttle through him gets at his belly, and so does a second enemy in 2v2.
- **The answer is the whole Quill Spray**, so not hitting the quills is the counter-play: a Whirlwind into them is answered five times (100 dmg if every quill lands) for 17 dealt.
- **The stance needs 0.3 s**, unlike every other Q: it is put up before a trade, not on reflex against a Fire Bolt.
- **Tumble's spin is not a wind-up.** A wind-up that guards and costs nothing when cancelled would be free damage reduction every second.
- **One quill of a ring a target**: point-blank three of them touch the same champion; without the rule the ultimate would hit three times there.

Combos the kit is built around:

- **Nail and roll**: Long Quill into a wall (stun 1 s) → Tumble at once: the spin and the roll take 1 s, and he arrives as the stun ends, into an enemy still against the wall (a second slam) → Quill Spray point-blank. Needs a wall and both cooldowns; the one to watch in playtests.
- **A wall of his own**: Hoglet behind the enemy → Long Quill, Tumble or Quillburst into it (slam + 15).
- **Come and hit me**: Bristle as a melee champion commits to a swing: half of it, and a full spray back for every swing that follows.
- **Pin cushion**: sprays point-blank (a quill each) → Long Quill into the wall behind them: the slam drives them all in.
- **Bowling**: Hoglet down → Tumble into it: the ball goes ahead into the enemy, the roll follows into the same enemy.
- **Two centres**: Hoglet behind the enemy → Quillburst: thrown at the Hoglet by his ring, or caught by its ring on the way.
- **Everyone out**: Quillburst when they are slowed, stunned or point-blank, with a wall or the Hoglet behind them.

## R (row moved from the companion table in GAME_DESIGN.md)

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Hoglet** | Hystrix | 40 | Runs to a point (max 9 m) and curls up there for 5 s as **spiked cover**: blocks movement and enemy projectiles, and a body thrown into it is a slam that hurts **15 more** (like a spiked wall). cd 13 s | A wall where there is none: a Long Quill, a Tumble or the Quillburst drives the enemy into it. **Tumbled into, it goes off as a spiked ball**: 8 m straight at 24 m/s (faster than the roll behind it), 14 dmg + knockback 3.5 m + a quill to everyone it runs over, then lies for the cover time it had left. **With the Quillburst it fires a ring of its own**: 18 quills 20° apart, 8 m, 14 dmg + knockback 3.5 m, a second centre for the ultimate |

## E draft (moved from GAME_DESIGN.md "E is control")

**Hystrix's Quill Rain, a draft** (the owner's direction: he turns his back and a flurry of quills flies up out of it like arrows, on a ballistic arc; where they come down they nail and hurt). The flight is not animated: a launch upward from his back (Spine `cast` on him, `fire` as they leave), the circle on the ground for the time they are in the air (`mark`), and a fall of new quills from above onto it (`hit`). In data it is a delayed ground AoE that falls (`falling: true`, as the Meteor).

| | Value |
|---|---|
| Wind-up | 0.35 s (move ×0.5): **he turns his back to the cursor**, as Bristle does, and the quills rise out of it |
| The fall | Lands on the cursor, **up to 8 m** away (6.5 m in the draft), **0.9 s** after they leave him (the circle fills as they come down); **r 2.5 m** (2.2): **14 dmg** (12) **+ `root` 1 s + one quill** (`barbs`: the next slam he causes drives it in) |
| Cooldown | **9 s** |

Why 6.5 m: his kit's defence names what it does not cover, a kiter, and the rest of the kit must not cover it either. A kiter keeps 7–11 m (Pyra's bot keeps 7–11), so the rain does not reach the range they choose; it reaches who is in his game. Budget: a root of 1 s out of a 0.9 s delayed area (dodged by walking out of the circle). It is not a shove: he has four already. With the rest of the kit: a rooted enemy cannot walk out of a Long Quill's line or away from a Hoglet he is about to Tumble into, and the quill it leaves pays off on the next slam.
