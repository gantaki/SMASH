# Senba — Origami sorceress, control of space (ranged)

> id `fold` · data [`packages/content/src/champions/fold.ts`](../../packages/content/src/champions/fold.ts)
> · tests `packages/sim/src/fold.test.ts` · status: first draft: no playtest and no bot batch yet, HP 185

**The shortest way is the one she folds: your shot comes out behind you, and the wall you were thrown at is suddenly
close.**

The kit is played on her **fold**: the pair of gates her Crane opens, two-way, for everyone and everything on the
ground and for every shot. It is the lab's portal pair ("Mechanics lab" in [ARENAS.md](../ARENAS.md)) made something a
champion owns for a time, held in match state ([ADR 0035](../adr/0035-gate-pairs-in-match-state.md)) and run through
the same rules. She is weak to whoever kills the Crane, follows her through her gates, or stands on her at
arm's length after Pleat has opened. She has 185 health.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Paper Dart | Projectile. Through a gate it flies on from the other ring; its range keeps counting | Wind-up 0.25 s (move ×0.1), 30 m/s, 11 m, r 0.4 m, 10 dmg, cd 0.4 s |
| RMB | Crease | A wide wave that shoves along its flight (a wall slam as any shove). Through a gate both the wave and whoever it threw pass and fly on | Wind-up 0.7 s (move ×0.3), 40 m/s, 13 m, r 0.6 m, 18 dmg + knockback 3.5 m, cd 6.5 s |
| Space | Slip | Blink, *Immaterial* from the press, through the wind-up, and 0.3 s after she arrives (starting another ability ends that at once). With the Crane out within 14 m she folds to it instead, landing beside its gate on the cursor's side | Wind-up 0.3 s (move ×0.8), up to 7 m, cd 7.5 s; frames 0.3 s + 0.3 s |
| Q | Pleat | Gravity well: a fold in the air in front of her swallows enemy shots that enter it. With the Crane's gates open it is a gate of hers (`throughGate`): each shot goes on out of the gate under the Crane at once, flying the way it flew, as hers, with the range it had left. As it opens, a single weak shove around Senba pushes enemies within 2.5 m away 1.5 m. No damage, shield or ongoing melee protection | Instant, 2 m ahead, r 2 m, 2 s; cd 9.5 s |
| Shift+Q | Return to Sender (EX) | The same, and when it closes the shots it swallowed fly back out the way they came, as hers, with a fresh range from where each went in. A fan comes back as single shots | 25 energy |
| E | Paper Frog | Delayed ground area: long control that breaks, out of a circle to walk out of (rules 2 and 3 of the control budget, "E is control" in [GAME_DESIGN.md](../GAME_DESIGN.md)). No damage. `frog`: no abilities, no attack, 30% slower (steady, gone with the frog); champions only; what a shield absorbs counts toward the damage that breaks it | Wind-up 0.3 s (move ×0.6), up to 9 m, r 2.2 m, delay 0.9 s; `frog` 2 s, slow 0.3, +25% damage taken through the hit that breaks it at 20 dmg; cd 10 s |
| R | Crane | Companion, flies (30 HP). Senba and the Crane arrive together at the far gate instantly. The near gate stays where she cast R. Killed or gone, both close. No attack | 25 energy, cd 13 s; up to 11 m; hangs 5 s; rings r 1.1 m |
| X | Fold Over | A crease across her aim, then its far side shaded. Every enemy champion within reach beyond the line is put at its mirror image across it. A mirror place inside something hard: the nearest free place and a slam on top (+10 dmg, +0.7 s stun); inside wood: a bump (+5 dmg, the fading slow, no stun). The orb is struck and folded over the same way. Allies and companions are not touched | 100 energy, wind-up 0.4 s (move ×0); through a point up to 6 m away, 14 m long, 6 m deep; delay 0.8 s; 30 dmg + `stun` 1 s |

## How it plays

