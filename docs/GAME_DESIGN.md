# Arena — Game Design & Tech Stack

> Working title. Living document: update it when a decision changes.
> Numbers below mirror `packages/content` (the source of truth for balance) and are **starting values, not final balance**.
> When a number here and the data disagree, the data wins: fix the doc.

---

## 1. Vision

A fast, top-down **arena brawler** in the spirit of Battlerite, built for **quick PvP sessions with friends**.
Send a link → friend joins in seconds → first-to-three fight in a few minutes. No install, no farming, no levels: pure skill-shot combat.

In one sentence: **Battlerite from a link in the browser, where every fighter is two: a champion and its companion.**

### Pillars

1. **Skill over stats.** Aim, dodge, timing. Every dangerous ability is readable and dodgeable.
2. **Instant access.** Link to fight in under 15 seconds. Runs in the browser.
3. **Short and intense.** Rounds of ~30–90 s, matches of a few minutes.
4. **Readable from above.** Silhouettes, telegraphs, VFX all designed for a top-down camera.

### Non-goals (for now)

- Public matchmaking, ranked ladder, monetization.
- Mobile / touch controls (WASD + mouse only).
- Anti-cheat beyond server authority (friends-only rooms).

---

## 2. Core Gameplay

### Match flow

| Phase | Details |
|---|---|
| Lobby | Room by code/link, pick champion, ready up. Empty slots can be filled by bots. |
| Countdown | 3 s, champions frozen at spawns. |
| Round | Fight until one team is dead. |
| Round end | **Kill cam**: the final blow is replayed from the side in slow motion (≈3 s, Space skips it), then 2 s, then the next round. |
| Match | **First to 3 round wins** (best of 5; `rules.roundsToWin`; it was first to 2 until November 2026). |
| Match end | The **match score** (below), then rematch or menu. |

**Match score.** A short summary on the end screen, to name the MVP and to compare who played well, not a statistics sheet. One row a champion, the viewer's team first: **K/D**, **Damage** (dealt to enemy champions, including what a shield took), **Protection** (health healed on yourself or an ally, plus what your shields and guards took off a hit, and your own damage-reducing stance), **Control** (seconds of control on enemy champions, by the time it actually held: every tick of a fight, a champion under control credits the tick to whoever put on the strongest control it is under, so a cleanse or a death ends the count and two at once count once) and **Score** = damage + protection + 20 a second of control + 50 a kill. A kill goes to the last enemy champion that hurt the one who died. Control is weighted: stun, sleep, fear and silence count a full second, root, ground and disarm 0.6, a slow 0.6 times its strength (a 50% slow, 0.3). The **MVP** is the best score on the winning team. Weights in `score` (`packages/content/src/score.ts`); counted by `packages/sim/src/stats.ts` from every tick's events into `MatchState.stats`, so an online guest gets the host's numbers with the snapshots. Why these columns: in Battlerite the per-round stats were damage done and received, healing, disables, energy, kills and deaths, and a player's analysis of its data found that a team's damage taken and protection decided rounds more than damage dealt.

Modes: **1v1 duel** (vs a bot, or online) and **2v2 with bots** (the player and a bot ally against two bots, or online two friends together against two bots; the round goes on while anyone of a team stands). 3v3 and online 2v2 between people later. Bots come in three difficulties, and play a champion drawn from the rest of the roster.

**Training range**: no countdown and no round end. The opponent is a **dummy** (300 HP, heals to full 3 s after the last hit, can be told to strafe at 4.2 m/s), or a **sparring bot**: any champion, at any of the three skills, picked in the panel (**Opponent**; the range restarts with it, and keeps it for the session). The bot fights back, so the range is for taking damage too: the panel counts the damage taken beside the damage dealt. The range's switches (no cooldowns, full energy) are the player's only: the bot plays by a match's rules. Both sides heal to full 3 s after their last hit and stand up where they fell (`training.respawn`); the dummy's frame is left out of the HUD, a sparring bot's stands beside the panel. A compact side panel (`ui/TrainingPanel.tsx`, foldable) shows damage per second and exposes range commands (keys 1–6: **no cooldowns** and **full energy**, switches that keep every button but the basic attack ready (the basic attack keeps its cooldown and Tally's drum still reloads, so it plays as in a match) and the energy bar full until switched off, and remembered for the next training match; dummy strafes, sudden death on/off, reset arena, mechanics lab) and **live feel tuning** in tabs: **Move** (run speed, acceleration, deceleration, turn rate walking and winding up), **Combat** (wind-up, cooldown, projectile speed, damage, knockback, slam stun) **Camera** (the hit kick, shake, follow, look-ahead, distance) and **Death** (the death slow motion, with a button that strikes the opponent down to see it again); a **Kit** tab is the table of every number in a champion's kit (its stats, each button, its EX, its companion; looks and sounds left out), for the player's own champion or any other picked there, typed in and played with at once (health from the next reset of the arena); a **Lab** tab holds the legend of the mechanics lab while it is laid out. Move and Combat are the sim's `Tuning` (in `MatchState`, so they stay deterministic), Camera and Death are the client's `ViewFeel` (`render/feel.ts`, presentation only). Kit is a dev tool that writes into the content objects themselves (`game/kitTuning.ts`), since the sim reads its numbers from them: it is laid on for the offline range only, and every other match puts the kits back as loaded before it starts. The values last for the browser session (a pause, a restart, another champion) and apply to training only; a changed value is marked, each one resets on its own (or by double-clicking its slider), a click on a value types an exact one, and **Copy changes** copies the changed values as JSON, to write the ones worth keeping into `packages/content` (Move, Combat; Kit as `"path": "before → after"` by champion) or `DEFAULT_FEEL` (Camera, Death).

Direction: keep Battlerite's skill-shot core, with fewer buttons (seven a champion and one EX, not seven and three; the seventh is control on E: §3 "E is control"), and build the identity on what Battlerite does not have: **companions** (each champion is two: a fighter and the companion its kit plays off, §2.1). Around them sit several mechanics, none of which is the centre of the game on its own: the fight for the middle and the rim (§2 "Objectives"), EX abilities, the arena's obstacles and surfaces (§2.2, §2.6, §2.7), fog of war (§2.5) and the **slam** (a shove into anything solid stuns, §2.3). The arena itself is solid: an earlier version had a floor that broke apart over an abyss, taken out in November 2026 (§2.4, [ADR 0012](adr/0012-solid-arena-six-buttons.md)).

### Arena

- Circular arena, **radius 18 m** (36 m across; 20 m felt too roomy for a duel). Spawns at `z = ±12`. An arena may give the wall another shape and its spawns other places (the Frost Gates: an octagon 38 m across, spawns at `z = ±13`; §2.7, ADR 0018).
- A slab of stone with a low wall around it. **Stone and concrete do not break**: the floor, the wall, concrete walls, pillars and spiked walls stand for the whole match, so the geometry a slam or an ambush is planned around is always there. **Wood does**: crates, barrels and the wooden barriers have health, and so does a wall raised by an ability (§2.2). The floor is laid out in **469 tiles**, which is only the grid a layout paints surfaces on (§2.6).
- **6 concrete walls** that block sight (**fog of war**, §2.5), **2 low wood barriers** in front of the spawns (60 HP: they can be chopped or shot down) and **4 crates**; layout in §2.2.
- **The dais**: a plate of dressed stone in the middle, 5.6 m in radius on the stone arena and 4.2 m on the Forge (`LayoutConfig.orbDais`). It is the ground a team **charges its energy** on ("Objectives" below). A ring of 24 runes carved near its edge is the **orb's clock**: they light up one by one, clockwise from the top of the screen, as the spawn or respawn comes closer (the next one kindles over its share of the wait), blink for the last 3 s, flare when the orb appears and all burn while it is out (client only, `OrbClock.ts`, from `orb.nextAt`).
- **Orb** (center): spawns at **15 s**, 40 HP, blocks movement and projectiles. The **last hitter** gets **+20 HP and +25 energy**. Respawns 20 s after being broken, back in the centre.
  - **It moves.** Whatever shoves a champion (an on-hit knockback: Flame Shield, Ebb, Long Quill, a barrel, a charge, a roll, a companion's roll or blast…) shoves the orb **1.5× as far** (and, like a body, further again on ice: the floor's knockback factor where it lies); a hook drags it in to its stop distance (no champion has a hook right now; the kind is tested on a test Harpoon). A hit that does not shove (a Fire Bolt) only damages it. It slides and slows (friction 7 m/s²) and bounces off walls, crates and the arena wall.
  - **It rams.** Faster than 4 m/s, it hits the first enemy of whoever moved it: **10 damage and a 3 m knockback** along its way (credited to the shover; a ram into a wall is a slam). Allies of the shover are not hit. Numbers in `rules.orbPush`.
- **Shards**: four small pickups away from the middle, health and energy ("Objectives" below).
- **Which arena**: the stone one described here, **the Forge** or **the Frost Gates** (§2.7). Picked in the menu; online, the host's pick is played.
- **Sudden death** from **30 s** (ends rounds that drag on; see below).

