# SMASH — Game Design

> A living document: what the game is and why, as it stands now. Update it when a decision changes.
> `packages/content` is the source of truth for every number. The numbers here are the ones the design reasons about;
> when one disagrees with the data, the data wins: fix the doc.

Where things are written:

| File | What it holds |
|---|---|
| `GAME_DESIGN.md` (this file) | Vision, the match, controls and feel, resources, what a kit is made of, the roster, the roadmap |
| [`MECHANICS.md`](MECHANICS.md) | Ability kinds, status effects, knockback and the slam, what is out of reach (immune, airborne, immaterial) |
| [`ARENAS.md`](ARENAS.md) | The stone arena, obstacles, fog of war, the mechanics lab, the other arenas, sudden death |
| [`champions/`](champions/) | One page per champion: its kit, its numbers, its R, its open points |
| [`ADDING_CONTENT.md`](ADDING_CONTENT.md) | Recipes: a champion, an ability kind, a companion, a shove, an obstacle kind |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Tech stack, simulation core, content as data, netcode, client, server, bots, repository layout |
| [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md) | Open design questions, how to read a bot batch, the cross-kit smoke run |
| [`WRITING.md`](WRITING.md) | How an ability's text is written, in English and in Russian |
| [`ART_STYLE.md`](ART_STYLE.md) | The approved art style for champions, portraits, icons and arenas |
| [`VFX_GUIDE.md`](VFX_GUIDE.md) | How an ability effect is made (Spine or code) and brought into the game |
| [`MODELS.md`](MODELS.md) | How a champion's 3D model, rig and clips are made |
| [`PERFORMANCE.md`](PERFORMANCE.md) | The performance contract for effects, textures and models |
| [`BATTLERITE_REFERENCE.md`](BATTLERITE_REFERENCE.md) | What Battlerite's champions do; its E button and what keeps control fair |
| [`BATTLERITE_FEEL.md`](BATTLERITE_FEEL.md) | Battlerite's numbers for moving, wind-ups, shots, shoves and telegraphs, as ratios to carry over |
| [`adr/`](adr/) | Recorded decisions |

---

## 1. Vision

A fast, top-down **arena brawler** in the spirit of Battlerite, built for **quick PvP sessions with friends**.
Send a link, a friend joins in seconds, and a first-to-three fight takes a few minutes. No install, no farming, no
levels: skill-shot combat.

In one sentence: **Battlerite from a link in the browser, where every fighter is two: a champion and the thing it puts
on the field (a companion, a spirit, a totem).**

### Pillars

1. **Skill over stats.** Aim, dodge, timing. Every dangerous ability is readable and dodgeable.
2. **Instant access.** Link to fight in under 15 seconds. Runs in the browser.
3. **Short and intense.** Rounds of about 30–90 s, matches of a few minutes.
4. **Readable from above.** Silhouettes, telegraphs and effects are designed for a top-down camera.

### Non-goals

- Public matchmaking, a ranked ladder, monetization.
- Mobile and touch controls (WASD and mouse only).
- Anti-cheat beyond server authority (rooms are for friends).

### Direction

Keep Battlerite's skill-shot core, with fewer buttons: seven a champion and one or two EX versions (the seventh is
control on E: "E is control"). Build the identity on what Battlerite does not have: **what R puts on the field** (each
champion is two: a fighter and the thing its kit plays off, "R"). Around it sit several mechanics, none of which is the
centre of the game on its own: the fight for the middle and the rim ("Objectives"), EX abilities, the arena's obstacles
and surfaces ([`ARENAS.md`](ARENAS.md)), fog of war and the **slam**: a strong shove into anything solid stuns
([`MECHANICS.md`](MECHANICS.md) "Knockback and the slam"). The arena itself is solid
([ADR 0012](adr/0012-solid-arena-six-buttons.md)); wood breaks ([ADR 0016](adr/0016-wood-breaks.md)).

---

## 2. The match

### Match flow

| Phase | Details |
|---|---|
| Lobby | A room by code or link; pick a champion (or **Random**, below), ready up. Empty slots can be filled by bots. |
| Countdown | 3 s. Each team may walk and aim, but start no button, inside its **spawn zone** (below). Over the digits: the round's number, or its stake. |
| Round | Fight until one team is dead. |
| Round end | The final blow sets off the death slow motion ("Death slow motion"), then 3 s (`rules.roundEndDelay`), then the next round. "Round won" or "Round lost" shows at once, the **round card** once the slow motion is over. |
| Match | **First to 3 round wins** (best of 5; `rules.roundsToWin`). |
| Match end | The **match score** ("Match score"), then rematch or menu. |

- **Champion selection** keeps the chosen champion in the demo fight. One to three diamonds indicate
  how demanding the kit is to play. Combos shows a weakness, a pair of moves and an interaction with
  the companion command. Pick either icon to read that skill. The suggestions describe opportunities
  an opponent can answer. Players can switch champions while comparing combos.
- **Random** is the last tile of every champion picker (the menu's, the rematch's): the champion is drawn when the match
  starts, one nobody else in it picked while there are enough, and until then nobody knows which, the player included.
  The room, the quick match's splash and the picker's tile show a question mark in the title font (the portrait's
  place in the menu stays empty); the loading screen is where
  the champion is first shown. The server draws it (as it draws the bots' champions); a match the page runs itself
  (Practice, the training range) draws it there. The pick stays random: every match draws again. The P2P rooms
  (`?p2p=1`, no server) draw it when it is picked, so there the other player sees it.
- **The spawn zone** is a half disc against the team's own wall, reaching 3 m past its spawn (`rules.spawnZone`), closed
  by a barrier of light in the side's colour that sinks into the floor on "Fight!".
- **The stake** over the countdown: **Match point** in the colour of the side one round from the match, **Final round**
  when both sides are.
- **Between rounds** what broke or moved comes back up out of the floor, the middle first.
- **The round card** shows the damage, protection and control of that round: of the round's MVP in a team fight, of the
  winner in a duel. Kills and health left are not on it: a kill is what ends a round, and health is on the bar. The
  round's new pip is ringed in gold until the fight starts again. A draw only says that the round is replayed.
- There is no kill cam replay ([ADR 0038](adr/0038-battlerite-cast-rhythm.md)).

### Match score

The score is drawn the same way in a fight (Tab) and after it: a row a figure, the two teams' bars growing apart from
its name, the viewer's on the left, each bar cut by champion (colour and face), the team's sum at its outer end and gold
for the team ahead (neither when level). The viewer's own parts are at full colour and everyone else's a little worn
down, so one's own share is found first. So a figure is compared at a glance: which team, and who in it.

The end screen opens on **Overview**: damage, protection, control and the score. Its head names every champion with the
player, kills and deaths, the earned title and the MVP; kills have no row of their own. A champion keeps its place from
round to round, the viewer next to the middle. Online names follow the match's original slots, even after changes to room
seats or rematch picks. Accuracy does not add up, so there every champion has a place of the same size, filled as far as
its own rate, and the team's figure is its hits over its tries.
Energy use and cancels describe volume. Leading a row gives no score bonus.

- **K/D.** A kill goes to the last enemy champion that hurt the one who died.
- **Damage**: dealt to enemy champions, including what a shield took.
- **Protection**: health healed on oneself or an ally, plus what one's shields and guards took off a hit, and one's own
  damage-reducing stance.
- **Control**: seconds of control on enemy champions, by the time it actually held. Each tick, a champion under control
  credits the tick to whoever put on the strongest control it is under, so a cleanse or a death ends the count and two
  at once count once. Control is weighted: stun, sleep, fear and silence count a full second; root, ground and disarm
  0.6; a slow 0.6 times its strength (a 50% slow, 0.3).
- **Score** = damage + protection + 20 a second of control + 50 a kill. The **MVP** is the best score on the winning team.

**In a fight, Tab held** shows the Overview's rows so far, over the whole match, and nothing else: what the buttons do is
on their cards ("Controls").

The screen opens on the whole match. The chips under it (**Match**, then one a round, coloured won, lost or replayed)
switch the board to that round alone; its MVP is the best score on the team that won the round. A blow during a round's
closing delay still counts for that round. The selected view stays open when switching rounds.
Five more views explain what happened without adding points or changing the MVP.

- **Combat** counts enemy champions slammed into hard surfaces, enemy wind-ups and channels interrupted by direct
  control, successful counters and enemy companions defeated. A bump against wood is excluded from slams.
  Interruptions exclude voluntary cancels and deaths. Only a triggered counter earns credit.
- **Resources** shows the time each champion held the center with no enemy present, shards taken, and energy
  spent separately on R, EX and X. Two allies standing together both count the time, even at full energy.
  A free redirect or a refunded cast adds nothing. These totals are available after the match only.

**Accuracy**, **Actions** and **Ultimate** are drawn on the same board. Press a champion in its head to bring its parts to full colour and dim the others, across views and rounds. These figures
do not change the score. An unused button displays a dash. Match percentages use the totals across all rounds.

- **LMB and RMB accuracy** count one attempt per released attack, including EX on the same button.
  The first successful enemy champion contact counts once, even for piercing shots, fans, delayed control
  or a whole volley. Hitting a companion or the orb alone earns no hit. Walls, healing casts and Spit Out
  are excluded. An interrupted wind-up never entered the denominator.
- **Counters and blocks** count a triggered counter, block or fake-out once per activation. A block
  that catches three projectiles still has one success. The Combat view keeps its narrower counter count.
- **Interrupts** are enemy casts stopped by the player. Own wind-ups cancelled with C and replaced
  by a higher priority ability are separate counts.
- **Allies saved** counts hits where a teammate survived thanks to an allied shield, guard or damage
  transfer. Self-protection, enemy bubbles and healing before or after the hit earn no save.
- **Ultimates** count casts, distinct enemy champions reached per cast, direct damage including absorption
  but excluding overkill, and effective healing. Repeated hits, including bites from Run to Ground, still add damage.
  Later attacks under a buff,
  wall impacts and secondary burns do not add to the ultimate's direct totals.

Weights in `packages/content/src/score.ts`; counted by `packages/sim/src/stats.ts` into the match state, so an online
player gets the server's numbers with the snapshots.

Why these columns: in Battlerite the per-round stats were damage done and received, healing, disables, energy, kills and
deaths, and an analysis of its data found that a team's damage taken and protection decided rounds more than damage
dealt.

### Modes

Every fight is one of three **formats**, 1v1, 2v2 or 3v3, against players or against bots. In a team format the round
goes on while anyone of a team stands. The menu offers them in three ways ([ADR 0058](adr/0058-room-formats-list-and-quick-match.md)):

- **Quick match**, the menu's main action: online, against players only, one queue per format; the server pairs whoever
  waits longest (no rating yet), draws the teams and an arena every player accepts, shows "match found" for 3 s and
  starts.
- **Rooms**: made by a player, listed for everyone or private (joined by code or link `/r/CODE`); the host picks the
  format, arena and bots. Whoever joins comes in as a spectator and takes a free seat on the team they want (as in a
  Dota lobby); nobody shuffles the teams. Against players a room starts when every seat is taken and everyone seated
  is ready; against bots when the host presses Start, a bot ally in each empty seat of their team.
- **Practice**, offline: against bots in any format (bot allies in the player's team), and the **training range**
  (below).

The menu's play area, under the champion's kit: a status line (players online and searching in the selected format), the quick
match plate (the format, the arenas the player accepts, the **Quick match** button; while it searches, the clock and
Cancel in its place), and two doors under it, **Rooms** and **Practice**, each opening a sheet over the menu (an
arrow in the sheet's head leads back; Practice takes the bar's place, doors and all). The rooms' sheet is the list of
open rooms, with the way in by a code and one button that makes a room, in a window of its own. The
player's name is a field in the top bar, kept in the browser; the menu's choices (format, arenas, practice) are kept
too. A room's lobby says what the room plays (the host's controls; a line to read for the rest), then lists both
teams side by side, the spectators under them, one main button (Take a seat, Start or Ready) and the room's chat. The champion is picked in the menu the whole time, also in a room
and while searching.

Bots come in three difficulties and play a champion drawn from the rest of the roster. Online matches run on an
authoritative server ([ADR 0051](adr/0051-authoritative-server.md); [`ARCHITECTURE.md`](ARCHITECTURE.md) "Netcode",
"Server").

**Profile** ([ADR 0068](adr/0068-accounts-and-match-history.md)): a button in the menu's corner. A player has an account
without signing up: it is made the first time they go into a room or a quick match and lives in their browser. Signing in with
Google or Discord ([ADR 0069](adr/0069-signing-in.md)) keeps it and opens it in any browser; it is offered in the profile
and never asked for. It shows the record by champion, against players and against bots apart; the record with and against each other player; the last
matches. Online matches count, Practice does not. Leaving a fight is losing it, for the leaver alone: team-mates left
behind neither win nor lose. Every champion is open to everyone from the start ("Skill over stats").

**Mastery** ([ADR 0070](adr/0070-champion-mastery.md)): twenty levels of each champion, for playing it online: rounds and
wins count, half as much against bots, nothing for a match one left. About 64 matches against players make the
twentieth, which gives the champion's epithet as a **title** ("The Wildfire"). A title is gold and stands where its player
is named: in the menu, a room, the loading screen, the score table, and over the champion while a round counts down, never
during the fight. Levels give no strength. The cup in the menu's corner opens **everyone's mastery**
([ADR 0071](adr/0071-everyones-mastery.md)): the players by experience, of all champions together or of one, with the levels
of each and the player's own place.

**Champion groups** keep every portrait visible. Each champion has one home in Melee, Ranged or Support.
Support takes priority for hybrid kits. Control is a trait shared across groups. Random draws from the whole roster.

### Training range

**Try** on a specific champion opens the range from the home screen. It is unavailable during matchmaking or
in a room. Leaving returns to the home screen with the last champion played, preserving the saved Practice tab.

No countdown and no round end. Both sides heal to full 3 s after their last hit (`training.dummy.regenDelay`), and a
fallen champion stands up 2.5 s later where it fell (`training.respawn`).

- **The player's champion** is picked in the panel too (**You**): the range restarts with it, without going back to the
  menu, and keeps its tuning, kit table, switches, the dummy's moves and the lab as they were.
- **The opponent** is picked in the panel (**Opponent**; the range restarts with it and keeps it for the session):
  - the **dummy**: 300 HP, not pickable as a champion; it stands still or strafes at 4.2 m/s, and on command it
    **shoots**: a slow shot (0.5 s wind-up, 16 m/s, 12 m, 8 damage) at the player whenever the player stands within its
    12 m and in its sight, aimed at where the player is, without lead, so dodging can be learned on it.
- **An ally dummy** can stand on the player's side (**Ally**: none or dummy; the range restarts with it and keeps it for
  the session): the same dummy at its own post (`training.dummy.allySpawn`), to try heals, shields and what passes
  through or lands on a team-mate. It heals back and stands up like the other, strafes with it, has no frame and never
  shoots; the dummy across shoots only at the player.
  - a **sparring bot**: any champion, at any of the three skills. It fights back, so the panel counts damage taken beside
    damage dealt, and it plays by a match's rules: the range's switches are the player's only.
