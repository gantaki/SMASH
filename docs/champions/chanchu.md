# Chanchu — Toad swallower, support

> id `gulp` · data [`packages/content/src/champions/gulp.ts`](../../packages/content/src/champions/gulp.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`tadpole`) · tests `packages/sim/src/gulp.test.ts`
> · status: first draft: no playtest and no bot batch yet · HP 210

**Swallows what comes at his friend (a shot, a crate, the friend himself) and decides where it comes out.** A
protector: his damage is low, his one shove and his one escape are the same button, and everything he saves somebody
with has to be aimed. As every support ([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support
heals") he heals, and is an ally of his own: the Tongue heals him off an enemy and the ally it swallows, and what is
left of the Tadpole's bubble heals its host, himself included.

The kit is played on his **mouth** ([`MECHANICS.md`](../MECHANICS.md) "Ability kinds", "A mouth, and being inside";
[ADR 0031](../adr/0031-inside-another-unit.md)):

1. It holds one thing at a time, and everyone sees what: the cheeks puff and a token over his head shows the thing.
2. While it is full, LMB is Spit Out and the Tongue and Open Wide cannot be used. Full of a Big Gulp, only Space, E
   and R work (and X again lets everything out).
3. What runs out of time is dropped in front of him: an ally after 1.5 s, a crate or the orb after 4 s; the Tadpole, after 4 s, rides him.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Spitball | Projectile; spit sticks: a short fading slow (the one basic attack with a slow, the owner's call) | Wind-up 0.3 s (move ×0.1), 26 m/s, 10 m, r 0.65 (half again any other basic shot, and slower: a big glob, easy to land in the open, the first to catch on a corner). 10 dmg, `slow` 40% fading over 0.3 s. cd 0.45 s (a shot every 0.75 s: 13.3 dmg/s) |
| LMB, mouth full | Spit Out | Spits what he holds along the aim (caught shots are not spat with it: they leave by themselves as Open Wide shuts). A crate is thrown; the orb rolls off and rams the first enemy in its way; an ally lands ahead with a shield; the Tadpole flies on as a shot | Wind-up 0.5 s (move ×0), cd 0.35 s. Crate 14 m/s. Orb 12 m/s, about 10 m, 10 dmg and knockback 3 m (`rules.orbPush`). Ally 5 m in 0.4 s, no blow on landing, `shield` 15 for 2 s. Tadpole 16 m/s, 9 m, r 0.4 |
| RMB | Tongue | To the cursor. The first enemy on the way is dragged toward him (never past him; something solid on the way is a slam) and he heals. The orb takes the hit and heals him too, and is swallowed instead of dragged. A crate, his Tadpole, or an ally within reach of its tip is swallowed | Wind-up 0.6 s (move ×0.3), up to 12 m, 40 m/s, r 0.4. 16 dmg, drag 4 m, heals him 12. Ally within 1.2 m of the tip, healed 15 at once (`tongue.allyHeal`). cd 6 s |
| Space | Belly Flop | Leap, *Airborne*, mouth full or not (full of a Big Gulp too: everyone inside comes along). The landing shoves every enemy away from where he lands. Shoves crates | Up to 7 m in 0.55 s. Landing r 2.4 m: 10 dmg, knockback 3 m. cd 8 s |
| Shift+Space | Hitchhiker (EX) | As Belly Flop, 1 m further. Every ally within 2 m as he takes off rides along in his mouth (none if it is full) and is set down beside him; he and they land with a shield. A dive for two | 25 energy. Up to 8 m. Hitch r 2 m. `shield` 20 for 2 s, his whether he carried anybody or not |
| Q | Open Wide | Mouth open toward the aim for its whole time. Every enemy shot into the arc is swallowed; as it shuts they are all spat back along the aim at once (a fan 10° apart), each his own with its whole range. Shut early by a stun or a silence, they are lost. A direct blow that is not a shot or a ground strike, from inside the arc, is negated and its dealer rooted | 1 s, move ×0.7, ±60°, reach 2 m. `root` 0.8 s. cd 9.5 s. No EX |
| E | Bog | Delayed circle that opens into a bog. Enemies standing in it are slowed and cannot blink, leap or dash. One who stays in it a second on end sinks: rooted (`ZoneSpec.sink`) | Wind-up 0.3 s (move ×0.6), up to 8 m, r 3 m, opens after 0.5 s, lasts 3.5 s. 0 dmg; `slow` 30% and `ground`, put on every 0.5 s for 0.75 s; after 1 s on end `root` 0.8 s, once a bog. cd 10 s |
| R | Tadpole | Companion, flies, HP 30. Drifts to the champion of his side nearest the cursor, himself included, and rides on it in a bubble: what would hurt the host hurts the Tadpole (statuses and shoves still land on the host). Burst, it is dead like any companion | 25 energy, cd 13 s. Up to 10 m, 12 m/s, rides 4 s; when its time is up, half of what is left of its health heals the host, uncapped (`leftoverHeal` 0.5: up to 15). Spat at an enemy: `bubble` 1.8 s with a shield of its health left, at most 20 |
| X | Big Gulp | Everything in the cone is inside him: every champion, friend and foe, every crate and barrel, the orb. He swells, cannot be stopped, walks slower; Space, E and R still work, LMB, RMB and Q do not. Enemies inside take damage, allies heal. X again or the time up: everything is spat out ahead, each its own way at random inside the cone: enemies thrown (slam), allies land at a point of the cone with a shield, crates and barrels fly, the orb is set down. Enough damage taken, or his death, lets everything out with nothing more | 100 energy. Wind-up 0.5 s (move ×0), cone 4.5 m, ±45°, up to 2 s. Radius ×1.4, move ×0.85. Enemies 7 dmg every 0.5 s; release 10 dmg, knockback 5 m. Allies `regen` 10/s; land 2.25–4.5 m out in 0.4 s, `shield` 20 for 2 s. Crates 14 m/s. Coughed up at 40 damage |

## How it plays

- **Dive for two.** Hitchhiker (Shift+Space) takes the friends standing next to him along in his mouth and drops them
  beside him where he lands, everyone with a 20 shield: the way a melee ally gets into a fight with him. Alone, it is a
  Belly Flop a metre longer that lands shielded.
- **Save the friend with the Tongue.** A badly hurt ally with an enemy on them: Tongue them in (15 health at once),
  Belly Flop away, spit them out on the far side with a shield. An ally held in the mouth leaves early with their own mobility key.
- **Turn a shot.** Open Wide stays open its whole second and catches everything shot into the arc, a whole volley
  included; as it shuts, it all goes back along his aim at once, a fan if there are several, each shot with its whole
  range again. The aim at that moment is what counts: he can turn while it is open, and send the Tadpole, but press nothing else. A stun or a silence shuts it early
  and the shots are lost. It has a reach (2 m from his centre, about a body's width in front of his own), so "a shot
  entering the arc" has a size.
- **A melee blow** is any direct blow that is not a projectile and not a ground strike: a cone, a charge, a roll, a
  companion's bite, a blast around its caster. Its dealer is rooted where it stands.
- **The drag is a tug, not a pull**: never past him, and something solid on the way is a slam.
- **Spit Out winds up longer than a Spitball** (0.5 s, standing still): what comes out can be a petrify.
- **The Tadpole.** It rides an ally and its bubble takes all damage in the host's place, burns and zones included; a
  parry on the host does not answer a blow the bubble took. The Tongue takes it off its host into his mouth (riding him:
  aim the Tongue at his own feet). Spat at an enemy champion, its bubble closes on them (a petrify), and it is spent
  without the penalty of a death; spat past an ally, it rides that ally for the time it had left. Spat at nothing (a
  miss, a wall, an enemy companion) it is spent. Left in the mouth for 4 s, it rides him. Its ride time does not run
  while it is in the mouth.
- **The host is nearest the cursor, himself included**, so he can keep the Tadpole with an ally near.
- **A guard nobody broke is health.** The Tadpole's ride run to its end gives half of what is left of its bubble back
  to the host as health (untouched: 15); burst or taken off early, nothing. Against him, either break the bubble or let
  it heal.
- **What the Tadpole has to do with the rest.** It is the one thing of his he can put on a friend from afar, and the
  mouth is how he moves it: the Tongue licks it off a host into his mouth (aimed at his own feet when it rides him),
  Spit Out sends it on, to petrify an enemy in its bubble or to ride the friend it passes. Everything else of his
  happens next to him; the Tadpole is the part that reaches.
- **Bog** opens half a second after the cast: a diver has that long to be somewhere else, and one caught in it cannot
  blink out. It sucks in: a slow that grows into a root (after Battlerite's Chill and Freeze), for whoever stays a
  second on end, so walking straight out (about 0.65 s from its middle at the slowed pace) is the answer, and standing
  to fight in it is what is punished. The root holds them still for the Big Gulp's cone. Once a bog, so it never
  roots the same enemy twice. It was a second `slow` and `ground` beside Rosmar's Tangle; the sink makes it his own.
- **Big Gulp.** With something in the mouth, it drops it first (a crate dropped in the cone goes back in with the
  rest). It takes enemies as a shove does: not one that no control stops, nor one floating or in the air. With nothing
  in the cone the bar is spent on nothing. The regen inside heals on the status's own clock: the first tick comes 0.5 s
  after it is put on, so 2 s inside give about 15 health, and the heal cap holds it back. Coughed up (40 damage or his
  death): nobody is thrown and allies get no shield.
- **Where it all comes out.** At random, but spread: the cone is cut into one slice for each thing inside, dealt out in
  a random order, and each comes out at random within its own slice, so two never leave his lips on top of each other.
  The draw is the match's own (seeded), the same on every replay. Spit early to aim it at all: a wall in front makes a
  slam likely whatever slice an enemy gets.
- **Full, he still plays.** A Belly Flop carries everyone inside along (land it by a wall, then spit), a Bog laid
  ahead holds whoever he is about to throw, and the Tadpole can be sent. He cannot attack, Tongue or open his mouth.
- **A lit barrel ticks inside him.** It goes on burning at its usual rate (a freshly lit one has 2 s, as long as the
  Gulp). Spat out in time, it flies on lit at whoever is in front; left
  too long, it blows up in his belly: everything comes out where he stands, coughed up, and the blast (15 dmg,
  knockback 4 m) hits him and all of them. An unlit barrel inside is safe: nothing reaches it.
- **The orb in his mouth** is not dead: it keeps its health and does not come back at the centre while he holds it.
- **A swallower that is swallowed** lets go of what it held where it stands.
- **The Tongue swallows the orb.** It hits it like any shot (16, and he heals) and, if that did not break it, takes it
  into his mouth for up to 4 s: out of everyone's reach, with the health it has left. So he can carry it away from a
  team that has nearly broken it, or spit it at them. It costs him his basic attack and his Open Wide meanwhile. A
  stun does not make him drop it; his death does.
- **What the other team sees** of the mouth is everything his own team sees.

How he is beaten: wait out Open Wide (it no longer ends on the first shot, so baiting it costs him a second, not you
a shot), or stun him while it is open and the shots are lost; ground strikes are not caught by it; burst the Tadpole
before it shields; 40 damage in 2 s coughs a Big Gulp up; light a barrel he is about to swallow; once Belly Flop is
spent he has no escape.

## Open

- Whether 4 s of the orb in his mouth is too long a theft (the lever: a hold of its own, as an ally has). Not played yet.
- Whether the Big Gulp's spit should be aimed rather than random (it is the owner's call that it is random; the
  slices keep it from being a mess).
- Whether a Tongue should take a lit barrel too (it does not: the 4 s hold would always blow it inside).
- What a swallowed champion's side sees: inside, it is no eye for the fog, so a duellist in a Big Gulp has no eye left
  and sees the whole arena for those 2 s.
- Whether enemies should read the mouth's content at all.
- A counter to Big Gulp other than damage (40 in 2 s is a lot to ask of one enemy).
- Whether Spit Out should keep the Spitball's 0.35 s cooldown.
- The Bog's sink: is 1 s on end too short to read (no mark counts it down yet), or 0.8 s of root on top of `ground` too
  much for an E with a 3 m circle?
- Whether Open Wide's auto-spit is too strong against volley kits (Phalena, Tala) now that it takes every shot.
- His palette (`#4d7dff`, a placeholder) and the `bubble` colour; his design (two concepts wait in
  `art-source/characters/gulp/`).

## Look

A toad. Portrait, tile and drawn ability icons (Spit Out has its own). Animated model `assets/characters/gulp.glb`
([ADR 0008](../adr/0008-animated-champion-models.md); how it is built: [`MODELS.md`](../MODELS.md)), made from the four
views in `art-source/characters/gulp/views/` in Tripo (Mixamo rig) and cleaned up by `tools/blender/tripo_rig.py`:
14 k triangles, a 1024 colour map, 66 bones with the fingers. The rig adds a `Throat` bone under the jaw: the pouch
swells while his mouth holds something (`THROAT_PUFF` in `Units.ts`). It adds a `Jaw` too, hinged at the mouth's
corners: Tripo sculpted only the mouth's line, so what is below the line rides the jaw, and a dark red strip laid along
the line opens as it drops. The mouth opens wide (`MODEL_JAW_OPEN`) while the maw is open and while something goes in
or out (Spitball, Spit Out, the Tongue, Big Gulp), and the head tips back (`MODEL_HEAD_TOSS`), or the camera above
would see only the top lip. There is no inside: no tongue, no throat, a flat colour; close up it is a painted mouth,
from the game's camera an open one (except under the Tongue, whose lunge brings the head down over it). A Big Gulp
still swells the whole body. Every clip is keyed by hand (`tools/blender/key_clips.py`): a waddle for
the walk, short wide steps with the body rocking over each planted foot, and a bounding one for the run, both feet off
the floor between steps; a slow breathing idle, the flinch,
a spit thrown from the chest (Spitball, Spit Out), the tongue lashed out with a lunge of the head, a crouch and spring
for Belly Flop, a wide-armed stance held while the maw is open, a stamp for the Bog, a beckon for the Tadpole, and the
lunge and shut of a Big Gulp. His back lost most of the black blotches in Tripo: plain cobalt with faint smudges.
Where the thumb was cut free of the belly a few tiny holes show up close. The throat expands with stored
shots and the jaw opens on release. Belly Flop compresses the body briefly at touchdown with normal motion.
The mouth has separate sounds for a shot, a champion, a passenger and a crate. A spray, an ejection,
a drop and a cough each have their own release. A passenger leaving voluntarily is silent. No voice pack yet.

Effects in code (`apps/client/src/game/render/vfx/gulp/`, approved in `tools/vfx-preview/kits/gulp.js` and
`gulp_kit.js`): everything he does is his spit, a translucent cobalt jelly lit as a body with small bubbles caught in
it, that strings, sticks to a body and slides down; his tongue is pink flesh. The Spitball is bluer and
thicker than the rest of his spit, close to his own cobalt, so it reads in flight on the pale floor. Nothing lies on the floor where a body
lands: a landing throws up a crown of jelly whose drops are gone at the floor (only the Spitball's drips and splashes
leave small blots that dry). The shields he gives are round shells of his jelly, marbled, dented where a hit lands,
melting at their end. Big Gulp is a huge writhing tongue that coils round everyone in the cone. The Bog is his jelly
over pale mud, its edge irregular, no outline. The Tadpole keeps its look (a toy tadpole in a flat bubble).