**Sudden death** is the zone: the safe radius shrinks by 0.3 m/s from 18 m (from the corners, 20.6 m, on the Frost Gates) down to 7 m. Outside: 5 damage every 0.5 s. It pushes the fighters together, into the middle, where the orb is. (It used to open random rifts as well; rifts are now an arena's own hazard, §2.7.)

### Objectives: the middle and the rim

A round is fought over three things, and they pull in opposite directions. Since November 2026.

| Objective | Where | What it gives | To whom |
|---|---|---|---|
| **The dais** | The middle, all round long | **3 energy a second** (`rules.energy.center`) | The team that stands on it **alone**, shared equally between its champions there (1.5 each for two, 1 each for three). With champions of both teams on it, nobody |
| **The orb** | The middle, from 15 s, back 20 s after it is broken | +20 health, +25 energy | Whoever lands the last hit |
| **Shards** | Out by the rim, from 10 s, each back 20 s after it is taken | +10 health (green) or +10 energy (gold) (`rules.shards`) | Whoever walks over it and can use all of it |

- **Energy no longer comes with time.** It used to trickle in at 1.2 a second wherever a champion stood. Now time gives energy only on the dais; everywhere else it comes from hits (0.55 per point of damage), the orb, a companion kill and the gold shards. Holding the middle is paid; hiding is not.
- **Holding is being there alone.** Living champions count, by where their centre is; a companion does not hold and does not contest (a summon is not a way to block a charge), and neither does the training dummy. One enemy champion on the dais stops the whole team's charge. The team's rate is the same however many of it stand there, so nothing is gained by stacking.
- **It is seen.** The edge of the dais is lit in the holder's team colour (cyan for the viewer's team, red for the enemy), breathing slowly; contested, it flickers pale; with nobody on it, it is a faint line. For the viewer's team, the energy bar over a charging champion's head and in its frame at the side of the screen is lit and a sheen runs along it for as long as the charge lasts (an enemy's energy is not shown at all; that it is charging is read off the dais). The lit edge shows through the fog: that somebody is charging is known to everyone, like the orb's clock.
- **Shards are the rim's answer to the middle.** They lie **against the back of a wall**, on the side away from the middle: a step behind each diagonal concrete wall on the stone arena, a step behind each pillar on the Forge, two of each kind, point-symmetric. Never on the middle's side of a wall, where the team that holds the dais would take them on the way: to get one from the dais a champion has to go round the wall (on the Forge, across the rift and round the stone), and is out of the middle's sight while it does. A champion on the ground takes one by walking over it, **if it can use the whole of it**: a champion missing less than the shard gives (less than 10 health for a green one, less than 10 energy for a gold one) **leaves it lying** (`shardUseful`). So the side that is ahead cannot walk a health shard away from the side that needs it, not even after one scratch, and none of a shard is wasted. (At first only a champion at exactly full health left one lying, which a leader never is.) A shard is drawn as a small ball of light hovering over its spot, with a pool of its light and a faint ring on the floor under it marking where it is taken (the tilted camera shows the ball a little up the screen from its spot); while away only the ring stays, so the spots are learned once. It used to lie flat on the floor as a disc with a sign; the owner swapped it for the ball in December 2026, which reads as something to take rather than as a mark on the floor. Sudden death passes over them: the zone has closed past them from about 40 s on the stone arena and about 54 s on the Forge, and from then the fight is over the middle only.
- **Why both.** The dais and the orb reward the side that controls the middle, which is usually the side that is winning. Alone they would only make a lead bigger. The shards pay the side that gave the middle up: a walk out to the rim costs the charge, and brings back health that the heal cap does not hold back ("Resources") or 10 energy.
- Bots lean toward the dais while they fight. A bot goes for a shard it can use when it is within 8 m and the bot is out of the fight (the enemy out of sight, or beyond the bot's own reach), or, badly hurt, for a health shard once the enemy is 5 m away. It walks round the wall or the pillar the shard lies behind (`wayTo` in `bot.ts`).
- **On the training range's lab**, which has no dais, the whole floor charges the player's champion at the dais's rate, so that what costs energy can be tried without the Full energy command.

Rules in `packages/sim/src/objectives.ts`, scenarios in `objectives.test.ts`, the view in `render/Objectives.ts`.

### Controls

| Input | Action |
|---|---|
| WASD | Move (camera-relative) |
| Mouse | Aim (ground point under cursor) |
| LMB | Basic attack (hold to repeat) |
| RMB | Signature skill |
| Space | Mobility |
| Q | Defence |
| E | **Control**: holds, moves or shuts down the enemy (ADR 0021) |
| R / middle mouse | Summon the companion and send it to the cursor; costs 25 energy |
| X | Ultimate (costs 100 energy) |
| Shift + a button | That button's **EX version**, where it has one (costs 25 energy; "EX abilities" below) |
| C | Cancel your own wind-up or channel; drops a bristle stance |
| Esc / P | Pause (local) / menu |
| M | Mute |
| Enter | Text chat (to everyone); Shift+Enter opens it to your team only, Tab switches the channel, Esc closes |
| 1–6 | Training range commands |

**There is no input buffer** ([ADR 0023](adr/0023-no-input-buffer.md)): a press that meets a cooldown, a short bar, a status that forbids the button (stun, silence, disarm, ground) or an empty drum is dropped at once, and the player is told, as in Battlerite: a muted "nope" (`denied`, `tools/sfx/synth.mjs`) and the button's icon beside the champion's health bar with the seconds left on its cooldown (rounded up, never 0), or `energy` / `reload` (a status says nothing more: its tag over the bar already does). The sim reports it (`pressDenied`, `pressDenial` in `abilities.ts`); the client shows only the viewer's own (`render/denial.ts`, `Overlay.deny`), from the live fight (not the kill cam), and an online guest from its own prediction, at once. Two waits are left. A press that meets the last **70 ms** of a cooldown (`rules.pressGrace`, about four ticks) is kept and fires the moment the button is ready, shown nothing: it absorbs the few ticks an online guest's prediction and the host can disagree by, and a press made a frame early; with more cooldown left, the refusal is at once. And the champion's own action: a press made during its wind-up, volley, recovery, channel, dash or leap, or while a shove carries it, fires when that action is over (or is refused then), and wins over a held LMB. All the presses of one tick are kept, in order (two buttons in one frame, or several guest inputs the host folds into one tick): one that is refused does not hold back the ones after it, and a press in a later tick replaces whatever was still waiting. Mouse buttons are read from the change in `PointerEvent.buttons` on every pointer event (`Game.ts`): a second button pressed or let go while another is held comes as a `pointermove`, not as a `pointerdown`/`pointerup`.

### Movement and pacing (the Battlerite reference)

What makes Battlerite feel the way it does, from Stunlock patch notes, the official data dump and dev blogs, and how we map it:

| Battlerite | Here |
|---|---|
| WASD movement independent of aim; the champion faces the cursor; near-instant acceleration ("all movement has to feel responsive") | Same model, a little more weight: **acceleration and deceleration 150 ms** (playtested; 40–60 ms felt weightless). A full reversal takes as long as a start. The same speed in every direction. |
| Base speed 3.4–4.2 units/s; a ranged basic attack reaches 7.2–8.5 units, i.e. **≈2.1 s of walking** | **6.6 m/s, the same for every champion** (playtested; [ADR 0022](adr/0022-no-speed-or-weight-stats.md)). Fire Bolt reaches 11 m: **≈1.7 s of walking**. Same proportions, different unit. |
| **Every attack has a wind-up**: melee M1 ≈0.35 s, ranged M1 0.07–0.45 s, M2 ≈0.55 s. You keep moving while winding up, slower (melee M1 80%, ranged M1 20–60%). This is the "fighting game" rhythm. | Every attack has a wind-up with a ground telegraph and a cast bar: Fire Bolt 0.35 s at 55% speed, Cleave 0.28 s at 80%, heavier abilities 0.25–0.6 s at 40–60%. Aim stays free during the wind-up. |
| Basic projectiles fly at ≈5× walking speed (16–20 units/s), nukes 6–9× | Deliberately slower, for readability (playtested): Fire Bolt 16 m/s (2.4×), Fireball 14.5 m/s, Axe Throw 20 m/s. |
| Space ability: ≈0.1 s cast, ≈8.5 s cooldown, 0.3–0.95 s air time | Blink (instant, 7 s), Leap (0.55 s air, 8 s). |
| Stuns ≈0.6 s, snares 15–50% for 0.5–2 s | Stuns 0.5–1.2 s, slows 30–50% for 0.6–1.5 s. |
| Sudden death at 1:30–2:00, orb at 20 s | Sudden death at 0:30 (rounds are short here), orb at 15 s. |
| Seven abilities and two EX versions a champion | **Seven buttons**: basic attack, signature skill, mobility, defence, control, companion, ultimate. Fewer buttons, more between them: the depth is in what the companion and the walls add to each one. |

Rules that follow from this:

- **Cooldown and energy are paid when the ability fires**, not when the wind-up starts. An interrupted wind-up (stun, knockback, pull) costs nothing but the time.
- Tick rate is **60 Hz** and rendering interpolates between ticks, so input never waits more than one frame.
- **Cast cancelling (C)**, as in Battlerite: aborts your own wind-up or channel. A cancelled wind-up costs nothing (see above), a cancelled channel is not refunded. The cancel itself has a 1 s cooldown, so it is a feint, not a stutter-step. Bots cancel a wind-up that can no longer connect.
- **Fading snare**: a slow that starts at full strength and wears off linearly. Both basic attacks apply a light one (25% over 0.6–0.7 s), so a hit lets melee stay on its target and lets ranged keep its distance. Slows do not stack: the stronger one at the moment of the hit wins.
- **Sound follows the key press**: every wind-up starts a quiet cue immediately and the release sound plays when it fires. A cancelled or interrupted wind-up cuts its cue short.
- **Your own hit kicks the camera**: a blow you land (with a direction: not a burn, a zone or a slam, which shakes on its own) jolts the picture against the way the blow went (the camera steps with it; `kickDirection` −1), by 0.05 m whatever the damage (`kickPerDamage` 0), at most 0.6 m, and a damped spring brings it back (5 Hz, damping 0.55). Being hit shakes the camera instead, without a direction. Presentation only (`apps/client/src/game/render/feel.ts`), tuned on the training range's Camera tab; off with `prefers-reduced-motion`.
- Copied since: EX abilities, recovery health (the heal cap, "Resources" below), the small orbs by the walls (shards, "Objectives" above). Not copied (yet): mounts.

### Resources

- **HP**: per champion (170–220 in the prototype).
- **The heal cap** (Battlerite's "recovery health"; `rules.healCap`, since November 2026): damage takes the most a champion can be healed back to down with it. A heal (an ability's, a `regen`) restores health only up to **the lowest health the champion has had this round plus 40**; the rest of the bar is gone until the next round. So a scratch can be healed off whole, a beating cannot: a healer buys time, not a second health bar, and a long round still ends. **What the arena gives is not held back**: the orb's 20 health and a shard's 10 raise the cap by as much as they heal ("true healing" in Battlerite), which is what makes them worth walking for. **It is not drawn**: a bar shows health out of max health, and the part no heal would bring back looks like any other empty part (a striped end was tried and taken out at the owner's call: with no heal in any kit it marked a difference nothing in a fight acts on). Hush (§3) is the first kit that heals, and every heal of hers is held back by it; the healable part now needs a quiet tint of its own, or the cap cannot be seen at all (not built yet). Champions only; a companion has no heals, with one exception: Hush's Lantern Moth gets health back when her dust feeds it, up to its own maximum.
- **Energy (0–100)**: +0.55 per point of damage dealt; +3 a second to the team alone on the dais, and +10 for a gold shard ("Objectives" above). No energy comes with time anywhere else. Every round starts at **25** (`rules.energy.start`): one companion command from the first second, so the companion is part of the opening and not a reward for the first exchanges. The bar is cut into **four quarters**: a **companion command costs one quarter (25)**, an **EX ability costs one quarter (25)**, the **ultimate costs the whole bar (100)**. So the bar is a choice: four commands or EX abilities, or one ultimate, or something in between. A command also keeps its own cooldown, and an EX runs on its button's. The bar over a champion's head shows the quarters as four separate plates. **Only the viewer's team's energy is shown** (over the head and in the frame): how much an enemy has is not drawn anywhere, so whether their ultimate is up is something to keep count of, as in Battlerite. **What a button costs is drawn over its slot** as plates of the same bar: one over the companion's slot, four over the ultimate's, one over a slot with an EX while Shift is held; they fill as the energy comes in and light up when the cost can be paid. The ultimate's four are the whole bar, so they are also where energy is read among the buttons. The HUD also dims a slot that cannot be paid for, and draws the companion's slot round and the ultimate's bigger and framed.

### EX abilities

As in Battlerite, a button can have an **EX version**: an enhanced or changed version of the same ability, played with **Shift** held and paid for with **a quarter of the energy bar** (`rules.energy.exCost`, 25). They are how the shoves that were cut with the seventh slot came back without a seventh button, and where further ideas go. Since November 2026 ([ADR 0013](adr/0013-ex-abilities.md)).

- **One EX per champion for now.** It can sit on any of the four cooldown buttons (LMB included: an EX is not always a shove), never on the command or the ultimate, which are paid with energy already.
- **Same button, same cooldown.** Whichever version is played, the button goes on its cooldown; the energy is paid when the ability fires, like any cost (a cancelled or interrupted wind-up costs nothing).
- **An EX that cannot be paid for does not start**, and the base version is not played in its place: the player asked for the other one. A button without an EX plays as ever with Shift held. A held LMB repeats the base version.
- **Energy that a wind-up is about to take is spoken for**: a companion command cannot spend it meanwhile (this holds for the ultimate too).
- **In the interface**: in a fight, a slot with an EX carries an EX mark, dim until the EX can be paid for; with Shift held the slot is lit and its icon powered up (or dimmed, if it cannot be paid for). In the menu, a button with an EX has a faint gold glow around its tile, and its description is followed by one quiet line ("Hold Shift for its EX version: …"); with Shift held the tile becomes the EX version (a bright gold frame, its icon lit up, its name, cost and description in the panel), as it does in a fight. An EX has no icon of its own: it is its button's icon made brighter, with a hot rim and a sheen.
- **In data** an EX is a whole ability under its base one (`ability.ex`, built with `withEx(base, changes)`): its own id (`grakk.axeThrow.ex`), name and description, and whatever numbers or fields it changes. The sim keeps, per champion, which slots are playing their EX version (`ChampionUnit.ex`), and everything a started ability goes on to do reads its numbers through `abilityOf`. The input says which of a tick's presses were made with the modifier held (`PlayerInput.ex`), so a press keeps its own modifier in the buffer and through the netcode.

| Champion | Button | EX | What it changes |
|---|---|---|---|
| Pyra | Shift + Space | **Flash Fire** | The Blink arrives in a blast: r 2.5 m, 6 dmg + knockback 3 m away from where she arrives. Her slam, at the price of her escape |
| Grakk | Shift + RMB | **Hooked Axe** | The same throw, and the target is **dragged 3 m back toward him** (no further than his reach); the Hound goes for them as for the plain throw. Was the Felling Axe, a shove, until Shield Bash came back on E |
| Cairn | Shift + Space | **Landslide** | The same held charge reaches 11 m instead of 7, and **no control stops it** from the start of the wind-up to its end |
| Lune | Shift + RMB | **Undertow** | The Ebb **pulls** the target 3 m back along its flight (toward her, never past her) instead of pushing. The one pull in the roster |
| Gochu | Shift + Q | **Pepper Ambush** | The same veil, but the pinch out of it throws chili in the eyes: 18 dmg + **`blind` 2.5 s** (they see 4 m) instead of 26 dmg + slow. Was the Crab Ambush, a shove, until Pinch Toss came on E |
| Tally | Shift + LMB | **Fanfire** | Every round left in the drum at once, as a fan 6° apart, and it is one blast: 8 dmg and a **knockback that is strongest at the muzzle** (4.5 m within 2 m, down to 1.5 m at 9 m), one hit a target. The first EX on a basic attack |
| Quill | Shift + Q | **Barbed Bristle** | The same stance, but a hit in the back is answered with one **Long Quill** (11 m, 14 dmg, knockback 3 m, nails to a wall), at most once per 0.6 s, instead of a Quill Spray |
| Feint | Shift + Q | **Double Bluff** | The same Fake Out, and the one that pops leaves a cloud of feathers, r 3 m: enemies in it are **`blind` 2 s** (they see 4 m). Not a hit. A first draft, no playtest and no bot batch yet |
| Gulp | Shift + Q | **Wide Open** | The mouth stays open 1.2 s instead of 0.8, and **every enemy shot that comes into it is swallowed** (the first one does not end the stance); Spit Out sends them all back at once as a fan 10° apart. A first draft, no playtest |

### Ability archetypes

| Type | Example | Notes |
|---|---|---|
| Projectile skill-shot | Fire Bolt, Fireball, Axe Throw, Spicy Tteokbokki, Moonshard and Drumfire (volleys: `burst`), Ebb, Long Quill (shove shots), Longshot | Line telegraph during the wind-up (its width is the projectile's hitbox). Movement slowed while winding up. Stopped by pillars, walls, barriers, crates, the arena wall and the orb; it damages a crate, a wooden barrier, a raised wall and the orb. |
| Delayed ground AoE | Meteor, Collapse, Crab Ramen, Lullaby, Quill Rain | Circle telegraph that fills over the delay, with a ring closing in on its edge: when it touches, it explodes. A ground strike: no stance turns it. Can drag enemies to its middle while it waits (`drag`) and leave a zone behind (`leaveZone`). |
| Melee cone | Cleave, Sear Claw | Short wind-up with a cone telegraph, then a cone flash. A cone can shove (`onHit.knockback`): Hush's Wingbeat does (the first since Shield Bash and Spicy Crab were cut), and blows her hanging lantern on with it (`blowsCompanion`). |
| Ground smash | Maul | A blow into the ground in front of the caster: a circle whose middle is a fixed distance ahead along the aim, drawn during the wind-up and filling up. Bats crates away from the caster. Can knock the caster's resting companion on (`companionPush`). |
| Mobility | Blink, Leap | Teleport or arc movement. A leap is airborne and its landing is a ground strike. |
| Stance / self-buff | Counter, Flame Shield | Timed windows. |
| Channel | Whirlwind | Unstoppable, damage pulses. |
| Raised wall | Raise Wall, Colosseum | A wall (or a ring of them) that stands for a few seconds: blocks both sides, can be broken, can be slammed into. Telegraph: its footprint. |
| Charge | Ram | A wind-up with the path drawn on the ground, then a run that carries the first enemy in front of it: into a wall it is a slam. **Held to go further** (`charge`, [ADR 0027](adr/0027-hold-to-charge.md)): the key held from the press sets the length, from `minRange` to `maxRange`; the wind-up still runs its length, and a full hold goes on its own. The path grows with the hold. |
| Brace | Stoneskin | A second of taking nothing (no damage, no control) and not moving (walking into him moves the walker), then a burst that throws everyone back. The burst's area fills up as it comes. |
| Flight | Flight (Lune) | Off the ground, like a leap that can be steered: cannot be shoved, pulled or dragged, passes over crates, wood barriers and erupting rifts, cannot cast. Tall walls (whatever blocks sight, §2.5), the orb and the arena wall still stop it. |
| Gravity well | (no champion right now; was Lune's) | A circle in front of the caster for a few seconds: enemy projectiles that enter it are swallowed. Moves nobody. |
| Scurry | Side Scuttle | Fast ground dash that slips past champions and leaves lingering chili-sauce hazard zones. |
| Ground zone | Side Scuttle trail, Crab Ramen broth | Lingering floor puddle that ticks damage, burn, and slow on enemies standing inside (airborne/leaping units ignore it). |
| Firewall | Firewall | `kind: "firewall"`: a stripe across the aim (`halfLength`, `halfWidth`, `duration`) that blocks nothing. Enemies in it take `onTick` on their own clock (`fireTick`, beside any zone). Its owner's shots that cross it from one side to the other are **kindled** once (`ProjectileSpec.kindled`: a hitbox and an onHit in place of their own; a kindled shot splits into kindled shards); its owner's companion that touches it is **charged** for the rest of its time out (`CompanionDef.charged`: a sentry's interval and shot). Telegraph: the stripe, filling from one end |
| Fault line | Fault Line | `kind: "faultLine"`: a shock `range` long from in front of the caster along the aim; everyone within `hitHalfWidth` of the line takes `onHit`, thrown straight out from the line to the side they stand on. `opensAfter` later a **furrow** (obstacle kind `furrow`, `opens` counting down) opens on the line for `furrow.duration`: solid to bodies (walking, dashing, rolling, a slam), not to shots or sight (`geometry.blocker` skips it unless asked about walking), passed over by what leaps or flies; it cannot be broken. Opening, it sets what stands in its line beside it. Telegraph: the line and an arrow out to each side |
| Throw over the caster | Pinch Toss | `knockback.over`: the target is thrown toward the caster, through it (`Forced.through`: neither stops nor pushes the other), to land `over` meters behind it, as a carry (light, adrift and the floor do not change it). Anything solid on the way is a slam |
| Nova that turns shots | Repulse | `NovaAbility.deflect`: for `duration` after the blast, enemy shots that come within `radius` of the caster are turned away from it (reflected outward, still theirs) |
| Leap that throws | (no champion right now) | A leap (`kind: "leap"`) whose landing carries a knockback: everyone in the circle is thrown straight away from where it came down. Data on the leap kind, not a kind of its own. Was Quill's Back Drop. |
| Fan / ring of projectiles | Quill Spray, Quillburst | `fan` on a projectile ability: several shots from one press, a fixed angle apart, one of them along the aim. A fan is a shotgun: the closer the target, the more of it lands, and the damage is what landed. A fan that goes all the way round is a ring; with `onePerTarget` a unit is hit by one shot of the volley at most (the rest fly through it) and is thrown straight away from where the volley was fired. Telegraph: one line per shot. A projectile's `visual.shape` says how it is drawn: Quill's are quills, pointing the way they fly. Every fan is one salvo for `OnHit.barbs`: a whole spray leaves one quill a target. `companionEcho` on a projectile ability: the caster's companion, if it lies as cover, fires a volley of its own from there at the same moment (the Hoglet's ring of 8 with Quillburst). |
| Drum | Six-Shooter | `magazine` on a projectile ability: it is fired from a drum of rounds, one a shot; the last one out puts the champion under `reload` for the magazine's reload time (no basic attack, everything else works), and the drum is full when that ends. Left alone with rounds missing, it is topped up after a pause without the status. **The rounds left are shown to everyone**: pips over the health bar and in the slot, and on the body of the model. `magazine.damage`: a number for every round of the drum, from the first out of a full one to the last: a drum that runs hotter as it empties, and starts cold again whenever it is filled (the hot rounds' pips are marked). `unload`: one press fires every round left at once, as a fan of that many (Fanfire: with `onePerTarget` it is one blast, wider the more rounds were left). A volley's `burst.last` is another way to make one shot of several special: the last shot lands an on-hit of its own (Drumfire) |
| Piercing shot | Longshot | `pierce` on a projectile: it goes through what it hits (a unit, a crate, a wood barrier; each once) up to `count` times, and every one of them takes `damageLoss` off what the next is hit for. Concrete, stone, raised walls and the arena wall stop it as they stop anything; so does whatever comes after its last pierce. (The flag was removed with the unused kinds and came back with Tally in this form: a number of pierces and a price for each.) |
| Shove that fades | Fanfire | `knockback.falloff`: the shove is at its full `distance` within `from` meters of where the blow came from and falls evenly to `min` at `to` meters. For a blow that has a place it comes from: a blast, or a volley fired as one (`onePerTarget`) |
| Recoil | Kickback | A blast in front and a slide back the other way: a cone toward the aim, and the caster is thrown away from where it aimed, along the ground, as a scurry runs (it stops at anything solid and slips past champions). Its wind-up draws the cone and the way back. Mobility: a root or a ground forbids it. `reloads`: the caster's drum is full again. `kicksCompanion`: its own mine inside the cone is kicked on along the aim (§2.1). A projectile's `throughCompanion` has two more answers for a mine: `nudge` (knocked on along the shot without being woken, and the shot flies on) and `detonate` (set off at once, and the shot flies on) |
| Roll | Tumble | Curls up and spins on the spot (the telegraph: its path on the ground, following the cursor), then rolls to the aim point as it is when the spin ends. The spin is part of the ability, not a wind-up: **the cooldown is paid at the press**, so it cannot be started and dropped for free. The first enemy in the way is hit and thrown on, and the roll ends there; it stops at anything solid. From the press to the end of the roll the caster is under `guard`. A stun or a shove ends it; pinned, it spins out where it is. With `launchCompanion`, rolling into the caster's own companion lying as cover sends it off ahead along the roll (its post command's `launch`: distance, speed, on-hit), and the roll carries on behind it. |
| Bristle | Bristle | A stance with a side. For its duration the arc around the caster's facing is guarded: a **direct hit from inside the arc** takes a share less off and is answered with a volley along the facing, at most once per interval (hits during the pause share one answer when it is over). Ground strikes come from below and are not turned; burns, zones and slams have no side. The caster cannot attack or cast, walks slowly and **turns slowly**, so the stance is answered by walking round it, by striking the ground, or by not hitting it. C drops it. Telegraph: the guarded arc on the ground, thinning out as it runs down. |
| Shot through friends | Mothdust, Swarm | `throughAlly` on a projectile ability: an allied champion it passes through (never the caster) gets these statuses, once a shot (once a volley for a fan that shares its targets), and the shot flies on. Without it a shot ignores allies. |
| Heal channel | Vigil | A channel with `allyTick` (statuses on allies inside, the caster included, every tick) and `feedsCompanion` (every tick feeds the caster's lantern inside the circle). Can be stopped like any channel that is not unstoppable. |
| Buff | Overwind | Puts statuses on the caster and allies within `radius` (haste, shield, regen, unstoppable…), optionally cleansing control and debuffs first. Data only: a sprint, a team shield or a purge needs no sim code. `spendsMagazine`: paid for with the caster's drum: every round left is spent, each status lasts `perRound` seconds a round, and the drum reloads; it does not start on an empty one. Any other ability can also put statuses on its caster with `self`. |
| Repeated shot | Quick Feather, Pincer | Not a kind: the `double` companion command (§2.1) names the slots its doubles repeat. A shot fired from one of them is fired by every double of the caster's that shoots, from where it stands, at the caster's cursor, in the same tick, for the double's share of the damage (`CompanionUnit.echo`; statuses and shoves in full). **One shove a target a press**: the shots of one press share a number (`Projectile.shove`), and only the first of them to reach a target shoves it; the others still hit. Telegraph: the same line from every double, to everyone. A first draft |
| Switch | Switch | `kind: "switch"`: the caster and the one of its doubles that shoots and stands nearest the cursor trade places at once (the `swap` event; no blink is shown to the other team). With none out: a blink of `maxRange` that leaves a still image where it was for `image` seconds (a double that does not shoot). Mobility: a root or a ground forbids it. A first draft |
| Fake-out | Fake Out, Double Bluff | `kind: "fakeOut"`: a stance of `duration` that is an action on the champion (`ChampionUnit.fakeOut`), not a status, and is shown to its own team only. The next direct hit lands on nobody (no damage, no status, no shove; ground strikes, burns, zones and slams are not turned, as with a counter): with a double out, the champion stands where its Double stood and that double pops where the hit was; with none, it steps `step` meters toward its aim under a `veil`. `cloud`: statuses on the enemies round the pop (not a hit). A first draft |
| Hall of mirrors | Hall of Mirrors | `kind: "mirrors"`: `count` places on a ring of `radius` round the point where the cursor was **at the press** (`ChampionUnit.castAt`, up to `maxRange`); when the wind-up ends the caster is moved to the place nearest its cursor and the others are filled with doubles for `duration` (`damage`: their share of the shots they repeat). A place inside something solid is skipped. While it lasts, a `switch` is back after `switchCooldown`. Telegraph: the ring and a spot at every place; the caster's own is marked for its team only. A first draft |
| Tongue | Tongue (Gulp) | `tongue` on a projectile ability of a champion with a mouth (below): the shot ends at the aim point and is drawn with a line back to the mouth. An enemy it touches takes its on-hit (a tug toward him, never past him); **a crate it touches, or his own companion, is swallowed**; so is the allied champion nearest its tip, within `allyRadius` of it. It cannot start while the mouth is full. Telegraph: a strip to the cursor with the circle an ally must stand in at its tip. A first draft, no playtest |
| Open maw | Open Wide, Wide Open (Gulp) | A stance with a side (`maw`): for its duration an enemy shot that comes within `reach` of the caster from inside the arc round its facing is **swallowed and held in the mouth** (the first one ends the stance; with `every`, all of them), and a direct blow that is not a shot, from inside the arc, is negated and its dealer gets `punish` (a root). Ground strikes and anything from outside the arc are not stopped. No attack or cast meanwhile. An action on the champion (`ChampionUnit.maw`), like a brace, not a status. Telegraph: the arc on the ground, thinning out |
| Spit Out | Spit Out (Gulp) | What the basic attack's button is while the mouth is full (`Champion.mouth.spit`, kind `spit`; `kitAbility` answers with it): after its own wind-up, what is held flies out along the aim. A caught shot flies on **as the spitter's** with what it carried (`stolenBy`, as Repulse turns one); several as a fan. A crate is thrown at 14 m/s (the crate rule hurts who it hits, credited to him). An ally is thrown 5 m through the air, lands without a blow (a jump pad's landing) and gets a shield. His companion flies as a shot of its own (§2.1) |
| Big Gulp | Big Gulp (Gulp) | `gulp`: after a wind-up with its cone drawn, **every champion in the cone, friend and foe, is inside the caster** ("A mouth, and being inside" below) for up to `hold`. He swells (the sim's radius), is `unstoppable`, walks slower, cannot cast. Each tick the enemies inside take damage and the allies get a status. The same button again, or the time running out, throws the enemies along the aim (a shove: into anything solid it is a slam) and sets the allies down beside him with a shield; `cough` damage taken, or his death, lets everyone out where he stands with nothing more. Exempt from the shove rule's test: it throws only whom it swallowed |

**Kinds that were removed** (November 2026, [ADR 0012](adr/0012-solid-arena-six-buttons.md); the recoil came back the same month with Tally, who is built on it: it is the one shove in the roster that is a cone at arm's length). Lift, swap, charged shot, recoil, reflect and trap, the ricochet and pierce flags of a projectile, and the ground line (Shatter) were kept in the sim after the kits that used them changed, each with its bot rule, its telegraph and its scenario tests. They were deleted: a mechanic nobody plays is a cost on every change to the code around it, and git keeps what is needed to bring one back. What still has no champion and stays: the hook (`hook`, `OnHit.pull`, `throughCompanion: pullCaster`, tested on a test Harpoon), `buff`, a leap that throws, and the Owl (§2.1).

**A mouth, and being inside** (Gulp, December 2026; [ADR 0028](adr/0028-inside-another-unit.md); a first draft, no playtest). A champion can have a **mouth** (`Champion.mouth`, `packages/sim/src/mouth.ts`): it holds **one thing at a time**, for up to 4 s: a shot an open maw caught, a crate or his own companion that his tongue reached, an allied champion at the tongue's tip (1.5 s at most, and the ally leaves early with its own mobility key). While it is full the basic attack is Spit Out and what would fill it again (the tongue, the maw) is struck through on the HUD. What runs out of time is **dropped in front of him**: an ally steps out, a crate drops, a shot is gone, the companion rides him. Everyone sees what he holds: the cheeks puff, and a token over his head shows the thing (a box, the shot's own glow, a white ball for a friend, a pale one for the companion). A unit that is swallowed is **inside** its holder (`UnitBase.inside`, `onField`): alive, carried along, and off the field for everything: no hit, status, shove, zone, shard or dais reaches it, it is no eye for the fog (and is seen when its holder is), bots do not aim at it, and it can press nothing but its way out. The orb cannot be swallowed (left out on purpose; an open question).

### Status effects

Every timed condition a unit can be under is a **status**, defined once in `packages/content/src/statuses.ts` and handled by `packages/sim/src/status.ts` ([ADR 0009](adr/0009-status-system.md); what a row can say beyond blocking and ticking: [ADR 0014](adr/0014-status-modifiers-and-hooks.md)). Forced movement (`knockback`, `pull`) is not a status: it is a movement with a direction, on `OnHit`.

| Status | Tag (rank) | Category | Stacking | What it does | Used by |
|---|---|---|---|---|---|
| `stun` | STUN (4) | control | longest | No walking, turning, abilities or basic attack; interrupts a wind-up | Counter punish, Meteor, slams |
| `root` | ROOT (3) | control | longest | No walking and no mobility (a flight included), can still cast | Hound, Wire Net, Quill Rain |
| `silence` | MUTE (3) | control | longest | No abilities (the basic attack and walking still work); loses an ability wind-up, ends a channel that can be stopped | — |
| `disarm` | DISARM (3) | control | longest | No basic attack (a companion cannot bite or shoot); loses a basic-attack wind-up | — |
| `slow` | SLOW (1) | control | strongest | Move speed × (1 − amount); `fading` wears off linearly | basic attacks, Cleave, Leap, zones, rifts |
| `ground` | GROUND (3) | control | longest | No mobility (blink, leap, dash, scurry, roll, flight); walks, attacks and casts as ever. Does not interrupt: what has started finishes | — |
| `sleep` | SLEEP (4) | control | longest | A stun that **any damage ends** (a burn's tick too). The hit that puts it on has already landed and does not | Lullaby |
| `adrift` | ADRIFT (3) | control | longest | No walking and no mobility (casts and attacks); every shove, tug and drag carries it `amount` (50%) further (`modifies: { displacement: "more" }`). With `light`, never past `rules.displacement.cap` (×1.5) | Adrift |
| `fear` | FEAR (4) | control | longest | **Walks away from the champion that put it on**, at its own speed, facing where it goes; no abilities, no basic attack, no aiming. With nobody to run from it stands. Champions only | Eyespots |
| `burn` | BURN (1) | debuff | most | `amount` damage per second in 0.5 s ticks; does not reveal a veil | Fireball, Gochu's sauce and broth, hot stone |
| `revealed` | REVEAL (2) | debuff | longest | Seen through the fog and through a veil | Hound |
| `light` | LIGHT ×N (2) | debuff | replace (a hit adds `OnHit.light` stacks, up to its `maxStacks`) | Moonlight (`amount` = stacks): every stack carries **anybody's** shove, tug or drag `rules.displacement.lightPerStack` (10%; 15% while she put on 3 at most) of its distance further. Drawn by hand: motes circling the head | Moonshard |
| `quills` | QUILL ×N (2) | debuff | replace (a hit adds `OnHit.barbs` stacks, up to the champion's `barbs.maxStacks`; another champion's are replaced) | Quills stuck in the unit (`amount` = stacks), drawn as quills standing out of the body. The next **slam** the same champion causes (its shove, its companion's, its crate's) drives them all in: per stack more slam damage and more stun (`Champion.barbs`), and they are spent | Every hit of Quill's |
| `blind` | BLIND (3) | debuff | replace | Its own eyes see no further than `amount` meters: beyond that the fog hides everything from it, line of sight or not. Its team's other eyes (its companion, an ally) see as ever, and what is `revealed` or has just hit or been hit is still seen | Flit (the puff where she was), Pepper Ambush |
| `weaken` | WEAK (3) | debuff | strongest | Its **direct hits** take `amount` (a fraction) less off, on whatever they land. A burn, a zone or a slam it already caused is not changed | Wingbeat |
| `doom` | DOOM (2) | debuff | strongest | When its time runs out: `amount` damage, credited to whoever put it on (it cannot be countered, and ends a veil). Cleansed in time, it does nothing | — |
| `haste` | HASTE (1) | buff | strongest | Move speed × (1 + amount) | Overwind |
| `regen` | REGEN (1) | buff | most | Heals `amount` per second in ticks, up to the heal cap | Mothdust and Swarm through an ally, the Lantern Moth's light, Vigil |
| `shield` | none (on the health bar) | buff | replace | Absorbs `amount` damage; breaks when used up | Flame Shield (`self`) |
| `empowered` | POWER (2) | buff | replace | The next cone with `empoweredOnHit` uses it | Counter, Broth Steam |
| `unstoppable` | STEADY (3) | buff | longest | Ignores all control, knockback and pull | (Whirlwind and Stoneskin give the same immunity as actions) |
| `invulnerable` | IMMUNE (3) | buff | longest | Takes no damage, no control, no debuffs | (Stoneskin's brace counts as invulnerable) |
| `guard` | GUARD (3) | buff | strongest | **Damage reduction**: every hit takes `amount` (a fraction) less off, whatever it is and wherever it comes from. Not control: a shove still shoves, and a slam still stuns | Tumble |
| `counter` | PARRY (3) | stance | replace | Negates the next direct hit and punishes the attacker | Counter |
| `veil` | HIDDEN (2) | stance | replace | Unseen beyond the ability's reveal range | Broth Steam |
| `hover` | FLOAT (2) | stance | replace | Off the ground (no knockback or pull), cannot cast | Flight |
| `bristle` | SPINES (3) | stance | replace | Direct hits from inside the stance's arc take its `reduction` less off and are answered with a volley; cannot attack or cast | Bristle |
| `reload` | RELOAD (3) | stance | replace | The drum is empty and being filled (a `magazine`, "Ability archetypes"): no basic attack, everything else works. The sim puts it on when the last round is fired; a recoil that `reloads` takes it off. Nothing else ends it early: no cleanse, no immunity | Six-Shooter |
| `lure` | LURE (4) | control | longest | The mirror of `fear` (`walks: "toward"`): **walks toward the champion that put it on, or toward that champion's Double if it is out**, at its own speed, facing where it goes, and stops when it gets there; no abilities, no basic attack, no aiming. Champions only. A first draft (the tag's colour is a placeholder) | Lure |
| `bubble` | BUBBLE (4) | control | longest | **A stun with a shield on the victim** (a petrify): no walking, turning, abilities or basic attack, and the bubble takes the next `amount` damage in the victim's place (before a shield of its own). It ends when that is beaten off, or when its time is up: the enemy's ally chooses between hitting it open and leaving it shut. Champions only. Placeholder colour `#aeeaff`, not approved | The Tadpole spat at an enemy (Gulp) |

- **Damage reduction is in one place** (`damageTaken` in `status.ts`, read by `hurt()`): `guard` cuts everything, a bristle stance cuts direct hits from inside its arc, and the two do not multiply (the stronger one counts). It comes before a shield, so a shield absorbs what is left. The `damage` event carries what was taken off (`reduced`). Reduction is always a visible, timed status with a tag over the health bar, never a permanent stat (§3: no hidden stats).
- **Categories decide immunity.** Control is ignored by an unstoppable unit (the status, a brace, an unstoppable channel); debuffs only by an invulnerable one; buffs and stances always take. A cleanse removes control and debuffs.
- **Stacking**: *longest* keeps the longer duration; *strongest* keeps whichever is stronger at this moment (so a light snare never replaces a heavy slow; an equal flat one keeps the longer); *most* keeps the one with **more left to give** (`amount` × seconds left) and never resets the clock of its ticks; *replace* overwrites.
  - *most* is for what acts over time (burn, regen). A burn used to *replace*: a 3-a-second burn from Gochu's chili trail put out the 4-a-second one his Tteokbokki had just left, and every re-application started the 0.5 s tick over, so a burn put on more often than that dealt nothing at all. Now a small burn never puts a big one out, a big one always takes over, a puddle that puts its burn on again every tick keeps it ticking on time, and the credit for the damage goes with whichever burn is running (hot stone takes an enemy's burn over only once the floor's has more left to deal).
- **What a status's strength changes** is data (`modifies`: `moveSpeed`, `damageTaken`, `damageDealt`, each "less" or "more" by the status's `amount`, a fraction). One query, `statFactor(unit, stat)`, multiplies in every status that changes that number, at its strength right now: `slow` and `haste` on move speed, `guard` on damage taken, `weaken` on damage dealt. A new status of that sort is a row.
- **What else a row can say** ([ADR 0014](adr/0014-status-modifiers-and-hooks.md)): `breaksOnDamage` (any damage the unit takes ends it: `sleep`), `onExpire: "damage"` (its time running out, and only that, deals its `amount`: `doom`), `walks: "away"` (the champion walks by itself, away from the status's source: `fear`).
- **Stacks**: a status that counts (`amount: "stacks"`: `light`, `quills`) belongs to the champion whose hits left it. Counting is one pair of functions for all of them (`addStacks`, `stacksOf` in `status.ts`); what spends the stacks is each status's own rule in `combat.ts`.
- **What a status blocks** is data (`blocks`: move, mobility, abilities, basic, turn). An `interrupts` status also stops what it blocks that is already under way: a wind-up in a blocked slot, a ground dash if it blocks moving, a channel that can be stopped if it blocks abilities. A root does not interrupt: a mobility wind-up started before it still goes off. Forced movement cancels any cast in progress.
- Stances (counter, veil, hover, bristle) come only with their own ability kind; content cannot list them on a hit or a buff (`content.test.ts`). `reload` is one in the same sense: it comes only with a magazine, belongs to the basic attack's slot, and is the champion's own doing, which is why it may block something of its own unit's (a buff may not).
- Companions can be under stun, root, adrift, slow, disarm, sleep, blind, weaken, haste, revealed, unstoppable, invulnerable and guard; not under silence, ground, fear, burn, doom, regen, shield or the stances.
- **Battlerite's control, against this table** (`BATTLERITE_REFERENCE.md` §3): its incapacitate is our `sleep`, its panic our `fear` (theirs breaks after 20 damage, ours does not), its phantom cut and time bomb our `doom`. What it has and we do not, candidates for the E skills: petrify (a stun with a shield on the victim, ending when the shield breaks), polymorph (no abilities, breaks on damage), spell block (the next press is cancelled and punished), knock-up, a slow that escalates into a freeze, a debuff that makes a unit take more damage.
- **A health bar is cut into equal blocks of about 50 health** (`HEALTH_BLOCK`, `healthBlocks` in content; the bars over units and in the frames at the sides of the screen): each block is a separate rounded plate, and health is read off the bar by counting. The count is the champion's health over 50, rounded: three blocks for 170, four for 190–212, five for 240, so a tougher champion has more blocks and a block is never more than 15% off 50 (`content.test.ts`); a hit of 25 is about half a block. Blocks of exactly 50 left a sliver at the end of most bars (212 was four blocks and a twelve) and were dropped for that; equal parts of a fixed count (a quarter of the bar on everyone) would have made a 240-health bar look like a 170-health one. A shield on full health gets a block of its own after the last.
- **How a status reads on the screen** is data too (`label`, `color`, `rank` in the status's row; decided by `apps/client/src/game/render/statusTags.ts`, drawn by `Overlay.ts`). A new status shows up without client code.
  - **One slot.** A unit carries one line of text over its health bar. While it is under a status, that line is the status's tag, in the place of the unit's name: one word in capitals in the status's own colour, with a thin bar under it, as long as the health bar, that runs down as the status does. When nothing is on, the name is back.
  - **Who gets the slot**: the status of the highest `rank`, and among equals the one that ends soonest. So a short status cuts in ahead of a long one and gives the slot back when it is over (a 0.6 s slow shows over a 3 s burn, then the burn is back), and a more important one cuts in ahead of a less important one however long either lasts.
    - rank 4: the unit can do nothing of its own (`stun`, `sleep`, `fear`): it cannot act, and does not walk where it wants. `content.test.ts` holds the rank to exactly those.
    - rank 3: what the unit can do, or what hitting it does, is different right now (`silence`, `root`, `adrift`, `disarm`, `ground`, `blind`, `weaken`; `invulnerable`, `unstoppable`, `guard`, `counter`, `bristle`; `reload`, which is the enemy's cue to come in).
    - rank 2: worth knowing while nothing of rank 3 is going on (`light` with its stacks, `quills`, `empowered`, `veil`, `hover`, `revealed`, a `doom` counting down).
    - rank 1: what lingers in the background (`slow`, `burn`, `haste`, `regen`).
    - rank 0: no tag; a `shield` is a white stretch on the health bar, after the health. When health and shield together are more than max health (a shield on full health), the bar stands for the two together, so the shield is always seen in full.
  - What does not get the slot is not listed anywhere else. The model shows it (flames for a burn, motes at the feet for a slow, moon motes round the head for marks): **a status that can be hidden by another needs a visual on the model**. A status without a drawing of its own names where its motes go, in its own colour (`mote`: `feet`, `body` or `head` in its row; `render/statusMotes.ts`), so it shows on the model without client code; `statusMotes.test.ts` holds every status to one or the other. A companion has no drawings: everything it is under shows as motes.
  - **A button a status forbids is struck through** on the HUD, in that status's colour, and its icon goes dark (`abilityBlocker` in `status.ts`, `.slot.blocked`): under a silence the four ability slots, under a disarm LMB, under a ground Space, in a stance whatever the stance forbids. A press that would do nothing is explained before it is made.
  - **A blinded champion's fog** is drawn from the same rule (`sightRange`): its own eye lights only a circle of that radius.
  - **A tag is one short word: at most 6 letters** (`LABEL_MAX_LETTERS`; 7 only for a status that truly has no shorter word, listed with its reason in `content.test.ts`). The bare name of the thing, not a participle: STUN, not STUNNED; MUTE, not SILENCED; IMMUNE, not INVULNERABLE. Letters only, and no two statuses share a word or a colour (`content.test.ts`). The tags in use are in the table above.
  - An action that gives an immunity reads as that immunity: a brace is IMMUNE, an unstoppable channel is STEADY. A knockback or a pull has no tag: it is over before a word could be read.

### 2.1 Companions (prototype, under playtest)

Each champion has a **unique companion** (more per champion later), on **R** (and the middle mouse button). It is half of the game's identity: a champion is two, a fighter and the thing its kit plays off. Design rule: the companion is an **extension of the player's kit, not a second fighter**, so the duel stays a duel. What makes it more than one more ability with a model is that it **leaves something on the field that the champion's other buttons use**: a wall to slam into (Boulder, Kimchi Jar, Hoglet), a ball to knock on (Boulder, Hoglet), a lens (Wisp), a pin (Hound), a pull (Moon), a mine that hunts (Ticker). A new kit should have **at least two buttons that do something with its companion**.

- **A companion is not on the field until it is summoned.** The command key (R / middle mouse) makes it appear beside its owner, it carries out its one command at the cursor, and it leaves. Nothing follows the champion around: what is on the field is what somebody chose to put there. (Earlier builds had it follow, guard and auto-attack for free; that made the arena crowded, more so in 2v2, and gave free damage and free cover.)
- A command costs **25 energy** (a quarter of the bar) and has a cooldown of **10–15 s** (design guide, §3). A round starts with 25, so the first command is free to make at the first second. A companion that is already out can be given the command again: it goes on from where it is.
- **Vulnerable while out**: it has HP and can be killed; then it cannot be summoned for **15 s**, and the killer gains **+20 energy**. Enemy companions are valid targets for every ability, and they **block enemy projectiles**, so a summon is also a shield.
- **Synergies** with its owner's abilities are where the depth comes from.
- Budget: companions should deal at most ~20–25% of a champion's total damage.

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Wisp**, flies | Pyra | 30 | Flies to a point (max 11 m) and holds it for 6 s as a sentry, shooting sparks (4 dmg every 0.8 s at 11 m/s, flying 6 m, at enemies within 6 m). cd 11 s | **Fireball through the Wisp splits into 3** (12 dmg + burn 3/s for 2 s each). **Through her Firewall it is charged**: a 5-dmg spark every 0.7 s at 14.5 m/s for the rest of its time out; a spark that crosses the wall burns 2/s |
| **Hound** | Grakk | 40 | Sprints to a point (max 11 m); on contact bites 8 dmg, **pins (root) 1 s** and has the scent (**`revealed` 4 s**: seen through fog and through a veil for as long as it bites), then fights for 4 s (7 dmg/s; 4 s too when it found nobody at the point and searched). cd 11 s | **The pin holds the enemy in Grakk's narrow Cleave and in the Axe Throw's path**: a pinned enemy cannot step out of either. **The Axe Throw points it** at whoever it hits, and **a struck Counter sets it on the attacker**: it breaks off, runs there and bites (8 dmg + scent), without a second pin, once a command |
| **Boulder** | Cairn | 55 | Curls up where it appears for at least 0.2 s and **for as long as R is held** (0.8 s held: the full roll; [ADR 0027](adr/0027-hold-to-charge.md)), turned to the cursor, its path drawn on the ground and growing, then rolls at 10 m/s in a straight line, 4 m on a tap up to 12 m, bouncing off walls up to twice (each bounce adds 4 m): 14 dmg and a 3 m knockback (slam) to whoever it runs over; then lies there as solid cover for 5 s (blocks movement, enemy projectiles, and triggers slams). **While it lies, Cairn can knock it on**: the Maul sends it 6 m away from him, the Ram 8 m along the charge (and the charge ends there); it rolls as before (14 dmg, 3 m knockback, two bounces), without curling up, and the 5 s keep running: it lies for what is left, or is gone if the time ran out on the way. cd 12 s | **Billiards**: a wall raised at an angle sends it round a corner into the enemy, and the enemy into something solid; a Boulder that has stopped is a ball waiting for the cue |
| **Moon**, flies | Lune | 45 | Flies to a point (max 11 m) and is a gravity well for 4 s, r 5 m: enemies drift toward it at 2.6 m/s, crates are flung at it at 10 m/s and hit who is in the way. cd 12 s | Drags the enemy off the spot they chose (faster when light or adrift), toward a wall, under a Collapse, or into the path of the crates it pulls. **Her shots inside its pull curve toward it** (90° a second), and **so do the shots her Repulse turns** (they are hers). (A Drift through it carried her 4 m further while Drift was her Space; with the Flight back that link is gone.) |
| **Hoglet** | Quill | 60 | Runs to a point (max 9 m) and curls up there for 5 s as **spiked cover**: blocks movement and enemy projectiles, and a body thrown into it is a slam that hurts **15 more** (like a spiked wall). cd 13 s | A wall where there is none: a Long Quill, a Tumble or the Quillburst drives the enemy into it. **Tumbled into, it goes off as a spiked ball**: 8 m straight at 24 m/s (faster than the roll behind it), 14 dmg + knockback 3.5 m + a quill to everyone it runs over, then lies for the cover time it had left. **With the Quillburst it fires a ring of its own**: 8 quills, 8 m, 14 dmg + knockback 3.5 m, a second centre for the ultimate |
| **Kimchi Jar** | Gochu | 65 | Curls for 0.3 s, then rolls up to 12 m bouncing off walls up to twice: 16 dmg + knockback 3 m; then stands as solid cover for 5 s (blocks movement, enemy projectiles, and triggers slams). cd 12 s | Rolled at an enemy with a wall behind them it is a slam, and where it stops it is cover to duck behind after a Side Scuttle. **Broken by his side it spills**: his Tteokbokki through it, or a body his Pinch Toss throws into it, leaves brine (r 2.5 m, 3 s: burn 3/s + slow 30%) where it stood; broken by enemy damage, nothing |

| **Ticker** | Tally | 30 | A wind-up mine. **Thrown** to a point (max 9 m; it flies there over anything, in under half a second), it **lies for 0.5 s** in plain sight, its reach drawn on the ground. Then it is awake for **3 s**: it runs (6.5 m/s: a little under a champion's walk) at the nearest enemy champion that is, or comes, within **3 m** of it, and does not let go of the one it picked. It **blows up when it touches an enemy, or when the 3 s are over**, wherever it is: r 2.2 m, 16 dmg + knockback 3 m away from it (slam), to enemies only. Killed first (30 HP), it does not blow up, and the usual 15 s apply. cd 10 s | **Her bullets knock it on**: a bullet of the Six-Shooter sends it 1.5 m along the shot, a Drumfire slug 2.5 m, the Fanfire once for the whole blast, and the shot flies on; a drum walks it 9 m to where she wants it. This does not wake it: one still lying goes on lying where it stops. **The Kickback kicks it** 6 m at 22 m/s, awake, and it goes off on the first enemy in its way. **The Longshot sets it off** at once, asleep or awake, and flies on through the blast |
| **Lantern Moth**, flies | Hush | 40 | Flies to a point (max 10 m) and **hangs there for 6 s**. Its light, r 3.5 m: Hush and her ally inside get `regen` at its strength, put on again every 0.5 s for 0.75 s, so stepping out ends it at once. The light starts at **3/s** and **every Mothdust that passes through it feeds it**: +1/s (up to 7/s) and +5 HP. No attack. cd 14 s | The only companion that heals, and the only one that is healed. **Her dust feeds it on its way to the enemy**, a Swarm through it feeds it with every dust, Vigil's ticks feed it, and **Wingbeat blows it 5 m on** after a retreating ally. Every heal it gives is held back by the heal cap |
| **Double** | Feint | 1 (any damage pops it) | A copy of him steps out beside him and **runs to a point at his own pace** (max 9 m), then **stands for 6 s**, turned to his aim. To the other team it is him: his model, his name, his health bar. A pop is not a kill: no energy for it and no 15 s wait. cd 12 s. A first draft | **It repeats his Quick Feather and Pincer** from where it stands, at his cursor, for 50% of the damage (statuses and the shove in full, one shove a target a press); **Switch** trades places with it; **Fake Out** makes him the one who was the Double; **Lure** walks the enemy to it. Five more units of it stand ready for Switch's still image and the Hall of Mirrors' copies ([ADR 0031](adr/0031-doubles-are-units.md)) |
| **Tadpole**, flies | Gulp | 35 | Drifts (12 m/s) to the champion of his side nearest the cursor within 10 m of him, himself included, and **rides on it for 5 s** inside a bubble: it is inside its host (not a target of its own), and **what would hurt the host hurts the Tadpole instead** (statuses and shoves still land on the host). Burst, it is dead like any companion (15 s, +20 energy to the killer). cd 13 s. A first draft, no playtest | **The Tongue takes it off its host** into his mouth (riding him: aim the Tongue at his own feet). **Spat at an enemy champion** (16 m/s, 9 m, r 0.4) its bubble closes on them: `bubble` 1.8 s with a shield of the health it had left, at most 20, and it is spent without the penalty of a death; **spat past an ally** it rides that ally for the time it had left. Left in the mouth for 4 s, it rides him |

The Ticker is the one companion that is not something to slam into or to knock a ball off: it is a second shove, set down ahead of time and then moved or set off by her guns. What keeps it fair is the half second it lies: **whoever walks away at once is out of its reach when it wakes** (`content.test.ts` holds the reach to what a champion walks in the arming time), and a bullet that knocks it on does not cut that half second short. Two things do: the Kickback (0.2 s of wind-up, with the cone drawn) and the Longshot (0.8 s, with a line across the arena): each is announced longer than a mine thrown on top of somebody would be. At 6.5 m/s, a little under a champion's 6.6, it catches nobody who simply walks, so by itself it makes its prey keep walking until the fuse is out, and the blast at the end reaches whoever did not get more than its radius away. It was 7.5 m/s and 16 damage at first; a playtest found it running people down too surely.

**Audit of the companions against their kits** (1 December 2026, with the E drafts of §3 counted). The rule is that at least two of a champion's other buttons do something *with* the companion: a mechanic in the data that reads it (`throughCompanion`, `companionPush`, `launchCompanion`, `kicksCompanion`, `blowsCompanion`, `feedsCompanion`, the Quillburst's echo), not a combo that any root or any wall would give. Counted that way:

| Companion | Buttons that act on it now | With the E drafts | What a quarter of the bar buys | Verdict |
|---|---|---|---|---|
| Wisp (Pyra) | 1: the Fireball splits through it | 2: + the Firewall charges it and kindles its sparks | Up to 30 dmg over 6 s from a sentry (5/s), a lens | Good with the Firewall |
| Hound (Grakk) | **0**: the pin helps the Cleave and the Axe Throw as any root would; the one link it had (the Harpoon pulling him to it) left with the Harpoon | **0**: Shield Bash and the Hooked Axe do nothing with it | 8 dmg + root 1 s + scent 4 s, then up to 28 dmg | **Below the rule**: two links proposed below |
| Boulder (Cairn) | 3: the Maul and the Ram knock it on, Raise Wall banks it | 4: + it banks off the Fault Line | 14 dmg + a 3 m shove, cover 5 s, more shoves when knocked on | The richest; leave it |
| Moon (Lune) | **0** in the kit as it is (it flings crates, which no button of hers owns) | 2 since the Flight came back (December 2026): it curves her shots (and the ones Repulse turns for her), Undertow drags into it; Drift's carry went with Drift | A 4 s drift toward it, no damage of its own | Below the rule today; the rework fixes it |
| Kimchi Jar (Gochu) | **0**: a roll and cover, which is the Boulder without being knocked on | 1: Pinch Toss throws into it (any shove would) | 16 dmg + a 3 m shove, cover 5 s | **Below the rule, and a weaker Boulder**: a link of his own proposed below |
| Hoglet (Quill) | 2: the Tumble launches it, the Quillburst echoes from it (the Long Quill drives into it, as into any cover) | 2 | Spiked cover 5 s (+15 to a slam into it), the launched ball, the echo | The strongest per quarter; watch it (below) |
| Ticker (Tally) | 4: bullets and Drumfire knock it on, the Kickback kicks it, the Longshot sets it off | 4, and the Wire Net holds a target for it | 16 dmg + a 3 m shove, set ahead of time | Enough links; what is missing is a bot that plays them (§8) |
| Lantern Moth (Hush) | 4: Mothdust and Swarm feed it, Wingbeat blows it on, Vigil feeds it | 4 | Regen 3 → 7/s for 6 s on whoever stands in it | Good |

**Built for the Hound** (the "catches up and doesn't let go" of his sentence, given to the dog): one mechanic, *the Hound is sent at a unit*, used by two buttons, **once a command** (so an axe every 6 s cannot keep it out on and on).

- **Axe Throw (and the Hooked Axe) points the Hound**: an enemy the axe hits becomes the Hound's target if it is out: it breaks off and sprints to them, bites (8 dmg) and puts its scent on again (`revealed` 4 s). **It does not pin a second time** in the same command, so the hard control stays where it was (one root of 0.8 s a command; the control budget's rule 1).
- **Counter sics the Hound**: a counter that is struck while the Hound is out sends it at the attacker the same way (a bite and the scent, no second pin). The stance's punish already stuns the attacker 0.75 s; the dog adds damage and the scent, not more hold.
- Nothing changes in its numbers. What it adds: a Hound that is not wasted when the enemy blinks away from it, and a reason to throw the axe at a target the Hound has lost. Built as `throughCompanion`'s sibling on the hit, not on the flight: an `onHit.sendsCompanion` read by the companion code.

**Built for the Kimchi Jar** (his kit's language is chili and broth on the floor, so the jar spills rather than rolls on):

- **A broken jar spills**: when the jar is broken while it stands as cover, by **his Spicy Tteokbokki** or by a **body slammed into it** (his Pinch Toss throws the enemy into it; the Kimchi Jar's own roll and the Crab Ambush's shove count too), it breaks and leaves a **puddle of brine, r 2.5 m, 3 s: `burn` 3/s + `slow` 30%**, put on again every 0.5 s (his sauce's numbers). The cover is gone: he trades a wall for a zone.
- Two buttons act on it (RMB, E) and what it is differs from the Boulder: the Boulder is a ball he plays billiards with, the jar is a wall he chooses to break. An enemy that breaks it (by damage) gets no puddle, so it is his decision, not a trap anybody springs.
- Budget: a zone that slows and burns, like his trail; no hard control. With the slam's stun (0.6 s) the enemy lands in the brine and stands up in it: about 6 more damage and a slower walk out.

**The Hoglet, watched, not changed**: the most a quarter of the bar buys in the roster (cover with a slam bonus of 15, a launched ball, a second ring for the ultimate). The history (§8) says Quill was too strong against light champions when Back Drop and the bowled Hoglet threw them into holes; the holes are gone, and Back Drop with them (Quill Rain does not shove). No number moves before people play it; if it proves too much, the first lever is the spiked slam bonus (15 → 10, the default), then the ball's knockback (3.5 → 3 m).

**The Moon** needs nothing beyond Lune's rework. If the rework is not taken, it is the one companion that does nothing with its kit and deals no damage, and it needs a link of its own (the curving of her shots toward it is the one to keep).

The **Owl**, Quill's first companion, has no champion right now: a flying sentry (40 HP, 7 s, feathers for 3 dmg and a light snare) that **sees veiled champions within 6 m**. Its definition and model are kept, and the reveal is tested.

### 2.2 Obstacles (prototype, under playtest)

One rule: **stone and concrete do not break; wood does, and so does what an ability makes** ([ADR 0016](adr/0016-wood-breaks.md)).

| Material | Behaviour |
|---|---|
| **Concrete** walls (6 × 0.7 m, taller than a champion; 1.2 m thick until November 2026, which read as blocks rather than walls) | Block movement, projectiles and **sight** (§2.5). Stand for the whole match. |
| **Stone** pillars | Round, block movement, projectiles and sight. Stand for the whole match. On the Forge (§2.7). |
| **Wood** barriers (low, **60 HP**) | Block movement and projectiles, **not sight**. Everything that hits one damages it (a projectile it stops, a blow or a blast that reaches it, a body slammed into it: 20); at 0 it is **gone for the rest of the round**, and back in the next. It darkens as it wears. |
| **Spiked** walls (low) | An iron-bound beam: low like a barrier, but it does not break, and a slam into one deals **+15**. On the Forge and the lab. |
| **Bumpers** | Touching one kicks you away; a body shoved into one bounces further instead of slamming. On the lab. |
| **Crates** (40 HP) | Movable. Pushed by knockback abilities, pulled by a hook and by the Moon, sent flying by Lune's Ebb. A crate moving faster than 3.5 m/s hits an enemy for 12 dmg and knocks them back 2.5 m (which can chain into a slam). Everything that hits a crate also damages it; a broken crate is **gone for the rest of the round**, so crates are ammunition that runs out. |
| **Raised walls** (40 HP) | Made by abilities (Cairn). Stand for a few seconds, block both sides **and sight**, can be broken and slammed into, then come down. |

Why stone and concrete do not break (since November 2026, [ADR 0012](adr/0012-solid-arena-six-buttons.md)): with destructible cover a long round ran out of things to slam into and to hide behind, and a wall that might not be there cannot be planned around. Stable geometry is what makes slams and the fog learnable. Why wood does again ([ADR 0016](adr/0016-wood-breaks.md)): the material is the rule a player can see, "wood breaks, stone stands", with no exceptions to learn (a crate that broke beside a barrier that did not was one); and the barriers are the cover in front of the spawns and on the dais's edge, which a round should be able to open. What the fog and the big slams are planned around is all stone and concrete, and stands.

**Slam rule:** any knockback that drives a target into an obstacle, a companion lying as cover or the arena wall stuns for **0.6 s** and deals **10 dmg**, whoever shoves: one rule, not a number on each ability. An ability changes it only where a stronger slam is the ability's own mechanic (the Long Quill, which nails), and Quill's quills, which any slam he causes drives in, add to it (`content.test.ts` holds the list). The body also deals **20 damage to what it was thrown into**, if that can break (a crate, a wooden barrier, a raised wall, a companion). Pulls do not slam.

Layout (point-symmetric for fairness; `content.test.ts` checks the symmetry, clear spawns and room to walk between structures). Concrete shapes the arena, wood and crates fill it in:

- **Beside the middle**: two concrete walls along z at `(±8, 0)`. The open middle between them is 15.3 m wide.
- **The diagonals**: four concrete walls at `(±9.5, ±9.5)`, slanted across the diagonal (±45°). The passages between a side wall and a diagonal one are 5.1 m wide; behind the diagonal walls there is about 4 m to the arena wall, and a shard lies against the back of each, out of sight from the middle.
- **In front of the spawns**: two wood barriers 4 × 0.7 m at `(0, ±6.5)`, 60 HP. They stop the opening shots, not the view, until somebody has shot them down.
- **Crates**: two in the middle at `(±4, 0)`, two on the flanks at `(−12.5, 4)` and `(12.5, −4)`.
- **Shards**: health at `(10.5, 10.5)` and `(−10.5, −10.5)`, energy at `(−10.5, 10.5)` and `(10.5, −10.5)`: 1 m behind the outer face of each diagonal wall.

Only the barriers and the crates are inside the last sudden-death zone (7 m): by then the walls are behind the fighters and the fight is in the open.

Earlier layouts: four stone pillars at `(±7.5, ±7.5)` with four wood walls (too little cover, and the far walls stood where nobody fought); then eight wood walls in a tight court around the orb (too cramped, and wood does not read as a wall).

Every obstacle answers one question, **"what happens when a body is thrown into me?"**: a wall stuns, spikes hurt more, a bumper bounces, a crate flies on, a rift burns. A new arena object should be a new answer to it, not a new system.

### 2.3 Knockback and the slam

Moving the enemy is one of the game's mechanics, next to the objectives, the companions and the arena's hazards. A shove that ends in a wall turns into a short stun and a follow-up, so standing next to a wall is a risk worth keeping in mind.

In Battlerite a wall stun belongs to a few champions' abilities. Here it is a rule of the arena: every shove, from every champion, into anything solid.

What a knockback or a pull can do with the arena:

| Push the enemy into… | Result |
|---|---|
| A wall, pillar, wood barrier, crate, raised wall or the arena wall | **Slam**: stun 0.6 s + 10 dmg, the same for every shove (§2.2) |
| A **companion lying as cover** (Boulder, Kimchi Jar, Hoglet) | A slam, and the Hoglet's spikes add 15: a wall the kit brings with it |
| A **spiked wall** | A slam for +15 |
| An erupting **rift** (the Forge, §2.7) | Rift damage every 0.3 s while they stand on it; a slam into the pillar behind it holds them there |
| Outside the **sudden-death zone** | Zone damage every 0.5 s until they walk back |
| Their own or your delayed AoE | They eat the explosion they were dodging |

Rules that keep it fair:

- **A kit can move an enemy** at least once (a knockback or a pull, its own or its companion's), and every kit has an answer: a mobility skill on Space and a defensive skill on Q (§3). `content.test.ts` checks the first half (an EX version counts) and names the exceptions with their reason. There is none now: Grakk, who lost Shield Bash when the kits went to six buttons, shoves with his EX, the Felling Axe. Whether a shove that always costs energy is enough for him is an open question (§8).
- **Whatever shoves a champion shoves the orb and the crates too**: every ability, EX version and companion blow that can throw an enemy (a knockback, a charge's carry) moves the orb (§2.1) and sends a crate it touches flying (its `cratePush`). `packages/sim/src/shoveRule.test.ts` casts each of them at the orb and at a crate and names the exceptions with their reason: a blow that only answers being struck (Grakk's Counter, Barbed Bristle). A pull is not held to it yet (Collapse drags champions in, not the orb).
- Knockbacks are telegraphed like every other attack: a wind-up, a cone, line or circle on the ground, a sound. `content.test.ts` enforces it: a charge has a wind-up, a rolling companion curls up first, and the only shove allowed without warning is a short one (3.5 m at most; 3 until Lune's Repulse went to 3.5 in December 2026) on the defensive Q.
- There is no weight ([ADR 0022](adr/0022-no-speed-or-weight-stats.md)): a shove moves every champion the distance on the ability; only Lune's `light` and `adrift` and the floor change it. `unstoppable` ignores knockback and pull entirely.
- Forced movement cancels a cast in progress, so a shove is also an interrupt.
- Typical distance is 3–5 m: enough to reach a wall that was within reach, not enough to cross the arena.
- Arenas are built for it: something to be pushed into should be within about 6 m of any spot where fights happen.

**No slam cue.** For a few days in November 2026 the player was shown a slam before it happened: a line from an enemy to where one of their shoves would throw it into something solid. It was taken out at the owner's call: whether the wall is close enough is the player's read to make. What is left of it is `shoveOutcome` in `packages/sim/src/preview.ts`, which walks the path a shove would take (light and adrift, the surface under the target, obstacles, cover companions, the arena wall; a bumper is not a slam); bots ask it whether a shove would end in something solid, and `preview.test.ts` checks that what it says is what happens.

### 2.4 The arena stands (what was taken out)

Until November 2026 the arena came apart: the floor was 469 tiles with health over an abyss, ground strikes cracked and dropped them, the wall around the arena was 36 sections that broke, concrete could be shot down, and a fall was death on the spot. It was meant to be the second half of the signature mechanic (knockback decides where a champion ends up, destruction decides what is left to stand on).

It was removed ([ADR 0012](adr/0012-solid-arena-six-buttons.md)). What the bot batches and the code said:

- **It rarely happened.** Ring-outs decided 2–6% of rounds, Grakk mirrors lost no tiles at all, and most rounds were over before the floor mattered. A mechanic that shows up in one round in twenty is not a core mechanic, whatever the document calls it.
- **It was expensive everywhere.** Every movement kind needed its own answer to "what over a hole?" (a shove falls in, a pull flies over, a charge skims, a drag does not), bots predicted their own path to stay on the floor, every kit had a `floorDamage` to tune, and the design guide carried three rules about holes.
- **It was swingy.** A fall ignored health, shields and counters: a round could end at full health from one 3 m shove.
- **It ate its own partner.** With walls and the rim breaking too, a long round ran out of things to slam into, which is the interaction that does happen every round.

What stays of it: the tile grid (surfaces are painted on it, §2.6), and the idea that an arena can have a hazard of its own, as a layout's feature rather than a rule of every fight (the Forge's rifts, §2.7).

### 2.5 Fog of war

What is behind a concrete wall is not seen, as in Battlerite: a wall is where contact is broken, a cooldown is waited out and an ambush starts. And nobody sees further than about a screen: what is across the arena is in the dark until someone goes to look.

- **A team sees** whatever any of its living champions, or its companions on the field, has a straight line to **within 19 m** (`rules.vision.range`, since December 2026; there was no limit before). Sight is shared. A companion left on watch is a pair of eyes, and now also a lantern: it sees its own 19 m wherever it stands. 19 m is about what the screen shows round a champion and a little more than the longest shot: from a spawn the far side of an arena is unseen, a shot out of the dark is seen coming (projectiles are never hidden) but not who fired it. A blinded eye sees only as far as its blind says.
- **Sight is cut by** concrete walls, stone pillars and the walls Cairn raises (so a Raise Wall also breaks contact, and from outside nobody inside a Colosseum is seen). Wood barriers, spiked walls, crates, the orb and the arena wall are seen over. Concrete and pillars never break, so the fog an arena starts with is the fog it ends with; a raised wall hides only while it stands.
- **Hidden**: the enemy's model, the bars and the status over its head, and the off-screen arrow. A mark stays for 1.4 s where it was last seen. **Not hidden**: its health in its frame at the side of the screen ("Readability rules"): the frame says how the round stands, not where anyone is.
- **Effects on a hidden champion are hidden with it**: a shield's shell, a ball gathered in its hand, a blink's flash at an end the viewer does not see (a blink's braid is drawn only when both its ends are seen, or it would point into the fog). A blast that deals damage is not one of them: it is a danger.
- **Never hidden**: projectiles, ground telegraphs, rifts, sounds. Every danger stays readable; a telegraph may give away that someone is casting behind a wall. Nothing dangerous is ever hidden (the trap, the one exception, left with its kind).
- **A hit reveals both ends for 1 s**: whoever deals or takes damage is seen wherever it stands (damage over time reveals only its victim).
- The floor nobody on the team sees is darkened, lightly (the floor stays readable under it), with a soft edge about 2 m wide rather than a hard line; where it is distance that ends sight, the floor darkens gradually over the last 4.5 m of the reach, and an enemy is seen all the way to the end of it, where the fog is full. It is drawn into a small mask over the arena and blurred (`render/Fog.ts`), so its cost does not grow with the screen. The fog is lifted in the kill cam and between rounds, and a team with nobody left standing sees everything.
- Bots play by the same rule: they do not aim at what they do not see, and walk round the wall, or across the arena, to where the enemy was last seen or heard.
- A companion with a `revealRange` (the Owl, 6 m) sees veiled champions from further away than a champion does.

Numbers are in `rules.vision`; the rule is `visibleTo` in `packages/sim/src/vision.ts` (ADR 0006).

### 2.6 Mechanics lab (training range, under playtest)

A layout of the training range for trying floor surfaces and interactive objects by hand before any arena is built around them. The range opens on it; **6** (or the panel button "Mechanics lab") switches between the lab and the arena's own layout and resets the range. It exists only in training: a real match never has it (`state.training.lab` is false), so duels, 2v2 and bots are unchanged. Data in `packages/content/src/lab.ts` (surfaces, layout) and `rules.bumper` / `rules.spikes` / `rules.barrel`; the rules in `packages/sim/src/surfaces.ts`; scenarios in `packages/sim/src/lab.test.ts`.

**Surfaces** are per floor tile (a patch paints every tile whose centre it covers), apply to whatever has its centre on the tile and is on the ground, and never change during a match, so they are derived from content rather than stored in the state:

| Surface | Effect |
|---|---|
| Ice | Acceleration and deceleration ×6 (0.9 s: a run let go slides 2.7 m); a knockback that starts on it goes ×1.75, and a champion whose shove ends on it **slides on** at 6 m/s along the shove, slowing as a run does (`glide`; a slam stops the body dead, its player can steer against the slide); crates slide (friction ×0.15) |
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

### 2.7 Arenas: the Forge, the Frost Gates, the Mill Quay

Every arena shares the grid of floor tiles, the orb and sudden death (`arena` in `packages/content/src/arena.ts`). An arena's own **layout** says what the floor is made of, what stands on it and where its rifts run: `arenas` in `packages/content/src/arenas.ts`, the same shape as the mechanics lab (its own floor `floor`, surfaces, obstacles, portals, pads, rifts). An arena may also give the wall its own **shape** (a circle of 18 m when left out, or a regular polygon), make the whole wall **spiked**, and put its **spawns** elsewhere (ADR 0018); the training range's lab stands inside the picked arena's wall. The match picks one with `MatchConfig.arena` (`classic` when left out); the training range opens on the lab and **6** switches to the picked arena. Layouts are point-symmetric, tile for tile, structure for structure and rift for rift (`arenas.test.ts`). ADR 0010.

An arena has **one signature mechanic**, and it is a new answer to a question the game already asks (what the ground and the obstacles do to whoever fights over them, §2.2), not a new system of rules. An arena is variety, not the game's identity: each one costs bot work and readability, so they come one at a time, from what proved itself on the lab.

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
- **Sudden death** as everywhere: the zone closes from the corners to 7 m, which leaves the fighters on the dais and the inner ends of the troughs.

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
- **Sudden death** closes from the corners (20.6 m) to 7 m.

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
- **Sudden death** closes from the corners (32 m) to 7 m: the last of a long round is fought on the yard.
- Bots know the quay only as floor and wall: they do not yet avoid the current, use it, or shove an enemy into it on purpose.

### Readability rules

- Team colors: **ally = cyan `#39d0ff`**, **enemy = red `#ff4d3d`**. Used for the ring under the feet, telegraph outlines and health bars.
- Every cast or delayed ability has a telegraph: outline in team color, fill in the ability color, fill progress = time left.
- Every wind-up is also visible **on the caster**: a cast bar under the health bar, a charge glow growing on the weapon, the ability's HUD slot lit.
- Projectiles carry a ground marker in the owner's team color, the size of their hitbox.
- Area hits flash the exact area that was hit; ultimates announce themselves with a ring, the ability name and a sound.
- Every gameplay event has a sound (`assets/sfx`), panned and attenuated by position. Round-flow cues (countdown, fight, round won or lost) and the knockout play on their own bus and duck the rest of the mix, music included.
- The dais says who is charging on it: its edge is lit in the holder's team colour, flickers pale when contested, and a charging ally's energy bar is lit ("Objectives"). A shard is a small ball of light hovering over its spot, told apart by its colour: **green for health, amber for energy**, with a pool of its light and a ring on the floor under it; taken, it leaves the ring.
- **Health and energy are read on the champion, not at the bottom of the screen** (as in Battlerite; since November 2026). Over every champion: its name or status tag, the health in blocks, the cast bar; over the viewer's team also the energy in four plates (5 px, thicker than it was). There is no health or energy bar in the dock: the dock is the six buttons.
- **The teams' frames** (`Hud.ts`, `.team` / `.frame` in `styles.css`): down the left edge the viewer's team, the viewer first and ringed in white; down the right edge the enemies. A frame is a round portrait (the champion's select tile, or its emblem) in the team's colour, the name, the health in the same blocks as over the head with the number on it, and **for an ally only** the energy. A fallen champion's portrait goes dark; **an ally whose ultimate is ready gets a gold ring** round its portrait. An enemy's frame shows its health even while the fog hides the enemy: the frame says how the round stands, not where anyone is. The scoreboard at the top is the round wins (three pips a side) and the clock; the names are in the frames. The training dummy has no frame (the range's panel stands there). In a team fight (2v2) the scoreboard also shows **each team's health as a whole**, in percent, beside its round wins, and a team-mate's frame carries its **status tag** under the portrait (the tag it has over its head: a mate is often off the screen).
- **Nearly dead, the edge of the screen goes red** (the viewer's champion at a quarter of its health or less, `LOW_HEALTH` in `Hud.ts`; pulsing, still with `prefers-reduced-motion`): with no bar at the bottom, the player's own health is over the champion while the eyes are on the cursor.
- A full energy bar is announced three ways at once: a quick level-up chime (`energy_full`), the ultimate's slot throwing a ring of light and sparks and then keeping motes of light rising around it for as long as it is ready (`Hud.ts`, `.motes` / `.burst` in `styles.css`; no motion with `prefers-reduced-motion`), and the champion's own line a moment later.
- **Champions speak** ([ADR 0015](adr/0015-voice-lines.md); a test voiceover: only Pyra so far). A champion has lines for the moments in `audio/voice/events.ts`: picked in the menu, the match begins, starting the ultimate, a full energy bar, a kill, death, a match won, a slam they caused, sending the companion, and being nearly dead and well behind (20% health or less, not hurt for 3 s, an enemy at half health or more: a line of defiance in a lull, not a cry on the hit). Each has at least three lines and the same one is never said twice in a row. A champion says one line at a time: a more important line cuts in, a lesser one is dropped; frequent moments are voiced by chance and on a cooldown. The player's own champion is heard in the middle; the others quieter and from where they stand. A full bar and the intro are said by the player's champion only.
- Battle music: an energetic rock loop (`assets/music`), one picked at random per match; it sits lower under cues, in the kill cam and on pause, fades out at match end, and N toggles it.
- Off-screen enemies get an edge arrow.
- Floating damage numbers: white = dealt by you, red = taken by you.

---

## 3. Champions

A champion is **four core stats plus a kit**. Data lives in `packages/content/src/champions/<id>.ts`.

**Names.** A champion's name is a proper noun (Pyra, Grakk, Cairn, Lune): one short word, one or two syllables, that says what the champion does to the enemy or to the arena. The whole interface is English.

**Descriptions.** An ability's `description` says exactly what it does, in the rich-text markup of `packages/content/src/rich.ts`: every number is a `{value}` with its unit (`{0.8 s}`, `{11 damage}`, `{25%}`, `{3 m}`; the tone follows the unit: damage, time, healing), a status is `[stun]` and is drawn as the tag the unit gets over its health bar, a mechanic or another ability or companion is a `*term*`. Values come from the ability's own data (`content.test.ts` checks every one against the champion's numbers, the default wall slam and spikes), so a balance change that forgets its description fails the tests. A description fits four lines of the menu's ability panel (`DESCRIPTION_MAX_LENGTH`); the panel is always that high, so the menu does not jump between abilities. Lead with what the player does and what it does to the enemy, then the conditions (wall slam, the companion, the floor).

| Stat | Meaning | Reference range |
|---|---|---|
| `hp` | Health pool | 170 squishy · 195 average · 220 tank |
| `radius` | Collision and hit radius | 0.7 m |

Every champion runs at `rules.movement.speed` (**6.6 m/s**; the arena is 36 m across) and is shoved the distance on the ability: speed and weight are not stats ([ADR 0022](adr/0022-no-speed-or-weight-stats.md)). A champion's mobility is its buttons, which the enemy sees and can play around.

Every kit fills the same **seven slots**, and a slot means the same thing on every champion, so a player who knows one champion knows where the escape and the answer are on all of them, and an opponent knows what to expect. These are strong defaults ("almost always"), not laws: break one only when the kit still has an escape, a defensive answer and a way to move an enemy.

| Slot | Key | Role | Usual forms | Typical cooldown |
|---|---|---|---|---|
| primary | LMB | Basic attack: spammable, the main energy source | projectile, melee cone, ground smash | 0.3–0.5 s after a 0.2–0.4 s wind-up |
| secondary | RMB | **The signature skill**: what the kit is known for; usually its shove | heavy projectile, shove shot, bash, raised wall | 4.5–8 s |
| mobility | Space | Escape or repositioning | blink, leap, charge, scurry, roll, flight, recoil | 5.5–8 s |
| q | Q | **Defence**: the answer to the enemy's move | counter, shield with a shove, brace, veil, a stance that guards one side, a well that eats shots, a purge with a sprint | 9–9.5 s |
| e | E | **Control**: holds, moves or shuts down the enemy ("E is control" below) | delayed area with a status, control shot, shove or throw, a stripe or a furrow | 8–10 s |
| companion | R | One command for the companion; costs a quarter of the energy bar (25) | sentry, pounce, roll, post, well | 4.5–6 s |
| ultimate | X | Costs the whole energy bar (100) | big AoE, channel, ring of walls, ring of quills | none |

There were seven slots until November 2026: a second cooldown ability on E ("strike or area skill"), with the companion on R and the ultimate on X. The ability on E was cut from every kit ([ADR 0012](adr/0012-solid-arena-six-buttons.md)): Ring of Fire (Pyra), Shield Bash (Grakk), Shatter (Cairn), Surge (Lune), Spicy Crab (Gochu), Back Drop (Quill). (A first version cut by role instead, taking Axe Throw and Spicy Tteokbokki so that Grakk and Gochu kept their shoves on RMB; it was reversed the next day: both kept their ranged attack, and the cost is that Grakk has no shove at all and Gochu's only one is the Kimchi Jar.) Why six: a kit of six with a companion its other buttons play off has more to do between cooldowns than a kit of seven where two buttons do the same job; and the game is meant to be picked up from a link in fifteen seconds.

Where the knockback sits is a choice: on RMB (Ebb, Long Quill), on the defensive Q as a "get off me" (Flame Shield, Stoneskin), on Space (Ram, Tumble, Kickback) or on the companion (Boulder, Kimchi Jar, Hoglet, Ticker). Every kit has one (§2.3). For Grakk it is his EX (the Felling Axe); Gochu has the jar, and a second one in his EX (the Crab Ambush).

### E is control: the seventh button comes back

**Decided and built on 1 December 2026** ([ADR 0021](adr/0021-e-is-control.md)). The drafts below are what was built, with the numbers each champion's table in this section carries; the batch it was checked with is in §8. The layout:

| Slot | Key | Role | Usual forms | Typical cooldown |
|---|---|---|---|---|
| primary | LMB | Basic attack | (as above) | |
| secondary | RMB | Signature skill | (as above) | |
| mobility | Space | Mobility | (as above) | |
| q | Q | Defence | (as above) | |
| **e** | **E** | **Control**: holds, moves or shuts down the enemy | delayed ground AoE with a status, control skill-shot, grab or shove, zone or wall that leaves a status, trap | 7–10 s |
| companion | R / middle mouse | One command for the companion; 25 energy | (as above) | |
| ultimate | X | 100 energy | (as above) | |

Why it comes back, and why as control: the old E was "strike or area skill", which let it be a second copy of another button, and it was cut for that. Without it, two kits paid energy for every shove (Grakk, Gochu) and the roster's hard control was the slam, Counter, Lullaby and the ultimates. Battlerite, the reference, gives every champion seven buttons, and its E holds, moves or shuts down the enemy in 24 of 28 kits (all of them, with what they teach: [`BATTLERITE_REFERENCE.md`](BATTLERITE_REFERENCE.md)).

**What an E is.** Anything that takes control of the enemy or of where they stand: a `stun`, `root`, `silence`, `fear`, `sleep`, a petrify, a knockback or a pull, a debuff (`weaken`, `blind`), a delayed area that leaves a status, a zone or a wall that slows or bends what crosses it. Not a second poke, not a second escape, not a second defence.

**The control budget** (read out of what keeps Battlerite's control fair, `BATTLERITE_REFERENCE.md` §4):

1. **Unconditional hard control is short**: a `stun`, `silence` or `root` that lands for free holds for at most about 1.2 s.
2. **Long control breaks.** Anything that holds for 1.5–3 s ends early: on damage (`sleep`), after a set amount of damage, or when a shield on the victim breaks (petrify). The attacker chooses between damage now and position for the whole time; that choice is the play.
3. **The longer it holds, the longer it is announced**: control of 1.5 s or more comes out of a delayed area of at least 0.7 s, or a skill-shot with a wind-up of at least 0.5 s. A quick shot carries short control.
4. **Hard control is best earned by a condition**: a wall (the slam already does this for every shove), a status already on the target (a slow that turns into a freeze; Lune's marks; Quill's quills), or the enemy's own mistake (a press it punishes, an area it stuns whoever walks out of).
5. **One button, two steps** is welcome: a small circle that roots and then a wider one that silences; a seed that nudges on hit and stuns when it blooms.
6. **Control of shots counts**: a zone that slows, turns or swallows enemy projectiles controls a ranged kit as a root controls a melee one.
7. **Its shape is its own in the kit**: not a second shove of the RMB's shape, not a second delayed circle beside the ultimate's. It plays with the companion or the arena where it can (it throws into the companion's cover, it detonates what the kit left).

**The E of each kit** (1 December 2026). "Owner" is the owner's own direction; "recommended" is what the owner left to the recommendation, to be read and changed as freely. Each is drafted below with starting values.

| Champion | Old E | E | Control | Source |
|---|---|---|---|---|
| Pyra | Ring of Fire (a second delayed circle beside the Meteor) | **Firewall**: a stripe that slows and burns whoever crosses it and **kindles what of hers flies through it**, her shots and her Wisp | zone: `burn` + `slow` | owner |
| Grakk | Shield Bash | **Shield Bash**, back without its own stun: knockback 3 m, slam stun 1 s. His EX becomes the **Hooked Axe** (a pull) | knockback | recommended |
| Cairn | Shatter | **Fault Line**: a shock that throws enemies out to both sides of its line and leaves a furrow no body crosses and shots fly over | knockback to the sides + a fence for bodies | owner |
| Lune | Surge (a second shove beside Ebb) | **Adrift**, inside a rework of her whole kit around pull and push (below) | `adrift`: no walking, moved further | recommended, awaiting the owner's read |
| Gochu | Spicy Crab (the same lunge as his Crab Ambush EX) | **Pinch Toss**: grabs at arm's length and throws the enemy over himself, behind him. His EX becomes the **Pepper Ambush** (a blind instead of a shove) | knockback backward | recommended |
| Quill | Back Drop (his fifth shove) | **Quill Rain**: turns his back and fires a sheaf of quills up out of it; they come down on a circle and nail whoever is in it | delayed area: `root` | owner |
| Tally | — | **Wire Net**: a fast shot whose net opens on the first enemy it hits | `root` 1 s | owner |
| Hush | — | **Eyespots**: a dust that flares into the eye-spots of her wings; the enemy it hits flees | `fear` | recommended |

**Pyra's Firewall, a draft** (1 December 2026, the owner's direction: shots and the Wisp grow stronger through the wall, without a dramatic gain). The Wisp is her lens (the Fireball splits through it); the wall is her forge. Starting values, all to be played before they are trusted:

| | Value |
|---|---|
| The wall | Wind-up 0.3 s (move ×0.6), the stripe drawn on the ground; up to 4 m away, **6 m long across the aim**, 0.8 m thick; stands **3.5 s**; cd **10 s**. Blocks nothing: bodies and shots pass, sight is not cut |
| An enemy in it | `burn` 3/s for 2 s and a fading `slow` 30% over 1 s, put on again every 0.5 s while they stand in it. A shove through it (Flame Shield, Flash Fire) drags them across it |
| **Kindled Fire Bolt** (a bolt of hers that crosses it) | Adds `burn` 2/s for 2 s to its hit |
| **Kindled Fireball** | Hitbox 0.62 → 0.8 m (easier to land), its burn 4/s → 6/s (+6 dmg over 3 s). Kindled and then split by the Wisp, the three shards burn 3/s → 4/s |
| **Charged Wisp** (the Wisp flies through, or is out when the wall goes up on it) | For the rest of its time out: a spark every 0.8 → **0.7 s**, **4 → 5 dmg**, sparks fly 11 → 14.5 m/s. 5 → 7.1 dmg/s: at most about +12 damage over a whole command |
| **Kindled spark** (a spark that crosses the wall, charged Wisp or not) | Adds `burn` 2/s for 2 s, as a kindled bolt |

Why this is not dramatic:

- **Burns do not add up.** `burn` stacks as *most*: one burn runs, the one with more left to give. A kindled bolt or spark adds damage only while no bigger burn is running (between Fireballs), and kindled shards and a kindled ball do not burn three times over. The bonus is a floor under her damage, not a multiplier on it.
- **It asks for a geometry.** A shot is kindled only if the wall stands between her and the target; the Wisp only if it is sent through it. The enemy breaks it by walking round 6 m of stripe, by killing the Wisp (30 HP, +20 energy for the killer), or by fighting where the wall is not between them.
- **Size of the gain**: with the wall up 3.5 s of every 10 s, a cycle where everything lines up is worth about 10–20 extra damage (a kindled Fireball's +6, bolts' burn between balls, the charged Wisp's +12 at most): under half a health block, paid for with the button's cooldown and the Wisp's quarter of the bar.
- It is still **control first**: what it does alone is make a melee champion go round or arrive slowed and burning, and give her shoves something to throw into.

Open on the draft: kindle her ally's shots too in 2v2 (a plain `burn` 2/s), or only her own? Is the charged Wisp readable (it should burn brighter, and its sparks look like small Fire Bolts already)? Does the wall's slow plus Fire Bolt's snare hold a melee champion too long at the stripe?

Built, it needs: a stripe zone (the zones are circles now), a projectile's `throughFirewall` (what crossing its owner's wall does to it, like `throughCompanion`), a companion's `charged` state with the numbers it changes, a telegraph, a bot rule (put the wall between her and a melee champion, send the Wisp through it), and scenario tests for each kindle.

**Cairn's Fault Line, a draft** (1 December 2026, the owner's direction: Shatter becomes a furrow that bodies cannot cross and shots fly over, and its blow throws enemies out to either side). It fits his sentence: he is the one who changes the arena's geometry, and this is the first piece of it that cuts the floor instead of standing on it. Starting values:

| | Value |
|---|---|
| Wind-up | 0.45 s (move ×0.5): the line and an arrow out to each side of it drawn on the ground. (Old Shatter: 0.4 s. A shove needs a warning: `content.test.ts`) |
| The shock | **10 m** straight from in front of him along the aim (8 m until 2 December 2026, lengthened at the owner's request). Everyone within **1.2 m of the line**: **16 dmg** + **knockback 2.5 m straight away from the line, to the side they stand on** (on the line itself: to his right, so the rule is deterministic); a wall slam as any shove. Crates are flung the same way |
| The furrow | Opens along the line as the shock passes: **0.8 m wide, 3 s**. **No body walks, dashes, charges, rolls or scurries across it** (theirs or anybody's, his and his ally's too); a blink, a leap and a flight pass over it. **Shots fly over it**, and sight is not cut: it is a crack, not a wall. It has no health and cannot be broken |
| Cooldown | **9 s** (Shatter: 8 s) |

What it does with the rest of the kit:

- **It is solid for bodies, so it is something to slam into**: a Ram that carries an enemy into it slams them, and a Stoneskin or a Maul-knocked Boulder that throws someone against it does too. The furrow is a wall laid flat.
- **The Boulder banks off it** as off a wall (each bounce counts toward its two): billiards on lines he draws himself.
- **With Raise Wall it makes a corner**: wall across the end of the furrow and the enemy on that side has two ways out instead of four. **Inside a Colosseum** it cuts the ring in half.

Why it does not duplicate Raise Wall: the wall is **cover** (it stops shots and sight, has health, is placed at range across the aim, stands 4 s); the furrow is a **fence** (it stops only walking, cannot be broken, starts at his feet and runs along the aim, comes with a shove, lasts 3 s). One answers a ranged kit's shots, the other where anybody can walk.

Budget (§3 "E is control"): a shove, which is free control and needs no rule beyond its wind-up; no stun of his own, which his sentence keeps ("his damage is in his maul and in slams"); terrain for 3 s, which holds nobody, only shapes where they can go. Compared with Shatter it loses the 35% slow and 6 damage, and gains a shove and a fence: his answer to a kiter is now to cut the path they are kiting along, not to slow them.

Edge cases to settle when built: a unit that cannot be pushed out of the footprint (pinned by something within 0.4 m) is placed on the nearest free side, so nobody stands inside a furrow; an unstoppable unit is not shoved, and the furrow does not hold a unit that was already in it until it steps out; the orb is thrown like a body and stopped like one.

Open: is 3 s of a fence too little to matter or too much in a 36 m arena (the furrow is a quarter of its width)? Should it block his ally in 2v2 (the walls do; §8 asks the same)? Does the side shove read, or do people expect it to throw along the line?

Built, it needs: a fence obstacle that blocks movement and not projectiles or sight (obstacles now block both or neither), its shape on the line, the side shove (`knockback` away from a line, a new direction rule beside `toward`), a telegraph, a bot rule (walk round it; aim it along a kiter's path or between the enemy and the dais), and scenario tests (both sides thrown, a slam into it, a Ram stopped by it, the Boulder banking off it, a shot flying over it).

**Quill's Quill Rain, a draft** (the owner's direction: he turns his back and a flurry of quills flies up out of it like arrows, on a ballistic arc; where they come down they nail and hurt). The flight is not animated: a launch upward from his back (Spine `cast` on him, `fire` as they leave), the circle on the ground for the time they are in the air (`mark`), and a fall of new quills from above onto it (`hit`). In data it is a delayed ground AoE that falls (`falling: true`, as the Meteor).

| | Value |
|---|---|
| Wind-up | 0.35 s (move ×0.5): **he turns his back to the cursor**, as Bristle does, and the quills rise out of it |
| The fall | Lands on the cursor, **up to 6.5 m** away, **0.9 s** after they leave him (the circle fills as they come down); **r 2.2 m**: **12 dmg + `root` 1 s + one quill** (`barbs`: the next slam he causes drives it in) |
| Cooldown | **9 s** |

Why 6.5 m: his kit's defence names what it does not cover, a kiter, and the rest of the kit must not cover it either. A kiter keeps 7–11 m (Pyra's bot keeps 7–11), so the rain does not reach the range they choose; it reaches who is in his game. Budget: a root of 1 s out of a 0.9 s delayed area (dodged by walking out of the circle). It is not a shove: he has four already. With the rest of the kit: a rooted enemy cannot walk out of a Long Quill's line or away from a Hoglet he is about to Tumble into, and the quill it leaves pays off on the next slam.

**Tally's Wire Net, a draft** (the owner's direction: a shot like a net that catches; fast, it opens on the enemy and roots them for about a second).

| | Value |
|---|---|
| Wind-up | 0.15 s (move ×0.6), a line drawn |
| The shot | **26 m/s**, range **9 m** (her revolver's), hitbox r 0.35 m; the first enemy hit: **4 dmg + `root` 1 s**, the net drawn round their feet. Stopped by what stops a shot; it catches a companion as well |
| Cooldown | **9 s** |

What it does with the kit: it holds a melee champion where her Kickback can reach them (they are next to her, she blasts them into the wall behind) or gives her a second to step back and reload. **The Ticker and the net**: the mine's fairness rule is that whoever walks away at once is out of its reach when it wakes (0.5 s); a netted enemy cannot walk, so a net then a Ticker thrown under them is a hit. That is a combo earned by a skill-shot, paid with the net's cooldown and a quarter of the bar, and `content.test.ts`'s rule (about the mine alone) stays true. **The Longshot and the net**: 0.8 s of wind-up and the flight, against 1 s of root: from close range it lands, from far it does not; the read is hers. Budget: a short root from a quick shot (rule 1); no shove (her Kickback and Fanfire are two already).

**Grakk's Shield Bash, back** (recommended). A cone: wind-up **0.25 s** (move ×0.6), range **3 m**, ±25°, **12 dmg + knockback 3 m (0.25 s); slam: stun 1 s, +10 dmg**; cd **8 s**. Without the 0.5 s stun it had of its own (he already has the Hound's pin and Counter's stun). His free shove: the exception `content.test.ts` names for him goes. **EX: Hooked Axe** instead of the Felling Axe, which existed only to bring this shove back: the same throw, and the target is **dragged 2.5 m toward him** (stopping at his reach): "catches up and doesn't let go". The cost: Lune's Undertow is no longer the one pull in the roster. With the Hound: the axe points it and Counter sics it (§2.1, the audit of the companions).

**Gochu's Pinch Toss** (recommended). Wind-up **0.3 s** (move ×0.6): the cone and an arrow over him to the spot behind him drawn on the ground. Range **2.4 m**, ±40°: **12 dmg**, and the enemy is **thrown over him to 2.5 m behind him** (the side away from his aim); whatever solid is on the way is a slam (stun 1 s, +10 dmg; the Kimchi Jar counts). cd **8 s**. After a Side Scuttle through an enemy he faces them with the wall, the sauce or the jar behind himself, and throws them into it. **EX: Pepper Ambush** instead of the Crab Ambush, whose lunge was the cut Spicy Crab and would be a second shove: the same veil, and the Sear Claw out of it is **18 dmg + `blind` 2.5 s** (they see 4 m) instead of 26 dmg + slow: chili in the eyes, for a second veil or for a jar they do not see coming. With the jar: a body thrown into it breaks it into a puddle of brine (§2.1, the audit of the companions).

**Hush's Eyespots** (recommended over a charm: `fear` exists, and a support on 180 health is better served by sending a threat away than by bringing it in). A dust: wind-up **0.3 s** (move ×0.7), **20 m/s**, range **9 m**, hitbox r 0.35 m, **passes through her ally** as Mothdust does; the first enemy hit: **3 dmg + `fear` 1.1 s** (walks away from her). cd **10 s**. A fled enemy walks out of a fight with her ally, or into a Lullaby she drops ahead of where they are going (the sleep is broken by damage, so the chain is held only as long as nobody hits). Budget: rule 1 (short, from a quick shot), at the top of it.

**Lune, reworked around pull and push** (recommended on 1 December 2026; the owner is reading it). Why: her buttons did not change one another. The marks were a damage mechanic, the Gravity Well moved nobody and did nothing to a melee champion, Flight was a generic escape, the Maelstrom paid off in a silence. One sentence for the new kit: **she decides which way things fall: her shards make the enemy light, her wave throws them, her Moon pulls them in, and her collapse throws everything out at once.**

| Slot | Ability | Starting values | What it does with the rest |
|---|---|---|---|
| LMB | **Moonshard** (the volley stays) | 3 shards as now; each puts a stack of **`light`** on (weight −10% a stack, up to 3, 3 s) instead of a moon mark | Every shove, pull and drag on a light enemy moves them further: hers, her ally's, her Moon's, a slam's shove |
| RMB | **Ebb** (stays) | A shove shot, 3 m; base damage up to make up for the marks (8 → 14) | Out of the Moon's pull, into a wall |
| Shift+RMB | **Undertow** (stays) | The same wave, pulls | Into the Moon, under the collapse |
| Space | **Drift** (instead of Flight) | A gliding dash of about 6 m; no shove, pull or drag moves her during it. Through the Moon's field it carries on 4 m further | An escape that plays with the companion |
| Q | **Repulse** (instead of Gravity Well) | Instant: enemies within 3 m are thrown 2.5 m; enemy shots that come within 3.5 m in the next 0.4 s are turned away | Her answer to a melee champion and to a shot, on one timed press |
| E | **Adrift** | A shot: wind-up 0.35 s, 10 m; the enemy hit is **`adrift`** for 1 s: no walking, no mobility, can attack and cast; every shove, pull and drag moves them ×1.5 | Adrift, then Ebb: into the wall from far away |
| R | **Moon** (reworked) | A well for 4 s (3 s when the command was on 6 s) (enemies drift in, crates are flung in); **her shots that pass through its field curve toward its middle** | Shoot round cover at what the Moon holds; Drift's carry |
| X | **Collapse** (instead of Maelstrom) | A big well: 0.9 s of drag to its middle, then a blast **out**: damage + knockback 4 m away from the middle, instead of a root and a silence | In, then out: slams all round, further on light and adrift enemies |

Two rules it needs: **one cap on the multipliers** (from `light` and `adrift` together a shove moves at most ×1.5 of its distance; 3 m would otherwise become 6.4 m), and **two new statuses**, `light` (a `weight` modifier, a new stat for `modifies`; tag LIGHT, rank 2, replacing `mark`) and `adrift` (tag ADRIFT, rank 3). Risks: her damage drops with the marks (made up on Ebb and Collapse; unverified); Repulse's turning of shots may keep her ahead of ranged kits, which she already beats in bot batches (the first lever: drop the turning and keep the shove); the curving of shots is the freshest idea and the hardest to read, and needs its curve drawn. Code: the two statuses, curving toward a companion, turning shots (the `reflect` kind removed in ADR 0012 is in git), Drift's carry, Collapse's outward blast.

Statuses all of this needs: `light` and `adrift` for Lune; everything else uses the table as it is (`root`, `fear`, `blind`, `burn`, `slow`, knockback). The candidates of the first pass (petrify, a spell block, a charm) are not used. An EX that existed to bring back a cut E is designed again (ADR 0021): Grakk's and Gochu's, above.

### Pyra — Fire Mage, ranged

HP 170. Kites, applies burn, punishes bad positioning.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Fire Bolt | Projectile | Wind-up 0.35 s (move ×0.55), 16 m/s, range 11 m, 11 dmg + fading snare 25% over 0.7 s, cd 0.4 s, pushes crates (3 m/s). A hybrid effect: Spine `pyra_cast` and `pyra_bolt_hit`; in flight, in code, a small ball of fire with a ribbon of flame (`pyra_fire_bolt`, `render/vfx/FireShots.ts`), bigger once kindled |
| RMB | Fireball | Heavy projectile | Wind-up 0.6 s (move ×0.4), 14.5 m/s, range 13 m, 20 dmg + burn 4/s for 3 s, cd 5 s, pushes crates (8 m/s). Splits into 3 when passing through the Wisp. A hybrid effect: Spine `pyra_cast_big` on the release; in code (`pyra_fireball`, `FireShots.ts`) a ball gathered in her hand through the wind-up, a heavy ball of fire with a wide ribbon and smoke (smaller on the three shards), and a blast that cools over cracks of fire |
| Space | Blink | Teleport to cursor | **Wind-up 0.2 s** (move ×0.8; since November 2026: a beat to place the cursor, and it can be interrupted), up to 8 m, cd 7 s. The spot she will arrive at is drawn during the wind-up. A hybrid effect: Spine `pyra_blink_out` where she left and `pyra_blink_in` where she arrives, and in code three ribbons of fire braided along the jump (`pyra_blink`, `render/vfx/BlinkTrail.ts`); Flash Fire's blast is a ring of low flames rushing out |
| Shift + Space | **Flash Fire** (EX Blink) | Teleport, blast on arrival | 25 energy. The same Blink, and everyone within 2.5 m of where she arrives takes 6 dmg + knockback 3 m away from that point (the rule's slam); flings crates. The blast's reach is drawn during the wind-up. She has to land beside the enemy, on the side away from the wall, and has no Blink left to leave with |
| Q | Flame Shield | Knockback + shield | Instant. Enemies within 3.4 m: 6 dmg, knocked back **3 m** (slam); pushes crates; shield 25 for 2.5 s, cd 9.5 s. (It was 5 m at first: an instant, unannounced shove that long reaches a wall from anywhere.) Drawn in code (`pyra_flame_shield`, `render/vfx/FlameShield.ts`): a ring of low flames rushing out, and a shell of heat around her while the shield holds, bursting when it goes (in place of the plain shield bubble) |
| E | **Firewall** | Stripe of fire | Wind-up 0.3 s (move ×0.6), up to 4 m, **6 m long across the aim**, 0.8 m thick, 3.5 s, cd 10 s. Enemies in it: burn 3/s for 2 s + a fading slow 30%, on its own clock every 0.5 s. Blocks nothing. **Her shots that cross it are kindled**: a Fire Bolt adds burn 2/s; a Fireball is easier to land (hitbox 0.8 m) and burns 6/s, its split shards 4/s. **The Wisp that touches it is charged** for the rest of its time out: a 5-dmg spark every 0.7 s at 14.5 m/s (5 → 7.1 dmg/s); a spark that crosses it adds burn 2/s. Burns do not add up, so the gain is a floor under her damage, not a multiplier |
| R | Wisp | Companion command | See §2.1 |
| X | Meteor | Big delayed AoE | 100 energy, wind-up 0.2 s, max range 13 m, r 4 m, delay 1 s, 45 dmg + stun 0.8 s, pushes crates (14 m/s). Drawn in code from the cast to the smoke (`render/vfx/Meteor.ts`, §6) |

Her only stun is the Meteor's now (Ring of Fire, a second delayed blast on E, was cut): she controls by distance, burn and the shove on her shield, not by locking the enemy down.

### Grakk — Warrior, melee

HP 212. Was 220 HP and 6.4 m/s (when speed was still a stat, before ADR 0022): the toughest-but-one and the fastest-but-one at once broke the "tougher is slower" rule, and bots won 85–90% of Grakk–Gochu games. Second pass (November 2026): HP 220 → 212, Counter stun 1 → 0.75 s, empowered Cleave 26 → 24; his bot average went from 64% to about 50% (100 matches a pairing: 42% against Pyra, 33% against Cairn, 53% against Lune, 74% against Gochu). Third pass (November 2026): Cleave narrowed to a chop (±60° → ±25°, 2.9 → 3.2 m) and the Harpoon replaced by Axe Throw (12 dmg + fading slow 40% over 1.5 s; no pull). A first try at 16 dmg + 50% over 2 s took his bot average from about 51% to 57% (40 matches a pairing); at the final numbers, 100 matches a pairing: 42% against Pyra, 31% against Cairn, 50% against Lune, 87% against Gochu, 49% against Quill. Bots aim the narrow cone almost perfectly, so its cost shows in human play, not in this table. Fourth pass (November 2026, six buttons): Shield Bash (E), his only shove and one of his two stuns, was cut; Axe Throw stays on RMB. No base button of his shoves: his control is the Hound's pin, the Counter's stun and three slows, and his shove is the Felling Axe, the EX version of the Axe Throw (a quarter of the bar). Closes distance, slows, doesn't let go.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Cleave | Melee cone (a chop) | Wind-up 0.28 s (move ×0.7), range 3 m, **±25°**, 14 dmg + fading snare 25% over 0.6 s, cd 0.37 s. Empowered: 24 dmg + slow 50% 1.5 s. Spine VFX: `grakk_cleave_slash` on the swing, `grakk_cleave_hit` on a hit (×1.3 empowered) |
| RMB | Axe Throw | Projectile skill-shot | Wind-up 0.3 s (move ×0.6), 20 m/s, range 11 m, hitbox r 0.45 m, 12 dmg + **fading slow 40% over 1.5 s**, pushes crates (7 m/s), cd 6 s. No pull. Drawn as his own axe, cut from his model (`assets/characters/grakk_axe.glb`, `tools/characters/extract_prop.py`; `visual.shape: "prop"`), twice its size in his hand, spinning flat, with no trail. The axe stays in his hand while the thrown one flies (the model is one skinned mesh). Spine VFX: `grakk_axe_throw`, `grakk_axe_hit` (for now the Harpoon's two animations) |
| Shift + RMB | **Hooked Axe** (EX Axe Throw) | Projectile, pulls | 25 energy. The same throw: 12 dmg, the fading slow, and the target is **dragged 3 m back toward him** (no further than up against him); the Hound goes for them as for the plain throw. Was the Felling Axe, a shove, until Shield Bash came back |
| Space | Leap | Arc jump | Up to 8 m in 0.55 s, landing marker shown. Landing r 2.4 m: 14 dmg + slow 40% 1.5 s, cd 8 s. Spine VFX: `grakk_leap_land` |
| Q | Counter | Stance | 1 s, move ×0.8. Negates a hit; attacker within 8 m: stun 0.75 s + 12 dmg; empowers next LMB for 3 s, cd 9.5 s. Spine VFX: `grakk_counter_stance`, `grakk_counter_hit` when it is struck |
| E | **Shield Bash** | Cone, shoves | Wind-up 0.25 s (move ×0.6), range 3 m, ±25°, 12 dmg + **knockback 3 m** (0.25 s), cd 8 s. Back from the cut without the 0.5 s stun it had of its own: his free shove |
| R | Hound | Companion command | See §2.1. Spine VFX on its blows: `grakk_hound_bite`, `grakk_hound_pin` |
| X | Whirlwind | Channel | 100 energy, 2.4 s, move ×1.15, unstoppable, 7 dmg every 0.3 s in r 3.2 m. Spine VFX: `grakk_whirlwind_loop` around him while he spins, `grakk_whirlwind_tick` on every tick, `grakk_whirlwind_end` |

### Cairn — Mason, melee

HP 240. Rebuilds the arena to suit him and drives the enemy into it: with every wall of the arena fixed, he is the one who changes its geometry. The toughest; no stun of his own: his damage is in his maul and in slams.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Maul | Ground smash | Wind-up 0.45 s (move ×0.7), then the maul comes down on a circle of r 1.8 m whose middle is 2 m in front of him (it reaches 3.8 m ahead and starts under his feet): 16 dmg + fading snare 25% over 0.6 s, cd 0.45 s. Bats crates away from him (10 m/s: enough to hurt who they reach). **Knocks the resting Boulder on, 6 m away from him** (§2.1) |
| RMB | Raise Wall | Raised wall | Wind-up 0.35 s (move ×0.7), up to 6 m away, 3 m wide across the aim, 40 HP, stands 4 s, at most two (a third crumbles the oldest), cd 7.5 s |
| Space | Ram | Charge, held | **Wind-up 0.5 s** (move ×0.6) with its path drawn on the ground. **Held to go further**: 2 m on a tap, the full 7 m held for 0.9 s from the press (it goes on its own then), at 17.5 m/s. First enemy: 12 dmg, carried to the end of the charge and 1.5 m further, into whatever stands there (the rule's slam). Shoves crates (10 m/s). **Into the resting Boulder: it rolls 8 m along the charge and the charge ends there**, cd 8 s |
| Shift + Space | **Landslide** (EX Ram) | Charge, held, unstoppable | 25 energy. The same wind-up and held charge, 2–11 m (0.5 s at full length), and from the start of the wind-up to the end of the charge **no control takes hold** (no stun, no shove, no root). His way to a ranged champion; an 11 m carry ends in a wall more often than not, so the range is the number to watch |
| Q | Stoneskin | Brace | 1.2 s: no damage, no control, no movement; then r 3 m: 6 dmg + knockback 3 m (slam). The answer to a Leap or a Meteor, cd 10 s |
| E | **Fault Line** | Line shock + furrow | Wind-up 0.45 s (move ×0.2), the line and an arrow out to each side drawn. **10 m** along the aim from in front of him; within 1.2 m of the line: 14 dmg + **knockback 2.5 m straight out to the side they stand on** (on the line: one fixed side); crates go the same way. 0.25 s later (the shove has carried them out) **a furrow** 0.8 m wide opens on the line for 3 s: no walking, dashing, charging, rolling or scurrying across it; shots, sight, leaps and flight pass over; solid for a slam (the Ram carries an enemy into it), and the Boulder banks off it. Cannot be broken. cd 9 s |
| R | Boulder | Companion command | See §2.1 |
| X | Colosseum | Ring of walls | 100 energy, wind-up 0.4 s (move ×0.6), up to 6 m away, r 4.5 m, ten pieces of 40 HP, 4.5 s. A closed arena of stone: every slam inside is a wall's, no harder (`slamMultiplier` 1; it was ×2 until December 2026). At the edge of the arena the arena wall closes the ring |

### Lune — Moon priestess, manipulator

HP 170. One sentence: **she decides which way things fall: her shards make the enemy light, her wave throws them, Adrift leaves them hanging, her Moon draws them in, and her Collapse throws everything out at once.** Every button is a pull or a push, and every one changes what another does ([ADR 0021](adr/0021-e-is-control.md); rebuilt on 1 December 2026, at the owner's call that her old buttons did not fit together).

What she was before: moon marks that the next blow spent for damage, a Gravity Well that swallowed shots and moved nobody, a Flight, and a Maelstrom that paid off in a silence. Each was "lunar" on its own and none changed another. The marks and their mechanism are gone; the Flight and the Gravity Well stay in the game as kinds without a champion (tested on lent specs, `packages/sim/src/testKinds.ts`).

Weak to whoever gets past Repulse and stays on her: her health and her damage are low, and every throw of hers needs a wall, a Moon or a Collapse to land in.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Moonshard | Projectile volley, leaves light | Wind-up 0.2 s (move ×0.65, also while the volley is out), then **4 shards 0.12 s apart**, each aimed at the cursor as it is then: 26 m/s, range 9 m, 3 dmg + fading snare 25% over 0.5 s + **a stack of `light`** (up to 5, 2 s): each stack carries **anybody's** shove, tug or drag 10% of its distance further (15% while the stacks stopped at 3; five reach the ×1.5 cap, none is wasted). A stun, a shove or her own cancel cuts the volley short |
| RMB | Ebb | Shove shot | Wind-up 0.4 s (move ×0.2), heavy, 19 m/s, range 12 m, hitbox r 0.5 m, **14 dmg** (was 8, with up to 12 more from the marks) + knockback 3 m along its flight (slam). A crate in its way is sent on at 14 m/s. cd 7 s |
| Shift + RMB | **Undertow** (EX Ebb) | Shot that pulls | 25 energy. The same wave, the knockback turned round: dragged 3 m back toward her, never past her. Into the Moon, under the Collapse |
| Space | Flight | Flight | **`hover` for 2 s** at 125% speed: off the ground, so no shove, pull or drag takes hold, and crates, wood barriers and erupting rifts are passed over; tall walls, the orb and the arena wall still stop her. No casting meanwhile; **C lands her at once** (where she is; over a crate she is pushed off it, as at any flight's end). cd 7 s. Back on the owner's request (December 2026) in place of Drift, the glide her Moon carried 4 m further (Drift stays in the game as a mechanic without a champion, tested on a lent spec) |
| Q | Repulse | Nova that turns shots away | Instant: enemies within 4 m take 4 dmg + knockback 3.5 m in 0.3 s (slam; unannounced, as a defensive Q may be, at the longest it may be); for **0.4 s** every enemy shot that comes within 3.5 m of her is turned away (thrown outward) **and becomes hers**: it flies on with what it carries and hits her foes and what can be broken, credited to her, and curves in her Moon's pull like her own (`stolenBy` in `projectiles.ts`). cd 9.5 s. The answer to a dive and to a volley, on one timed press |
| E | **Adrift** | Control shot | Wind-up 0.35 s (move ×0.5), 20 m/s, range 10 m, hitbox r 0.35 m: 6 dmg + **`adrift` 1 s**: no walking, no mobility (casts and attacks), and every shove, tug and drag carries them 50% further. cd 9 s. Adrift, then Ebb: into the wall from far away |
| R | Moon | Companion command | See §2.1. **Her shots that pass through its pull curve toward its middle** (90° a second): round cover, at what it holds |
| X | Collapse | Delayed AoE, in then out | 100 energy, wind-up 0.3 s, max range 11 m, r 3.5 m; for 0.9 s enemies inside are dragged to the middle at 4.5 m/s (faster when light or adrift), then **24 dmg + knockback 4 m out from the middle** |

**One cap on the multipliers**: `light` and `adrift` together carry a shove at most ×1.5 of its distance (`rules.displacement.cap`), so a 3 m Ebb on a fully lit, adrift target is 4.5 m, not 6.5 m. The Ram's carry is not changed by them (it carries, it does not shove). `shoveOutcome` (`preview.ts`) forecasts with the same factor, so bots see the slams light makes.

Cairn's Maul was a melee cone (range 3 m, ±55°) until November 2026. It became a blow into the ground so that the Boulder is something to play with after it stops: sent out, it is a second projectile waiting where it lies. Same damage, wind-up and cooldown; the circle covers about what the arc did. The bot knocks the Boulder on only when it happens to lie between it and the enemy (it then stands still for the blow, so that the Boulder goes straight); what a person does with it is the open question (§8).

Changed from the first concept sheets to fit the game as it is now: Cairn is a melee champion (the Pebble shot became a maul swing); companions have no free default behaviour (§2.1), so the Boulder does not walk beside Cairn blocking shots and the Moon does not orbit Lune; Lune's crate-lifting Lift was replaced by Ebb (it was a dead button once the four crates were broken, and gave her nothing against a melee dive).

### Gochu — Crab infiltrator, melee skirmisher

HP 190. A small, wiry crab who stands upright on two legs and has four arms (one big claw, one dainty claw, a thin lower pair); a runaway from a pot of chili ramen. One sentence: **burns from range, vanishes, strikes from the steam and slips away sideways.**

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Sear Claw | Melee cone | Wind-up 0.21 s (move ×0.85), range 2.75 m, ±55°, 12 dmg + fading snare 25% over 0.6 s, cd 0.30 s. **Ambush** (empowered by Broth Steam): 26 dmg + slow 45% (1 s) |
| RMB | Spicy Tteokbokki | Projectile | Wind-up 0.32 s (move ×0.55), 19 m/s, range 12 m, 21 dmg + burn 4/s for 3 s, cd 4.2 s. Was 18 dmg at 17.5 m/s: he was the weakest bot in every pairing |
| Space | Side Scuttle | Scurry dash | 2.5–6.5 m in 0.28 s, slips through champions, leaves 3 chili-sauce zones (r 1.5 m, 3 s: 5 dmg + burn 3/s + slow 25% every 0.5 s), cd 5.5 s |
| Q | Broth Steam | Veil (stealth) | Instant. A steam cloud where it starts; unseen by enemies for 2.2 s unless one is within 2.5 m (they see a shimmer), move ×1.25, empowers the next Sear Claw for 3 s. Starting any other ability, a direct hit, a slam or a flying crate ends it (burns and zones do not), and with it the unspent ambush: only Sear Claw spends it. cd 9 s |
| Shift + Q | **Crab Ambush** (EX Broth Steam) | Veil, ambush that throws | 25 energy. The same veil; the Sear Claw out of it is the lunge that was Spicy Crab: 18 dmg + knockback 4 m, **slam: stun 1 s** (+10 dmg, the Kimchi Jar counts as a wall). Less damage than the plain ambush unless it ends in something solid |
| E | **Pinch Toss** | Cone, throws over him | Wind-up 0.3 s (move ×0.6), the cone and the way over him drawn. Range 2.4 m, ±40°: 14 dmg, and the enemy is **thrown over him to 2.5 m behind him**, whatever its light or adrift (a throw, not a shove); anything solid on the way is a slam (the Kimchi Jar counts, and breaks into brine). cd 7 s (12 dmg on 8 s before the batch of 1 December 2026). After a Side Scuttle through an enemy, the wall behind him is theirs |
| R | Kimchi Jar | Companion command | See §2.1 |
| X | Crab Ramen | Delayed AoE + zone | 100 energy, wind-up 0.3 s, max range 11 m, r 3.4 m, delay 0.8 s, 28 dmg + burn 5/s, leaves 3.5 s broth zone (6 dmg + burn 4/s + slow 35% every 0.5 s) |

Spicy Crab, a lunge that shoved 4 m (E), was the ability cut with the seventh slot, and with it the combos built on it (the lunge into a wall, into the jar, back across the sauce). His shoves now are the Kimchi Jar's roll and, since the EX abilities, the lunge itself as the ambush out of the EX veil (Crab Ambush). Burn belongs to the ranged and lingering parts of the kit (Tteokbokki, sauce, broth); the close-range hits are about the ambush.

Combos the kit is built around:

- **Ambush**: Q → walk in unseen → Ambush Sear Claw (slow) → pinches while the slow holds.
- **Jar into the wall**: Kimchi Jar rolled at an enemy with a wall behind them (slam, 0.6 s stun) → Tteokbokki or the Ambush lands on a target that cannot step aside.
- **Pot finisher**: with a full bar, a jar slam → Crab Ramen at once is too slow (0.3 + 0.8 s against a 0.6 s stun); it wants the Ambush slow or a pinned-down enemy instead.
- **Through and away**: Side Scuttle through the enemy (sauce behind) → Tteokbokki from the other side while they walk out of the sauce.
- **Way out**: Tteokbokki from range, Side Scuttle away over the sauce, Broth Steam when they still follow.

Stealth rules: the veil is part of fog of war (ADR 0006). `visibleTo` hides a veiled champion from every enemy eye further than the reveal range, line of sight or not, and before the 1 s reveal that damage gives (so a burn ticking on it does not show it). Bots therefore chase it to where they last saw it; the client hides its model, bar, edge arrow and damage numbers, draws a shimmer for an enemy within the reveal range and a see-through model for its own side. Online, the host still sends its position to the guest (the same prototype limitation as the fog).

### Quill — Porcupine bruiser, close range

HP 205. An upright porcupine with a crown of bone quills tipped with venom magenta. One sentence: **backs into the enemy: at arm's length his quills land whole, a long quill nails them to whatever is behind them, and a hit in his back takes half and is answered.** The reference is Dota's Bristleback and the animal itself (a porcupine attacks by running backwards into what threatens it).

His reach is a shotgun's: more than a melee swing, far less than a ranged champion's. He is the roster's defensive champion, with two buttons that cut damage (§3 "Character design guide"), and his defence has a stated hole: **it reduces damage and nothing else.** A shove throws him as far as anyone into the same walls, a ground strike comes from below his quills, and a ranged champion who keeps away takes one quill in five.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Quill Spray | Projectile **fan of 5**, 9° apart | Wind-up 0.3 s (move ×0.75), 22 m/s, range 7 m, **4 dmg a quill** + fading snare 25% over 0.6 s, cd 0.45 s. All five land within about 2.7 m (20 dmg, 26.7 dmg/s: a little above the melee champions, and only from inside their reach), three within 5.5 m (12), one further out (4) |
| RMB | Long Quill | Projectile, shoves | Wind-up 0.4 s (move ×0.5), heavy, 22 m/s, range 11 m, hitbox r 0.3 m, 14 dmg + knockback 3 m along its flight; **slam: stun 1 s** ("nailed"). cd 5.5 s. Mechanically close to Lune's Ebb; what is his own is the longer slam stun |
| Space | Tumble | Roll | **Spins on the spot 0.6 s**, then rolls 3–8 m (to the cursor as it is then) in 0.4 s; **takes 50% less damage** from the press to the end of the roll (`guard`). First enemy: 12 dmg + knockback 3 m the way he rolls, and the roll ends there. Cooldown 8 s, paid at the press. It is a way in, not a way out: 0.6 s on the spot is longer than any melee wind-up |
| Q | Bristle | Bristle stance | Wind-up 0.3 s (move ×0.6: he turns his back to the cursor), then 1.5 s, move ×0.6, turning at 100°/s. Direct hits from the 150° arc he has turned to the aim: **−50%**, and each is answered with a **Quill Spray** along his facing, at most once per 0.3 s (five in a stance at most). Ground strikes pass. He cannot attack or cast; C drops the stance. cd 9.5 s |
| Shift + Q | **Barbed Bristle** (EX Bristle) | Bristle stance, long answer | 25 energy. The same stance, but each answer is one **Long Quill** along his facing (11 m, 14 dmg, knockback 3 m, slam: stun 1 s, leaves a quill), at most once per 0.6 s. The answer reaches a ranged attacker, which the spray's 7 m never did |
| E | **Quill Rain** | Delayed ground AoE that falls | Wind-up 0.35 s (move ×0.5): **he turns his back** and a sheaf of quills rises from it. They come down 0.9 s later on a circle of r 2.2 m **up to 6.5 m away** (short of a kiter's range, as his kit's named weakness requires): **12 dmg + root 1 s + a quill**. cd 8 s (9 s before the batch of 1 December 2026). Not animated in flight: the launch from his back, the circle, and new quills falling on it |
| R | Hoglet | Companion command | See §2.1 |
| X | Quillburst | Projectile **ring of 16** | 100 energy, wind-up 1 s (move ×0.2: he curls into a ball that spins faster and faster while the quills stand out of it; when they fly they are gone from him, and his coat grows back over 3 s, a look only), then 16 long quills 22.5° apart, 24 m/s, range 10 m, hitbox r 0.3 m: 24 dmg + knockback 4.5 m, and a quill that a slam drives in. One quill a target, thrown straight away from him. Within about 5 m no gap between two quills is wide enough to stand in; further out it can be dodged. With the Hoglet curled up somewhere, it fires its ring of 8 at the same moment |

**Quills in the enemy** (`barbs`, status `quills`). Every hit of his leaves a quill stuck in the enemy, a whole spray one: Quill Spray, the Bristle answer, Long Quill, Tumble, the Hoglet's ball and ring, Quillburst. Up to **5**, each hit refreshing them to **4 s**. The next slam he causes drives them all in: per quill **+3 slam damage and +0.06 s of stun** (five: +15, +0.3 s). A Long Quill into a wall after a few sprays hits for 14 + 10 + 15 and nails for 1.3 s. They are spent on the slam, and only his own count (another champion's slam does not spend them, and his first hit replaces anyone else's).

Changed from the first draft (a marksman: a ricochet shot, a charged Longshot, a Recoil, a reflecting Quill Coat, a Spike Trap, the Owl, a piercing Impaler). Nothing in that kit but the Coat had to do with being covered in quills, and a sniper wants nobody near him while a porcupine wants to be touched. The kinds it used were removed from the sim later (§2 "Ability archetypes"). Back Drop, a backward leap that threw (E), was cut with the seventh slot.

Art, as it stands. The portrait, the select tile and the animated model were made for the marksman and are kept: the same porcupine, and his clips are mapped to the new abilities by what the body does (`characters.ts`): the quick throw for Quill Spray, the coiled throw for Long Quill, the guard pose held through Bristle and through Tumble (the view turns the back to the aim, and turns the body over in the roll), the coil held through Quillburst's wind-up and let go. His shots are **drawn as quills** (`visual.shape: "quill"`: a long venom tip, a dark band and a short bone root, turned to the way it flies, with no halo and only a wisp of a trail), not as glowing balls. Drawn icons: Quill Spray, Long Quill and Tumble use icons of the first set (`spray`, `needle`, `tumble`), the ultimate keeps the great spike (`impaler`); Bristle and the Hoglet have line icons, and the Hoglet a placeholder model, until theirs are made. Not made yet: clips of his own for the roll and the bristle (a curl, a turn-about), the trap on the portrait's belt.

Decisions behind the numbers:

- **The stance has a side, and the side has to be earned.** With the cursor on the enemy the guarded arc is always toward them, so he turns at 100°/s while it lasts: a Blink behind him or a Side Scuttle through him gets at his belly, and so does a second enemy in 2v2.
- **The answer is the whole Quill Spray**, so not hitting the quills is the counter-play: a Whirlwind into them is answered five times (100 dmg if every quill lands) for 17 dealt.
- **The stance needs 0.3 s**, unlike every other Q: it is put up before a trade, not on reflex against a Fire Bolt.
- **Tumble's spin is not a wind-up.** A wind-up that guards and costs nothing when cancelled would be free damage reduction every second.
- **One quill of a ring a target**: point-blank three of them touch the same champion; without the rule the ultimate would hit three times there.

Combos the kit is built around:

- **Nail and roll**: Long Quill into a wall (stun 1 s) → Tumble at once: the spin and the roll take 1 s, and he arrives as the stun ends, into an enemy still against the wall (a second slam) → Quill Spray point-blank. Needs a wall and both cooldowns; the one to watch in playtests.
- **A wall of his own**: Hoglet behind the enemy → Long Quill, Tumble or Quillburst into it (slam + 15).
- **Come and hit me**: Bristle as a melee champion commits to a swing: half of it, and a full spray back for every swing that follows.
- **Pin cushion**: sprays point-blank (a quill each) → Long Quill into the wall behind them: the slam drives them all in.
- **Bowling**: Hoglet down → Tumble into it: the ball goes ahead into the enemy, the roll follows into the same enemy.
- **Two centres**: Hoglet behind the enemy → Quillburst: thrown at the Hoglet by his ring, or caught by its ring on the way.
- **Everyone out**: Quillburst when they are slowed, stunned or point-blank, with a wall or the Hoglet behind them.

### Tally — Clockwork sheriff, ranged

HP 180. A wind-up automaton in the shape of a woman, built around the drum of a revolver: a wide patina hat, a brass body, six chambers round her waist that are lit while they hold a round, a key turning in her back. One sentence: **counts to six: from afar she has the rifle, up close she blasts the enemy into the wall behind them and is thrown the other way, a rifle shot's length from a stunned target.** The references are Battlerite's Jade (the rhythm of a burst and a reload, the long wind-up of a rifle everyone sees, an explosion to leave by) and the gunslingers of other games: a roll or a dash that reloads (Overwatch's Cassidy, League's Graves), a drum emptied at once, a charge that is set and then shot or kicked off.

Since November 2026, a first draft, changed once after the owner's first playtest; no bot batch yet (§8).

She is the roster's third ranged champion, built so as not to be its third kiter: the first batch on the six-button kits showed melee champions unable to reach ranged ones (§8). So her revolver is the shortest ranged basic attack (9 m against Lune's 11 and Pyra's 13), **her bullets do not slow** (the one basic attack without a snare: six in a row would never let go), and after six shots she cannot shoot for 0.8 s, which everyone can see. Her defence has a stated hole too: it frees her and makes her fast, and it stops nothing that reaches her. No stun of her own, no shield, no damage reduction.

**The drum is what the kit is played on.** Six rounds are counted by both players (pips over her health bar, in the slot and on her body), and four of her buttons pull on them in different directions: the Six-Shooter hits harder with every round, so it wants the drum shot down to its last, hot ones; the Fanfire is wider the more rounds are left; the Overwind lasts longer the more rounds it is fed; the Kickback gives all six back, and gives them back cold. Six flat bullets of 6 damage were tried first: the owner's note was that a count of rounds nobody has a reason to read is not worth its place on the screen.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Six-Shooter | Projectile from a drum that runs hotter | Wind-up 0.08 s (move ×0.7), 30 m/s, range 9 m, hitbox r 0.2 m, **no snare**, cd 0.1 s (a shot every 0.18 s: the drum is out in a second). **A drum of 6, each round harder than the last: 3, 4, 5, 6, 8, 10 dmg** (36 a drum: 33 dmg/s while it lasts, 19 over a whole cycle; Pyra's bolt is 18). The sixth shot puts her under `reload` for **0.8 s** (no basic attack; abilities work); 1 s without a shot tops the drum up without it. **A full drum starts cold**, whatever filled it. The two hot rounds' pips are white-hot while they are in the drum. Knocks her Ticker on, 1.5 m a bullet. Drawn as a bullet: a bright point and a short tracer (`visual.shape: "bullet"`), not a ball of light |
| Shift + LMB | **Fanfire** (EX Six-Shooter) | Fan of what is left, a blast that shoves | 25 energy. Wind-up 0.25 s (move ×0.5), then **every round left in the drum at once**, 6° apart, range 9 m; the drum is empty and reloads. It is one blast, one hit a target: **8 dmg + knockback 4.5 m within 2 m of her, falling evenly to 1.5 m at 9 m**. The more rounds were left, the wider it is (six: 30°). Does not start on an empty drum |
| RMB | Longshot | Heavy projectile, pierces | **Wind-up 0.8 s** (move ×0.3), 30 m/s, range **17 m**, hitbox r 0.25 m, **28 dmg**, no shove, no status, cd 6 s. **It goes through up to 2** enemies, crates or wood barriers, losing 7 dmg on each (28, 21, 14); concrete, stone and raised walls stop it. **Sets her Ticker off** on the way |
| Space | Kickback | Recoil | **Wind-up 0.2 s** (move ×0.6), the cone and her way back drawn on the ground. Cone 3.5 m, ±35°: 8 dmg + **knockback 3 m**; shoves crates. She is thrown **5 m** back the other way in 0.25 s (it stops at anything solid). **The drum is full again**, and a Ticker in the cone is kicked on (§2.1). cd 7 s |
| Q | Overwind | Buff, paid with the drum | Instant. **Every round left in the drum is fed to her spring**: whatever slows or holds her is thrown off (a cleanse: control and debuffs), and she has `haste` 35% for **0.4 s a round** (2.4 s on a full drum, 0.4 s on the last round). The drum is empty and reloads (0.8 s), so she shoots again while she is still running. Does not start on an empty drum. cd 9.5 s |
| E | **Wire Net** | Projectile, roots | Wind-up 0.15 s (move ×0.6), 26 m/s, range 9 m, hitbox r 0.35 m: 4 dmg + **root 1 s** on the first enemy hit (a companion too). cd 9 s. Holds a melee champion where the Kickback reaches; a netted enemy cannot walk away from a Ticker thrown under them, a combo paid with the net's cooldown and a quarter of the bar |
| R | Ticker | Companion command | See §2.1 |
| X | Drumfire | Projectile volley | 100 energy, wind-up 0.4 s (move ×0.3, also while the volley is out), then **4 heavy slugs 0.35 s apart**, each aimed at the cursor as it is then: 26 m/s, range 15 m, hitbox r 0.3 m. The first three: 12 dmg + fading slow 40% over 1 s. **The last: 16 dmg + knockback 4 m.** 52 dmg if all four land. A stun or a shove cuts the volley short. A slug knocks her Ticker on 2.5 m |

Decisions behind the numbers:

- **The reload is a status, not a hidden timer.** RELOAD stands over her health bar with its countdown, her LMB slot is struck through, and bots read it from the same table as any other block. Counting to six is something both players do.
- **The Kickback is three things at once** (her shove, her escape, her reload), and that is the choice the kit is about: spent on a second drum, there is no way out for seven seconds; kept for the way out, the reload is hers to sit through.
- **Two cones that shove, with different jobs.** The Kickback is free, reaches 3.5 m and takes her away. The Fanfire costs a quarter of the bar and the drum, reaches 9 m, throws hardest at the muzzle and leaves her where she stands: it is for the wall that is a little too far for the Kickback, or for the enemy she does not want to leave. It dealt the whole drum's damage point-blank at first (42 in one blow); the owner asked for a shove instead of a burst.
- **Longshot does not shove and does not slow.** It is damage that has to be bought with a setup: a slam's stun (1 s against a 0.8 s wind-up), a mine about to go off, an enemy slowed by a Drumfire. What it has instead is reach through things: a crate, a wood barrier or a companion in front of the enemy is not cover from it, and two enemies in a line are both hit.
- **Drumfire's first three slugs slow, the fourth throws.** With a shove on all four, an enemy next to a wall was slammed four times in a second (about 88 dmg and a stun for its whole length); one slam at the end is an ultimate, four are a button nobody stands near a wall for.
- **The mine hurts enemies only.** A blast that threw her as well would stun her against her own wall every time she used it as a way out.
- **The Overwind is paid in rounds, not in time.** A cleanse and a sprint for nothing would be the best Q in the roster; hers costs whatever is in the drum, and is worth the most exactly when the drum is worth the least (full and cold). Pressed on the last round it is a cleanse and a blink of speed; that is allowed, and it gives the hot round up. It replaced the Wing Shot (a shot that disarmed for 1.5 s), which the owner found the least interesting button of the kit: it did nothing with what she is.
- **The heat is in the data, not in a rule**: `magazine.damage` is six numbers. Their sum is what six flat bullets dealt, so the drum's damage did not move; what moved is when it lands.

Combos the kit is built around:

- **Wall, then rifle**: an enemy on top of her with a wall behind them → Kickback (slam, stun 1 s) → she is 9 m away with a full drum → Longshot lands before the stun ends: 8 + 10 + 28.
- **Two drums**: six bullets → Kickback → six more: 72 dmg in two and a half seconds, and no way out for seven.
- **Shoot the can**: Ticker thrown short → a drum at it: each bullet knocks it a step toward the enemy, and it wakes among them.
- **Kick the can**: Ticker a step in front of her → Kickback at the enemy: the mine flies 6 m into them and goes off, she flies 5 m the other way.
- **Remote fuse**: Ticker beside an enemy who will not walk into it → Longshot through the mine: it goes off at once, and the shot goes on into them.
- **The far wall**: an enemy 3 or 4 m from a wall and out of the Kickback's reach → Fanfire: the shove still reaches the wall, and she has not moved.
- **Cold run**: slowed or pinned with a fresh drum → Overwind: free, fast for 2.4 s, and shooting again in 0.8 s.
- **Hot or fast**: four rounds out and an enemy closing in: the two rounds left are 18 damage, or 0.8 s of speed and a cleanse. Not both.
- **All the way round**: Overwind (the drum gone) → Kickback (the drum back, the enemy thrown, she 5 m further): the longest way out she has, and both buttons spent.
- **To the wall**: Drumfire's three slows hold the enemy in the fourth's path; with a wall within 4 m behind them it is a slam, and a Longshot lands on the stun.

How she is beaten: come in on the seventh count with her Kickback spent; do not stand with a wall a few meters behind you while she can reach you; shoot the Ticker while it lies, or walk away from it and keep walking; outrange the revolver (Pyra and Lune do, and all she has in answer is a rifle with a 0.8 s wind-up); a root or a ground keeps her from recoiling, and a silence from overwinding; her drum just after a reload is the weakest it gets.

Art, as it stands. **Her design is her portrait** (`assets/art/portraits/tally.webp`, with its select tile; drawn by the recipe of `assets/art/README.md`, the owner's pick of two): a brass automaton in the shape of a glamorous woman, a seam down her jaw and a rivet for a beauty mark, pale-gold eyes, long hair of coiled brass wire; a patina bodice and trousers, **the drum of a revolver as her corset** with its chambers lit, ball-jointed shoulders, a butterfly winding key between the shoulder blades; a wide patina hat with a brass band and a star, a canvas duster slipping off her shoulders, a long brass revolver in her raised hand and a rifle behind her. The placeholder model built in code follows it (`buildTally` in `render/Units.ts`: the hat, the hair, the drum at her waist with its six lights, the key that turns faster while she reloads), and the Ticker is a placeholder too (a brass shell on four legs whose fuse light blinks faster as it runs down). Line icons and an emblem (`ui/icons.ts`). **Her animated model** (`assets/characters/tally.glb`, ADR 0008) is made from a full-body A-pose redraw of the portrait (`art-source/characters/tally/reference.png`: the portrait stops at the thighs, with the arms against the body; redrawn a second time with the head level, the face clear of the brim and the hair gathered behind the shoulders, the first redraw kept as `reference_v1.png`), generated with Meshy's smart topology at about 21,000 triangles and a 4096 px texture shipped at 2048 (the face is a small part of the atlas): the revolver hangs from her right hand and rides it rigid. Her idle lifts the library's bowed head to face ahead, and the rifle hold lifts it a little off the sights, so the face reads under the brim. The portrait's lever-action rifle is a prop of its own (`art-source/characters/tally/rifle/reference.png`, redrawn from the portrait, image-to-3D, decimated to 1,500 triangles with a 512 px texture) added by `anim_import.py`'s `carry`: slung across her back under the hair, muzzle up past her left shoulder, in every clip but the rifle's; in the Longshot and Drumfire clips it is shouldered instead and the revolver is put away (helper bones whose scale the clips key to 0 or 1). Clips (`anim_import.py`, mapped in `render/characters.ts`): a gunslinger's ready stance, hands out by the hips (idle); the draw's aim, the arm held out and thrown up by each shot (Six-Shooter); the draw from the hip and the hammer fanned in a rattle of kicks (Fanfire); the rifle shouldered at eye level in a bladed stance, reached over the wind-up, and a snap back for every shot (Longshot, each Drumfire slug); the revolver held out for the blast, then reeling back from it, facing ahead (Kickback); fists pumped down, head up (Overwind); a wide overhand fling (Ticker). Spine effects (`assets/vfx/tally_fx`, powder-hot cores, a brass flicker, patina glow and smoke) for the Six-Shooter's muzzle flash, the Fanfire's fanned blast and the strike of any of her revolver's bullets, (`assets/vfx/tally_skills_fx`) for the Kickback's blast, the Overwind and the Ticker going off, (`assets/vfx/tally_rifle_fx`) for the rifle's glint through a wind-up and the Longshot's shot, wake and strike, and (`assets/vfx/tally_drumfire_fx`) for the Drumfire: each slug's shot with a spent casing, its brass trail, the strike of the three that pin and the heavier one of the fourth. No painted icons or sounds of her own yet (she borrows other champions' sounds). Palette: [`ART_STYLE.md`](ART_STYLE.md) §3.

### Hush — Moth of the lantern, support

**A first draft in the game since 30 November 2026** (`packages/content/src/champions/hush.ts`, `packages/sim/src/hush.test.ts`): the eighth champion, the starting values below, a placeholder model and line icons; no playtest and no bot batch yet (§8). HP 180. One sentence: **puts to sleep whoever presses, and keeps her ally on their feet.**

Why this kit. Two holes in the roster that a seventh fighter would not fill:

- **Nobody heals.** The heal cap ("Resources" in §2) was put in so that the first heal would be written against it, and `regen` has no user. The main mode is 2v2, and the one thing any kit does for its ally is Tally's Overwind.
- **Eight statuses have no user**: `sleep`, `fear`, `disarm`, `ground`, `blind`, `weaken`, `doom`, `regen`. One kit cannot take all eight without breaking the design guide (one hard defence, hard control only on telegraphed buttons, no two buttons with one job). Hush takes the four that belong together, a support's: `sleep`, `regen`, `weaken`, `blind`. The other four (`fear`, `doom`, `disarm`, `ground`) are left for a hexer, the ninth (a candle witch, working name Wick: `fear` walks an enemy into a hazard, a `doom` burns down over the head and Tally's purge answers it).

No new status, and only one new ability kind (the companion's command). Everything else is data on kinds that exist, plus the few hooks listed under "What has to be built".

**The light is what the kit is played on.** The Lantern Moth hangs where she sends it and heals whoever stands in its light; her dust feeds it (the owner's idea): every Mothdust that passes through the lantern makes its light stronger and patches it up. So her basic attack is two things at once, a poke at the enemy and fuel for the light, and where she stands decides which: in line with the lantern and the enemy, it is both. In a duel the lantern is her only heal; in 2v2 her dust also heals the ally it flies through.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Mothdust | Projectile that passes through friends | Wind-up 0.25 s (move ×0.7), 18 m/s, range 11 m, hitbox r 0.3 m, **7 dmg** + fading snare 20% over 0.5 s, cd 0.3 s (a shot every 0.55 s: 12.7 dmg/s, the lowest in the roster; Lune's is 16.7). **Through her ally**: the ally gets `regen` 4/s for 1.5 s (6 health) and the dust flies on to whoever is behind. **Through the Lantern Moth**: the light grows by 1 health a second (up to 4 times: 3/s → 7/s) and the lantern gets 5 HP back; the dust flies on. Neither stops it, so one shot can do all three |
| Shift + LMB | **Swarm** (EX Mothdust) | Fan | 25 energy. Wind-up 0.3 s (move ×0.5), **5 dusts at once, 8° apart**, each a Mothdust (7 dmg + snare; a shotgun: what lands is the damage). An ally the fan passes through gets `regen` 6/s for 2 s, once (regen does not add up: "most" keeps the bigger one, so five small ones would be one). Every dust that passes through the lantern feeds it: a fan through it is a full light at once |
| RMB | Lullaby | Delayed ground AoE | Wind-up 0.25 s, max range 10 m, r 2.4 m, **delay 0.9 s** (the circle fills, the ring closes), then **0 dmg + `sleep` 1.8 s** on enemies inside, companions included. cd 8 s. The roster's longest control, and the easiest to break: **any damage wakes**, a burn's tick or her ally's stray bolt as much as a blow. It is time to walk round the sleeper until a wall is behind them, not a free hit |
| Space | Flit | Blink | Max 7 m, cd 7 s. **Where she was, a puff of dust**, r 2.5 m: enemies inside are `blind` for 2 s (they see no further than 4 m). The chaser who was on top of her loses her in the fog, unless the ally or a companion keeps an eye on her |
| Q | Wingbeat | Cone that shoves | **Wind-up 0.15 s** (move ×0.5), range 4 m, ±50°: 4 dmg + **knockback 3.5 m** + `weaken` 35% for 2.5 s (their direct hits take a third less off). Shoves crates. **Blows the Lantern Moth** 5 m along the aim if it hangs inside the cone. cd 9 s. Her one shove and her one hard defence: the answer to a dive is to throw the diver off and take the teeth out of what they do next |
| E | **Eyespots** | Projectile, fear | Wind-up 0.3 s (move ×0.7), 20 m/s, range 9 m, hitbox r 0.35 m, **through her ally**: 3 dmg + **fear 1.1 s** (walks away from her). cd 10 s. Her peel: a threat sent away from her or her ally, or into a Lullaby dropped ahead of it |
| R | Lantern Moth | Companion command | See below |
| X | Vigil | Channel | 100 energy. **2.5 s**, move ×0.4, r 5 m, a tick every 0.5 s; **can be stopped** (a stun, a silence, a shove ends it: it is not unstoppable). Allies inside, herself included, get `regen` 10/s while they stay in (25 health over the channel); enemies inside are slowed 30%. Every tick feeds the Lantern Moth if it is in the circle (five ticks: a full light) |

**Lantern Moth** (companion, flies). HP 40. Flies to a point (max 10 m) over anything and **hangs there for 6 s**. Its light, r 3.5 m: Hush and her ally inside get `regen` at the light's strength, **3/s**, put on again every 0.5 s for 0.75 s (step out of the light and it is over in a moment). **Fed by her dust**: each Mothdust through it +1/s, up to 7/s, and +5 HP up to its 40. No attack. Blocks enemy projectiles, like every companion, so it is also something to stand behind. cd 14 s. 6 s at 3/s is 18 health; fed to full in the first second, about 40, as much as the heal cap lets through anyway.

The lantern is the one companion that heals and the one that is healed: "a companion has no heals" ("Resources" in §2) gets an exception, and only for its own HP, from her dust.

Decisions behind the numbers:

- **The heal cap does the balancing.** A heal brings a champion back to at most the lowest health it has had this round plus 40. So Hush can wipe off a scratch whole and never a beating: she buys time for her ally, not a second bar, and a long round still ends. Everything she heals in a round is worth less than it looks on the sheet, and what she is for is the exchange in which her ally would have lost 30 health and loses none.
- **The healable part will have to be seen.** The heal cap is not drawn yet (a striped end was taken out because no kit healed); with Hush in the game, the part of the bar a heal can still bring back needs a quiet tint of its own, or her ally does not know whether standing in the light is worth it.
- **Sleep is on a telegraphed button only.** 0.9 s of a filling circle at 10 m: whoever watches the ground walks out. It lasts 1.8 s and breaks on any damage, so its strength depends on the ally's discipline: a Pyra next to her wakes the sleeper with a burn tick. That is the 2v2 decision the kit brings: hit the sleeper now, or set up the shove that comes after.
- **Weaken, not a shield, on the defence.** A shield on top of the regen would be a second heal; a cut to what the enemy's next hits do is an answer to the burst that follows a dive, and it reads over the enemy (WEAK), not over her.
- **Low damage, on purpose.** 12.7 dmg/s and a 4-damage shove: her kills are made by her ally, or by a slam after a sleep. In a duel her pressure is the lantern: an enemy who does not kill it fights against 40 health more.
- **Her shove is short** (4 m), so a melee champion who gets past Wingbeat has her against a wall.

Combos the kit is built around:

- **Lullaby, then the wall**: the sleeper cannot move; walk round until a wall is behind them, Wingbeat: slam, stun 1 s, and weaken. 1.8 s of sleep is the time to walk about 5 m.
- **Shoot through the friend**: her ally in front of her, fighting: every Mothdust heals them and hits the enemy behind.
- **Feed the light**: Lantern Moth next to her, four Mothdust through it: 7/s for what is left of the 6 s, while the same shots fly on at the enemy.
- **Send the light**: her ally retreats past her; Wingbeat with the lantern in the cone blows it 5 m after them (and throws the chaser).
- **Flit and vanish**: a melee champion on her: Flit 7 m, the puff blinds them to 4 m, and she is in the fog.
- **Vigil on the lantern**: the five ticks feed it to full; when the channel ends, the light keeps healing at 7/s.

How she is beaten: **kill the lantern** (40 HP, and its killer gets 20 energy); walk out of the filling circle; bait Wingbeat (her only shove and her only defence), then dive; silence or stun her Vigil; pin her against a wall: she is light and her shove is short; out-damage the heal cap: a beating cannot be healed off.

What the kit added to the sim (data on kinds that exist, and these hooks):

- `throughAlly` on a projectile ability: statuses it puts on an allied champion it passes through (never its caster), once a shot or once a volley for a fan that shares its targets; it flies on. Without it a shot ignores allies, as before.
- `throughCompanion: { kind: "feed" }`: the shot feeds its owner's lantern and flies on; every shot of a fan feeds it on its own.
- The companion command `lantern` (`companions.ts`): flies to a point, hangs there (mode `lantern`), and every `interval` puts `regen` at its light's strength (`CompanionUnit.light`) on allied champions in reach, for `linger` (a little longer than the interval, so standing in it heals without a gap). Its light starts at the base when it is summoned and is kept when it is commanded again while out.
- A blink's `departure`: statuses on the enemies where the caster was. **Not a hit**: no damage, nothing to counter, and it does not give her away to the fog.
- **A hit that deals 0 damage is a touch, not a blow** (`hurt` in `combat.ts`): Lullaby's circle and Vigil's slowing tick put their statuses on, and nothing else happens: they wake no sleeper, break no veil, give nobody away and are not turned by a parry. Without that, Vigil woke whoever Lullaby had put to sleep, and a parry turned a harmless slow. A ground strike is no longer turned by a parry either, as this section always said ("no stance turns it").
- A cone's `blowsCompanion`: a hanging lantern in the cone flies that many meters on along the aim and hangs there for the time it had left.
- A channel's `allyTick` and `feedsCompanion`: what each tick puts on allies inside, the caster included, and a tick that feeds the lantern.
- Bot rules: the lantern goes between the bot and an ally within 7 m, or 1.5 m behind the bot; the basic attack feeds a lantern with room to grow while the enemy is out of reach; Vigil when someone inside could take back 20 health (the heal cap); Swarm from 5 m. **Every bot leaves a sleeping enemy asleep**: no blow (basic attack, abilities, EX versions, the ranged peel, a recoil, a hook) and no companion bite, mine or roll at a sleeper until it has 0.3 s left, except a shove into something solid (`bot.ts`, `WAKE_SLACK`). Bots do not aim through their ally on purpose yet: it happens when the line is there.
- Not built yet: the healable part of the health bar (above); the light's strength is shown only by the lantern's glow and its circle on the ground.

Art. **Design B, the owner's pick of two** (30 November 2026; both concepts are in `art-source/characters/hush/`): not human at all, a big fluffy night moth upright, a round body of fur and an enormous ruff, a small head with glossy black eyes, two great feathered antennae, four thin arms (two hold the lantern to the chest, one hushes), wings spread like a cape with foxfire eye-spots. The one not taken, A, was a moth-folk woman with her wings folded as a hooded cloak. Her portrait and select tile are the B concept and a tile drawn from it (`assets/art/portraits/hush.webp`, `assets/art/tiles/hush.webp`); the Lantern Moth's icon is the B concept's companion, a fat moth whose belly is the lantern. The placeholder model follows the portrait (`buildHush` in `render/Units.ts`): the fur ball, the ruff, the antennae, the two pairs of wings with their eye-spots, the lantern at the chest; the Lantern Moth's glow and its circle on the ground grow with its light. **The Lantern Moth's animated model** (`assets/characters/lanternMoth.glb`, ADR 0008) is made from a reference drawn from straight above, like a pinned specimen (`art-source/characters/lanternMoth/reference.png`: a round fluffy moth, the four wings spread flat with a foxfire eye-spot on each forewing, the face turned up at the camera, the glowing abdomen its lantern), so the game camera sees its wings whole; Meshy's relief is turned to lie flat and rigged by `tools/blender/lantern_moth_rig.py` (a belly pushed out under the dome, the wings thinned; the foxfire parts become an emissive map, brighter the stronger its light). Clips: a quick small flutter (idle, walk and run, leant into the flight), `hang` (tipped up, the abdomen hanging under it, while it holds its light) and hit. Line icons for the six buttons (`ui/icons.ts`) until they are drawn; no animated model, Spine effects, sounds or voice of her own yet. Palette: [`ART_STYLE.md`](ART_STYLE.md) §3. **Watch on screen**: the wings spread wider than her 0.7 m body from above, so they may hide telegraphs under her; and her foxfire next to Cairn's moss.

### Feint — Magpie trickster, skirmisher

**A first draft in the game since 2 December 2026** (`packages/content/src/champions/feint.ts`, `packages/sim/src/feint.test.ts`): the starting values below, a placeholder model, line icons and an emblem; no playtest and no bot batch yet. HP 185. One sentence: **there are two of him, and you only learn which is real when one of them hits you.** The kit is played on his Double: built on the fog of war (§2.5) and on "every fighter is two". How a double is held in the sim, and who knows which is real: [ADR 0031](adr/0031-doubles-are-units.md).

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Quick Feather | Projectile, repeated | Wind-up 0.22 s (move ×0.7), 22 m/s, range 9 m, hitbox r 0.25 m, 9 dmg + fading snare 25% over 0.5 s, cd 0.33 s (16.4 dmg/s alone). **The Double throws the same one** from where it stands, at his cursor, for 4.5 dmg and the same snare |
| RMB | Pincer | Shove shot, repeated | Wind-up 0.4 s (move ×0.5), 20 m/s, range 10 m, hitbox r 0.4 m: 12 dmg + **knockback 3 m along its flight** (slam as any shove). **The Double's copy (6 dmg) shoves along its own flight**, so a Double behind the enemy throws them toward him. One shove a target a press: the first feather to arrive shoves, the other only hits. cd 7 s |
| Space | Switch | Trade places | Wind-up 0.15 s (move ×0.8). **Double out: he and it trade places at once.** None: a blink of up to 5 m that leaves a **still image** of him where he was for 1 s (it pops on any hit and does not shoot). cd 6.5 s |
| Q | Fake Out | Stance nobody sees | Instant, 0.8 s, move ×0.8. **The next direct hit pops "him"**: no damage, no status, no shove. Double out: he was the Double: he stands where it stood, and it pops where the hit was (it is spent). None: he is `veil`ed 1.5 s (unseen unless an enemy eye is within 2.5 m, as Gochu's steam) and steps 3 m toward his aim. Ground strikes, burns, zones and slams are not turned, as with Counter. cd 10 s |
| Shift + Q | **Double Bluff** (EX Fake Out) | The same, with a cloud | 25 energy. The one that pops leaves a cloud of feathers, r 3 m: enemies in it are `blind` 2 s (they see 4 m) |
| E | Lure | Projectile, `lure` | Wind-up 0.3 s (move ×0.7), 20 m/s, range 9 m, hitbox r 0.35 m: 4 dmg + **`lure` 1.1 s**: the victim walks toward the Double (toward Feint when none is out) and can do nothing else. cd 10 s. Budget: rule 1, at the top of it, as Eyespots' fear |
| R | Double | Companion command | 25 energy, cd 12 s. See §2.1 |
| X | Hall of Mirrors | Five of him on a ring | 100 energy. Wind-up 0.5 s (move ×0.5). A ring of r 5 m round the point where the cursor was at the press (up to 9 m): **five places, evenly; he is moved to the one nearest his cursor when the wind-up ends, the other four are copies** for 4 s (each pops on a hit and repeats his LMB and RMB at 25% damage, shoves in full, one shove a target a press). A place inside something solid is skipped. While it stands, Switch is back after 1 s and trades with the copy nearest the cursor |

**What the other team sees** is the point of the kit, and the part that is only half built. A double is a unit of the sim (a companion); the client draws it, for the other team, with Feint's own model, team ring, name and health bar (his health, his shield, his status tag, the bar and the glow of whatever he winds up, the arm swing of whatever he fires), and for his own team see-through, as a veiled ally. A popped double shows "pop" and feathers, never a number. His Fake Out and his Switch are not presented to the other team at all (no stance bubble, no flash, no sound). Bots pick between him and the doubles they see by lot, and draw again when a double appears or is gone; a harder bot is no wiser. A Hound, a Ticker and a sentry take a double for a champion.

**What still gives a double away** (to be closed, or decided to be fair, before this is more than a draft):

- **Online, the host sends the truth to the guest** (the state holds which unit is a companion): the same prototype limitation as the fog. A modified client reads it.
- **The Double is the one that runs off**: it steps out 1.5 m beside him and runs to its point while he stands (unless he walks too). The command's ring and "Double!" over his head at that moment mark him as well.
- **A wind-up it does not repeat is drawn from him alone**: the Lure's line starts at the real one (a line from a double that will not shoot would be a telegraph that lies). His Switch's 0.15 s shows the glow on all of them, then nothing.
- **Bodies**: champions push each other apart, a double does not: an enemy walks through it. A double stands still; it does not strafe, dodge or walk when he does.
- **Sound** comes from where he stands (his shots', his steps'); a double is silent but for its pop.
- **Things on him the copy does not get**: floating damage numbers and heals appear over the real one only (by then one of them has been hit, which is the kit's sentence); a burn's flames are mirrored, a shield's shell of a code effect would not be.
- **The kill cam and the round's end** lift the fog and show the state as it is. The frame at the side of the screen shows one Feint, as it should.
- **Ground strikes and blasts pop every double they reach** and pass his Fake Out: the kit's counter, by design.

Decided for the draft:

- **A popped double pays nothing**: no +20 energy for its killer and no energy for the hit (the lead's recommendation): otherwise every Double is a quarter of a bar handed to the enemy. No 15 s wait either: the command's own 12 s is the price.
- **A double is not a champion for the rules**: it does not hold or contest the dais, takes no shard, is not healed, does not count for the round's end.
- **It is an eye of his team**, like any companion (§2.5), and blocks enemy shots (by popping).
- **Fake Out with several doubles out** (the Hall): he becomes the Double if it is out, else the copy nearest his cursor.
- **Lure with only copies out** (no Double): the victim walks toward him.

What was simplified against the brief, and what is left out:

- Nothing of the brief's kit was cut. The Hall of Mirrors' "point" is the cursor at the press and "his cursor" is the cursor when the wind-up ends: with one cursor for both there would be nothing to choose between five places at the same distance.
- **Edge-of-screen arrow**: points at the nearest enemy champion or double. **Damage numbers**: none on a double. **Kill cam**: not treated (above).
- The Double does not act like him between shots (it stands; see "bodies").
- Bots: the Double is sent to the enemy's side, Switch is an escape (as a blink), Fake Out is raised as a counter is (its EX with the attacker close enough to stand in the cloud), the Hall is cast round the enemy with a place drawn by lot. A bot does not yet place the Double behind the enemy for the Pincer, lure into a wall or a hazard, or Switch to dodge a shot at the last moment.

Open questions: is a second line of fire at 50% for a quarter of the bar too much damage (LMB 16.4 → 24.5 dmg/s while both land) or the right price for a body that pops on a touch? Should a double be solid to enemy bodies, so that walking into it does not test it? Should the copy draw a fake line for the Lure (a bluff, or a lie the readability rules forbid)? Does the Hall lose too many places on a cluttered arena (a crate or a barrier under a place skips it; pushing the copy out beside it would be kinder)? Is 1.1 s of `lure` toward a Double he can stand behind a wall too strong with Pincer waiting (it is his only hard control, on a 10 s cooldown)? The palette (white and blue-black) and the `lure` tag's colour are placeholders: not approved, [`ART_STYLE.md`](ART_STYLE.md) untouched.

### Gulp — Toad swallower, support

**A first draft in the game since 2 December 2026** (`packages/content/src/champions/gulp.ts`, `packages/sim/src/mouth.ts`, `packages/sim/src/gulp.test.ts`): starting values from the approved mock-up, a placeholder model built in code, line icons, no portrait, no effects of its own, reused sounds, no voice; **no playtest and no bot batch yet**. HP 205, signature colour `#4d7dff` (a placeholder, not approved). One sentence: **swallows what comes at his friend (a shot, a crate, the friend himself) and decides where it comes out.**

The kit is played on his **mouth** ("A mouth, and being inside" in §2): one thing at a time, shown to everyone.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Spitball | Projectile | Wind-up 0.3 s (move ×0.65), 18 m/s, 10 m, r 0.3, **9 dmg** + fading slow 25% over 0.6 s, cd 0.35 s (13.8 dmg/s) |
| LMB, mouth full | **Spit Out** | `spit` | Wind-up 0.5 s (move ×0.65), along the aim, cd 0.35 s. A shot flies on as his (several: a fan 10° apart); a crate at 14 m/s; an ally 5 m in 0.4 s, a landing without a blow, `shield` 15 for 2 s; the Tadpole as a shot (§2.1) |
| RMB | **Tongue** | Projectile with `tongue` | Wind-up 0.3 s (move ×0.6), to the cursor, max 9 m, 26 m/s, r 0.4. First enemy on the way: 10 dmg + **dragged 3 m toward him**, never past him. A crate or his Tadpole it reaches, or the ally within 1.2 m of its tip: swallowed. cd 6.5 s |
| Space | Belly Flop | Leap that throws | Up to 7 m in 0.55 s, landing r 2.4 m: 10 dmg + knockback 3 m away from where he lands (slam). Leaps with a full mouth. cd 8 s. His one shove and his one escape |
| Q | **Open Wide** | `maw` | 0.8 s, move ×0.7, an arc of ±60° toward the aim, **reach 2 m**. The first enemy shot into it is swallowed (held, to spit back), which ends the stance; a direct blow that is not a shot, from inside the arc, is negated and its dealer `root`ed 0.8 s. cd 9.5 s |
| Shift + Q | **Wide Open** (EX) | `maw`, `every` | 25 energy. 1.2 s, and every shot into the arc is swallowed; all spat back at once as a fan |
| E | **Bog** | Delayed ground AoE that leaves a zone (data only) | Wind-up 0.3 s (move ×0.6), up to 8 m, r 3 m, opens 0.5 s after the cast, lasts 3.5 s: enemies in it get `slow` 30% and `ground`, put on every 0.5 s for 0.75 s. 0 damage. cd 10 s. The first user of `ground` |
| R | Tadpole | Companion command `ride` | 25 energy, cd 13 s. §2.1 |
| X | **Big Gulp** | `gulp` | 100 energy. Wind-up 0.5 s (move ×0.5), a cone 4 m, ±45°: every champion in it is inside him for up to 2 s. Radius ×1.4, `unstoppable`, walks ×0.85, cannot cast. Enemies inside: 7 dmg every 0.5 s. Allies: `regen` 10/s. X again or the time up: enemies thrown 5 m along the aim for 10 dmg (slam), allies beside him with `shield` 20 for 2 s. 40 damage taken while full, or his death: everyone out where he stands |

**Simplified against the mock-up, and decided where it was silent** (each is a line to play before it is trusted):

- **The orb cannot be swallowed** (left out as asked). The Tongue hits it like any shot and tugs it (the shove rule).
- **The drag is a tug, not a pull** (`knockback.toward`, as Lune's Undertow): never past him, but something solid on the way is a slam. A true pull (`OnHit.pull`) goes all the way to the puller and does not slam.
- **Open Wide has a reach** (2 m from his centre, his number): "a shot entering the arc" needed a size. A shot caught by the base stance ends the stance at once, so he can spit; melee is swallowed for as long as it lasts.
- **"A melee blow"** is any direct blow that is not a projectile and not a ground strike: a cone, a charge, a roll, a companion's bite, a blast around its caster. Its dealer is rooted wherever it stands.
- **The Tadpole on himself is taken off by a Tongue aimed at his own feet** (within 1.2 m of him); in flight the Tongue ignores it there, or it could never be thrown past himself. Without this a duel has no way to the petrify.
- **The Tadpole's host is the champion of his side nearest the cursor, himself included** (the mock-up read "himself if none"): otherwise he could never keep it with an ally near.
- **A Tadpole spat at nothing is spent** (a miss, a wall, an enemy companion): no bubble, no ride, no death penalty. Dropped from the mouth after 4 s, it rides him for the time it had left. Its ride time does not run while it is in the mouth.
- **The bubble takes all damage in its host's place**, burns and zones included; what a hit carries (a slow, a shove) still lands on the host. A parry on the host does not answer a blow the bubble took.
- **Big Gulp with something in the mouth drops it first** (the mock-up forbids only RMB and Q). It takes enemies as a shove does: not one that no control stops, nor one floating or in the air. With nobody in the cone the bar is spent on nothing.
- **Coughed up** (40 damage, his death): nobody is thrown and the allies get no shield.
- **A swallower that is swallowed** lets go of what it held where it stands.
- **The regen inside heals on the status's own clock**: the first tick comes 0.5 s after it is put on, so 2 s inside give about 15 health, not 20 (and the heal cap holds it back).
- **Bog under a diver** is, for the bot, the generic rule for a delayed circle (on the enemy, eagerly on one that is slowed or held).
- **What the other team sees** of the mouth is everything his own team sees. No sounds of his own, no code effects, no Spine.

What the kit added to the sim: `Champion.mouth` and `mouth.ts`; the kinds `maw`, `gulp`, `spit`; `tongue` on a projectile ability; the companion command `ride` (mode `ride`, `rideOn`, `riderOf`); the status `bubble`; `UnitBase.inside` and `onField` (ADR 0028); `HurtOptions.shot` and `.inside`; events `swallow`, `spit`, `mawBlock`, `companionRide`; bot rules (an open maw at a shot or a swing, the EX below the energy cap or at a volley, the Tongue at a badly hurt ally with an enemy on it and then a leap away and Spit Out on the far side, Spit Out at the target, the Tadpole on whoever was just hit, his own Tadpole licked off and spat at an enemy in reach, Big Gulp at an enemy in the cone and then let go toward something solid).

Open questions: the orb in the mouth; what a swallowed champion's side sees (inside, it is no eye for the fog; a duellist in a Big Gulp has no eye left on the field and so sees the whole arena for those 2 s); whether enemies should read the mouth's content at all; a counter to Big Gulp other than damage (40 in 2 s is a lot to ask of one enemy); whether Spit Out should keep the Spitball's 0.35 s cooldown; his palette and the status colour; his design (two concepts wait in `art-source/characters/gulp/`).

### Dummy

Training target: 300 HP, no abilities, not pickable.

### Character design guide

Rules for inventing a champion. How one is drawn (line, palettes, portraits, icons) is in [`ART_STYLE.md`](ART_STYLE.md).

- **Anyone can be a champion.** Humans are not the default: beasts, constructs, spirits, undead, things with too many arms are all welcome, as long as the silhouette reads from the top-down camera and the kit fills the six slots. (Pyra and Grakk happen to be human and stay human.)
- **Start from one sentence**: what this champion does to the enemy's position. "Keeps them away and punishes where they stand" (Pyra), "catches up and doesn't let go" (Grakk). The kit, the companion and the look follow from it.
- **Fill the slots by their roles** (table above): LMB attacks, RMB is the signature skill, Space escapes, Q defends, E controls, R is the companion, X the ultimate. A new champion should feel familiar under the fingers in the first ten seconds.
- **No two buttons that do the same job.** A second delayed blast, a second shove of the same shape, a second poke: that is the button that was cut from every kit in November 2026. Every slot has a named job, and the seventh's is control. Depth comes from what the buttons do to each other and to the companion, not from their number.
- **E is control, inside the budget** ("E is control" above): short when it is free, breakable when it is long, announced in proportion to how long it holds, best earned by a wall, a status or the enemy's mistake. Look at how Battlerite's E's do it before inventing one ([`BATTLERITE_REFERENCE.md`](BATTLERITE_REFERENCE.md) §2).
- **No button that depends on a resource that runs out.** Crates break and do not come back; a skill that does nothing without one is a dead slot for the rest of the round (Lune's Lift). Let objects *add* to a skill (Ebb sends a crate on), never *gate* it.
- **Give the kit a way to move an enemy** and decide what it combines with: a wall (slam), the companion lying as cover, a rift, the zone, a delayed AoE (§2.3). A knockback with nothing to push into is a wasted button, so the kit should also have a way to get the enemy near a wall, or to bring one (the Boulder, the Jar, the Hoglet, a raised wall).
- **One hard defensive tool, not two, unless defence is what the champion is.** A kit with a counter and a shield and an escape has no weakness to play around. A veil (stealth) counts as the defensive tool. A champion whose concept is defence may have two defensive buttons (Quill: a stance and a guarded roll), on one condition: the kit names what its defence does *not* cover, and the rest of the kit does not cover it either (Quill's cut damage and never stop a shove, a ground strike or a kiter).
- **Build control from the status table** (§2 "Status effects") before inventing a status. Hard control (`stun`, `silence`) on anything but a telegraphed or punishing ability makes a kit oppressive; a fading `slow` is the default on basic attacks. A genuinely new status is a design decision: it must read on the screen: a tag of at most 6 letters with a colour of its own (§2 "Status effects"), and a visual on the model, because another status can take the one slot over the health bar from it.
- **The companion extends the kit** (§2.1); it never covers the kit's weakness for free. At least two of the champion's other buttons should do something with it (a ball to knock on, a wall to slam into, a lens to shoot through): that is where a kit gets its depth. Count only what the data makes the companion do (a split, a push, a launch, a feed), not a combo that any root or any wall would give; the audit in §2.1 counts every kit that way.
- **The companion command (R) is on a 10–15 s cooldown.** It is an expensive button: a quarter of the energy bar, and the companion stays on the field for seconds after the cast. So it comes back no sooner than 10 s and no later than 15 s (`content.test.ts`), and what a command buys is measured against that: a companion that does too little for a summon every 12 s gets more time on the field or a harder blow, not a shorter cooldown. Starting points (2 December 2026, to be played): Ticker 10 s (one blast), Wisp and Hound 11 s, Boulder, Moon and Kimchi Jar 12 s, Hoglet 13 s (the strongest per quarter), Lantern Moth 14 s (the one heal). Moved from 6 s with them: the Hound bites 4 s (scent 4 s), the Boulder and the Jar lie 5 s, the Moon pulls 4 s, the Jar and the Ticker hit for 16.
- **Pick a palette nobody else owns** before any art is made; it also sets the signature `color` in content (telegraphs, VFX, UI).
- **Stats**: the one number the player sees is `hp`, within the reference range above; every champion runs as fast and is shoved as far ([ADR 0022](adr/0022-no-speed-or-weight-stats.md)). A tougher champion pays in reach, in its escape (shorter, or on a longer cooldown) or in damage, not in a slower walk.
- **Every basic attack gives the kit something to do between cooldowns.** If it is weak by design, it should set up the rest of the kit (Lune's marks are spent by her other blows), so the player is never only waiting. No hidden stats (armour, crit, attack speed): the same hit always takes the same number off. Damage reduction exists only as a visible, timed status (`guard`, a bristle stance; §2 "Status effects"), never as a number on the champion.

### Adding content

- **New champion from existing mechanics**: add `packages/content/src/champions/<id>.ts` (stats, six abilities, a companion, bot profile), register it in `packages/content/src/index.ts`, add a model in `apps/client/src/game/render/Units.ts` and an emblem and line icons in `ui/icons.ts`. Painted art is optional and comes later: a portrait, a select tile and ability icons in `assets/art/`, registered in `ui/art.ts` (the menu and the HUD fall back to the line icons without it). Decide the champion's palette first (`ART_STYLE.md`), then follow `assets/art/README.md`. The sim, the bot (it decides per ability *kind*), the HUD, telegraphs and the menu pick it up from the data. `content.test.ts` checks the kit is complete and dodgeable.
- **New mechanic**: add a `kind` to the `Ability` union in `types.ts` and one function to `behaviors` in `packages/sim/src/abilities.ts` (TypeScript refuses to compile until every kind has one). Add a scenario test, a bot rule in `bot.ts` if bots should use it, and a telegraph in `Fx.ts` if it has a wind-up shape of its own. If it hits an area, it calls `damageStructuresInArea` (or `damageObstacle`) for the crates and raised walls in it.
- **New EX ability** (§2 "EX abilities"): wrap the button's ability in `withEx<Kind>(base, { id: "<base id>.ex", name, description, ...changes })` (`champions/ex.ts`). Changed numbers are data; a changed behaviour is an optional field on the kind (`BlinkAbility.arrival`, `DashAbility.unstoppable`, `VeilAbility.ambush`, `knockback.toward`) read by that kind's one behaviour. `content.test.ts` holds it to the rule (one a champion, a quarter of the bar, the button's cooldown, its numbers in its description); add a case to `ex.test.ts` and a bot rule in the "EX versions" block of `bot.ts`. Its clip, icon, effects and sounds are the base ability's unless it names its own.
- **Statuses on a hit, a zone or the caster**: list them as data, `status: [{ id: "slow", duration: 1.2, amount: 0.35 }]` on an `OnHit`, `self: [...]` on any ability, or a `buff` ability. `content.test.ts` checks each spec (a duration, an amount where the status takes one).
- **New status**: a row in `STATUSES` (`statuses.ts`): category, stacking, what it blocks, and how it reads (its `label`: one bare word of at most 6 letters; a `color` no other status has; its `rank`, which decides who gets the one slot over the health bar, §2 "Status effects"). What its strength changes is `modifies`, what ends it early `breaksOnDamage`, what its end does `onExpire`, where it walks its champion `walks`, where the model shows it `mote` ([ADR 0014](adr/0014-status-modifiers-and-hooks.md)). Most need nothing else: immunity, stacking, blocking, ticking, the tag over the health bar and snapshots follow from the row. Damage or healing over time is a row as well (`tickInterval` + `periodic: "damage" | "heal"`, like burn and regen): a poison needs no sim code. Only a status that does something the flags cannot say needs code, in one place: a speed effect in `statusSpeedFactor`, a sight rule in `vision.ts` (`status.ts` has the queries). Add a test in `status.test.ts`.
- **New on-hit effect that is not a status** (a new kind of displacement): add a field to `OnHit` and handle it in `applyOnHit` (`combat.ts`).
- **New companion**: a `CompanionDef` in `companions.ts` (attack: none / ranged / melee; command: sentry / pounce / roll / post / well / chase), and a model for its id in `CompanionView` (`render/Units.ts`). A rolling companion that its owner should be able to knock on while it lies: `companionPush` (meters) on the owner's ground smash or charge.
- **New sound**: drop `assets/sfx/<id>.mp3` (variants as `<id>_2.mp3`, ...), add it to `apps/client/src/audio/manifest.ts`, reference the id from the ability's `sfx`. Sources and post-processing: `assets/sfx/README.md`.
- **New voice line, voiced event or champion's voice**: the texts are in `apps/client/src/audio/voice/packs/<championId>.ts`, `pnpm voice:gen` generates the recordings into `assets/voice/` (ElevenLabs text to speech; `assets/voice/README.md`). A new event: its id and rule in `audio/voice/events.ts`, its trigger in `audio/voice/matchCues.ts` (with a case in `matchCues.test.ts`), its lines in the packs.
- **New music track**: put the download in `art-source/sfx/music/`, add it to `tools/sfx/import-music.mjs`, run it, list the id in `MUSIC` in the manifest and the source in `assets/music/README.md` (CC0 or equivalent only).

### Bots

Same rules as players, no cheating: a bot produces the same per-tick input a human does (move, aim, pressed slots) and waits out the same wind-ups. Ability usage is decided per ability kind, so a champion built from existing kinds gets a working bot. Difficulty scales reaction time, aim error, target leading, dodge chance and ability use rate. Behaviours: keep preferred range, strafe, dodge projectiles and AoEs, use mobility/counter defensively, contest the orb, lean toward the dais, pick up a shard that would help when it is close and the enemy is not, avoid the zone and erupting rifts, command the companion, attack the player's companion when it is close, shoot a crate or a raised wall that is in the way, look for slams (a shove shot or Flame Shield with a wall behind the target). (Grakk's bot combo *Hound pins → Harpoon to the Hound* sleeps with the Harpoon gone: it fires for any projectile with `throughCompanion: pullCaster`.)

Per kind: a fan is fired like any basic projectile, a ring only from where no gap between two of its shots is wide enough to stand in, and at an enemy who is held (stunned, slowed, winding up) or point-blank, eagerly with a wall behind them; a bristle stance goes up at the first sight of a blow that has a side (eagerly against a melee swing from within reach, never against a ground strike), toward a shot that will land after the stance is up, and against a channel grinding next to the bot; a roll is started at an enemy who cannot step aside, or from further than 4.5 m as a way in; a post companion is sent just behind the enemy, as a wall is; a projectile that shoves is fired eagerly at an enemy within 4 m or with a wall behind them.

A gravity well is opened toward a shot that is about to hit, or in front of a heavy shot being wound up (as a wall is); a wall goes behind the enemy (something to slam them into) or in front of a heavy shot being wound up; a charge is started only from close or at an enemy who cannot step aside, is kept on the enemy through its wind-up, and is used eagerly when the carry would end in a wall; a brace answers a hit it sees coming or a Leap landing on it; a ground smash is used like a melee arc, and aimed at the bot's own resting Boulder when the enemy stands further along the same line, within its roll; a float answers a shove or a hook being wound up. In 2v2 a bot fights the nearest enemy still standing.

For Tally's mechanics: a recoil is a mobility skill aimed at the mirror point of where the bot wants to go; as a blow it is used at an enemy inside its cone, eagerly when the shove would end in something solid (`shoveOutcome`), and at the bot's own mine when it lies between the bot and the enemy, within its kick; a mine is thrown at the enemy's feet, for certain at one who is held or close; a buff paid for with the drum is pressed to throw off what holds the bot, or with an enemy on top of it and a drum worth spending, never just on the way into a fight; a shot that is slow to line up (a wind-up of 0.7 s or more), or a volley whose last shot throws, is fired eagerly at an enemy who cannot step aside, and a shot that pierces is fired through a crate or a wood barrier in its way; a drum is unloaded at once (the EX) when the blast would end in something solid, or below the cap to get an enemy within a few meters off the bot; the shot that sets a mine off is fired at the bot's own mine when the enemy is inside its blast and there is a line to it. A bot does not press a button a status forbids (a drum being reloaded, a silence): it goes on to the next thing it can do.

Bots and EX abilities: a bot holds the modifier with a press when the EX version buys a slam (a shove shot with something solid behind the enemy, or on the bot's side of them for one that pulls; a blink that would arrive just short of an enemy who has a wall behind them; an ambush veil when the enemy stands in front of something), or, below 60 energy, where the bar is not being kept for the ultimate, what the base version cannot do (the longer charge from where the short one does not reach; the stance whose answer reaches a ranged attacker).

Bots and the arena: a bot walks round what it cannot shoot down: stone and concrete always, and what breaks too (a crate, a wooden barrier, a raised wall) unless its basic attack is a shot, in which case it shoots it down, steps off a rift that is warning or erupting, stays inside the sudden-death zone, and looks for slams: it shoves when the enemy has a wall, a pillar or a cover companion behind them within the shove's reach (`wallBehind`). It does not yet shove an enemy *onto* a rift on purpose.

---

## 4. Tech Stack

| Area | Choice | Notes |
|---|---|---|
| Language | **TypeScript** (strict) everywhere | One language for client, server and simulation. |
| Client renderer | **Three.js** (latest, from npm) | WebGL2. WebGPU renderer as a later option. |
| Build | **Vite** | |
| UI: menus, lobby, HUD | **React** | Per-frame HUD values (bars, cooldowns) are updated through refs/DOM, not React state. |
| Characters | **glTF 2.0** from Blender | All humanoids share **one skeleton** (Mixamo-compatible rig) so animations are reused without retargeting. meshopt/Draco geometry, KTX2 textures. |
| Animation | `THREE.AnimationMixer` + own state machine | Locomotion blend + upper-body action layer (attack while running). |
| VFX | Own GPU particle system + **Spine effects** posed by the official `spine-core` runtime and drawn by our own Three.js batcher (ADR 0011) | Effects authored in BoneGyre, exported to Spine 4.2. |
| Server | **Node.js** (LTS), authoritative rooms | Starting point: custom room server on `ws` / uWebSockets.js. Colyseus is an option (see open questions). |
| Transport | WebSocket, binary messages | Upgrade path: WebRTC DataChannels (unreliable) or WebTransport if packet loss hurts. |
| Serialization | Binary (DataView codecs or msgpack) | Shared in `packages/protocol`. |
| Monorepo | pnpm workspaces | See layout below. |
| Audio | Web Audio API: one-shot samples (`assets/sfx`: ElevenLabs sound effects, Kenney CC0 packs, cues synthesized by `tools/sfx/synth.mjs`) and streamed music loops (`assets/music`, CC0); champion voice lines (`assets/voice`: ElevenLabs text to speech, generated by `tools/voice/generate.ts`) | Engine in `apps/client/src/audio`; sound ids are referenced from ability data. Voice lines: `apps/client/src/audio/voice` (ADR 0015). |
| Tests | **Vitest** (simulation scenarios), headless bot-vs-bot batches (`pnpm sim:batch`), Playwright smoke + screenshot tests | |
| Hosting | Client: **Vercel** (static, auto-deploy from `main`, previews per PR). Game server: small VPS / container host close to players (Vercel does not run long-lived WebSocket servers) | |
| Desktop (later) | Tauri or Electron wrapper | Only if Steam becomes a goal. |

---

## 5. Architecture

### 5.1 Simulation core (`packages/sim`)

- Pure TypeScript. **No Three.js, no DOM, no `Date.now()`, no `Math.random()`** (seeded RNG only).
- **Fixed tick, 60 Hz** (`rules.tickRate`). `createMatch(config) → state`, `step(state, inputs) → events` (mutates the state in place).
- **Players are slots.** `config.players` has two entries (a duel) or four (2v2); slots alternate teams (even = team 0, odd = team 1), so in a duel the slot is the team. Inputs and bot state are indexed by slot.
- The state is **plain serializable data**: no classes, no functions, entities refer to each other by id. `JSON.parse(JSON.stringify(state))` continues identically (tested), which is what snapshots and rollback need in M2.
- Owns all gameplay: movement, collisions (circles vs circles, obstacles and the arena wall), abilities, projectiles, ground effects, statuses, orb, zone, rifts, rounds.
- Emits **gameplay events**: `abilityFire`, `projectileSpawn`, `damage`, `status`, `slam`, `death`, `orbBreak`, `shardTake`, `riftErupt`, `roundEnd`, …
- Runs identically on the server (authoritative) and on the client (prediction, bots, offline practice).

| Module | Owns |
|---|---|
| `state.ts` | State types, `createMatch`, round reset |
| `match.ts` | `step`: phases, input, system order, round/match flow, training commands |
| `abilities.ts` | `tryCast → wind-up → fire`, one behaviour per ability kind |
| `vision.ts` | Fog of war: `visibleTo(state, team, unit)`, a pure query used by bots and the client (ADR 0006) |
| `combat.ts` | `hurt`, `heal` (up to the heal cap), `restore` (the arena's own healing, past it), knockback/pull, slams, `applyOnHit`; damage to what can break (crates, barrels, raised walls) |
| `status.ts` | Status effects: `applyStatus` (immunity, stacking, interrupts), ticking, expiry, cleanse, stacks (`addStacks`), and the queries (`hasStatus`, `blocked`, `abilityBlocker`, `isUnstoppable`, `statFactor`, `sightRange`, `drivenWalk`…) |
| `units.ts` | Champion timers, movement, casting, channelling, collisions |
| `projectiles.ts` | Projectiles, delayed ground effects, lingering hazard zones |
| `companions.ts` | Companions: summoning, their commands (sentry, pounce, roll, gravity well), leaving |
| `obstacles.ts` | Raised walls and Colosseums running out, crates |
| `floor.ts` | The floor's tile grid (what surfaces are painted on) and the arena wall as geometry |
| `surfaces.ts` | A layout's surfaces, bumpers, portals and jump pads; which layout is on |
| `hazards.ts` | Orb, sudden death (the zone), a layout's rifts |
| `objectives.ts` | The dais (who holds it, the energy it charges) and the shards |
| `preview.ts` | Read-only forecast of where a shove would end: `shoveOutcome` (bots go by it, §2.3) |
| `bot.ts` | Bot AI |
| `stats.ts` | The match score (§2 "Match score"): `recordStats` folds each tick's events into `MatchState.stats` and counts the tick's control, `summarizeMatch` makes the end screen's rows and picks the MVP |
| `headless.ts` | `runBotMatch` for batches and tests |

### 5.2 Content as data (`packages/content`)

- Champions and abilities are typed data: numbers, shapes, timings, statuses, VFX/SFX ids.
- Ability **behaviour** is a small set of reusable building blocks (projectile, cone, ground AoE, dash, stance, channel) plus hooks for special cases.
- Balance changes touch data only, never sim logic.

### 5.3 Netcode model

> Prototype note: an initial WebRTC P2P implementation (host-authoritative Team 0 + Guest prediction/reconciliation, 20 Hz snapshots) is live for static Vercel hosting — see [`docs/adr/0003-webrtc-p2p-prototype.md`](adr/0003-webrtc-p2p-prototype.md); a room can also play co-op, both players against two bots ([`docs/adr/0017-online-coop-vs-bots.md`](adr/0017-online-coop-vs-bots.md)).

1. Client sends **inputs** every tick: move vector, aim point, pressed buttons, sequence number.
2. Server simulates authoritatively and sends **snapshots** (positions, HP, statuses, cooldowns) plus events.
3. Client **predicts its own champion** (movement, cast starts) and **reconciles**: on a snapshot, rewind to the server state and replay unacknowledged inputs.
4. Other entities are rendered **interpolated** ~100 ms in the past.
5. Own projectiles may be spawned predictively for responsiveness and matched to server ids.
6. **Hits and damage are decided only by the server.** Lag compensation (rewinding targets on hit checks) comes later, if needed.

### 5.4 Client (`apps/client`)

- Reads sim state, interpolates and drives meshes, animations, VFX, audio and HUD. **Never mutates sim state.**
- `game/Game.ts` runs the loop (fixed ticks + render interpolation) and input; `game/render/GameView.ts` owns the scene and maps events to effects and sounds; `render/Fx.ts` draws telegraphs, `render/Hazards.ts` the zone and rifts, `render/Objectives.ts` the dais's lit edge and the shards, `render/Floor.ts` the floor and the arena wall, `render/Overlay.ts` health and cast bars; `game/Hud.ts` the HUD; `ui/` the React menu and training panel.
- **The floor** (`render/Floor.ts`) is one mesh with one painted texture: the paving, the layout's surfaces laid over it tile by tile, and the orb's dais. It is repainted only when the layout changes (the training range switching between the lab and the arena). The wall is a ring of stone blocks. An arena's **look** (`render/arenaLook.ts`, presentation only, ART_STYLE §8, [ADR 0024](adr/0024-arena-looks.md)) says what these are drawn as: a painting of the whole floor laid under the surfaces, what stands on the wall (an iron fence between stone piers on the Stone Arena, `render/Rim.ts`; toothed basalt with a brazier on each corner in the Forge; blocks under snow with an ice crystal on each corner on the Frost Gates), what a concrete wall is built of (masonry under ivy, `render/IvyWall.ts`; an anvil wall or a wall of ice, `render/ArenaWalls.ts`), and the light, the stands, the chasm and what drifts in the air (embers, snow). A look may instead be **a scene of its own** (`render/sets/`: the Mill Quay's street, houses, gates, courts, canals and the lower town whose roofs lie under its near wall, `sets/Quay.ts`, `sets/houses.ts`), which brings its ground, its surroundings and the walls its layout lists as concrete with it. **Whatever is walked on lies exactly on y = 0**: telegraphs are drawn 5 mm over the floor, and a plate raised a centimeter covers them (the quay's dais did). **Scenery is built to be cheap** ([ADR 0025](adr/0025-streets-and-scenery.md)): simple shapes from `render/kit/lowpoly.ts` (a house is some forty boxes and quads: storeys, a jetty, sills, shutters, a roof, a dormer) under hand-inked drawings, and everything that stands still welded by material into a few meshes (`render/kit/StaticSet.ts`: `StaticSet` for a scene, `weld` for an obstacle or a wall built mesh by mesh). The quay, a whole quarter of a town, is about 110 draw calls a frame; welding the older arenas' walls, pillars, spikes, rim and ivy took the Stone Arena from 399 to 155. **Player settings** ([ADR 0026](adr/0026-settings-and-bloom.md)) are a table in `settings/settings.ts` (stored in the browser, overridable for a visit from the address: `?bloom=1&perf=1`), set in a panel in the menu and the pause menu, and presentation only. The first two: **bloom** (`render/post/Bloom.ts`: laid over the finished frame, off by default) and a **frame-time readout** (`render/post/PerfMeter.ts`: fps, frame interval, the graphics card's time for the scene and the bloom where the browser measures it, draw calls). Running water is `render/Water.ts`: one opaque mesh, one small texture read twice, the current and the distance to the bank baked into its vertices, one number a frame.
- The main menu (`ui/Menu.tsx`) has no panel over the scene: the bot-vs-bot demo fight is the backdrop and stays visible in the middle. Left: the champion picker (a row of portrait tiles that wraps as the roster grows) and the picked champion (name, role, a blurb of exactly three lines (`BLURB_MIN_LENGTH`–`BLURB_MAX_LENGTH` characters, held by `content.test.ts`), the kit as an icon row that mirrors the HUD slots; the stats are left out for now). Right: the champion's portrait. Bottom centre: the play bar, no plate behind it (mode tabs; the arena picker, stepped with arrows, beside the bots' difficulty as skull pips, or the online lobby; the start button). The menu plays its own track (`MENU_MUSIC`, fading in over its first 2 s each time round), from the first click until a match starts. On first load a loading screen (the logo, whose swoosh fills as the bar, "Loading" and a random tip; `ui/LoadingScreen.tsx`, drawn by `index.html` before the script arrives) covers the menu while its first screen loads (`ui/loading.ts`: the logo, the tiles, the mode and ability icons, the first champion's portrait, the fonts and the menu track): at least 2 s, at most 5 s from the page's opening, whatever is still loading then goes on behind the menu. Switching champions is never a cut: the portrait and the text cross-fade, the outgoing portrait leaves first and the new one follows, and the demo fight cross-fades: the old fight keeps playing above the restarted one while it fades away, so the screen never goes dark and never freezes. Reference text never goes on the front page: ability descriptions show one at a time under the icon row, controls and arena rules live in the "How to play" dialog (`ui/HowToPlay.tsx`).
- **Text chat** (`ui/Chat.tsx`, bottom left, see-through): Enter opens it, Shift+Enter opens it on the team channel, Tab switches "all"/"team". Closed, it shows new lines for 10 s and fades them out. Online the text goes over its own P2P channel (`chat`) as `ChatPacket` (`packages/protocol/src/chat.ts`): no name travels with it, the receiver labels a line by the peer it came from; the sender never sends a team message to a peer on the other team, and the receiver drops one anyway. Text and the peer's name are cleaned up (one line, no control or invisible characters, 200 / 24 characters); a flood guard (a burst of 5, then one message per 0.8 s) holds back sending and drops excess on arrival. In a duel room the other player is on the other team, so team messages stay local; in a co-op room (ADR 0017) they reach the team-mate.
- Maps gameplay events to presentation through data: an ability names its sounds (`sfx`) and its Spine effects (`vfx: { fire, hit }`, `mark` for a delayed area's warning, `loop` for what is held on a channelling caster or on a projectile in flight, `cast` for what is held along the aim through a wind-up, `lastHit` for the last shot of a volley, `tick` / `end` for a channel, e.g. `grakk.cleave` → `grakk_cleave_slash` / `grakk_cleave_hit`; a companion names the effects of its own blows the same way); the ids are resolved by `audio/manifest.ts` and `render/vfx/spineManifest.ts`. `render/SpineFx.ts` plays them; an ability without one gets plain particles.
- **Voice lines** (`audio/voice/`, ADR 0015): `matchCues.ts` turns the simulation's events into cues (who has reason to speak, pure and tested), `VoiceDirector.ts` decides which are said by the rules in `events.ts`, `MatchVoice.ts` ties the two to a match (the view feeds it every batch of events), `packs/` holds each champion's lines. The menu and the match share one director, so a match starting cuts the menu's line.
- Camera: perspective, FOV 45°, height ~26 m, ~12.5 m back, follows the player with look-ahead toward the cursor (28%, clamped to 6 m).
- **Death slow motion** (`game/render/feel.ts`, `DeathSlowMo`): when any champion dies, in any mode, the whole game stops for 0.05 s, runs at 45% for 0.5 s and eases back to full speed over 0.8 s; sounds that start meanwhile are pitched down. It paces the ticks (fewer of them a second) and changes none of them, so the sim stays deterministic. It is read from the state (a champion newly dead), so online the host and the guest slow down alike at the same tick; a death the guest predicted wrongly costs it a moment of slow motion, which its clock then makes up. Where the death decides the round, the kill cam takes over. Its numbers are tuned on the training range's Death tab; every other match uses the defaults. Why it paces the ticks rather than the picture: [`docs/adr/0020-death-slow-motion.md`](adr/0020-death-slow-motion.md).
- **Kill cam** (`game/killcam.ts`): when a round is decided the client rewinds 0.6 s and **re-simulates** the final blow (the sim is deterministic and its state is plain data, so a short history of state + input is enough; in dev builds the replay is compared with the live state and a mismatch is logged). It is shown from a low side camera (1.9 m high, 8.5–13 m away, perpendicular to the line of the blow, on the side with a clear view), time eases from 0.5× down to 0.1× at the hit and back to normal, sounds are pitched down, the HUD gives way to letterbox bars. Space skips it; it is disabled with `prefers-reduced-motion`. Online (P2P): the host records the replay, sends it to the guest when the round is decided and holds the match for the kill cam's real-time length (about 6 s) while both players watch; the guest stops predicting until the host moves on.
- **Ragdolls** (`render/Ragdoll.ts`, `render/BoneRagdoll.ts`): a champion that dies is thrown by the killing blow (speed grows with the blow's damage: a Cleave tosses the body a few meters, a Meteor across the arena), goes over backwards, tumbles with its limbs flailing, bounces off the floor and slams into walls, pillars and crates. An animated model goes limp on its own skeleton: a point on each main joint, a rigid torso, a soft neck, knees and elbows that fold only their own way, every bone turned each frame to point at the next joint (quills stuck in it ride the chest). A placeholder is taken apart over a four-point chain and its weapon and shield fly off on their own. The body also keeps some of the speed it had as of the tick before (`RAGDOLL.carry`, never more than the hardest launch, and none after a gate or a blink): cut down at a run, it tumbles on; shoved into spikes, it slides on into them. The body flies away from where the hit physically came from (the attacker or its companion, a projectile's path, the centre of a blast), which the damage event reports separately from who gets the credit. Only a blow that landed within the last 0.4 s throws the body (the hit itself, or the wall slam right after it); when burn, the zone or a rift finishes the job later, the body just crumples. Both are solved with position-based dynamics on the client: cosmetic only, the sim knows nothing about it. A champion found dead without its death having been handled (an online guest holding the deciding tick for the kill cam, a view rebuilt while it lay dead) crumples where it is; the death's own blow, when it comes, lands on the body where it lies. A view rebuilt while a body flew (the models finished loading) throws it again with the blow it died of. A body thrown over the wall drops into the chasm round the arena. The kill cam stays in slow motion for the flight and follows the body. The model is put back together when the champion is alive again.

### 5.5 Server (`apps/server`)

- Room manager: create a room → short code → URL `/r/ABCD`.
- Lobby state: players, champion picks, ready flags, host. Bots fill empty slots.
- One sim instance per room; the room is destroyed when empty.
- Reconnect by room code within a grace period.

### 5.6 Repository layout

```
apps/
  client/        Vite + React + Three.js
  server/        Node room server
packages/
  sim/           deterministic game simulation (shared)
  content/       champions, abilities, arena, match rules (data)
  protocol/      message types (+ binary codecs in M2)
assets/
  art/           champion portraits, select tiles, ability and interface icons (WebP) + the generation recipe
  sfx/           sound effects (mp3)
  voice/         champion voice lines (mp3, generated from the voice packs)
  music/         battle music loops (ogg)
  vfx/           Spine exports (.json/.skel + .atlas + .png)
  characters/    glTF + textures (M3)
docs/
  GAME_DESIGN.md this file
  ART_STYLE.md   approved art style: line, palettes, portraits, icons, interface
  adr/           architecture decision records
prototype/       single-file prototype (reference for feel and numbers)
tests/           repo-wide guards (architecture rules)
```

---

## 6. Art & VFX Direction

- **Camera-first design**: everything must read from ~60° pitch at gameplay zoom.
- Character look, palettes, portraits and ability icons: [`ART_STYLE.md`](ART_STYLE.md).
- Stylized 3D characters with strong silhouettes from above. Team-colored ring under the feet and a facing arrow.
- Arena look (prototype): sun-baked sandstone, warm dusk light, stone pillars with braziers. The arena is the top of a column of rock; the stands are across a chasm, and far below something glows. Bright orange on the floor is reserved for danger about to happen (rift warnings, telegraphs); pale gold lines are the viewer's own slam cue (§2.3).
- **Three ways to make an effect** ([ADR 0022](adr/0022-effects-in-code-spine-or-both.md)): Spine for flat drawn moments of a fixed size, code (`render/vfx/`) for volume, shapes the fight sizes and motion that follows the sim, or both for one ability (a hybrid: an ability names its code effect in `vfx.code` beside its Spine ids). Which to pick, and how: [`VFX_GUIDE.md`](VFX_GUIDE.md) §0.
- **Spine pipeline**: BoneGyre → Spine 4.2 export (the `bundle/` folder: `.skel` + `.json`, `.atlas`, one PNG page) → `assets/vfx/<file>/` → an entry in `render/vfx/spineManifest.ts` → the id in the ability's `vfx`. `spine-core` poses the skeleton; `render/SpineFx.ts` draws it on top of characters (ADR 0011). The procedure step by step, with the sprites and layer settings that worked: [`VFX_GUIDE.md`](VFX_GUIDE.md).
  - Scale: **175 Spine px = 1 m**. An effect is authored with the blow going toward **+X** and shows on its **first frame**: the character's wind-up is the anticipation, so nothing in the effect waits for a later frame (a test checks it).
  - Two placements. **`floor`**: laid flat at a height, +X turned to the aim: swings and releases seen from above, drawn around the caster (no gravity in the effect). **`billboard`**: facing the camera, mirrored when the blow goes left on screen and tilted with it (at most 0.55 rad): hits on a body, a little toward the attacker so that the body does not hide them.
  - One skeleton file may hold several effects as animations (`grakk_fx`: `cleave_slash`, `cleave_hit`, `bash_hit` (not played right now: Shield Bash was cut), `harpoon_throw`, `harpoon_hit` (played by Axe Throw until its own are drawn); `grakk_skills_fx`: `leap_land`, `counter_stance`, `counter_hit`, `hound_bite`, `hound_pin`, `whirlwind_loop`, `whirlwind_tick`, `whirlwind_end`; `pyra_fx`: `bolt_loop`, `bolt_hit`, `fireball_loop`, `fireball_hit`, `cast`, `blink_out`, `blink_in`, `nova`, `ring_burst` (`bolt_loop`, `fireball_loop`, `fireball_hit`, `nova` and `ring_burst` not played right now: those parts of Pyra's kit are drawn in code); `pyra_meteor_fx`: `meteor_warn`, `meteor_sparks` (neither played right now: the Meteor is drawn in code); `tally_fx`: `six_fire`, `six_hit`, `fanfire`; `tally_skills_fx`: `kickback`, `overwind`, `ticker_blast`; `tally_rifle_fx`: `rifle_aim`, `longshot_fire`, `longshot_hit`, `longshot_loop`; `tally_drumfire_fx`: `drumfire_fire`, `drumfire_loop`, `drumfire_hit`, `drumfire_last_hit`); they share one atlas page and one draw call. One atlas page per file.
  - **A loop** (`loop: true` in the manifest, a seamless loop in BoneGyre) is not played but *held*: `SpineFx.hold` is called every frame while it should show, it follows the position given and is gone on the first frame nobody held it. Grakk's Whirlwind is one: the blades turn around him for the whole channel (a 0.6 s loop, a damage tick every half loop), a `tick` one-shot flashes on each tick and an `end` one-shot throws the blades apart.
  - **A projectile is a 3D core with a Spine loop held on it.** The core (`render/vfx/projectileCore.ts`) is a small boiling ball of light in the projectile's own colours (`visual.core`, `visual.glow`), longer along its flight, with a soft halo: the part that has volume. What trails behind it is the ability's `vfx.loop`, laid flat, turned along the flight and scaled to the core (`coreSize` in the manifest is the core radius the loop was drawn for, so a Fireball's three shards and the Wisp's sparks get the same loop smaller). The loop keeps its middle clear for the core. A projectile without a loop keeps its sparks.
  - **A delayed area's warning** (`vfx.mark`) is a one-shot stretched to the area's delay, drawn over the team-coloured marker. (Meteor's warning used to be one; it is now part of its code effect.)
  - **Fire** is drawn as light: flashes, rings, sparks, embers and a boiling fire puff. Flame-tongue sprites are kept to the two projectile trails; everywhere else they were tried they looked poor and were removed.
  - Look: light, not ink. Soft gradient sprites, additive, a white-hot core in the champion's signature colour; no flat toon fills or outlines (they read as stickers over the 3D scene).
  - **No toon shading and no ink on effects** (decided December 2026). Cel bands and ink outlines belong to the characters and the world (arena, props); an effect drawn with them is underlined like a character, and a fight full of them is noise. An effect is light: soft gradients, additive glow, smoke without an ink edge. Things an effect throws or brings that are solid (a meteor's rock, debris, Gochu's pot) are the exception only in being lit as objects, still without an ink hull. The older code effects below still carry ink and cel bands (Maelstrom's ribbons, the ramen pot, the inked smoke puff that `Kit.puff` draws unless given `smokeTexture()`): they are being redrawn, Pyra's first (Firewall, Meteor done), then Cairn's (Colosseum done).
  - A ray-marched volume samples each step at its middle, not from a random offset per pixel: that offset hides the slices but leaves a grain that shimmers as the volume moves. Nothing on an effect flickers in time or runs in bands across it (a ring varies only around itself, cracks breathe as a whole).
  - **Authored in code** when an effect is mostly volume and motion rather than a drawn frame sequence: Three.js meshes with small shaders (noise-driven light; a volume can be ray-marched in its own box so it reads from any side), the shared particle cloud and smoke sprites. They live in `apps/client/src/game/render/vfx/`, one module per effect on a shared kit (`kit.ts`: noise and cel shader chunks, the ribbon and burn shaders, textures, fades, puffs, debris and one permanent lamp, so an effect never changes the light count). Every ultimate but Grakk's has one (his Whirlwind is a Spine loop, above), and so does Pyra's Firewall:
    - **Firewall** (Pyra, not an ultimate): the ground splits along the line into a white-hot fissure with glowing side cracks, opening from the middle out as its telegraph filled; low flames burn over it, a ray-marched additive volume, so the wall reads whichever way it is turned. On every `tickInterval` a surge of flame runs along it, turning back each time: the rhythm of the burn. A shot kindled through it flashes a ring of flame in the wall's plane. At the end the flames sink and the fissure cools from white through orange to dark red and closes over its char.
    - **Pyra's kit** (December 2026) is drawn in code from the parts in `light.ts`, mostly as hybrids with her Spine flashes: Fire Bolt and Fireball in flight (`FireShots.ts`: a ray-marched ball of fire and a ribbon of flame; the Fireball gathered in her hand and its blast), Blink's braid of three ribbons (`BlinkTrail.ts`), Flame Shield's ring of flames and shell of heat (`FlameShield.ts`, the ring shared with Flash Fire), the Wisp's body, a living flame (`Wisp.ts`), whose sparks fly as small fire bolts. Each is named by its ability through `vfx.code`.
    - **Meteor** (Pyra, redrawn as light in December 2026): a rock of dark crust with lava in its cracks, lit like an object, wrapped in a ray-marched comet head with a ribbon of flame behind it, dives in from the upper right, so the whole fall stays in frame. The floor under it warms and its cracks begin to glow, and rings of light close in on the point, faster as it comes: a count-down. Impact: a flash, a ball of fire that grows, rises and cools to dark red, two soft shockwaves, cracks of fire in the floor that cool over their char, burning debris, soft smoke. The pieces it shares with the Firewall (fire volume, flame ribbon, cracks, rings, soft smoke) are in `render/vfx/light.ts`.
    - **Maelstrom** (Lune): a whirlpool on the ground whose eye opens as the pull goes on, a ring of water at its rim; on the burst a spout, a breaking crown of water and falling droplets.
    - **Cairn's kit** (December 2026, the owner's pick from the preview `tools/vfx-preview/kits/`) is drawn in code from the parts in `earth.ts`, the counterpart of `light.ts`: earth and stone are objects lit by the scene, his moss light lives in their seams, and every floor layer has a dark pass under it so the light does not burn white on the pale floor and a crack stays a dark line once its light has gone. Cracks are thin (widths in metres, antialiased to a pixel) and flying grit is small (the owner's notes). Maul (`Maul.ts`): the ground splits in cracks of his light, shards heave up round the edge, a ring, dust. Raise Wall (`RaiseWall.ts`): a seam of light runs along its line, its foot cracks (dark while it stands), dust and grit; dust when it goes. Ram (`Ram.ts`): a bow wave of light under the charge, a scrape and dust behind; Landslide adds a ram of slabs in front, a crack along the path and shards heaving up behind. Stoneskin (`Stoneskin.ts`): seven slabs stand round him, a ring of runes lights one rune at a time to count the second; the burst throws the slabs out. Fault Line (`FaultLine.ts`): a crack of light runs the line, slabs heave up on both sides and stand there for as long as the furrow is open; the furrow is drawn as a dark trench with a thin line of light on its floor (it replaces the furrow's model); crack and furrow climb over the orb's dais where the line crosses it. The Boulder (`Boulder.ts`): rings and dust round its model, a scrape as it rolls, grit on a bounce. Each is named through `vfx.code` (the Boulder's by its companion).
    - **Cairn's walls** (Raise Wall, the Colosseum's ring) are world objects, toon like the arena, but their roughness is a texture, not geometry: plain boxes with his stone (strata, a few forking cracks, moss along the foot; `stoneTextures()` in `earth.ts`), UVs in metres so every block shows it at one scale, the cracks glowing in the ability's colour through the emissive map, flaring as the wall comes up.
    - **Colosseum** (Cairn, redrawn as light in December 2026): rings of his light rush out to the walls and past them, dust and grit burst along the ring; the ground inside stays whole; a ring of carved runes inside lights up rune by rune and turns while it stands, and goes out one by one in the last second (no flicker); a slam inside makes a double ring, a small crack and motes.
    - **The other six kits** (December 2026, the owner's picks from the preview `tools/vfx-preview/kits/`) are each a module of their own, `vfx/<championId>/` (`ChampionFx` in `vfx/kits.ts`, listed in `vfx/champions.ts`): its codes carry the `kit` hook, it claims the events it draws (Fx then draws none of its plain flashes, discs or particles for them; Spine, sound and shake stay) and warms every material it makes. **Grakk** (gold and navy): Cleave's crescent of light on the floor, the axe's faint streak and the Hooked Axe's chain, Leap's push-off, flowing arc and cracked landing, Counter's dome of hex plates (whole: it catches a blow from any side), Shield Bash's two gusts and a crack star where a body hits a wall, the Hound's pin ring and scent column, Whirlwind's ray-marched wall of wind. **Lune** (moonlight and tide, blue-violet so it does not go pink on the warm floor): Moonshard's needles and the sparks that count her light, Ebb's crest of a wave (Undertow's runs back), Drift's tide on the floor and nothing that follows her body, Repulse's ray-marched tide wall and dome, Adrift's bubble, the Moon's half-lit body and the tide it pulls in, Collapse's spiral and closing wall. **Gochu** (chili, broth, cast iron): Sear Claw's jaws, Pepper Ambush's chili cloud, the glazed Tteokbokki, Side Scuttle's glossy strip of sauce, Broth Steam's cloud, Pinch Toss, the Kimchi Jar's brine and shards, Crab Ramen's falling pot and pool. **Quill** (venom): one instanced set draws every quill (tracers, the stuck quills, the falling Quill Rain), Spray's floor fan, the Long Quill nailed into a wall, Tumble's whirl and shell with no trail, Bristle's guarded arc, the Hoglet's cover ring, Quillburst's whirl and sixteen streaks. **Tally** (patina and brass): halos along the bullets' real paths, the drum that counts a reload chamber by chamber, Longshot's cooling line, Kickback's smoke and boot scuffs, Overwind's spring of brass light, the Wire Net in flight and on the floor, the Ticker's fuse ring burning down a dash a tick, Drumfire's drum of four. **Hush** (foxfire, moth dust and ash): Mothdust's dust and tracer, Lullaby's pool filling from its rim, Flit's ray-marched cloud, Wingbeat's ash wings, Eyespots' eyes and the wings that open over the feared, the Lantern Moth's cone and pool, Vigil's wings of light. A zone a module draws keeps only its team edge from Fx; Pyra's fire ball (`flight`) is drawn only for the older codes.
    - **Crab Ramen** (Gochu): an inked cast-iron pot of broth tumbles down steaming, lands with a crown splash, flung noodles and steam, then sinks into its puddle, where bubbles swell and pop.
  - Lesson from the prototype: dark, small elements (ink puffs) get lost from the top-down camera and on dark targets. Check contrast and size at gameplay zoom before shipping an effect.

---

## 7. Roadmap

| Milestone | Goal | Done when |
|---|---|---|
| **M0** Skeleton ✅ | Monorepo, typed content, lobby server, client with static arena, CI, Vitest, architecture guards | `pnpm check` and `pnpm dev` work; two tabs meet in a lobby by link. |
| **M1** Sim port ✅ | Port prototype rules into `packages/sim` with tests; client renders it; offline vs bots; training range; sounds; wind-ups and sudden death rework | Prototype feel reproduced; bot-vs-bot matches finish without errors. |
| **M2** Online 1v1 | Rooms by link, prediction, reconciliation, interpolation | Two people in different places play a full match and it feels responsive. **Key risk check.** |
| **M3** Real assets | 3D characters on a shared skeleton, animation state machine, Spine VFX through the official Spine runtime | Both champions fully animated with final-style VFX. |
| **M4** Teams & lobby | 2v2 / 3v3, lobby, menus, reconnect | 3v3 with friends + bots. |
| **M5** Content & polish | More champions, sound, settings, optional desktop build | — |

---

## 8. Open Questions

**After the simplification of November 2026** (solid arena, six buttons, the Forge, [ADR 0012](adr/0012-solid-arena-six-buttons.md)). Every win rate quoted in §3 and in the history below is from before it, and is kept as history, not as the state of balance.

**How to read a bot batch.** A batch is a smoke test for strong skews, not a measurement of balance. People play nothing like the bots: a bot aims almost perfectly, kites without a mistake, never baits, does not play walls the way a person does and repeats one plan, so a small edge becomes a lopsided win rate, and a hard counter between bots may not exist between people.

- **Only strong skews mean anything**: a pairing at about 80% or more (20% or less) that shows on every arena run; a number at or near zero (a mechanic nobody uses); a number several times off its neighbours (round length, damage dealt). Everything else is noise or bot behaviour: 40 matches a pairing is ±15 points by itself.
- A strong skew is a reason to look at the kit and to play it, not a number to tune toward. Never tune toward 50% in a batch, and never justify a small number change with one.
- Batch win rates do not rank champions. What people do with a kit decides that.
- Write down only a batch's strong skews here, with its date, arena, difficulty and match count.

**Batch of 1 December 2026, the seven-button kits** ([ADR 0021](adr/0021-e-is-control.md): an E for every kit, Lune rebuilt; 40 matches a pairing, normal bots, the classic arena and the Forge, against a batch of the six-button kits run the same day). Strong skews and what moved:

- **Gone**: Lune against Pyra (Pyra won 5% and 10%, now 40% and 25%), Tally against Pyra on the Forge (Pyra 10% → 57%), Lune against Tally on the Forge (93% → 68%), Gochu against Quill on the Forge (18% → 50%). Pyra's mirror reaches the zone in 28% of rounds on the classic arena (was 47%).
- **Slams went up** nearly everywhere: Lune's mirror 0.8 → 1.7 a round, Cairn's 2.5 → 3.4, Gochu's 0.3 → 0.8, Cairn against Lune 1.6 → 3.5. Grakk's mirror still has none (0.2 and 0.0): his bot does not aim Shield Bash at a wall.
- **New**: Quill loses to the melee kits, Cairn 83% and 85% against him (was 57% and 68%), Grakk 70% and 83%: their E (Fault Line, Shield Bash) land on a body that has to stand close. Cairn is stronger in general (against Hush 38% → 80% on the classic arena, against Tally 20% → 48%).
- **Still there**: Gochu loses to almost everyone (0–15% against Grakk, Cairn, Pyra and Tally); Hush loses to everyone but Gochu and Cairn (0–5%; a support with no ally); Pyra beats Cairn 85–90%; Cairn against Lune on the Forge 8%.
- **Tuned after it, small**: Quill Rain's cooldown 9 → 8 s, Pinch Toss 12 → 14 damage and 8 → 7 s. A batch of their pairings afterwards moved nothing beyond the noise (Cairn–Quill 78% and 88%, Gochu still 8–15% against Tally): what is left is the bots and the kits, not a number. Quill against a melee E and Gochu's whole kit are for people to play before anything else changes.

**Batch of 30 November 2026** (the first on the new kits; 40 matches a pairing, normal bots, the classic arena and the Forge). Strong skews only:

- Gochu loses to everyone: 0% against Grakk on both arenas, 0–12% against Cairn, 15–25% against the other three.
- Grakk and Gochu do not slam: 0.0–0.2 slams a round in their mirrors and against each other, where Cairn's mirror has 2.4–2.8. Pyra's mirror has none either.
- Cairn cannot reach a ranged kit: 7–10% against Pyra and 13–18% against Lune, dealing about 100 damage a round to their 225–235.
- Lune wins 82–87% against Pyra.
- Round length is off both ways: melee pairings end in 10–14 s; ranged mirrors last about 50 s on the classic arena and 85–93% of their rounds reach the zone (38–40 s and 69–78% on the Forge).
- Nobody shoves the orb (about 0 a round), and the Forge's rifts do 2–6 damage a round.

**Batch of 30 November 2026, Tally's pairings** (her first; the kit with the hot drum and the Overwind; 40 matches a pairing, normal bots, the classic arena and the Forge). Strong skews only:

- She loses to Lune: 20% on the classic arena, 7% on the Forge, dealing 112–132 damage a round to Lune's 176. Every attack of hers is a projectile, the Gravity Well swallows projectiles, and the Moonshard outranges the revolver by two meters. (Lune also wins 82–87% against Pyra: this is at least as much Lune against ranged kits as it is Tally.)
- She wins 80–85% against Cairn and 92–97% against Gochu: the two the first batch already named (Cairn cannot reach a ranged kit, Gochu loses to everyone). She does not make either better.
- Her bot does not play the Ticker with her guns: about 0 kicks and 0.1–0.2 knocks or detonations a round, where the mine itself goes off in 0.4–0.7 rounds out of one. What her guns do to the mine is untested by this batch.
- Nothing else is a strong skew: 60–65% against Pyra, 27–35% against Grakk, 22–25% against Quill, a mirror at 53–55%. She slams (0.7–2.7 a round in her pairings). Her mirror is not the long ranged mirror of the first batch: 30 s on the classic arena with 44% of rounds reaching the zone, 22 s and 12% on the Forge.

- **The middle and the rim are a first draft** (November 2026, "Objectives" in §2; no batch and no playtest yet, and the batch above was played with the old trickle of energy). Open:
  - **Fewer companions and EX?** The trickle gave a quarter of the bar every 21 s for nothing; a 40 s round has about 48 energy less in it for whoever stays off the dais. The companion is half the game's identity: if commands get rare, raise `perDamage` or the start, not the trickle.
  - **Does the dais favour a kit?** It is open ground, 15 m between the side walls: a ranged kit shoots into it from cover, a melee kit has to stand in it. But contesting it only takes a step onto its edge, and a ranged kit holding it is where a melee kit wants it. Watch who actually ends up charging.
  - **Is 3 a second the right pull?** A landed basic attack is about 6 energy, so the dais matters in the lulls, not in the exchanges: 25 energy for 8 s alone on it. It should start fights, not decide them.
  - **Do the shards bring a round back, or only stretch it?** 10 health is a fifth of a block. Levers: the amounts, the respawn (20 s), a third pair on the flanks, how early they appear (10 s). And the rule that a shard is left lying by whoever cannot use the whole of it: does anyone notice it, and does it feel fair to the side that is ahead?
  - **The wood barriers stand on the dais's edge** on the stone arena (5.6 m against 6.15 m): cover right where the charge is, for whoever comes from a spawn. Intended, or should the dais or the barriers move? They break now (60 HP, [ADR 0016](adr/0016-wood-breaks.md)): is that six basic attacks too many or too few, do they go in the first exchange every round, and should a slam into one (20) be what opens it?
  - **The lit edge shows through the fog** who holds the dais. Is that knowledge too cheap?
  - **More to fight over**, candidates not built: energy for damage *taken* (a revenge meter, a number in content); the loser of a round starting the next with more energy; a crate that drops a shard when it breaks (crates are ammunition that runs out); an arena whose two daises are on the flanks instead of one in the middle.
- **First to three** (November 2026, was first to two): a match is three to five rounds, each followed by a kill cam and a countdown. Is that still "a few minutes from a link", and does a 0:2 start leave the third round worth playing?
- **No bar at the bottom of the screen** (November 2026): the player's own health is over the champion and in a frame in the corner, while the eyes in a fight are on the cursor. Built against that: a red edge on the screen at a quarter of health, the cost plates over the slots. Mocked up and turned down by the owner: the companion's state on the frame, the orb's timer and the dais's holder beside the clock. Open: with the enemy's energy hidden, is their ultimate a fair surprise or an unreadable one (its wind-up and announcement are the tell)?
- **The heal cap has its first healer**: Hush (§3), whose every heal is written against it. Is 40 the right margin for 170–220 health (Battlerite's number, at about the same health)? With a healer in the game the healable part of the bar needs a tint of its own, or the cap cannot be seen.
- **Hush is a first draft** (30 November 2026, §3); no playtest and no bot batch yet: one would be worth running for strong skews (her pairings, both arenas). Open: is a healer good for a game of 30–60 s rounds, or does it only stretch them (the heal cap says it cannot stretch them much)? Does `sleep` work with bot allies at all, and with Pyra's and Gochu's burns? Is her damage (12.7/s) too low for the duel, where the lantern is her only heal? Is a 0.9 s Lullaby at 10 m dodged by everyone, or by nobody?
- **Tally is a first draft** (November 2026, §3), changed once after the owner's first playtest (a faster drum and a 0.8 s reload, bullets drawn as bullets, Fanfire a shove that fades with distance, a slower and weaker Ticker that her guns move and set off, a Longshot that pierces). No bot batch yet; one would be worth running for strong skews (her pairings, both arenas). Open:
  - **The hot drum and the Overwind** (the owner's pick of four, 30 November 2026; they replaced six flat bullets and the Wing Shot). Do people read the pips now, and does the enemy? Is 3 damage on the first round too little to bother firing, and 10 on the last too much to give up for a Fanfire or an Overwind? Is a cleanse on a 9.5 s cooldown with a sprint the strongest Q in the roster, or is the drum a real price? Should the heat also be on the model and on the tracer (a hot round drawn hotter)?
  - Is a third ranged champion right while melee kits cannot reach the first two, and do a 9 m revolver, bullets that do not slow and a reload make her reachable enough? At a shot every 0.18 s the drum is out in a second: is 0.8 s of reload after it a window people use, or one they cannot see in time?
  - Is the Kickback too much on one button (a shove, an escape and a reload), and is a recoil that always goes away from the aim readable or just awkward to steer? Does she need two cones that shove (Kickback and Fanfire)?
  - The Ticker: with three of her guns acting on it (bullets knock it on, the Kickback kicks it, the Longshot sets it off), is it a toy worth a quarter of the bar or a mine nobody has time to play with in a fight? Is 6.5 m/s too slow now to threaten anybody who walks? Should the blast hurt her too?
  - Longshot through a wood barrier and two bodies: does 28 / 21 / 14 from 17 m make wood worthless as cover against her?
  - Does Drumfire hold an enemy too long (three slows and a throw)? Six rounds or four?
- **EX abilities are a first draft** (November 2026, "EX abilities" in §2; no batch and no playtest on them yet). Open: does the EX compete fairly with the companion command for the same quarter of the bar, or does one of the two go unused (lever: a cheaper or free command)? Is Shift under the little finger, next to WASD, comfortable together with Space and Q? **Shift + RMB opens Firefox's own context menu** (Firefox does not let a page cancel it with Shift held), and the Hooked Axe and Undertow are on RMB: the modifier has to change, become rebindable or get a second key before the game is played in Firefox. Is one EX a champion enough, and which button should a second one go on? Per kit: is the Landslide's 9 m carry a guaranteed wall; does the Undertow do enough when it so rarely slams; does a Blink with a 0.2 s wind-up still work as Pyra's escape (it can now be interrupted); is the Barbed Bristle's answer too much against a ranged kit (up to three Long Quills a stance).
- **The seventh button, E as control** (built 1 December 2026, [ADR 0021](adr/0021-e-is-control.md); bot batch below, no playtest yet). Open: the drafts of every kit (§3, "E is control"), and above all Lune's whole rework; whether Cairn's Fault Line (a furrow nobody walks across) shapes a fight or only gets in everyone's way; whether a Wire Net and a Ticker, or a Quill Rain and a Long Quill, hold an enemy too surely; whether Eyespots and a Lullaby back to back hold an enemy too long; whether a Quill Rain at 6.5 m leaves him as weak to a kiter as his kit says; whether the Hound's two links (the axe points it, Counter sics it) and the Kimchi Jar's spill are enough to bring Grakk and Gochu up to the rule of two (§2.1); whether seven buttons plus Shift is still a game picked up in fifteen seconds.
- **Balance after the cuts.** Each kit lost a damage button; Grakk and Gochu lost the one that shoved. The batch above names the suspects (Gochu first); none of it is a reason to move a number before people have played the kits.
- **Round length.** Bot mirrors of Grakk ended in ≈10 s before the cuts. A game about position needs rounds long enough for position to matter (30–60 s). One damage button less helps; if rounds are still a burst race once people dodge, raise health or lower damage across the board rather than adding a mechanic.
- **Grakk's and Gochu's shoves** were paid with energy (EX) between 29 November and 1 December 2026; Shield Bash and Pinch Toss on E made them free again, and their EX became a pull and a blind (ADR 0021).
- **Is the slam enough of a payoff** now that it is the only one (0.6 s and 10 damage by default)? It decides nothing alone; it buys the follow-up. Levers if it is too little: the default stun, slam damage, more spiked walls.
- **Slam density.** Six concrete walls, the rim and the companions: is something to be thrown into within reach often enough on the classic arena, and too often on the Forge (four pillars in the middle)?
- **The Forge.** Rifts at 4 s dormant, 1.2 s warning, 0.9 s eruption, 8 damage per 0.3 s: pressure or noise? Are the pillars behind them too strong an anvil (a 1 s Long Quill stun on the rift's edge is a whole eruption)? Bots step off a rift but do not shove an enemy onto one.
- **Which lab mechanic gets the next arena?** Candidates, cheapest first: spiked walls and bumpers (a pinball arena), ice, powder barrels, portals. One at a time, each as an answer to "what happens when a body is thrown here".
- **The first quarter of energy** (a round starts at 25): is a companion on the first second right for every kit, or does it make the Hound's pin an opening move nobody can avoid?
- **The orb as a ball.** It is shoved 1.5× as far as a champion and rams for 10: should an arena be built around it (a goal, a bumper ring), now that it is the one object every kit can throw?
- Should an unused piece come back as a hazard rather than a rule: a pit as one arena's static edge, with a fall that costs health and a respawn at the rim instead of the round?
- Pacing: move speed, acceleration, projectile speed and cooldowns were set from a first playtest on the training range. Wind-up lengths are per champion and still open.
- Basic-attack snares (25%): do they make kiting or sticking too easy? Is a 1 s cancel cooldown the right price for a feint?
- Companions are summon-only now (§2.1). Does a companion that is on the field for 3–6 s per 25 energy still feel like *your* companion, or like one more ability with a model? Should the cheapest thing it does (the Wisp's sparks) go up to make the summon worth it?
- Crates are ammunition that runs out (40 HP, no respawn). Four per round is little; Lune's Ebb and Moon use them but no longer depend on them: more crates on the arena, or a crate drop during the round?
- Cairn's Boulder can be knocked on while it lies (Maul 6 m, Ram 8 m; §2.1), inside the same 5 s of cover (4 s while the command was on 6 s). Is 5 s enough to walk to it and use it more than once, or should a push give it time back? Is a shove that comes without the curl-up (announced only by the Maul's 0.32 s or the Ram's 0.22 s, with the path drawn) readable enough next to a wall?
- 2v2: a Colosseum or a Maelstrom catches two. Should allies' walls block allies?
- More companions per champion: chosen before the match, or swapped mid-match?
- 2v2 is in with bots, offline and online (two players against two bots, ADR 0017). Next: online 2v2 between people, 3v3, picking the ally's and the opponents' champions instead of drawing them.
- Snapshot rate for M2 (the sim ticks at 60 Hz; snapshots can be 20–30 Hz).
- Custom room server vs Colyseus (Colyseus state sync may fight a custom prediction model).
- Is WebSocket good enough at real-world latency, or is WebRTC needed early?
- 3D character pipeline: who makes models and animations (Mixamo, AI-generated, outsourced)?
- Final game name.

**History: bot batches before the simplification** (seven-slot kits, the breaking floor; kept for the reasoning, not for the numbers).

- Quill's bruiser kit is a first draft (November 2026). Started at 190 HP and 5.9 m/s: his bot dealt as much as the melee champions it fought and died first, winning 27% against Grakk and 5% against Cairn; at 205 HP, 6.0 m/s and a 9° fan, in bot batches (normal, 40 matches a pairing) he wins 55% against Pyra, 40% against Grakk, **15% against Cairn** (22% before Cairn's Maul started striking the ground and his bot stopped calling blows off), 57% against Lune and 57% against Gochu. His stance takes about 15 damage off a round and is used about once a round by the bot; a person who turns it to the right blow at the right time will get more out of it than that. Open: is 50% on two buttons too much in human hands (it is not in the bots'), does the Long Quill → Tumble chain hold an enemy too long, does a ring that cannot be dodged within 5 m need its 1 s wind-up to be interruptible by more than a shove, and should the stance's answer reach further than the 7 m of a quill (against ranged champions it only ever halves).
- Quill's second pass (November 2026): Quill Bed became Back Drop (a leap back first that throws), the Hoglet can be bowled with the Tumble and echoes the Quillburst, and every hit leaves a quill that the next slam drives in. Bot batches (normal, 40 matches a pairing), Quill's wins before → after: Pyra 55% → **82%** (ring-outs 5% → 26% of rounds: Back Drop and the bowled Hoglet throw a light champion into holes), Grakk 40% → 47%, Cairn 15% → 40%, Lune 57% → 55%, Gochu 57% → **80%**. He is now too strong against Pyra and Gochu in the bots' hands. Levers, in order: Back Drop's knockback (2.5 m) or its cooldown (8 s), the per-quill slam damage (3), the ball's knockback (3.5 m). Untried on purpose until a person has played the new kit: the bot lands Back Drop just short of the enemy whenever a wall or a hole is behind them, which a person under pressure will not always do.
- Cairn and Lune are first drafts, and after the Ram and the Boulder got their wind-ups the bots that play them are the weakest: in bot batches (normal, 40 matches a pairing) Cairn wins 47% against Grakk, 22% against Pyra and 60% against Lune; Lune won 17% against Pyra and 5% against Grakk with her old single-shard basic attack; with the Moonshard volley, moon marks and Ebb, and Grakk at 6.1 m/s (November 2026, 100 matches a pairing) she wins 44% against Pyra, 36% against Grakk, 59% against Cairn and 76% against Gochu. Gochu is now the weakest bot; after the Tteokbokki buff (21 dmg, 19 m/s) he wins 54% against Pyra, 15% against Grakk, 21% against Cairn, 28% against Lune: his melee ambush runs into Counter and into heavier melee kits, which a ranged buff does not fix. Cairn mirrors still end in the abyss far more than anything else. Bots do not play walls, swaps, crates or a telegraphed charge the way a person would, so these say more about the bots than about the kits: playtest before tuning.

---

## 9. Rules for Agents (Claude Code)

- `packages/sim` must never import Three.js, React or the DOM.
- All gameplay numbers live in `packages/content`. No magic numbers in sim or client code.
- Every gameplay change comes with a sim test (unit test or scripted scenario).
- The client never decides hits or damage; it predicts and presents.
- Keep the simulation deterministic for a given seed and input stream (no wall-clock time, no unseeded randomness).
- Run a headless bot-vs-bot batch (`pnpm sim:batch`) only when the user asks for one: it is slow. After balance or AI changes, suggest it instead of starting it.
- Treat `prototype/` as reference only. Do not import from it.
