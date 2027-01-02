# Tenebra — Candle witch, hexer (ranged control)

> id `wick` · data [`packages/content/src/champions/wick.ts`](../../packages/content/src/champions/wick.ts)
> · tests `packages/sim/src/wick.test.ts` · status: first draft: no playtest yet, HP 175

**She puts a clock on you (a candle over your head, a circle round your feet, a jinx on your next button) and
waits for you to make the mistake.** She uses two statuses no other kit uses (`doom`, `silence`) and brings one of her
own, `jinx`. Her damage is low and comes late: the candle's burst, which heals her.

1. **The candle is three seconds of her health against theirs.** Lit, it can be fed by her drips (+12 at most),
   filled at once by a hit into her seal, or set off early: by rising from the Melt beside its bearer, or when its
   bearer crosses the circle of her Votives. Every burst heals her half of what it deals.
2. **She holds more than she moves.** Her one shove is her EX, Short Wick; the rest holds (the root of her rise, the
   stun of her circle, a jinx's silence), for an ally's wall in 2v2 and for her own drips in the duel.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Drip | Projectile. On a target under her candle it also feeds the candle: +4 to the burst, up to 3 times a candle (`OnHit.feedsDoom`) | Wind-up 0.3 s (move ×0.2), 30 m/s, 10.5 m, r 0.4 m, 10 dmg, cd 0.4 s |
| RMB | Hex Candle | Projectile that lights `doom`, a candle burning down over the head. Burnt out: 14 dmg plus what was fed, and she heals 50% of it (`StatusSpec.drain`; the heal cap holds it). A cleanse puts it out. Shot at her Votives, it is stamped on every enemy in their circle | Wind-up 0.7 s (move ×0.2), 40 m/s, 13 m, r 0.4 m, 8 dmg + `doom` 3 s; burst 14 (fed full 26, heal 7 to 13), cd 7 s |
| Shift+RMB | Short Wick (EX) | The same candle on a short wick, on a faster shot that shoves: the same burst and heal, half the time to find a cleanse, and the target thrown back along the flight (into a wall: a slam) | 25 energy, 46 m/s, `doom` 1.5 s, knockback 3 m in 0.22 s |
| Space | Melt | A puddle of wax under the floor (after Battlerite's Burrow): invulnerable, slips past champions, going under throws off a slow (`frees`; a root or a ground keeps her from sinking at all), nothing else can be done but send the Votives. Rising sets off her candle on whoever it touches. With her Votives within 10 m she rises beside them. Its button again rises at once | Instant, 1.2 s at move ×1.3 (10.3 m at most); rise r 2.5 m: 10 dmg + `root` 1 s; second press after 0.25 s; cd 9 s |
| Q | Wax Seal | `block` with `punishShots`: a seal of wax held toward the cursor. Every hit from in front (±60°), shot or blow, stops in it, and whoever dealt it gets her candle; one already burning on them is fed to the full at once (`fillsDoom`; its clock is not restarted). It is not spent by a hit: two shooters both get candles. No damage. Hits from behind land; ground strikes come from below it | Raised in 0.1 s (move ×0.3), then 1 s at move ×0.3, turning 150°/s; cd 10 s |
| E | Jinx | Projectile that lays `jinx`: the next ability the target starts (not the basic attack) is lost, its button waits 3 s (or what is left of its cooldown if longer: a second leap), and the target is silenced. A press that could not have started anyway spends no jinx | Wind-up 0.3 s (move ×0.2), 34 m/s, 9 m, r 0.35 m, 10 dmg + `jinx` 1.5 s; `silence` 2 s; cd 9 s |
| R | Votives | Companion, flies (30 HP): a cluster of candles on a pewter dish, called up beside her. Flies to a point, sets down there and draws a circle round itself, a glyph of light. Whoever walks out while it closes is free. The first enemy champion to cross its line on the ground, either way, is stunned, her candle on them goes off, and the circle breaks. Blocks nothing, no attack | 25 energy, cd 12 s; up to 10 m at 14 m/s; r 2.8 m, 0.6 s to close, stands 3 s; `stun` 1 s |
| X | Effigy | Effigy raised 2.5 m in front of her, toward her aim, tied to one enemy champion: the nearest within 6 m of it that her side sees as it rises. It holds that one to its end, seen or not: they are on foot meanwhile (`ground`, back on after a cleanse), and what her side does to the doll is done to them: 75% of the damage, every status, every shove and pull as the same displacement. Out of the 6 m, on their own feet or shoved, carried or thrown there, they are hurt and stunned, and the doll is gone. Solid and never moved; a body thrown into it is slammed. The victim's side breaks it by hitting it, and that frees the victim unharmed, as her death and its time running out do ([ADR 0033](../adr/0033-effigy-forwarded-hits.md)) | 100 energy, wind-up 0.5 s (move ×0), link 6 m, 2.5 m in front, 4 s, 50 HP; leaving: 16 dmg + `stun` 1 s; refused when nobody is within 6 m of where it would rise |

## How it plays

The Melt's rise and the circle set the candle off early, each with a hold (a root, a stun) that keeps the bearer still
for the next drop of wax. The Jinx leaves the candle alone: its price is the enemy's own press.

- **The Votives and the Hex Candle**: a candle shot at the Votives is stamped on everyone inside the circle
  (`throughCompanion: stamp`), and that crowd must then stand in the circle for 3 s or cross the line and be stunned
  with the candle going off. A body thrown across the line by anyone counts, her own Short Wick's included. A leap, a
  flight or a blink over it does not; a champion that cannot be stunned (unstoppable, invulnerable) still breaks it by
  crossing.
- **The Votives and the Melt**: with them within 10 m she rises beside them, in the middle of her own circle.
- **The effigy** forwards what goes through an ability's hit: abilities, a companion's shots, a mine's blast. A zone,
  a firewall or a companion that rolls over enemies passes it by, and a charge's carry stays with the doll. Her
  side's shots stop on it. An area that covers both the doll and the victim hits the
  victim twice. It ends when broken, burnt down, or when Tenebra or the victim dies.
- **The effigy is a choice for the victim**: stay and be struck through the wax, turn and break it (50 HP), or walk out
  and pay 16 and a stun. It cannot leap out. A victim in the air as it rises is asked where it lands, one in a friend's
  mouth where it is let out.
- **The effigy and Short Wick**: shot at the doll near the edge of its circle, it throws the victim 3 m and can put them
  over the line: the stun with a short candle already burning.
- **The Melt is invulnerable, not immaterial**: shots that reach the puddle are spent on it.
  [ADR 0047](../adr/0047-immaterial-frames.md) holds immaterial frames to a moment, and 1.2 s under the floor is not
  one.
- **A jinxed press** of the command or the ultimate is lost like any other; nothing is paid for it.
- **The drain** is half of the burst as dealt (fed included), not of what is left after a guard, and the heal cap
  holds it back as any heal: a candle heals her little while she is barely hurt.
- **Drip keeps ×0.2 of the walk**, past the rule for a 10-damage basic shot (`WALK_EXCEPTIONS` in `content.test.ts`).

How she is beaten: get on top of her once the Melt is spent (her seal faces one way, hurts nobody and only lights
a candle; walk round it, or strike the ground under it); cleanse the candle (Tala's Overwind); kill the Votives (30 HP) or simply
stand still in their circle for 3 s; under a jinx press nothing but the basic attack for 1.5 s, or spend a cheap button on it; break
the effigy (50 HP), or leave it at once, while her burst is not ready to follow the stun.

## Open

- The Wax Seal was a counter; it is a shield now (the Battlerite pattern: a block whose payoff is the kit's own), so
  every shot into it lights a candle. Is that too strong against ranged kits, who now feed her by shooting?
- Is a silence the victim walks into (2 s, with 1.5 s to see the tag) inside the control budget, or does a 9 s
  cooldown make it a tax on every escape?
- The circle stuns across its line either way: should only walking out set off her candle?
- Short Wick throws 3 m and the circle is 2.8 m across from the middle: a shove over its line is a stun and the
  candle's burst in one press. To watch in play.
- The effigy rises 2.5 m in front of her, so its 6 m link reaches about 8.5 m from her: should it be set at the cursor
  instead, as a trap?
- The effigy and the Votives both stun for 1 s whoever crosses their line: two buttons with one answer. Should the
  Votives do something else?
- A stun that ends with the jinx still on (her circle's) leaves little time to read the tag: should the jinx wait out a stun?
- Is a root of 1 s and 10 damage on the Melt's rise too much for a mobility, with the candle going off in the same
  moment?
- The seal's candle reaches whoever struck it, however far: should it, or only within a shot's reach of her?
- Two candles of hers on one target: the heavier one stays, so a Short Wick does not shorten a candle already burning.
  Should a second candle do anything?
- The jinx's colour (`#9dff00`) was assigned to be told apart, not approved.
- Three timers on one enemy: to read with people.

## Look

Portrait and select tile in `assets/art/portraits/wick.webp` and `assets/art/tiles/wick.webp`; painted ability icons
in `assets/art/abilities/` (the Snuffer's painted icon, drawn for the
bell the Votives replaced, is kept, unused). The model is built after the portrait: a hunched heap of melted ivory candles under a tall crooked oxblood
hat, flames on its brim and for eyes. The Votives are five ivory candles of uneven height on a pewter dish, four of them
burning in her own flame (`render/candleFlames.ts`, the flames on her model), floating on their way; set down, their
circle is a thin glyph of light (`render/glyphRing.ts`: two lines and a band of runes, traced round while it closes); the effigy a wax doll with a pin, a thread along the floor to its
victim and a faint ring of its 6 m link; a `doom` is a candle over the bearer's head that shortens with its time, burning in
the same flame, bigger with every feed. An ignition, a feed and a two-note warning in the last 0.6 s
mark the candle. A cleanse and an outlived candle hiss. A damaging early detonation has a shorter
impact than a full burn. Wax Seal reaches its clasp as protection starts and relaxes over the last
quarter second. She has no voice pack.

## Effects

Her effects are wax (`apps/client/src/game/render/vfx/wick/`; the owner's pick of three takes in
`tools/vfx-preview/kits/wick.js`, take A «Воск», 8 December 2026). She is made of melted candles, so what she throws is
hot wax: glossy ivory drops lit from the upper left, an amber edge while hot, setting to ivory as they cool; drips that
fall off and set as spots on the floor. Her light is the small pale flame of her candles (`candleFlames.ts`), never a
blaze: her amber sits close to Pyra's fire, so it stays small, pale and over tallow, with soot and old tallow for its
darks. Wax is drawn as a body in normal blend; only her flame is additive light.

- Drip: a drop of wax swells in her hand; in flight a glossy drop with a thread of tallow heat behind it, dripping as
  it goes; where it strikes a splash of drops that set round the feet. On a burning candle the splash is small and the
  rest of the wax is thrown up into the candle.
- Hex Candle (and Short Wick): a bigger molten drop with a wick already burning on it. Where it lights a doom, wax flies
  up off the body and the candle grows up out of it; as it burns a drip runs down its side now and then.
- A feed (a drip, or her seal filling it): drops thrown up into the candle, its flame jumps, a ring and embers.
- The burst: the candle melts down all at once. Its flame flares and is gone, a ring and embers; molten wax runs down the
  body (on the side the camera sees) into a pool round the feet that sets; a splash of drops. She is made of wax, so the
  wax comes back to her as glowing drops in arcs to her hat and shoulders: her heal. The more the candle was fed the
  more of it comes back: 3 drops unfed, 3 more for every feed (12 fed three times), each a little bigger; the runs, the
  splash and the pool grow with it too (`BURST` in `Doom.ts`; the sim says how many times it was fed, `doomBurst.fed`).
  Outlived (invulnerable as it went off) the candle only goes out, a few cold drops falling.

`Rites.ts` draws the wet rim pulling in on Melt and running out to the damage radius on Rise. The moving
area under the floor retains its team colour and clock. Jinx interrupts a cast with a crossed green eye.
The Votives settle in wax. When their circle snaps, the rim separates and drops converge on the visible
target. The effigy draws beads down a wax thread (`Thread.ts`), shatters on a hit and drains on expiry.
A hidden victim has no thread. Wax Seal keeps its existing held pose and impact cues.
