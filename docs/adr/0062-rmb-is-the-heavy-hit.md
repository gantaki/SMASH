# ADR 0062: RMB is the heavy hit, and its wind-up gathers

Status: accepted in December 2026, on the owner's call. A decision about what a slot means and how a wind-up is drawn;
no sim code changed by this record. Kits are moved onto it one at a time.

## Context

A study of all 28 Battlerite RMBs (`BATTLERITE_REFERENCE.md` §8) against our fifteen showed three things:

- **Theirs win a trade when they land; ours move the enemy.** A Battlerite RMB shot deals 22–38 (two to four basic hits),
  with health of 140–260 like ours. Ours deal 12–14, about one basic hit (Axe Throw 12 against Cleave 12); landing one
  matters only when there is a wall behind the target.
- **Ours are alike.** Ebb, Long Quill, Pincer and Crease are the same button (a 0.55–0.6 s shot, 12–14 damage, a 3 m
  shove, 7 s); two EX versions are "the same shot, pulling"; two of three supports have the same circle on charges.
- **Ours keep one rhythm.** Almost every RMB is on 7 s; theirs run from 2 to 8, most 4–6.

And the heavy shot is read before it flies: in Battlerite the caster's wind-up (0.7–1 s for a big one) shows the arm
drawn back and the shot's energy gathering in the hand, growing and brightening, so the target knows when to step
aside. Our wind-up glow is one plain sphere for every button, growing in a straight line and trembling at 40 Hz.

## Decision

1. **RMB is the heavy hit.** It is still the kit's signature, and what makes it the signature (a shove, a pull, the
   thing on R) stays; but a landed RMB shot is worth at least two basic hits by damage alone, and its wind-up, range
   and cooldown are set from a budget by what else it carries (`GAME_DESIGN.md` §5 "RMB is the heavy hit"): the more
   control it carries, the less damage and the longer the cooldown.
2. **No two RMBs share a shape.** A strong shove stays on an RMB where the kit is built on it (Senba's gates, Jana's
   Double); elsewhere it is earned (a status already on the target, a wall behind it) or moved off.
3. **A wind-up gathers.** Every wind-up of an ability draws what it will release gathering on the champion, on one
   curve for the whole game (`render/vfx/gather.ts`, `VFX_GUIDE.md` §0 "The wind-up gathers"): it grows from a third
   of its size to full, brightens, its white core lights last, sparks are drawn in, and in its last 0.15 s it swells
   once, the cue to step aside. A longer wind-up gathers something bigger. What flies is what grew. A wind-up cut short
   puffs out in 0.2 s, with the red flash of its telegraph.

## Consequences

- Every RMB shot gets new numbers, a new description in English and Russian, sim tests and a wind-up effect, one
  champion at a time (pilot: Grakk and Lune). Until a kit is moved its page keeps its old numbers.
- Rounds get shorter: an RMB's damage a second roughly doubles (14 every 7 s to about 22 every 5 s). Taken on purpose;
  the owner's playtest decides whether basic attacks give some back.
- The common wind-up glow (`Units.ts`) is moved onto the gather curve, and loses its tremble, once the owner approves the
  look in the preview (`tools/vfx-preview/kits`, the "Wind-up" tab).
- Wind-ups and cooldowns run longer and slower than BATTLERITE_FEEL's medians only where a kit's page says why.
- Non-projectile RMBs (Krom's wall, Atrax's Dragline, the supports' heals) are outside the damage budget; the supports
  get their own pass.
