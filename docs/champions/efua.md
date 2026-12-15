# Efua — Spirit sorceress, controller

> id `efua` · data [`efua.ts`](../../packages/content/src/champions/efua.ts), the Spirit in [`companions.ts`](../../packages/content/src/companions.ts) (`spirit`) · sim [`spirit.ts`](../../packages/sim/src/spirit.ts) · tests [`efua.test.ts`](../../packages/sim/src/efua.test.ts), `crossKit.test.ts` · [ADR 0065](../adr/0065-a-spirit-that-sits-without-being-inside.md) ·
> status: **first draft with its animated model, no playtest and no bot batch yet**; the kit was agreed with the owner on
> 2026-12-15, its numbers are starting values · HP 170

A sorceress whose Spirit decides which way a body goes. The Spirit either **hangs** where she sent it, and then
everything she does drives the enemy away from it, or **sits** on a fighter, and then it changes the fighter: a
weakened enemy, a steadied friend. Her sentence: *she decides where another's body goes.* Nobody else in the roster
possesses; Battlerite's Poloma is the nearest reference for a spirit sent out of the hand.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Cowrie | A shell thrown after a short wind-up. A hit on the enemy the Spirit sits on keeps the Spirit out longer | 9 m, 8 dmg, wind-up 0.3 s (a fifth of the walk), 30 m/s, every 0.45 s. +0.5 s a hit; the Spirit is never out more than 10 s in all |
| RMB | Spirit Rush | The Spirit tears off from where it is (on its way, hanging, or sitting on anyone) and flies toward the cursor, over what stands on the floor: the first enemy on its way is shoved along its flight and the Spirit sits on it. The fighter it tears off is passed, not struck. Striking nobody, it hangs where the flight ends. With no Spirit out, the same shot leaves her hand and nothing sits | Wind-up 0.6 s (stands), 9 m at 32 m/s, 12 dmg, knockback 3 m (strong: a slam into what is hard). cd 6 s |
| Space | Shroud | A blink to the cursor, *Immaterial* as she fades out. Nothing to do with the Spirit | 5 m, wind-up 0.2 s (0.15 s immaterial). cd 9 s |
| Q | Dread | A burst round her: enemies in it flee her. If the Spirit hangs, a second burst goes off round it, and enemies there flee the Spirit. An enemy in both flees the nearer one. No damage, no shove | Wind-up 0.2 s, both circles shown on the floor to everyone. r 3 m round her, 3.5 m round the Spirit. `fear` 0.8 s (1.2 s on the enemy the Spirit sits on). cd 10 s |
| Shift+Q | Terror (EX) | A wider burst and a longer fear | 25 energy. r 4.5 m round her, 5 m round the Spirit, `fear` 1.3 s (1.95 s on the Spirit's host) |
| E | Mask Circle | A circle at the cursor goes off after a visible delay: damage and a root | Up to 9 m, r 2.5 m, wind-up 0.3 s (half the walk), delay 0.9 s. 14 dmg, `root` 1 s. cd 8 s |
| R | Spirit | A mask spirit sent to a point, 30 HP. It sits on the fighter nearest that point within 1.2 m of it, or on the first to touch it while it hangs: an ally, an enemy or herself; otherwise it hangs there. On an enemy: `weaken` 25% while it sits, and her fear holds half as long again. On an ally or herself: control thrown off and `unstoppable` 1.5 s at once, `haste` 25% while it sits. It rides on its host's back and can be struck there; killed, the ride is over. Its host gone (dead, swallowed), it hangs where the host was | 25 energy, up to 10 m at 14 m/s. Out 6 s from when it first hangs or sits. cd 12 s |
| X | Masquerade | After a wind-up standing still, a circle round her: every enemy in it is weakened and silenced, she and her allies in it are steadied | 100 energy, wind-up 1 s, r 6 m. Enemies: `weaken` 25% 4 s, `silence` the first 2 s. Her side: `unstoppable` 2 s, `haste` 25% 3 s |

No new status: `fear`, `root`, `weaken`, `silence`, `unstoppable` and `haste` are all in the table.

## How it plays

- **The Spirit hangs or sits, and that is the choice.** Hanging, it gives her angles: the fear burst and the charge
  both start from it. Sitting, it gives numbers: a weakened enemy, a steadied ally. The charge turns the first into
  the second.
- **One geometry for the whole kit.** The fear and the charge both drive the enemy *away from the Spirit*: put the
  Spirit so the enemy stands between it and a wall, a spiked wall, a rift or her circle.
- **Circle, then fear (E → Q) is the combo.** The circle goes off 1.2 s after E is pressed; the burst pressed right
  after it lands at 0.6 s and still holds at 1.2 s, the enemy having run about 4 m (6.6 m/s). The circle is 5 m
  across, so the placing forgives. Fear first and the circle after does not hold: the fear ends 0.4 s before the
  circle goes off.
- **Root, then the charge (E → RMB)** lands inside the root's second only with the Spirit hanging near: 0.2 s between
  buttons, 0.6 s of wind-up and the flight. Then a slam and the Spirit on the enemy.
- **A slam does not give her the circle.** The slam stuns 0.6 s and the circle needs 1.4 s from the hit: the enemy has
  0.6 s to leave. A stun chained into a root would have no answer.
- **The whole chain** (R, circle, the burst from the Spirit, root, charge) takes about 3.6 s of the Spirit's 6.
- **Her basic shot holds the hex.** Half a second of the ride a hit: aimed fire keeps `weaken` on, misses let it go.
- **Weakness.** 170 HP, no heal, no shield; one escape on about 9 s and one burst on about 10 s. Low damage: she wins
  by position. With the Spirit killed (30 HP) she is a plain weak shooter until R is back.
- **Against her**: kill the Spirit or walk into it on purpose (it sits, weakens, and her angles are gone); stand off
  the line from the Spirit to a wall; keep the mobility for the circle; dive her when Q and Space are both down.

## Look

She rules spirits by fear: the spirits are afraid of her first. A Black woman of about forty with very dark skin, almost
black with a cold blue-black sheen (the owner's pick: the concept's skin is kept as drawn); very tall, gaunt, a long neck and long limbs, a cold stare down at whoever looks, no smile.
Long thin black braids with a top-knot, their ends tipped with cowrie and small ebony spikes; behind her head a ring
and sunburst of long black ebony stakes. Graphic make-up: chalk-white lids and sharp black winged eyeliner. A
breastplate of cowrie rows, a long wrapped skirt with a ragged toothed hem, barefoot; from her belt hang small ebony
masks, the spirits she keeps. Slender feminine hands with long pointed black nails, no claws. No weapon: in her hand a
carved mask of black ebony, the Spirit's home; while the Spirit is out, the hand is empty. The Spirit is the same
mask on a flying length of the same cloth, no body and no face but the mask's slits; no mask has a mouth.
Not hers: skulls, bones, dolls with pins (the cliché, and bone is Atrax's and Borza's).

Palette (nobody else's): bright turquoise cloth with a large sunflower-yellow pattern; black ebony and white cowrie in
place of a metal; signature colour about `#19d3da`.

Concept drawings: `art-source/characters/efua/concepts/`, a `prompt.md` beside each round: the first round (kind,
rejected), `round2/` (menacing; **variant B is the design**, with the owner's make-up reference), `round3/` (a redraw that
changed the skin, rejected). Owed in a redraw of B: only the raised hand, more feminine (no claws).

Portrait and tile: `assets/art/portraits/efua.webp`, `assets/art/tiles/efua.webp`, placeholders cut from the concept
(keyed off its background and cropped) by `art-source/characters/efua/make_portrait.py`, not drawn as portraits.

Her model is the owner's Tripo body (`Shaman_GLB.glb`, rigged in Tripo with the Mixamo preset), kept stripped as
`art-source/characters/efua/tripo/efua_tripo.glb` (its 4096 px PNG colour map saved again as a JPEG, `strip_pbr.py
--jpeg`), cleaned by `tools/blender/tripo_rig.py` (config `efua`) and collapsed to 14 k triangles, the face spared.
The cowrie belt and the masks hanging from it ride the hips whole (`rigid`), so a stride does not bend them. The body
came with no mask in her hand, which the Spirit needs: `copies` lays a copy of one belt mask, a little larger, on the
left palm, on a joint of its own (`SpiritMask`), which the client scales to nothing while the Spirit is out (`stow`).
The primitive figure in `buildEfua` remains the loading fallback. The Spirit on the field still uses its primitive
mask. Her buttons use line icons and the standard telegraphs.

The right hand alternates an overhand throw and an underhand flick. Both hands gather and drive the Rush forward,
fold across the face for Shroud, spread wide for Dread, reach high for Terror and stamp the Mask Circle down.
The left hand sends the mask and curls a finger back as the Spirit leaves. The mask stays hidden until the Spirit
returns. Masquerade takes the full second to bow, cover the face and raise both hands before the outward sweep.
The release frames in `render/characters.ts` match the poses in `tools/blender/key_clips.py`; the clips are the ones
first keyed on her temporary figure, set again on this body. Her gait (walk 1.9, run 5.38) is the one
`tools/characters/foot_slip.cjs Efua --fit` measures on it.

Her eight braids are straight ebony locks, fanned out behind her head down to her hands; Tripo left each a piece of
its own on the Head. `braids` in `tripo_rig.py` finds them (pieces hanging from the back of the head, all within reach
of it) and lays a chain down each: `BraidL0_0` to `BraidL0_3` (and `L1`–`L3`, `R0`–`R3`), the first a child of `Head`,
three links and a joint at the tip that only marks the end, the weights blended along the chain. The clips key them
at rest. `render/Braids.ts` swings them after the clip has played: the end of each link is a damped spring in the
world drawn toward where the clip holds it, stiffer at the root than at the tip, and no link turns more than a quarter
of a radian, so they trail behind a run and settle after a stop without swinging round. The springs belong to the
view, are stepped at a fixed rate (the same at any frame rate) and reset on a blink or a long frame
(`Braids.test.ts`).

To rebuild with Blender 4.3, from the repository root (the first line only from the owner's export):

```sh
python3 tools/characters/strip_pbr.py Shaman_GLB.glb art-source/characters/efua/tripo/efua_tripo.glb --jpeg
blender -b --factory-startup --python-exit-code 1 -P tools/blender/tripo_rig.py -- efua art-source/characters/efua/tripo/efua_tripo.glb art-source/characters/efua/tripo/rig.glb
blender -b --factory-startup --python-exit-code 1 -P tools/blender/key_clips.py -- efua art-source/characters/efua/tripo/rig.glb "$PWD/art-source/characters/efua/build/efua.glb"
cp art-source/characters/efua/build/efua.glb assets/characters/efua.glb
pnpm models:pack efua
```

## Open

- **The names** (Cowrie, Spirit Rush, Shroud, Dread, Terror, Mask Circle) are a first draft's: the owner's to change.
- **Sitting is on the back, not inside** ([ADR 0065](../adr/0065-a-spirit-that-sits-without-being-inside.md)): the
  Spirit is 0.6 m behind its host's middle. A shot from behind meets it first, one from in front meets the host; the
  host's own shots and blows leave from in front of it and do not reach it, so striking it off is for the host's ally,
  or for what the host does round its own feet (a nova, a circle). Whether a host should be able to shake it off
  alone is to play.
- **On an ally it is also 30 health of cover from behind**, and next to Chanchu's Tadpole both ride: the Tadpole takes
  what reaches the host, the Spirit what comes from behind.
- **The Rush passes the fighter it tears off.** Sitting on an enemy, the Rush cannot shove that enemy: it leaves it
  (and its `weaken` goes) for whoever is next on the line. Otherwise a Spirit on an enemy would be a shove that
  cannot miss.
- **The Rush flies its whole 9 m** toward the cursor, as a shot does, and over what stands on the floor (the Spirit
  flies); the shot from her hand is stopped by walls like any shot. Whether it should stop at the cursor instead
  (a way to place the Spirit) is to play.
- **Her fear on the host lasts 1.2 s (1.95 s with Terror)**: long hard control for one button; the half more is the
  agreed rule, the number is to play.
- **The clock.** The Spirit is out 6 s from when it first hangs or sits; sitting, tearing off and hanging again all
  run on the same clock, and the Cowrie's half seconds add to it up to 10 s out in all.
- **Jana's doubles are not sat on** (only champions are): a hanging Spirit that somebody walks into tells which Jana
  is real. And a Spirit on a veiled enemy is an eye of her side on its back.
- **Her signature colour is close to the `fear` tag's** (`#39c6d6`): fitting, but to look at on the screen. Dread's
  own colour is cowrie white for now, so its icon and circles read on the dark floor.
- **An enemy that takes the Spirit on purpose** gets `weaken` for 6 s to deny her angles: whether that trade is right.
- **Q is the kit's defence and also half of its combo**: spent on the combo, she has only the blink.
- `weaken`'s strength (25%), the haste (25%), Masquerade's 2 s and 3 s, the Rush's 12 damage and 6 s: starting values.
- **The bot** sends the Spirit onto the enemy and plays the rest by kind; it does not set up the hanging Spirit for a
  Dread or a Rush. No bot batch and no smoke run yet.
- The model: the Spirit on the field is still a primitive mask, not the one in her hand (a copy of a belt mask), and
  her portrait and tile are still cut from the concept. The braids' springs (`render/Braids.ts`) are a first setting:
  a sharp start swings their tips about half a metre; whether they should swing more is to look at in play.
