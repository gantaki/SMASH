# Atrax — Spider-masked assassin (melee)

> id `latch` · data [`packages/content/src/champions/latch.ts`](../../packages/content/src/champions/latch.ts)
> · tests `packages/sim/src/latch.test.ts` · status: simulated duels, human review pending, HP 190

**Everyone throws the enemy at a wall; he drives his own.** The kit is played on walls and on landings.

1. **Any landing of his makes his next strike the heavy one** (POWER until used): from a Pounce, off a perch, out of
   the pull of his line to an enemy, out of a Backflip. A plain strike is weak. The one landing that does not is the
   Pounce's second leap: it is the way out, and an escape that left him armed would pay him for running.
2. **A wall, for him, is something tall**: what `OBSTACLES` marks `tall` (stone, concrete, a pillar, a raised wall, a
   hedge, his stake) and the arena wall. That is what his line perches him on (shots go through a hedge, his line
   catches in it) and what he leaps off. What is low is no wall to him: a crate, a wood barrier, a bumper, a spiked
   wall, a furrow, a companion lying as cover.
3. **He moves nobody** (`NO_SHOVE` in `content.test.ts`): his stake is the wall others throw into, and he throws
   himself.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Fang | Melee cone: quick slashes, one hook and then the other. Empowered by a landing: a wind-up of its own (`empoweredCastTime`), both hooks and a heal for each enemy champion hit (and off the orb). A miss spends the charge too | Wind-up 0.15 s (move ×0.85), 2.9 m, ±45°, 8 dmg, cd 0.25 s. Empowered: wind-up 0.3 s, 16 dmg, heals 8 |
| RMB | Dragline | Line that reels him in (`tether`); sticks to the first thing it meets. Something tall: he is pulled to it and **perches**. An enemy: he is pulled to them, a landing. Something low: it takes no hold | Wind-up 0.4 s (move ×0.4), 40 m/s, 10 m, r 0.3 m; pull 0.24 s; perch up to 1.5 s; on an enemy 12 dmg, stops 1.2 m short, cd 5 s |
| Space | Pounce | Leap with a second press, *Immaterial* in the air. The second leap lands on nobody and does not arm the Fang. **Off a wall** (from a perch, or beside something tall and aimed away from it): further, and the landing stuns. **Onto a stake**: a landing point near it comes down on its top and perches there | Up to 6 m in 0.4 s; landing r 1.8 m: 10 dmg + fading `slow` 50% 0.8 s. Second press within 2 s: up to 5 m. Off a wall: +3 m, `stun` 0.7 s (wall within 1.2 m). Onto a stake within 1 m: perch 1.5 s. cd 8 s from the first leap |
| Shift+Space | Wallrunner (EX) | Both leaps count as off a wall wherever he is: each reaches further and lands with the blow. Only the first arms the Fang | 25 energy; 9 m then 8 m; each 10 dmg + steady 50% `slow` for 1 s, no stun even off a wall |
| Q | Backflip | `counter` stance. He cannot walk in it, but his other buttons work and leave it up. The next direct hit is negated and he vaults over the attacker to land behind it: a landing. Nothing is done to the attacker. Ground strikes are not turned | Raised in 0.1 s, then 0.8 s, rooted (every counter); lands 2 m behind, 0.5 s in the air; attacker past 13 m: a 3 m hop toward his aim; cd 11 s |
| E | Silk Spray | Cone. Control by the slow alone, telegraphed by its cone ("E is control" in [GAME_DESIGN.md](../GAME_DESIGN.md)) | Wind-up 0.3 s (move ×0.5), 8 m, ±25°, 8 dmg + fading `slow` 80% 2 s, cd 9 s |
| R | Grapple Stake | Companion command (a thing, not a creature). An iron stake thrown in an arc over anything, a ring on the floor where it lands, then driven into the floor: a post 0.8 m across, about 2 m tall. One at a time; a second throw pulls the first out. An ordinary row of `OBSTACLES` (`stake`: hard, breaks, tall, top; [ADR 0049](../adr/0049-a-grapple-stake.md)) | 25 energy, cd 12 s; up to 9 m at 18 m/s; 30 HP in flight; the post 5 s, 50 HP |
| X | Frenzy | Buff that prices itself (status `frenzy`). He runs faster and every Fang is empowered, but **no other button of his works**, the stake included. He sees every enemy champion (and double) wherever it is, through fog, grass or a veil; he alone, not his side. Control still lands on him | 100 energy, no wind-up, 3 s, +20% speed; 0.35 s wind-up per Fang, 5 heavy strikes for 80 dmg if uninterrupted |

## How it plays

