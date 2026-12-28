# Borza — Hunter, ranged

> id `borza` · data [`packages/content/src/champions/borza.ts`](../../packages/content/src/champions/borza.ts), the
> Hound in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/borza.test.ts`, `packages/sim/src/scenario.test.ts` (the pounce's run-up) · status: first draft,
> portrait and tile, painted ability icons, her model and clips, the crossbow in her hand, not playtested

A huntress who runs a hunt rather than a fight: whatever she lands marks the quarry, the Hound drives it, the jaw trap
holds it and the full draw of her crossbow slams it into a wall. Split off Grakk, who kept the shield, the axe and the
legion; she took the Hound. Battlerite's Jumong is the reference for the trap and the drawn shot.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Bolt | A crossbow bolt. Every third hit in a row on one enemy, each within 3 s of the last, the Hound's bites included, marks it `prey` (again) | Wind-up 0.35 s (stands), 34 m/s, 10 m, 12 dmg, cd 0.5 s. Prey 3 s |
| RMB | Windlass | Held to draw: further and harder the longer. The full draw goes through enemies and shoves | Draw 0.3–1.2 s (move ×0.2), 15 dmg at 10 m up to 22 dmg at 15 m; full: through 2, knockback 2.5 m. cd 6 s |
| Shift+RMB | Barbed Bolt (EX) | A fast barbed bolt in place of the draw, never drawn: the wound bleeds, faster while the enemy walks | 25 energy. Wind-up 0.4 s, 52 m/s, 12 m, 8 dmg + `bleed` 3 s: 4 dmg/s standing, 8 walking (12–24) |
| Space | Bound | A leap, *Immaterial* in the air but for take-off and landing; caltrops where she took off | Up to 8 m in 0.5 s. Caltrops r 2.5 m, 3 s: 2 dmg + slow 35% every 0.5 s. cd 8 s |
| Q | Give Chase | At once: throws off slows and roots; she and the Hound run faster, longer with a marked enemy near | `haste` 40% 1.5 s, or 2.5 s with an enemy in `prey` within 10 m. The Hound too, if it is out. cd 10 s |
| E | Snare | A jaw trap set at a point. Seen by everyone while it arms; then only her side sees it, and an enemy up close | Up to 8 m, wind-up 0.3 s, arms 0.6 s, lies 20 s, r 1.2 m, seen from 2.5 m; two at most. 6 dmg + `root` 1 s + `bleed` 3 s (3 dmg/s, 6 walking). cd 8 s |
| R | Hound | Companion, 35 HP, 10 m/s on command and 6.15 m/s in pursuit. Sprints to the point and pounces on the nearest enemy: the longer its run, the harder; a short `fear`. R again within 5 s: it breaks off and runs to the new point (her whistle). Then fights | 25 energy, up to 12 m. Pounce: 4 dmg + 1 a metre run, up to 14; `fear` 0.8 s; then 4 dmg each second for 4 s. cd 12 s |
| X | Run to Ground | A circle at a point goes off after a visible delay: everyone inside flees her, is marked, and a separate hound chases each at 6.15 m/s | 100 energy, wind-up 0.4 s, up to 9 m, r 4 m, delay 0.6 s. `fear` 1.5 s, `prey` 3 s, `maul` 3 s: 4 dmg every 0.5 s in reach before PREY |

`prey`: every hit on its bearer, from anybody, deals 15% more.
`maul` sends one hound per affected unit for 3 s. It has its own position, shares the R hound's
pursuit speed and has no health bar. It tries to bite every half second. A missed bite is lost.
An ordinary runner at 6.6 m/s can pull away on open ground. Cover, a blink or a leap can also
deny bites. Stopping or turning back lets the hound catch up before the hunt ends.

## How it plays

- **The mark is the hunt.** Three in a row on one target (each no more than 3 s after the last) or Run to Ground put
  `prey` on it: her side's damage on it counts 15% more. Every third hit after puts it on again, so a hunt kept up
  (a bolt about every 0.85 s) keeps the mark on; a gap of three seconds starts the run over. The Hound's bites count
  toward the run, so the Hound on a target keeps the mark coming while she repositions.
- **The wound punishes running.** The Barbed Bolt and the Snare leave `bleed`: its ticks come twice as often while
  the enemy walks (a leap, a dash or a blink is not walking). Standing still halves it, and standing still in front
  of a crossbow is what she wants.
- **The Windlass is the choice between now and later.** A tap (0.3 s at the least) is a 15-damage poke at 10 m, still more than a Bolt; the full 1.2 s draw is 22,
  reaches 15 m, goes through two bodies and shoves 2.5 m: into a wall, a slam. It is her one shove and the reason she
  wants the quarry near a wall.
- **The Snare is earned control.** It holds 1 s, and its bleed runs on once the enemy walks off it: it is visible
  while it arms and lies still afterwards. Two at once let her close a lane or cover her own escape; Bound's caltrops
  and the Hound's fear drive the quarry onto them.
- **The Hound is sent, then steered.** Sent from afar it hits hardest (up to 14); its fear makes the target run from
  her for 0.8 s, which buys her distance or turns it toward a trap. R again within 5 s sends it elsewhere without a
  second cooldown: after a runner that changed course, or onto a second target.
- **Give Chase is the hunt's legs, not a shield.** It takes no blow: it throws off what holds her feet and runs her
  and the Hound 40% faster. With a marked enemy within 10 m the run lasts 2.5 s instead of 1.5: it rewards keeping the
  mark on, both to close on the quarry and to get away from a diver.
- **Run to Ground breaks a fight up.** The circle shows for 0.6 s before it goes off, so it is caught by
  standing where the enemy must go (a trap, a wall, Bound's caltrops). Whoever is caught runs from her for 1.5 s with a
  hound in pursuit. The mark lasts 3 s, long enough for a full Windlass draw.
  Aim along the escape route. Forcing a turn can bring the target back into bite range.
- **Against her**: stay out of 10 m and the bolts do not reach; bleeding, stand still or blink rather than walk; break line of sight for 3 s and the mark falls off; watch where a
  trap was set; kill the Hound (35 HP, +20 energy for the killer); stand off the walls when she draws.

## Look

Portrait and tile: `assets/art/portraits/borza.webp`, `assets/art/tiles/borza.webp` (sources and prompts in
`art-source/characters/borza/`; the portrait is the owner's own drawing): a royal huntress in a spruce-green hunting
coat with cream frogging and a shaggy fur collar, a russet fox-fur cap, a soot stripe across her eyes, a fang on a
cord, the crossbow on her right shoulder, an antler horn on a chain, a quiver of bolts, a folded net and an iron trap at
her belt. Her palette: dark spruce green, russet fox-red, cream white,
blackened silver, antler-ivory and bone. The Hound is `assets/characters/hound.glb`, recoloured to her palette; the
hound of `maul` uses the same model at its simulated position (`Fx.ts`). In the fight: a jaw trap on the floor (`Fx.ts`)
and the `prey` ring at the feet (`render/statusLooks.ts`).

Model: `assets/characters/borza.glb`, made in Tripo from the owner's model (`art-source/characters/borza/tripo/`),
rigged by `tools/blender/tripo_rig.py` (13 k triangles, and 1.8 k her crossbow's): the second fox tail of the cap, down her back, cut (the one over
her left shoulder stays, as in the portrait) and its orange painted off the collar; the iron traps and the quiver at
her belt ride the hips whole, with a share on the thigh beside them, and the horn rides her chest. Her crossbow, made
in Tripo on its own (`crossbow_tripo.glb`), rides a bone of its own (`Crossbow`) in her right fist, held overhand at
the wrist of the stock behind the trigger, its front out of the pinky side, so the forearm lies along it and the wrist
stays straight (the elbow and the wrist share what twist is left, under 20 degrees in the aim), 0.8 m long; its colour
map is a strip under the body's, so the model keeps one material.
Walk and run from Senba's build, the crossbow kept on her shoulder in them; every other clip keyed by
`tools/blender/key_clips.py`, each pose laying the crossbow where it points:

- **idle**: the portrait's stance, the left hand on her hip and the right fist before her right shoulder, where the
  crossbow rests;
- **shot** (Bolt): swung off the shoulder, out to her right (never before her face), into the aim at chest height, the
  left hand on top of the fore-end, a kick as it looses;
- **draw** and **loose** (the Windlass, and the Barbed Bolt): the aim set low, the right elbow drawn back on the crank,
  held while she draws; the loose kicks her back;
- **bound**: the spring, the knees tucked in the air, the crossbow held up ahead, a crouch to land;
- **chase** (Give Chase): a runner's start, the left arm flung ahead;
- **snare**: the trap lobbed underhand from the left hand;
- **sic** (the Hound and its whistle): the left hand drawn to the right shoulder and flung out along the aim;
- **call** (Run to Ground): the left arm raised high and swept down at the circle.

The fox tail over her left shoulder is why the left arm reaches ahead from below, the elbow down.

Her code effects live in `render/vfx/borza/`. The limbs and string close as she draws. A full Windlass carries an
ivory diamond through each target, and Barbed Bolt trails two red barbs. The Hound and Borza sprout swept tufts
during Give Chase. Bound throws a cluster of caltrops that settle inside the slow zone. The cast outlines the trap’s full radius. The trap opens while it
arms and snaps only when sprung. Run to Ground shows two fangs inside the closing marker and lifts sparks at the burst.

While she walks or runs the right arm, forearm and hand keep her keyed idle grip in stride time.
The clavicle and torso still follow the gait. The retargeted run had a 130° roll between adjacent arm keys.
The correction runs once at model load in `render/actionClips.ts` before the reverse strides are generated.

The Windlass draw follows the full 1.20 s charge and stops on cancellation or release. A whistle during
the draw leaves the charge intact. Tap, full draw and Barbed Bolt have distinct releases. The Hound has
separate summon, redirect, pounce and bite sounds. The third hit, moving bleed damage and a sprung
trap use confirmed events. No voice pack yet.

## Open

- Whether a hidden trap reads fairly in play is the question to playtest.
- Whether a bleed that doubles on the move is read: nothing but the drops and the tag says so.
- Run to Ground's fear is 1.5 s on everyone in 4 m: strong control on an ultimate, priced at 100 energy and a
  visible circle. Whether a caught pair of enemies is too much is the question to playtest.
- The Hound is stopped by obstacles.
- The fear runs from her, not from the Hound (a fear is its champion's): sent from behind the target, the Hound drives
  it away from her.
- Whether 15% is felt, and whether `prey` from three sources at once is too easy to keep up.
- **The right wrist still looks broken when she holds the crossbow** (the owner's verdict, after the fix below),
  left as it is for now. Measured on the built clips the wrist is straight (the hand in line with the forearm, under
  20 degrees of twist in the aim, near 0 on the shoulder), so what is wrong is not the angle between the hand and
  forearm bones; still to look at: how the skin is weighted between `RightForeArm` and `RightHand` (a joint that bends
  little may still pinch or stretch), where the hand bone's head sits against the mesh's wrist, the fist's fingers on
  the stock (the curl), and whether the overhand grip itself reads as a crossbow held. The underhand grip before it
  asked about 145 degrees of forearm twist of a rig with no twist bones; overhand, the front out of the pinky side,
  asks under 20.
