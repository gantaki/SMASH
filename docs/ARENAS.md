# Arenas

> Moved out of GAME_DESIGN.md: the arena, obstacles, fog of war, the mechanics lab, the arenas, sudden death.

## Arena

- Circular arena, **radius 18 m** (36 m across; 20 m felt too roomy for a duel). Spawns at `z = ±12`. An arena may give the wall another shape and its spawns other places (the Frost Gates: an octagon 38 m across, spawns at `z = ±13`; §2.7, ADR 0018).
- A slab of stone with a low wall around it. **Stone and concrete do not break**: the floor, the wall, concrete walls, pillars and spiked walls stand for the whole match, so the geometry a slam or an ambush is planned around is always there. **Wood does**: crates, barrels and the wooden barriers have health, and so does a wall raised by an ability (§2.2). The floor is laid out in **469 tiles**, which is only the grid a layout paints surfaces on (§2.6).
- **6 concrete walls** that block sight (**fog of war**, §2.5), **2 low wood barriers** in front of the spawns (60 HP: they can be chopped or shot down) and **4 crates**; layout in §2.2.
- **The dais**: a plate of dressed stone in the middle, 5.6 m in radius on the stone arena and 4.2 m on the Forge (`LayoutConfig.orbDais`). It is the ground a team **charges its energy** on ("Objectives" below). A ring of 24 runes carved near its edge is the **orb's clock**: they light up one by one, clockwise from the top of the screen, as the spawn or respawn comes closer (the next one kindles over its share of the wait), blink for the last 3 s, flare when the orb appears and all burn while it is out (client only, `OrbClock.ts`, from `orb.nextAt`).
- **Orb** (center): spawns at **15 s**, 40 HP, blocks movement and projectiles. The **last hitter** gets **+20 HP and +25 energy**. Respawns 20 s after being broken, back in the centre.
  - **It moves.** Whatever shoves a champion (an on-hit knockback: Flame Shield, Ebb, Long Quill, a barrel, a charge, a roll, a companion's roll or blast…) shoves the orb **1.5× as far** (and, like a body, further again on ice: the floor's knockback factor where it lies); a hook drags it in to its stop distance (no champion had a hook until December 2026; Rosmar's Harpoon drags it in now, and the kind is also tested on a test Harpoon). A hit that does not shove (a Fire Bolt) only damages it. It slides and slows (friction 7 m/s²) and bounces off walls, crates and the arena wall.
  - **It rams.** Faster than 4 m/s, it hits the first enemy of whoever moved it: **10 damage and a 3 m knockback** along its way (credited to the shover; a ram into a wall is a slam). Allies of the shover are not hit. Numbers in `rules.orbPush`.
- **Shards**: four small pickups away from the middle, health and energy ("Objectives" below).
- **Which arena**: the stone one described here, **the Forge** or **the Frost Gates** (§2.7). Picked in the menu; online, the host's pick is played.
- **Sudden death** from **30 s** (ends rounds that drag on; see below).

**Sudden death** is the zone and, behind it, the void: the safe radius shrinks by 0.3 m/s from 18 m (from the corners, 20.6 m, on the Frost Gates) **until there is none left** (60 s on the stone arena). Outside it: 5 damage every 0.5 s. A second circle follows it **6 m further out** and stops with it (at 6 m round the middle, where the orb is): beyond it the arena is gone, the **void**: **25 damage every 0.5 s** in place of the zone's 5, and what stood there (crates, barriers, concrete, raised walls; and the shards, from the moment it reaches them) is **out of the fight**, gone without breaking: it blocks, takes and gives nothing until the next round brings it back (`hazards.ts`, `swallowObstacles`; an obstacle once the void has passed all of it). The arena's own wall stays in the sim (nobody lives long enough out there to reach it). It pushes the fighters together, into the middle, where the orb is, and in the end leaves nowhere safe: whoever is ahead on health wins the last seconds. (It used to stop at 7 m, and open random rifts as well; rifts are now an arena's own hazard, §2.7.) How it is drawn: §6, "Sudden death".

## 2.2 Obstacles (prototype, under playtest)

One rule: **stone, concrete and the hedges do not break; wood does, and so does what an ability makes** ([ADR 0016](adr/0016-wood-breaks.md)).

| Material | Behaviour |
|---|---|
| **Concrete** walls (6 × 0.7 m, taller than a champion; 1.2 m thick until November 2026, which read as blocks rather than walls) | Block movement, projectiles and **sight** (§2.5). Stand for the whole match. |
| **Stone** pillars | Round, block movement, projectiles and sight. Stand for the whole match. On the Forge and the Stone Arena's flanks (§2.7). |
| **Hedges** (2.5 m, in a stone planter) | Block movement, projectiles and **sight**, like concrete, but they **give**: a body shoved into one is **bumped, not slammed**, as into wood. They do not break. Cover that hides without being a place to be stunned against. On the Stone Arena (since December 2026). |
| **Wood** barriers (low, **60 HP**) | Block movement and projectiles, **not sight**. Everything that hits one damages it (a projectile it stops, a blow or a blast that reaches it, a body shoved into it: 20); at 0 it is **gone for the rest of the round**, and back in the next. It darkens as it wears. A body shoved into one is **bumped, not slammed** (below). |
| **Spiked** walls (low) | An iron-bound beam: low like a barrier, but it does not break, and a slam into one deals **+15**. On the Forge and the lab. |
| **Bumpers** | Touching one kicks you away (2.2 m: a weak shove, so a wall beside it stuns nobody); a body shoved into one bounces further (4.5 m, a strong one) instead of slamming. On the lab. |
| **Crates** (40 HP) | Movable. Pushed by knockback abilities, pulled by a hook and by the Moon, sent flying by Lune's Ebb. A crate moving faster than 3.5 m/s hits an enemy for 12 dmg and knocks them back 2.5 m (which can chain into a slam). Everything that hits a crate also damages it; a broken crate is **gone for the rest of the round**, so crates are ammunition that runs out. |
| **Raised walls** (40 HP) | Made by abilities (Cairn). Stand for a few seconds, block both sides **and sight**, can be broken and slammed into, then come down. |

Why stone and concrete do not break (since November 2026, [ADR 0012](adr/0012-solid-arena-six-buttons.md)): with destructible cover a long round ran out of things to slam into and to hide behind, and a wall that might not be there cannot be planned around. Stable geometry is what makes slams and the fog learnable. Why wood does again ([ADR 0016](adr/0016-wood-breaks.md)): the material is the rule a player can see, "wood breaks, stone stands", with no exceptions to learn (a crate that broke beside a barrier that did not was one); and the barriers are the cover in front of the spawns and on the dais's edge, which a round should be able to open. What the fog and the big slams are planned around is all stone and concrete, and stands.

**Slam rule:** any strong knockback (below) that drives a target into something **hard** (stone, concrete, a spiked wall, a raised wall, a companion lying as cover, the arena wall) stuns for **0.6 s** and deals **10 dmg**, whoever shoves: one rule, not a number on each ability. An ability changes it only where a stronger slam is the ability's own mechanic (the Long Quill, which nails), and Hystrix's quills, which any slam he causes drives in, add to it (`content.test.ts` holds the list). Pulls do not slam, with one exception a pull asks for itself: a body Rosmar's Harpoon drags into his own Anchor (`pull.slamsIntoCompanion`, §3).

**Bump rule** ([ADR 0029](adr/0029-wood-gives.md)): **wood gives**. A knockback that drives a target into something **light** (a wooden barrier, a crate, a barrel; later a bench) stops it there with a **fading 60% slow over 0.6 s** and **5 dmg**, and **no stun**, whoever shoves: an ability's own slam numbers and the Colosseum are for a slam only. **Hystrix's quills are driven in by a bump too** (2 December 2026, at the owner's call after the batch below showed Hystrix losing more to the melee kits): their damage on top, and their stun (0.06 s a quill, 0.3 s at five) as the only stun the bump has. Which is which is what the thing is made of, declared once as its `Body` (hard, soft or springy): one row per obstacle kind in `OBSTACLES` (`packages/content/src/arena.ts`), the arena wall in `ARENA_WALL`, a companion lying as cover in its `CompanionDef.cover`; `BODY_IMPACT` turns a body into a slam, a bump or a bounce (numbers in `rules.slam` and `rules.bump`). (From 5 to 6 December 2026 a fourth body, `sticky`, held a body thrown into Atrax's web with a root; it went with the web, [ADR 0049](adr/0049-a-grapple-stake.md).)

Slam or bump, the body deals **20 damage to what it was thrown into**, if that can break (a crate, a wooden barrier, a raised wall, a companion), and sends a crate off the way it was going (`rules.impact`).

**Only a strong shove makes an impact** ([ADR 0041](adr/0041-solid-bodies-and-strong-shoves.md), 4 December 2026). A shove of **fewer than 2.25 m** (`rules.impact.minShove`) is weak: what it runs into **only stops it**. No slam, no bump, no bounce, and the thing takes nothing and is not sent off. The distance is the one **its ability gives it** (after a `falloff`), not what the body's light, adrift or the floor then make of it, and it is **where the word `{light}` ends in a description** (§3 "Descriptions"; `KNOCKBACK_LIGHT`): a button that says "a light *Knockback*" cannot slam, a plain or a heavy one can. **What carries or throws a body is always strong**: a charge's carry, a throw over the thrower (Pinch Toss, Keelhaul). Every shove a kit has today is 2.5 m or more but one; what is weak is Rosmar's Belly Slide (2 m, meant to clear his path, not to slam), a bumper's kick (2.2 m) and the far end of Tala's Fanfire (under 2.25 m beyond about 6.9 m of its 8.5). The speed at the wall would be the physical line, and nobody could read it in a fight; a distance on the button can be known before pressing.

**What is solid says what it is made of** (ADR 0041). Each thing a body can be thrown into declares its `Body` once in content, `hard`, `soft` or `springy`: an obstacle kind in its row of `OBSTACLES` (with whether it breaks, is tall, moves, is spiked), the arena wall in `ARENA_WALL`, what an R leaves lying in its `CompanionDef.cover` (the Anchor, the Boulder and the Kimchi Jar are hard, the Hoglet hard and spiked), an effigy in its ability (hard). The sim asks one question of all of them (`contactAt`, `solids.ts`) and gives one outcome (`impact.ts`); the forecast bots go by asks the same question. A unit is solid only while it lies as cover (`liesAsCover`): an Anchor still in the air is no wall. Of two things touched at once, the one the body is deepest into decides.

Layout (point-symmetric for fairness; `content.test.ts` checks the symmetry, clear spawns and room to walk between structures). Concrete shapes the arena, wood and crates fill it in:

- **Beside the middle**: two concrete walls along z at `(±8, 0)`. The open middle between them is 15.3 m wide.
- **The diagonals**: four concrete walls at `(±9.5, ±9.5)`, slanted across the diagonal (±45°). The passages between a side wall and a diagonal one are 5.1 m wide; behind the diagonal walls there is about 4 m to the arena wall, and a shard lies against the back of each, out of sight from the middle.
- **In front of the spawns**: two wood barriers 4 × 0.7 m at `(0, ±6.5)`, 60 HP. They stop the opening shots, not the view, until somebody has shot them down.
- **Crates**: two in the middle at `(±4, 0)`, two on the flanks at `(−12.5, 4)` and `(12.5, −4)`.
- **Shards**: health at `(10.5, 10.5)` and `(−10.5, −10.5)`, energy at `(−10.5, 10.5)` and `(10.5, −10.5)`: 1 m behind the outer face of each diagonal wall.

Only the barriers and the crates are inside the void's last circle (6 m); the concrete walls are gone into the void by then, and the fight is in the open.

Earlier layouts: four stone pillars at `(±7.5, ±7.5)` with four wood walls (too little cover, and the far walls stood where nobody fought); then eight wood walls in a tight court around the orb (too cramped, and wood does not read as a wall).

Every obstacle answers one question, **"what happens when a body is thrown into me?"**: a wall stuns, wood gives (a slow, no stun), spikes hurt more, a bumper bounces, a crate flies on, a rift burns. A new arena object should be a new answer to it, not a new system.

## 2.4 The arena stands (what was taken out)

Until November 2026 the arena came apart: the floor was 469 tiles with health over an abyss, ground strikes cracked and dropped them, the wall around the arena was 36 sections that broke, concrete could be shot down, and a fall was death on the spot. It was meant to be the second half of the signature mechanic (knockback decides where a champion ends up, destruction decides what is left to stand on).

It was removed ([ADR 0012](adr/0012-solid-arena-six-buttons.md)). What the bot batches and the code said:

- **It rarely happened.** Ring-outs decided 2–6% of rounds, Grakk mirrors lost no tiles at all, and most rounds were over before the floor mattered. A mechanic that shows up in one round in twenty is not a core mechanic, whatever the document calls it.
- **It was expensive everywhere.** Every movement kind needed its own answer to "what over a hole?" (a shove falls in, a pull flies over, a charge skims, a drag does not), bots predicted their own path to stay on the floor, every kit had a `floorDamage` to tune, and the design guide carried three rules about holes.
- **It was swingy.** A fall ignored health, shields and counters: a round could end at full health from one 3 m shove.
- **It ate its own partner.** With walls and the rim breaking too, a long round ran out of things to slam into, which is the interaction that does happen every round.

What stays of it: the tile grid (surfaces are painted on it, §2.6), and the idea that an arena can have a hazard of its own, as a layout's feature rather than a rule of every fight (the Forge's rifts, §2.7).

## 2.5 Fog of war

What is behind a concrete wall is not seen, as in Battlerite: a wall is where contact is broken, a cooldown is waited out and an ambush starts. And nobody sees further than about a screen: what is across the arena is in the dark until someone goes to look.

- **A team sees** whatever any of its living champions, or its companions on the field, has a straight line to **within 19 m** (`rules.vision.range`, since December 2026; there was no limit before). Sight is shared. A companion left on watch is a pair of eyes, and now also a lantern: it sees its own 19 m wherever it stands. 19 m is about what the screen shows round a champion and a little more than the longest shot: from a spawn the far side of an arena is unseen, a shot out of the dark is seen coming (projectiles are never hidden) but not who fired it. A blinded eye sees only as far as its blind says.
- **Sight is cut by** concrete walls, stone pillars and the walls Cairn raises (so a Raise Wall also breaks contact, and from outside nobody inside a Colosseum is seen). Wood barriers, spiked walls, crates, the orb and the arena wall are seen over. Concrete and pillars never break, so the fog an arena starts with is the fog it ends with; a raised wall hides only while it stands.
- **Hidden**: the enemy's model, the bars and the status over its head, and the off-screen arrow. A mark stays for 1.4 s where it was last seen. **Not hidden**: its health in its frame at the side of the screen ("Readability rules"): the frame says how the round stands, not where anyone is.
- **Effects on a hidden champion are hidden with it**: a shield's shell, a ball gathered in its hand, a blink's flash at an end the viewer does not see (a blink's braid is drawn only when both its ends are seen, or it would point into the fog). A blast that deals damage is not one of them: it is a danger.
- **Never hidden**: projectiles, ground telegraphs, rifts, sounds. Every danger stays readable; a telegraph may give away that someone is casting behind a wall. Nothing dangerous is ever hidden (the trap, the one exception, left with its kind). A shot's line (a skill-shot, a fan, a tongue, a spit, an Encore) is not a danger on the ground but its caster's aim: since December 2026 it is drawn for the caster's team only, as Battlerite's aim preview is (`seenByEnemies` in `render/telegraph.ts`). The other side reads the champion, its cast bar, its sound and the shot itself. What lands on a place (a circle, a cone, a wall, a charge's path) is drawn for everyone.
- **A hit reveals both ends for 1 s**: whoever deals or takes damage is seen wherever it stands (damage over time reveals only its victim).
- The floor nobody on the team sees is darkened, lightly (the floor stays readable under it), with a soft edge about 2 m wide rather than a hard line; where it is distance that ends sight, the floor darkens gradually over the last 4.5 m of the reach, and an enemy is seen all the way to the end of it, where the fog is full. It is drawn into a small mask over the arena and blurred (`render/Fog.ts`), so its cost does not grow with the screen. The fog is lifted between rounds, and a team with nobody left standing sees everything.
- Bots play by the same rule: they do not aim at what they do not see, and walk round the wall, or across the arena, to where the enemy was last seen or heard.
- A companion with a `revealRange` (the Owl, 6 m) sees veiled champions from further away than a champion does.

Numbers are in `rules.vision`; the rule is `visibleTo` in `packages/sim/src/vision.ts` (ADR 0006).

## 2.6 Mechanics lab (training range, under playtest)

A layout of the training range for trying floor surfaces and interactive objects by hand before any arena is built around them. The range opens on it; **6** (or the panel button "Mechanics lab") switches between the lab and the arena's own layout and resets the range. It exists only in training: a real match never has it (`state.training.lab` is false), so duels, 2v2 and bots are unchanged. Data in `packages/content/src/lab.ts` (surfaces, layout) and `rules.bumper` / `rules.spikes` / `rules.barrel`; the rules in `packages/sim/src/surfaces.ts`; scenarios in `packages/sim/src/lab.test.ts`.

**Surfaces** are per floor tile (a patch paints every tile whose centre it covers), apply to whatever has its centre on the tile and is on the ground, and never change during a match, so they are derived from content rather than stored in the state:

| Surface | Effect |
|---|---|
| Ice | Acceleration and deceleration ×7.2 (a stop takes 0.9 s: a run let go slides 2.7 m; a start 0.18 s); a knockback that starts on it goes ×1.75, and a champion whose shove ends on it **slides on** at 6 m/s along the shove, slowing as a run does (`glide`; a slam stops the body dead, its player can steer against the slide); crates slide (friction ×0.15) |
| Shallow water | Speed ×0.85; puts a burn out; knockback ×0.8 |
| Mud | Speed ×0.6; knockback ×0.5 |
| Hot stone | Burns 4/s while you stand on it and 1 s after |
| Conveyor | Carries units and crates 2.5 m/s along its arrows (not a unit being shoved) |
| Tall grass | A unit in it is unseen by enemies further than 3 m (fog of war, like a veil; a hit still reveals it) |

**Objects:**

- **Bumper**: touching it kicks you 2.2 m away; a body shoved into it bounces back 4.5 m instead of slamming (no stun, no damage), still credited to whoever shoved.
- **Spiked wall** (low): a slam into it deals +15.
- **Powder barrel** (an explosive crate, 20 HP): broken, it burns for 0.9 s (it can still be pushed, thrown, lifted), then explodes: r 2.6, 15 dmg and a 3.5 m knockback to everyone (both teams), 40 to crates and raised walls (it sets off other barrels). Credited to whoever last moved it.
- **Portal pair** (two-way): whatever enters one ring (units, crates, projectiles) comes out of the other with the same offset and velocity, so walking, flying and being shoved carry on. It has to leave the ring before a portal takes it again. Leaping and floating champions pass over. Sight does not go through.
- **Jump pad**: a champion that steps on it is thrown to a marked spot in 0.8 s, as a leap without a landing blow.
- **Rift**: a crack in the floor that throws sparks for 1.5 s, then erupts for 0.9 s (8 damage every 0.3 s and a 30% slow to whoever stands on it), on a clock, for as long as the round lasts (`rules.rifts`). The Forge is built on them (§2.7).

Layout: stations around the dummy (0, −4): ice with a crate on it in the west, water and the first portal north-west, mud and hot stone south-west, a rift in the east, a conveyor north-east, grass and the second portal south-east; behind the dummy a spiked wall between two bumpers; two pads across the range; three barrels. Arena concepts to build from what proves itself, one signature mechanic each: an ice field, portal gates, a conveyor floor with barrels, a grass thicket (instead of concrete and fog), a pinball arena (bumpers, spiked rim).

## 2.7 Arenas: the Forge, the Frost Gates, the Mill Quay, the Press

Every arena shares the grid of floor tiles, the orb and sudden death (`arena` in `packages/content/src/arena.ts`). An arena's own **layout** says what the floor is made of, what stands on it and where its rifts run: `arenas` in `packages/content/src/arenas.ts`, the same shape as the mechanics lab (its own floor `floor`, surfaces, obstacles, portals, pads, rifts). An arena may also give the wall its own **shape** (a circle of 18 m when left out, a wider circle, a regular polygon or a rectangle), make the whole wall **spiked**, and put its **spawns** elsewhere (ADR 0018); the training range's lab stands inside the picked arena's wall. The match picks one with `MatchConfig.arena` (`classic` when left out); the training range opens on the lab and **6** switches to the picked arena. Layouts are point-symmetric, tile for tile, structure for structure and rift for rift (`arenas.test.ts`). ADR 0010.

**The tests' ground** ([ADR 0043](adr/0043-test-ground.md)). A kit's sim tests are not played on an arena: they are played on `testGround` (`packages/content/src/testGround.ts`), the Stone Arena as it stood until December 2026, frozen, which no menu shows and no client draws (`MatchConfig.testGround`). The arenas are level design and change; what a kit does is checked on ground that does not. Tests about an arena (`arenas.test.ts`, `objectives.test.ts` by arena, `spawnZone.test.ts`) name the arena.

An arena has **one signature mechanic**, and it is a new answer to a question the game already asks (what the ground and the obstacles do to whoever fights over them, §2.2), not a new system of rules. An arena is variety, not the game's identity: each one costs bot work and readability, so they come one at a time, from what proved itself on the lab.

**The Stone Arena** (`classic`). **No signature mechanic**: it is the plain arena, where every kind of cover is found doing its one thing, and where a player learns what a wall, a column, a hedge, a barrier and a crate are. Laid out again in December 2026: it was 18 m, with two walls beside the middle and crates at 4 m, and the walls crowded the middle.

```
                 ___________ spawn ___________            spawn  14.5 m out; ═ wood barrier 8 m out
              ╱   e ┃          ═    c         ╲          H  hedge (soft, tall: hides, gives): two by the dais, 7 m
            ╱     ┃                      ▌ h    ╲           out, and one each side of a flank's column
           │  c        H              ▌          │       ▌  whole concrete wall, 7 m (health side)
          │      H                       H     c   │     ┃  breached wall: two pieces, a 2 m gap (energy side)
          │      ●        ( orb )        ●         │     ●  stone column, one on each flank, 10 m out
          │   c  H                       H         │     c  crate; h e  shards, a step behind the diagonal walls
           │          ▌              H        c  │
            ╲    h ▌                      ┃     ╱
              ╲______ c    ═          ┃ e ____╱
                          spawn
```

  - A circle of **21 m** (a third more floor than the 18 m it had); the spawns 14.5 m out.
  - The **dais** (5.6 m) is bare: nothing stands on it.
  - **Two hedges by the dais** (3 m), one beside each team's way to the middle, on opposite diagonals just past the dais: cover from sight that gives (a bump), so the middle has something to be shoved into that is not a stun.
  - **A line across each flank**, 10 m out: a stone column (hard, slams) between two hedges (soft, a bump), 1.8 m gaps between them to slip through. One column a flank, not a pair: a single piece of stone in the line is what a shove across the flank is aimed at.
  - **A wall across each diagonal**, a shard a step behind it: on the health diagonal a whole wall of 7 m, on the energy one a **breached wall**, two pieces with a 2 m gap, so its shard is seen and fought over.
  - A low wooden barrier before each spawn; six crates, one beside each spawn on the flank without a hedge and two on each flank against the wall.

**The Forge** (`forge`). One signature mechanic: **fire in the floor.**

```
            ___________spawn___________
           ╱         ═╲   ·   ╱═        ╲         ═  wood barriers, a chevron open in the middle
          ╱   e                      h   ╲        ~  trough (a spoke of fire, 5.2 to 11.6 m out)
         ╱      S ~~~~~~╲      ╱~~~~~~ S   ╲       ▌  anvil wall along its trough (concrete)
        ╱          ▌▌▌▌        ▌▌▌▌         ╲      S  furnace pillar closing the trough
       ⟨   ▓   c      ·  (orb)  ·      c   ▓  ⟩     ▓  spiked wall, deep in the flank pocket
        ╲          ▌▌▌▌        ▌▌▌▌         ╱      h e  shards, behind the pillars
         ╲      S ~~~~~~╱      ╲~~~~~~ S   ╱       c  crate
          ╲   h                      e   ╱        ·  clear ways to the orb
           ╲_________═╱___·___╲═________╱
                       spawn
```

- **A hexagon**, 18 m from the centre to each side (20.8 m to a corner), a flat side behind each spawn and a corner on each flank. Laid out again in December 2026: the first Forge was the Stone Arena's circle with a ring of fire round the orb and a pillar behind each rift, and from above the two read as one arena with different props. Nothing of the new one stands where the Stone Arena has something of its kind (`arenas.test.ts`).
- **Four troughs** run out from the dais like the spokes of a wheel, 30° either side of the east-west axis, straight, from 6.3 m to 10.9 m out (the length of the anvil wall beside each: there is room to walk between a trough's near end and the dais), **a metre of fire wide**. They part the floor into four: a wide part before each spawn (120°) and a narrow pocket on each flank (60°). A trough is a rift: a crack that runs its cycle for the whole round, **dormant 4 s → warning 1.5 s → eruption 0.9 s**. The warning is **sparks flying out of the crack**, a few at first and a shower just before it blows; nothing is drawn on the floor round it (a flat orange rectangle was, and read as a decal, not as fire coming). Where the fire reaches is the trough's iron frame, painted into the floor exactly as wide as a champion beside it is burned. While it erupts, anyone standing over it takes **8 damage every 0.3 s** and is slowed 30% for 0.6 s; leaping or flying over it is safe. Rifts hit both teams and companions, and nobody is credited. Numbers in `rules.rifts`, the sim in `hazards.ts`.
- **They erupt in turn**: opposite troughs together, the two pairs half a cycle apart, the first 2 s into the round. There is always one pair about to go.
- **The straight ways are clear**: from a spawn to the orb and from a flank to the orb there is no fire. To go from one part of the floor to the next is to cross a trough, go over the dais, or go round a trough's far end past its pillar.
- **An anvil wall stands along each trough** (concrete, 4.4 m long, 1.4 m to one side of it; the same side all the way round, a pinwheel): a body shoved across the trough into it is stunned with its feet on the trough's edge. That is the arena's play: bash them across the fire into the anvil. The walls cut sight (§2.5).
- **A furnace pillar stands past each trough's far end** (12.6 m out), and a **shard** lies behind it against the wall (14.6 m out): health behind the north-east and south-west pillars, energy behind the other two.
- **A spiked wall deep in each flank pocket** (x = ±15): a slam there is +15. **A chevron of two low wood barriers** before each spawn, open in the middle; four crates.
- **The dais** is smaller here (4.2 m): the troughs begin two meters outside it.
- **Sudden death** as everywhere: the zone closes from the corners to nothing, and the void after it to 6 m, which leaves the fighters on the dais and the inner ends of the troughs.

Rifts used to be part of sudden death on every arena (random cracks, opening in mirrored pairs as the zone closed). As a rule of every late round they were noise on top of the zone; as one arena's geometry they are something to play around from the first second.

The glass hall, the first second arena (a glass floor over the abyss that cracked underfoot, resonators that shattered it), was built on the breaking floor and left with it (§2.4).

**The Frost Gates** (`frost`). One signature mechanic: **the corners go through.**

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

- **An octagon**, 19 m from the centre to each side (38 m across, 20.6 m to a corner): 18% more floor than the stone arena. Spawns at `z = ±13`.
- **Ice from wall to wall**, beyond the grid of tiles too (the layout's own floor is ice), but for packed snow on stone: the dais (4.5 m) and a pad round each spawn, the ground to stand still and aim on. Ice is where a shove carries 75% further and ends in a slide (§2.6), so a fight drifts toward the wall and the corners.
- **Four gates**, one in each diagonal side (rings of 1.5 m, 16.4 m out on the diagonals): opposite gates are a portal pair (north-east ↔ south-west, north-west ↔ south-east; each pair drawn in its own colour). Whatever goes into one comes out of the other at the same offset and still moving the same way, which is back across the ice toward the middle: a body shoved into a corner does not slam, it comes out of the opposite corner sliding at the thrower's ally. A ring ends short of where a body's centre stops against the wall, so a body thrown into a corner goes through the gate before it can reach the wall. Shots fly through too. The shove forecast (`preview.ts`) follows a body through a gate, so a bot does not count a gate as a wall to slam into; bots keep out of the rings when they walk.
- **The whole outer wall is spiked** (`spikedWall`): a slam into it anywhere deals `rules.spikes.slamDamage` (+15) more, like a spiked wall. The gates are the only stretch of the edge that does not hurt.
- **Two ice walls** (concrete, `x = ±8.5`) beside the middle cut sight between the flanks; **low wood barriers** before the spawns; **four crates**, which slide far on the ice.
- **Shards** on the diagonals in front of the gates, at `(±8.5, ±8.5)`: whoever goes for one stands a shove from being sent across the arena.
- **Sudden death** closes from the corners (20.6 m) to nothing, the void after it to 6 m.

**The Mill Quay** (`quay`). One signature mechanic: **the canals carry.**

```
 ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ houses ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓     ▓  houses (they close the courts in too)
 ▓▓▓▓▓█ ~~>~~~~~~~~>~~~.________.~~~>~~~~~~~>~~ █▓▓▓▓▓     ~  canal, 5 m wide, knee-deep, 2.5 m/s
 ▓    █ ──h─▌║────────╱          ╲───────────── █    ▓     ▌  wall across half the street (concrete)
 ▓ A  ╎   e ▌║  c  S  │   (orb)   │  S  c  ║▌ e  ╎  B ▓     ║  market stall leaning on its yard side (wood)
 ▓    █ ──────────────╲          ╱────────║▌─h── █    ▓     h e  health and energy, behind the wall
 ▓▓▓▓▓█ ~~<~~~~~~~~<~~~`‾‾‾‾‾‾‾‾´~~~<~~~~~~~<~~ █▓▓▓▓▓     S  guardian (a statue: stone)    c  crate (twelve)
 ░░░░░░░░░░░ low wall, the lower town's roofs ░░░░░░░░░     █ ╎  town gate and its gateway    A B  spawns
```

- **A street, not a ring**: a rectangle 60 m long and 23 m across ([ADR 0025](adr/0025-streets-and-scenery.md)); the street between the gates is 44 m. The teams fight along the screen rather than up and down it.
- **The quay** is the middle 13 m; a **canal** 5 m wide runs along each side of it, from gate to gate. The water is knee-deep (a `canal` surface): whoever stands in it is **carried 2.5 m/s** along the quay, is slowed 15%, has a burn put out and is shoved 20% less far. A body that is being shoved is not carried (as on a conveyor); crates are, until they beach.
- **The two canals run opposite ways**: the far one east, the near one west. So each team has a canal that takes it down the street to the enemy and one that brings the enemy to it; shoved into the first, a body is delivered to its enemies, shoved into the second, it is taken out of the fight toward its own end.
- **A round mill yard** (9 m) widens the quay in the middle, with the dais (4 m) on it; it leaves two and a half meters of water past it on each side.
- **Two guardians** stand on the street's line at the yard's edge (`x = ±8`): statues on plinths 1.5 m in radius, a stone knight and a stone miller (stone: solid, and they cut sight). Each stands between a gate and the dais: the way to the middle is round one, by the side of one canal or the other.
- **A wall across half the street** 13 m out on each side (concrete, 5.5 m from the bank to a metre short of the middle): the far half on the west side, the near half on the east. With the guardians, **no straight shot runs from gate to gate**; past a wall the dry way is by the other canal, and the canal beside the wall is a way round it, with the current or against it.
- **A market stall leans on each wall's yard side** (wood, it breaks), and **behind each wall, on its gate side, lie a health and an energy shard**: each team has its pair close to its own gate, out of sight of the dais; to take the enemy's is to go round their wall. (The first build had the shards on four stone landings out in the canals; the owner found the little islands odd, and they are gone.)
- **A town gate at each end** (`x = ±22`): a wall 1.4 m thick across the street and over both canals (concrete: solid, and it cuts sight), with a **gateway 6 m wide** in the middle. **The doors are drawn, not ruled**: shut through the countdown, they swing open as the fight starts (nobody can move before then, so the rules need no door), and stay open until the next countdown.
- **A dead-end court behind each gate**, as wide as the street and 7 m deep, closed in by buildings on three sides (concrete blocks in the layout): **a team starts there** (`x = ±26.5`, team-mates side by side across it) and comes out through the gateway. From the street, the enemy's court is seen only through its gateway.
- **Twelve crates** on the street; the canals carry the ones that end up in them.
- **Banks are exact**: the layout's patches are their own shapes (`exactSurfaces`), not the ring tiles they would cover, so the bank is one straight line and the yard a true circle.
- **The camera keeps to the arena** (`cameraKeep` in the look): the point it looks at stops 15 m short of each end and well inside the two banks, so the view does not slide off into the town.
- **No mechanics lab** on it: the lab is laid out for the round arena and does not fit a street; the training range opens on the quay itself, and **6** resets it.
- **Sudden death** closes from the corners (32 m) to nothing, the void after it to 6 m: the last of a long round is fought on the yard.
- Bots know the quay only as floor and wall: they do not yet avoid the current, use it, or shove an enemy into it on purpose.

**The Press** (`press`). One signature mechanic: **the walls close in** ([ADR 0044](adr/0044-the-press-walls-that-close-in.md)). A first draft (December 2026): no painting of its own yet (the plain slabs under the Forge's iron and soot), no sounds of its own (a rift's warning, a stone breaking).

```
                N  end wall: spiked, stands
   x=-14 ┌────────────────────────────────┐ x=+14
         │▲            spawn             ▲│      ▲  spiked wall; the side ones are plates on rails
         │▲         [===wood===]         ▲│      ═  wood barrier (low), 9.5 m out
         │▲  c                       c   ▲│      ■  stone pillar (6.5, 4)
  moves →│▲      ■               ■       ▲│← moves   ▌  concrete wall on the flank, x = ±9.5
         │▲   ▌        (orb)        ▌    ▲│      c  crate;  h e  shards, inside what the press leaves
         │▲      ■               ■       ▲│
         │▲  c                       c   ▲│
         │▲         [===wood===]         ▲│
         │▲            spawn             ▲│
         └────────────────────────────────┘
                S
```

- **A hall**: a rectangle 28 m across and 36 m long, the teams 13 m out toward its two ends. The whole wall is **spiked** (a slam into it +15, as on the Frost Gates).
- **Until sudden death it is a hall with spikes on its flanks.** At sudden death, **instead of a void, its two side walls close in**, a step every ten seconds: to 11.5, 9, 7, 5 and 3.5 m from the centre, the last leaving a corridor 7 m wide. Each step is **warned for 1.5 s** (the floor it will cover turns red, the sound of a rift about to go), then the walls move at **5 m/s**, slower than a run (`rules.press`, `ArenaLayout.press`). Whoever is free to walk gets out of the way.
- **Whoever stays in a wall's way is struck once a step**: a slam into the wall, the rule's own (10, +15 for the spikes, a 0.6 s stun), credited to nobody. So the play is to hold an enemy in the band as the wall comes: a stun, a root, a wind-up. One up on the wall on a perch is brought down and struck; one in the air is passed over and lands inside. A shove into the wall where it now stands is a slam there, as into any wall.
- **What stands where the walls pass is crushed** and gone from the fight (the arena's own until the next round): the crates by the side walls and the concrete on the flanks at the second step, the pillars at the third. The barriers before the spawns, the shards and the dais are inside what the press leaves.
- **The zone still closes**, from the corners as everywhere, and still hurts outside it, but **no void follows it**: with the sides closed in, it eats the corridor from its two ends and ends the round.
- Bots step out of a warned band, as off a rift about to erupt; they do not yet hold an enemy in it on purpose.
- **No mechanics lab** on it (it is narrower than the round arena).

## Sudden death (look)

- **Sudden death** (December 2026, the owner's pick of the "abyss, cosmos" take from the previews; [ADR 0037](adr/0037-sudden-death-in-the-toon-patch.md)). Outside the safe zone the world is in **limbo**: whatever is drawn toon (the floor, walls, crates, champions) loses its colour to a cold blue-violet monochrome, darker the further out it is, under a dark mist that drifts over the ground; the edge is a thin pale line with a faint violet glow. Behind it the **void**: the floor ends in a ragged edge of violet light pinned to the ground, and past it is space, stars and a nebula at three depths seen through the floor (they move with parallax as the camera follows). What stands there is eaten by the same ragged burning lip and is gone (the sim takes it off once the void has passed all of it); the chasm, the stands and the arena's wall go the same way, from far out inward, as sudden death starts. A champion or a companion is never eaten: in the void it is a dark silhouette with a rim of violet light, so a fighter out there is always seen; a champion who dies there melts into it (about 1.3 s, after 0.35 s). Team rings, health bars, telegraphs and every effect keep their colour: dangers stay readable. Pale motes rise from the mist, violet sparks off the void's lip. On the screen (the **Status on screen** setting): standing outside the zone, the edge of the picture in the void's dark blue (darker past the void) and the picture a little drained, a red kick on every tick of damage, and inside, within 2 m of the edge, a faint warning that grows as it comes (`screenLooks.ts`, `ZONE_LOOK`). Drawn by a patch in every toon material and outline (`render/zone.ts`) and one ring over the floor (`render/ZoneFloor.ts`): no pass over the frame, no mesh per object, nothing rebuilt as it closes, and nothing compiles when it starts (§ "How it is drawn" in the ADR).
