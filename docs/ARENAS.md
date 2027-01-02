# Arenas

What every arena shares, what stands on it and what each thing does to a body thrown into it, the fog of war, the
mechanics lab, the six arenas and sudden death. Numbers live in `packages/content/src/arena.ts` (`arena`, `rules`,
`OBSTACLES`), `arenas.ts` (the layouts) and `lab.ts` (the surfaces and the lab).

## The stone arena

Every arena is a slab of stone with a wall round it, the orb in the middle and sudden death at the end.

- **The wall**: a circle, a regular polygon or a rectangle, by layout ([ADR 0018](adr/0018-arena-shapes.md)). Left out,
  a circle of `arena.radius` (18 m) with spawns at `z = ±12`; only the tests' ground uses that.
- **Stone does not break, wood does** ([ADR 0012](adr/0012-solid-arena-six-buttons.md), [ADR 0016](adr/0016-wood-breaks.md);
  "Obstacles"). There is no fall: no hole opens in the floor and the wall never gives way.
- **The floor** is laid out in 469 tiles (`arena.floor`: a centre and 12 rings). The grid has no health: it is only
  what a layout paints its surfaces on ("Mechanics lab").
- **The dais**: a plate of dressed stone in the middle (`orbDais`, 3.5–5.6 m by arena), where a team **charges its
  energy** (`GAME_DESIGN.md` "Objectives"). Its ring of 24 runes is the **orb's clock**: they light one by one as the
  orb's spawn comes closer, blink for the last 3 s and all burn while it is out (`render/OrbClock.ts`). The edge
  lights in the holding team's colour. When both teams stand on it, the line breaks into ivory arcs and charging
  stops. Blue light runs in along the stone joints before the orb appears, then spreads out from the middle.
  When the orb breaks, the runes fade together. A blue-white flash, a ripple and fans of sparks mark the spot
  where it broke. Two glints sweep around the ripple. The blue and ice-white sparks curve in the same
  direction, with the finer ones turning a little further as they fall.
  The camera shakes briefly, less at a distance.
