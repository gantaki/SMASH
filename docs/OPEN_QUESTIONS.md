# Open questions and bot runs

How to read the headless bot runs, what the last batch showed, and the design questions still open. Bot batches and
the smoke run are run only when the user asks for one (CLAUDE.md rule 6).

## How to read a bot batch

A batch (`pnpm sim:batch`) is a smoke test for strong skews, not a measurement of balance. People play nothing like
the bots: a bot aims almost perfectly, kites without a mistake, never baits, does not play walls the way a person
does and repeats one plan. So a small edge becomes a lopsided win rate, and a hard counter between bots may not exist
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

## The last bot batch

**11 December 2026**, commit 11a8982 (after the Q/E/Space pass, waves A–C). Normal bots, 40 matches a pairing,
1v1 only (the 2v2 table was left out), the Stone Arena and the Forge. Overall win rates run from 1% to 93%; 62 and 64
of the 105 pairings at 85% or more. Rounds last 34 s and 35 s on average, and 48% and 45% of them reach sudden death.
Strong skews (Stone Arena / Forge):

- **The top**: Hystrix 93% / 92% (beats nearly everyone 90–100%, Pyra 90%) and Pyra 83% / 84%.
- **The bottom is the melee divers**: Grakk 25% / 26%, Gochu 7% / 8%, Atrax 1% / 0.5%. Atrax deals 90–150 damage a
  round to his foes' 200 or more; he wins only his mirror.
- **Not from the pass**: a control run at the commit before wave A (24bf19f; Atrax, Gochu and Grakk, the Stone
  Arena, 20 a pairing) gave the same table to within a few points, damage a round included. The divers' collapse came
  in with the RMB rework ([ADR 0062](adr/0062-rmb-is-the-heavy-hit.md)) or lies in how the melee bots chase; the
  bots play none of the pass's combos (the hunt's stun, the slide to the Anchor, the Crane behind a shooter).

Whether ranged kits truly out-trade melee since the RMB rework, or only the bots' chasing fails, is for a playtest:
no number is tuned toward this table.

## Open questions

### The match

- **First to three.** A match is three to five rounds, each followed by the round's end and a countdown. Is that
  still "a few minutes from a link", and does a 0:2 start leave the third round worth playing?
- **Round length.** A game about position needs rounds long enough for position to matter (30–60 s). If rounds are a
  burst race once people dodge, raise health or lower damage across the board rather than adding a mechanic. The RMB
  rework ([ADR 0062](adr/0062-rmb-is-the-heavy-hit.md)) roughly doubled an RMB's damage a second on purpose: the
  playtest decides whether basic attacks give some back.
- **Is the slam enough of a payoff** (0.6 s stun and 10 damage by default)? It decides nothing alone; it buys the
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
- **EX abilities.** Is one a champion enough, and which button should a second one go on? Is Shift, under the little
  finger next to WASD, comfortable together with Space and Q? **Shift + RMB opens Firefox's own context menu**
  (Firefox does not let a page cancel it with Shift held): the modifier has to change, become rebindable or get a
  second key before the game is played in Firefox.
- **Seven buttons plus Shift**: is it still a game picked up in fifteen seconds? Do two control buttons back to back
  hold an enemy too long?
- **Readability, to look at with people**: three timers on one enemy (Tenebra), a Double the enemy is meant to mistake
  (Jana), a shot leaving a gate with no wind-up of its own (Senba), a wall perch drawn beside the wall rather than on
  it (Atrax). The colours of the newer statuses were assigned to be told apart, not approved.
- **2v2**: a Colosseum or a Maelstrom catches two. Should allies' walls block allies?
- **More companions per champion**: chosen before the match, or swapped mid-match?
- **Supports that win a duel** (`GAME_DESIGN.md` §5, "A support heals"): Trill is rebuilt that way, and the last batch
  predates it (it had him losing 98% to Atrax). Phalena is rebuilt as the healer (Moonpollen's cloud, Vigil that
  ends in a sleep); Chanchu heals through his Tongue and his Tadpole's leftover bubble, his one shove still his one
  escape (he was at the bottom of the last batch).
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
  pillars beside them too strong an anvil? Bots step off a rift but do not shove an enemy onto one.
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

### Other

- The game's final name.
