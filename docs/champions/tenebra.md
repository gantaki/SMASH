# Tenebra — Candle witch, hexer (ranged control)

> id `wick` · data [`packages/content/src/champions/wick.ts`](../../packages/content/src/champions/wick.ts)
> · tests `packages/sim/src/wick.test.ts` · status: first draft: no playtest yet, HP 175

**She puts a clock on you (a candle over your head, a ring of flames round your feet, a jinx on your next button) and
waits for you to make the mistake.** She uses two statuses no other kit uses (`doom`, `silence`) and brings one of her
own, `jinx`. Her damage is low and comes late: the candle's burst, which heals her.

1. **The candle is three seconds of her health against theirs.** Lit, it can be fed by her drips (+12 at most),
   filled at once by a blow into her seal, or set off early: by rising from the Melt beside its bearer, or when its
   bearer steps on one of her Votives. Every burst heals her half of what it deals.
2. **She holds more than she moves.** Her one shove is her EX, Short Wick; the rest holds (the root of her rise, the
   ring of her Votives, a jinx's silence), for an ally's wall in 2v2 and for her own drips in the duel.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Drip | Projectile. On a target under her candle it also feeds the candle: +4 to the burst, up to 3 times a candle (`OnHit.feedsDoom`) | Wind-up 0.3 s (move ×0.2), 30 m/s, 10.5 m, r 0.4 m, 10 dmg, cd 0.4 s |
| RMB | Hex Candle | Projectile that lights `doom`, a candle burning down over the head. Burnt out: 14 dmg plus what was fed, and she heals 50% of it (`StatusSpec.drain`; the heal cap holds it). A cleanse puts it out. Shot into one of her lit Votives, it is stamped on every enemy in that Votive's light | Wind-up 0.6 s (move ×0.2), 36 m/s, 12 m, r 0.4 m, 6 dmg + `doom` 3 s; burst 14 (fed full 26, heal 7 to 13), cd 7.5 s |
| Shift+RMB | Short Wick (EX) | The same candle on a short wick, on a faster shot that shoves: the same burst and heal, half the time to find a cleanse, and the target thrown back along the flight (into a wall: a slam) | 25 energy, 42 m/s, `doom` 1.5 s, knockback 3 m in 0.22 s |
| Space | Melt | A puddle of wax under the floor (after Battlerite's Burrow): invulnerable, slips past champions, going under throws off a slow or a root (`frees`), nothing else can be done. Rising sets off her candle on whoever it touches. With a lit Votive within 10 m she rises beside the one nearest her cursor. Its button again rises at once. A root or a ground holds it | Instant, 1.2 s at move ×1.3 (10.3 m at most); rise r 2.5 m: 10 dmg + `root` 1 s; second press after 0.25 s; cd 9 s |
| Q | Wax Seal | `counter` stance, standing still. The next direct hit is blocked and the attacker gets her candle. One already burning on them is fed to the full at once (`fillsDoom`; its clock is not restarted). No damage. Ground strikes come from below it | 1 s, move ×0, reach 18 m (further than any shot flies), cd 10 s |
| E | Jinx | Projectile that lays `jinx`: the next ability the target starts (not the basic attack) is lost, its button waits 3 s (or its own cooldown if longer), and the target is silenced. A press that could not have started anyway spends no jinx | Wind-up 0.3 s (move ×0.2), 34 m/s, 9 m, r 0.35 m, 10 dmg + `jinx` 1.5 s; `silence` 2 s; cd 9 s |
| R | Votives | Four small candles (the `candles` command), set at once in a ring round a point, the first toward her; those of the press before go out. Unlit for a moment, then lit. The first enemy champion on the ground whose body comes within a lit one's reach snuffs it: slowed, her candle on them goes off, and the Votive is gone. The ring is tight: nobody walks out between two flames, the middle is out of every flame's reach. Wax: one blow breaks one, and breaking it earns no kill energy | 25 energy, cd 12 s; ring 2.5 m round a point up to 10 m away; lit after 0.6 s, stand 6 s; reach 1.2 m; light 3 m; 10 HP each; `slow` 35% fading over 1.5 s |
| X | Effigy | Effigy raised 2.5 m in front of her, toward her aim. It stands for the nearest enemy champion within 6 m of it that her side sees, looked for again every moment: walk out of the 6 m and you are free, walk back in and you are taken again, and a nearer enemy takes your place. A veil does not loosen it; the fog (out of sight, tall grass) does. What her side does to it is done to the victim: 75% of the damage, every status, every shove and pull as the same displacement. Standing for nobody, it carries nothing and her shots fly through it. Solid and never moved; a body thrown into it is slammed. The victim's side breaks it by hitting it ([ADR 0033](../adr/0033-effigy-forwarded-hits.md)) | 100 energy, wind-up 0.5 s (move ×0), link 6 m, 2.5 m in front, 4 s, 50 HP; refused when nobody is within 6 m of where it would rise |

## How it plays

The Melt's rise and the Votives set the candle off early, each with a hold (a root, a slow) that keeps the bearer near
for the next drop of wax. The Jinx leaves the candle alone: its price is the enemy's own press.

- **The ring of Votives**: set round an enemy, it is a cage of four flames. Standing in the middle is safe; leaving
  means stepping on a flame (slowed, and the candle over them goes off), breaking one (one blow, a basic attack's
  time), or waiting 6 s. Only one champion fits in the safe middle. A body thrown onto a flame counts; a leap, a
  flight or a blink over it does not.
- **The Votives and the Hex Candle**: a Hex Candle that touches a lit Votive with an enemy in its 3 m light ends there
  and is stamped on every enemy in that light (`throughCompanion: stamp`). With nobody in its light it flies on.
- **The Votives and the Melt**: she rises beside the lit Votive nearest her cursor, within 10 m: four places to come up
  from.
- **The effigy** forwards what goes through an ability's hit: abilities, a companion's shots, a mine's blast. A zone,
  a firewall or a companion that rolls over enemies passes it by, and a charge's carry stays with the doll. Her
  side's shots stop on it while it stands for somebody. An area that covers both the doll and the victim hits the
  victim twice. It ends when broken, burnt down, or when Tenebra dies; the victim's death only leaves it standing for
  whoever is next in reach.
- **The Melt is invulnerable, not immaterial**: shots that reach the puddle are spent on it.
  [ADR 0047](../adr/0047-immaterial-frames.md) holds immaterial frames to a moment, and 1.2 s under the floor is not
  one.
- **A jinxed press** of the command or the ultimate is lost like any other; nothing is paid for it.
- **The drain** is half of the burst as dealt (fed included), not of what is left after a guard, and the heal cap
  holds it back as any heal: a candle heals her little while she is barely hurt.
- **Drip keeps ×0.2 of the walk**, past the rule for a 10-damage basic shot (`WALK_EXCEPTIONS` in `content.test.ts`).

How she is beaten: get on top of her once the Melt is spent (her seal holds her in place, hurts nobody and only lights
a candle; a ground strike goes under it); cleanse the candle (Tala's Overwind); break a Votive to open the ring, or
stand in its middle; under a jinx press nothing but the basic attack for 1.5 s, or spend a cheap button on it; walk
more than 6 m from the effigy, or break it (50 HP).

## Open

- Q is a stand-in while it is thought over.
- Is a silence the victim walks into (2 s, with 1.5 s to see the tag) inside the control budget, or does a 9 s
  cooldown make it a tax on every escape?
- The Votives: is a ring of four right, or should a press set one candle at a time (charges)? Is a slow enough for a
  step on a flame with no candle over the bearer?
- The effigy rises 2.5 m in front of her, so its 6 m link reaches about 8.5 m from her: should it be set at the cursor
  instead, as a trap?
- A stun that ends with the jinx still on leaves little time to read the tag: should the jinx wait out a stun?
- Is a root of 1 s and 10 damage on the Melt's rise too much for a mobility, with the candle going off in the same
  moment?
- Should the seal's candle reach an attacker 18 m away, or only one within a shot's reach of her?
- Two candles of hers on one target: the heavier one stays, so a Short Wick does not shorten a candle already burning.
  Should a second candle do anything?
- The jinx's colour (`#9dff00`) was assigned to be told apart, not approved.
- Three timers on one enemy: to read with people.

## Look

Portrait and select tile in `assets/art/portraits/wick.webp` and `assets/art/tiles/wick.webp`; painted ability icons
in `assets/art/abilities/` (the Wax Seal and the Votives have line icons only; the Snuffer's painted icon is kept,
unused). The model is built after the portrait: a hunched heap of melted ivory candles under a tall crooked oxblood
hat, flames on its brim and for eyes. A Votive is a squat stub of ivory wax in its own pool with a flame that grows in
as it is lit, its reach drawn on the floor round it; the effigy a wax doll with a pin, a thread along the floor to its
victim and a faint ring of its 6 m link; a `doom` is a candle over the bearer's head that shortens with its time, its
flame bigger with every feed. No effects, sounds or voice of her own (borrowed sounds).
