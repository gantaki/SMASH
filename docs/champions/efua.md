# Efua — Spirit sorceress, controller

> id `efua` · data [`efua.ts`](../../packages/content/src/champions/efua.ts), the Spirit in [`companions.ts`](../../packages/content/src/companions.ts) (`spirit`) · sim [`spirit.ts`](../../packages/sim/src/spirit.ts) · tests [`efua.test.ts`](../../packages/sim/src/efua.test.ts), `crossKit.test.ts` · [ADR 0065](../adr/0065-a-spirit-that-sits-without-being-inside.md) ·
> status: **Hexer-controller rework**; HP 175

A sorceress whose Spirit decides which way a body goes. The Spirit either **hangs** where she sent it, and then
everything she does drives the enemy away from it, or **sits** on a fighter, and then it changes the fighter: a
weakened enemy she can yank with R again, or a steadied friend. Her sentence: *she decides where another's body goes.*
Nobody else in the roster possesses; Battlerite's Poloma is the nearest reference for a spirit sent out of the hand.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Cowrie | A shell thrown after a short wind-up. A hit on the enemy the Spirit sits on keeps the Spirit out longer and cuts *Spirit Rush*'s cooldown; while it sits on her or an ally, a hit on anything (an enemy, a companion, the orb) keeps it out longer | 10 m, 9 dmg, wind-up 0.35 s (tenth of the walk), 34 m/s, r 0.5, cd 0.45 s (a shell every 0.8 s: 11 dmg/s). +0.5 s on its host, −0.5 s RMB cooldown |
| RMB | Spirit Rush | The hanging Spirit flies toward the cursor, shoves the first enemy along its flight and sits on them. With the Spirit on somebody (friend or foe) or not out, she shoots it from her hand and the Spirit stays where it is; the enemy it sits on is hurt by the shot, not shoved (throwing them is R again). Faster wind-up while the Spirit sits on Efua herself | Wind-up 0.75 s (0.35 s on her), 12 m at 38 m/s, 18 dmg, knockback 2.5 m (into a wall it slams). cd 5.5 s |
| Space | Shroud | A blink to the cursor, *Immaterial* as she fades out and for 0.1 s after she lands, slowing enemies left behind. Aimed at her Spirit (the cursor within 2.2 m of it) she blinks to it as far as the link reaches: hanging, they swap places; on another fighter, she lands beside its host, on the side she came from, and the Spirit stays on | 7.5 m (15 m to the Spirit), wind-up 0.2 s (0.15 s immaterial), departure r 2.8 m (`slow` 40% 1.2 s). cd 7 s |
| Q | Dread | Shields her and bursts round her: enemies in it flee her, unhurt. If the Spirit hangs, or sits on an enemy or an ally, a second burst goes off round it, however far it is: enemies there flee the Spirit, its host flees her, for 30% longer | Wind-up 0.35 s (move ×0.6), `shield` 25 2.5 s, r 3.5 m round her, 3.5 m round the Spirit. 0 dmg, `fear` 1 s (1.3 s on enemy host). cd 9.5 s |
| Shift+Q | Terror (EX) | A wider burst and a longer fear | 25 energy. r 4.5 m round her, 5 m round the Spirit, 0 dmg, `fear` 1.3 s (1.69 s on enemy host) |
| E | Mask Circle | A circle at the cursor goes off after a visible delay: damage, slow and slower cooldowns (hex). Hitting the enemy carrying her Spirit cuts Shroud & Dread cooldowns by 1.5 s and grants +10 energy | Up to 11 m, r 2.8 m, wind-up 0.3 s, delay 0.7 s. 14 dmg, `slow` 40% 1.5 s, `lento` 40% 2.5 s. cd 7.5 s |
| R | Spirit | A mask spirit sent to a point, 40 HP, revealing veiled enemies within 5 m. Sits on the fighter nearest that point (an enemy within 3 m, a friend within 1.5 m); otherwise it hangs there, and leaps onto the first enemy to come within 3 m, or sits on the first friend to touch it. Sitting has a time of its own, from the moment it sits. Enemy: `weaken` 30%, longer fear, and R again, for as long as it sits, winds up 0.5 s to yank them 5 m toward the cursor (or away from Efua if aimed on them) and leave. Ally/self: control off at once, `haste` 25%, `surge` (5 energy a second). It is bound to her by a link: stretched past its length the link snaps and the Spirit is gone | 25 energy, up to 11 m at 20 m/s, yank 14 dmg. Hangs 5 s, sits 3 s (+0.5 s a Cowrie hit), link 15 m. cd 11 s |
| X | Masquerade | After a wind-up standing still, a wave runs out of her in every direction: damage, a fading slow, slower cooldowns and a silence, each enemy struck once as it reaches them. The further it has run, the less it hurts and the shorter all three last. Nothing for her allies | 100 energy, wind-up 1.2 s, r 8 m in 0.6 s. Within 2 m: 30 dmg, `slow` 60% fading over 5 s, `lento` 60% 5 s, `silence` 2.5 s; from there evenly down to 30% of it at 8 m (9 dmg, 1.5 s, 1.5 s, 0.75 s); the strengths do not change |

