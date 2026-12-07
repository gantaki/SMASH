# Trill — Cricket fiddler, tempo support

> id `trill` · data [`packages/content/src/champions/trill.ts`](../../packages/content/src/champions/trill.ts)
> · tests `packages/sim/src/trill.test.ts` · status: second draft, rebuilt as a Battlerite support: no playtest and no
> bot batch yet, HP 175

**He hurries his side along and puts time on the enemy's buttons.**

A quick support built on tempo. His side gets `haste` (his leap, his shield), `tempo` (his heal, the Fork's hum) and
time off its cooldowns (a Note on a friend); the other side gets `lento` and time on its cooldowns (a Note, Tacet,
Ritardando). One heal, Aria, that has to be landed; one shield, Allegro, that the cursor puts on a friend. As every
support ([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals"), he is an ally of his own:
what he gives allies he gives himself. `tempo` and `lento` are statuses that change how fast every cooldown of the
champion runs down ([MECHANICS.md "Status effects"](../MECHANICS.md#status-effects)). `haste` is always 25% for 1.5 s.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Note | Projectile. An enemy: 10 dmg, and its running cooldowns on RMB, Space, Q and E are 0.25 s longer (`delaysCooldowns`; ready buttons stay ready). It stops on the first ally it reaches (`stopsOnAlly`) and takes 0.25 s off theirs, no damage. Through his standing Fork, it rings it | Wind-up 0.3 s (move ×0.1), 30 m/s, 11 m, r 0.4 m, cd 0.25 s |
| RMB | Aria | Circle at a point, on **2 charges** (`uses`), a charge back every 6 s. Allies inside, him included: 12 health and `tempo` 50% for 1.5 s. Enemies inside: 8 dmg and `lento` 50% for 1.5 s | Wind-up 0.3 s (move ×0.6), up to 9 m, r 2 m, bursts 0.35 s after |
| Space | Flutter | Leap, `immaterial` in the air. Landing: `haste` 25% for 1.5 s for him always, and for allies within 2 m. Landing within 2 m of his Fork rings it (`ringsCompanion`) | Up to 7 m in 0.5 s, cd 6 s |
| Shift+Space | Sforzando (EX) | Flutter, but first a blow where he takes off (`takeoff`): enemies within 2.5 m take 8 dmg and a 3 m knockback (a slam into something hard). The diver on him is thrown off and he is gone | Wind-up 0.2 s (move ×0.5), 25 energy |
| Q | Allegro | Instant, no aim: on the ally nearest the cursor within 8 m, or on him (`target`). Removes control and debuffs, then `haste` 25% for 1.5 s and `shield` 20 for 2 s | cd 9.5 s |
| E | Tacet | Shot. 8 dmg, `slow` 40% for 2 s and `lento` 50% for 3 s. Soft control: legs and buttons, no hold | Wind-up 0.35 s (move ×0.2), 34 m/s, 10 m, r 0.4 m, cd 9 s |
| R | Fork | Companion, HP 35, thrown to a point, stands 6 s. Hum, r 4 m: `tempo` 30% on him and allies inside. Rung by a Note or a Flutter landing: a pulse, r 3 m, 8 dmg + knockback 3 m away from the Fork, at most once per 1.5 s | Max 9 m, 6 s, cd 13 s, 25 energy |
| X | Ritardando | A broad wave through enemies (`pierce`, no loss). 20 dmg, `lento` 100% for 3 s (their cooldowns stop), fading `slow` 30% over 2 s | 100 energy, wind-up 0.4 s (move ×0), 24 m/s, 12 m, r 1.5 m (3 m wide) |

## How it plays

**The heal is aimed.** Aria is Battlerite's support heal: a small circle on charges, put where a friend will stand, or
under his own feet. Both charges are 24 health, inside the heal cap's 40. Its circle also hurts and slows the buttons
of an enemy inside, so a fight in one spot is a good Aria either way.

**The shield is not.** Allegro goes on whoever the cursor is nearest, himself included, the moment it is pressed. It
also breaks control: a friend held by a stun or a root walks out of it.

**Tempo both ways.** Every Note is a choice: at the enemy, a blow and a quarter second on their buttons; at a friend,
a quarter second off theirs, and the note ends there. Tacet and Ritardando are the heavier versions: half and all of the
enemy's cooldown clock for three seconds.

**The Fork is where he plays from.** Its hum is tempo for his side; rung by a Note or by landing beside it, its pulse is
his kit's shove. Its warning is its reach drawn on the ground, the Note's wind-up and the leap's arc.

**Shoves.** The Fork's pulse (3 m) and Sforzando (3 m) are both strong: a slam into a wall. Sforzando's comes as he
leaves, so it answers a dive instead of starting one.

**How he is beaten:** kill the Fork (35 HP); dive him while Flutter, Sforzando's energy and Allegro are down; walk out
of Aria's circle; step aside from Ritardando's wind-up.

## The shelf

His first kit is kept, not deleted, in `packages/sim/src/testKinds.ts` at its old numbers, and its tests still run on
it (`lend`): the Encore (a shot an ally catches to get its last button back), the Fermata dome (enemy shots slowed,
`lento` inside), the Da Capo rewind (an undo of two seconds for his side), the Note that flew on through friends, and the
round Allegro with Presto (a purge for his whole side, with tempo). Any of them can go to a future champion or come back.

## Open

- Is 0.25 s a note readable, on either side, or only felt in sum?
- Is a 3 s cooldown freeze on a piercing ultimate too much in 2v2, where it can catch both?
- Aria, Tacet and Ritardando borrow the old icons (Encore, Fermata, Da Capo): icons of their own are owed.
- Sforzando has a 0.2 s wind-up so its shove is announced: is it still quick enough to answer a dive?

## Look

No model of his own yet: a placeholder built in code (`render/Units.ts`), a violet cricket upright with long antennae,
wing cases, jumping legs and a fiddle with its bow. The Fork is a steel tuning fork on a foot with a bead of light that
swells when it can be rung. His model has two arms (what `tripo_rig.py` rigs; the portrait's four
were dropped) and the Fork in place of the fiddle, on the owner's call: four views in
`art-source/characters/trill/views/` show it in his left hand, held by the stem with the prongs up, his right hand
empty (no fiddle, no bow); `views/fork/` is the Fork alone in the same four views. Both are made in Tripo and saved
raw, not yet cleaned up, keyed or in the game: `art-source/characters/trill/tripo/trill_tripo.glb` (rigged there with
the Mixamo preset, 65 bones with fingers, 30 k triangles, over the budget: for `tris`) and `fork_tripo.glb` (the
Fork alone, unrigged, 1 k triangles; its ball came out flattened to the prongs' depth). The body's fork is fused to
his left hand, its right prong thinner: it is to be cut (`cut`) and the separate Fork put on a helper bone in that
hand, hidden while the Fork is on the field, and the companion drawn as the same model. He has a
portrait, a tile and painted icons for Note, Flutter, Allegro and the Fork (Aria, Tacet and Ritardando borrow
placeholders); no Spine or code effects, sounds
(he borrows other champions') or voice of his own. Palette: [`ART_STYLE.md` §3](../ART_STYLE.md).
