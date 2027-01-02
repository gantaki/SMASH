# Open questions and bot runs

How to read the headless bot runs, what the last batch showed, and the design questions still open. Bot batches and
the smoke run are run only when the user asks for one (CLAUDE.md rule 6).

## How to read a bot batch

A batch (`pnpm sim:batch`) is a smoke test for strong skews, not a measurement of balance. People play nothing like
the bots: a bot aims almost perfectly, never loses its head, feints without knowing whom it feints at, does not play
walls the way a person does and has a handful of plans. So a small edge becomes a lopsided win rate, and a hard counter between bots may not exist
between people.

- **Only strong skews mean anything**: a pairing at about 80% or more (20% or less) that shows on every arena run; a
  number at or near zero (a mechanic nobody uses); a number several times off its neighbours (round length, damage
  dealt). Everything else is noise or bot behaviour: 40 matches a pairing is ±15 points by itself.
- A strong skew is a reason to look at the kit and to play it, not a number to tune toward. Never tune toward 50% in
  a batch, and never justify a small number change with one.
- Batch win rates do not rank champions. What people do with a kit decides that.
- Write down only the newest batch's strong skews here, with its date, arena, difficulty and match count.

## The cross-kit smoke run

`pnpm sim:smoke` (`scripts/kit-smoke.ts`) is not a batch: it reads no win rate and tunes nothing. Hard bots play 2v2
matches in which the kits meet as allies and as enemies, and every match is watched for what a kit's own tests do not
see:

- a thrown error, or a number that is not a number;
- a unit left inside a holder that is dead or gone;
- a champion that stays in one state (inside, carried, perched, melted, mid-leap, mid-cast…) far longer than any kit
  keeps it there;
- a match that does not repeat when one copy of it goes through a JSON round trip halfway (what a snapshot does).

It also counts the events of the newer mechanics. **A count at or near zero means the bots never got there, and the
run says nothing about that mechanic.**

The last run (11 December 2026, `all`, 210 matches of 90 s, hard bots, after the Q/E/Space pass: Shield Wall and the
Wax Seal as shields, the Lasso, the Bog's sink, the Pleat through the Crane's gates) found no problem. Shields stopped
394 hits; the Pleat passed 99 shots out of the Crane's gate; the Lasso tied 115 times and snapped 58; the Bog sank 118
enemies; the counters left (Backflip, Fake Out) were answered 121 times and broken through 15. Never reached, so the run
says nothing about them: `encore`, `domeSpawn`, `rewind`, `webSpin`, `stick`. Not counted at all: Rosmar's slide to
his Anchor (the bots do not aim it) and Grakk's Leap to the Hound's quarry (no event of its own).

**Varga alone, 2 January 2027** (`varga`, 62 matches of 90 s: with every kit once as an ally and once as an enemy, and her mirror): no problem left. The
first pass found her one tick inside an enemy who had just died; she is out in the same tick now. Played: 276 Veins with 559 heals
off hits, 99 bodies entered (69 enemies, 7 friends, 23 times her Bat), 154 bites, 13 enemies walked. Hardly reached: spheres of Blood Rite (9), so the run
says little about the rite. Not aimed at by bots at all: what she does with a friend in the middle of his own leap or ride.

## The last bot batch

**28 December 2026.** All 190 duels, both starting sides, after Chanchu's Spitball was doubled in size and slowed
(r 0.8, 26 m/s). Normal bots: 24 matches a pairing over the six arenas (4,560). Hard bots: 12 a pairing (2,280). **Mill
Quay is left out of every number below** (20 and 10 matches a pairing without it): the bots broke on it then, see the end.

| Win rate | Normal | Hard |
|---|---:|---:|
| Efua (since changed: 72% and 81%, below) | 93% | 97% |
| Lune, Borza, Tala, Pyra, Senba | 70–79% | 66–77% |
| Chanchu, Rosmar, Hystrix | 61–67% | 65–73% |
| Tenebra, Trill, Ferro, Jana, Zari, Phalena | 35–48% | 37–55% |
| Grakk, Gochu, Atrax | 19–31% | 14–25% |
| Krom | 10% | 10% |
| Solara | 6% | 4% |

