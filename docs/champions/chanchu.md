# Chanchu — Toad swallower, support

> id `gulp` · data [`packages/content/src/champions/gulp.ts`](../../packages/content/src/champions/gulp.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`tadpole`) · tests `packages/sim/src/gulp.test.ts`
> · status: first draft: no playtest and no bot batch yet · HP 215

**Swallows what comes at his friend (a shot, a crate, the friend himself) and decides where it comes out.** A
protector: his damage is low, his one shove and his one escape are the same button, and everything he saves somebody
with has to be aimed. As every support ([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support
heals") he heals, and is an ally of his own: the Tongue heals him off an enemy and the ally it swallows, and what is
left of the Tadpole's bubble heals its host, himself included.

The kit is played on his **mouth** ([`MECHANICS.md`](../MECHANICS.md) "Ability kinds", "A mouth, and being inside";
[ADR 0031](../adr/0031-inside-another-unit.md)):

1. It holds one thing at a time, and everyone sees what: the cheeks puff and a token over his head shows the thing.
2. While it is full, LMB is Spit Out and the Tongue and Open Wide cannot be used.
3. What runs out of time is dropped in front of him: an ally after 1.5 s, anything else after 4 s.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Spitball | Projectile | Wind-up 0.3 s (move ×0.1), 30 m/s, 10 m, r 0.4. 10 dmg. cd 0.35 s (a shot every 0.65 s: 15.4 dmg/s) |
| LMB, mouth full | Spit Out | Spits what he holds along the aim. A shot flies on as his own (several: a fan); a crate is thrown; an ally lands ahead with a shield; the Tadpole flies on as a shot | Wind-up 0.5 s (move ×0), cd 0.35 s. Fan 10° apart. Crate 14 m/s. Ally 5 m in 0.4 s, no blow on landing, `shield` 15 for 2 s. Tadpole 16 m/s, 9 m, r 0.4 |
| RMB | Tongue | To the cursor. The first enemy on the way is dragged toward him (never past him; something solid on the way is a slam) and he heals. A crate, his Tadpole, or an ally within reach of its tip is swallowed | Wind-up 0.45 s (move ×0.35), up to 9 m, 36 m/s, r 0.4. 12 dmg, drag 3 m, heals him 12. Ally within 1.2 m of the tip, healed 15 at once (`tongue.allyHeal`). cd 6 s |
| Space | Belly Flop | Leap, *Immaterial* in the air, mouth full or not. The landing shoves every enemy away from where he lands. Shoves crates | Up to 7 m in 0.55 s. Landing r 2.4 m: 10 dmg, knockback 3 m. cd 8 s |
| Q | Open Wide | Mouth open toward the aim. The first enemy shot into the arc is swallowed (to spit back), which ends the stance. A direct blow that is not a shot or a ground strike, from inside the arc, is negated and its dealer rooted | 0.8 s, move ×0.7, ±60°, reach 2 m. `root` 0.8 s. cd 9.5 s |
| Shift+Q | Wide Open (EX) | As Open Wide, and every enemy shot into the arc is swallowed, all spat back together as a fan | 25 energy. 1.2 s |
| E | Bog | Delayed circle that opens into a bog. Enemies standing in it are slowed and cannot blink, leap or dash | Wind-up 0.3 s (move ×0.6), up to 8 m, r 3 m, opens after 0.5 s, lasts 3.5 s. 0 dmg; `slow` 30% and `ground`, put on every 0.5 s for 0.75 s. cd 10 s |
| R | Tadpole | Companion, flies, HP 35. Drifts to the champion of his side nearest the cursor, himself included, and rides on it in a bubble: what would hurt the host hurts the Tadpole (statuses and shoves still land on the host). Burst, it is dead like any companion | 25 energy, cd 13 s. Up to 10 m, 12 m/s, rides 5 s; when its time is up, what is left of its health heals the host, at most 15 (`leftoverHeal`). Spat at an enemy: `bubble` 1.8 s with a shield of its health left, at most 20 |
| X | Big Gulp | Every champion in the cone, friend and foe, is inside him. He swells, cannot be stopped, walks slower, cannot cast. Enemies inside take damage, allies heal. X again or the time up: enemies thrown along the aim (slam), allies set down beside him with a shield. Enough damage taken, or his death, lets everyone out with nothing more | 100 energy. Wind-up 0.5 s (move ×0), cone 4 m, ±45°, up to 2 s. Radius ×1.4, move ×0.85. Enemies 7 dmg every 0.5 s; release 10 dmg, knockback 5 m. Allies `regen` 10/s; `shield` 20 for 2 s. Coughed up at 40 damage |

## How it plays

- **Save the friend with the Tongue.** A badly hurt ally with an enemy on them: Tongue them in (15 health at once),
  Belly Flop away, spit them out on the far side with a shield. An ally held in the mouth leaves early with their own mobility key.
- **Turn a shot.** Open Wide catches the first shot into the arc and ends at once, so he can spit it back as his own.
  Wide Open holds longer and catches a volley, spat back as a fan. Open Wide has a reach (2 m from his centre, about a
  body's width in front of his own), so "a shot entering the arc" has a size.
- **A melee blow** is any direct blow that is not a projectile and not a ground strike: a cone, a charge, a roll, a
  companion's bite, a blast around its caster. Its dealer is rooted where it stands.
- **The drag is a tug, not a pull**: never past him, and something solid on the way is a slam.
- **Spit Out winds up longer than a Spitball** (0.5 s, standing still): what comes out can be a slam, a stolen ultimate
  or a petrify.
- **The Tadpole.** It rides an ally and its bubble takes all damage in the host's place, burns and zones included; a
  parry on the host does not answer a blow the bubble took. The Tongue takes it off its host into his mouth (riding him:
  aim the Tongue at his own feet). Spat at an enemy champion, its bubble closes on them (a petrify), and it is spent
  without the penalty of a death; spat past an ally, it rides that ally for the time it had left. Spat at nothing (a
  miss, a wall, an enemy companion) it is spent. Left in the mouth for 4 s, it rides him. Its ride time does not run
  while it is in the mouth.
- **The host is nearest the cursor, himself included**, so he can keep the Tadpole with an ally near.
- **A guard nobody broke is health.** The Tadpole's ride run to its end gives what is left of its bubble back to the
  host as health, at most 15; burst or taken off early, nothing. Against him, either break the bubble or let it heal.
- **Bog** opens half a second after the cast: a diver has that long to be somewhere else, and one caught in it cannot
  blink out.
- **Big Gulp.** With something in the mouth, it drops it first. It takes enemies as a shove does: not one that no
  control stops, nor one floating or in the air. With nobody in the cone the bar is spent on nothing. The regen inside
  heals on the status's own clock: the first tick comes 0.5 s after it is put on, so 2 s inside give about 15 health,
  and the heal cap holds it back. Coughed up (40 damage or his death): nobody is thrown and allies get no shield.
- **A swallower that is swallowed** lets go of what it held where it stands.
- **The orb cannot be swallowed.** The Tongue hits it like any shot and tugs it.
- **What the other team sees** of the mouth is everything his own team sees.

How he is beaten: bait Open Wide with a cheap shot, then send the real one; ground strikes are not caught by it; burst
the Tadpole before it shields; 40 damage in 2 s coughs a Big Gulp up; once Belly Flop is spent he has no escape.

## Open

- The orb in the mouth.
- What a swallowed champion's side sees: inside, it is no eye for the fog, so a duellist in a Big Gulp has no eye left
  and sees the whole arena for those 2 s.
- Whether enemies should read the mouth's content at all.
- A counter to Big Gulp other than damage (40 in 2 s is a lot to ask of one enemy).
- Whether Spit Out should keep the Spitball's 0.35 s cooldown.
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
Where the thumb was cut free of the belly a few tiny holes show up close. No code or Spine effects of his own, shared
sounds, no voice.
