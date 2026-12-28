# Jana — Magpie harlequin, skirmisher

> id `feint` · data [`packages/content/src/champions/feint.ts`](../../packages/content/src/champions/feint.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`double`) · tests `packages/sim/src/feint.test.ts`
> · status: first draft: no playtest and no bot batch yet · HP 190

**There are two of her, and you only learn which is real when one of them hits you.** The kit is played on her Double:
to the other team it is her (her model, her name, her health bar), it throws what she throws, and she trades places with
it at will. It is built on the fog of war ([`ARENAS.md`](../ARENAS.md) "Fog of war") and on "every fighter is two". How
a double is held in the sim, and who knows which is real: [ADR 0034](../adr/0034-doubles-are-units.md).

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Quick Feather | Fast feather. The Double throws the same one from where it stands, at her cursor | Wind-up 0.35 s (move ×0.1), 32 m/s, 9 m, r 0.35. 10 dmg (Double 5). cd 0.2 s (a shot every 0.55 s: 17 dmg/s on a dummy alone, ~25 with the Double) |
| RMB | Pincer | Weighted feather that shoves along its flight. The Double's copy shoves along its own flight, so a Double behind the enemy throws them toward her. One shove a target a press | Wind-up 0.65 s (move ×0.3), 38 m/s, 12 m, r 0.4. 16 dmg (Double 8), knockback 3 m. cd 6.5 s |
| Space | Switch | Fades out, *Immaterial*, then trades places with her Double. With none out: a blink that leaves a still image of her (pops on any hit, does not shoot) | Wind-up 0.25 s (move ×0.8), gone for the last 0.2 s. Blink 6 m, image 1 s. cd 6.5 s |
| Q | Fake Out | A stance the other team is not shown; she can neither walk nor use another button in it. The next direct hit pops "her": no damage, no status, no shove. Double out: she was the Double, stands where it stood, and it pops where the hit was. None out: she steps aside under `veil` | Raised in 0.1 s, then 1.2 s, rooted (every counter). Step 3 m; `veil` 2 s (unseen however close, until she uses a button or takes a direct hit). cd 10 s |
| Shift+Q | Double Bluff (EX) | As Fake Out; the one that pops leaves a cloud of feathers that blinds | 25 energy. Cloud r 3 m: `blind` 2 s (they see 4 m) |
| E | Lure | Glinting feather: the enemy walks toward her Double (toward her with none out) and can do nothing else | Wind-up 0.35 s (move ×0.1), 34 m/s, 9 m, r 0.35. 10 dmg, `lure` 1.2 s. cd 10 s |
| R | Double | Companion, HP 1 (any damage pops it). She splits where she stands: she and the copy step apart across her aim, sides drawn by lot, both *Immaterial* through the step. The copy stands turned to her aim and repeats Quick Feather and Pincer | 25 energy, cd 12 s. Step 4 m each side (8 m apart) in 0.2 s; stands 4 s. Repeats at 50% damage, statuses and shoves in full |
| X | Hall of Mirrors | Five of her on a ring round a point. She is moved to the place nearest her cursor when the wind-up ends; the other four are copies that pop on a hit and repeat her LMB and RMB. A place inside something solid is skipped. While it stands, Switch trades with the copy nearest the cursor | 100 energy. Wind-up 0.5 s (move ×0), point up to 9 m, ring r 5 m, 5 places, 4 s. Copies 25% damage, shoves in full. Switch cd 1 s meanwhile |

The Hall reads the cursor twice (the point at the press, her place when the wind-up ends): with one reading there would
be nothing to choose between five places at the same distance.

## How it plays

**The split hides which one is real.** Both step apart from one point, at the same pace and as far (the shorter of the
two clear steps), neither is banked, both are immaterial alike (the copy has her frames, so a shot passing through one
and popping the other gives nothing away), and the "Double!" floats over the point both leave from. The cursor only
turns the line they split along. Her step is an action: no other button meanwhile.

**What the other team sees.** A double is drawn, for the other team, with her model, team ring, name and health bar
(her health, shield and status tag, the glow of whatever she winds up, the swing of whatever she fires); for her own
team it is see-through, as a veiled ally. A popped double shows "pop" and feathers, never a number. Her Fake Out and her
Switch are not presented to the other team at all (no stance bubble, no flash, no sound). A wind-up the double does not
repeat is drawn from her alone: a Lure line from a double that will not shoot would be a telegraph that lies. Bots pick
between her and the doubles they see by lot; a harder bot is no wiser. A Hound, a Ticker and a sentry take a double for
a champion. The edge-of-screen arrow points at the nearest enemy champion or double.