- **Efua stood alone at the top and was brought down.** She beat all 19 others on both levels. With one thing changed at
  a time (380 matches each, normal), her weight was in the Cowrie (at 7 damage instead of 9: 75%) and the Spirit (without
  it: 74%). Then her whole kit was slowed by the owner's numbers (a shell every 0.8 s instead of 0.6, at 10 m instead of
  11; longer wind-ups; no haste; Dread without damage) and Masquerade made a wave. Played again against everyone, 380
  matches a level: 64% on normal, 73% on hard. Then her Spirit was given a leap of 3 m onto an enemy, Dread went off
  round it on an enemy too and the Cowrie grew to r 0.5: **72% on normal, 81% on hard**, the top of the pack again on hard.
  She loses to Borza (30%), Pyra, Hystrix and Rosmar (40%) on normal, to Rosmar (40%) and Hystrix (45%) on hard; Krom,
  Jana and Solara hardly take a match off her. Spirit Rush is a strong shove now: a slam every third round, where there
  were none. Shortened since: the later batch below. **What these runs do not measure**: a bot never puts the Spirit on itself, so what it gives her was never played, and it plays Masquerade less than once in three rounds, never blinking in for it.
- **Solara and Krom are at the floor.** Solara deals the least damage of the melee kits, and what she heals and shields (4 a
  second) covers half of what she takes (8); much of her kit is for a friend who is not there in a duel. Krom swings his
  Maul every four seconds or so, the other melee kits their basic attack every one and a half to three: he is seldom in
  reach, and a 0.6 s wind-up can be walked out of.
- **Melee loses to ranged** in about four duels of five, except Rosmar (reach 4 m, a harpoon) and Hystrix (quills at
  7 m). In part it is how a bot closes in; that the two with reach are the exceptions is worth a look by hand.
- **Chanchu** with the bigger Spitball: 62% to 67%, within the noise. It hits more (59% to 63% of shots) and is stopped by
  cover more (14% to 20%).
- **Hard counters that show on both levels**: Hystrix hardly ever beats Rosmar (5%, 0%); Phalena hardly ever beats Hystrix
  or Chanchu (0–5%); Trill beats Rosmar (90%).
- **Mill Quay counts again** (mended on 29 December, after the numbers on this page). Two ranged bots used to stop on
  either side of the yard behind the guardians and their hedges, neither seeing the other, until the zone ate them: 62% of
  ranged duels' rounds there lasted over 90 s. Shots go through a hedge, so the bot took its line for clear and leaned on
  the hedge. A ranged bot now walks round what stands between it and the enemy, several things that stand together as one
  (`wayTo` in `bot.ts`): about 1 round in 100 there lasts over 90 s, as elsewhere. The arena is still left out of every number above and below.

**The same day, after Efua's shorter Spirit and the four rules** (a stronger shield stays, a side's throws spare its own
cover, Ritardando spares the basic attack, a counter shuts every button). The six champions touched against everyone,
Mill Quay left out, 20 matches a pairing on normal and 10 on hard, both sides, the version before played on the same
seeds:

| | Normal, before → after | Hard, before → after |
|---|---:|---:|
| Efua | 73% → 59% | 80% → 67% |
| Hystrix | 63% → 66% | 71% → 76% |
| Trill | 51% → 47% | 39% → 39% |
| Jana | 47% → 49% | 37% → 35% |
| Grakk | 32% → 32% | 28% → 29% |
| Atrax | 19% → 22% | 13% → 9% |

- **The four rules moved nobody** past the noise (±5 points on normal, ±7 on hard). Atrax and Grakk are as weak as before.
- **Efua is back in the pack**, and Hystrix has become her hard counter (5% and 0%, from 35% and 70%). Taken apart in 80
  matches a version: 46% before, 6% now, 21% if Spirit Rush again tore the Spirit off its host and shoved them, 28% with
  the longer Spirit alone, 68% with both. She has lost the shove that kept a melee fighter off her, and the bot does not use the one in
  its place: **no bot presses R again** (no yank in 2,970 matches), puts the Spirit on itself or knows of `surge`. So her numbers here are low
  for what the kit can do.

