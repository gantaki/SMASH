# Senba — Origami sorceress, control of space (ranged)

**A first draft, no playtest and no bot batch yet** (December 2026; `packages/content/src/champions/fold.ts`, `packages/sim/src/fold.test.ts`, [ADR 0035](../adr/0035-gate-pairs-in-match-state.md)): the kit below at its starting values, a placeholder model, line icons and plain ring telegraphs; no portrait, no effects or sounds of her own, no voice. HP 185 (175 until 4 December 2026). Her colours (`#ffb6a3`, and `frog`'s green) are placeholders the owner has not approved. One sentence: **the shortest way is the one she folds: your shot comes out behind you, and the wall you were thrown at is suddenly close.**

The kit is played on her **fold**: the pair of gates her Crane opens, two-way, for everyone and everything on the ground and for every shot. It is the lab's portal pair (§2.6) made something a champion owns for a time (`MatchState.gates`), run through the same rules in `surfaces.ts`; the lab's own pair behaves as before.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Paper Dart | Projectile | Wind-up 0.3 s (move ×0.1), 30 m/s, range 11 m, hitbox r 0.4 m, **10 dmg**, cd 0.4 s (a shot every 0.7 s: 14.3 dmg/s). Through a gate it flies on from the other ring; its range keeps counting |
| RMB | Crease | Projectile that shoves | Wind-up 0.55 s (move ×0.3), 36 m/s, range 12 m, hitbox r 0.6 m (a wide wave): **12 dmg + knockback 3.5 m** along its flight (a wall slam as any shove). cd 7 s. Through a gate both the wave and whoever it threw pass and fly on |
| Space | Slip | Blink | Wind-up 0.2 s (move ×0.8), up to 7 m, cd 7.5 s. **With the Crane out within 14 m she folds to it instead**: she lands beside its gate (clear of the ring by 0.2 m), on the side the cursor is on |
| Q | Pleat | Gravity well | No wind-up. A fold in the air 2 m in front of her, r 2 m, for 2 s: enemy projectiles that enter it are swallowed. Nothing to a melee blow, but she gets a **`shield` 30 for 2 s** (20 until 4 December 2026). cd 9.5 s |
| Shift + Q | **Return to Sender** (EX Pleat) | Gravity well that gives back | 25 energy. The same, and when it closes the shots it swallowed fly back out the way they came, as hers |
| E | Paper Frog | Delayed ground AoE | Wind-up 0.3 s (move ×0.6), up to 9 m, r 2.2 m, **delay 0.9 s**: enemies inside get `frog` 2 s (20: the damage that breaks it). 0 damage (a touch). cd 10 s. Long control that breaks, out of a 0.9 s circle (rules 2 and 3 of the control budget) |
| R | Crane | Companion command | 25 energy, cd 13 s. See below |
| X | Fold Over | Senba-over (new kind) | 100 energy. Wind-up 0.5 s (move ×0): a crease across her aim through a point up to 8 m away, 10 m long; then **0.9 s** with its far side shaded. Every enemy champion within **4 m beyond the line** is put at its mirror image across it: **30 dmg + stun 0.8 s**. A mirror place inside something hard: the nearest free place, and a slam on top (+10 dmg, +0.6 s of stun); inside wood: a bump instead (+5 dmg, the fading slow, no stun). Allies are not moved |

**Crane** (companion, flies). HP 30. Flies to the cursor (max 11 m, 14 m/s: the flight, with both rings marked dim on the floor, is the warning) and hangs there 5 s. **A gate opens under it and a second where Senba stood when she sent it**, r 1.1 m each. Killed (15 s as for any companion) or gone, both close. No attack.

**The gate rules, as built** (the lab's, unchanged; `fold.test.ts` holds each):

- **What passes**: every unit on the ground, of both teams (champions and companions that walk; a body that is shoved, pulled or carried; **a dash, a charge, a roll and a scurry pass like walking** and go on from the other ring), crates, and the projectiles of both teams. It comes out of the other ring with the same offset from its middle and the same velocity. A projectile's range keeps counting.
- **What does not**: a leap and a flight pass over, as do flying companions (the Crane itself); the orb slides over; sight does not go through; ground strikes and zones stay where they are.
- **A thing has to leave the ring before a gate takes it again.** What stands in a ring as the pair opens (Senba, in hers) is not taken until it has stepped out; a Slip to the Crane lands beside the ring, not in it.
- **A ring is never laid inside something solid**: it is set at the nearest place where its whole radius is clear (one push-out, as a blink's landing), and the two rings of a pair never overlap.
- **The pair opens when the Crane arrives** and closes when it leaves, is killed, or is sent on. `shoveOutcome` (the bots' slam forecast) follows open pairs.
- Readability: the rings are drawn in the team colour with a thread between them; when something goes in, both rings flash (the lab's `portal` event). A shot coming out of a ring has no wind-up of its own; whether the flash is warning enough is for the first playtest.

**Simplified against the approved mock-up, or decided here:**

- **Sending the Crane again while it is out cannot happen in a match**: the command's cooldown (13 s, inside the 10–15 s of the design guide) outlasts its 5 s. The rule is built and tested (its ring moves, hers stays, a fresh 5 s) and reachable only with the range's free cooldowns. Open: a longer hang, or drop the rule.
- **Slip always goes to the Crane** while it is within 14 m: there is no way to blink elsewhere then. The cursor chooses the side of the ring.
- **Return to Sender** gives the shots a fresh range from where they were swallowed; a fan comes back as single shots.
- **Fold Over** moves enemy champions only (not companions, not the orb), catches nobody in the air, and hurts but does not move an unstoppable champion. The slam "on top" is the rule's 10 damage and its 0.6 s added to the fold's stun (1.4 s in a wall); what the body was set beside takes no damage.
- **`frog`** is for champions only, and what a shield absorbs counts toward the 20. A frog is shown by its tag and motes: the model is not turned into a frog yet.
- Not built: effects, sounds and voice of her own (existing sounds are reused), a portrait and painted icons, a countdown on the gates (the Crane hanging there is the clock).

**Bot** (`bot.ts`; simple and safe): the Crane beside the enemy from further than 5 m, then she keeps 4 m from the ring she left; a dart into her own ring at the enemy's image when there is no straight shot; the Crease through the pair, or straight, when `shoveOutcome` says the throw ends in a slam; Paper Frog more eagerly at an enemy with its mobility or defence ready; Pleat (its EX below 60 energy) against a shot about to land; Fold Over with the crease on her side of an enemy in reach, eagerly at one who is held or whose mirror place is solid. Every bot walks off the far side of a crease it sees. Other bots do not avoid her gates.

**Open questions**: is a 1.4 s stun out of a fold into a wall too much for one button; should the gates take the orb; should allies' shots through the pair be marked; does Slip need a way not to go to the Crane; the palette.

## R (row moved from the companion table in GAME_DESIGN.md)

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Crane**, flies (a first draft) | Senba | 30 | Flies to a point (max 11 m, 14 m/s) and **hangs there for 5 s: a gate opens under it and a second where Senba stood when she sent it** (rings of r 1.1 m). The pair is a two-way portal with the lab's rules (§2.6) for as long as it hangs; killed or gone, both close. Sent again while out, its own ring moves and hers stays (the pair is shut on the way). No attack. cd 13 s | **Her darts and her Crease fly through the pair**, a body the Crease throws passes it too (the wall beyond the far ring is the slam), and **Slip takes her beside it** |