- **The orb** (the centre) appears at **15 s** with **40 HP** in a duel (+10 for each champion a team has beyond the
  first: 50 in 2v2, 60 in 3v3). It blocks movement and projectiles. The **last hitter** gets **+20 HP and +25 energy**.
  It comes back 20 s after it breaks, in the centre. Its halo pulses faster at low health. A hit on the crystal
  makes it flash. In flight it trails light and sheds a ring when it hits a fighter (`render/OrbGlow.ts`).
  - **It moves.** Whatever shoves a champion shoves the orb **1.5× as far** (and further again on ice: the floor's
    knockback factor where it lies); a hook drags it in to its stop distance. A hit that does not shove only damages
    it. It slides, slows (friction 7 m/s²) and bounces off walls, crates and the arena wall.
  - **It is everyone's enemy.** What hurts, shoves or drags an enemy champion does it to the orb, whichever side does
    it: a barrel's blast, a crate sent flying, a burning zone or a firewall of either team, a burn (it keeps burning
    as a champion would; the orb has no other status), a whirl or a well that drags, a crease that folds it over, a
    blow through a circle; and what a button does once it has struck an enemy it does once it has struck the orb
    (Aria jumps off it to a hurt friend, and from a friend to it when it is the nearest enemy; Tteokbokki bursts where it
    hits it; a Moonpollen cloud gives it what it gives an enemy; the Long Quill nails it into a wall within reach behind
    it; a blow that heals its dealer heals them off it; Chanchu's Tongue hurts it, then swallows it instead of dragging it; Axe Throw sends the Hound to pounce on it and bite it). What it is not: something that only answers a blow (a counter), springs on one who walks
    in (an ambush), or picks a champion by itself (a companion's own attack, a pounce); a line on the floor it would
    have to cross; the arena's own hazards.
  - **It rams.** Faster than 4 m/s, it hits the first enemy of whoever moved it: **10 damage and a 3 m knockback**
    along its way, credited to the shover (a ram into a wall is a slam). The shover's allies are not hit. Numbers in
    `rules.orbPush`.
- **Shards**: four small pickups away from the middle, two of health and two of energy (`GAME_DESIGN.md` "Objectives").
- **Which arena**: picked in the menu; online, the host's pick is played (`MatchConfig.arena`, `classic` when left out).
- **Sudden death** from **30 s** ("Sudden death" below).

## Obstacles

One rule: **stone, concrete and the hedges do not break; wood does, and so does what an ability puts up**
([ADR 0016](adr/0016-wood-breaks.md)). Each kind is a row of `OBSTACLES` (`packages/content/src/arena.ts`): its `body`
(hard, soft or springy), whether it breaks, is tall (cuts sight), moves, is spiked, lets shots through
([ADR 0041](adr/0041-solid-bodies-and-strong-shoves.md)). A new obstacle is a row, not code.

| Kind | Body | What it does |
|---|---|---|
| **Concrete** walls (0.7 m thick, taller than a champion) | hard | Block movement, projectiles and **sight** ("Fog of war"). Stand all match. |
| **Stone** pillars and columns (round) | hard | As concrete. On the Stone Arena's flanks, the Forge, the Mill Quay (its guardians) and the Press. |
| **Hedges** (3 m long, in a waist-high stone planter) | hard | Block movement and **sight**, and a body shoved into one is **slammed** against its stone; but **shots go through** its leaves (`shotsPass`): a hedge hides who is behind it, never protects him. They do not break. On the Stone Arena and the Mill Quay. |
| **Wood** barriers (low, **60 HP**) | soft | Block movement and projectiles, **not sight**. Everything that hits one damages it (a projectile it stops, a blow or blast that reaches it, a body thrown into it: 20). At 0 it is **gone for the round**. It darkens and sags slightly as it wears. |
| **Spiked** walls (low) | hard, spiked | An iron-bound beam: low like a barrier, but it does not break, and a slam into it deals **+10**. On the Forge (in its flank pockets and before its spawns) and the lab. A layout can make the whole arena wall spiked (`spikedWall`: the Frost Gates, the Press). |
| **Bumpers** | springy | Touching one kicks you **2.2 m** away (a weak shove, so a wall beside it stuns nobody); a body shoved into one bounces **4.5 m** instead of slamming. On the lab and Thunder Court. |
| **Crates** (**40 HP**) | soft | Pushed by a shove, pulled by a hook. Faster than 3.5 m/s, a crate bumps the enemy it hits as wood does a body thrown into it: **5 damage and a fading 60% slow over 0.6 s** (`rules.bump`), no knockback; the orb takes the 5 damage. Everything that hits one damages it; a broken crate is **gone for the round**: ammunition that runs out. |
| **Powder barrels** (**40 HP**, no health bar) | soft | A crate that blows up. Hurt down to **20** it **catches** and burns the rest away in **2 s** (10 a second); whatever hurts it meanwhile burns it down sooner, and at 0 it explodes, **at once** if all 40 go in one go (a heavy blow, two blows in a tick). Burning, it can still be pushed, thrown, lifted. The blast, **3.5 m**: **15 damage and a 4 m knockback** to everyone, both teams, and the orb, and 20 to crates, raised walls and other barrels (a whole barrel in it catches; one already burning low goes off with it). Credited to whoever last moved or struck it, so shooting one beside an enemy is your blast. It is **lighter than a crate**: every blow that hurts it rolls it at least **3.4 m/s** away (about half a metre; a nudge rams nobody), and it rolls on 90% of a crate's friction. It is drawn as a red powder keg (a model, shoulder high, as wide as its body), its fuse bent off to one side. What it shows instead of a bar: only whether it burns. Burning, the tip of its fuse flames, a white-hot core with a halo, larger as it burns down; the steady outer edge on the floor marks the full reach and the inner front advances as the fuse burns. Reduced motion replaces the flashing with a steady glow. **Four on every arena**, two mirrored pairs, each laid where its blast throws a body into something (a wall, the fire, a gate, the water, the spikes), never by a spawn or on the dais. |
| **Raised walls** (**40 HP**) | hard | Put up by an ability (Krom's Raise Wall and Colosseum). Stand a few seconds, block both sides **and sight**, can be broken and slammed into, then come down. |
| **Furrow** | hard, ground only | Opened by Krom's Fault Line: solid to a body on the ground, passed over by shots, sight and what leaps or flies. |
| **Stake** | hard, tall | Driven in by Atrax's Grapple Stake: slammed into like stone, stops shots, can be perched on; it breaks. |

**Why.** A wall that might not be there cannot be planned around: stable geometry makes slams and the fog learnable,
and a long round does not run out of things to slam into. The material is the rule a player sees, "wood breaks, stone
stands", with no exceptions; and the barriers are cover a round should be able to open.

What a shove into each body ends in (a slam into what is hard, a bump into what is soft, a bounce off a bumper;
a weak shove under 2.25 m is only stopped) is one rule for every arena: [MECHANICS.md](MECHANICS.md) "Knockback and the
slam".

Every obstacle answers one question, **"what happens when a body is thrown into me?"**: a wall or a hedge stuns, wood
gives, spikes hurt more, a bumper bounces, a crate flies on, a rift burns. A new arena object is a new answer to it, not
a new system.

## Fog of war

What is behind a wall is not seen, as in Battlerite: a wall is where contact is broken, a cooldown is waited out and
an ambush starts. And nobody sees further than about a screen: what is across the arena is dark until someone goes to
look ([ADR 0006](adr/0006-fog-of-war.md)).

- **A team sees** whatever any of its living champions or companions on the field has a straight line to **within
  19 m** (`rules.vision.range`): about a screen, a little more than the longest shot. From a spawn the far side of an
  arena is unseen; a shot out of the dark is seen coming, but not who fired it. A blinded eye sees as far as its blind
  says.
- **Sight is cut by** what is tall: concrete, stone, hedges, raised walls, stakes (nobody inside a Colosseum is seen
  from outside). Wood barriers, spiked walls, crates, the orb and the arena wall are seen over. The fog an arena starts
  with is the fog it ends with; a raised wall hides only while it stands.
- **Above the walls, nothing cuts it**: a unit under a status that is `overWalls` (Atrax up on a perch) sees
  everything within its reach, walls or not (and its side with it), and is seen over the walls by every enemy eye
  within reach.
- **Hidden**: the enemy's model, the bars and the status over its head, and the off-screen arrow. A mark in its colour
  fades where it was last seen. **Not hidden**: its health in its frame at the side of the screen
  (`GAME_DESIGN.md` "Readability rules"): the frame says how the round stands, not where anyone is.
- **Effects on a hidden champion are hidden with it** (a shield's shell, a blink's flash at an end not seen); a blast
  that deals damage is a danger and is not.
- **Never hidden**: projectiles, ground telegraphs, rifts, sounds; a telegraph may give away a cast behind a wall. A
  shot's line (a skill-shot, a fan) is its caster's aim, not a danger on the ground: drawn for the caster alone,
  as Battlerite's aim preview (`seesWindUp` in `render/telegraph.ts`). What lands on a place is drawn for everyone.
- **A hit reveals both ends for 1 s**: whoever deals or takes damage is seen wherever it stands (damage over time
  reveals only its victim).
- **The unseen floor is darkened lightly**, with a soft edge about 2 m wide; where distance ends sight, it darkens over
  the last 4.5 m of the reach, and an enemy is seen to the end of it (`render/Fog.ts`). The fog is lifted between
  rounds, and a team with nobody left standing sees everything.
- **Tall grass** hides a unit in it from enemies further than 3 m (a surface: "Mechanics lab").
- **A veil** (Broth Steam, Fake Out's step) hides a champion from every enemy eye however close it stands: walking up
  to it does not give it away. A direct hit, another ability or a `revealed` status does; so does a companion with a
  `revealRange` (the Owl, 6 m), the one eye that makes out a veiled champion within its reach.
- Bots play by the same rule: they do not aim at what they do not see, and go to where the enemy was last seen or
  heard.

Numbers in `rules.vision`; the rule is `visibleTo` in `packages/sim/src/vision.ts`.

## Mechanics lab

A layout of the training range for trying floor surfaces and interactive objects by hand before an arena is built
round them. The range opens on it; **6** (or the panel's "Mechanics lab") switches between the lab and the arena's own
layout and resets the range. It stands inside the picked arena's wall, so it exists only on an arena at least 18 m to
its nearest wall (the Stone Arena, the Forge, the Frost Gates and Thunder Court); on the Mill Quay and the Press **6** only resets the
range. A real match never has it. Data in `packages/content/src/lab.ts` (surfaces, layout) and `rules.bumper`,
`rules.spikes`, `rules.barrel`, `rules.rifts`; scenarios in `packages/sim/src/lab.test.ts`.

**Surfaces** apply to whatever has its centre on them and is on the ground, and never change during a match. A layout
paints them on the floor's tiles (a patch paints every tile whose centre it covers), or as exact shapes with
`exactSurfaces` (the Mill Quay). A layout's own `floor` says what the rest is (the Frost Gates: ice).

| Surface | Effect |
|---|---|
| Ice | Speeding up and stopping take 7.2× as long (a run let go slides 0.9 s, 2.7 m); a shove that starts on it goes **×1.75**, and a champion whose shove ends on it **slides on** at 6 m/s, slowing as a run does (a slam stops it dead; its player can steer against the slide); crates slide (friction ×0.15) |
| Shallow water | Speed ×0.85; puts a burn out; a shove ×0.8 |
| Canal | Shallow water that **carries** everything in it 2.5 m/s downstream (not a body being shoved); crates until they beach |
| Mud | Speed ×0.6; a shove ×0.5 |
| Hot stone | Burns 4 a second while you stand on it, and for 1 s after |
| Conveyor | Carries units and crates 2.5 m/s along its arrows (not a body being shoved) |
| Tall grass | A unit in it is unseen by enemies further than 3 m (like a veil; a hit still reveals it) |

**Objects:**

- **Bumper** and **spiked wall**: as in "Obstacles".
- **Powder barrel** (an explosive crate, 40 HP, no bar): hurt down to 20 it catches and burns out in 2 s, sooner if
  struck again, at once if all 40 go in one go (it can still be pushed, thrown, lifted while it burns); then it
  explodes: radius 3.5 m, **15 damage and a 4 m knockback** to everyone (both teams), 20 to crates and raised walls
  (another barrel catches). Credited to whoever last moved or struck it. A blow that hurts it rolls it half a metre.
- **Portal pair** (two-way): whatever enters one ring (units, crates, projectiles) comes out of the other at the same
  offset and velocity, and must leave the ring before a portal takes it again. Leaping and floating champions pass
  over; sight does not go through. Drawn as an oval standing over the ring (Омут: a dark well under a slow spiral of
  the pair's light), as wide as the ring is across, its face to the camera and its top leaned back 25°; the ring
  itself is not drawn. A passage flashes both ovals for half a second and bends them where it crossed.
- **Jump pad**. A champion, ground companion, crate, barrel or orb touching the plate starts a **1 s** timer.
  The plate sinks and an amber ring fills. The piston then lifts everyone still touching it, including late arrivals,
  toward the spot indicated by the arrow. Stepping off leaves the timer running. Each champion lands with a blow.
  Nearby enemies and the orb within **2.5 m** take
  **10 damage** and are thrown **3 m** away from it (a strong shove: one stopped by something hard is a slam, by
  something soft a bump), crates and barrels there are sent off (`rules.jumpPad`); the floor cracks under it (held
  1.5 s, gone over 1.5 s). Drawn as a round plate of dressed stone in a bronze rim, two chevrons on its sunk face.
  Each pad is 3.1 m across in the lab and the Stone Arena, 2.9 m on the Quay.
- **Rift**: a crack in the floor on a clock for the whole round: **dormant 4 s → sparks 1.5 s → eruption 0.9 s**. While
  it erupts, whoever stands on it takes **8 damage every 0.3 s** and a 30% slow for 0.6 s; leaping or flying over it
  is safe. Rifts hit both teams and companions, and nobody is credited (`rules.rifts`). The Forge is built on them.

**Layout**: stations round the dummy at (0, −4): ice with a crate on it in the west, water and the first portal
north-west, mud and hot stone south-west, a rift in the east, a conveyor north-east, grass and the second portal
south-east; behind the dummy a spiked wall between two bumpers; two pads across the range; three barrels and two
plain crates; a health and an energy shard behind the player's spawn. Not symmetric: it is a test bench.

Open: arenas still to build from what proves itself here, one signature mechanic each: a grass thicket (cover from
grass instead of concrete), a pinball arena (bumpers, a spiked rim).

## Arenas

Every arena shares the floor's grid, the orb and sudden death (`arena` in `packages/content/src/arena.ts`). Its own
**layout** (`arenas` in `packages/content/src/arenas.ts`, [ADR 0010](adr/0010-arena-layouts.md)) says what the floor is
made of, what stands on it, where its rifts run, the wall's shape, whether the whole wall is spiked and where the teams
start ([ADR 0018](adr/0018-arena-shapes.md)). Layouts are point-symmetric, structure for structure and rift for rift;
`content.test.ts` and `packages/sim/src/arenas.test.ts` check it, with clear spawns and room to walk. What an arena is
drawn as is its look ([ART_STYLE.md](ART_STYLE.md) §8, `render/arenaLook.ts`).

An arena has **one signature mechanic**, and it is a new answer to a question the game already asks (what the ground
and the obstacles do to whoever fights over them), not a new system of rules. An arena is variety, not the game's
identity: each one costs bot work and readability, so they come one at a time, from what proved itself on the lab.
An arena's hazard is in its layout, never a rule of every fight.

A kit's sim tests are not played on an arena but on `testGround` (`packages/content/src/testGround.ts`, an old Stone
Arena frozen on the 18 m circle, never shown or drawn): the arenas are level design and change
([ADR 0043](adr/0043-test-ground.md)).

### The Stone Arena

`classic`. **No signature mechanic**: the plain arena, where every kind of cover is found doing its one thing, and
where a player learns what a wall, a column, a hedge, a barrier and a crate are.

```
                 ___________ spawn ___________            spawn  15.5 m out; ═ wood barrier 9 m out
              ╱   e ┃          ═    c         ╲          H  hedge (hard, tall: hides, slams, shots pass)
            ╱     ┃                      ▌ h    ╲           against each side of a flank's column
           │  c                       ▌          │       ▌  whole concrete wall, 7 m (health side)
          │      H                       H     O c │     ┃  breached wall: two pieces, a 2 m gap (energy side)
          │      ●       ·( orb )·       ●         │     ●  stone column, one on each flank, 11 m out
          │c O   H                       H         │     O  jump pad, by the wall; · where it lands
           │          ▌                       c  │     c  crate; h e  shards, a step behind the diagonal walls
            ╲    h ▌                      ┃     ╱
              ╲______ c    ═          ┃ e ____╱
                          spawn
```

- **A circle of 22 m**; the spawns 15.5 m out. Everything stands a metre further out than on the 21 m circle it had:
  the room was made between the structures and the middle.
- **The dais** (5.6 m) is bare, and so is the floor round it: nothing stands in the middle.
- **A line across each flank**, 11 m out: a stone column with a hedge (3 m) against it on either side, a whole line
  8.4 m long with no gap. Its hedges hide what is behind them and slam like the column, but shots go through them:
  the line cuts sight and the walk, never the fire.
- **A jump pad on each flank**, 18.5 m out and 3.5 m along it, by the wall beside the hedge on its team's side: it
  launches its occupants after 1 s over that hedge onto the dais, beside the orb (1.9 m from the middle), in 0.85 s, and
  the landing's blow (10 damage, a 3 m shove, 2.5 m round) reaches the orb where it stands: a way to the orb from
  the flank, over a line that can only be walked round.
- **A wall across each diagonal** (16.8 m out), a shard a step behind it: on the health diagonal a whole wall of 7 m,
  on the energy one a **breached wall**, two pieces with a 2 m gap, so its shard is seen and fought over.
- A low wooden barrier 9 m before each spawn; four crates, one beside each spawn and one on each flank against the
  wall.
- **Four powder barrels**: one by the inner face of each breached wall, at its flank end, so whoever goes through the
  gap passes it; one beside each flank's column on its wall side, so a blast there throws a body into the column. The flanks
  are where the barrels are; the middle and the walks round the whole walls to the health shards are clear.

### The Forge

`forge`. One signature mechanic: **fire in the floor.**

```
            ____________spawn____________
           ╱              ·              ╲         ▓  spiked wall: one before each spawn, one deep
          ╱   e          ▓▓▓          h   ╲           in each flank pocket
         ╱      S ~~~~~~~╲     ╱~~~~~~~ S   ╲       ~  trough (a spoke of fire, 6.3 to 13.3 m out)
        ╱          ▌▌▌▌▌       ▌▌▌▌▌         ╲      ▌  anvil wall along its trough (concrete)
       ⟨   ▓   c      ·  (orb)  ·      c   ▓  ⟩     S  furnace pillar closing the trough
        ╲          ▌▌▌▌▌       ▌▌▌▌▌         ╱      h e  shards, behind the pillars
         ╲      S ~~~~~~~╱     ╲~~~~~~~ S   ╱       c  crate
          ╲   h          ▓▓▓          e   ╱        ·  ways to the orb clear of fire
           ╲______________·______________╱
                        spawn
```

- **A hexagon**, 21 m from the centre to each side (24.2 m to a corner), a flat side behind each spawn and a corner on
  each flank: the floor of the Stone Arena, a third more than the 18 m it had. The teams start 14.5 m out. The middle
  is where it was: the room was made by running the troughs further out, so the fire grew with the floor. Nothing
  stands where the Stone Arena has something of its kind.
- **Four troughs** run out from the dais like spokes, 30° either side of the east-west axis, straight, from 6.3 m to
  13.3 m out (7 m each), **a metre of fire wide** (narrow enough to step over in a stride, wide enough that a body
  stunned against the wall beside it burns). They part the floor into a wide part before each spawn (120°) and a
  narrow pocket on each flank (60°). A trough is a rift ("Mechanics lab"): **dormant 4 s → sparks 1.5 s → eruption 0.9 s**, 8 damage every
  0.3 s and a 30% slow. The warning is sparks out of the crack, nothing laid on the floor; where the fire reaches is the
  trough's iron frame, painted into the floor.
- **They erupt in turn**: opposite troughs together, the two pairs half a cycle apart (3.2 s), the first 2 s into the
  round. There is always one pair about to go.
- **No fire lies on the straight ways**: from a spawn to the orb and from a flank to the orb. To go from one part of
  the floor to the next is to cross a trough, go over the dais, or round a trough's far end past its pillar.
- **An anvil wall stands along each trough** (concrete, 5.6 m long, 1.4 m to one side of it; the same side all the
  way round, a pinwheel): a body shoved across the trough into it is stunned with its feet on the trough's edge. That
  is the arena's play: bash them across the fire into the anvil. The walls cut sight.
- **A furnace pillar** past each trough's far end (15 m out), and a **shard** behind it against the wall (17.4 m out):
  health behind the north-east and south-west pillars, energy behind the other two.
- **A spiked wall deep in each flank pocket** (x = ±18), and **one before each spawn** (4 m long, 9.6 m out, across
  the straight way to the orb): it is low, so shots pass over it, it does not break, and a body shoved into it is
  slammed on its spikes; the way to the orb is round either end of it. The Forge has no wood barrier. Two crates, one
  in each flank pocket.
- **Four powder barrels**: one in each flank pocket, across the way to the spikes from its crate; one by the outer end
  of a trough on each wide part, a blast away from the fire.
- **The dais** is 4.2 m: the troughs begin two metres outside it.
- At sudden death the void's last circle (6 m) leaves the fighters on the dais and the inner ends of the troughs.

### The Frost Gates

`frost`. One signature mechanic: **the corners go through.**

```
               ╱‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾╲              ‾╱╲  the wall, spiked all round (icicles)
          (2) ╱      ▒▒ spawn ▒▒   ╲ (1)          (1) (2)  gates: a portal pair each, opposite corners
            ╱  e      ═══════     h  ╲            ▒  stone under packed snow (does not slide)
           │      c             c     │           ═  wood barrier (low)    c  crate
           │   ▌       (▒orb▒)      ▌  │           ▌  ice wall (concrete: cover, fog of war)
           │      c             c     │           h e  health / energy shards, before the gates
            ╲  h      ═══════     e  ╱            everything else: ice
          (1) ╲      ▒▒ spawn ▒▒   ╱ (2)
               ╲_________________╱
```

- **An octagon**, 17 m from the centre to each side (34 m across, 18.4 m to a corner). Spawns at `z = ±13`.
- **Ice from wall to wall**, but for packed snow on stone: the dais (4.5 m) and a pad round each spawn. On ice a shove
  carries 75% further and ends in a slide, so a fight drifts toward the wall and the corners.
- **Four gates**, one in each diagonal side (rings of 1.5 m, 14.4 m out on the diagonals): opposite gates are a portal
  pair (north-east ↔ south-west, north-west ↔ south-east; each pair drawn in its own colour). Whatever goes into one
  comes out of the other at the same offset and still moving the same way, which is back across the ice toward the
  middle: a body shoved into a corner does not slam, it comes out of the opposite corner sliding at the thrower's
  ally. A ring ends short of where a body's centre stops against the wall, so a body thrown into a corner goes through
  the gate before it reaches the wall. Shots fly through too.
- **The whole outer wall is spiked** (`spikedWall`): a slam into it anywhere deals +10 more (`rules.spikes`). The gates
  are the only stretch of the edge that does not hurt.
- **Two ice walls** (concrete, x = ±8.5) beside the middle cut sight between the flanks; **low wood barriers** before
  the spawns; **two crates**, which slide far on the ice.
- **Four powder barrels**, which slide as far: one behind each ice wall, toward the spiked side; one on each energy
  diagonal, just inside its shard, so a blast there sends whoever takes it sliding toward the gate behind.
- **Shards** on the diagonals in front of the gates, at (±8.5, ±8.5): whoever goes for one stands a shove from being
  sent across the arena.

### The Mill Quay

`quay`. One signature mechanic: **the canals carry.**

```
 ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ houses ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓     ▓  houses (they close the courts in, and the
 ▓▓▓▓▓▓ ───h───────O──────────────────────e───── ▓▓▓▓▓▓        canals and the far banks at their ends)
 ▓▓▓▓▓▓ ~~>~~~~~~~~>~~~~.________.~~~>~~~~~~~>~~ ▓▓▓▓▓▓     ─  far bank, 3 m wide, past each canal
 ▓           ▌        ╱ H        H ╲    ═══           ▓     ~  canal, 6 m wide, knee-deep, 2.5 m/s
 ▓ A         ▌        │ S  (orb)  S │        ▌      B ▓     ▌  wall across half the street (concrete)
 ▓           ═══      ╲ H        H ╱        ▌         ▓     ═  market stall along the bank (wood), two
 ▓▓▓▓▓▓ ~~<~~~~~~~~<~~~~`‾‾‾‾‾‾‾‾´~~~<~~~~~~~<~~ ▓▓▓▓▓▓     S  guardian (a statue: stone); H  hedge against it
 ▓▓▓▓▓▓ ─────e──────────────────────O───────h─── ▓▓▓▓▓▓     h e  health and energy, on the far banks
 ░░░░░░░░░░░ low wall, the lower town's roofs ░░░░░░░░░░     O  jump pad: over the canal onto the dais   A B  spawns
```

- **A street, not a ring**: a rectangle 60 m long and 35 m across ([ADR 0025](adr/0025-streets-and-scenery.md)); the
  street from court to court is 43 m. The teams fight along the screen rather than up and down it. It was 23 m across:
  the quay and the canals are a third wider, and a bank was added past each canal.
- **The quay** is the middle 17 m; a **canal** 6 m wide runs along each side of it, from court to court. Whoever stands in
  the water is **carried 2.5 m/s** along the quay, slowed 15%, has a burn put out and is shoved 20% less far. A body
  being shoved is not carried; crates are, until they beach.
- **The two canals run opposite ways** (the far one east, the near one west): shoved into one, a body is delivered to
  its enemies; into the other, it is taken out of the fight toward its own end.
- **A far bank past each canal**, 3 m wide, from court to court, against the houses on the far side and the low wall on
  the near one: a ledge between water and a wall, reached by wading. Every shove there ends in the canal or in a slam.
- **The shards lie on the far banks**, 1.2 m from the water: on the far bank health 16 m toward the west end and
  energy 12 m toward the east one, on the near bank the other way round. Each team has one of each on its own half,
  each across a canal: the health one across the canal that carries it forward.
- **A jump pad on each far bank**, 7 m along it on the side of its health shard: after 1 s it launches its occupants over
  the canal onto the dais, beside the orb (1.9 m from the middle), in 0.8 s, and the landing's blow reaches the orb
  where it stands ("Mechanics lab", the jump pad). The pad spans nearly the whole ledge. A fighter passing it
  can step off before it fires.
- **A round mill yard** (11 m) widens the quay in the middle, with the dais (4 m) on it; it leaves 3.5 m of water past
  it on each side.
- **Two guardians** (stone statues, 1.5 m in radius) stand on the street's line at the yard's edge (x = ±10), each
  between a court and the dais, **a hedge (3 m) against each on either side**: a whole line 8.8 m long across the
  middle of the street, as on the Stone Arena's flanks. It hides what is behind it and slams, shots go through its
  hedges, and the way round it is 4 m of street at either end.
- **A wall across half the street** 15.5 m out on each side (concrete, 7.5 m from the bank to a metre short of the
  middle): the far half on the west side, the near half on the east. With the guardians, **no straight shot runs from
  court to court**; the canal beside a wall is a way round it, with the current or against it.
- **Two market stalls** (wood: they break) stand along the banks, their counters running with the current, 2 m in
  from the water and 16.5 m out, one in each of the two quarters of the street that no wall stands in (a stall
  between a wall and the yard left bots and bodies nowhere to go). The layout is point-symmetric (neither team is
  favoured), but not a mirror image side to side. A stall takes the shove that would have ended in the water.
- **A dead-end court at each end** (from x = ±21.5), 8.5 m deep and as wide as the street, closed in by buildings:
  **a team starts there** (x = ±26.5). **No gate stands before it**: the street runs into the court on one floor,
  and no wall juts into the way out (a gateway's jambs caught whoever came out along the side). The court's
  buildings close the canals and the far banks at their ends.
- **Six crates** on the street: two on the yard each side of the dais, one beside each stall.
- **Four powder barrels**: one behind each street wall, on its court side, so its blast throws whoever stands there
  into the wall; one on the yard's rim over each canal, the water past it. The canals carry them as they carry crates.
- **The camera keeps to the arena** (`cameraKeep` in the look), so the view does not slide off into the town. The
  arena is wider than the view is deep: from one bank the other is off the screen.
- **No mechanics lab**: the training range opens on the quay itself (17.5 m to its side walls, kept under the 18 m
  the lab needs).
- At sudden death the zone closes from the corners (35 m), and the last of a long round is fought on the yard.
- Bots know the quay only as floor and wall: they do not yet avoid the current, use it, or shove an enemy into it on
  purpose; they wade to a shard on a far bank as they walk to any shard, and take a jump pad only by stepping on it.

### The Press

`press`. One signature mechanic: **the walls close in** ([ADR 0044](adr/0044-the-press-walls-that-close-in.md)). The
hall has a painted flagstone floor crossed by iron rails and a gear inlaid at its centre. It reuses the rift warning
and stone break sounds. The layout still awaits playtesting and a bot batch.

```
                N  end wall: spiked, stands
   x=-14 ┌────────────────────────────────┐ x=+14
         │▲            spawn             ▲│      ▲  spiked wall; the side ones are plates on rails
         │▲         [===wood===]         ▲│      ═  wood barrier (low), 9.5 m out
         │▲  c                       c   ▲│      ■  stone pillar (6.5, 4)
  moves →│▲      ■               ■       ▲│← moves   ▌  concrete wall on the flank, x = ±9.5
         │▲   ▌        (orb)        ▌    ▲│      c  crate;  a shard a step behind each pillar
         │▲      ■               ■       ▲│
         │▲  c                       c   ▲│
         │▲         [===wood===]         ▲│
         │▲            spawn             ▲│
         └────────────────────────────────┘
                S
```

- **A hall**: a rectangle 28 m across and 36 m long, the teams 13 m out toward its two ends. The whole wall is
  **spiked** (+10 on a slam, as on the Frost Gates). The dais is 3.5 m.
- **Until sudden death it is a hall with spikes on its flanks.** At sudden death, **instead of a void, its two side
  walls close in**, a step every 10 s: to 11.5, 9, 7, 5 and 3.5 m from the centre, the last leaving a corridor 7 m
  wide. Each step is **warned for 1.5 s** with a red band and the rift warning sound. Chevrons point inward
  and a bright line marks where the wall will stop. The band narrows as the walls move at **5 m/s**, slower than a run (`rules.press`, `ArenaLayout.press`). Whoever is free to walk gets out of
  the way.
- **Whoever stays in a wall's way is struck once a step**: a slam into the wall, the rule's own (10 damage, +10 for the
  spikes, a 0.6 s stun), credited to nobody. So the play is to hold an enemy in the band as the wall comes: a stun, a
  root, a wind-up. One up on the wall on a perch is brought down and struck; one in the air is passed over and lands
  inside.
- **What stands where the walls pass is crushed** and gone for the round: the crates by the side walls and the
  concrete on the flanks at the second step, the pillars at the third. Its four **powder barrels**, in the flank lanes
  past the ends of the concrete walls, by the spiked side walls, are crushed by the first step (crushed, not set off). The shards go with the second step. The barriers
  before the spawns and the dais are inside what the press leaves.
- **A shard a step behind each pillar** (±8.4, ±5.3), toward the spiked wall: health on one diagonal, energy on the
  other. They lay before each team's own barrier, 9 m from its spawn and 24 m from the enemy's, where nobody had to
  give anything up for them.
- **The zone still closes**, from the corners, and still hurts outside it, but **no void follows it**: with the sides
  closed in, it eats the corridor from its two ends and ends the round.
- Bots step out of a warned band, as off a rift about to erupt; they do not yet hold an enemy in it on purpose.
- **No mechanics lab** (it is narrower than 18 m to its side walls).

### Thunder Court

A mountain temple with a clear path to the orb and open flanks. A regular octagon measures 37 m across
the flats. The teams start 12.5 m from the centre. Four stone screens 0.7 m thick hide the approaches to the drums.
Both left and right exits behind each drum stay open. A pair of powder barrels sits along each outer route.
Four crates give the flanks something to throw: one beside each spawn, one between each drum and the wall.

**Echo.** A damaging strike on either drum starts the pair's shared 5 s cooldown. The opposite drum lights up
gold and hums for 0.8 s. A wave 5 m wide then sweeps back to the struck drum in 0.7 s.
Watch the drum for the warning and sidestep or go airborne to dodge the wave.

- The wave shoves both teams and their ground companions 3.6 m. The orb slides 5.4 m. The strike earns
  credit for the shove. The wave itself deals no damage. Each body can be swept once per wave.
- Both drums keep their usual 2.2 m kick on contact and 4.5 m bounce on impact throughout the cooldown.
  Contact alone never rings the pair. The bands dim and a dark arc on each drum shrinks until both are ready again.
- The layout supplies the reach. Timing and displacement come from `rules.echo`. The simulation tracks the
  strike and its contacts in `MatchState.echo` and clears it when the void takes the drums or the round resets.
  The lab keeps its ordinary bumpers even when it shares this court.

## Sudden death

**The rule.** From **30 s** into a round, the safe zone shrinks by **0.3 m/s** from the farthest point of the wall (a
circle's radius, a polygon's or a rectangle's corner) **until there is none left**. Outside it: **5 damage every 0.5 s**.
A second circle follows it **6 m further out** and stops with it, 6 m round the middle where the orb is: beyond it is
the **void**, **25 damage every 0.5 s** in place of the zone's 5, and what stood there (crates, barriers, concrete,
raised walls; the shards from the moment it reaches them, a fallen champion's essence for good) is **out of the fight**, gone without breaking, until the
next round brings it back. An obstacle goes once the void has passed all of it. The arena's own wall stays (nobody
lives long enough out there to reach it). Numbers in `arena.suddenDeath`; the sim in `packages/sim/src/hazards.ts`.

Why: it ends rounds that drag on. It pushes the fighters together, into the middle where the orb is, and in the end
leaves nowhere safe: whoever is ahead on health wins the last seconds. No arena has anything standing inside the
void's last circle: by then every wall has gone into the void, and the fight is in the open. The Press closes its walls
instead of opening a void ("The Press").

**The look** ([ADR 0053](adr/0053-sudden-death-in-the-toon-patch.md)):

- **Limbo.** Outside the safe zone whatever is drawn toon (the floor, walls, crates, champions) loses its colour to a
  cold blue-violet monochrome, darker the further out, under a dark mist that drifts over the ground. The zone's edge
  is a thin pale line with a faint violet glow.
- **The void.** The floor ends in a ragged edge of violet light; past it is space, stars and a nebula seen through
  the floor, with parallax. What stands there is eaten by the same burning lip; the scenery round the arena and the
  arena's wall go the same way as sudden death starts.
- **Bodies are never eaten.** A champion or a companion in the void is a dark silhouette with a rim of violet light,
  so a fighter out there is always seen; a champion who dies there melts into it.
- **Dangers keep their colour**: team rings, health bars, telegraphs and every effect.
- **On the screen** (the "Status on screen" setting): standing outside the zone, the edge of the picture in the void's
  dark blue (darker past the void), the picture a little drained, a red kick on every tick of damage; inside, within
  2 m of the edge, a faint warning that grows as it comes (`render/screenLooks.ts`, `ZONE_LOOK`).
- **How it is drawn**: a patch in every toon material and outline (`render/zone.ts`) and one ring over the floor
  (`render/ZoneFloor.ts`): no pass over the frame, no mesh per object, nothing rebuilt as it closes, and nothing
  compiles when it starts. The Press's moving walls and their red bands are `render/PressWalls.ts`.