Everyone against everyone on that version, the same way (190 pairings, 3,800 matches on normal, 1,900 on hard):

| | Normal | Hard | | Normal | Hard |
|---|---:|---:|---|---:|---:|
| Lune | 83% | 70% | Zari | 42% | 54% |
| Tala | 75% | 78% | Ferro | 40% | 48% |
| Pyra | 78% | 75% | Trill | 47% | 39% |
| Senba | 72% | 79% | Jana | 49% | 35% |
| Borza | 74% | 73% | Phalena | 37% | 42% |
| Chanchu | 68% | 74% | Grakk | 32% | 29% |
| Hystrix | 66% | 76% | Gochu | 26% | 16% |
| Rosmar | 66% | 63% | Atrax | 22% | 9% |
| Efua | 59% | 67% | Krom | 11% | 9% |
| Tenebra | 48% | 56% | Solara | 4% | 6% |

- **Nobody stands alone at the top now**: five ranged kits within ten points of each other. The floor is what it was: Solara wins no
  pairing, Krom hardly any, Gochu and Atrax beat only the bottom of the table and one or two more.

**29 December: Solara's dash and hammer.** Against everyone, 20 and 10 matches a pairing as above: 4% → 22% on normal, 6% →
19% on hard. She beats Hystrix, Atrax, Gochu and Krom now and still takes nothing off most ranged kits, which a support
alone need not. With a friend (Grakk, Pyra, Borza or Hystrix) against Phalena, Trill or Chanchu with the same friend, 240
normal matches: 42% → 52%. Beside a ranged friend she still loses nearly all of them: the bot goes in alone, and does
not dash through its friend on purpose, only through the disc.

**The same day, with Comet and Sunfall in place of Solar Wind**, on the same seeds: 22% on normal and 18% on hard, as with
Solar Wind (22% and 19%). The bots throw the hammer about once in two and a half rounds and Sunfall once in four, so these
numbers say little about either. She still takes nothing at all off eight kits of nineteen on either level (Mill Quay aside), most of them ranged: reach from
one throw does not mend that in a bot's hands. Mill Quay, back in since its bots were mended: 16% of 76 matches on normal,
21% of 38 on hard.

**The same day, Trill after his tune and Arpeggio**: his duels alone, 30 a pairing on the five other arenas, each
played with the same seeds before and after the change (570 a side and level), on the version before the other changes of
that day (Solara, the way bots walk). Normal 50% → 55%, hard 44% → 47%: about
the noise, and no jump against anyone but Hystrix (52% → 80%, both levels together, 60 duels). What was lopsided still is:
he beats Grakk, Krom, Gochu, Atrax and Solara in every duel or nearly, and Rosmar in nine of ten; Senba, Chanchu, Tala
and Borza beat him in about nine of ten. A round has 16 tones and two chords with tones in them, and five tunes
that break. **What these runs do not measure**: the bots play Arpeggio about once in ten rounds, so its price and its
strength are for people to judge.

**30 December: Solara without a health cost.** The disc takes half of her side's damage (it paid her costs before), a held
Solar Bloom is free, the dash goes through the orb and has no reset off the disc, Second Dawn is a flight to a friend. The
held Bloom was played at 22 healing, then cut to 16. The same seeds for all three. Duels: 10 a pairing on the stone arena
and 10 on the Forge (380 a level). Pairs: with Grakk, Pyra, Borza or Hystrix against Phalena, Trill or Chanchu with the same
friend (240 a level). Matches won:

| | Before | Bloom 22 | Bloom 16 (now) |
|---|---:|---:|---:|
| Duels, normal | 20% | 43% | 32% |
| Duels, hard | 17% | 29% | 22% |
| Pairs, normal | 49% | 58% | 53% |
| Pairs, hard | 35% | 44% | 43% |

- **Alone** she still beats Krom, Atrax, Gochu and Hystrix (80–100%), is even with Grakk (85% → 50% with the cut) and takes
  next to nothing off Pyra, Lune, Tala, Chanchu, Trill and Borza (0%).