**The gate rules** (the lab's; `fold.test.ts` holds each):

- **What passes**: every unit on the ground, of both teams (champions and walking companions; a body that is shoved,
  pulled or carried; a dash, a charge, a roll or a scurry, which go on from the other ring), crates, and the
  projectiles of both teams. It comes out of the other ring with the same offset from its middle and the same
  velocity. A shot that went through keeps its shooter on the far side of the pair: what it drags back to him (a
  hook's pull) or reels him in to (a line) is drawn into the ring the shot came through, comes out of the other and
  goes on to him (or it), stopping as short as it would in the open, for an ally's or an enemy's shot alike. If the
  pair closes on the way, the pull ends at the ring (`crossKit.test.ts`).
- **What does not**: a leap and a flight pass over, as do flying companions (the Crane itself); the orb slides over;
  sight does not go through; ground strikes and zones stay where they are.
- **A thing has to leave the ring before a gate takes it again.** What stands in a ring as the pair opens (Senba at the far gate) is not taken until it has stepped out.
- **A ring is never laid inside something solid**: it is set at the nearest place where its whole radius is clear, and
  the two rings of a pair never overlap.
- **The pair opens immediately** and closes when the Crane leaves, is killed or is sent on. Open rings are drawn in the team colour with a thread between them,
  and both flash when something goes in.

**The links**: her darts and her Crease fly through the pair, so a dart comes out behind the enemy and a body the
Crease throws passes the gate too: the wall beyond the far ring is the slam. Slip takes her beside the Crane. A Fold
Over is a second way to put a wall close: a mirror place inside stone is 1.6 s of stun.

Rules worth knowing: Slip always goes to the Crane while it is within 14 m (the cursor only chooses the side of the
ring). Its frames run from the press (nothing stops the wind-up) to 0.3 s after she arrives, 0.6 s in all, past the
rule's half second by the owner's call; a press in those last 0.3 s brings her back at once. Fold Over catches nobody in the air and hurts but does not move an unstoppable champion; what the body was set
beside takes no damage. Sent again while out, the Crane's own ring moves and hers stays, with a fresh 5 s; in a match
the 13 s cooldown outlasts the 5 s hang, so only the range's free cooldowns reach that rule.

**How she is beaten**: kill the Crane (30 HP) and both gates close; follow her through her gates; stand on her at arm's
length, where the Pleat does nothing; read the shaded side of a Fold Over and walk off it.

## Open

- Is a 1.6 s stun out of a fold into a wall too much for one button?
- Should the gates take the orb?
- Should allies' shots through the pair be marked? A shot leaving a gate has no wind-up of its own: is the flash
  warning enough?
- Does Slip need a way not to go to the Crane?
- The Pleat through the gates pays off when the Crane hangs behind the shooter (their own shot in the back). Is that
  set-up readable, and does the EX (keeps and returns, gates or not) still earn its quarter of the bar beside it?
- Slip's 0.6 s of frames from the press: is a reactive dodge of anything on a 7.5 s cooldown too safe?
- Sending the Crane again cannot happen in a match: a longer hang, or drop the rule?
- The colour of `frog` was assigned to be told apart, not approved; her own colours are placeholders.

## Look

Portrait and select tile in `assets/art/portraits/fold.webp` and `assets/art/tiles/fold.webp`; painted ability icons
in `assets/art/abilities/`. The model is made in Tripo from her four views in `art-source/characters/fold/views/cloth/` (a first set, a
faceted paper robe, came out of Tripo as loose separate polygons with its faces spent on the clasps): the origami is
left to her head alone (a crane's head of about a dozen large planes), below it a soft peach kimono jacket to
mid-thigh with fold lines printed on it, a charcoal obi, slim charcoal trousers, cream cloth shoes, smooth paper hands
(a set kept all paper, in solid volumes of card, was drawn beside it and not used). The printed cranes were mostly
lost; the fold lines stayed. Raw export `art-source/characters/fold/tripo/fold_tripo.glb` (Mixamo preset, 20.6 k
triangles), rigged and collapsed to 14 k by `tripo_rig.py` (`tripo/rig.glb`; the wide sleeves ride the arms), unpacked
build `art-source/characters/fold/build/fold.glb`. Walk and run are Jana's, retargeted with the feet planted; the rest
is keyed by hand (`key_clips.py`): an upright idle with the arms down and a slow breath, a flinch thrown back with the
arms jerked out, the Paper Dart thrown overhand from beside her ear while the left hand points, the Crease's two palms
driven out ahead and apart from before her chest, Slip folding her up (arms crossed, sunk) at the blink and opening her
out where she lands, the Pleat's palms thrown up before her, the Paper Frog lobbed underhand, the Crane lifted in
cupped hands and sent up with the right arm, and the Fold Over's arms raised high and brought down over the front in a
deep bow. The strikes are in `characters.ts`. The code placeholder (`buildFold` in `Units.ts`) stays as the fallback
while the model loads.
The view's plain telegraphs stay under her effects: the gates' rings, the frog's circle, the fold's shaded far side.
A champion under `frog` is drawn as a large green paper frog that hops, slowed, where he goes (`Frog.ts`, through the module's
`presence`; `statusLooks.ts` lists it as drawn by hand). Her paper sounds separate folding, tearing,
intake, the Crane exit and the EX return. The Crane is folded from two paper drawings with separate wing pivots
(`render/kit/CompanionModels.ts`). On opening, the gate splits along a standing crease. The scraps fold inward
as it shuts. The exit light follows one outgoing shot, while returned shots fan out from the last pleat.
She has no voice pack.

Effects (`apps/client/src/game/render/vfx/fold/`, code, ADR 0022): paper lit as an object (her peach front, a cream
back), with light only where paper is creased or struck, never her own glow; no diamonds or glints (Jana's), no round
notes or rings (Trill's). Every button has its approved take (previews: `tools/vfx-preview/kits/fold.js` and
`fold_kit.js`):

- Paper Dart «Дротик» (`fold_dart`, `Dart.ts`): a dart folded in her hand during the wind-up, a thin crease of light
  behind it in flight, shut as it goes into a gate and opened out of the other with a seam of light at both rings; on
  an enemy crumpled, a flash, a paper cut and scraps torn off; on a wall stuck by the nose, then dropped; out of range
  a glide to the floor.
- Crease A «Лист» (`fold_crease`, `Crease.ts`): a sheet opening between her palms; in flight it stands across the way
  folded into a shallow V, its crease lit, the floor creased behind it; on a body it wraps round it and is torn off (a
  slam after it lights a crease on the wall); out of range it falls flat.
- Pleat B «Веер» (`fold_pleat`, `Pleat.ts`): a pleated paper fan over the fold, tipped toward the enemy, its ribs lit;
  a shot folded in runs down its pleat in light. Return to Sender snaps it shut, and what it swallowed flies back as
  her darts.
- Slip «Стая журавликов» (`fold_slip`, `Slip.ts`): through the wind-up she comes apart from the head down into sixteen
  paper cranes swirling round her; at the blink they stream to the spot in two curving arms, circle it and fold back
  into her from the feet up.
- Paper Frog A «Лягушка» (`fold_frog`, `Frog.ts`): a frog folded in her hand hops to the circle in three hops, sits in
  its middle as it glows green and leaps when it closes; whoever it turns is folded down into a large green paper frog
  with a flash and torn green paper, hops after where he goes, and unfolds flat when the frog ends.
- The Crane's gates, B «Обруч» (`Hoops.ts`): over each ring a hoop as tall as the ring is wide, the two turned toward
  each other; twelve darts nose to tail running round it, small motes of light running the same way, a slow swirl of
  her colours inside; what passes lights both hoops.
- Fold Over C «Гармошка», lit (`fold_over`, `FoldOver.ts`): a column of light and eight circling darts on her through
  the wind-up, the crease drawn out with a dart riding each end; a pleated page over the far side, its ridges and rim
  lit, sparks off the crease; it turns over with a blade of light on its edge, carrying who it takes out of sight for
  the turn; the landing a big flash, a wave of light over the near side, a burst of darts and a storm of scraps; the
  page lies on the near side and fades out over 0.8 s.
