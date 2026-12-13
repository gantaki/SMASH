# Zari

**Plant needles behind an enemy and draw them back through the fight.**

Zari is a porcelain seamstress with 175 health. She wears raspberry satin and gold, with a white streak in black hair. One finger rests on her stitched lips. Her current arena model and the golden needle she throws are placeholders. Her internal id is `nagi`.

## Kit

| Key | Ability | Effect | Cooldown |
| --- | --- | --- | --- |
| LMB | Needlework | 0.3 s wind-up. Shoot 10 m for 9 damage. Plant a needle 2 m past the first target, at the wall or at the end of the flight. A shot that crosses a planted needle pushes it 2 m forward once. | 0.3 s |
| RMB | Unravel | 0.3 s wind-up. Draw every planted needle to a point within 10 m after a 0.35 s warning. Each line deals 7 damage. Two or more lines hitting the same target apply WEAK 35% for 2.5 s. | 6 s |
| Shift + RMB | Cross Stitch | Spend 25 energy for two extra needles 4 m to either side of the cursor. Usable on an empty field. The temporary pair never returns. | Shared with Unravel |
| Space | Slip Stitch | Blink up to 5 m, immaterial during the last 0.15 s of the 0.2 s wind-up. Aim within 1.1 m of a needle up to 9 m away to trade places. The swap leaves a thread for 1.5 s. The first foe touching it takes 6 damage and SLOW 50% for 1 s. | 8 s |
| Q | Tight Knot | Counter for 0.8 s. A blocked attacker is tied to Zari for 2 s. If the gap grows by 2 m from the initial distance, the knot snaps, dealing 8 damage and silencing for 1 s. Plant a needle under the attacker. | 10 s |
| E | Sealed Lips | Pin a thread within 9 m. Move to hook up to two needles. Press again or wait 1.5 s. The whole thread hits each target once for 8 damage and 0.7 s of silence. Spend WEAK for 1.2 s of silence and a pull up to 3 m toward the original anchor. | 9 s |
| R | Shuttle | Spend 25 energy. Throw a gold needle up to 9 m. Hard cover with 35 health for 6 s. | 12 s |
| X | Embroidery | Spend 100 energy. Hold still for 1.6 s while the game samples the cursor within 10 m every 0.4 s. The fourth point joins the first. After 0.5 s each segment deals 24 damage, capped at two hits per victim. Pull victims to the nearest segment and leave the four pins. | Energy |

The four pips on the health bar and LMB count the needles on the ground. Each lasts 4 s. Adding a fifth removes the oldest.
Only Unravel and its EX version apply WEAK. It cuts the affected unit's direct damage and the healing it gives, including self-healing.
A healer can still receive full healing from a teammate. Spending WEAK on Sealed Lips gives the healer back its full output when the silence ends.

## Playing the angles

- Shoot through a standing Shuttle to split one shot into two. Aim Unravel just beyond the enemy so both paths cross them.
  If Shuttle stands at impact and survives another 0.5 s, ordinary needles retrace the lines for 4 damage each and plant again. The return cannot weaken.
- Shuttle also gives Sealed Lips one extra bend. Blink to its near side to swing the last segment. This leaves Shuttle in place and lays no trip thread.
- After a counter, blink away from the attacker to snap the knot yourself. As the attacker, closing the distance keeps the knot slack.
- Draw a bow tie with Embroidery to threaten the crossing twice. Enemies can stand inside an empty part of the loop. Watch the last edge as the fourth needle goes down.

## Playtest

Check whether the two silences give opponents time to answer, whether players can see the difference between the first and return paths, and how often the extra two EX needles turn a four-pin setup into a guaranteed hit. Compare spending energy on Shuttle with saving it for Embroidery.

[Champion data](../../packages/content/src/champions/nagi.ts) · [Simulation scenarios](../../packages/sim/src/nagi.test.ts)