- **In a pair** the friend decides: 82% and 70% with Grakk, 95% with Hystrix, but 23% and 2% with Pyra and 10% and 3% with
  Borza. The bot walks in alone and leaves a ranged friend behind.
- **What these runs do not measure**: the bot sets the disc before itself, so of what it took (about 15 a round on normal)
  under a third was the friend's, and it flew to a friend once in ten rounds. Half a dozen points either way are chance.

The batches of 15 December, before the bots' new mind, are in [Duel results](DUEL_RESULTS.md).

**The same day, Grakk after his stored shield and the Standard's ring** (220 health, the longer axe slow, a 5 m ring of 30%
guard and 30% weaken): his duels alone, 30 a pairing on the five other arenas, beside the same seeds before the change (570 a
level), on the version before the other changes of that day. Normal 30% → 48%, hard 26% → 39%. Two strong skews: he beats
Gochu, Hystrix, Atrax, Solara and Krom in 97–100% of matches on both levels (Krom and Gochu were 37–73% before), and still
loses to Lune, Trill, Tala, Chanchu and Borza (0–20%): the ring won the melee he was in already and did nothing to a foe who
shoots from outside it. His changes were not played one at a time. Since then the ring gives his side 20% guard and 20% haste
and weakens nobody: not played again.

**2 January 2027: Varga, her duels alone on the Stone Arena**, 24 a pairing on each level (480 and 480), on the same seeds before and after
her self-heal was cut (Vein 5 → 3 a hit for her and no tie to herself, no heal off the pact she wears) and Twin Vein made way for
Puppeteer. Wins: 55% → 40% on normal, 49% → 37% on hard.

- **The cut did what it was for**: she heals herself 31 a round on normal where it was 60, and 29 on hard where it was 53, a sixth of what she
  takes. Her damage is as it was.
- **It fell on the even pairings.** Solara, Gochu, Krom, Atrax and Grakk she still beats (88–100%). Rosmar 96% → 67% and 50%, Hystrix 79% and
  71% → 42% and 33%, Phalena 58% and 62% → 17% and 25%, Ferro 58% and 38% → 25% and 12%, Trill 50% and 67% → 25% and 46%.
- **Ranged kits beat her, as they did**: 0–8% against Lune, Borza, Chanchu, Pyra and Senba on both levels, 0–17% against Tala and Efua. Her orb
  is two thirds of her damage, at 14 a second.
- **Hardly played, so hardly measured**: Puppeteer once in fourteen rounds (six metres walked each time) and, alone, with nobody to walk the
  enemy to; the Bat from inside once in eight; Blood Rite once in five or six. Nothing here says what she gives a friend.
- **The same day, with 2 health a hit on her orb** (the owner's), on the same seeds: 55% on normal and 50% on hard, and 59 and 57 health a
  round, where she was before the cut (55%, 49%; 60, 53). She lands 14 orbs a round, so the 2 are worth about 28: of the 59, the orb 28,
  Vein 12, the Bat 10, the wound about 8, the rite 1. The even pairings are back (Hystrix 83%, Phalena 67%, Ferro 71% on normal); Lune, Borza, Chanchu,
  Tala and Senba still beat her (0–25%).

## Open questions

### The match

- **First to three.** A match is three to five rounds, each followed by the round's end and a countdown. Is that
  still "a few minutes from a link", and does a 0:2 start leave the third round worth playing?
- **Round length.** A game about position needs rounds long enough for position to matter (30–60 s). If rounds are a
  burst race once people dodge, raise health or lower damage across the board rather than adding a mechanic. The RMB
  rework ([ADR 0062](adr/0062-rmb-is-the-heavy-hit.md)) roughly doubled an RMB's damage a second on purpose: the
  playtest decides whether basic attacks give some back.
- **Is the slam enough of a payoff** (0.7 s stun and 10 damage by default)? It decides nothing alone; it buys the
  follow-up. Levers if it is too little: the stun, the slam's damage, more spiked walls.
- **Basic attacks do not slow.** Can melee still stay on a ranged foe, and can ranged still keep melee off? Is a 1 s
  cancel cooldown the right price for a feint?
- **No bar at the bottom of the screen.** The player's own health is over the champion and in a frame in the corner,
  where the eyes are in a fight; a red edge at a quarter of health and the cost plates over the slots back it up.
  With the enemy's energy hidden, is their ultimate a fair surprise or an unreadable one (its wind-up and
  announcement are the tell)?
