# ADR 0021: The seventh button returns, and E is control

Status: accepted and built on 1 December 2026. Amends decision 4 of [ADR 0012](0012-solid-arena-six-buttons.md) (six slots, companion on E, ultimate on R).

## Context

ADR 0012 cut the ability on E from every kit, for a good reason stated at the time: in most kits it did a job another button already did (two delayed blasts on Pyra, two shoves on Lune, a second poke on Grakk and Gochu). The slot's role was "strike or area skill", which is no role at all.

Two days with six buttons showed the cost:

- **Two kits pay energy for every shove.** Grakk's only shove is an EX (Felling Axe), Gochu's are his companion and an EX (Crab Ambush). In the bot batch of 30 November 2026 neither made slams (0.0–0.2 a round in their pairings), and Gochu lost to everyone.
- **Control was thin.** Outside the ultimates and the companions, the roster's hard control was the slam, Counter's punish and Phalena's Lullaby. A game about position needs buttons that decide where the enemy stands.
- **The reference has seven.** Battlerite, which this game follows on purpose, gives every champion seven buttons, and its E is control in 24 of 28 kits ([`docs/BATTLERITE_REFERENCE.md`](../BATTLERITE_REFERENCE.md)).

The owner asked for the E skills back, with the slot meaning control.

## Decisions

1. **Seven slots.** `AbilitySlot` gets `e` back, between `q` and `companion`.
2. **Keys: LMB, RMB, Space, Q, E = control, R = companion, X = ultimate**, as before 29 November 2026. The middle mouse button stays the companion's. `KEY_SLOTS` and `KEY_LABELS` change together.
3. **E is control.** Its job is to hold, move or shut down the enemy: a stun, a root, a silence, a petrify, a fear, a knockback or pull, a debuff, an area that leaves a status. It is not a second poke, a second escape or a second defence, and its shape is not the shape of the kit's RMB, Space or Q. The rules (how long control may last, how it is announced, what breaks it) are in `GAME_DESIGN.md` §3, "E is control"; they come from what keeps Battlerite's control fair (`BATTLERITE_REFERENCE.md` §4).
4. **The cut abilities are not restored by default.** Each kit gets the control it lacks. An old E comes back only where it was never a duplicate: Grakk's Shield Bash (he has no free shove), and Cairn's Shatter, reworked into the Fault Line (his one reach, now a furrow that bodies cannot cross and a shove to its sides). Ring of Fire, Surge, Spicy Crab and Back Drop were duplicates and are replaced: Firewall, Adrift (inside a rework of Lune's kit), Pinch Toss, Quill Rain. Clementine and Phalena, built for six buttons, get an E of their own: Wire Net, Eyespots. The drafts, with starting values, are in `GAME_DESIGN.md` §3.
5. **An EX that was built to bring back a cut E is designed again** when that E's control is back on the kit Grakk's Felling Axe becomes the Hooked Axe (a pull), Gochu's Crab Ambush becomes the Pepper Ambush (a blind): with Shield Bash and Pinch Toss back, a shove in the EX would be a second one.
6. **New statuses only where the kit needs them**, each a row in `statuses.ts` with a tag of its own: the E skills need two, both for Lune's rework: `light` (lighter, so moved further) and `adrift` (cannot walk, moved further), under one cap (`rules.displacement`). The others use the table as it is. Her moon marks (`mark`, `OnHit.mark`) are removed with their mechanism; her Flight and Gravity Well stay as kinds without a champion.

## Consequences

- Every kit again has a free way to move or hold an enemy, Grakk and Gochu included; the exception `content.test.ts` names for Grakk can go.
- The design guide's "six buttons, and no two that do the same job" becomes "seven buttons, and no two that do the same job"; the job of each is now named, which is what the old E lacked.
- Work per kit: an ability (some with a new kind or status), its bot rule, a telegraph, an icon, Spine effects, a scenario test. The painted icons and Spine animations of the cut abilities are still on disk (ADR 0012, Consequences). Ability kinds deleted in ADR 0012 that a new E may need (`line`, `swap`, `trap`) are in git.
- The menu panel and the HUD dock get a seventh slot. The game is still meant to be picked up from a link in fifteen seconds: the seventh button has the most readable role of all (it does something to the enemy), so it is learned last and missed least.
- Balance will be unverified again, as after ADR 0012. A bot batch is worth running when the kits are in, at the owner's call.