**The stake** stops bodies and shots and cuts sight, either side's, as any tall wall does; shots that hit it chip its
50 HP. A body thrown into it is slammed (a stun, whoever threw them); a light shove only stops on it ("Knockback and
the slam" in [MECHANICS.md](../MECHANICS.md)). It is a wall for him: his Dragline perches him on it, a Pounce from
beside it is off a wall, and a Pounce aimed within 1 m of it comes down on its top. Broken or gone while he sits on it,
he drops (a landing).

**The perch.** He sits **on top** of what he perches on: on a wall's ridge, nearest to where he came up, on a post's
top, at its drawn height (on the arena wall, which has no top, beside it). Up there he cannot walk; shoves, pulls and
drags do not take hold, and zones and ground strikes do not reach him. Shots and melee blows do, from either side: a
shot headed for him is not stopped by the wall under him, at any angle, while one aimed beside him is, and so is
an ally's shot lined up through him. **He is above
the walls**: he sees over every one within his reach (19 m), and his side with him, and every enemy within its reach
sees him over them too. He leaps off it any way, over the wall to its far side as well; his own line flies over the
wall under him. He comes down (LMB, the time running out, hard control) to the spot beside it he came up from.
Every other button works up there (the Spray or a stake from the wall; a struck Backflip vaults off it), and
LMB lets go instead of striking. He comes down when the 1.5 s run out, when he lets go (LMB) or leaps (each a landing),
when what he sits on goes, and when hard control takes hold: anything that forbids both his buttons and his strike (a
stun, a sleep, a fear, a lure, a frog) knocks him down beside the wall, and **that fall is no landing**. A root, a
ground, a silence or a disarm alone does not knock him off. Damage does not end the perch.

**Combos the kit is built around**: Dragline to a wall near them, Pounce off it (9 m, a stun, then the heavy strike);
a stake in the open for the same, or a Pounce straight onto it and off again; a stake behind them for an ally's shove;
Silk Spray, then the leap; Backflip a blow and strike from behind; Frenzy once their escapes are spent.

Rules worth knowing: a leap aimed into a wall does not bounce off it; "within 1.2 m of a wall" is the room between his
body and the wall, not the distance from his centre; only the first leap of a plain Pounce can be off a wall; the
stake is one post, not a fence, so a shove into it has to be aimed. A Frenzy refuses his other buttons, and a refused
press does not spend a jinx (`crossKit.test.ts`). In a Frenzy, a stun takes the strike away too, and the frenzy runs on
through it.

**How he is beaten**: away from walls he has a 6 m leap, a weak strike and a slow; a stake shows where he means to
fight, and 50 HP of shots break it; a stun knocks him off a perch with nothing to show for it; an arena of crates and
barriers has fewer walls than it looks; a ground strike goes through the Backflip, and a directed shove breaks it; the heavy strike is announced 0.3 s;
a Frenzy into an escape kept back is 100 energy for 3 s of a man with no leap who cannot see a zone, a mine or a
telegraph under his feet.

## Open

- Can a perch of 1.5 s be read and answered (a tag, the model on the wall's top and a ring on the floor for now)?
- Is Wallrunner (two long leaps with a slow for a quarter of the bar) too much reach for an assassin?
- Does a 0.7 s stun on a Space with no wind-up break "hard control on telegraphed buttons" (it is earned by a wall,
  and the perch announces it)?
- Is a Frenzy that stops nothing (a stun still lands) worth 100 energy against a kite, or does it want a little damage
  reduction, or the leap kept?
- Is a hard stake that slams too generous a gift to an ally's shove, and too much cover for him (it stops shots)?
- A kit with no shove of its own: the owner's call to confirm ("Character design guide" in
  [GAME_DESIGN.md](../GAME_DESIGN.md)).
- The colours of `perch` (`#a98b5d`) and `frenzy` (`#c8322f`) were assigned to be told apart, not approved.

## Look

Portrait and select tile in `assets/art/portraits/latch.webp` and `assets/art/tiles/latch.webp`; painted ability
icons in `assets/art/abilities/`. His model (`assets/characters/latch.glb`, December 2026) is a Tripo body made after
the portrait (`tripo_rig.py`, [ADR 0040](../adr/0040-tripo-bodies-hand-keyed-clips.md)): a wiry man in a hood and mantle of tawny fur
with soot-black bands, a bone mask with a jumping spider's eyes, bone hooks on his forearms. Idle, walk, run and
flinch are carried over from Grakk's build; every button's clip is keyed by hand (`key_clips.py`): the quick Fang
alternates the hands (`fang_r`, `fang_l`), the heavy one (`fang_heavy`) raises both arms crossed, then tears them down
and apart; the Backflip holds a guard and vaults in a tucked somersault; on a perch he crouches on the wall's top
(`perch`, in place of the idle). The placeholder built in code (`buildLatch` in `render/Units.ts`) is drawn while the
model loads. The stake is iron with spider eyes engraved on its top (a mark, not a face). In a Frenzy his own screen
goes red-black but for a dim 2 m round him and smoking wall contours within 8.5 m; the hunted burn red wherever they
are; no telegraph is shown (`render/FrenzySight.ts`). Code effects of his own in silk (`render/vfx/latch/`): the
Fang is the owner's pick from the preview, take A (6 December 2026), except that the heavy strike's X is burnt over each
enemy it hits, facing the camera and over everything, Frenzy's haze included, instead of cut into the floor; the rest are code placeholders, to be made again
in BoneGyre. Line tension, perch and touchdown have separate sounds. The heavy Fang has a distinct accent.
Backflip keeps the shared counter cues. The guard comes up in 0.10 s and the vault takes 0.50 s.
During Frenzy he crouches when stationary. No voice pack yet.
