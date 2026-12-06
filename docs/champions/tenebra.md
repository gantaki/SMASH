# Tenebra — Candle witch, hexer (ranged control)

> id `wick` · data [`packages/content/src/champions/wick.ts`](../../packages/content/src/champions/wick.ts)
> · tests `packages/sim/src/wick.test.ts` · status: first draft: no playtest and no bot batch yet, HP 175

**She puts a clock on you (a candle over your head, a circle round your feet, a jinx on your next button) and waits
for you to make the mistake.** She uses two statuses no other kit uses (`doom`, `silence`) and brings one of her own,
`jinx`. Her damage is low and comes late: the candle's burst, which heals her.

1. **The candle is three seconds of her health against theirs.** Lit, it can be fed by her drips (+12 at most),
   filled at once by a blow into her seal, or set off early: by rising from the Melt beside its bearer, or when its
   bearer crosses her circle. Every burst heals her half of what it deals.
2. **She moves nobody** (`NO_SHOVE` in `content.test.ts`). She holds instead (the root of her rise, the stun of her
   circle, a jinx's silence), for an ally's wall in 2v2 and for her own drips in the duel.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Drip | Projectile. On a target under her candle it also feeds the candle: +4 to the burst, up to 3 times a candle (`OnHit.feedsDoom`) | Wind-up 0.3 s (move ×0.2), 30 m/s, 10.5 m, r 0.4 m, 10 dmg, cd 0.4 s |
| RMB | Hex Candle | Projectile that lights `doom`, a candle burning down over the head. Burnt out: 16 dmg plus what was fed, and she heals 50% of it (`StatusSpec.drain`; the heal cap holds it). A cleanse puts it out. Shot at her Snuffer, it is stamped on every enemy in the circle | Wind-up 0.6 s (move ×0.2), 36 m/s, 12 m, r 0.4 m, 6 dmg + `doom` 3 s; burst 16 (fed full 28, heal 8 to 14), cd 7.5 s |
| Shift+RMB | Short Wick (EX) | The same candle on a short wick: the same burst and heal, half the time to find a cleanse | 25 energy, `doom` 1.5 s |
| Space | Melt | A puddle of wax under the floor (after Battlerite's Burrow): invulnerable, slips past champions, going under throws off a slow or a root (`frees`), nothing else can be done. Rising sets off her candle on whoever it touches. With her Snuffer within 10 m she rises beside it. Its button again rises at once. A root or a ground holds it | Instant, 1.2 s at move ×1.3 (10.3 m at most); rise r 2.5 m: 10 dmg + `root` 1 s; second press after 0.25 s; cd 9 s |
| Q | Wax Seal | `counter` stance, standing still. The next direct hit is blocked and the attacker gets her candle. One already burning on them is fed to the full at once (`fillsDoom`; its clock is not restarted). No damage. Ground strikes come from below it | 1 s, move ×0, reach 18 m (further than any shot flies), cd 10 s |
| E | Jinx | Projectile that lays `jinx`: the next ability the target starts (not the basic attack) is lost, its button waits 3 s (or its own cooldown if longer), and the target is silenced. A press that could not have started anyway spends no jinx | Wind-up 0.3 s (move ×0.2), 34 m/s, 9 m, r 0.35 m, 10 dmg + `jinx` 1.5 s; `silence` 2 s; cd 9 s |
| R | Snuffer | Companion, flies (30 HP). Flies to a point and draws a wax circle under itself. Whoever walks out while it closes is free. The first enemy champion to cross its line on the ground, either way, is stunned, her candle on them goes off, and the circle breaks. Blocks nothing, no attack | 25 energy, cd 12 s; up to 10 m at 14 m/s; r 2.8 m, 0.6 s to close, stands 3 s; `stun` 1 s |
| X | Effigy | Effigy of the enemy champion her side sees nearest the cursor, raised in front of her. What her side does to it is done to the victim: 75% of the damage, every status, every shove and pull as the same displacement. Solid and never moved; a body thrown into it is slammed. The victim's side breaks it by hitting it ([ADR 0033](../adr/0033-effigy-forwarded-hits.md)) | 100 energy, wind-up 0.5 s (move ×0), range 14 m, 2.5 m in front, 4 s, 50 HP |

## How it plays

The Melt's rise and the circle set the candle off early, each with a hold (a root, a stun) that keeps the bearer still
for the next drop of wax. The Jinx leaves the candle alone: its price is the enemy's own press.

- **The Snuffer and the Hex Candle**: a candle shot at the Snuffer is stamped on everyone inside the circle
  (`throughCompanion: stamp`), and that crowd must then stand in the circle for 3 s or cross the line and be stunned
  with the candle going off. A body thrown across the line by anyone counts. A leap, a flight or a blink over it does
  not; a champion that cannot be stunned (unstoppable, invulnerable) still breaks it by crossing.
- **The effigy** forwards what goes through an ability's hit: abilities, a companion's shots, a mine's blast. A zone,
  a firewall or a companion that rolls over enemies passes it by, and a charge's carry stays with the doll. Her
  side's shots stop on it, so it is also in her way. An area that covers both the doll and the victim hits the victim
  twice. It ends when broken, burnt down, or when the victim or Tenebra dies.
- **The Melt is invulnerable, not immaterial**: shots that reach the puddle are spent on it.
  [ADR 0047](../adr/0047-immaterial-frames.md) holds immaterial frames to a moment, and 1.2 s under the floor is not
  one.
- **A jinxed press** of the command or the ultimate is lost like any other; nothing is paid for it.
- **The drain** is half of the burst as dealt (fed included), not of what is left after a guard, and the heal cap
  holds it back as any heal: a candle heals her little while she is barely hurt.
- **Drip keeps ×0.2 of the walk**, past the rule for a 10-damage basic shot (`WALK_EXCEPTIONS` in `content.test.ts`).

How she is beaten: get on top of her once the Melt is spent (her seal holds her in place, hurts nobody and only lights
a candle; a ground strike goes under it); cleanse the candle (Tala's Overwind); kill the Snuffer (30 HP) or simply
stand still in its circle for 3 s; under a jinx press nothing but the basic attack for 1.5 s, or spend a cheap button
on it; break the effigy (50 HP).

## Open

- Q is a stand-in while it is thought over; the Snuffer is to be thought over too, now that Lune's Moonring is a ring
  of its own.
- Is a silence the victim walks into (2 s, with 1.5 s to see the tag) inside the control budget, or does a 9 s
  cooldown make it a tax on every escape?
- The circle stuns across its line either way: should only walking out set off her candle?
- A stun that ends with the jinx still on (her circle's) leaves little time to read the tag: should the jinx wait out
  a stun?
- Is a root of 1 s and 10 damage on the Melt's rise too much for a mobility, with the candle going off in the same
  moment?
- Should the seal's candle reach an attacker 18 m away, or only one within a shot's reach of her?
- Two candles of hers on one target: the heavier one stays, so a Short Wick does not shorten a candle already burning.
  Should a second candle do anything?
- Is the doll's 50 HP right against a ranged enemy who shoots it down in two seconds and a melee one who has to walk
  to it?
- The jinx's colour (`#9dff00`) was assigned to be told apart, not approved.
- Three timers on one enemy: to read with people.

## Look

Portrait and select tile in `assets/art/portraits/wick.webp` and `assets/art/tiles/wick.webp`; painted ability icons
in `assets/art/abilities/` (the Wax Seal has a line icon only). The model is a placeholder built in code after the
portrait: a hunched heap of melted ivory candles under a tall crooked oxblood hat, flames on its brim and for eyes.
The Snuffer is a pewter bell on moth wings with its circle on the floor; the effigy a wax doll with a pin and a thread
along the floor to its victim; a `doom` is a candle over the bearer's head that shortens with its time, its flame
bigger with every feed. No effects, sounds or voice of her own (borrowed sounds).
