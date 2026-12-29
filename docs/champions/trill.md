# Trill — Cricket fiddler, tempo support

> id `trill` · data [`packages/content/src/champions/trill.ts`](../../packages/content/src/champions/trill.ts)
> · tests `packages/sim/src/trill.test.ts` · status: second draft, rebuilt as a Battlerite support: no playtest and no
> bot batch yet, HP 175

**He hurries his side along and puts time on the enemy's buttons.**

A quick support built on tempo. His side gets `haste` (his leap, his shield), `tempo` (his heal, the Fork's hum) and
time off its cooldowns (a Note on a friend); the other side gets `lento` and time on its cooldowns (a Note, Tacet,
Ritardando). One heal, Aria, a chord that strikes one side and jumps to the other; one shield, Allegro, that the cursor puts on a friend. As every
support ([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals"), he is an ally of his own:
what he gives allies he gives himself. `tempo` and `lento` are statuses that change how fast every cooldown of the
champion runs down ([MECHANICS.md "Status effects"](../MECHANICS.md#status-effects)). `haste` is always 25% for 1.5 s.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Note | Projectile. An enemy: 11 dmg, and its running cooldowns on RMB, Space, Q and E are 0.25 s longer (`delaysCooldowns`; ready buttons stay ready). It stops on the first ally it reaches (`stopsOnAlly`) and takes 0.25 s off theirs, no damage. Through his standing Fork, it rings it. **Every one that lands in a row adds a tone** to his tune (`melody`: "The tune" below) | Wind-up 0.4 s (move ×0.1), 30 m/s, 11 m, r 0.4 m, cd 0.3 s. Tune: 3 tones, 3 s to land the next |
| RMB | Aria | Projectile, a chord to the first champion it meets, either side, then a jump (`jump`) to one of the other side within 6 m of it. Off an enemy (14 dmg + `lento` 30% for 1.5 s) to the most hurt allied champion, him included: 12 health + `tempo` 30% for 1.5 s. Stopped on an ally (`stopsOnAlly`: the heal and tempo), on to the nearest enemy champion: the blow and lento. Nobody within 6 m: no jump. **Plays the tune and spends it** (`chord`): each tone held adds 2 to its damage and to its heal, 20 and 18 with all three | Wind-up 0.5 s (move ×0.3), 38 m/s, 11 m, r 0.45 m, cd 5 s |
| Shift+RMB or F | Arpeggio (EX) | The chord goes on jumping (`jump.chain`): three landings at most, each jump weaker, between enemies and allies. To a champion of the other side first, one not struck yet before one it has struck; with none within 6 m, to the orb or an enemy's R, then to one more of the same side, each once. The jump is 0.2 s of flight over everything; an enemy out of reach when it arrives (a leap, a blink) is missed and it ends; a friend in the air is helped all the same, as by any help of his side. `lento` and `tempo` as Aria's at every landing. The tones add 2 to every landing | 25 energy. 16 / 12 / 8 dmg, 14 / 10 / 6 health by landing. The rest as Aria |
| Space | Flutter | Leap, *Airborne*. Landing: `haste` 25% for 1.5 s for him always, and for allies within 3 m. Landing within 2 m of his Fork rings it (`ringsCompanion`) | Up to 7 m in 0.5 s, cd 6 s |
| Shift+Space (not F) | Sforzando (EX) | Flutter, but first a blow where he takes off (`takeoff`): enemies within 3 m take 8 dmg and a 4 m knockback (a slam into something hard). The diver on him is thrown off and he is gone | Wind-up 0.1 s (move ×0.7), 25 energy |
| Q | Allegro | Instant, no aim: on the ally nearest the cursor within 8 m, or on him (`target`). Removes control and debuffs, then `haste` 25% for 1.5 s and `shield` 20 for 2 s | cd 9.5 s |
| E | Tacet | Shot. 8 dmg, `slow` 40% for 2 s and `lento` 50% for 3 s. Soft control: legs and buttons, no hold | Wind-up 0.35 s (move ×0.2), 34 m/s, 10 m, r 0.4 m, cd 9 s |
| R | Fork | Companion, HP 35, thrown to a point, stands 6 s. Hum, r 4 m: `tempo` 30% on him and allies inside. Rung by a Note or a Flutter landing: a pulse, r 3 m, 8 dmg + knockback 3 m away from the Fork, at most once per 1.5 s | Max 9 m, 6 s, cd 13 s, 25 energy |
| X | Ritardando | A broad wave through enemies (`pierce`, no loss). 20 dmg, `lento` 100% for 3 s (their cooldowns stop, all but the basic attack's), fading `slow` 60% over 2 s | 100 energy, wind-up 0.6 s (move ×0), 20 m/s, 13 m, r 2 m (4 m wide) |

## The tune

Notes that land in a row are a tune, and Aria plays it as a chord. It ties the two buttons he presses most.

- **A hit is a hit on anybody**: an enemy, an enemy's R, the orb, or a friend it takes time off. A **miss** is a note that
  lands on nobody: the end of its range, a wall, a crate, a raised shield. It ends the whole tune.
- **Ringing the Fork is neither**: a note that rang it and hit nobody adds nothing and ends nothing.
- **3 s without a hit** end it too; that time stands still through the wind-up of Aria and Arpeggio.
- **Three tones count.** Three notes take about 2 s and Aria comes back in 5, so a broken tune can be played again before
  it is ready: a miss costs aim, not the chord.
- **Everyone sees the tones** as three eighth notes over his health bar, ivory when the chord is full, and he sees them
  on LMB and RMB as well. A full chord is worth stepping out of.
- **It is heard.** The shot is a dull pluck; the tone is where it lands: do, mi, sol, then on round the same chord. A
  tune that breaks is a palm on the strings. Aria is one low voice and one more for each tone it plays; Arpeggio plays
  them one a landing, coming down as it weakens. One key throughout (A major): `audio/tune.ts` says which tone, and
  `tools/sfx/melody.py` makes them.
- **The delay stays 0.25 s a note.** It does not grow with the tune: at 0.4 s, a note landed every 0.7 s would all but
  stop the enemy's cooldowns, and that is the ultimate's.

## How it plays

**The heal is a chord.** Aria is Battlerite's Blood Kunai on a support: one shot that strikes one side and jumps to the
other. At the enemy his friend is fighting, it hits them and heals the friend (or him, if he is the one hurt and close);
at a friend with an enemy on them, it heals the friend and hits the enemy. 12 health every 5 s, and the blow on top. A
friend far from every enemy, or an enemy far from every friend, gets only half of it.

**The shield is not.** Allegro goes on whoever the cursor is nearest, himself included, the moment it is pressed. It
also breaks control: a friend held by a stun or a root walks out of it.

**Tempo both ways.** Every Note is a choice: at the enemy, a blow and a quarter second on their buttons; at a friend,
a quarter second off theirs, and the note ends there. Tacet and Ritardando are the heavier versions: half and all of the
enemy's cooldown clock for three seconds.

**The Fork is where he plays from.** Its hum is tempo for his side; rung by a Note or by landing beside it, its pulse is
his kit's shove. Its warning is its reach drawn on the ground, the Note's wind-up and the leap's arc.

**Shoves.** The Fork's pulse (3 m) and Sforzando (4 m) are both strong: a slam into a wall. Sforzando's comes as he
leaves, so it answers a dive instead of starting one.

**How he is beaten:** kill the Fork (35 HP); dive him while Flutter, Sforzando's energy and Allegro are down; keep away
from his friend, so Aria has no one to jump to; step aside from Ritardando's wind-up.

## The shelf

His first kit is kept, not deleted, in `packages/sim/src/testKinds.ts` at its old numbers, and its tests still run on
it (`lend`): the Encore (a shot an ally catches to get its last button back), the Fermata dome (enemy shots slowed,
`lento` inside), the Da Capo rewind (an undo of two seconds for his side), the Note that flew on through friends, and the
round Allegro with Presto (a purge for his whole side, with tempo). Any of them can go to a future champion or come back.

## Open

- Is 0.25 s a note readable, on either side, or only felt in sum?
- Does a miss ending the whole tune sting too much? The lever: it takes one tone instead of all.
- Arpeggio alone against an enemy comes back to them (22 + 14 damage and 16 health with a full tune, against Aria's 20
  and 18): is a quarter of the bar the right price, and does it drown Sforzando?
- Is a 3 s cooldown freeze on a piercing ultimate too much in 2v2, where it can catch both?
- Aria, Tacet and Ritardando borrow the old icons (Encore, Fermata, Da Capo): icons of their own are owed.
- Aria flies as the Note (`trill_note`) and its jump is not drawn: «Хор» (`Aria.ts`) and its clip were made for the
  circle it was, and a chord's own effect and clip are owed.
- Sforzando's wind-up is 0.1 s, its shove announced by the leap itself: is a 4 m shove that quick fair to the diver?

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
hand flicked out to the side. Aria: both arms rise ahead, then come down level at the point, the right palm flat.
Flutter: the knees tucked under him and the arms spread back as wings, landing in a crouch; Sforzando winds up to the
tuck first. Allegro: the Fork flung up overhead, the right arm wide, the back arched. Tacet: the conductor's cut-off,
the right hand thrust out at the aim, fingers up, palm square to it. The Fork: the left arm whipped over and out,
already empty. Ritardando: the arms raised high and wide, then thrown out ahead, palms pushing, as the wave goes. The
strikes are in `characters.ts`.

He has a portrait, a tile and painted icons for Note, Flutter, Allegro and the Fork (Aria, Tacet and Ritardando borrow
placeholders). The procedural bank gives Note three takes. A rising interval marks an ally and a falling
interval marks a champion hit. The Fork rings on landing and on its pulse. He has no voice of his own. Palette
[`ART_STYLE.md` §3](../ART_STYLE.md).

**Effects.** The owner approved his effect language and palette from the Note's preview (take A, «Восьмая»,
`tools/vfx-preview/kits/trill.js`); the rest of his kit is built in it, one take a button chosen by the owner
(`tools/vfx-preview/kits/trill_kit.js`): Aria «Хор», Flutter and Sforzando «Крылья», Allegro «Пассаж», Tacet «Пауза»,
the Fork «Гул», Ritardando «Поток нот» with the conductor's wind-up. All are in the game (`render/vfx/trill/`, one
module a button; codes `trill_note`, `trill_aria`, `trill_flutter`, `trill_allegro`, `trill_tacet`, `trill_fork`,
`trill_ritardando`).

- *Each button.* Aria: a ring of beads round his hand; the circle closes in from 3.4 m to its edge as five notes come
  down into it; the burst is a column of light with rings rising up it. Flutter: two pairs of wings of light beating as
  one, lines of light off them; landing, haste on him and his friends, no rings on the floor; Sforzando: the wings snap
  open over an accent (›), and as he leaves three wavy rings run out to 3.3 m in 0.26 s. Allegro: a run of five notes
  to the friend, the weight thrown off in slate shards, haste; the shield is a cage of the stave (five rings and three
  turning circles) in place of the plain bubble. Tacet: a rest, the sound shut off (a ring closing into the chest),
  six notes hanging still and dropping. The Fork: the bead glows, a ring of tempo goes out on every beat of its hum;
  rung, a soft shock and a crown of notes; it shakes for the 1.5 s before it can be rung again. Ritardando: the
  conductor's stave spins in round him while the score unrolls ahead (where the wave goes); the wave plays it, a river
  of notes; each enemy gets lento's column and ten notes hanging still.
- *Haste* is its own lime (`#c6f36b`, drawn solid round a deeper green so it reads on the pale floor): two rings at the
  hips, one on the floor, a band rushing up the legs. *The shield* is ivory and lilac.

- *Music played fast.* A note is a drawn note (an eighth, or two beamed), glossy black-violet chitin lit with rosin
  along its inner edge; the stave (five lines) opens behind what he throws; where it strikes stone, a soft ring of
  sound (no stave printed); rings of sound, thin cores in a soft glow, transparent; a small burst of magic where something strikes (sparks streaking out, a spray of motes, a few that
  hang). His shapes are round and rhythmic, never Jana's diamonds and glints.
- *His colours.* Violet `#9b5cff` with deep `#4a22a8`, lilac `#d9c4ff`, warm ivory `#fff6ea` as the hot tone and for
  flashes and hot cores; no yellow sparks or rosin specks (the owner's call: they read as yellow sparks). His violet is
  warm where Jana's is cold.
- *Time in the statuses' colours.* What he does to a body's cooldowns is drawn in the colour of the status that does
  the same: time put on (an enemy) in `lento`'s `#5c7a99`, time taken off (a friend) in `tempo`'s `#b06bff`
  (`statuses.ts`), whether a Note moves the clock or the status is put on. Time on a body's buttons is a band of the stave
  sliding along it, down an enemy (weighed down) and up a friend (hurried along), with motes sinking or rising, and
  notes in the same colour. These parts are in normal blend: additive light of a pale status colour burns to white on
  the arena's floor.
- *Nothing on the floor under a body*, and nothing ends at once: every note, spark and ring fades out softly over the
  last part of its life.
- *Cost.* Every part of a kind and palette is one instanced draw (all his signs share one 1792×256 atlas); bands,
  rings on the floor and on walls, staves, columns, shells, wings, waves and trails are pooled and made once, and every
  one is shown in the warm-up; particles go to the shared cloud at a rate per second. Nothing is made per hit, so
  nothing compiles mid-fight (`docs/PERFORMANCE.md`; `tools/perf/cast_programs.cjs Trill` reports 0 on every button).