- **The heal cap.** Is a margin of 40 right for 170–240 health? With a healer in the game, the healable part of the
  bar needs a tint of its own, or the cap cannot be seen.

### Energy and objectives

The dais and the shards ([`GAME_DESIGN.md`](GAME_DESIGN.md) "Objectives") have had no playtest yet.

- **Fewer companions and EX?** Energy comes from damage, healing and the dais, not over time. The companion is half
  the game's identity: if commands get rare, raise `perDamage` or the start, not a trickle.
- **The empty start** (a round starts at 0 energy, so the dais decides who has R first): does the opening become a
  race for the middle, or a stand-off at its edge where neither side charges? Kits whose buttons lean on R are half a
  kit until the first quarter: does any of them have no opening at all? Levers: the dais's rate, the orb's 15 s.
- **Does the dais favour a kit?** A ranged kit shoots into it from cover, a melee kit has to stand in it; but
  contesting it only takes a step onto its edge. Watch who actually ends up charging.
- **Is 2 energy a second the right pull?** A landed basic attack is about 6 energy, so the dais matters in the lulls,
  not in the exchanges: 25 energy for 12.5 s alone on it. It should start fights, not decide them. It is not shared: in
  a 3v3 a team all on the dais charges 6 a second between them. Does that make stacking on it the default?
- **Do the shards bring a round back, or only stretch it?** Levers: the amounts (10 health, 10 energy), the respawn
  (20 s), when they first appear (10 s), a third pair on the flanks. A health shard is left lying by whoever cannot
  use all of it (an energy shard only by a full bar): does anyone notice, and does it feel fair to the side that is ahead?
- **The dais's lit edge shows through the fog** who holds it. Is that knowledge too cheap?
- **The EX and the companion command** cost the same quarter of the bar. Does one of the two go unused (lever: a
  cheaper or free command)?
- **Companions are summoned, not kept.** Does a companion on the field for a few seconds per 25 energy still feel like
  *your* companion, or like one more ability with a model?
- **More to fight over**, not built: energy for damage taken (a revenge meter); the loser of a round starting the next
  with more energy; a crate that drops a shard when it breaks; an arena with two daises on the flanks.
- **The orb as a ball.** It is shoved 1.5× as far as a champion and rams for 10: should an arena be built around it
  (a goal, a bumper ring)?

### Kits

- **What two kits do to each other is tested only where reviews looked** (`packages/sim/src/crossKit.test.ts`).
  Portals and gates with a swallowed, carried or perched unit, a Double through a gate, a Da Capo on a carried ally:
  untested. The smoke run finding nothing there is not the same as a test: a bot walks into a gate only by accident.
- **EX abilities.** Two a champion are allowed now, one of them for 50: which kits need a second, and does anybody save
  half a bar for one instead of the ultimate? Is Shift, under the little
  finger next to WASD, comfortable together with Space and Q? F casts one EX directly (Crosscut for Ferro), avoiding
  Firefox's Shift + RMB menu. Is it clear which of two EX F casts?
- **Seven buttons plus Shift**: is it still a game picked up in fifteen seconds? Do two control buttons back to back
  hold an enemy too long?
- **Readability, to look at with people**: three timers on one enemy (Tenebra), a Double the enemy is meant to mistake
  (Jana), a shot leaving a gate with no wind-up of its own (Senba), a wall perch drawn beside the wall rather than on
  it (Atrax). The colours of the newer statuses were assigned to be told apart, not approved.