Her effects: "Effects" below.

No new status: `fear`, `weaken`, `slow`, `lento`, `silence`, `haste` and `surge` are all in the table.

## How it plays

- **The Spirit is on somebody, or waits for somebody.** Hanging, it is a trap 3 m wide: the first enemy to come that near
  has it on their back. Its reach is drawn on the floor for both sides. She can walk into it to take it back on herself.
- **On an enemy it carries her fear.** Dread goes off round the host wherever they are: the host runs from her, whoever
  stands by them runs from the Spirit. So a Spirit on an enemy is a weakened enemy who can be feared from 15 m.
- **An ally carries her fear in.** Dread goes off round an ally who wears the mask as it does round a hanging Spirit: a
  melee friend on top of their backline is a second place for her burst. On herself it is one burst, her own.
- **On her own back it is a sprint.** Whatever held her is thrown off as it sits, she runs 25% faster and her Rush winds
  up in half the time; every shell that lands on anything keeps it there a little longer. It also pays for itself: 5
  energy a second, 15 of its 25 back from an untouched turn, more than it cost if she keeps landing shells.
- **A mask left lying is worth picking up.** However long it hung, it sits its whole three seconds: a Spirit placed for a
  trap that caught nobody is still an escape for her or an ally.
- **One geometry for the rest.** The fear and the charge drive the enemy away from her (or from the Spirit): put a
  wall, a spiked wall, a rift or her circle on the far side.
- **Circle, then fear (E → Q) holds them in it.** The circle goes off 1 s after E is pressed (0.3 s of wind-up, 0.7 s
  of delay); the burst pressed right after its wind-up lands at about 0.65 s, and the enemy has run a little over 2 m by
  the blow. The circle is 5.6 m across, so the placing forgives.
- **Circle, then the charge (E → RMB).** The circle slows them 40% for 1.5 s, which covers the charge's 0.75 s wind-up.
  A charge into a wall is a slam: the slam stuns 0.7 s, too short for a circle begun after it.
- **The Spirit on herself is a quick draw.** The charge then winds up in 0.35 s, less than half: the way to answer a
  diver, at the price of the angle.
- **Masquerade is a dive.** Its whole weight is within 2 m of her, a third of it at the edge, and she stands still 1.2 s
  for it: Shroud to the Spirit on an enemy (she lands beside them), then X, is the way to land it whole. From 6 m or
  more it is a slow and a short silence.
- **Her basic shot holds the hex.** Half a second of the ride a hit: aimed fire keeps `weaken` on, misses let it go.
- **Weakness.** 175 HP and no heal: a 25 shield on about 10 s is all she has against damage. Every heavy button winds up
  long enough to be seen (0.35–1.2 s), and nothing speeds her walk. With the Spirit killed (40 HP) she is a plain weak
  shooter until R is back.
- **Against her**: kill the Spirit or break the link (15 m) before her Dread is up; stay 3 m clear of a hanging one; stand off the line from her to a wall; keep the mobility for the circle; walk away from Masquerade, it is worth less with
  every step; dive her when Q and Space are both down.

## Look

