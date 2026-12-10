# ADR 0062: RMB is the heavy hit

Status: accepted in December 2026, on the owner's call. A decision about what a slot means; no sim code changed by
this record. Kits are moved onto it one at a time.

## Context

A study of all 28 Battlerite RMBs (`BATTLERITE_REFERENCE.md` §8) against our fifteen showed three things:

- **Theirs win a trade when they land; ours move the enemy.** A Battlerite RMB shot deals 22–38 (two to four basic hits),
  with health of 140–260 like ours. Ours deal 12–14, about one basic hit (Axe Throw 12 against Cleave 12); landing one
  matters only when there is a wall behind the target.
- **Ours are alike.** Ebb, Long Quill, Pincer and Crease are the same button (a 0.55–0.6 s shot, 12–14 damage, a 3 m
  shove, 7 s); two EX versions are "the same shot, pulling"; two of three supports have the same circle on charges.
- **Ours keep one rhythm.** Almost every RMB is on 7 s; theirs run from 2 to 8, most 4–6.

## Decision

1. **RMB is the heavy hit.** It is still the kit's signature, and what makes it the signature (a shove, a pull, the
   thing on R) stays; but a landed RMB shot is worth at least two basic hits by damage alone, and its wind-up, range
   and cooldown are set from a budget by what else it carries (`GAME_DESIGN.md` §5 "RMB is the heavy hit"): the more
   control it carries, the less damage and the longer the cooldown.
2. **Longer wind-ups, longer reach.** A heavier shot is announced longer (0.6–1.0 s, Battlerite's M2 median is 0.7 s)
   and reaches 12–14 m, about 1.25× the kit's basic shot.
3. **No two RMBs share a shape.** A strong shove stays on an RMB where the kit is built on it (Senba's gates, Jana's
   Double); elsewhere it is earned (a status already on the target, a wall behind it) or moved off.

## Consequences

- Every RMB shot gets new numbers, a new description in English and Russian and sim tests, one champion at a time
  (pilot: Grakk and Lune). Until a kit is moved its page keeps its old numbers. Wind-up effects and animations are
  made in their own tasks, not with the numbers.
- Rounds get shorter: an RMB's damage a second roughly doubles (14 every 7 s to about 22 every 5 s). Taken on purpose;
  the owner's playtest decides whether basic attacks give some back.
- Wind-ups and cooldowns run longer or slower than BATTLERITE_FEEL's medians only where a kit's page says why.
- Non-projectile RMBs (Krom's wall, Atrax's Dragline, the supports' heals) are outside the damage budget; the supports
  get their own pass.

## Done

By mid-December 2026 every RMB shot was moved (the pilot, then waves A–D), each champion's page giving its numbers.
The supports' pass gave their heals shapes of their own (Moonpollen a cloud a friend touches, Aria a chord that jumps
to the other side), and what follows a hit (the jump, the cloud, the nail, the dealer's heal, the hunter) was made to
take the orb as an enemy (`orbAsEnemy.test.ts`, `FOLLOW_UPS`). No bot batch has been run since.