- **Commands** (keys 1–8): **no cooldowns** (the basic attack keeps its own, so it plays as in a match) and **full
  energy**, both remembered for the next training match; dummy strafes; sudden death on or off; reset the arena; the
  mechanics lab ([`ARENAS.md`](ARENAS.md) "Mechanics lab"); **LMB reach**: basic attacks drawn on the floor, their
  wind-up and the flash of their reach, as no other match draws them (a switch of the view's alone, never sent to the
  sim, remembered for the next training match); **Shoots** (key 8): the dummy fires at the player in its reach.
- **Live feel tuning** in the side panel (`ui/TrainingPanel.tsx`), beside damage per second: **Move** and **Combat**
  (the sim's `Tuning`, deterministic), **Camera** and **Death** (the client's `ViewFeel`, presentation only), **Kit**
  (every number of any champion's kit, written into the content objects for the offline range only) and **Lab** (the
  lab's legend). Values last for the browser session and apply to training only; **Copy changes** copies them as JSON,
  to write the ones worth keeping into `packages/content` or `DEFAULT_FEEL`.

### Objectives

A round is fought over three things, and they pull in opposite directions.

| Objective | Where | What it gives | To whom |
|---|---|---|---|
| **The dais** | The middle, all round long | **2 energy a second** (`rules.energy.center`) | Each champion of the team that stands on it **alone**, the whole rate each, not shared. With champions of both teams on it, nobody |
| **The orb** | The middle, from 15 s; back 20 s after it is broken. 40 health in a duel, 50 in 2v2, 60 in 3v3 (`arena.orb`: more hands break it faster) | +20 health, +25 energy | Whoever lands the last hit |
| **Shards** | Out by the rim, from 10 s; each back 20 s after it is taken | +10 health (green) or up to 10 energy (amber) (`rules.shards`) | Whoever walks over it: a green one only if they can use all of it, an amber one unless their bar is full |
| **Essence** | Where a champion fell, while a team-mate of theirs still stands; lies there for the rest of the round | +20 health and the fallen's energy, rounded up to 25 (0, 25, 50, 75 or 100) (`rules.essence`) | A team-mate of the fallen who walks over it, while they can use any of it; never an enemy |

- **Energy does not come with time.** Time gives energy only on the dais. Everywhere else it comes from hits, healing,
  a `surge` (Efua's Spirit worn), the orb, a companion kill, the energy shards and a fallen team-mate's essence ("Resources"). Holding the middle is
  paid; hiding is not.
- **Holding is being there alone.** Living champions count, by where their centre is. A companion and the training dummy
  neither hold nor contest (a summon is not a way to block a charge). One enemy champion on the dais stops the whole
  team's charge. Each champion on it charges the whole rate: a team that brings more of itself onto the dais charges
  more, and also stands where one shove or one circle catches them together.
- **It is seen.** The dais's edge is lit in the holder's team colour, flickers pale when contested, and is a faint line
  with nobody on it. It shows through the fog: that somebody is charging is known to everyone. A charging ally's energy
  bar is lit.
- **Shards are the rim's answer to the middle.** They lie against the back of a wall, on the side away from the middle,
  two of each kind, point-symmetric (where on each arena: [`ARENAS.md`](ARENAS.md)). To get one from the dais a champion
  has to go round the wall, out of the middle's sight. A grounded champion must be missing at least 10 health to take
  a green shard. An amber shard fills up to 10 energy whenever the bar has room. At 99 energy it gives 1,
  the rest is lost and the shard starts its usual 20 s respawn.
- **How a shard looks**: a small ball of light hovering over its spot, green for health, amber for energy, with a ring
  on the floor where it is taken. While it is away only the ring stays, so the spots are learned once.
- **The essence of the fallen** (Battlerite's death orb): a champion who falls while a team-mate still stands leaves
  their energy where they fell, rounded **up** to a step of 25 (12 energy is 25, 50 stays 50), with **20 health**
  that the heal cap does not hold back (as the orb's and a shard's). Only that team takes it, by walking over it while
  it can use any of it (health it is missing, room in its bar); what does not fit is lost. Nothing else takes it away:
  an enemy cannot, so it is a reason to go back for the fallen, and a place the enemy can wait at. It lies there until
  it is taken or the round ends, or until sudden death's void (or the Press's wall) passes over it. **Why**: losing a
  team-mate in 2v2 and 3v3 is a hole that grows; the essence pays some of it back, most to the side that had banked
  energy, and puts it where the fight was, not by the rim. In a duel nobody is left to take it, and none is left.
- **How an essence looks**: a shard's ball of light, amber with a green rim (energy and health), **larger the more
  energy it holds**: as wide as a shard's empty, twice as wide with a full bar in it; its pickup circle grows with it
  (0.5 m to 1.1 m). A ring on the floor in its team's colour says whose it is. The other team's essence is drawn
  without colour (a grey ball, halo and ring): it is nothing to the one looking at it.
- **Sudden death passes over the shards**: once its zone has closed past them the fight is over the middle only, and
  when its void reaches them they are gone for the rest of the round ([`ARENAS.md`](ARENAS.md) "Sudden death").
- **Why both.** The dais and the orb reward the side that controls the middle, which is usually the side that is
  winning; alone they would only make a lead bigger. The shards pay the side that gave the middle up: a walk out to the
  rim costs the charge, and brings back health the heal cap does not hold back, or energy.
- **On the training range's lab**, which has no dais, the whole floor charges the player's champion at the dais's rate,
  so what costs energy can be tried without the full-energy switch.

Rules in `packages/sim/src/objectives.ts`, scenarios in `objectives.test.ts`, the view in `render/Objectives.ts`. How
bots play the objectives: [`ARCHITECTURE.md`](ARCHITECTURE.md) "Bots".

Open:
- More numbers on the round card, if damage, protection and control ever read as too little: wall slams (credited to the
  shover), interrupts (credited to whoever put on the control), best burst (most damage within 2 s), skill-shot accuracy
  (needs rules for fans, volleys, piercing and areas), objectives. One way to show them: damage always, plus the two
  numbers the champion did best in that round, never a zero.

---

## 3. Controls and feel

### Controls

| Input | Action |
|---|---|
| WASD | Move (camera-relative) |
| Mouse | Aim (the ground point under the cursor) |
| LMB | Basic attack (hold to repeat) |
| RMB | Signature skill |
| Space | Mobility |
| Q | Defence |
| E | **Control**: holds, moves or shuts down the enemy ([ADR 0021](adr/0021-e-is-control.md)) |
| R / middle mouse | Puts the kit's own thing on the field at the cursor ("R"); 25 energy |
| X | Ultimate (100 energy) |
| F | Cast the champion’s EX directly (25 energy). Hold for charged abilities |
| Shift + a button | That button's **EX version**, where it has one (25 energy; "EX abilities") |
| C | Cancel your own wind-up or channel; drops a bristle stance |
| Tab (held) | The match score so far in the middle of the screen ("Match score"). The frames show HP / heal cap meanwhile |
| Pointer on a slot | That button's card: what it does and its EX version. **Alt** held adds its details ([`WRITING.md`](WRITING.md) §9); a small note at the card's foot says so |
| Mouse wheel | Brings the camera in toward your champion, in a fight too; never further out than the gameplay camera while you stand, so the wide view is the same for everyone. Outside the fight a deep close-up hides the bars and the reach on the floor; in a fight they stay |
| While down | The camera is yours (free look): WASD or a left-button drag moves it round the arena, and the wheel also takes it out past the gameplay camera, to watch the rest of the round. It is your champion's camera again when the champion is up |
| Esc / P | Pause (local) / menu |
| M | Sound on or off: everything, the music too (the speaker beside the gear in the menu's corner) |
| N | Music on or off: its volume to nothing and back (heard while the sound is on) |
| Enter | Chat to your team; Shift+Enter to everyone; Tab switches the channel, Esc closes. With no team-mate both open the chat to everyone |
| 1–8 | Training range commands |

**Cast priority and queue** ([ADR 0066](adr/0066-cast-priority-and-input-queue.md)). A new press may replace a
lower tier during its wind-up. From lowest to highest the tiers are **LMB → RMB → E or X → Q or Space**.
X protects its first **0.25 s**. An active ultimate channel or volley also protects its first 0.25 s after release.
Leaving one ends its remaining effects and keeps the cost paid. A switch before release spends nothing on the
old cast. EX follows its slot. C remains a separate manual cancel. R works independently when possible.

A tap in the last **0.25 s** of a wind-up or cooldown can queue the next action. A blue key marks it.
A valid tap just before release survives the normal recovery. A queued press and held LMB never interrupt.
A new cast request replaces the queued one. A changed button drops its old request. A long cooldown, missing
energy, a prohibiting status or an empty drum still refuse a press immediately, with the existing feedback.

**The moment after a cast** (`rules.afterCast`, Battlerite's `PostCastTime` and global cooldown;
[ADR 0038](adr/0038-battlerite-cast-rhythm.md)): when an ability fires, the champion starts no other for **0.2 s**;
after a basic attack, **0.1 s** (a shot) or **0.25 s** (a melee blow, a cone or a smash). Walking is free; a press made
meanwhile waits it out. An ability with its own `recovery` keeps that instead. No two abilities go off in the same
instant, and a combo has a rhythm the other side can see.

### Movement and pacing

What makes Battlerite feel the way it does, and how it maps here. The detailed numbers, the ratios and the checklist
for an ability's timing are in [`BATTLERITE_FEEL.md`](BATTLERITE_FEEL.md).

| Battlerite | Here |
|---|---|
| Movement independent of aim; the champion faces the cursor; near-instant acceleration | The same model and Battlerite's own numbers: full speed in 25 ms, a stop in 125 ms, the same speed in every direction |
| Base speed 3.4–4.2 units/s; a ranged basic attack reaches about 2.1 s of walking | **6.6 m/s for every champion** ([ADR 0052](adr/0052-no-speed-or-weight-stats.md)); Fire Bolt reaches 11 m, about 1.7 s of walking |
| Every attack has a wind-up, walked through slower | The same. Every attack has a cast bar, every one but the basic attack a ground telegraph for its caster; the other side sees only an area cast on the ground ("Readability rules"). How much of the run each kind keeps: "Character design guide" |
| Basic shots fly at about 5× walking speed, nukes 6–9× | The same ratios: basic shots 30–36 m/s (Chanchu's wide Spitball 26), skill-shots 30–40, big ones 38–48. A shot moves at most 0.8 m a tick, which the thinnest wall and the smallest body still catch (`content.test.ts`) |
| Space: about 0.1 s cast, 8.5 s cooldown, immaterial for part of it | Blink (0.2 s, 7 s), Leap (0.55 s in the air, 8 s), the whole leap and 0.2–0.3 s of a blink out of reach ([`MECHANICS.md`](MECHANICS.md) "Out of reach") |
| A knockback leaves at 2.5× its average speed and eases to a stop | The same curve (`rules.shove.launch`): four fifths of the distance in the first half of its time, so a slam lands sooner. A pull and a carry keep one pace |
| A kill slows the game | The same ("Death slow motion") |
| `PostCastTime` and a 0.2 s global cooldown | The same ("The moment after a cast", above) |
| A press is queued within 0.25 s of the end of a cast, 0.1 s of a cooldown | 0.25 s for both, with priority for a fresh higher-tier press ([ADR 0066](adr/0066-cast-priority-and-input-queue.md)) |
| Sudden death at 1:30–2:00, orb at 20 s | Sudden death at 0:30 (rounds are short here), orb at 15 s |
| Seven abilities and two EX versions | Seven buttons and one or two EX (Ferro and Solara have two) |

Rules that follow from this:

- **Cooldown and energy are paid when the ability fires**, not when the wind-up starts. An interrupted wind-up (stun,
  a strong knockback, pull) costs nothing but the time.
- The tick rate is **60 Hz** and rendering interpolates between ticks, so input never waits more than one frame.
- **Cast cancelling (C)** aborts your own wind-up or channel. A cancelled wind-up costs nothing; a cancelled channel is
  not refunded. The cancel has a 1 s cooldown, so it is a feint, not a stutter-step. It does not work in the air
  or while gone ([ADR 0067](adr/0067-in-the-air-out-of-reach.md)): that would be a free dodge.
- **A slow fades**: it starts at full strength and wears off linearly. Slows do not stack: the stronger one at the
  moment of the hit wins.
- **A haste beats any slow.** While a haste lasts, no slow touches its champion: the slow's clock still runs, and if
  time is left when the haste ends, the slow takes hold for that time. A haste is the answer to being kited, not a
  number that a slow multiplies down.
- **A fading slow starts strong: 50–80%.** Fading linearly, it holds on average half its strength, so a fading 30% for
  1 s takes about a metre off a walk and is not felt. Battlerite's fading snares start at a standstill; ours start at
  50% (a mobility's landing, a chain's reward, a slow put on again and again: a zone's tick, a volley's shots), 60% (a
  shot on RMB, an X), up to 80% where the slow is the E's control. A flat slow stays where it is (30–50%).
- **A basic attack carries no slow** (as in Battlerite). A slow on a basic attack is a reward: an empowered hit or a
  chain's last swing. Sticking to a target, and keeping a distance, is the work of the kit's buttons
  (`content.test.ts`). The one exception, the owner's call: Chanchu's Spitball, whose spit sticks for a moment (a
  fading 40% for 0.3 s, gone before the next one lands).
- **Sound follows the key press**: every wind-up starts a quiet cue at once and the release sound plays when it fires.
  A cancelled or interrupted wind-up cuts its cue short.
- **Your own big hit kicks the camera**: a blow you land of at least 18 damage, with a direction, jolts the picture a
  little against the way it went; a smaller hit leaves the camera still. A blow of 18 or more dealt or taken by you
  shakes it, a little harder the bigger it is (18 at 0.5 m, 30 at 0.62 m, 45 at 0.77 m, at most 0.8 m), and so do slams, falling ultimates, breaking obstacles, explosions and deaths, whoever they belong to.
  Presentation only (`render/feel.ts`, the training range's Camera tab), off with `prefers-reduced-motion`.
- Copied from Battlerite besides: EX abilities, recovery health (the heal cap), the small orbs by the walls (shards).

Open:
- Mounts are not copied.
- Space wind-ups: a blink is 0.2 s at 0.8 of the run, Battlerite's 0.1 s at 0; to match it, both numbers move together.
- An E thrown to a point keeps 0.2–0.6 of the run while winding up; Battlerite's keeps about 0.25.

### Death slow motion

When any champion dies, in any mode, the whole game runs at **8%** of its speed for 0.8 s and eases back to full speed
over 0.2 s. The death that ends the round runs at **2%** for 1.6 s and 0.2 s back (Battlerite's numbers:
[`BATTLERITE_FEEL.md`](BATTLERITE_FEEL.md) §5). Sounds that start meanwhile are pitched down.

- It paces the ticks (fewer of them a second) and changes none of them, so the sim stays deterministic. Why it paces the
  ticks rather than the picture: [ADR 0020](adr/0020-death-slow-motion.md).
- It is read from the state (a champion newly dead; the round's last death is told apart by the phase, since the sim ends
  the round on the tick of the death). Whoever runs the match (the server, a P2P host, an offline client) paces its
  ticks by it; an online player slows from the snapshots, not from its own prediction, which runs ahead and could
  mispredict a death.
- The numbers live in `packages/netcode/src/pacing.ts` (`DEFAULT_DEATH_PACING`); they are tuned on the training range's
  Death tab, and every other match uses the defaults.

### Readability rules

- **Team colours**: ally cyan `#39d0ff`, enemy red `#ff4d3d`, used for the ring under the feet, telegraph outlines and
  health bars.
- **Every cast or delayed ability has a telegraph**: an outline in the team colour, a fill in the ability's colour, the
  fill's progress the time left. The outline carries it, as in Battlerite: a bright edge with a glow, a head at the
  end of a lane, a second finer ring and teeth on a circle; a held one shows its full reach at once and fills to where it would reach now; a double's copy is much fainter. The basic attack has none (as in Battlerite): it is read off the champion, its cast
  bar and its sound; its EX and Spit Out keep theirs. Nor does a melee basic attack flash its reach on the floor when it
  lands; the training range's **LMB reach** switch (key 7) draws both. Telegraphs are light (`render/telegraph.ts`), and a wind-up cut
  short (a stun, a shove, a silence; not a cancel) flashes red and fades. **The other side sees only an area cast on the
  ground** (a circle, a dome, a stripe or a shock along the floor, a wall's footprint, a blink's landing blast): that is
  where not to stand. What goes from the caster along the aim (a skill-shot, a fan, a cone, a charge's path, a throw, a
  blink's spot) is the caster's aim and is drawn for the caster alone, as in Battlerite: the other side reads the
  champion, its cast bar and its sound, and dodges. An
  ally's area is drawn at half the strength of the viewer's own and the other team's: nobody steps out of an ally's blow. A delayed area keeps a fixed
  boundary. A single clock grows towards it from inside, unless the ability supplies its own countdown.
  An opposing Solar Bloom or Flutter landing shows a dashed gold edge at the current support radius. Numbers and reasons: [`BATTLERITE_FEEL.md`](BATTLERITE_FEEL.md) §6.
- **An area that lies on the ground** (a burning trail, a puddle) says where it landed at full strength, then within
  a second settles to a faint fill and a thin edge, and nothing on it pulses: what is still to come stays the loudest
  thing on the floor.
- **Every wind-up shows on the caster**: a cast bar under the health bar (not for the basic attack), a charge glow on the
  weapon, the ability's slot lit. LMB has a small glint. RMB shows two arcs gathering around a brighter core.
  The light follows the actual charge of a held ability. In flight, RMB has a broader head and a longer trail than
  the same champion's LMB. Both stay on the projectile and leave the ground clear.
- **A counter shows on the model, and sounds the same everywhere**: while a champion stands in one, it is a hologram:
  its body goes see-through under a glowing shell, a rim in the COUNTER colour (the same for every counter, so it reads
  at a glance) with a fill, scan lines and a slow pattern in the champion's own palette, and its own motes move round
  it. Every counter is raised in 0.1 s, lasts 0.8 to 1.2 s and is stood still in, and every counter makes the same
  sounds: one held while it is up, one when it answers, one when it is broken through. It flashes when it answers a
  blow and goes out when a directed shove breaks it. A stance that holds (a bristle, a veil) is not a counter and keeps
  its own tag and drawing ([`MECHANICS.md`](MECHANICS.md) "Counters and stances"). A Fake Out's hologram is seen, and
  its held sound heard, by its own team only, as the stance is.
- **The dock's buttons are drawn in named layers**, so the key, the energy plates and the EX mark always read on top
  (CLAUDE.md, `.slot` in `styles.css`, `hudLayers.test.ts`).
- **A second press is shown while it is open** (Atrax's second leap, Tenebra's Melt cut short): the button's icon hangs
  over the champion's health bar in a ring that runs out with the window. Everyone sees it (the enemy reads that the way
  out is still there); only the owner sees the key under it (CLAUDE.md, `secondPressOf`).
- **Projectiles** draw nothing on the floor, anybody's: a shot is read off the shot itself, not telegraphed (in a 3v3, a
  circle under every shot was dozens a second).
- **Area hits** flash the exact area that was hit; ultimates announce themselves with a ring and a sound (no text over the
  head: the button's effect is read off the field).
- **Every gameplay event has a sound**, panned and attenuated by position; round-flow cues duck the rest of the mix.
  A blow of 18 damage and more carries a low thud that grows with the damage, so a heavy hit is heard as one whoever's it
  is. No two ultimates share a release. The viewer's own kill has a sound of its own over the knockout, and at a quarter
  of health the viewer hears its own heart, faster the less is left. What is big rings on in the arena; the rest is dry.
- **Health and energy are read on the champion**, not at the bottom of the screen (as in Battlerite). Over every
  champion: its name or status tag, its health in blocks, the cast bar; over the viewer's team also the energy in four
  plates. In team fights a small ivory pointer stays under the viewer's bar, even during control.
  The viewer's bar takes its place first. Overlapping bars move to a free spot with a thin line back to the owner.
  In a pack of three or more, other champions drop their names until they separate. Status words and timers stay.
  A shield beside the health blocks stays visible while another status occupies the tag. The dock is only the buttons.
- **The teams' frames**: the viewer's team down the left edge, the enemies down the right; a portrait, the name, the
  health in blocks, and for an ally the energy and a gold ring when its ultimate is ready. An enemy's frame shows its
  health even in the fog: it says how the round stands, not where anyone is. The scoreboard at the top is the round wins
  and the clock (in team matches also each team's health as a whole). Short notices for the orb and companions
  sit just below the score. Only a companion's owner sees the time until it returns. The player's portrait repeats
  hard control and a team-mate's repeats its current status, with the same word and countdown as the overhead tag.
- **Only the viewer's team's energy is shown.** How much an enemy has is drawn nowhere, so whether their ultimate is up
  is something to keep count of, as in Battlerite.
- **Nearly dead, the edge of the screen goes red** (at a quarter of health or less; still with
  `prefers-reduced-motion`): the player's eyes are on the cursor, not on the champion.
- **A full energy bar is announced four ways**: a chime, the ultimate's slot wearing a gold **Crown** while it is ready,
  a column of swirling energy round the champion (the viewer's team only), and the champion's own line.
- **Champions speak** ([ADR 0015](adr/0015-voice-lines.md); a test voiceover for Pyra so far) and **an announcer calls
  the match** ([ADR 0042](adr/0042-announcer.md); the player picks a voice or none in the settings). Rules for both are in
  CLAUDE.md and the ADRs.
- **Battle music**: a rock loop picked at random per match, lower under cues and on pause.
- **Off-screen enemies** get an edge arrow.
- **Floating damage numbers**: only for the viewer's own blows (its companion's included), the ones it takes and the
  ones on its companion, as in Battlerite: white for damage you deal, red for damage you take. A blow between two
  others is left to the health bars. Blows from one attacker on one target
  within 0.12 s show as one number, their sum; a burn, a zone or a slam keeps a number of its own.
  A number is drawn bigger the more it took, in proportion: 10 at the plain size, 20 a quarter bigger, 30 half again,
  between three quarters of it (a burn's tick still reads) and twice it (a summed volley does not cover the screen).
  A heal's green number grows the same way.
- The dais and the shards: "Objectives". Status tags: [`MECHANICS.md`](MECHANICS.md) "Status effects".

---

## 4. Resources

### Resources

- **Health**: per champion, 170–230 ("Stats").
- **The heal cap** (Battlerite's recovery health; `rules.healCap`). A heal restores health only up to **the lowest health
  the champion has had this round plus 40**; the rest of the bar is gone until the next round. So a scratch can be healed
  off whole, a beating cannot: a healer buys time, not a second health bar, and a long round still ends.
  - **What the arena gives is not held back**: the orb's 20 health and a shard's 10 raise the cap by as much as they heal
    (Battlerite's true healing), which is what makes them worth walking for.
  - Champions only. A companion has no heals, except the Lantern Moth, which gets health back when Moonpollen or Vigil feeds
    it, up to its own maximum.
- **Energy, 0–100.** Every round starts at **0** (`rules.energy.start`): nobody has R, an EX or anything else that costs
  energy until it is earned. The opening is a race for the middle: alone on the dais, the first quarter comes in 12.5 s,
  so the side that takes the centre first is the first to put its R on the field. Energy comes from:
  - damage dealt: 0.55 a point to a champion, 0.3 a point to a companion;
  - health given back to a champion of one's own team, oneself included: 0.55 a point (a healer fills her bar by
    healing, not only by hitting);
  - the dais: 2 a second to each champion of the team alone on it; the orb: 25; a gold shard: 10; a companion kill: 20.
  - Damage pays for the health it takes: a killing blow pays for what was left, not for its whole size.
  - Nothing else: no energy comes with time.
- **The bar is cut into four quarters.** A command of R costs a quarter (25), an EX costs a quarter (25), the ultimate
  costs the whole bar (100). So the bar is a choice: four commands or EX abilities, one ultimate, or something in between.
  A command also keeps its own cooldown, and an EX runs on its button's.
- **What a button costs is drawn over its slot** as plates of the same bar: one over R, four over the ultimate, one over a
  slot with an EX while Shift is held. They fill as energy comes in and light up when the cost can be paid. The HUD dims a
  slot that cannot be paid for, draws R's slot round and the ultimate's bigger and framed.

- **The heal cap is drawn**: on every champion's health bar the stretch from the health up to the cap is the health's
  colour, faint. The HUD stripes this stretch and shows both numbers on Tab. Past the cap the bar is empty.
- **Hard control** also appears on the local portrait with its time remaining. The overhead tag keeps its usual priority.
- **R** gets a gold cue for a new command when the champion has enough unreserved energy and the command is available.
  A free repeat has its own ring and hides the cost plate.

### EX abilities

As in Battlerite, a button can have an **EX version**: an enhanced or changed version of the same ability, played with
**Shift** held or directly with **F** and paid for with **a quarter of the energy bar** (`rules.energy.exCost`, 25), or
with half of it for a champion's dear one (50; [ADR 0013](adr/0013-ex-abilities.md)). It is where a kit's extra shove or second idea goes without a button of its own.

- **One or two EX per champion**, on two different buttons of the five on a cooldown (LMB to E), never on R or the ultimate,
  which are paid with energy already. Today Ferro, Solara and Trill have two and everybody else one. A second is not owed to a kit: it is
  added for an idea the kit has no button for.
- **One of the two may cost 50**, half the bar; the other costs 25, and so does the EX of a champion who has only one. 50 is
  half an ultimate or two commands of R, so it buys something that turns a fight by itself (an answer to a kit it
  otherwise loses to, a save, a way in), not the 25 one with bigger numbers. Solara's Sunfall is the first.
- **F casts one of them**, the other is on Shift alone (`shiftOnly`): for Ferro F is Crosscut, and Remanence is Shift +
  Space; for Solara F is Comet, and Sunfall is Shift + Space; for Trill
  F is Arpeggio, and Sforzando is Shift + Space.
- **Same button, same cooldown.** Whichever version is played, the button goes on its cooldown. The energy is paid when
  the ability fires (a cancelled or interrupted wind-up costs nothing). Where the button's cooldown is too short to hold
  the EX back (a basic attack's), the EX has a timer of its own (`exCooldown`): Fanfire's 6 s. With Shift held its slot
  counts the timer down.
- **An EX that cannot be paid for does not start**, and the base version is not played in its place: the player asked
  for the other one. A button without an EX plays as ever with Shift held. A held LMB repeats the base version.
- **Energy a wind-up is about to take (an EX's, the ultimate's) is spoken for**: a command of R cannot spend it meanwhile.
- **In the interface** a gold EX mark signals availability in combat. With Shift held the slot, in a
  fight or in the menu, shows the EX version. An EX has no icon of its own: its button's icon lit up.
- **In data** an EX is a whole ability under its base one (`ability.ex`, built with `withEx`), with its own id, name and
  description and whatever it changes. Recipe: [`ADDING_CONTENT.md`](ADDING_CONTENT.md).

| Champion | Button | EX | What it changes |
|---|---|---|---|
| Pyra | Shift + Space | **Flash Fire** | The Blink lands in a blast: 6 damage and a 3 m knockback within 2.5 m |
| Grakk | Shift + RMB | **Hooked Axe** | The axe also drags whoever it hits 3 m toward him |
| Borza | Shift + RMB | **Barbed Bolt** | A fast bolt, never drawn, in place of the draw: 8 damage and a `bleed` that ticks twice as often while the enemy walks |
| Krom | Shift + Space | **Landslide** | The Ram reaches 11 m instead of 8, and no control stops it from wind-up to end |
| Lune | Shift + RMB | **Undertow** | A wider Ebb with 3.5 m base knockback. Applies three stacks of light before the shove for a total of 5–6 m on champions |
| Gochu | Shift + E | **Crab Slide** | Slides up to 4 m first; the first enemy in his way is thrown over him, 1.5 m further than the Pinch Toss |
| Hystrix | Shift + Q | **Barbed Bristle** | A hit in the back loses 90% of its damage and is answered with a Long Quill (14 damage, nailing to a wall within 2.5 m), at most once per 0.6 s |
| Tala | Shift + LMB | **Fanfire** | The whole drum at once, 6° apart, as one blast: 8 damage, knockback 4.5 m point-blank down to 1.5 m at 8.5 m |
| Phalena | Shift + RMB | **Moonburst** | Trades the healing cloud for a blast with 16 damage and a 3 m knockback away from the centre. Spends the lantern’s charges inside for 2 more damage each |
| Jana | Shift + Q | **Double Bluff** | The Fake Out's hit also leaves a cloud that blinds enemies within 3 m for 2 s |
| Chanchu | Shift + Space | **Hitchhiker** | Belly Flop 1 m further; allies within 2 m ride along in his mouth and land beside him, and he and they get a 20 shield for 2 s |
| Tenebra | Shift + RMB | **Short Wick** | The Hex Candle burns down in 1.5 s instead of 3 |
| Atrax | Shift + Space | **Wallrunner** | Both leaps count as off a wall: 3 m further, landing with 10 damage and a steady 50% slow for 1 s, without a stun |
| Senba | Shift + Q | **Return to Sender** | The Pleat keeps what it swallows, gates or not; when it closes, the shots fly back out as hers |
| Trill | Shift + RMB | **Arpeggio** | Aria goes on jumping between enemies and allies, three landings at most: 16 / 12 / 8 damage or 14 / 10 / 6 health |
| Trill | Shift + Space | **Sforzando** | Before Flutter leaves the ground, enemies within 3 m take 8 damage and a 4 m knockback |
| Zari | Shift + RMB | **Cross Stitch** | Adds two temporary needles on opposite sides of the cursor, even without planted needles |
| Solara | Shift + RMB | **Comet** | Throws her hammer to the cursor, up to 10 m: 12 damage. It lies there for 2 s, then flies back to her for 14 damage and a 3 m knockback toward her. She has no basic attack meanwhile |
| Solara | Shift + Space | **Sunfall** | 50 energy. A leap up to 9 m in place of the dash: 20 damage and a 3 m knockback within 3 m |
| Ferro | Shift + RMB | **Crosscut** | Two discs meet at the cursor up to 13 m away for 10 damage each. Each returns for 4 damage |
| Ferro | Shift + Space | **Remanence** | Both ends of the blink apply `magnet` for 2.5 s and knock enemies within 3 m back 2.5 m. Both can cause a wall slam. |
| Varga | Shift + Space | **Puppeteer** | In place of Possession's stun she walks the enemy by her own movement keys for up to 1.5 s, at their own pace; no damage |
| Rosmar | Shift + RMB | **Keelhaul** | The catch is thrown over him to land 4 m behind him; the Anchor swings a full circle |

---

## 5. Kits

A champion is **its health plus a kit of seven buttons**. Data lives in `packages/content/src/champions/<id>.ts`; each
champion has a page in [`champions/`](champions/).

### Stats

| Stat | Meaning | Range |
|---|---|---|
| `hp` | Health pool | 170–230: 170 the frailest (Pyra, Lune), about 190 average, 220–230 the toughest (Rosmar, Krom) |
| `radius` | Collision and hit radius | 0.7 m (Chanchu 0.75) |

Every champion runs at `rules.movement.speed` (**6.6 m/s**; the stone arena is 36 m across) and is shoved the distance on
the ability: speed and weight are not stats ([ADR 0052](adr/0052-no-speed-or-weight-stats.md)). A champion's mobility is
its buttons, which the enemy sees and can play around. A tougher champion pays in reach, in its escape (shorter, or on a
longer cooldown) or in damage, not in a slower walk.

No hidden stats (armour, crit, attack speed): the same hit always takes the same number off. Damage reduction exists
only as a visible, timed status (`guard`, a bristle stance; [`MECHANICS.md`](MECHANICS.md) "Status effects").

A health bar is cut into equal blocks of about 50 health (`healthBlocks`), so an amount is read off it by counting.

### Names

A champion's name is the name of a person, not a word for what the champion does (Pyra, Grakk, Gochu, Lune). A name that
is a common word reads as a button, and a roster of them reads as a list of verbs.

- **Not a common English word, and no word of its own kit**: not the name or part of the name of one of its abilities or
  its R (a champion named Quill beside its Quill Spray is the mistake).
- **Rooted in what the champion is drawn from**: borrowed or bent from a word of its creature, craft or culture, so it has
  a story behind it but no meaning a player reads off it. Gochu is the Korean for chili pepper; a paper sorceress whose R
  is a Crane is Senba, from senbazuru, the thousand paper cranes. Prefer a root the roster does not already draw on.
- **Told apart by ear**: no two champions share both their first sound and their number of syllables, and no two rhyme.
  The roster mixes lengths, one to three syllables; a few champions (about one in five at most) carry a title before the
  name, where the title is part of who they are. At most 13 characters with the space, to fit the team frame and the line
  over the health bar.
- **Read one way by an English and a Russian player alike**: no sound either language lacks, no spelling with two obvious
  readings. A name stays English in every language ([ADR 0037](adr/0037-interface-languages.md)).
- **Renaming a champion changes its `name` only.** The id is a key for files, assets and saves and stays as it was, so
  several ids are older names: `fold` (Senba), `hush` (Phalena), `latch` (Atrax), `gulp` (Chanchu), `haul` (Rosmar),
  `quill` (Hystrix), `tally` (Tala), `wick` (Tenebra), `feint` (Jana), `cairn` (Krom).

### Slots

Every kit fills the same **seven slots**, and a slot means the same thing on every champion: a player who knows one
champion knows where the escape and the answer are on all of them, and an opponent knows what to expect. These are strong
defaults, not laws: break one only when the kit still has an escape, a defensive answer and a way to move an enemy.

| Slot | Key | Role | Usual forms | Typical cooldown |
|---|---|---|---|---|
| primary | LMB | Basic attack: spammable, the main energy source | projectile, melee cone, ground smash | 0.2–0.7 s, after a 0.15–0.4 s wind-up |
| secondary | RMB | **The heavy hit** and the kit's signature: a landed shot wins a trade by its damage ("RMB is the heavy hit") | heavy projectile, a shot that carries a status, a shove or a pull, bash, raised wall | 4–6 s for a shot, up to 7 with a shove or a pull |
| mobility | Space | Escape or repositioning, and the kit's dodge ("How a kit dodges") | blink, leap, charge, scurry, roll, recoil | 5.5–9 s |
| q | Q | **Defence**: the answer to the enemy's move | counter, a frontal shield, shield with a shove, brace, veil, a stance that guards one side, a well that eats shots, a purge with a sprint, a shove placed at a point after a short delay | 9–10 s |
| e | E | **Control**: holds, moves or shuts down the enemy ("E is control") | delayed area with a status, control shot, grab or shove, zone or wall that leaves a status | 7–10 s |
| companion | R / middle mouse | Puts the kit's own thing on the field with one command ("R"); 25 energy | sentry, pounce, roll, post, well, mine, lantern, fork, circle, gate, rider, double, stake | 10–15 s |
| ultimate | X | The whole energy bar (100) | big area, channel, ring of walls, ring of quills | none |

Why seven and not more: a kit whose buttons, and the thing on R, play off each other has more to do between cooldowns
than a kit where two buttons do the same job; and the game is meant to be picked up from a link in fifteen seconds.

**Where the knockback sits** is a choice, and every kit can move an enemy ([`MECHANICS.md`](MECHANICS.md) "Knockback and
the slam"; `content.test.ts` lists the exceptions with their reason): on RMB (Pincer, Crease, Ebb; the Long Quill nails instead), on the defensive Q as a
"get off me" (Flame Shield) or placed at a point, which way it throws chosen by where it is laid (Repulse), on Space (Ram, Tumble, Kickback), on E (Shield Bash, Pinch Toss, Fault Line), on
R (Boulder, Ticker, Anchor) or on the EX (Flash Fire, Fanfire).

### RMB is the heavy hit

An RMB shot is the kit's heavy hit ([ADR 0062](adr/0062-rmb-is-the-heavy-hit.md)): landed, it wins a trade by its damage
alone, at least two basic hits' worth, whatever else it does. What makes it the kit's signature (a shove, a pull, the
thing on R, a status) stays and is paid for out of its damage and its cooldown. Battlerite's RMBs are read in
[`BATTLERITE_REFERENCE.md`](BATTLERITE_REFERENCE.md) §8; its timings in [`BATTLERITE_FEEL.md`](BATTLERITE_FEEL.md) §3.

**The budget**, by what the shot carries besides its damage (health is 170–230):

| It carries | Damage | Wind-up | Move while winding up | Cooldown |
|---|---|---|---|---|
| Nothing (it may pierce) | 24–30 | 0.8–1.0 s | ×0–0.2 | 5–6 s |
| A status: a burn, a slow, a doom, a mark | 18–24 | 0.6–0.8 s | ×0.2–0.3 | 4–6 s |
| A strong shove (2.25 m and up) | 16–20 | 0.65–0.8 s | ×0.3 or less | 6–7 s |
| A pull | 14–18 | 0.6–0.7 s | ×0.3 | 6–7 s |

- **Range 12–14 m**, about 1.25× the kit's basic shot (Battlerite's ratio); **speed 38–48 m/s** (48 is the cap the wall
  test holds, `BATTLERITE_FEEL.md` §4).
- **A shot that combos runs faster**: an RMB that only pays off on a status already on the target, or that its basic
  attacks make ready sooner (Cleave's cut off Axe Throw), may sit on 3–4 s.
- **No two RMBs share a shape.** A strong shove stays on an RMB where the kit is built on it (Senba's gates, Lune's light,
  Jana's Double); elsewhere it is earned, by a status already on the target or a wall behind it (Battlerite's Storm Mace), or
  sits on another button. Two EX versions are not the same change ("the same shot, pulling").
- **Outside the budget**: an RMB that is not a shot (Krom's Fault Line, Atrax's Dragline) and a support's heal, which keep
  4–8 s and are judged on their own.

Every RMB shot is on it (December 2026), each page giving its numbers and where it leaves the table and why
(Gochu's Tteokbokki deals less because it splashes every enemy within 2 m; Hystrix's Long Quill is short, a nail for
his close range; Tala's Longshot reaches 17 m from a standing wind-up). Lune keeps Ebb on a 5 s cooldown to follow up her light with a strong shove. Krom's Fault Line, Atrax's Dragline and the two supports' heals stay outside it.

### Descriptions

An ability's `description` says exactly what it does, in the rich-text markup of `packages/content/src/rich.ts`, plain,
as a referee would say it. How it is written, the word list and the Russian: [`WRITING.md`](WRITING.md),
[ADR 0045](adr/0045-plain-descriptions-in-metres.md).

- **Every number is a `{value}`** with its unit (`{0.8 s}`, `{11 damage}`, `{25%}`), a status is `[stun]` (drawn as its
  tag), a mechanic or another ability or companion is a `*term*`. `content.test.ts` checks every value against the
  champion's data, so a balance change that forgets its description fails the tests.
- **A distance is a value in metres**, `{8 m}`, held to the ability's own distances (exactly or to the half metre). A
  description that names its *Knockback* gives how far it throws; a shove under 2.25 m says `{weak}` before it (it
  cannot slam, unless Lune's light carries it past the line).
- **It fits four lines** of the menu's ability panel (`DESCRIPTION_MAX_LENGTH`), so the menu does not jump between
  abilities. The same text is the card over a hovered slot in a fight and the head of its row on the kit sheet.
- **What does not fit is on the kit sheet** (`details`, up to five lines a button: [`WRITING.md`](WRITING.md) §9): every
  interaction a player can use. In a fight the same lines are on the card over a slot while Alt is held, one button at a
  time. In the menu Tab opens the sheet over the portrait (or the "Details" button by the name; Tab or Esc closes it,
  Shift+Tab gives Tab back to the page's focus).
- **Lead with what the player does and what it does to the enemy**, then the conditions (a wall, the thing on R, the
  floor).
- **What works with R is shown, not written.** Under a button's description the interface says what it works with
  (`Works with: Anchor` under the Harpoon, `Works with: Harpoon` under the Anchor), both ways, read off the data
  (`packages/content/src/links.ts`, `COMPANION_LINK_FIELDS`); a link only the code knows is named once in the
  companion's `CompanionDef.links`. So a description says *what* the button does to the thing ("Into his *Anchor*: …")
  and spends none of its lines on "works with". A new data field that reads the companion goes in
  `COMPANION_LINK_FIELDS`.

### E is control

E holds, moves or shuts down the enemy ([ADR 0021](adr/0021-e-is-control.md); held by `content.test.ts`). In the layout
of "Slots" it is the seventh button: on a cooldown of 7–10 s, never on energy, always with a wind-up the enemy can see.
One kit is let off on the owner's call, named with its reason in `content.test.ts` (`NOT_CONTROL`): Lune's Moonring
leaves `light`, a setup for the shoves of the rest of her kit, and holds nobody.

Why control: a button whose job is "strike or area skill" becomes a second copy of another button. Without control on a
button, kits pay energy for every shove and the roster's hard control is only the slam, the counters and the ultimates.
Battlerite gives every champion seven buttons, and its E holds, moves or shuts down the enemy in 24 of 28 kits
([`BATTLERITE_REFERENCE.md`](BATTLERITE_REFERENCE.md)).

**What an E is.** Anything that takes control of the enemy or of where they stand: a `stun`, `root`, `silence`, `fear`,
`sleep`, a petrify, a knockback or a pull, a debuff (`weaken`, `blind`), a delayed area that leaves a status, a zone or a
wall that slows or bends what crosses it. Not a second poke, not a second escape, not a second defence.

**The control budget** (read out of what keeps Battlerite's control fair, [`BATTLERITE_REFERENCE.md`](BATTLERITE_REFERENCE.md) §4):

1. **Unconditional hard control is short**: a `stun`, `silence` or `root` that lands for free holds for at most about
   1.2 s.
2. **Long control breaks.** Anything that holds for 1.5–3 s ends early: on damage (`sleep`), after a set amount of damage,
   or when a shield on the victim breaks (petrify). The attacker chooses between damage now and position for the whole
   time; that choice is the play.
3. **The longer it holds, the longer it is announced**: control of 1.5 s or more comes out of a delayed area of at least
   0.7 s, or a skill-shot with a wind-up of at least 0.5 s. A quick shot carries short control.
4. **Hard control is best earned by a condition**: a wall (the slam does this for every shove), a status already on the
   target, or the enemy's own mistake (a press it punishes, an area that stuns whoever walks out of it). A silence the
   enemy presses into (a jinx's) may hold up to 2 s (`content.test.ts`).
5. **One button, two steps** is welcome: a small circle that roots and then a wider one that silences; a seed that nudges
   on hit and stuns when it blooms.
6. **Control of shots counts**: a zone that slows, turns or swallows enemy projectiles controls a ranged kit as a root
   controls a melee one.
7. **Its shape is its own in the kit**: not a second shove of the RMB's shape, not a second delayed circle beside the
   ultimate's. It plays with the thing on R or the arena where it can.

**The E of each kit** (details on the champion pages):

| Champion | E | Control |
|---|---|---|
| Pyra | Firewall | a stripe that burns and slows whoever crosses it; kindles her shots and her Wisp |
| Grakk | Shield Bash | knockback 3 m; on an enemy under a `slow` (his axe's) also `stun` 0.5 s |
| Borza | Snare | a jaw trap, hidden once armed: `root` 1 s and `bleed` on whoever steps on it |
| Krom | Raise Wall | two charges of solid cover that blocks movement and shots for 3 s |
| Lune | Moonring | none of its own (the owner's call): a pool for 3 s that hurts and adds a stack of `light` every 0.5 s, so her shoves carry further |
| Gochu | Pinch Toss | a throw over himself, 2.8 m behind him |
| Hystrix | Quill Rain | a delayed area: `root` 1 s |
| Tala | Lasso | a shot: `tied` 2 s by 8 m of wire; going further snaps it into `root` 0.75 s |
| Phalena | Lullaby | a delayed area with 2 s of `sleep`. Any damage breaks it. Her own Mothdust can wake a champion for 20 damage |
| Jana | Lure | a shot: `lure` 1.2 s, toward her Double |
| Chanchu | Bog | a delayed area: `slow` and `ground`; a second in it on end sinks into `root` 0.8 s |
| Tenebra | Jinx | a shot: `jinx`, ending in a `silence` if they press |
| Atrax | Silk Spray | a cone: a fading 80% `slow` |
| Senba | Paper Frog | a delayed area: `frog` 2 s, takes 25% more damage and breaks at 20 damage |
| Trill | Tacet | a shot: a 40% `slow` 2 s and `lento` 50% 3 s |
| Solara | Solar Flare | a delayed flash that limits sight to 2.5 m for 1.5 s |
| Zari | Sealed Lips | a delayed circle plants one needle, pushes enemies 2.5 m away from it and silences them for 1 s |
| Varga | Open Wound | a shot: knockback 4 m up close, 1.5 m from 8 m, and a `wound` 3 s her side heals from |
| Rosmar | Tangle | a shot: `ground` 2.5 s and a fading slow |

### R

**R puts something on the field** ([ADR 0036](adr/0036-r-puts-something-on-the-field.md)). It is not necessarily a
companion in the literal sense. As a rule it sets something down in the arena: a creature, a spirit, a wisp, a totem, a
thing. Whatever it is, it has **a body on the field** (it stands, hangs or lies somewhere, both sides see it, and as a
rule it can be hit) and **properties of its own that the champion's other buttons combine with**. A hound that pins, a
moon that pulls, a tuning fork that hums and a glyph circle round a cluster of votive candles are the same slot. The code calls it *the
companion*: the slot is `companion`, its data a `CompanionDef`, its ability kind `companionCommand`.

It is half of the game's identity. It is **an extension of the player's kit, not a second fighter**, so a duel stays a
duel. What makes it more than one more ability with a model is that it **leaves something on the field the other
buttons use**: a wall to slam into, a ball to knock on, a lens to shoot through, a pin, a pull, a mine, a gate.

- **It is not on the field until it is summoned** ([ADR 0005](adr/0005-player-slots-and-summoned-companions.md)). R
  makes it appear by its owner; it carries out its one command at the cursor, and it leaves. Nothing follows the champion
  around: what is on the field is what somebody chose to put there.
- **A command costs 25 energy** (a quarter of the bar) and has a cooldown of **10–15 s** ("Character design guide"). A
  round starts with none, so the first command is earned: on the dais or by hits. One already out can be given the command
  again: it goes on from where it is.
- **It is vulnerable while out**: it has health and can be killed. Then it cannot be summoned for **15 s** (Solara's disc: no wait but R's cooldown, `CompanionDef.respawn`), and the killer
  gains **20 energy**. Enemy companions are valid targets for every ability, and they block enemy shots, so a summon is
  also a shield.
- **At least two distinct slots among LMB, RMB, Space, Q and E interact with R**, counted by what the data makes them do (a
  split, a push, a launch, a feed, a hook), not by a combo any root or any wall would give. The interface shows these
  links as "Works with" ("Descriptions"). Base and EX count as one slot.
- **Keep R and the ultimate independent.** R costs 25 energy and X spends the full 100. Players rarely have enough
  energy to use both while R is active. Neither ability should grant the other a special effect or bonus. Ordinary
  arena rules still apply, including collisions with solid cover.
- **Budget**: what R puts on the field deals at most about 20–25% of a champion's total damage.
- **If it lies there as something solid, it says what it is made of** (`CompanionDef.cover`;
  [ADR 0041](adr/0041-solid-bodies-and-strong-shoves.md)): hard (a slam), soft (a bump), springy; spiked or not.

| Companion | Owner | Command |
|---|---|---|
| Wisp (flies) | [Pyra](champions/pyra.md) | holds a point 6 s as a sentry, shooting sparks |
| Hound | [Borza](champions/borza.md) | sprints to a point and pounces, the harder the longer its run, with a `fear`; R again sends it to a new point; then fights 4 s |
| Standard | [Grakk](champions/grakk.md) | planted up to 3 m away, stands 5 s as hard cover; within 5 m of it his side has 20% guard and 20% haste |
| Boulder | [Krom](champions/krom.md) | curls up while R is held, then rolls, bouncing off walls; lies as cover 5 s |
| Moon (flies) | [Lune](champions/lune.md) | a gravity well 4 s: pulls enemies and crates, bends and orbits her shots, traps enemy shots until release |
| Kimchi Jar | [Gochu](champions/gochu.md) | stands as cover 4 s; Side Scuttle hides him in it (untouched, healing), Space again climbs out in Broth Steam; Pinch Toss throws it 7 m (12 damage, stun); broken, it spills brine |
| Hoglet | [Hystrix](champions/hystrix.md) | curls up at a point 5 s as spiked cover |
| Ticker | [Tala](champions/tala.md) | a thrown mine: lies 0.5 s, then runs at the nearest enemy and blows up |
| Core (flies) | [Ferro](champions/ferro.md) | slows enemies within 4 m, catches returning discs and grants 3 shield per catch for 3 s when recalled or expired |
| Lantern Moth (flies) | [Phalena](champions/phalena.md) | hangs 6 s; her dust feeds its healing light, Moonburst spends its charges |
| Double | [Jana](champions/jana.md) | she splits in two where she stands; the copy stands 5 s |
| Tadpole (flies) | [Chanchu](champions/chanchu.md) | rides an ally 4 s in a bubble that takes their damage; half of what is left of it heals them |
| Votives (flies) | [Tenebra](champions/tenebra.md) | candles set down in a glyph circle 3 s: the first enemy to cross its line is stunned |
| Grapple Stake | [Atrax](champions/atrax.md) | an iron post driven into the floor for 5 s: a wall he perches on ([ADR 0049](adr/0049-a-grapple-stake.md)) |
| Crane (flies) | [Senba](champions/senba.md) | instantly takes Senba to the far gate and holds both gates open for 5 s |
| Fork | [Trill](champions/trill.md) | stands 6 s; its hum gives tempo, a Note through it rings a pulse |
| Second Sun | [Solara](champions/solara.md) | stands for 7 s, linked to every champion of its side within 4 m, her too, and takes half of their damage on its own 35 health. Works with RMB and Space, which heal it |
| Shuttle | [Zari](champions/zari.md) | stands 6 s as hard cover, splits shots, returns needles and anchors a blink |
| Anchor | [Rosmar](champions/rosmar.md) | thrown along the ground: stuns and shoves the first enemy, lies as cover 6 s |
| Spirit (flies) | [Efua](champions/efua.md) | hangs 5 s, sits 3 s: sits on the fighter it lands on or that comes near (an enemy, within 3 m, is weakened; she or an ally is hastened and gains 5 energy a second), or hangs; her Dread bursts round it, her Spirit Rush leaves from it while it hangs and her Shroud goes to it; further than 15 m from her the link snaps and it is gone |
| Bat (flies) | [Varga](champions/varga.md) | patrols a 4.5 m circle for 5 s, bites the first enemy there three times, then carries the blood to one of her side; shot down on the way, it brings nothing. Possession takes her into it: 3.5 s as a fast ranged Blood Orb fighter, 70% flight pace on cast; a clear endpoint within 3 m calls the bat to meet her |

The **Owl** has no champion: a flying sentry that sees veiled champions within 6 m, kept in
`packages/content/src/companions.ts` with its model and a test.

Open:
- Existing R–X interactions to remove in future kit passes (tracked in `content.test.ts`):
  Hystrix's Hoglet fires another ring, Tala's Drumfire moves her mine, Phalena's Vigil feeds her lantern
  and Ferro's core catches Singularity discs. Hystrix also needs a second
  regular interaction alongside Tumble before the redesign is complete.
- The Hoglet buys the most a quarter of the bar buys in the roster (spiked cover, a launched ball, a second ring for the
  ultimate). Its first lever is pulled: the spike bonus of a slam into it is 10 and the
  ball hits for 10; if it is still too much, the next is the ball's knockback (3.5 m → 3 m).

### How a kit dodges

A dodge is a moment when the champion is not there to be hit: a shot flies on, a blow and a blast miss, a burn does not
tick, no control takes hold ([`MECHANICS.md`](MECHANICS.md) "Out of reach",
[ADR 0067](adr/0067-in-the-air-out-of-reach.md)). Every kit picks one form for its Space; the form decides the rest.

| Form | Out of reach | Now | Cooldown |
|---|---|---|---|
| **A jump** (*Airborne*) | All of it, from the take-off to the landing: never tuned apart from the air time | 0.4–0.55 s: Leap, Belly Flop, Pounce, Flutter, Bound, Kickback | 6–8 s |
| **A teleport** (*Immaterial*) | 0.2–0.3 s round the move, never its first moment (it can be interrupted there) | Blink, Flit, Slip Stitch, Shroud, Disassemble, Switch. Slip (0.6 s) and Moonbeam (0.7 s) are the owner's exceptions | 6.5–8.5 s |
| **A dash that only gets away** (*Immaterial*) | A moment in its middle, up to 0.2 s | Side Scuttle | 6 s |
| **A dash through bodies** (*Immaterial*) | All but its first and last 0.05 s. It strikes in passing, but weakly, and it is paid for by the cooldown unless a friend is on the way | Sunrise, 0.25 s (Battlerite's Intervene, the owner's call) | 7 s |
| **A move whose body is the blow** | None: it is there to be met | Ram, Tumble (its guard instead), Belly Slide | 7–8 s |
| **Into a body** | Nothing on the way: the lunge is there to be hit. All of it once she is inside somebody | Possession, up to 1.5 s in a friend, 0.6 s in a foe (1.5 s as a Puppeteer), 3.5 s in her Bat, out sooner at its key ([ADR 0073](adr/0073-a-champion-inside-another-by-its-own-lunge.md)) | 10 s |
| **Going under** (`[invulnerable]`) | Not a dodge: it stands there and shots are spent on it. For a protection longer than a moment | Melt, 1.2 s | 9 s |

- **A jump is a defence, whatever button it is on.** Its price is the cooldown. On a button that also strikes (Fault Line:
  0.64 s in the air and a stun) it is dearer than either alone, starts with a moment on the ground when it can be
  stopped, and is counted beside the kit's Space and Q ("One hard defensive tool").
- **Too strong? Shorten the air time or raise the cooldown.** Never let a champion be hit while the model is in the air:
  the player sees a jump and reads a dodge.
- **It is punished where it lands.** The landing spot is chosen at the press, and the champion is there to be hit the
  moment it is down: the landing blow does not come with protection.
- **No free dodge.** From the moment it is out of reach, a wind-up cannot be cancelled or switched for another button.
- **A teleport that hides which one is real** (Jana's) is out of reach before the move, not after it: fading back in would
  give her away.
- **Being thrown is not a dodge.** An enemy tossed or held overhead can be hit; an ally thrown by a friend, or anyone off a
  jump pad, is Airborne.
- **Never use `invulnerable` for a jump or a teleport.** The three are different promises to the one shooting: IMMUNE
  says "do not waste it", a jump and a teleport say "aim where they land".

### Character design guide

Rules for inventing a champion. How one is drawn is in [`ART_STYLE.md`](ART_STYLE.md); the steps to add one are in
[`ADDING_CONTENT.md`](ADDING_CONTENT.md).

- **Anyone can be a champion**: beasts, constructs, spirits, undead, things with too many arms, as long as the
  silhouette reads from the top-down camera.
- **Start from one sentence**: what this champion does to the enemy's position. "Keeps them away and punishes where they
  stand" (Pyra), "catches up and doesn't let go" (Grakk). The kit, the thing on R and the look follow from it.
- **Fill the slots by their roles** ("Slots"): a new champion should feel familiar under the fingers in the first ten
  seconds.
- **No two buttons that do the same job.** A second delayed blast, a second shove of the same shape, a second poke:
  every slot has a named job. Depth comes from what the buttons do to each other and to the thing on R, not from their
  number.
- **E is control, inside the budget** ("E is control"): short when it is free, breakable when it is long, announced in
  proportion to how long it holds, best earned by a wall, a status or the enemy's mistake. Look at how Battlerite's E's
  do it first ([`BATTLERITE_REFERENCE.md`](BATTLERITE_REFERENCE.md) §2).
- **No button that depends on a resource that runs out.** Crates break and do not come back; a skill that does nothing
  without one is a dead slot for the rest of the round. Let objects *add* to a skill (the Ebb sends a crate on), never
  *gate* it.
- **Give the kit a way to move an enemy** and decide what it combines with: a wall (the slam), something R leaves lying,
  a rift, the zone, a delayed area ([`MECHANICS.md`](MECHANICS.md) "Knockback and the slam"). A knockback with nothing to
  push into is a wasted button, so the kit should also have a way to get the enemy near a wall, or to bring one.
- **Decide whether a shove is strong or weak, and say it.** A shove of 2.25 m or more slams into what is hard and bumps
  into wood; a shorter one is only stopped there, and its description says `{weak}` (Lune's light adds 0.5 m a stack
  and can make it strong: that is what her short shoves are built on). Weak is for a shove that makes
  room and nothing else (a peel on a short cooldown, a nudge on a basic attack, a blow that only answers being struck);
  strong is for the one the kit's wall play is built on, and it is paid for like one: a wind-up, a cooldown, a telegraph.
  Pick the job first, then a distance well inside its band, never just over or under the line. A shove with a `falloff`
  is strong only as far as its distance holds (Fanfire), which is worth designing on purpose.
- **Decide how the kit dodges** ("How a kit dodges"): a jump, a teleport, a dash that gets away, or none, and then what it
  has instead.
- **One hard defensive tool, not two, unless defence is what the champion is.** A kit with a counter and a shield and an
  escape has no weakness to play around. A veil counts as the defensive tool. A champion whose concept is defence may
  have two defensive buttons (Hystrix: a stance and a guarded roll), if the kit names what its defence does *not* cover
  and the rest of the kit does not cover it either.
- **Walking while winding up** (`castMoveMultiplier`, the share of the run kept during the wind-up, from Battlerite's
  `MoveSpeedFractionCasting`: [`BATTLERITE_FEEL.md`](BATTLERITE_FEEL.md) §3). **The harder a button hits, the stiller it
  is thrown**, so a shot costs ground and a heavy one can be seen coming and punished. Held by `content.test.ts`:
  - **A ranged basic shot** (its EX and Chanchu's Spit Out included) keeps **0.2** of the run; **0.1** from 10 damage
    landed on one target by one press; **0** from 14 damage, or for any shove or what can be one. A fan's shots count
    together, a volley's shards one by one. A melee basic attack keeps 0.75–0.85 (Battlerite's 0.8): it has to stay on
    its target; Hystrix's spray keeps 0.6.
  - **An E shot** keeps **0.1** when it takes the enemy's walking (root, fear, lure, a throw into a wall), **0.2** when it
    is soft (a slow, ground, a jinx): Battlerite throws its control standing still.
  - **An ultimate** with a wind-up is wound up standing still (**0**): it is the hardest thing a kit does.
- **Build control from the status table** ([`MECHANICS.md`](MECHANICS.md) "Status effects") before inventing a status.
  Hard control (`stun`, `silence`) on anything but a telegraphed or punishing ability makes a kit oppressive. A genuinely
  new status is a design decision: it must read on the screen, with a tag of at most 6 letters, a colour of its own and a
  visual on the model, since another status can take the one slot over the health bar from it.
- **R is something on the field, and it need not be a creature** ("R"). Decide what it is from the kit's sentence: a
  beast that hunts, a spirit that hangs where it is sent, a thing that stands (a fork, an anchor, a jar), a mark on the
  floor with its keeper. It extends the kit and never covers the kit's weakness for free. A thing stays a thing: no face,
  voice or will to make it a pet, on its icon or its model.
- **Name two regular buttons that interact with R.** For example, Grakk's Standard doubles the cooldown refund from Cleave and extends Leap
  toward it. Keep X independent of R. The two compete for the same energy bar (see "R" above).
- **If it lies there as something solid, say what it is made of**
  ([ADR 0041](adr/0041-solid-bodies-and-strong-shoves.md)): hard (stone, iron, a jar: a wall the kit brings, and a slam
  for both sides), soft (wood, straw, cloth: a bump), and on a hard one, spiked or not. A hard thing gives the owner's
  shoves their stun anywhere on the arena, so it lies for seconds, can be broken (a body thrown into it deals it 20) and
  is the enemy's wall too.
- **The command of R is on a 10–15 s cooldown** (`content.test.ts`): it costs a quarter of the bar and the thing stays out
  for seconds. One that does too little for a summon every 12 s gets more time on the field or a harder blow, not a
  shorter cooldown.
- **Pick a palette nobody else owns** before any art is made; it also sets the signature `color` in content.
- **Health** within the range of "Stats"; toughness is paid for in reach, escape or damage.
- **A support heals, and is an ally of its own.** Every support has at least one button that heals allies, and
  whatever a support gives "allies" it gives itself too (a heal, a shield, a haste on landing). As in Battlerite, a
  support can win a duel: a heal on itself, blows of its own, control and its ultimate. Supports lean different ways
  (heals, shields, control, a fighter's blows, a tank's body), each with its one heal. A heal is a skill shot to be
  landed, mostly on LMB or RMB, each support's of its own shape (Moonpollen's cloud a friend touches, Aria's chord
  that jumps, the Tongue); a shield or a buff on one friend needs no
  aim: it goes at once on the ally nearest the cursor, or on the caster when nobody is nearer (`BuffAbility.target`).
- **Every basic attack gives the kit something to do between cooldowns.** If it is weak by design, it sets up the rest of
  the kit, so the player is never only waiting.

### Roster

Twenty-one champions. "Art" is a portrait, a select tile, drawn ability icons and an animated model. A first draft has a
portrait, a tile and drawn icons, starting values, and no playtest or bot batch yet.

| Champion | Role | R | Status | Page |
|---|---|---|---|---|
| Pyra | Fire mage · ranged | Wisp | Art; voice lines (test) | [pyra](champions/pyra.md) |
| Grakk | Warrior · melee | Standard | Art; placeholder Standard | [grakk](champions/grakk.md) |
| Krom | Mason · melee | Boulder | Art | [krom](champions/krom.md) |
| Lune | Moon priestess · controller | Moon | Art | [lune](champions/lune.md) |
| Gochu | Crab infiltrator · melee | Kimchi Jar | Art | [gochu](champions/gochu.md) |
| Hystrix | Porcupine bruiser · melee | Hoglet | Art | [hystrix](champions/hystrix.md) |
| Tala | Clockwork sheriff · ranged | Ticker | Art | [tala](champions/tala.md) |
| Phalena | Moth of the lantern · support | Lantern Moth | Art | [phalena](champions/phalena.md) |
| Jana | Magpie harlequin · skirmisher | Double | First draft; animated model | [jana](champions/jana.md) |
| Chanchu | Toad swallower · support | Tadpole | First draft; placeholder model | [chanchu](champions/chanchu.md) |
| Tenebra | Candle witch · hexer | Votives | First draft; animated model | [tenebra](champions/tenebra.md) |
| Atrax | Spider-masked assassin · melee | Grapple Stake | First draft; animated model | [atrax](champions/atrax.md) |
| Senba | Origami sorceress · control of space | Crane | First draft; placeholder model | [senba](champions/senba.md) |
| Trill | Cricket fiddler · tempo support | Fork | First draft; placeholder model | [trill](champions/trill.md) |
| Rosmar | Walrus harpooner · melee | Anchor | First draft; animated model | [rosmar](champions/rosmar.md) |
| Zari | Seamstress · ranged control | Shuttle | First draft with portrait, tile, icons and an animated model | [nagi](champions/zari.md) |
| Borza | Hunter · ranged | Hound | First draft: portrait and tile, line icons, placeholder model | [borza](champions/borza.md) |
| Ferro | Magnetic automaton · ranged | Core | First draft with animated model | [ferro](../packages/content/src/champions/ferro.ts) |
| Solara | Sun paladin · melee support | Second Sun | First draft with animated model | [solara](champions/solara.md) |
| Efua | Spirit sorceress · controller | Spirit | First draft: portrait and select tile, line icons, animated model (Tripo) with swinging braids | [efua](champions/efua.md) |
| Varga | Blood priestess · support | Bat | Animated Tripo body and bat, painted portrait and icons, living blood V5 effects | [varga](champions/varga.md) |

---

## 6. Roadmap

The current state is in [`README.md`](../README.md) (Status).

| Milestone | Goal | Done when | State |
|---|---|---|---|
| **M0** Skeleton | Monorepo, typed content, lobby server, client with a static arena, CI, Vitest, architecture guards | `pnpm check` and `pnpm dev` work; two tabs meet in a lobby by link | Done |
| **M1** Sim port | Prototype rules in `packages/sim` with tests; the client renders it; offline against bots; training range; sounds; wind-ups; sudden death | The prototype's feel reproduced; bot-vs-bot matches finish without errors | Done |
| **M2** Online | Rooms by link on an authoritative server, prediction, reconciliation, interpolation ([ADR 0051](adr/0051-authoritative-server.md)) | Two people in different places play a full match and it feels responsive | In: create or join `/r/CODE`, the server runs the sim, each player predicts its own champion; rematch, ping, chat; a dropped connection pauses the match and comes back to its seat within 30 s ([ADR 0055](adr/0055-reconnect-to-a-held-seat.md)) |
| **M3** Real assets | 3D characters, an animation state machine, Spine and code effects | Champions fully animated with final-style effects | In progress: eight champions with art, two first drafts with animated models |
| **M4** Teams and lobby | 2v2 and 3v3, lobby, menus, reconnect | 3v3 with friends and bots | In progress: 2v2 with bots offline and online, reconnect on the server ([ADR 0055](adr/0055-reconnect-to-a-held-seat.md)); the server's rooms play 1v1, 2v2 and 3v3 against players or bots, with a room list and a quick match ([ADR 0058](adr/0058-room-formats-list-and-quick-match.md)); the menu plays them all: quick match, the room list and lobby, Practice in every format |
| **M5** Content and polish | More champions, sound, settings, an optional desktop build | — | In progress: fifteen champions, five arenas, voice lines, an announcer, settings, two interface languages |
