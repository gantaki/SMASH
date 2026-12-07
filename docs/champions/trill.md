# Trill — Cricket fiddler, tempo support

> id `trill` · data [`packages/content/src/champions/trill.ts`](../../packages/content/src/champions/trill.ts)
> · tests `packages/sim/src/trill.test.ts` · status: first draft: no playtest and no bot batch yet, HP 175

**His ally's best moment happens twice, and their worst two seconds never happened.**

The kit is played on cooldowns. He speeds his side's (`tempo`: the Fork's hum, Presto), slows the enemy's (`lento`,
inside Fermata), hurries an ally's along with every Note that passes through them, and gives one button back with an
Encore. `tempo` and `lento` are statuses ([MECHANICS.md "Status effects"](../MECHANICS.md#status-effects)) that change
one number, how fast cooldowns run down (`modifies: cooldownRate`), on every button of the champion: the basic attack's
rhythm and the companion command included. Both show as a tag and as motes, like any status.

His damage is low, his one shove is the Fork's pulse, and he has no hard control at all.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Note | Projectile. Through an ally, their running cooldowns on RMB, Space, Q and E jump 0.5 s forward (once a note) and it flies on. Through his standing Fork, it rings it and flies on | Wind-up 0.3 s (move ×0.2), 30 m/s, 11 m, r 0.4 m, 9 dmg, cd 0.25 s (16.4 dmg/s) |
| RMB | Encore | A shot allies catch (`encore`); walls stop it. The first allied champion it reaches gets back the button they used last, of RMB, Space, Q, E still on cooldown. Nothing to give back: its cooldown is 3 s. Caught by his own Fork: his own last button (never the Encore). The first enemy it reaches: 12 dmg + fading slow 30% over 1 s, and its cooldown is 5 s (`onEnemy`) | Wind-up 0.3 s (move ×0.6), 32 m/s, 12 m, r 0.4 m, cd 11 s |
| Space | Flutter | Leap, `immaterial` in the air. Landing within 2 m of an ally, both get `haste` 25% for 1.5 s. No landing damage | Up to 7 m in 0.5 s, cd 7.5 s |
| Q | Allegro | Instant. He and allies within 5 m throw off control and debuffs and get `haste` 30% and `shield` 20 for 2 s | cd 9.5 s |
| Shift+Q | Presto (EX) | Allegro, and everyone it touches also gets `tempo` 30% for 3 s | 25 energy |
| E | Fermata | Dome at a point (`slowDome`). Enemy projectiles inside fly at 35% of their speed; enemy champions inside get `lento` 50%, put on again every 0.5 s for 0.75 s, so stepping out ends it. No damage. Control of shots ([GAME_DESIGN.md "E is control"](../GAME_DESIGN.md#e-is-control)) | Wind-up 0.3 s (move ×0.6), up to 8 m away, r 3.5 m, 3.5 s, cd 10 s |
| R | Fork | Companion, HP 35, thrown to a point (over anything, in under half a second), stands 6 s. Hum, r 4 m: `tempo` 30% on him and his ally inside, put on again every 0.5 s for 0.75 s. Rung by a Note (`throughCompanion: ring`): a pulse, r 3 m, 6 dmg + knockback 2.5 m away from the Fork, at most once per 1.5 s | Max 9 m, 6 s, cd 13 s, 25 energy |
| X | Da Capo | Undo (`rewind`). He and every living ally within 7 m go back to where they stood and the health they had 2 s ago, if it was higher, with their heal cap as it was; control and debuffs fall off them. The dead stay dead | 100 energy, wind-up 0.4 s (move ×0) |

## How it plays

**The Fork is the centre.** Three buttons act on it: the Note rings it, the Encore is caught by it, and its hum is
where he plays from. Its pulse is his kit's one shove and his only way to move an enemy: 2.5 m, a slam into something
hard as any shove ([MECHANICS.md "Knockback and the slam"](../MECHANICS.md#knockback-and-the-slam)). Its warning is its
reach drawn on the ground (it empties when rung and fills again) and the Note's wind-up (`content.test.ts`). The pulse
is a ground strike, like a mine's blast: no parry or bristle turns it.

**Encore.** It gives back the latest button still on cooldown, not strictly the last one pressed: a button that came
back by itself is passed over, so the shot is not wasted on it. "Nothing to give back" is exactly "none of RMB, Space,
Q, E on cooldown". The Fork catches the Encore, standing or still in the air, and it ends there: one Encore, one button.
In a duel there is nobody to give to, so it is his blow, as Battlerite's Ulric turns his heal into one.

**`tempo` and `lento`** change every cooldown of the champion; a Note's jump is only for RMB, Space, Q and E. Fermata
slows every enemy projectile, a companion's shots and an enemy Encore too, but not a rolling companion or a thrown mine
(they are units, not projectiles).

**Flutter** gives nothing in a duel: there is no ally to land beside.

**Da Capo** is an undo, not a heal: a champion with more health now than 2 s ago keeps it (the heal cap too). It
cleanses everything, not only what was put on in those 2 s. In the first 2 s of a round it goes back to the start of
the round. Energy, cooldowns and what is on the field (his Fork, a dome) are not undone; whatever was carrying the
champion (a shove, a leap, a charge) ends. Its wind-up is long enough to be stopped: a stun or a shove stops it and the
bar is kept. The history it reads is kept in match state ([ADR 0032](../adr/0032-history-in-match-state.md)).

**How he is beaten:** kill the Fork (35 HP, +20 energy); dive him while Flutter and Allegro are down (no hard control,
no shield, 16.4 dmg/s); stun or shove Da Capo's wind-up; stand outside the dome and walk round it; do not line up with
the Fork.

## Open

- Is giving back a button next to an ultimate in weight (a Counter, a Stoneskin, a Blink) every 11 s too much in 2v2,
  and should some buttons be exempt?
- Is `lento` 50% on basic attacks too strong against kits that live on their LMB (it halves their rate of fire inside
  the dome)?
- Should the Fork's hum reach his own Encore's cooldown? It does: its 6 s in the hum take 7.8 s off every button he
  is waiting on.
- Does an undo of 100+ health across two champions need a cap?
- The undo's line telegraph shows the enemy where he will stand: fair, or too much?

## Look

His model is made in Tripo from the four views in `art-source/characters/trill/views/` (two arms, what
`tripo_rig.py` rigs; the portrait's four were dropped; the Fork in place of the fiddle, on the owner's call):
`art-source/characters/trill/tripo/trill_tripo.glb`, rigged there with the Mixamo preset, cleaned up by
`tripo_rig.py` (13 k triangles from Tripo's 30 k). The fork Tripo modelled in his left fist is cut away and his Fork,
made on its own (`fork_tripo.glb`, 1 k triangles, its ball flattened to the prongs' depth), is put in its place on a
bone of its own (`Fork`), its colour map in a strip under the body's (one material). The client hides it in his hand
while the Fork stands on the field (`stow` in `characters.ts`). The Fork on the field is the same model, cut from his
by `extract_prop.py` (`assets/characters/trill_fork.glb`) and drawn by `render/Units.ts`: stood on its ball, 1.7 m
tall (half as tall again as in his hand) and 1.4 times as thick across (at its own proportions it read as a wire from
above), the bead of light between its prongs swelling when it can be rung. Thrown, it flies an arc from his hand,
turning once end over end, and lands upright on its ball, as a stake does. The code placeholder (a steel fork on a
round foot) is drawn only while the model is not loaded. His right hand is empty (no fiddle, no bow).

Clips: idle, walk, run and hit are Jana's (`retarget_clips.py --plant` from her build), the Fork stood upright in his
hand in every frame (`key_clips.py` `carry`); every button's clip is keyed by hand (`key_clips.py`). The Note: the
Fork drawn in before his chest as the right hand comes across to it, then thrust out ahead, prongs first, the right
hand flicked out to the side. The Encore: the right hand gathered at the left hip, palm up, then swept out ahead,
palm up, a bow to the audience. Flutter: the knees tucked under him and the arms spread back as wings, landing in a
crouch. Allegro: the Fork flung up overhead, the right arm wide, the back arched. Fermata: both arms rise ahead, then
come down level at the point, the right palm flat. The Fork: the left arm whipped over and out, already empty. Da
Capo: the arms raised high and wide, then swept down and back into a deep bow. The strikes are in `characters.ts`.

He has a portrait, a tile and painted ability icons; no Spine or code effects, sounds (he borrows other champions')
or voice of his own. Palette: [`ART_STYLE.md` §3](../ART_STYLE.md).
