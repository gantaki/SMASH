# Muran — Glassblower, support

> id `muran` · data [`packages/content/src/champions/muran.ts`](../../packages/content/src/champions/muran.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`cloche`) · sim
> [`glass.ts`](../../packages/sim/src/glass.ts) · tests `packages/sim/src/muran.test.ts` ·
> [ADR 0068](../adr/0068-glass-stops-shots-alone.md) · status: first draft to try the kit: a code placeholder for a
> model, line icons, borrowed sounds, no playtest and no bot batch yet · HP 180

**Nothing is shot in, everything is shot out: to reach his side, walk in.** He decides where shots can go, and so where
a fight is at arm's length. Read from Battlerite's Pearl (her Bubble Barrier, her shots through it, her Ocean
Sphere) and Overwatch's Winston (a dome that stops shots and is walked into). As every support
([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals") he is an ally of his own: what he gives
allies he gives himself.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Glass Shard | Projectile. Flying through his own glass (the Cloche or the Glasshouse), out or in, it is boosted once (`throughGlass`) | Wind-up 0.35 s (move ×0.1), 30 m/s, 11 m, r 0.4, 10 dmg, cd 0.35 s (14 dmg/s). Through glass +3 dmg, +3 m |
| RMB | Flask | Lobbed to a point, lies there, seen by both sides. The first hurt ally (or he) to touch it drinks it. His own shot breaks it: a burst that heals his side and hurts enemies. An enemy who steps on it spills it | Wind-up 0.4 s (move ×0.6), up to 9 m, lands in 0.2 s, lies 6 s, two at most, touched within 0.9 m. Drunk: 16 health. Broken: 10 health to each and 12 dmg within 3 m. cd 5.5 s |
| Space | Glint | Blink, *Immaterial*. Landing under his standing Cloche gives half of its cooldown back (`intoGlass`) | Wind-up 0.2 s (move ×0.8), up to 7 m, cd 7.5 s (3.75 s) |
| Q | Tempered Glass | A shield at once on the ally nearest the cursor or on him. Broken by damage (not run out), it shatters (`StatusSpec.shatter`) round whoever wore it | 8 m. `shield` 22 for 2.5 s; 8 dmg within 2.5 m. cd 9.5 s |
| Shift+Q | Glassware (EX) | The same on himself and every ally round him | 25 energy. r 6 m, `shield` 26 for 3 s |
| E | Exhale | A cone that shoves. If it touches his Cloche (from under it, always), every enemy inside takes the same, thrown from its middle (`blowsGlass`), once each | Wind-up 0.35 s (move ×0.3), 4.5 m, ±35°, 8 dmg, knockback 3.5 m. cd 9 s |
| R | Cloche | A glass dome over a point. Enemy shots from outside end on it and wear it down; everything else passes, his side's shots too. Its body is the knob in the middle | 25 energy, cd 14 s. Up to 9 m, r 3.5 m, 5 s, 60 HP |
| X | Glasshouse | A great dome nothing breaks. His side under it is guarded. Its time up, it bursts past its own edge | 100 energy, wind-up 0.5 s (move ×0). Up to 6 m, r 5.5 m, 4 s, `guard` 30%. Burst r 7 m: 25 dmg, knockback 4.5 m |

## How it plays

- **Set the edge, not the middle.** A dome whose edge stands between the friend and the shooter does its work; the rest of it
  is room for the enemy to walk into.
- **60 health is about four seconds of one shooter** (14–15 damage a second), a little less than it stands; two break it
  in two. It eats one heavy shot for anybody.
- **The one who walks in is the one to hit.** Exhale empties the dome from either side of the glass, and it is a strong shove:
  a wall within 3.5 m of where they stand is a slam.
- **Two ways to use a flask.** Under a friend who needs it, 16 health and no aim; beside an enemy, two metres off so they do not
  step on it, 12 damage and 10 health for everyone near. In a duel it is his heavy hit and his heal at once.
- **In and out.** Glint into the dome is back in under four seconds: the way home after stepping out for a flask.

**How he is beaten:** walk in while Exhale is down; strike the ground under the dome (area strikes pass the glass); break the
knob from inside; step on the flasks; fight away from the dome, which cannot move.

## Open

- Is the dome read at once as "my shots end there"? What says it: the team-coloured edge, the flash and the ring of glass.
- Every ranged kit is stopped by it, and they top every bot table (`OPEN_QUESTIONS.md`): does it lift melee friends, or does
  it only make two shooters walk round it? Levers: its health (60), its time (5 s), its radius.
- Two ranged champions inside one dome with a melee friend at the door: too strong in 2v2 and 3v3?
- Is the flask's spill (an enemy stepping on it) a counter or a chore?
- A Glasshouse over an enemy melee champion does little to them for 4 s: is the burst enough?
- His shove on X and his shove on E: two of the same shape?

## Look

None yet. He is a placeholder built in code (`buildMuran` in `render/Units.ts`): a broad man in a leather apron,
goggles on his brow, the blowpipe in his right hand with a bead of hot glass at its end. The dome and the flask are
plain shapes (`render/glass.ts`). Owed: a palette (the wheel is full: `ART_STYLE.md` §3; the pale sea-green
`#b9f0dc` with hot orange is a stand-in), a portrait and a tile, drawn icons, a model (he is in `PLACEHOLDERS` of
`tests/assets.test.ts` until then), effects, sounds of his own, a voice.