- **2v2**: a Colosseum or a Maelstrom catches two. Should allies' walls block allies?
- **More companions per champion**: chosen before the match, or swapped mid-match?
- **Supports that win a duel** (`GAME_DESIGN.md` §5, "A support heals"). Phalena and Chanchu both won
  more than half of the sampled matches. Trill won 32 of 72. Check how often a player can time a
  waking hit during Lullaby without an ally or a burn waking the target first.
  Is Moonpollen (8 health and 16 of regen to each friend who touches the cloud, every 5.5 s, inside the heal cap) enough
  for a support to outlast a diver, and is its 2.5 m blind on whoever walks in too strong (the lever: 2 m)? Aria heals
  only off a hit or with a friend near the enemy: does Trill heal enough when his side spreads out?
- **Time on the enemy's cooldowns** (Trill's Note and Ritardando): does a quarter second a note read at all, and is a
  three-second freeze from the ultimate too much on a kit that also hastes and heals?

### Arenas

- **Slam density.** The Stone Arena's middle is bare: the slams are on its flanks (the column and its hedges, the jump
  pad's landing) and at its diagonal walls. Is something hard within reach often enough there, and too often on the
  Forge (a pillar at the end of each trough)?
- **The Stone Arena's flank lines** are whole (no gap) and shots go through their hedges: does a fight across one
  read (who is behind it is hidden, his shots are not), and is the jump pad over it, onto the orb with a
  blow, a way in or a trap (its landing is not marked)?
- **Wood barriers** break at 60 HP ([ADR 0016](adr/0016-wood-breaks.md)): is that six basic attacks too many or too
  few, do they go in the first exchange every round, and should a slam into one (20) be what opens it?
- **Crates are ammunition that runs out** (40 HP, no respawn, four to six an arena): more crates, or a crate drop
  during the round?
- **The Forge.** Rifts rest 4 s, warn for 1.5 s, erupt for 0.9 s, 8 damage every 0.3 s: pressure or noise? Are the
  pillars beside them too strong an anvil? Bots step off a rift, and count a burning one as a wall to shove an enemy into.
- **The larger Forge** (21 m, troughs 7 m long). Is a trough now a wall of fire that keeps the four parts of the
  floor apart for too long, and is the spiked barrier before each spawn a hazard a team is shoved into in the first
  seconds of a round, where the wood chevron only gave way?
- **The Mill Quay's far banks.** A ledge 3 m wide behind 6 m of running water: a place to take a shard at a risk, or
  a moat a ranged champion fights from? Is the jump pad a way onto the orb or only a way off the ledge? With the
  quay 17 m across, is the water still close enough to matter in a fight on the street (less of it lies within a
  shove of a bank than on the 13 m quay)?
- **Which lab mechanic gets the next arena?** Not yet on any arena: bumpers, mud,
  conveyors. One at a time, each as an answer to "what happens when a body is thrown here".
- Should an unused piece come back as a hazard rather than a rule: a pit as one arena's edge, with a fall that costs
  health and a respawn at the rim instead of the round?

### Online

- 2v2 online is two players against two bots ([ADR 0017](adr/0017-online-coop-vs-bots.md)). Next: 2v2 between
  people, 3v3, picking the ally's and the opponents' champions instead of drawing them.
- Not built ([ADR 0051](adr/0051-authoritative-server.md)): a second region
  (rooms in a shared store, or a code that names its region), a binary codec, lag compensation if it is needed.
- The P2P rooms: two players behind strict NATs need a TURN relay ([ADR 0050](adr/0050-signaling-relay-on-fly.md)).

### Mastery

- **Unlocks for levels** ([ADR 0070](adr/0070-champion-mastery.md)): alternative abilities or new EX versions. They would
  be the first thing in the game that one player has and another does not, against "no farming, no levels" in the
  vision. If they come: another way to play and never a stronger one, early (levels 3–10, not 20), and perhaps open to
  all in private rooms. Each is also a kit to balance and for an opponent to recognise at a glance.
- The frame for the portrait at level 20: its drawing.
- A rating of players on champions: put off. With few players, one rating a champion would be noise for a long time.

### Other

- The game's final name.

## Rules found odd while every text was checked against the sim

The kit sheet's details say what the sim does now; each of these is the owner's to keep or change (and then its line too).

- **An enemy shove moves a planted Standard**, circle and all.
- **Senba's R answers `root` and `ground`**: it carries her, and is not a mobility.
