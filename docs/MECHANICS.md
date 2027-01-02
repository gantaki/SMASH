# Mechanics

The ability kinds a kit is built from, the status effects, the shove and the slam, and what is out of reach. The data is
in `packages/content/src` (`types.ts`, `statuses.ts`, `arena.ts`); when this file and the data disagree, the data wins.

## Ability kinds

Every ability is one member of the `Ability` union in `packages/content/src/types.ts`, told apart by its `kind`. A new
mechanic is a new kind there and one behaviour in `packages/sim/src/abilities.ts`; everything else is data. The recipe
is in [ADDING_CONTENT.md](ADDING_CONTENT.md).

**Fields every kind has**: `cooldown` (0 on an ultimate, which costs `energyCost`), `castTime` (the wind-up: it shows a
telegraph, and a stun or a shove interrupts it), `castMoveMultiplier` (the walk while winding up), `recovery`, `self`
(statuses the caster puts on itself when it fires), `ex` (the EX version, [ADR 0013](adr/0013-ex-abilities.md)), and
`vfx`, `sfx`, `color`, `icon`, `description`.

**Telegraphs** (`apps/client/src/game/render/telegraph.ts`). A basic attack's wind-up is not drawn on the ground: it is
read off the champion, its cast bar and its sound. Only an area cast on the ground (`groundAoe`, `slowDome`, `smash`,
`rewind`, `gust`, `ring`, `firewall`, `faultLine`, `wall`, `mirrors`, `effigy`, `foldOver`, a `nova` or a `buff` round its caster that has a wind-up, and a `blink` with an
`arrival` blast) is shown to everyone: that is where not to stand. Everything else (a projectile, an encore, a spit, a
cone, a dash's path, a recoil, a throw, a blink's spot) is its caster's aim, shown to the caster alone, not to its
allies either (`seenByOthers`). A shot in flight has no mark on the floor. Every
wind-up also shows on the caster ([GAME_DESIGN.md "Readability rules"](GAME_DESIGN.md#readability-rules)).

### The kinds

An example marked "(shelved)" is a button no champion plays now, kept with its numbers and its tests in
`packages/sim/src/testKinds.ts` (lent to a champion for a test with `lend`), for a future champion or a return.

| Kind | What it does (a name in code is a field) | Telegraph | Other fields | Example |
|---|---|---|---|---|
| `projectile` | A skill-shot: the first thing it touches takes `onHit`. Pillars, walls, barriers, crates, the arena wall and the orb stop it; it damages what breaks and the orb. It ignores allies unless told otherwise. | A line as wide as its hitbox | `speed`, `range`, `radius`, `visual`, `cratePush`; the options below | Fire Bolt, Axe Throw, Long Quill |
| `groundAoe` | A delayed strike on a circle up to `maxRange` away, going off after `delay`. A ground strike bypasses stances. For line attacks, radius is the half-width. With `plantPins`, one pin appears at the centre or several around the rim at impact. An `unravel` launches one needle per interval toward the marker. Each flight has its own range cap and tests the segment travelled each tick. Only outbound hits count toward WEAK. `drag` pulls enemies inside toward the middle while it waits; `leaveZone` leaves a puddle that ticks; with `sink`, whoever of the other side stands in it `after` seconds on end (on the ground) gets its `status`, once a zone. | The circle, filling, with a ring closing in on its edge | `radius`, `onHit`, `falling` | Meteor, Collapse (drag), Crab Ramen (zone), Moonring (zone), Bog (zone that sinks), Run to Ground, Sealed Lips, Needlefall |
| `cone` | A melee arc in front of the caster. `combo`: every `every`-th swing in a row lands the chain's own `onHit`, after its own wind-up when it has a `castTime` (Sear Claw: two quick pinches, then a blow of both claws). | The cone (none for a basic attack), then a cone flash, except on a basic attack (its swing's own effect is all; the range's **LMB reach** draws it) | `range`, `halfAngleDeg`, `onHit`, `empoweredOnHit`, `empoweredCastTime`, `combo`, `blowsCompanion` | Cleave, Shield Bash, Sear Claw |
| `smash` | A blow into the ground: a circle whose middle is `distance` ahead along the aim. Tall hard cover blocks hits. The charged strike falls off linearly from centre to edge and slows the caster during wind-up. Bats crates away from the caster. | The circle, filling | `radius`, `onHit`, `empoweredOnHit`, `empoweredRadius`, `empoweredCastTime`, `charges`, `companionPush` | Maul |
| `blink` | A teleport up to `maxRange` after a short wind-up, over which the caster fades out. `takeoff` and `arrival`: blasts where it leaves and lands. `departure`: statuses round where it left (not a hit); `atArrival`: round where it lands too. `toCompanion`: it lands beside its companion, if out within `range`. | Where it will arrive (the blast's reach, if any) | - | Blink, Flash Fire, Flit, Slip, Moonbeam |
| `leap` | An arc through the air for `duration`; the landing is a ground strike on `landing.radius`, and a landing knockback throws straight away from where it came down. With `hitch`, allies close by ride the leap inside the caster's mouth and are set down beside it. `toCompanion`: aimed within `snap` of its caster's own companion and within `reach`, it lands beside it, past `maxRange` (Grakk's Standard). `takeoffZone`: a zone left where it took off (Borza's caltrops). `landing.edge`: the blow is whole within `from` meters of the landing, then its damage, shove and `heal` fall evenly to the edge's own; `landing.heal` heals the allies inside, not the caster. `toAlly` (Solara's Second Dawn): it goes to the ally nearest the cursor as the wind-up ends, however far, and comes down beside them on a side that is clear (`allyLanding`); with the cursor within `self` of the caster, or nobody left, it goes up and down on the spot. | The landing circle, through the wind-up (where it would land now) and the flight | `maxRange`, `landing` (`allies`, `heal`, `edge`), `landed`, `recast`, `offWall`, `ontoTop`, `hitch`, `toCompanion`, `takeoffZone` | Leap, Belly Flop, Pounce, Flutter, Backstitch, Sunfall, Second Dawn |
| `nova` | A blast round the caster. `deflect`: for a while after, enemy shots that come within `radius` are turned away, still theirs. `companionBurst`: a second blast round its caster's own spirit (hanging, or on anybody but the caster), from the spirit ("A spirit that hangs or sits" below). `wave`: a front that runs out to `radius` in `duration` seconds from where it went off and strikes each enemy once, as it reaches them; with `falloff` it is whole within `from` meters, then its damage and how long its statuses last fall evenly to `min` of themselves at `radius`. | None when it is instant; its circle (both circles) when it has a wind-up | `onHit` | Flame Shield, Dread, Masquerade; the deflect is played by no one now (Lune's first Repulse, `testKinds.ts`) |
| `gust` | A wind round the caster for `duration`, going where it goes (Battlerite's Gust, without turning shots): enemies on the ground within `radius` are blown away from it at `speed` m/s, faster than a walk. Not a shove: it stops at what it meets, slams nobody and breaks no wind-up. `status` on each enemy champion it first catches (not a hit). `blowsCompanion`: a hanging lantern inside goes on along the aim; `cratePush`. | The circle round the caster | `status` | Wingbeat |
| `firewall` | A stripe across the aim that blocks nothing. Enemies in it take `onTick`. Its owner's shots that cross it are kindled once (`ProjectileSpec.kindled`); its owner's companion that touches it is charged (`CompanionDef.charged`). `once`: each enemy is touched once, `onTick` at the first contact. `allies` (with `once`): statuses on each allied champion, the caster too, at its first contact. `shotBoost`: its owner's shots that cross it hit for `damage` more and put on `status`, on every hit for the rest of their flight. | The stripe, filling from one end | `maxRange`, `halfLength`, `halfWidth`, `duration`, `tickInterval` | Firewall, Flux |
| `faultLine` | The caster leaps in place after `takeoffShare` of the wind-up: from there to the release nothing reaches him and nothing stops him ("Out of reach"). A shock `range` long: everyone within `hitHalfWidth` of the line takes `onHit`, thrown out to their side. Then a furrow opens on the line: solid to bodies on the ground, not to shots, sight, leaps or flight; it cannot be broken. | The line, and an arrow out to each side | `furrow` (`halfWidth`, `duration`, `opensAfter`) | Fault Line |
| `counter` | A stance: the next direct hit is negated and the attacker within `punishRange` takes `punish`. Ground strikes, burns, zones and slams are not turned. `vault`: it leaps over the attacker instead of punishing. `knot`: the caster gets the response on the block and the attacker takes the punishment when the thread snaps. | The COUNTER tag | `duration`, `moveMultiplier`, `answered` (statuses for the caster when the stance is struck, whoever struck it) | Backflip (Grakk's first Counter and Tenebra's first Wax Seal were counters, kept in `testKinds.ts`) |
| `channel` | Pulses `onTick` round the caster while it lasts. Unless `unstoppable`, a stun, a silence, a strong shove or a pull ends it (a weak shove does not). `allyTick`: statuses on allies inside, the caster included. `feedsCompanion`: feeds its lantern inside. `finale`: what the enemies still inside take when it runs its whole length (nothing when it is stopped). | Its circle round the caster | `duration`, `moveMultiplier`, `tickInterval`, `radius` | Whirlwind, Vigil |
| `wall` | Raises a wall across the aim for `duration`: blocks both sides, can be broken, is hard to a body thrown into it. One more than `maxActive` crumbles the oldest. | Its footprint, growing | `maxRange`, `halfWidth`, `halfDepth`, `hp` | Raise Wall |
| `dash` | A charge after a wind-up. The first enemy touched takes `onHit` and is carried to the end and `carry.beyond` further: into something hard a slam, into wood a bump. With `onHit.knockback.over` it carries nothing: it stops at the first body it meets (the orb too) and throws it over the charger. `charge`: the key held sets the length ([ADR 0027](adr/0027-hold-to-charge.md)). | The path, as wide as the charger, growing with the hold | `minRange`, `maxRange`, `duration`, `carry`, `unstoppable`, `companionPush` | Ram, Landslide, Crab Slide |
| `brace` | Stoneskin holds the caster in place with a shield and control immunity. Breaking the shield charges Maul. | Slabs and runes | `duration`, `self`, `empowerOnBreak` | Stoneskin |
| `ring` | A ring of `segments` wall pieces round a point, each a raised wall. Spiked segments add the same damage as arena spikes when struck. The bonus applies only on contact. | Where the ring will stand | `maxRange`, `radius`, `halfDepth`, `hp`, `duration` | Colosseum |
| `hover` | Off the ground (status `hover`): no shove, pull or drag; passes over crates, wood and erupting rifts; attacks and casts as ever. Tall walls, the orb and the arena wall still stop it. | None | `duration`, `moveMultiplier` | Flight (test kit) |
| `gravityWell` | A circle `distance` ahead: enemy shots that enter are swallowed. An optional `blast` shoves once around the caster on opening. `returns`: as it closes, each swallowed shot flies back the way it came, from where it went in, as the caster's, with a fresh range. `throughGate`: while the caster's companion holds its gate pair open, each shot goes on through at once, out of the gate under the companion, the way it flew, as the caster's, with the range it had left (`returns` wins). | None (it opens at once) | `radius`, `duration` | Pleat, Return to Sender |
| `scurry` | A fast ground dash that slips past champions. `trail`: zones left on the way. `shoves`: it shoves enemies and the orb aside instead, and sends crates off; neither stops it. `through` (Solara's Sunrise): each enemy it touches takes `onHit` (the orb and a companion of theirs too), each ally gets `allies` and its caster the same once a dash; its weapon lying where it was thrown counts as an ally (`weapon`); its caster's own standing companion is healed and gives nothing (`companion`); an ally gives the button back at once, the same one not sooner than `again.wait` later (`ChampionUnit.gaveBack`); `empowers` arms the next empowered strike. Such a dash is not stopped by a body: the orb and what lies as cover are gone through, a wall and an obstacle are not. `held`: the cursor gives the way, and it slides while the key is held. `toCompanion`: aimed at its caster's own companion lying as cover (the cursor within `snap` of it, the companion within `reach`), it slides all the way to it at the same speed and ends against it, held or not. | None | `minRange`, `maxRange`, `duration`, `companionCarry` | Side Scuttle, Belly Slide |
| `recoil` | A cone toward the aim, and the caster is thrown `distance` back along the ground: it stops at anything solid and slips past champions; with `arc`, through the air instead, as a leap flies, over anything, a tall wall included (no blow where it lands). A mobility: a root or a ground forbids it. `reloads`: the drum is full again. `kicksCompanion`: its mine in the cone is kicked on. | The cone and the way back | `duration`, `cone` | Kickback |
| `roll` | Spins on the spot for `windup`, then rolls to the aim point as it is then; the cooldown is paid at the press. The first enemy in the way takes `onHit`, thrown on, and the roll ends. Under `guard` throughout; a stun or a shove ends it. `launchCompanion`: rolling into its companion lying as cover sends it on ahead. | The path, following the cursor | `minRange`, `maxRange`, `duration` | Tumble |
| `bristle` | A stance with a side: a direct hit from inside the arc takes `reduction` less off and is answered with a volley, once per `interval`. Ground strikes, burns, zones and slams are not turned. No attack or cast; walks and turns slowly; C drops it. | The guarded arc, thinning out | `duration`, `moveMultiplier`, `halfAngleDeg`, `turnRateDeg`, `retaliate` | Bristle, Barbed Bristle |
| `block` | A frontal shield held toward the cursor for `duration` (Battlerite's Bulwark): every hit from inside the arc is stopped whole, damage, statuses, shove and pull; a shot ends on it, a piercing one too (event `shieldBlock`). A blow struck on it that is not a shot gets its dealer `punish`; with `punishShots`, a shot's shooter too, wherever it stands. With `stores`, its champion gets a shield worth `share` of the damage it stopped (at most `max`) when the stance ends, however it ends. Ground strikes, burns, zones and slams pass. Not a counter: nothing breaks it but control that shuts abilities, and it is not spent. No attack or cast; walks and turns slowly; C drops it. | The guarded arc, thinning out | `duration`, `moveMultiplier`, `halfAngleDeg`, `turnRateDeg`, `punish`, `punishShots`, `stores` | Shield Wall, Wax Seal |
| `buff` | Statuses on the caster and allies within `radius`, after a `cleanse` if set (`frees`: only slows and roots are thrown off). `blast`: enemies within its `radius` take its `onHit`, thrown away from the caster (Plating). `companion`: its companion gets them too. `ward` (with `target`): on an ally a link instead, `share` off every hit past their shield, until the two are over `range` apart. `longerNear`: they last `duration` instead with an enemy under the status `on` within `range`. `spendsMagazine`: every round left is spent, each status lasting `perRound` seconds a round. A buff may block its caster's buttons only as a priced ultimate (`PRICED_BUFFS` in `content.test.ts`). | None; its circle when it has a wind-up and a radius | `status` | Overwind, Allegro, Blubber, Frenzy, Give Chase, Masquerade |
| `veil` | Unseen by enemies however close they stand (only a companion's `revealRange` sees through it); walks faster; the next empowered strike is ready. Another ability or a direct hit ends only the veil; the cloud where it began stays visible. `ambush`: what that strike lands instead. | None | `duration`, `moveMultiplier` | Broth Steam |
| `switch` | Trades places at once with the caster's double that shoots and stands nearest the cursor. With none out: a blink of `maxRange` that leaves a still image for `image` seconds. A mobility. | None shown to the other team | - | Switch |
| `fakeOut` | A stance only its own team sees: the next direct hit lands on nobody. With a double out, the caster stands where it stood and the double pops; with none, it steps `step` toward its aim under a veil. `cloud`: statuses round the pop. | Its own team only | `duration`, `moveMultiplier`, `veil` | Fake Out, Double Bluff |
| `mirrors` | `count` places on a ring round the cursor's point at the press. When the wind-up ends the caster stands at the place nearest its cursor and doubles fill the rest (`damage`: their share); a place inside something solid is skipped. Meanwhile a switch is back after `switchCooldown`. | The ring and a spot at each place; the caster's own for its team only | `maxRange`, `radius`, `duration` | Hall of Mirrors |
| `melt` | Sinks into a puddle: invulnerable (unless `invulnerable: false`), slipping past champions, doing nothing else; then rises, and enemies in `radius` take `onRise`. `companionRise`: it rises beside its companion. `frees`: going under throws off a slow (a root and a ground hold the press itself while the melt is a mobility). `recastAfter`: its button again rises at once. Faster than a walk, it is a mobility. | No wind-up; the rise's area fills while it is down | `duration`, `moveMultiplier`, `invulnerable` | Melt |
| `effigy` | Raises a solid effigy of the enemy champion nearest the aim that its side sees within `range` (with nobody, it does not start). Its side's hits on it land on the victim (`share` of the damage, the statuses, the shove); anybody else's only break it. [ADR 0033](adr/0033-effigy-forwarded-hits.md). | Where it will rise, and a mark on its victim | `distance`, `duration`, `hp`, `radius`, `cover` | Effigy |
| `foldOver` | A crease through a point; after `delay`, every enemy champion on the ground within `depth` beyond it takes `onHit` and is put at its mirror image across the line (inside something solid: the nearest free place, and a slam or a bump as a shove would end). The orb beyond it is struck and folded over too (no slam: it has no stun). Allies and companions are not moved. | The crease, its far side shaded and filling, an arrow across | `maxRange`, `halfLength` | Fold Over |
| `trap` | Sets a trap at a point up to `maxRange` away. It arms in `armTime` (seen by everyone meanwhile), then lies `duration`, seen by its own side and by an enemy eye within `revealRange` (`trapVisibleTo`). The first enemy champion on the ground to step within `radius` springs it: `onHit`, as a ground strike. One more than `maxActive` takes the oldest away. The control it holds may be longer than a free one (the control budget's rule 4, `content.test.ts`). | The trap, open while it arms (`Fx.ts`) | `maxRange`, `radius`, `armTime`, `duration`, `revealRange`, `maxActive`, `onHit` | Snare |
| `companionCommand` | Summons the companion and sends it to the aim point; what it does is its `CompanionDef.command` ([GAME_DESIGN.md "R"](GAME_DESIGN.md#r)). | The command's own | - | Wisp, Hound, Double, Spirit |
| `maw` | A stance with a side: every enemy shot from inside the arc is swallowed into the mouth, and all are spat back along the aim (each with its whole range) when the stance runs its time; shut early by control, it loses them. A blow that is not a shot, from inside the arc, is negated and its dealer gets `punish`. No attack or cast; not while the mouth is full. | The arc, thinning out | `duration`, `moveMultiplier`, `halfAngleDeg`, `reach` | Open Wide |
| `gulp` | Everything in the cone is inside the caster for up to `hold`: champions friend and foe, crates, barrels, the orb. He swells, is unstoppable, and of his buttons only those in `usable` work. Each tick enemies inside take `enemyTick`, allies get `allyTick`; a lit barrel burns on and, burnt down, blows up where he stands and lets everything out. The button again, or the time, spits everything out ahead, each its own way at random in the cone (one slice of it each): enemies thrown (`release`), allies landing in it (`allyRelease`), crates flying, the orb set down; `cough` damage taken lets everything out with nothing more. | The cone | `range`, `halfAngleDeg`, `swell`, `moveMultiplier`, `tickInterval`, `usable` | Big Gulp |
| `spit` | The basic attack while the mouth is full (`Champion.mouth.spit`). Caught shots are not its: a maw spits them itself as it shuts (several: a fan). A crate is thrown; the orb is sent rolling (`orbSpeed`) and rams who it meets; an ally is thrown and lands without a blow; the companion flies as a shot of its own. | A strip to its reach | `spreadDeg`, `crateSpeed`, `orbSpeed`, `ally`, `companion` | Spit Out |
| `encore` | A shot allies catch; anything solid stops it. The first allied champion it reaches, or its caster's own fork, gets back the button (RMB, Space, Q or E) it used last that is still on cooldown. `onEnemy`: the first enemy reached takes a hit instead. Nothing to give back: `emptyCooldown`. | A line | `speed`, `range`, `radius`, `visual` | Encore (shelved) |
| `possess` | A lunge into a body ("Into a body" below): up to `range` toward the cursor; the first champion in the way, or its caster's own `bat` (`intoCompanion`), is its host. An enemy is stunned while the caster is inside, `enemy.hold` at most, and takes `enemy.onHit` as the caster bursts out; a friend has `ally.status` for up to `ally.time`. A mobility. | The path, to the cursor | `range`, `duration`, `enemy`, `ally`, `out` | Possession |
| `vein` | A tie of blood to the first champion, friend or foe, or the orb, within `radius` of the line to the cursor, nothing tall between; with nobody there it holds nobody and is not paid for. A friend heals `heal` at once and `drip` for every hit of the caster's or of its bat's on an enemy champion or the orb. An enemy or the orb takes `enemy.onHit`, an enemy has `enemy.status` while held, and every such hit on them heals the caster `enemy.drip`. It lasts `time` seconds and breaks past `leash` metres, or when one of the two leaves the field (`ChampionUnit.vein`, `packages/sim/src/vein.ts`). | The line, to its range | `heal`, `drip`, `time`, `leash`, `enemy`, `paysBlood` | Vein |
| `slowDome` | A circle at the aim point: enemy shots inside fly at `shotSpeed` of their speed, and every `tickInterval` it puts `status` on the enemy champions inside (not a hit). It blocks nothing and hurts nobody. | Its circle | `maxRange`, `radius`, `duration` | Fermata (shelved) |
| `rewind` | The caster and every living ally within `radius` go back to where they stood `seconds` ago, and to the health and heal cap they had then if that was more; control and debuffs fall off. Energy and cooldowns are not given back. [ADR 0032](adr/0032-history-in-match-state.md). | Its circle, and a line from each champion to where it will stand | `sampleInterval` | Da Capo (shelved) |
| `heave` | The nearest movable enemy champion in the cone is held overhead for `hold`, helpless, while the carrier is unstoppable. Then it is thrown along the carrier's aim as it is then (`onHit`'s knockback, a slam like any shove). The sweep bats the orb and crates; a miss still costs the energy. | The cone, then the throw's path, filling as the hold runs out | `range`, `halfAngleDeg`, `moveMultiplier` | Heave-Ho |

### Options on a kind

What a designer adds to a kind, rather than a kind of its own.

**On a projectile** (`ProjectileAbility`):

| Option | What it does | Example |
|---|---|---|
| `fan` | Several shots from one press, `spreadDeg` apart, one along the aim: a shotgun, all round a ring. `onePerTarget`: a unit is hit by one shot of the volley, thrown away from where it was fired. One line per shot is drawn. | Quill Spray, Quillburst, Fanfire |
| `burst` | A volley of `count` shots `interval` apart, each at the cursor as it is then. A higher tier may stop the remaining shots after the initial lock (ADR 0066). Stuns and strong shoves cut it short. `last`: what the last shot lands. | Moonshard, Drumfire |
| `magazine` | Fired from a drum of `rounds`. The last round puts the champion under `reload`; left alone for `idle` with rounds missing, it is topped up. The rounds left are shown to everyone. `damage`: a number per round, hotter as it empties. `unload` (with a fan): one press fires every round left. | Six-Shooter, Fanfire |
| `pierce` | Goes through up to `count` units, crates and wood barriers, each taking `damageLoss` off the next hit. Stone, concrete, raised walls and the arena wall stop it. | Longshot |
| `kindled` | What the shot becomes after crossing its owner's firewall. | Fire Bolt, Fireball |
| `thrown` | The caster's own weapon (`ThrownWeapon`): it flies to the cursor through everyone, lies there (or before something solid or a raised shield) for `lies` seconds, then flies to its caster wherever they are, at `speed`, through walls, and whoever is on the way takes its `onHit`. Meanwhile they have no basic attack and no second throw (`ChampionUnit.unarmed`). Their dash takes it up (`through.weapon`), a leap with `recallsWeapon` calls it back; lost to a well, a maw or a deflection, or its caster dead, it counts as back in hand. | Comet |
| `splash` | Bursts where it stops on an enemy or against anything solid (not at the end of its range): every other enemy within `radius` of that point takes its `onHit` too, as a blast (no shove, no pull). | Spicy Tteokbokki |
| `hook` | With `OnHit.pull`: the first enemy hit is dragged to `stopDistance` in front of the caster; a crate is yanked to his feet, the orb pulled in. | Harpoon |
| `throughCompanion` | What the shot does at its owner's companion: `split` (into shards), `spill`, `feed`, `stamp`, `ring`, `nudge`, `detonate`, `fling` (hooks it as cover and swings it round the caster), `pullCaster` (unused). | Fireball, Mothdust, Hex Candle, Note, Harpoon |
| `throughAlly` | Passes through an allied champion and puts these statuses on it, once a shot. | none now (Mothdust's regen was) |
| `allyCooldown` | Passes through an allied champion and moves its running cooldowns on RMB, Space, Q and E forward this many seconds. | Note |
| `allyHeal` | Passes through an allied champion and heals it this much at once, once a shot (once a volley for a fan with `onePerTarget`). | Aria |
| `stopsOnAlly` | With `allyCooldown` or `throughAlly`: the shot ends on the first allied champion it reaches instead of flying on. | Note |
| `jump` | Where the shot lands it jumps once to a champion of the other side within `radius` of the one it reached (Battlerite's Blood Kunai): off an enemy champion to the most hurt allied champion, the caster too, who gets `allyHeal` and `throughAlly`; stopped on an ally (`stopsOnAlly`), to the nearest enemy champion, who takes `onHit`. The orb is an enemy to it both ways: jumped off, and jumped to when it is the nearest. Nobody within it: no jump (the `shotJump` event). `chain`: it goes on jumping, `hits` landings in all and `time` seconds apart, `damageLoss` and `healLoss` weaker each time: to a champion of the other side (one not struck yet first), else to the orb, a companion or one more of the same side, once each. | Aria, Arpeggio |
| `tongue` | Ends at the aim point with a line back to the mouth. An enemy takes its hit; so does the orb, which is then swallowed instead of dragged (if the hit did not break it); a crate, its own companion or the ally nearest its tip (within `allyRadius`) is swallowed. Not while the mouth is full. `allyHeal`: the ally it swallows is healed this much at once. | Tongue |
| `tether` | Sticks to the first thing it meets. Something tall: the caster is pulled to it and perches for up to `perch`. An enemy: its hit, and the caster is pulled to it. `landed`: statuses when that brings it down. | Dragline |
| `companionEcho` | Its companion fires from cover at the same moment, parallel to the caster. | Quillburst |
| `needle` | The shot pushes planted needles along its path and plants one past a victim or where the shot ends. | Needlework |
| `charge` | Held to draw ([ADR 0027](adr/0027-hold-to-charge.md)): the wind-up lasts as long as the key is held, to `time`; range and damage go from their `min` to the shot's own by the share held. `full`: what a full draw lands instead; `fullPierce`: it goes through as `pierce` says. | Windlass |
| `companionCharge` | With its caster's own spirit out, the shot does not leave the hand: the spirit flies in its place from where it is, toward the cursor, with the shot's range, speed and on-hit, and sits on the champion it strikes ("A spirit that hangs or sits" below). The lane is drawn from the spirit. | Spirit Rush |
| `streak` | Every `hits`-th hit in a row on one enemy puts these statuses on it (again), so a run kept up keeps them on; a hit is in the run within `within` seconds of the one before. A hit by the same champion's companion counts when its `CompanionDef.streak` says so; a hit on another enemy, or a longer gap, starts the count over. | Bolt |
| `melody` | Shots that land in a row, on anybody they do something to (an enemy, its companion, the orb, a friend), each add a tone, `tones` counting at most; one that lands on nobody ends it, and so do `within` seconds without a hit. Shown to everyone over the health bar. | Note |
| `chord` | Plays the tones held and spends them as it is fired: each adds `damage` and `heal` to the shot, at every landing of one that goes on jumping. | Aria, Arpeggio |

**On a hit** (`OnHit`):

| Option | What it does | Example |
|---|---|---|
| `knockback` | A shove ("Knockback and the slam" below): `distance`, `duration`, `slamStun`, `slamDamage`, `toward` (a tug back toward the source), `falloff` (full up close, down to `min` far off), `over` (thrown through the source to land behind it, always strong; the orb is thrown so too, and a companion a shove moves, cover included, passes through the thrower as a body does). | Pincer, Fanfire, Pinch Toss, Crab Slide, Keelhaul |
| `pull` | Drags the target to `stopDistance` from the source. A pull does not slam, unless `slamsIntoCompanion`: a drag that runs into the puller's own companion lying as cover is a slam there. | Harpoon, Gaff's combo |
| `prolongs` | A status the target already has runs longer, never past its first length. | Fire Bolt |
| `cutsCooldown` | Off an enemy champion, the dealer waits less for one of its buttons; `byCompanion`: more within `radius` of its own companion. | Cleave |
| `drawsBlood` | Off an enemy champion or the orb, gives its dealer this many charges of blood ("Blood" below). | Blood Orb |
| `delaysCooldowns` | The target's running cooldowns on RMB, Space, Q and E are this many seconds longer; a ready button stays ready. | Note |
| `healsCaster` | Off an enemy champion or the orb, heals the dealer (the heal cap holds it). | Tongue, Fang |
| `wakeDamage` | Replaces base damage on a champion still asleep from the caster's own ability. Resolve one hit before waking them. | Phalena’s Mothdust |
| `barbs`, `light` | Stacks of `quills` or `light` on the target (`light.stacks` of them at once, before the hit's shove). | Hystrix's hits, Moonshard, Undertow (three) |
| `pin` | A nail in place of a shove: with something solid within `reach` behind the target along the blow, it is driven into it, a strong impact whatever the distance (a slam with `stun`, a bump into wood); with nothing there, only the damage. The orb with something solid within `reach` behind it is driven at it as a shove sends it (it has no stun). | Long Quill |
| `feedsDoom`, `fillsDoom`, `snuffsDoom` | Feed the same champion's doom, fill it at once, or set it off now. | Drip, Wax Seal, Melt's rise |

**On any kind and on the kinds that reach allies:**

| Option | What it does | Example |
|---|---|---|
| `uses` (`AbilityCommon`) | Charges: the button holds this many presses, and its `cooldown` is the time one takes to come back, one after another. Ready while a charge is left; the slot shows them as pips. An EX spends the same charges. | — |
| `allies` (`GroundAoeAbility`) | The circle heals allied champions inside it, the caster included, and puts these statuses on them, as it strikes the enemies. `feedsCompanion`: it also feeds the caster's lantern inside, as that many Mothdust through it would. | Moonpollen |
| `paysBlood` (`VeinAbility`) | Paid for in blood as it goes off: every charge its caster holds, and `Champion.blood.price` health for each one short of `max` ("Blood" below). | Vein |
| `spheres` (`GroundAoeAbility`) | As it goes off, `count` spheres fly out of each enemy champion it struck, each to an allied champion drawn by lot among those within `radius` of that enemy, the caster too, who heals `heal` (`MatchState.spheres`, `packages/sim/src/spheres.ts`). Off the orb and an enemy's R, nothing. | Blood Rite |
| `spendsLight` (`GroundAoeAbility`) | At impact, consume all charges from the caster’s hanging lantern overlapping the circle. Each charge adds this much damage to the blast. The lantern remains at base light. | Moonburst |
| `cloud` (`GroundAoeAbility`) | It hangs as a cloud for `duration` once it has gone off: whoever comes into it gets what it gave those inside, once each (an allied champion `allies`, an enemy `onHit`, the orb as an enemy), and keeps it when they step out (`MatchState.clouds`, the `cloudTouch` event). | Moonpollen |
| `target` (`BuffAbility`) | No area: the buff goes at once on the allied champion nearest the cursor within `range`, or on the caster when nobody is nearer (`allyNearCursor` in `state.ts`, the same pick as Rosmar's ride). | Allegro |
| `takeoff` (`LeapAbility`) | A blow round where the leap starts, before the champion leaves the ground: `radius`, `onHit`, `cratePush`. | Sforzando |
| `ringsCompanion` (`LeapAbility`) | Landing within this many metres of its own standing companion rings it, as a `ring` shot does. | Flutter |
| `landing.allies` (`LeapAbility`) | Statuses for allies within the landing's radius, and always for the caster: a support is an ally of its own. | Flutter |

A combo and a charge also live on a kind: `ConeAbility.combo` (every `every`-th swing in a row, hit or miss, lands the
combo's on-hit; more than `window` seconds without a swing starts the count over: Rosmar's Gaff) and
`SmashAbility.charges` (Krom's Maul charges every 5 s while empty, pausing during its own wind-up).

**POWER** lives on the weapon (`weapon.power`). Krom, Atrax and Gochu keep one charge until a basic attack
fires, even on a miss. Interrupting a wind-up leaves it ready. Frenzy powers every swing begun during its duration.
The HUD lights the primary slot in the champion's colour, with sparks and a sound on readiness.

### The candle

A `doom` whose spec has `drain` (Tenebra's Hex Candle, Short Wick, Wax Seal). When it goes off, its damage lands and
the champion that put it on heals that share of it (nothing while that champion is dead). A cleanse puts it out. It
**can be outlived**, as in Battlerite: if its bearer is invulnerable or immaterial as it goes off (a brace, Melt, a
leap in the air, a blink fading out), it deals nothing and heals nobody. Setting it off early (`snuffsDoom`) is the
answer. It is drawn as a candle over the head that shortens with its time, its flame bigger with every feed.

### A mouth, and being inside

A champion can have a **mouth** (`Champion.mouth`; Chanchu; [ADR 0031](adr/0031-inside-another-unit.md)). It holds one
thing at a time for up to `hold` seconds: a shot an open maw caught, a crate, the orb or his own companion his tongue reached,
or an allied champion at the tongue's tip (`allyHold` at most; the ally leaves early with its own mobility key). While
it is full the basic attack is Spit Out, and what would fill it again (the tongue, the maw) is struck through on the
HUD. What runs out of time is dropped in front of him: an ally steps out, a crate or the orb drops, a shot is gone, the companion
rides him. Everyone sees what he holds: the cheeks puff, and a token over his head shows the thing.

A unit that is swallowed is **inside** its holder: alive, carried along, and off the field for everything. No hit,
status, shove, zone, shard or dais reaches it; it is no eye for the fog; bots do not aim at it; it can press nothing
but its way out. The orb held in a mouth (off the tongue, or in a Big Gulp) is not dead: nobody can hurt it, and it does
not come back at the centre meanwhile. A Big Gulp takes crates and barrels too; a lit barrel goes on burning inside.

A champion can also be inside **his own companion** (Gochu in his Kimchi Jar; [ADR 0059](adr/0059-a-champion-inside-his-own-companion.md)):
the same `inside`, with `ChampionUnit.hide` holding the clock (`jar.ts`). His Space (`hidesInCompanion` on the scurry)
takes him in when it ends at the standing jar; inside he heals on a clock, and his one press is the same key again
after `minTime` (read by `secondPressOf`), which climbs out and plays his `outSlot` at once for free (`playFree`). The
jar's own end lets him out: its time, his side's break (no stun), an enemy's break (stunned `brokenStun`).

### Blood

A champion with `Champion.blood` (Varga; `packages/sim/src/blood.ts`) holds charges, `max` at most, drawn by hits with
`drawsBlood`. They go together `lasts` seconds after the latest; a miss takes none. What `paysBlood` spends them all and takes `price`
health for each one short. That health is not damage (no shield, no energy for anyone, never the last point), but the heal cap
follows it down. Everyone sees the charges, as drops over the health bar.

### Into a body

A `possess` (Varga's Possession; `packages/sim/src/possess.ts`, [ADR 0073](adr/0073-a-champion-inside-another-by-its-own-lunge.md))
is a lunge in plain sight: it can be struck, shoved off its way or stopped by what is solid. Once in, the champion is **inside**, as
in a mouth: nothing reaches it, and it goes wherever its host goes. Its host dead, swallowed or hidden, it is out where
the host was. An enemy who cannot be held (`unstoppable`) is only struck; what stops a blow from in front stops the
lunge. The same key lets it out of anybody at once, an enemy included (`secondPressOf`): the stun it came with ends there.
Out, it slides toward the cursor past bodies, never through a wall. Its own side sees the way out as an arrow from the
first moment (`possessExit`; not out of its bat, which it flies), and the second press over the host's bar; the enemy sees only the ring round the host.

With `enemy.puppet` an enemy is walked and not stunned (status `puppet`): the host keeps its own body, pace and place on the
floor, and only its legs are the caster's. Freed of the hold by a friend, of either kind, it is left at once.

Into its own `bat` (`intoCompanion`) it is the one who steers. The bat is then a fighter with its champion's keys: it walks
where they say at its own speed and has more health. Its basic attack fires the same projectile as its champion, from
the bat's position, with the usual damage, range, cooldown, blood and heal. It keeps `castMoveMultiplier` of its
flight speed while winding up; control or leaving the bat interrupts that shot. Control, slows and shoves take hold of
it as of a champion, and killed, it drops its champion where it was. Left, it carries home the blood already drunk
during its autonomous bites. When the clamped endpoint of the lunge is within `call` meters of it, the bat quickly
flies to that point for the physical meeting; both paths must be free of solids, and a champion or the orb reached
earlier still takes the lunge.

### A spirit that hangs or sits

Efua's Spirit (the `spirit` command, `packages/sim/src/spirit.ts`;
[ADR 0065](adr/0065-a-spirit-that-sits-without-being-inside.md)). Sent to a point, it **sits** on the champion nearest
that point, an enemy within `sit.reach` (3 m) of it or one of its own side within `sit.radius` (1.5 m), and otherwise
**hangs** there; hanging, it leaps onto the first enemy to come within `sit.reach`, or sits It hangs for `duration` (5 s); each time it sits it has `sit.duration` (3 s) of its
own, however long it had hung.

- **Sitting is not being inside.** It stays on the field, on its host's back (`sit.behind`, 0.6 m behind the host's
  middle), and goes where the host goes. It can be struck there: a shot from behind meets it first, one from in front
  meets the host, and the host's own shots leave from in front of it. Killed, the ride is over (and its command waits
  as for any companion killed). Its host gone from the field (dead, swallowed, hidden in a jar), it hangs where the
  host was. Nothing shoves it or holds it while it hangs, sits or flies.
- **On an enemy**: `enemy.status` (a 30% `weaken`) is put on every `interval`, so it ends soon after the Spirit is off;
  a fear her burst puts on that enemy lasts `enemy.fearLonger` (30%) longer.
- **On an ally or herself**: control is thrown off at once (control only, not debuffs), and `ally.status` (a 25% `haste`
  and 5 energy a second, `surge`) holds while it sits. The status tag counts down the Spirit's own time.
- **`feed`**: a hit of the named button (her Cowrie) on the enemy it sits on keeps it there 0.5 s longer (less than
  the time to the next shell: it runs out all the same) and brings `cutCooldown`'s button back sooner. On its own side a hit on anything counts
  (a companion, the orb), for the time alone.
- **Her shot is the Spirit** (`ProjectileAbility.companionCharge`) while it hangs or is on its way: it flies toward the
  cursor, over what stands on the floor, the shot's range at its speed; the first enemy it touches takes the shot's on-hit,
  thrown the way it flies (the orb too; a crate is sent on and does not stop it), and it sits on a champion it struck.
  Touching nobody, it hangs where the flight ends. While it sits on somebody the shot leaves her hand and the Spirit stays;
  the enemy it sits on takes the damage and no shove (`spiritHolds`).
- **The link** (`leash`): hanging, sitting or flying for her shot, a Spirit further than `range` (15 m) from her is gone at
  once (`companionLeave` with `snapped`), and what it gave its host with it. The shot it flies for ends where the link
  does: it hangs there. From `strain` (11 m) on the link is drawn redder, thinner and trembling.
- **Her blink goes to it** (`BlinkAbility.swapCompanion`), the cursor within `snap` of it: hanging, the two swap places;
  sitting on another fighter, she lands beside its host. On herself, it is a plain blink.
- **Her burst goes off round it too** while it hangs or sits on an enemy (`NovaAbility.companionBurst`): a status of that hit that walks
  its bearer (a fear) walks it from the Spirit; whoever stands in both bursts takes the one whose middle is nearer, and its host runs from the caster.

## Status effects

Every timed condition a unit can be under is a **status**, one row in `packages/content/src/statuses.ts`
([ADR 0009](adr/0009-status-system.md), [ADR 0014](adr/0014-status-modifiers-and-hooks.md)). Forced movement (a
knockback, a pull) is not a status: it is a movement with a direction, on `OnHit`.

| Status | Tag (rank) | Category | Stacking | What it does | Used by |
|---|---|---|---|---|---|
| `stun` | STUN (4) | control | longest | No walking, turning, abilities or basic attack; interrupts | Meteor, Pounce off a wall, Fold Over, the Votives' circle, Shield Bash on a slowed enemy, slams |
| `sleep` | SLEEP (4) | control | longest | A stun that any damage ends, a burn's tick included; the hit that put it on does not | Lullaby, Vigil's end |
| `fear` | FEAR (4) | control | longest | Walks away from the champion that put it on, or from the unit it was put on from (Efua's hanging Spirit: `StatusState.from`; that unit gone, from the champion again); no abilities, basic attack or aiming. Champions only | the Hound's pounce, Run to Ground, Dread; Eyespots (shelved) |
| `lure` | LURE (4) | control | longest | Walks toward the champion that put it on (to its double, if one is out) and stops there; no abilities, basic attack or aiming. Champions only | Lure |
| `puppet` | PUPPET (4) | control | longest | Walks where the movement keys of the champion inside it say, at its own pace, and stands when nobody is in there; no abilities, basic attack or aiming. Champions only | Puppeteer |
| `tied` | TIED (3) | control | replace | Tied to whoever put it on by `amount` meters of rope; blocks nothing. Further from them than that, it snaps into what the spec's `snap` says (a status row with `tether`). Its holder dead or off the field, it ends with nothing. Champions only | the Lasso (snaps into a 0.75 s `root`) |
| `net` | NET (4) | control | replace | Nothing at all, as under a stun; interrupts. Ends once its bearer has taken `amount` damage, or with its time | none now (Net Bolt's first version) |
| `bubble` | BUBBLE (4) | control | longest | A stun with a shield on the victim: the bubble takes the next `amount` damage. It ends when that is beaten off or its time is up. Champions only | the Tadpole spat at an enemy |
| `root` | ROOT (3) | control | longest | No walking and no mobility; can still cast. Does not interrupt | the Snare, Maul's heavy blow, Quill Rain, the Lasso's snap, Open Wide's punish, Melt's rise, the Bog's sink |
| `silence` | MUTE (3) | control | longest | No abilities; the basic attack and walking still work. Interrupts an ability's wind-up and a channel that can be stopped. Champions only | Sealed Lips, Jinx (what a fizzled press ends in), Masquerade |
| `disarm` | DISARM (3) | control | longest | No basic attack (a companion cannot bite or shoot); interrupts a basic attack's wind-up | unused |
| `ground` | GROUND (3) | control | longest | No mobility; walks, attacks and casts. Does not interrupt. Champions only | Bog, Tangle |
| `adrift` | ADRIFT (3) | control | longest | No walking and no mobility; every shove, tug and drag carries it `amount` further | unused |
| `frog` | FROG (3) | control | replace | A polymorph: no abilities and no basic attack; it walks, slower by the spec's own `slow` (a steady fraction, gone with the frog). Interrupts. Paper Frog increases damage taken by 25%, including the breaking hit. Ends once its bearer has taken `amount` damage, or with its time. Champions only | Paper Frog |
| `slow` | SLOW (1) | control | strongest | Move speed × (1 − `amount`); `fading` wears off evenly | heavy basic attacks, Axe Throw, Leap, Harpoon, Tangle, zones, rifts, a bump, Masquerade |
| `burn` | BURN (1) | debuff | most | `amount` damage a second in 0.5 s ticks; does not give a veil away. Champions only | Pyra's shots, Firewall and Wisp; Gochu's Tteokbokki, trail, Crab Ramen and Kimchi Jar; hot stone |
| `maul` | MAUL (1) | debuff | longest | A hound pursues the bearer. Each 0.5 s tick deals half of `amount` in bite range with a clear path. Escaping or leaving the ground avoids the tick | Run to Ground |
| `bleed` | BLEED (1) | debuff | most | `amount` damage a second in 0.5 s ticks; the ticks come twice as often (`walking`) while its champion walks, under its own legs or driven (a fear), not in a leap, a dash, a blink or a shove, nor rooted. Champions only | Barbed Bolt, Snare |
| `revealed` | REVEAL (2) | debuff | longest | Seen through the fog and through a veil | unused (the Hound's old scent) |
| `wound` | WOUND (2) | debuff | strongest | Every direct hit on it heals the champion who dealt it by `amount` of the health it took; burns, zones and slams heal nobody. Champions only | Open Wound |
| `magnet` | MAGNET (2) | debuff | longest | Blocks nothing. A disc of the champion who put it on that turns back while it is on flies at the nearest magnetised enemy instead of at its Core or at him, to where that enemy stood as it turned (a fixed point, as every return), and nobody catches it there. A ring at the feet. Champions only | Disassemble, Remanence, Flux |
| `prey` | PREY (2) | debuff | longest | Every hit on it, from anybody, deals `amount` more (a "more" factor on damage taken, counted in full) | Bolt's third hit in a row, Run to Ground |
| `light` | LIGHT (2) | debuff | replace | Stacks (`OnHit.light`): each adds 0.5 m to anybody's shove or tug (`rules.displacement.lightPerStack`), which counts toward a strong shove, and makes a drag 10% faster (`dragPerStack`). Motes circle the head. Champions only | Moonshard |
| `quills` | QUILL (2) | debuff | replace | Stacks (`OnHit.barbs`). The next slam or bump the same champion causes drives them all in: more damage and stun per stack, and they are spent. Champions only | every hit of Hystrix's |
| `blind` | BLIND (3) | debuff | replace | Its own eyes see no further than `amount` metres; its team's other eyes see as ever | Flit, Double Bluff |
| `weaken` | WEAK (3) | debuff | strongest | Direct damage and outgoing healing fall by the same fraction. Each heal, including self-healing and each regeneration tick, checks the healer before applying the heal cap. Arena pickups, shields, burns, zones and slams are unchanged. | Wingbeat, Unravel, Cross Stitch, the Spirit on an enemy |
| `doom` | DOOM (2) | debuff | strongest | When its time runs out, `amount` damage, credited to whoever put it on. Cleansed in time or outlived, nothing ("The candle" above). Champions only | Hex Candle, Short Wick, Wax Seal |
| `jinx` | JINX (3) | debuff | replace | The next ability its bearer starts (not the basic attack) does not happen: the button goes on the jinx's cooldown, the bearer is silenced, the jinx is spent. Blocks nothing itself. Champions only | Jinx |
| `lento` | LENTO (2) | debuff | strongest | Every cooldown runs `amount` slower (`sparesBasic`: not the basic attack's, Ritardando). Holds nobody, so a cleanse takes it off. Champions only | Aria, Tacet, Ritardando, Mask Circle, Masquerade |
| `haste` | HASTE (1) | buff | strongest | Move speed × (1 + `amount`). Holds off every slow while it lasts (see Rules) | Overwind, Flutter, Allegro, Give Chase, the Standard's ring |
| `regen` | REGEN (1) | buff | most | Heals `amount` a second in ticks, up to the heal cap. Champions only | the Lantern Moth's light, Vigil, Big Gulp, Blubber |
| `surge` | SURGE (2) | buff | most | Fills the energy bar by `amount` a second, on top of what the dais gives. Champions only | Efua's Spirit on her or an ally |
| `tempo` | TEMPO (1) | buff | strongest | Every cooldown runs `amount` faster, the basic attack's and the command's too. Champions only | the Fork's hum, Aria |
| `shield` | none (0) | buff | strongest | A smaller one never takes the place of what is left of a bigger one. Absorbs `amount` damage. Not held back by the heal cap. Champions only | Flame Shield, Stoneskin, Wingbeat, Allegro, Spit Out, Big Gulp, what Shield Wall stored |
| `unstoppable` | STEADY (3) | buff | longest | Ignores all control, knockback and pull; damage lands | Big Gulp, Heave-Ho; Stoneskin, Whirlwind and Landslide |
| `invulnerable` | IMMUNE (3) | buff | longest | It stands there and hits land on it (a shot is spent), but do nothing: no damage, no control, no debuffs. Not a dodge: a champion in a jump or a teleport is out of reach, with no status ("Out of reach") | Melt; a brace counts as it, but for Stoneskin |
| `guard` | GUARD (3) | buff | strongest | Every hit takes `amount` less off. Not control: a shove still shoves, a slam still stuns | Tumble, Blubber, the Standard's ring |
| `pact` | PACT (3) | buff | strongest | Every hit takes `amount` less off. A direct one is dealt back to whoever struck for that much (it is turned by nothing, and not turned back again), and, worn by somebody else, heals the champion who put the pact on by as much. Champions only | Blood Pact |
| `frenzy` | FRENZY (3) | buff | longest | Move speed × (1 + `amount`); no button of its own but the basic attack; powers every basic attack; sees every enemy champion through fog, grass and veil, while its own screen is a blood haze. Champions only | Frenzy |
| `counter` | COUNTER (3) | stance | replace | The next direct hit is negated and punished; a directed shove breaks it (below) | Backflip |
| `veil` | HIDDEN (2) | stance | replace | Unseen by enemies, however close; ends on control that shuts abilities | Broth Steam, Fake Out's step |
| `hover` | FLOAT (2) | stance | replace | Off the ground (no knockback or pull); attacks and casts as ever. Not Airborne: shots and blows hit it | Flight (test kit) |
| `bristle` | SPINES (3) | stance | replace | Direct hits from inside the arc take its `reduction` less off and are answered; no attack or cast; ends on control that shuts abilities | Bristle, Barbed Bristle |
| `block` | BLOCK (3) | stance | replace | Hits from inside the arc are stopped whole: no damage, control or shove; no attack or cast; ends on control that shuts abilities | Shield Wall, Wax Seal |
| `reload` | RELOAD (3) | stance | replace | The drum is empty and filling: no basic attack. Nothing ends it early but a recoil that `reloads`: no cleanse, no immunity | Six-Shooter, Fanfire |
| `perch` | PERCH (2) | stance | replace | Up on top of what it clings to (beside the arena wall): cannot walk (turns and casts); no shove, pull or drag; zones, rifts and ground strikes do not reach it, shots and blows do: it is not Airborne (the wall under it does not stop a shot headed for it). It is above the walls (`overWalls`): sees and is seen over them within reach. The basic attack's button drops it to the spot it came up from, a leap leaves from it any way | Dragline, Pounce onto a stake |

Every row also says what the status does in a line for the player (`description`, no numbers: the ability gives
them; its Russian in `i18n/ru/statuses.ts`): the menu shows it in a popup over the status in a description.

The tag colours of `frog`, `lure`, `bubble`, `jinx` and `tied` are placeholders, not yet approved.

### Rules

- **Categories decide immunity.** Control is ignored by an unstoppable unit (the status, a brace, an unstoppable
  channel or charge); debuffs only by an invulnerable one; buffs and stances always take. A cleanse removes control
  and debuffs.
- **In the air and gone are not statuses.** A champion in a jump (Airborne) or in the frames of a teleport (Immaterial)
  takes no control and no debuff, as an immune one, and is not even hit; it has no row here, no tag and no time to run
  down: the action it is in says it ("Out of reach"). What it already carries runs on: a slow or a burn counts its time
  down in the air, the burn's ticks deal nothing, a doom that goes off there is outlived. Buffs from its own side take.
- **Stacking.** *longest* keeps the longer duration. *strongest* keeps whichever is stronger at this moment, so a light
  snare never replaces a heavy slow; of two equal, the longer. *most* keeps the one with more left to give (`amount` ×
  seconds left) and never resets the clock of its ticks: a small burn never puts a big one out, and a puddle that puts
  its burn on every tick keeps it ticking on time. *replace* overwrites.
- **Held off** (`suppresses`): a status can hold others off while it is on. A haste holds off any slow, whatever its
  strength: a slow already on, or put on meanwhile, keeps its clock running but does nothing and reads as not there
  (no speed, no tag, nothing on the model, nothing to a bot). When the haste ends, a slow with time left takes hold for
  that time, a fading one at the strength its clock has reached. Stacking still meets the held one (the stronger stays),
  and a cleanse still takes it off. One level deep only: a status that holds others off is never held off itself.
- **What a status blocks** is data (`blocks`: move, mobility, abilities, basic, turn). An `interrupts` status also stops
  what it blocks that is already under way: a wind-up in a blocked slot, a ground dash, a channel that can be stopped.
  A root does not interrupt: a mobility wind-up started before it still goes off. Forced movement cancels any cast in
  progress, a channel included, except a weak shove ("Knockback and the slam").
- **Earned by a condition** (`StatusSpec.ifOn`): a status in a hit's list can ask for another already on the target;
  without it, that one status does not land (Shield Bash's stun, only on an enemy under a `slow`).
- **What a row can say beyond blocking** ([ADR 0014](adr/0014-status-modifiers-and-hooks.md)): `modifies` (move
  speed, damage taken or dealt, outgoing healing, displacement, cooldown rate, "less" or "more" by `amount`; statuses on the same number
  multiply), `keeps`, `seesEnemies`, `breaksOnDamage`, `breaksAfterDamage`, `onExpire`, `walks`, `periodic`. A new
  status of that sort is a row.
- **Damage reduction**: `guard` cuts every hit, a bristle cuts direct hits from inside its arc, and the two do not
  multiply (the stronger counts). It comes before a shield. Reduction is always a visible, timed status, never a stat.
- **Stacks** (`light`, `quills`) belong to the champion whose hits left them; another champion's replace them.
- **Stances** come only with their own ability kind (`reload` with a magazine); content cannot put one on a hit or a
  buff (`content.test.ts`).
- **Companions** can be under stun, root, disarm, slow, adrift, sleep, revealed, blind, weaken, haste, unstoppable,
  invulnerable and guard, and nothing else. Airborne is a champion's: a companion thrown by a jump pad can be hit.
- **Battlerite's control** ([BATTLERITE_REFERENCE.md](BATTLERITE_REFERENCE.md)): its incapacitate is our `sleep`, its
  panic our `fear` (ours does not break on damage), its petrify our `bubble`, its polymorph our `frog`, its spell block
  close to our `jinx`, its time bomb our `doom`. Not here yet: a knock-up, a slow that grows into a freeze, a debuff
  that makes a unit take more damage.

### Counters and stances

Two sorts of stance answer being struck, and they break differently.

- **A counter** is a trigger: the first blow that strikes it sets it off at once, and the stance is spent.
  Backflip (status `counter`, tag COUNTER) and Fake Out (its own action, shown to its own team only) are
  counters.
- **A stance that holds** works for as long as its champion keeps it up: Bristle's spines, Shield Wall, Broth Steam's
  veil, Open Wide's maw, Wax Seal. It shows its own status (SPINES, BLOCK, HIDDEN), never COUNTER. A shield (`block`) differs
  from the others in what it stops: everything from in front, a shove and a pull included, so a directed shove does
  not get through it either.

What breaks which:

| Blow | A counter | A stance that holds |
|---|---|---|
| A directed blow (a shot, a blow in front, a charge, a roll, a throw) that shoves | **Breaks through**: the counter is broken (event `counterBroken`), the blow lands whole, shove included, and nothing is punished | Takes it as it takes any blow (a veil still ends on a direct hit); the shove itself ends nothing |
| A directed blow that only controls (a shot that silences or stuns) | Countered: negated and punished | The control lands; if it shuts abilities, the stance ends |
| A shove round a point (a nova, a burst, a landing) | Countered: negated and punished; the counter is not broken | The shove lands; the shove itself ends nothing |
| Control on the ground (a ground stun, a zone's silence) or put on directly | Lands; the counter stays up | Ends the stance if it shuts abilities (stun, silence, sleep, frog…) |

- **Directed or round a point** is said where the blow is dealt (`directed` on the hit: projectiles, cones and
  strikes, charges, rolls, slides, throws, a companion's roll, fling and pounce). Anything not said to be directed is
  round a point, the safer default: it is countered.
- **A shove never ends a stance that holds**: a stance holds through being thrown. Control that shuts abilities ends
  it (`breaksOnControl` on the status row; Open Wide's maw closes on the same rule).
- **Control never ends a counter**: a counter is only spent by what it answers, or broken by a directed shove.
- **Buffs** (guard, shield, haste) are neither: nothing here touches them.
- **A counter shuts every button of its champion**, R included, as a bristle and a shield do (`inCounter`, `abilities.ts`):
  it waits for the blow and does nothing else. Unlike them, it is not dropped with C.
- **Every counter is raised the same way** (`rules.counter`, held by `content.test.ts`): a wind-up of 0.1 s, a stance
  of 0.8 to 1.2 s, and the champion walks neither in the wind-up nor in the stance (`castMoveMultiplier` and
  `moveMultiplier` 0). A counter is a commitment that both sides read at once: it is never walked about in.
- **How it shows**: while a counter is up its champion is a hologram: the model goes see-through
  (`HOLO_OPACITY` in `render/Units.ts`) under a shell, a rim in the COUNTER colour with a fill, scan lines and a slow
  pattern in the champion's own palette (`render/counterShell.ts`), and the champion's own motes move round it
  (`render/counterAura.ts`: Grakk's gold plates, Tenebra's wax embers, Atrax's silk needles, Jana's shards). It
  flashes and the motes are flung out when it answers; it goes out when it is broken. A Fake Out shows all of it to its
  own team only. A stance that holds keeps its own drawing and tag.
- **How it sounds**, the same for every counter, a signal and not a champion's own: `counter_stance` held while it is
  up (cut the moment it ends), `counter_trigger` when it answers a blow, `counter_break` when a directed shove breaks
  through it (`GameView.ts`; the counters' `sfx` are held by `content.test.ts`). A Fake Out is heard by its own team
  only until it answers.

### How a status reads

How a status shows is data too (`label`, `color`, `rank`, `mote`); a new status needs only its look in the
client (`LOOKS` in `render/statusLooks.ts`), one line.

- **One slot.** Under a status, the line over a unit's health bar is the status's tag in place of its name: one word
  in capitals in the status's colour, over a thin bar that runs down with it. A knockback or a pull has no tag.
- **Who gets the slot**: the highest rank, and among equals the one that ends soonest, so a 0.6 s slow shows over a 3 s
  burn and then gives the slot back. Rank 4: the unit can do nothing of its own (`content.test.ts` holds it to the
  control that blocks abilities, the basic attack and the walk). Rank 3: what the unit can do, or what hitting it does,
  is different right now; any control that blocks something is 3 at least. Rank 2: worth knowing while nothing of
  rank 3 is on. Rank 1: what lingers. Rank 0: no tag. A shield has its own mark beside the health bar
  and a white stretch showing how much it can still absorb.
- **The tag is one bare word** of at most 6 letters (`LABEL_MAX_LETTERS`; 7 only where there is no shorter word,
  listed in `content.test.ts`): STUN, not STUNNED. No two statuses share a word or a colour. An action that gives an
  immunity reads as that immunity: a brace is IMMUNE.
- **What does not get the slot shows round the model** ([ADR 0057](adr/0057-status-marks-round-the-model.md)):
  every status has a place (`mote`: feet, body or head) and a look there (`render/statusLooks.ts`): a mark on the
  floor at the feet (frost for a slow, vines for a root), embers off the body (a burn), and at the head only stars
  for a stun and Zs for a sleep: every other status at the head (a silence, a fear, a weaken...) is said by the tag
  alone (`TAG_ONLY`), and no status is an icon. One status shows in each place, the one of highest rank; a protection
  is a shell round the body, a guard four shields circling it at the chest. Nothing is drawn on the model itself; a stun or a sleep all but stops its animation. A
  slow held off by a haste shows nothing. A companion shows motes in each status's colour instead (`statusMotes.ts`).
  `statusLooks.test.ts` holds every status to a look, a drawing of its own or the tag alone.
- **A button a status forbids is struck through** on the HUD in that status's colour.
- **A status on your own champion tints the screen** (the setting "Status on screen"): a vignette in its colour, one at
  a time by the rule of the tag, with a camera sway for a stun and the like. Only a blind covers the view, dark
  outside the circle it leaves. A slow and a burn draw nothing.

## Knockback and the slam

Moving the enemy is one of the game's mechanics, beside the objectives, the companions and the arena's hazards. In
Battlerite a wall stun belongs to a few champions; here it is a rule of the arena: every **strong** shove, from every
champion, into anything hard is a slam, a short stun and a follow-up. Wood gives: into it, a strong shove is a bump. A
weak shove is only stopped ([ADR 0029](adr/0029-wood-gives.md), [ADR 0041](adr/0041-solid-bodies-and-strong-shoves.md)).

- **Strong and weak.** A shove of fewer than `rules.impact.minShove` metres (2.25) is weak: what it runs into only
  stops it, takes nothing, and is not sent off. The line is the distance the ability gives (after a `falloff`) with
  the meters the target's `light` adds, not what adrift or the floor make of it: Lune’s Ebb already clears the threshold at
  2.5 m and reaches 4 m with three stacks. A description says a weak shove `{weak}`. What carries or throws a body
  is always strong: a charge's carry, a throw over the thrower (`knockback.over`).
- **Only a strong shove interrupts**: a wind-up, a volley and a channel. A weak one moves the body and all of them go on:
  a wind-up that runs out meanwhile goes off as soon as the shove is over. There are more shoves here than in Battlerite, and a
  nudge that cannot slam should not cost a cast either. A pull and a carry always interrupt.
- **Every solid thing says what it is made of** (its `Body`): a row of `OBSTACLES` for an obstacle kind, `ARENA_WALL`
  for the arena wall, `CompanionDef.cover` for what an R leaves lying, `EffigyAbility.cover` for an effigy.
  `BODY_IMPACT` turns that into the outcome: hard is a slam, soft a bump, springy a bounce.
- **Touching two things at once**, the one the body is deepest into decides; of equals, the harder.

| A strong shove into… | Result |
|---|---|
| Something hard: stone, concrete, a hedge's planter, a raised wall, a stake, a furrow, the arena wall | **Slam**: 0.7 s stun + 10 damage (`rules.slam`), unless the shove names its own (`slamStun`, `slamDamage`; a charge's `carry`) |
| A spiked wall | A slam, +10 damage (`rules.spikes`) |
| A companion lying as cover (Boulder, Kimchi Jar, Hoglet, Anchor) or an effigy | A slam: all are hard. The Hoglet is spiked: +10 (its own `spikeDamage`) |
| Something soft: a wood barrier, a crate | **Bump**: no stun, a fading 60% slow over 0.6 s + 5 damage (`rules.bump`). A crate flies on |
| A bumper | **Bounce**: thrown back off it (`rules.bumper`) |
| Anything solid, with a weak shove (under 2.25 m) | Stopped there, and nothing else |
| An erupting rift ([ARENAS.md "Arenas"](ARENAS.md#arenas)) | 8 damage every 0.3 s while they stand on it; a slam into the pillar behind holds them there |
| Outside the sudden-death zone ([ARENAS.md "Sudden death"](ARENAS.md#sudden-death)) | 5 damage every 0.5 s until they walk back; past the void, 25 |
| A delayed area, theirs or yours | They take the blast they were dodging |

For 0.2 s after a slam the same body cannot trigger another slam, even from a different attacker
or hard surface. A second throw still stops there. It produces no extra stun, impact damage, quill
consumption or slam event. Direct ability damage, bumps and bounces keep their usual rules.
The first eligible tick is 12 ticks after contact at 60 Hz. Fold Over and the Press share this window.

Slam or bump, what the body hits takes 20 damage if it can break, and a crate is sent off the way the body was going,
credited to the shover (`rules.impact`). Hystrix's quills are driven in by either.

Rules that keep it fair:

- **A kit can move an enemy** at least once (a knockback or a pull, its own or its companion's; an EX counts), and
  every kit has an answer: a mobility on Space and a defence on Q. `content.test.ts` checks the first half and names
  Atrax as the exception because he throws himself. Phalena and Tenebra can each shove with their EX only.
- **Whatever shoves a champion shoves the orb and the crates too**: every ability, EX and companion blow that can throw
  an enemy moves the orb and sends a crate it touches flying (`cratePush`). `packages/sim/src/shoveRule.test.ts` casts
  each at the orb and at a crate and names the exceptions: a blow that only answers being struck (Wax Seal's punish, Barbed
  Bristle), what throws only whom it swallowed (Big Gulp), commands that shove when launched or rung (the Hoglet, the
  Fork, tested on their own), and the Harpoon, whose catch is a drag. Pulls are not held to it. The same file holds
  **whatever hurts a champion hurts the orb**: every ability with damage or a burn in its data is cast at the orb and
  has to hurt it, with its own list of exceptions (counters, an ambush, a companion that picks a champion, the
  Doubles' and mirrors' share of her shots). What reaches the orb some other way (a barrel, a crate, zones and
  firewalls of either team, a whirl's and a well's drag, a fold, a stamp) is `orbAsEnemy.test.ts`, and so is **whatever a
  button does off an enemy it has struck, it does off the orb** (a jump, a splash, a cloud: its `FOLLOW_UPS`, a row for
  each such field, played for every button that has it).
- **Shoves are telegraphed** like every attack: a wind-up, a cast bar, a sound, and a shape on the ground for its caster
  (the other side sees that only for an area cast on the ground: "Telegraphs" above). `content.test.ts` holds it:
  a charge has a wind-up, a roll spins up first, and the only shove allowed without warning is a short one (3.5 m at
  most) on the defensive Q.
- **There is no weight** ([ADR 0052](adr/0052-no-speed-or-weight-stats.md)): a shove moves every champion the distance
  on the ability. Only `light`, `adrift` and the floor change it, and light and adrift together never carry it more
  than half as far again (`rules.displacement.cap`). `unstoppable` ignores knockback and pull.
- **Forced movement cancels a cast or a channel in progress**, so a strong shove is also an interrupt; a weak one is not.
- **Typical distance is 3–4.5 m**: enough to reach a wall that was within reach, not enough to cross the arena.
- **Arenas are built for it**: something to be pushed into stands within about 6 m of where fights happen; in the
  middle it may be wood, for bumps, with the stone for slams on the edges ([ARENAS.md "The stone arena"](ARENAS.md#the-stone-arena)).
- **There is no slam cue.** Whether the wall is close enough is the player's read; nothing on the screen forecasts it.

## Out of reach

Three things that look alike and are not ([ADR 0067](adr/0067-in-the-air-out-of-reach.md)):

| | What it is | A shot | Shown by |
|---|---|---|---|
| **Immune** | The `invulnerable` status (Melt), or a brace that gives no shield of its own. Not Stoneskin: that is STEADY and a shield, and damage gets through | Hits and is spent, does nothing | The tag over the head |
| **Airborne** | In a jump, from the take-off to the landing | Flies on, to whoever stands behind | The height |
| **Immaterial** | Gone, for a moment of a teleport or a dash that gets away ([ADR 0047](adr/0047-immaterial-frames.md)) | Flies on | The model faded out |

Airborne and immaterial are one rule: a blow, a blast or a ground strike misses; nothing hurts (a burn's tick, a zone, a
doom going off); no debuff, control, shove, pull or catch takes hold. Its own side's help still lands. Neither is a
status: both are read off the action in progress.

- **Airborne is every jump**: a leap, a jump back (Kickback), a vault out of a counter (Backflip), a jump during a cast
  (Fault Line), a jump pad, an ally's throw. It is read off the jump, not written on the ability. **Not** a champion
  an enemy throws or lifts (control), nor one on a perch or floating: ground strikes miss those, shots do not.
- **Immaterial goes to** a blink, a switch, a hall of mirrors (gone) and a dash that touches nobody. **A move whose body
  is the blow keeps its body**: a charge that catches (Ram), a roll into an enemy (Tumble, which has its guard instead),
  a slide that shoves (Belly Slide). Melt is immune under the floor, too long for frames.
- **Immaterial frames are a phase less a moment at each end** (`immaterial: { phase, skipStart, skipEnd }` on the
  ability): `travel`, a dash or a slide; `windup`, for a way that takes no time, the wind-up less its first moment (a stun
  there still stops a blink). They can run on after the arrival (`after`), while the champion comes back: starting
  another ability ends that at once, except during Moonbeam, which locks actions through its return.
- **What is out of reach is committed**: in the air or gone, a wind-up can be neither cancelled nor switched for
  another button. It has paid nothing yet, so it would be a free dodge.
- **A teleport is gone for 0.2 to 0.3 s** (`content.test.ts`), the owner's exceptions aside.
- **Moonbeam** fades for 0.1 s, then hides the model for 0.6 s before blinking to the latest legal aim and
  fading back in for 0.1 s. The last two phases are immaterial. Each endpoint creates a spotlight lasting 0.8 s with
  light on entry and every 0.5 s per enemy, independent of periodic hazard damage.
- **Now** (seconds). Airborne: Leap and Belly Flop 0.55, Flutter, Bound and Second Dawn 0.5, Sunfall 0.6, Pounce 0.4 (each of its two
  leaps), Kickback 0.4, Backflip 0.5, Fault Line 0.64 of its 0.8 wind-up. Immaterial: Blink, Flit, Slip Stitch and
  Shroud 0.25 (0.1 of it after the arrival), Disassemble 0.3, Switch 0.2, Hall of Mirrors the last 0.2 of its wind-up,
  Double's split 0.16, Side Scuttle up to 0.18; the exceptions, Slip 0.6, Moonbeam 0.7 and Sunrise, its whole 0.35. Jana's teleports have
  nothing after the arrival: it would show which of the copies is her.
- **Said and shown**: the description says `*Airborne*` (Russian `*в воздухе*`) or `*Immaterial*` (`*бесплотен*`,
  `*бесплотна*`), and `content.test.ts` holds the word and the data together. The model fades out over a blink's wind-up
  and is see-through on a dash and while it comes back, for both sides. A doom outlived goes out as a thread of smoke.
- **Which kinds can have frames**: blink, switch, mirrors, dash, scurry, and a command's split (`IMMATERIAL_PHASES` in
  `packages/content/src/immaterial.ts`). How code that hits or hurts follows them is in CLAUDE.md and the ADRs.
