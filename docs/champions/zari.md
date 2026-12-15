# Zari

**Plant needles behind an enemy and draw them back through the fight.**

Zari is a porcelain seamstress with 175 health. She wears raspberry satin and gold, with a white streak in black hair. One finger rests on her stitched lips. The golden needle she throws is still a placeholder. Her internal id is `nagi`.

## Kit

| Key | Ability | Effect | Cooldown |
| --- | --- | --- | --- |
| LMB | Needlework | 0.3 s wind-up. Shoot 10 m for 9 damage. Plant a needle 2 m past the first target, at the wall or at the end of the flight. A shot that crosses a planted needle pushes it 2 m forward once. | 0.3 s |
| RMB | Unravel | 0.3 s wind-up. Aim within 10 m. Needles rise and fly in planting order, starting after 0.25 s at 0.1 s intervals. Each travels up to 8 m from its own position in 0.2 s and deals 7 damage once to each target it passes. The second hit on a target applies WEAK 35% for 2.5 s. | 6 s |
| Shift + RMB | Cross Stitch | Spend 25 energy for two extra needles 4 m to either side of the cursor. Usable on an empty field. The temporary pair never returns. | Shared with Unravel |
| Space | Slip Stitch | Blink up to 7 m, immaterial during the last 0.15 s of the 0.2 s wind-up. Plant a needle at both ends. Aim within 1.1 m of a planted needle in range to refresh it and stretch a thread between the two pins for 1.5 s. Losing either pin or stretching the thread beyond 8 m breaks it. The first foe touching it takes 6 damage and SLOW 50% for 1 s. | 8 s |
| Q | Tight Knot | Counter for 0.8 s. A successful counter grants Zari 40% haste for 1 s and ties the attacker to her for 2 s. If the gap grows by 2 m from the initial distance, the knot snaps, dealing 8 damage and silencing for 1 s. Plant a needle under the attacker. | 10 s |
| E | Sealed Lips | Pin a thread within 9 m. Move to hook up to two needles. Press again or wait 1.5 s. The whole thread hits each target once for 8 damage and 0.7 s of silence. Spend WEAK for 1.2 s of silence and a pull up to 3 m toward the original anchor. | 9 s |
| R | Shuttle | Spend 25 energy. Throw a gold needle up to 9 m. Hard cover with 35 health for 6 s. Each basic attack through it splits into two needles. | 12 s |
| X | Embroidery | Spend 100 energy. Hold still for 1.6 s while the game samples the cursor within 10 m every 0.4 s. The fourth point joins the first. After 0.5 s each segment deals 24 damage, capped at two hits per victim. Pull victims to the nearest segment and leave the four pins. | Energy |

The four pips on the health bar and LMB count the needles on the ground. Each lasts 4 s. Adding a fifth removes the oldest.
Only Unravel and its EX version apply WEAK. It cuts the affected unit's direct damage and the healing it gives, including self-healing.
A healer can still receive full healing from a teammate. Spending WEAK on Sealed Lips gives the healer back its full output when the silence ends.

## Playing the angles

- Shoot through a standing Shuttle to split one shot into two. Aim Unravel just beyond the enemy so both paths cross them.
  Each ordinary needle that finishes its flight while Shuttle stands waits 0.5 s and retraces its own path in 0.2 s for 4 damage, then plants again. The return cannot weaken. Destroying Shuttle cancels any pending or ongoing returns.
- Shuttle also gives Sealed Lips one extra bend. Blink to its near side to swing the last segment. The same 7 m blink cap applies. This leaves Shuttle in place and plants two needles without arming a trip thread.
- After a counter, run straight away during the speed boost to snap the knot and save your blink. As the attacker, dash after her to keep the knot slack.
- Draw a bow tie with Embroidery to threaten the crossing twice. Enemies can stand inside an empty part of the loop. Watch the last edge as the fourth needle goes down.

## Playtest

Check whether the two silences give opponents time to answer, whether players can see the difference between the first and return paths, and how often the extra two EX needles turn a four-pin setup into a guaranteed hit. Compare spending energy on Shuttle with saving it for Embroidery.

[Champion data](../../packages/content/src/champions/nagi.ts) · [Simulation scenarios](../../packages/sim/src/nagi.test.ts)

## Effects

Double Stitch uses two moving raspberry silk strands with gold and ivory highlights. One passes over the
other, and a double cross closes at impact. Only a taut connection carries the braid. Its ends follow the needle eyes (1.127 m when planted,
1.96 m at the Shuttle), including the last vertical drop. Tension narrows the weave. The translucent team
strip still marks the full width on the floor. Shots and recalls have a straight glint of at most 0.33 m.
The return glint is rose and the outbound recall is gold. A short halo and a burst of silk sparks mark
the cast, impact and planting.
The client and the eight review scenes in `tools/vfx-preview/kits/nagi.js` share the shader in
`apps/client/src/game/render/vfx/nagi/silk.ts`.

## Look

Model: `assets/characters/nagi.glb`, made in Tripo from the owner's model (`art-source/characters/nagi/tripo/`), rigged
by `tools/blender/tripo_rig.py` (14 k triangles, collapsed from Tripo's 26 k with the face spared): a capsule round each
long clawed finger (`fingers`), so the claws stay on the hand; the standing collar given to the chest and the neck
(`collar`), so it does not turn with her head; the bell skirt partly on the thighs, so a stride swings its front.
Walk and run from Jana's build (`retarget_clips.py --plant`); every other clip keyed by
`tools/blender/key_clips.py`. Most clips leave the left forefinger on her lips; the right hand throws:

- **idle**: upright, heels together, the left forefinger on her stitched lips, the right arm down and out past the
  skirt; a slow breath;
- **needle** (Needlework): the needle cocked beside the ear and darted overhand at the aim;
- **unravel** (Unravel, Cross Stitch): the right hand reaches ahead low, pinches the threads and yanks them up past her
  shoulder as the pins rise. The EX uses the double pull in `cross`.
- **slip** (Slip Stitch): a quick bow, the right hand stabbing a pin into the floor at the blink;
- **knot** (Tight Knot): both hands before the chest, a thread pulled taut between the pinched fingers, held for the
  stance;
- **seal** (Sealed Lips): the left forefinger draws the thread from her lips and points it at the place, then goes back
  to her lips;
- **shuttle** (Shuttle): the gold needle hurled overhand, no wind-up;
- **embroidery** (Embroidery): the cloth held in the left hand, four stitches with the right over the 1.6 s wind-up, then
  the `stitch` cut holds the overhead pull for the closing loop. Each actual point has a porcelain
  click. An interruption drops the remaining points and the pull. The first and returning flights
  of Unravel use opposite pitch sweeps.
- **hit**: thrown back, both arms jerked out, the finger off her lips, and gathered again.