She rules spirits by fear: the spirits are afraid of her first. A Black woman of about forty with very dark skin, almost
black with a cold blue-black sheen (the owner's pick: the concept's skin is kept as drawn); very tall, gaunt, a long neck and long limbs, a cold stare down at whoever looks, no smile.
Long thin black braids with a top-knot, their ends tipped with cowrie and small ebony spikes; behind her head a ring
and sunburst of long black ebony stakes. Graphic make-up: chalk-white lids and sharp black winged eyeliner. A
breastplate of cowrie rows, a long wrapped skirt with a ragged toothed hem, barefoot; from her belt hang small ebony
masks, the spirits she keeps. Slender feminine hands with long pointed black nails, no claws. No weapon: in her hand a
carved mask of black ebony, the Spirit's home; while the Spirit is out, the hand is empty. The Spirit is the same
mask in a collar of turquoise fire ("Effects"), no body and no face but the mask's slits; no mask has a mouth.
Not hers: skulls, bones, dolls with pins (the cliché, and bone is Atrax's and Borza's).

Palette (nobody else's): bright turquoise cloth with a large sunflower-yellow pattern; black ebony and white cowrie in
place of a metal; signature colour about `#19d3da`.

Concept drawings: `art-source/characters/efua/concepts/`, a `prompt.md` beside each round: the first round (kind,
rejected), `round2/` (menacing; **variant B is the design**, with the owner's make-up reference), `round3/` (a redraw that
changed the skin, rejected). Owed in a redraw of B: only the raised hand, more feminine (no claws).

The portrait and select tile are based on variant B. Their PNG sources are in `art-source/characters/efua/`.
The old `make_portrait.py` recreates the original placeholders and overwrites the current WebP files.

Her model is the owner's Tripo body (`Shaman_GLB.glb`, rigged in Tripo with the Mixamo preset), kept stripped as
`art-source/characters/efua/tripo/efua_tripo.glb` (its 4096 px PNG colour map saved again as a JPEG, `strip_pbr.py
--jpeg`), cleaned by `tools/blender/tripo_rig.py` (config `efua`) and collapsed to 14 k triangles, the face spared.
The cowrie belt and the masks hanging from it ride the hips whole (`rigid`), so a stride does not bend them. The body
came with no mask in her hand, which the Spirit needs: `copies` lays a copy of one belt mask, a little larger, on the
left palm, on a joint of its own (`SpiritMask`), which the client scales to nothing while the Spirit is out (`stow`).
The primitive figure in `buildEfua` remains the loading fallback. The Spirit on the field is drawn by her effects.

The right hand alternates an overhand throw and an underhand flick. Both hands gather and drive the Rush forward,
fold across the face for Shroud, spread wide for Dread, reach high for Terror and stamp the Mask Circle down.
The left hand sends the mask and curls a finger back as the Spirit leaves. The mask stays hidden until the Spirit
returns. Masquerade takes its whole wind-up to bow, cover the face and raise both hands before the outward sweep.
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

## Effects

Her language, picked by the owner out of four (cloth, spirits, a black sun, cloth with masks) and approved in
`tools/vfx-preview/kits/efua.js`: **her magic is the masks she keeps**, seen through, in turquoise fire. Not masks in
general but hers: the Spirit is the face on R's icon (orange wood, a cross of cowrie, slanted eyes), the small ones
hang on her belt in the portrait. They are bodies with depth, not drawn sheets, and more than half of what is behind
the wood shows through. Turquoise is hers and a blow; sunflower a friend or a gain. In code:
`apps/client/src/game/render/vfx/efua/` (`faces.ts` the masks, `parts.ts` smoke, mist, walls and rings, `engine.ts` what
the buttons share, `index.ts` which event draws what).

**Every wind-up says the same thing**: a ring of fire closes on what is charging and touches it at the blow, smoke is
drawn in to it, eyes and wood catch light. The Cowrie has none (the owner: a basic attack would blink all fight long).

- Cowrie: the shell on a wisp of smoke; a face looks out for a moment where it strikes. On the Spirit's host, sunflower.
- Spirit Rush: the mask turns once, grows and draws back, then flies as a streak. From her hand while the Spirit sits
  on an enemy it is a small one that flies.
- Shroud: she goes into her mask, which shuts its eyes; mist stays on the slowed floor, and she comes out of it again.
- Dread, Terror: eight (twelve, larger) let loose to the edge; three stay round her while the shield holds.
- Mask Circle: a zigzag from her skirt inside a bright edge, a low wall of fire, six masks up out of the mist whose
  eyes open toward the blow; they close on the middle and fly up. Through the Spirit's host, sunflower light runs to her.
- Spirit: out of her hand on a leash of smoke. From 11 m on the leash reddens, trembles and thins; at 15 m it snaps, both
  halves whipping back, and the mask is gone; mist under its host, turquoise under an enemy, sunflower under a friend.
  The yank pulls the leash tight and burns a circle under the host. Dismissed, it flies back into her hand.
- Masquerade: quiet, then loud. Through the wind-up only a thin edge says how far it will reach; the masks, half seen
  through, and threads of their fire are drawn in to her and stand round her looking outward, a pool gathers at her feet,
  and in the last moment their eyes catch. The blow is a front of fire at the wave's own pace, brightest as it leaves her
  and on its front edge, thinning from a quarter of the way as the wave does; the masks ride behind it, each looking the
  way it flies. Nothing stays once it has reached the edge. A small one stays at the shoulder of each enemy caught while
  their cooldowns drag.

## Open

- **The names** (Cowrie, Spirit Rush, Shroud, Dread, Terror, Mask Circle) are a first draft's: the owner's to change.
- **Sitting is on the back, not inside** ([ADR 0065](../adr/0065-a-spirit-that-sits-without-being-inside.md)): the
  Spirit is 0.6 m behind its host's middle. A shot from behind meets it first, one from in front meets the host; the
  host's own shots and blows leave from in front of it and do not reach it, so striking it off is for the host's ally,
  or for what the host does round its own feet (a nova, a circle). Whether a host should be able to shake it off
  alone is to play.
- **On an ally it is also 40 health of cover from behind**, and next to Chanchu's Tadpole both ride: the Tadpole takes
  what reaches the host, the Spirit what comes from behind.
- **The Rush leaves a sitting Spirit where it is** and does not shove its host: a Spirit on an enemy would otherwise be a
  shove that cannot miss, beside the one it has (R again).
- **The Rush is a strong shove** (2.5 m), so it slams, as the yank (5 m) does: whether two slams are too much for one kit.
- **The Rush flies its whole 12 m** toward the cursor, as a shot does, and over what stands on the floor (the Spirit
  flies); the shot from her hand is stopped by walls like any shot. Whether it should stop at the cursor instead
  (a way to place the Spirit) is to play.
- **Her fear on the host lasts 1.3 s (1.69 s with Terror)**: long hard control for one button; the 30% more is the
  agreed rule, the number is to play.
- **The link** (15 m, straining from 11 m) is the counterplay to a Spirit on an enemy: he runs out of it, or blinks. Spirit
  Rush ends where it does. An enemy struck near its end is shoved past it, and the Spirit goes with the link: to play.
- **The clock.** The Spirit hangs 5 s; each time it sits it has 3 s of its own. A shell every 0.8 s adds 0.5 s, so
  fed without a miss it stays about 8 s and still runs out.
- **Jana's doubles are not sat on** (only champions are): a hanging Spirit that somebody walks into tells which Jana
  is real. And a Spirit on a veiled enemy is an eye of her side on its back.
- **Her signature colour is close to the `fear` tag's** (`#39c6d6`): fitting, but to look at on the screen. Dread's
  own colour is cowrie white for now, so its icon and circles read on the dark floor.
- **Whether the worn mask pays too well**: 25 energy spent, 15 back for nothing but wearing it, about 40 over the 8 s that
  a perfect run of shells keeps it on, beside what the shells earn. The first thing to turn is `surge` (5 a second).
- **Q is the kit's defence and also half of its combo**: spent on the combo, she has only the blink.
- **Masquerade's numbers** are starting values: the 2 m where it is whole, the 30% left at the edge, the strengths and
  times of its three statuses. Is the silence (2.5 s at her feet) too long, is the edge worth being hit by at all?
- **The bot** sends the Spirit onto the enemy and plays the rest by kind; it does not set up the hanging Spirit for a
  Dread or a Rush, nor blink in for a Masquerade. Its last duels: [`OPEN_QUESTIONS.md`](../OPEN_QUESTIONS.md).
- The model: the braids' springs (`render/Braids.ts`) are a first setting:
  a sharp start swings their tips about half a metre; whether they should swing more is to look at in play.