**Rules for a double:**

- **A popped double pays nothing**: no +20 energy for its killer, no energy for the hit, no 15 s wait. Otherwise every
  Double would be a quarter of a bar handed to the enemy; the command's 12 s is the price.
- **It is not a champion for the rules**: it does not hold or contest the dais, takes no shard, is not healed, does not
  count for the round's end.
- **It is an eye of her team**, like any companion, and blocks enemy shots (by popping).
- **Fake Out with several doubles out** (the Hall): she becomes the Double if it is out, else the copy nearest her
  cursor. **Lure with only copies out**: the victim walks toward her.

**Combos.** Double behind the enemy, then Pincer: its feather shoves them toward her (the first feather to arrive
shoves, the other only hits). Lure toward a Double standing by a wall, then Pincer. Switch trades her out of a dive
and leaves the diver on the copy.

**How she is beaten.** Hit both: anything that hurts a double pops it. Ground strikes and blasts pop every double they
reach and pass her Fake Out, as they pass a Counter (burns, zones and slams are not turned either); a directed shove breaks it and lands whole. Press her in the
seconds her Double is down.

## Open

- Is a second line of fire at 50% (LMB ~17 → ~25 dmg/s while both land) too much for a quarter of the bar, or the right
  price for a body that pops on a touch?
- Should a double be solid to enemy bodies, so walking into it does not test it?
- The Switch lost its 20 shield (the Space pass: a shield as an extra on a Space made eight buttons alike). It was
  given as a support's answer to a diver (4 December 2026); is the swap, with Fake Out, answer enough?
- Should the copy draw a fake line for the Lure (a bluff, or a lie the readability rules forbid)?
- Does the Hall lose too many places on a cluttered arena (pushing a copy out beside the crate would be kinder)?
- Is 1.2 s of `lure` toward a Double she can stand behind a wall too strong with Pincer waiting?
- What still gives a double away: online, the host sends the truth to the guest (a modified client reads it); a double
  does not push or get pushed by bodies, and stands still (no strafe, dodge or walk); a lone cast can still be localized by sound,
  damage numbers and heals appear over the real one only; a surface under only one of the two steps (a conveyor)
  carries that one differently; the round's end lifts the fog.
- The palette (white and blue-black) and the `lure` tag's colour are placeholders, not approved
  ([`ART_STYLE.md`](../ART_STYLE.md) untouched).

## Look

A harlequin in a cape of magpie feathers with a hand mirror. Animated model `assets/characters/feint.glb`
([ADR 0040](../adr/0040-tripo-bodies-hand-keyed-clips.md)), made in Tripo from four drawn views in `art-source/characters/feint/`; her
doubles share her public gestures and wind-ups for the other team. Portrait, tile and drawn ability icons. Code
effects in `apps/client/src/game/render/vfx/feint/`: violet light, feathers and panes of mirror light; a double's shot
and wind-up are drawn exactly as hers. Small feathers whirl in to her hand in a vortex through Pincer's wind-up, swaying and turning over; through Lure's, pink hearts drift in round a pink halo; the diamond of a
hit or a pop stands upright in front of whoever is there, never on the floor under them. Over them, BoneGyre enhancers (a hybrid, `docs/VFX_GUIDE.md` §10), each where
the code effect is and to whoever sees it: a quill cut, a thin ring, speed lines and sharp shards on a Quick Feather's
hit; Pincer's crossed cuts and shove front, and its crescent on the floor where it leaves the hand (hers and every
double's); Lure's hook and lines pulling back toward her; a slit of mirror light at both ends of a Switch and at every
figure of her hall; the Double's pane splitting in two at her and at it; glass cracking over every pop; the hall's
ring landing on its 5 m circle (`assets/vfx/feint_hits_fx/`, `feint_skills_fx/`). Her feather flick, mirror split, pop and fade have separate effects. Opponents
hear a repeated volley at the centre of the visible shooters. Still images do not contribute.
Switch, Fake Out and Double Bluff hide their cast bars, model gestures and cancellation feedback
from enemies. The shared counter sounds remain on Fake Out. She has no voice pack.
