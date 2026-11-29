# Arena — Game Design & Tech Stack

> Working title. Living document: update it when a decision changes.
> Numbers below mirror `packages/content` (the source of truth for balance) and are **starting values, not final balance**.
> When a number here and the data disagree, the data wins: fix the doc.

---

## 1. Vision

A fast, top-down **arena brawler** in the spirit of Battlerite, built for **quick PvP sessions with friends**.
Send a link → friend joins in seconds → best-of-3 fight in a few minutes. No install, no farming, no levels: pure skill-shot combat.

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
| Match | **Best of 3** (first to 2 round wins). |

Modes: **1v1 duel** (vs a bot, or online) and **2v2 with bots** (the player and a bot ally against two bots; the round goes on while anyone of a team stands). 3v3 and online teams later. Bots come in three difficulties, and play a champion drawn from the rest of the roster.

**Training range**: no countdown and no round end. The opponent is a **dummy** (300 HP, heals to full 3 s after the last hit, can be told to strafe). A side panel shows damage per second and exposes range commands (keys 1–5: reset cooldowns, fill energy, dummy moves, sudden death on/off, reset arena) and **live feel tuning**: multipliers for move speed, acceleration, projectile speed, wind-up time and cooldowns. The sliders only affect that session; values that feel right are written back into `packages/content`.

Direction: keep Battlerite's skill-shot core, but add **companions** (each champion has a unique one), **interactive obstacles** and an **arena that comes apart under the fight**, over an abyss (§2.1, §2.2, §2.4).

### Arena

- Circular arena, **radius 18 m** (36 m across; 20 m felt too roomy for a duel). Spawns at `z = ±12`.
- The arena is a **slab floor over an abyss**, with a low wall around it. The floor is **469 tiles** and the wall **36 sections**; all of it can be destroyed, and a fall into the abyss is death (§2.4).
- **6 concrete walls** that block sight (**fog of war**, §2.5), **2 low wood barriers** in front of the spawns and **4 crates**; layout in §2.2.
- **Orb dais** (classic arena): the slab and the first three rings of tiles (out to 5.6 m) are one piece of solid stone, surface `dais`, that ground strikes never break. The fight over the orb always has ground under it; the floor comes apart around it. A ring of 24 runes carved near the dais's edge is the **orb's clock**: they light up one by one, clockwise from the top of the screen, as the spawn or respawn comes closer (the next one kindles over its share of the wait), blink for the last 3 s, flare when the orb appears and all burn while it is out (client only, `OrbClock.ts`, from `orb.nextAt`). On the glass hall the clock sits on the edge of the orb's stone island.
- **Orb** (center): spawns at **15 s**, 40 HP, blocks movement and projectiles. The **last hitter** gets **+20 HP and +25 energy**. Respawns 20 s after being broken, back in the centre.
  - **It moves.** Whatever shoves a champion (an on-hit knockback: Shield Bash, Flame Shield, Ebb, a barrel…) shoves the orb **1.5× as far**; a hook drags it in to its stop distance (no champion has a hook right now; the kind is tested on a test Harpoon). A hit that does not shove (a Fire Bolt) only damages it. It slides and slows (friction 7 m/s²), bounces off walls, crates and the arena wall, and hovers: holes and gaps in the wall do not matter, it stays inside the ring.
  - **It rams.** Faster than 4 m/s, it hits the first enemy of whoever moved it: **10 damage and a 3 m knockback** along its way (credited to the shover, so a ram into a hole is their kill). Allies of the shover are not hit. Numbers in `rules.orbPush`.
- **Which arena**: the stone one described here, or the **glass hall** (§2.7). Picked in the menu; online, the host's pick is played.
- **Sudden death** from **30 s** (ends rounds that drag on; see below).

**Sudden death** has two parts:

1. **The zone**: the safe radius shrinks by 0.3 m/s from 18 m down to 7 m. Outside: 5 damage every 0.5 s.
2. **Rifts**: every 7 s (first one 1.5 s in) the floor cracks open along a jagged line 7–10 m long (never longer than 1.2 zone radii). A rift starts near the zone edge and cuts **across** the arena beside the middle: it never comes within **3.5 m of the centre**, which always stays safe ground, and never within 2.5 m of another open rift. Rifts always open in **point-symmetric pairs** so neither side is favoured. At most **two pairs** are open: when a third opens, the oldest pair seals (1 s, harmless). Each rift is a geyser on a loop: **dormant 3.2 s → warning 1.1 s → eruption 0.9 s**. The warning is the telegraph (the crack's danger area brightens and flickers faster; the first warning after opening lasts 1.8 s). While erupting, anyone standing over the crack takes **8 damage every 0.3 s** and is slowed 30% for 0.6 s; leaping over it is safe. Rifts hit both teams and companions.

Design intent: the zone pushes players together, rifts cut the remaining space into lanes and punish standing still. Bots step off a rift when its warning starts.

### Controls

| Input | Action |
|---|---|
| WASD | Move (camera-relative) |
| Mouse | Aim (ground point under cursor) |
| LMB | Basic attack (hold to repeat) |
| RMB | Secondary ability |
| Space | Mobility |
| Q / E | Abilities |
| R / middle mouse | Summon the companion and send it to the cursor; costs 25 energy |
| X | Ultimate (costs 100 energy) |
| C | Cancel your own wind-up or channel; drops a bristle stance |
| Esc / P | Pause (local) / menu |
| M | Mute |
| Enter | Text chat (to everyone); Shift+Enter opens it to your team only, Tab switches the channel, Esc closes |
| 1–5 | Training range commands |

Inputs are **buffered for 0.25 s**, so pressing during a cast or stun fires as soon as it becomes possible. The champion's own wind-up and volley (`cast`, `burst`, `recovery`) do not run the buffer down, however long they are: a press made during them always fires after them, and wins over a held LMB. All the presses of one tick are kept, in order (two buttons in one frame, or several guest inputs the host folds into one tick): each is tried every tick, one that cannot start yet does not hold back the ones after it, and a press in a later tick replaces whatever was still waiting. Mouse buttons are read from the change in `PointerEvent.buttons` on every pointer event (`Game.ts`): a second button pressed or let go while another is held comes as a `pointermove`, not as a `pointerdown`/`pointerup`.

### Movement and pacing (the Battlerite reference)

What makes Battlerite feel the way it does, from Stunlock patch notes, the official data dump and dev blogs, and how we map it:

| Battlerite | Here |
|---|---|
| WASD movement independent of aim; the champion faces the cursor; near-instant acceleration ("all movement has to feel responsive") | Same model, a little more weight: **acceleration and deceleration 150 ms** (playtested; 40–60 ms felt weightless). A full reversal takes as long as a start. The same speed in every direction. |
| Base speed 3.4–4.2 units/s; a ranged basic attack reaches 7.2–8.5 units, i.e. **≈2.1 s of walking** | **About 6 m/s** (playtested): 5.5 for the slowest champions, 6.5 for the fastest. Fire Bolt reaches 13 m: **≈2.1 s of walking**. Same proportions, different unit. |
| **Every attack has a wind-up**: melee M1 ≈0.35 s, ranged M1 0.07–0.45 s, M2 ≈0.55 s. You keep moving while winding up, slower (melee M1 80%, ranged M1 20–60%). This is the "fighting game" rhythm. | Every attack has a wind-up with a ground telegraph and a cast bar: Fire Bolt 0.3 s at 55% speed, Cleave 0.28 s at 80%, heavier abilities 0.25–0.6 s at 40–60%. Aim stays free during the wind-up. |
| Basic projectiles fly at ≈5× walking speed (16–20 units/s), nukes 6–9× | Deliberately slower, for readability (playtested): Fire Bolt 19.3 m/s (3.2×), Fireball 14.5 m/s, Axe Throw 18 m/s. |
| Space ability: ≈0.1 s cast, ≈8.5 s cooldown, 0.3–0.95 s air time | Blink (instant, 7 s), Leap (0.55 s air, 7 s). |
| Stuns ≈0.6 s, snares 15–50% for 0.5–2 s | Stuns 0.5–1.2 s, slows 30–50% for 0.6–1.5 s. |
| Sudden death at 1:30–2:00, orb at 20 s | Sudden death at 0:30 (rounds are short here), orb at 15 s. |

Rules that follow from this:

- **Cooldown and energy are paid when the ability fires**, not when the wind-up starts. An interrupted wind-up (stun, knockback, pull) costs nothing but the time.
- Tick rate is **60 Hz** and rendering interpolates between ticks, so input never waits more than one frame.
- **Cast cancelling (C)**, as in Battlerite: aborts your own wind-up or channel. A cancelled wind-up costs nothing (see above), a cancelled channel is not refunded. The cancel itself has a 1 s cooldown, so it is a feint, not a stutter-step. Bots cancel a wind-up that can no longer connect.
- **Fading snare**: a slow that starts at full strength and wears off linearly. Both basic attacks apply a light one (25% over 0.6–0.7 s), so a hit lets melee stay on its target and lets ranged keep its distance. Slows do not stack: the stronger one at the moment of the hit wins.
- **Sound follows the key press**: every wind-up starts a quiet cue immediately and the release sound plays when it fires. A cancelled or interrupted wind-up cuts its cue short.
- Not copied (yet): mounts, EX abilities, recovery health. Candidates for later.

### Resources

- **HP**: per champion (170–220 in the prototype).
- **Energy (0–100)**: +0.55 per point of damage dealt, +1.2/s passive. Resets every round. The bar is cut into **four quarters**: a **companion command costs one quarter (25)**, the **ultimate costs the whole bar (100)**. So the bar is a choice: four commands, or one ultimate, or something in between. A command also keeps its own cooldown. The HUD shows the quarters on the bar, dims a slot that cannot be paid for, and draws the companion's slot round and the ultimate's bigger and framed.

### Ability archetypes

| Type | Example | Notes |
|---|---|---|
| Projectile skill-shot | Fire Bolt, Fireball, Axe Throw, Moonshard (a volley: `burst`), Ebb (a shove shot) | Line telegraph during the wind-up (its width is the projectile's hitbox). Movement slowed while winding up. Blocked by pillars, walls, the arena wall and the orb, and damages what blocks it. Flies above the ground: never hurts the floor. |
| Delayed ground AoE | Ring of Fire, Meteor | Circle telegraph that fills over the delay, with a ring closing in on its edge: when it touches, it explodes. **Strikes the ground**: damages the floor tiles under it as well as walls (§2.4). |
| Melee cone | Cleave, Shield Bash | Short wind-up with a cone telegraph, then a cone flash. Above the ground: hurts walls, not the floor. |
| Ground smash | Maul | A blow into the ground in front of the caster: a circle whose middle is a fixed distance ahead along the aim, drawn during the wind-up and filling up. **Strikes the ground**: chips the floor tiles under it (never the one the caster stands on), hurts walls, bats crates away from the caster. Can knock the caster's resting companion on (`companionPush`). |
| Mobility | Blink, Leap | Teleport or arc movement. A leap is airborne (holes do not matter until it lands) and its landing strikes the ground. |
| Stance / self-buff | Counter, Flame Shield | Timed windows. |
| Channel | Whirlwind | Unstoppable, damage pulses. |
| Raised wall | Raise Wall, Colosseum | A wall (or a ring of them) that stands for a few seconds: blocks both sides, can be broken, can be slammed into. Telegraph: its footprint. |
| Charge | Ram | A short wind-up with the path drawn on the ground, then a run that carries the first enemy in front of it: into a wall it is a slam. Charger and carried enemy pass over holes on the way (§2.4): only where each of them ends matters, so a carry that ends over a hole is a fall. |
| Brace | Stoneskin | A second of taking nothing (no damage, no control) and not moving (walking into him moves the walker), then a burst that throws everyone back. The burst's area fills up as it comes. |
| Ground line | Shatter | A shock along a line: strikes the ground (cracks every tile it crosses), and bursts the caster's own wall if one stands on it. |
| Lift and throw | (no champion right now) | Picks up the crate under the cursor; a second press throws it. No crate, no cast. Was Lune's right click; the kind is kept and tested. |
| Swap | (no champion right now) | Trades places with the unit or crate under the cursor, in plain sight. No target, no cast. Was Lune's Shift; the kind is kept and tested. |
| Flight | Flight | Off the ground, like a leap that can be steered: cannot be shoved, pulled or dragged, passes over holes, crates, wood barriers and erupting rifts, cannot cast. Tall walls (whatever blocks sight, §2.5), the orb and the arena wall still stop it. Comes down where it ends.
| Gravity well | Gravity Well | A circle in front of the caster for a few seconds: enemy projectiles that enter it are swallowed, and the floor under its middle takes damage on a clock until it breaks. Moves nobody. |
| Scurry | Side Scuttle | Fast ground dash that slips past champions and leaves lingering chili-sauce hazard zones on solid ground. Passes over holes (§2.4); ending on one is a fall. |
| Ground zone | Side Scuttle trail, Crab Ramen broth | Lingering floor puddle that ticks damage, burn, and slow on enemies standing inside (airborne/leaping units ignore it). |
| Ricochet / piercing projectile | (no champion right now) | Projectile flags (`ricochet`, `pierce`). A ricochet bounces off walls, barriers and the arena wall instead of stopping (no damage to what it bounces off; crates are hit as usual): a shot banked round a corner into the fog. A piercing shot flies on through every unit it hits, each once; obstacles still stop it. |
| Charged shot | (no champion right now) | The wind-up is the charge: held, it grows from the shortest charge to the full one; let go (the button released, a second press for bots), it fires with the charge so far. Range and damage grow with it; a full charge has an on-hit of its own (it can pierce and shove). Telegraph: a line as long as the longest shot, filled to where it would fly now, throbbing when full. |
| Recoil | (no champion right now) | A short spray in front (a cone, above the ground) and a slide back the other way along the ground: stops at anything solid, slips past champions, skims over holes on the way (like any ground dash), and ending on a hole is a fall. A root stops it, like any movement. |
| Reflect | (no champion right now) | A short window in which enemy projectiles that touch the caster are turned back at whoever fired them and become the caster's (a reflected hook pulls toward the caster). Melee, ground strikes and burns go through. |
| Trap | (no champion right now) | Set on the floor at the cursor, in plain sight while it arms; then hidden from enemies who are not within its reveal range. The first enemy that walks onto it (not one flying or leaping) takes its on-hit. Goes with the tile under it; a third one removes the oldest. Not on a hole. |
| Leap that throws | Back Drop | A leap (`kind: "leap"`) whose landing carries a knockback: everyone in the circle is thrown straight away from where it came down. Same ground strike, floor damage and fall rules as any leap. The view turns the body about (`back` in the model's clip entry), so Quill goes back first. |
| Fan / ring of projectiles | Quill Spray, Quillburst | `fan` on a projectile ability: several shots from one press, a fixed angle apart, one of them along the aim. A fan is a shotgun: the closer the target, the more of it lands, and the damage is what landed. A fan that goes all the way round is a ring; with `onePerTarget` a unit is hit by one shot of the volley at most (the rest fly through it) and is thrown straight away from where the volley was fired. Telegraph: one line per shot. A projectile's `visual.shape` says how it is drawn: Quill's are quills, pointing the way they fly. Every fan is one salvo for `OnHit.barbs`: a whole spray leaves one quill a target. `companionEcho` on a projectile ability: the caster's companion, if it lies as cover, fires a volley of its own from there at the same moment (the Hoglet's ring of 8 with Quillburst). |
| Roll | Tumble | Curls up and spins on the spot (the telegraph: its path on the ground, following the cursor), then rolls to the aim point as it is when the spin ends. The spin is part of the ability, not a wind-up: **the cooldown is paid at the press**, so it cannot be started and dropped for free. The first enemy in the way is hit and thrown on, and the roll ends there; it stops at anything solid, passes over holes like any ground dash, and ending on one is a fall. From the press to the end of the roll the caster is under `guard`. A stun or a shove ends it; pinned, it spins out where it is. With `launchCompanion`, rolling into the caster's own companion lying as cover sends it off ahead along the roll (its post command's `launch`: distance, speed, on-hit), and the roll carries on behind it. |
| Bristle | Bristle | A stance with a side. For its duration the arc around the caster's facing is guarded: a **direct hit from inside the arc** takes a share less off and is answered with a volley along the facing, at most once per interval (hits during the pause share one answer when it is over). Ground strikes come from below and are not turned; burns, zones and slams have no side. The caster cannot attack or cast, walks slowly and **turns slowly**, so the stance is answered by walking round it, by striking the ground, or by not hitting it. C drops it. Telegraph: the guarded arc on the ground, thinning out as it runs down. |
| Buff | (no champion yet) | Puts statuses on the caster and allies within `radius` (haste, shield, regen, unstoppable…), optionally cleansing control and debuffs first. Data only: a sprint, a team shield or a purge needs no sim code. Any other ability can also put statuses on its caster with `self`. |

Kinds marked "no champion right now" were in a kit that changed (Lune's Lift and Shift; the ricochet, charged shot, recoil, reflect and trap of Quill's first, marksman kit). They stay in the sim with their bot rules, telegraphs and scenario tests, on a test kit, for whoever takes them next.

### Status effects

Every timed condition a unit can be under is a **status**, defined once in `packages/content/src/statuses.ts` and handled by `packages/sim/src/status.ts` ([ADR 0009](adr/0009-status-system.md)). Forced movement (`knockback`, `pull`) is not a status: it is a movement with a direction, on `OnHit`.

| Status | Tag (rank) | Category | Stacking | What it does | Used by |
|---|---|---|---|---|---|
| `stun` | STUN (4) | control | longest | No walking, turning, abilities or basic attack; interrupts a wind-up | Shield Bash, Counter punish, Fireball, Ring of Fire, Meteor, slams |
| `root` | ROOT (3) | control | longest | No walking and no mobility, can still cast | Hound, Maelstrom |
| `silence` | MUTE (3) | control | longest | No abilities (the basic attack and walking still work); loses an ability wind-up, ends a channel that can be stopped | — |
| `disarm` | DISARM (3) | control | longest | No basic attack (a companion cannot bite or shoot); loses a basic-attack wind-up | — |
| `slow` | SLOW (1) | control | strongest | Move speed × (1 − amount); `fading` wears off linearly | basic attacks, Cleave, Leap, zones, rifts |
| `burn` | BURN (1) | debuff | replace | `amount` damage per second in 0.5 s ticks; does not reveal a veil | Fireball, Ring of Fire, Gochu |
| `revealed` | REVEAL (2) | debuff | longest | Seen through the fog and through a veil | — |
| `mark` | LUNE ×N (2) | debuff | replace (the hit adds a stack, up to `maxStacks`) | Stacks from one champion's hits (`amount` = stacks). That champion's next blow without a mark of its own spends them for extra damage per stack; burns, zones and slams do not | Moonshard |
| `quills` | QUILL ×N (2) | debuff | replace (a hit adds `OnHit.barbs` stacks, up to the champion's `barbs.maxStacks`; another champion's are replaced) | Quills stuck in the unit (`amount` = stacks), drawn as quills standing out of the body. The next **slam** the same champion causes (its shove, its companion's, its crate's) drives them all in: per stack more slam damage, more stun and more damage to what the body hits (`Champion.barbs`), and they are spent | Every hit of Quill's |
| `haste` | HASTE (1) | buff | strongest | Move speed × (1 + amount) | — |
| `regen` | REGEN (1) | buff | replace | Heals `amount` per second in ticks | — |
| `shield` | none (on the health bar) | buff | replace | Absorbs `amount` damage; breaks when used up | Flame Shield (`self`) |
| `empowered` | POWER (2) | buff | replace | The next cone with `empoweredOnHit` uses it | Counter, Broth Steam |
| `unstoppable` | STEADY (3) | buff | longest | Ignores all control, knockback and pull | (Whirlwind and Stoneskin give the same immunity as actions) |
| `invulnerable` | IMMUNE (3) | buff | longest | Takes no damage, no control, no debuffs | (Stoneskin's brace counts as invulnerable) |
| `guard` | GUARD (3) | buff | strongest | **Damage reduction**: every hit takes `amount` (a fraction) less off, whatever it is and wherever it comes from. Not control: a shove still shoves, and a fall is still a fall | Tumble |
| `counter` | PARRY (3) | stance | replace | Negates the next direct hit and punishes the attacker | Counter |
| `veil` | HIDDEN (2) | stance | replace | Unseen beyond the ability's reveal range | Broth Steam |
| `hover` | FLOAT (2) | stance | replace | Off the ground (no knockback, pull or fall), cannot cast | Flight |
| `reflect` | MIRROR (3) | stance | replace | Enemy projectiles that touch it go back at the shooter as its own; melee goes through | — |
| `bristle` | SPINES (3) | stance | replace | Direct hits from inside the stance's arc take its `reduction` less off and are answered with a volley; cannot attack or cast | Bristle |

- **Damage reduction is in one place** (`damageTaken` in `status.ts`, read by `hurt()`): `guard` cuts everything, a bristle stance cuts direct hits from inside its arc, and the two do not multiply (the stronger one counts). It comes before a shield, so a shield absorbs what is left. The `damage` event carries what was taken off (`reduced`). Reduction is always a visible, timed status with a tag over the health bar, never a permanent stat (§3: no hidden stats).
- **Categories decide immunity.** Control is ignored by an unstoppable unit (the status, a brace, an unstoppable channel); debuffs only by an invulnerable one; buffs and stances always take. A cleanse removes control and debuffs.
- **Stacking**: *longest* keeps the longer duration; *strongest* keeps whichever is stronger at this moment (so a light snare never replaces a heavy slow; an equal flat one keeps the longer); *replace* overwrites.
- **What a status blocks** is data (`blocks`: move, mobility, abilities, basic, turn). An `interrupts` status also stops what it blocks that is already under way: a wind-up in a blocked slot, a ground dash if it blocks moving, a channel that can be stopped if it blocks abilities. A root does not interrupt: a mobility wind-up started before it still goes off. Forced movement cancels any cast in progress.
- Stances (counter, veil, hover, reflect, bristle) come only with their own ability kind; content cannot list them on a hit or a buff (`content.test.ts`).
- Companions can be under stun, root, slow, disarm, haste, revealed, unstoppable, invulnerable and guard; not under silence, burn, regen, shield or the stances.
- **A health bar is cut into blocks of 50 health** (`HEALTH_BLOCK` in content; the bars over units and the player's bar on the HUD): health is read off it by counting, a champion is three to five blocks and a hit of 25 is half a block (`content.test.ts`).
- **How a status reads on the screen** is data too (`label`, `color`, `rank` in the status's row; decided by `apps/client/src/game/render/statusTags.ts`, drawn by `Overlay.ts`). A new status shows up without client code.
  - **One slot.** A unit carries one line of text over its health bar. While it is under a status, that line is the status's tag, in the place of the unit's name: one word in capitals in the status's own colour, with a thin bar under it, as long as the health bar, that runs down as the status does. When nothing is on, the name is back.
  - **Who gets the slot**: the status of the highest `rank`, and among equals the one that ends soonest. So a short status cuts in ahead of a long one and gives the slot back when it is over (a 0.6 s slow shows over a 3 s burn, then the burn is back), and a more important one cuts in ahead of a less important one however long either lasts.
    - rank 4: the unit can do nothing (`stun`).
    - rank 3: what the unit can do, or what hitting it does, is different right now (`silence`, `root`, `disarm`; `invulnerable`, `unstoppable`, `guard`, `counter`, `reflect`, `bristle`).
    - rank 2: worth knowing while nothing of rank 3 is going on (`mark` with its stacks, `empowered`, `veil`, `hover`, `revealed`).
    - rank 1: what lingers in the background (`slow`, `burn`, `haste`, `regen`).
    - rank 0: no tag; a `shield` is a white stretch on the health bar, after the health. When health and shield together are more than max health (a shield on full health), the bar stands for the two together, so the shield is always seen in full.
  - What does not get the slot is not listed anywhere else. The model shows it (flames for a burn, motes at the feet for a slow, moon motes round the head for marks): **a status that can be hidden by another needs a visual on the model**.
  - **A tag is one short word: at most 6 letters** (`LABEL_MAX_LETTERS`; 7 only for a status that truly has no shorter word, listed with its reason in `content.test.ts`). The bare name of the thing, not a participle: STUN, not STUNNED; MUTE, not SILENCED; IMMUNE, not INVULNERABLE. Letters only, and no two statuses share a word or a colour (`content.test.ts`). The tags in use are in the table above.
  - An action that gives an immunity reads as that immunity: a brace is IMMUNE, an unstoppable channel is STEADY. A held crate is CRATE, with the time before it is put down, while no status is on. A knockback or a pull has no tag: it is over before a word could be read.

### 2.1 Companions (prototype, under playtest)

Each champion has a **unique companion** (more per champion later). Design rule: the companion is an **extension of the player's kit, not a second fighter**, so the duel stays a duel.

- **A companion is not on the field until it is summoned.** The command key (R / middle mouse) makes it appear beside its owner, it carries out its one command at the cursor, and it leaves. Nothing follows the champion around: what is on the field is what somebody chose to put there. (Earlier builds had it follow, guard and auto-attack for free; that made the arena crowded, more so in 2v2, and gave free damage and free cover.)
- A command costs **25 energy** (a quarter of the bar) and has a cooldown. A companion that is already out can be given the command again: it goes on from where it is.
- **Vulnerable while out**: it has HP and can be killed; then it cannot be summoned for **15 s**, and the killer gains **+20 energy**. Enemy companions are valid targets for every ability, and they **block enemy projectiles**, so a summon is also a shield.
- **Synergies** with its owner's abilities are where the depth comes from.
- Budget: companions should deal at most ~20–25% of a champion's total damage.
- The floor matters to the ones that walk (§2.4): they keep off holes by themselves, a rolling Boulder stops at the edge of one, and a command to a point they cannot reach is given up.

| Companion | Owner | HP | Command | Synergy |
|---|---|---|---|---|
| **Wisp**, flies | Pyra | 40 | Flies to a point (max 11 m) and holds it for 6 s as a sentry, shooting sparks (4 dmg every 0.8 s, range 9 m). cd 4.4 s | **Fireball through the Wisp splits into 3** (12 dmg + burn 3/s for 2 s each) |
| **Hound** | Grakk | 55 | Sprints to a point (max 11 m); on contact bites 8 dmg and **pins (root) 0.8 s**, then fights for 3 s (5 dmg/s). cd 6 s | **The pin holds the enemy in Grakk's narrow Cleave and in the Axe Throw's path**: a pinned enemy cannot step out of either. (The Harpoon's pull to the Hound, a gap closer, left with the Harpoon.) |
| **Boulder** | Cairn | 80 | Curls up for 0.3 s where it appears, its path drawn on the ground, then rolls in a straight line to a point (max 12 m), bouncing off walls up to twice (each bounce adds 4 m): 14 dmg and a 3 m knockback (slam) to whoever it runs over; then lies there as solid cover for 4 s (blocks movement, enemy projectiles, and triggers slams). **While it lies, Cairn can knock it on**: the Maul sends it 6 m away from him, the Ram 8 m along the charge (and the charge ends there); it rolls as before (14 dmg, 3 m knockback, two bounces), without curling up, and the 4 s keep running: it lies for what is left, or is gone if the time ran out on the way. cd 6 s | **Billiards**: a wall raised at an angle sends it round a corner into the enemy, and the enemy into something solid; a Boulder that has stopped is a ball waiting for the cue |
| **Moon**, flies | Lune | 45 | Flies to a point (max 11 m) and is a gravity well for 3 s, r 5 m: enemies drift toward it at 2.6 m/s, crates are flung at it at 10 m/s and hit who is in the way. cd 6 s | Drags the enemy off the spot they chose, toward a hole, into a Maelstrom, or into the path of the crates it pulls |
| **Hoglet** | Quill | 60 | Runs to a point (max 9 m) and curls up there for 5 s as **spiked cover**: blocks movement and enemy projectiles, and a body thrown into it is a slam that hurts **15 more** (like a spiked wall). cd 6 s | A wall where there is none: a Long Quill, a Tumble, a Back Drop or the Quillburst drives the enemy into it. **Tumbled into, it goes off as a spiked ball**: 8 m straight at 24 m/s (faster than the roll behind it), 14 dmg + knockback 3.5 m (slam: stun 1 s) + a quill to everyone it runs over, then lies for the cover time it had left. **With the Quillburst it fires a ring of its own**: 8 quills, 8 m, 14 dmg + knockback 3.5 m (slam: stun 1 s), a second centre for the ultimate |
| **Kimchi Jar** | Gochu | 65 | Curls for 0.3 s, then rolls up to 12 m bouncing off walls up to twice: 14 dmg + knockback 3 m; then stands as solid cover for 4 s (blocks movement, enemy projectiles, and triggers slams). cd 6 s | Rolling obstruction and solid cover to slam enemies into with **Spicy Crab** |

The **Owl**, Quill's first companion, has no champion right now: a flying sentry (40 HP, 7 s, feathers for 3 dmg and a light snare) that **sees veiled champions and hidden traps within 6 m**. Its definition and model are kept, and the reveal is tested.

### 2.2 Obstacles (prototype, under playtest)

Material tells the rule at a glance:

| Material | Behaviour |
|---|---|
| **Concrete** walls (240 HP, 6 × 1.2 m, taller than a champion) | Block movement, projectiles and **sight** (§2.5). Take damage like everything else, darken as HP drops, and break **for the rest of the round**: opening a wall is possible, and expensive. |
| **Stone** pillars (120 HP) | Round, block movement, projectiles and sight; break for the rest of the round. Not on the current arena; the kind is kept for others. |
| **Wood** barriers (60 HP, low) | Block movement and projectiles, **not sight**. Take damage from projectiles, AoEs, melee, slams and flying crates; look damaged as HP drops; break **for the rest of the round**. |
| **Crates** (40 HP) | Movable. Pushed by knockback abilities, pulled by a hook and by the Moon, sent flying by Lune's Ebb. A crate moving faster than 3.5 m/s hits an enemy for 12 dmg and knocks them back 2.5 m (which can chain into a slam). Everything that hits a crate also damages it; a broken crate is **gone for the rest of the round**, so crates are ammunition that runs out. |
| **Raised walls** (40 HP) | Made by abilities (Cairn). Stand for a few seconds, block both sides **and sight**, can be broken and slammed into, then crumble. |

Every obstacle **drops into the abyss when the floor tile under its centre goes** (§2.4): a pillar can be removed by breaking the floor it stands on, a crate that slides over a hole or out through a gap in the wall is gone.

**Slam rule:** any knockback that drives a target into an obstacle or the arena wall stuns for **0.6 s** and deals **10 dmg** (abilities can raise both). The body also deals **20 damage to what it was thrown into** (wall, pillar or section of the arena wall). Pulls do not slam.

Layout (point-symmetric for fairness; `content.test.ts` checks the symmetry, clear spawns and room to walk between structures). Concrete shapes the arena, wood and crates fill it in:

- **Beside the middle**: two concrete walls along z at `(±8, 0)`. The open middle between them is 14.8 m wide.
- **The diagonals**: four concrete walls at `(±9.5, ±9.5)`, slanted across the diagonal (±45°). The passages between a side wall and a diagonal one are 5.4 m wide; behind the diagonal walls there is 3.4 m to the arena wall.
- **In front of the spawns**: two wood barriers 4 × 0.7 m at `(0, ±6.5)`. They stop the opening shots, not the view.
- **Crates**: two in the middle at `(±4, 0)`, two on the flanks at `(−12.5, 4)` and `(12.5, −4)`.

Only the barriers and the crates are inside the last sudden-death zone (7 m): by then the walls are behind the fighters and the fight is in the open.

Earlier layouts: four stone pillars at `(±7.5, ±7.5)` with four wood walls (too little cover, and the far walls stood where nobody fought); then eight wood walls in a tight court around the orb (too cramped, and wood does not read as a wall).

### 2.3 Knockback: the core mechanic

Moving the enemy is the game's signature interaction: where you stand relative to walls, rifts and the edge matters as much as your health. A hit that deals 10 damage and shoves 3 m is often worth more than a hit that deals 25.

What a knockback or a pull can do with the arena:

| Push the enemy into… | Result | State |
|---|---|---|
| A wall, pillar, wood wall or crate | **Slam**: stun 0.6 s + 10 dmg, more for abilities that say so (§2.2). The wall takes 20 dmg: the second slam into the same section of the arena wall opens it | in the game |
| An erupting **rift** | Rift damage every 0.3 s while they stand on it | in the game |
| Outside the **sudden-death zone** | Zone damage every 0.5 s until they walk back | in the game |
| Their own or your delayed AoE | They eat the explosion they were dodging | in the game |
| Over a **hole in the floor**, or out through a **gap in the arena wall** (ring-out) | A fall into the abyss: **dead on the spot**, whatever their health or shield (§2.4) | in the game |

Rules that keep it fair:

- **Every kit can move an enemy** at least once (a knockback or a pull), and every kit has an answer: a mobility skill on Space and a defensive skill on Q (§3). `content.test.ts` checks the first half.
- Knockbacks are telegraphed like every other attack: a wind-up, a cone, line or circle on the ground, a sound. With holes in the floor any shove can be a kill, so `content.test.ts` enforces it: a charge has a wind-up, a rolling companion curls up first, and the only shove allowed without warning is a short one (3 m at most) on the defensive Q.
- `weight` divides the distance: Grakk (1.2) flies 17% less than the number on the ability, Pyra (0.9) 11% further. `unstoppable` ignores knockback and pull entirely.
- Forced movement cancels a cast in progress, so a shove is also an interrupt.
- Typical distance is 3–5 m: enough to cross one hazard line, not enough to cross the arena.
- Arenas are built for it: something to be pushed into should be within about 6 m of any spot where fights happen (pillars, walls, later edges and pits).

### 2.4 The arena comes apart: floor, wall, abyss

The second half of the signature mechanic: knockback decides *where* a champion ends up, destruction decides *what is left to stand on*. Everything in the arena can be destroyed, nothing destroyed comes back before the next round, and under it is an abyss.

**What damages what.** One rule, readable from the animation:

| The attack… | Examples | Damages |
|---|---|---|
| **strikes the ground** | Ring of Fire, Meteor, Maelstrom, Shatter, the Maul, the landing of a Leap or of a Back Drop | the **floor** tiles under it, and walls, pillars, crates and the arena wall in its area |
| **travels above the ground** | projectiles (Fire Bolt, Fireball, Axe Throw, Moonshard, Quill's quills, companion shots), melee arcs (Cleave, Shield Bash, Surge), bursts around the caster (Flame Shield, Stoneskin), channels (Whirlwind), charges and rolls (Ram, Tumble) | **only** walls, pillars, crates and the arena wall |

Walls take the ability's damage number. The floor takes the ability's own `floorDamage` (data, per ability), because the damage that suits a champion's health does not suit a tile.

**The floor.** A round slab in the middle (r 1.5 m) and **12 rings** of tiles around it, ring *i* has 6 × *i* tiles: 469 tiles, each 1.4 m deep and 1.5–2.3 m wide, point-symmetric. A tile has **100 HP**. On the classic arena the middle (rings 0–3) is the orb's dais and never breaks (§1 Arena).

- A damaged tile shows cracks (three stages) and still holds.
- A tile at 0 HP **crumbles for 1.5 s**: it sags, shakes and glows, faster and brighter until it goes. It is still solid ground. This is the telegraph, and it is long enough to walk off the biggest blast even after that blast's stun (`content.test.ts` checks it).
- Then it **drops**. The hole stays for the rest of the round.
- Starting values: Ring of Fire 50 (two on the same spot make a hole), Leap landing 34 (three), Meteor 100 (the whole crater goes at once), Shatter 50 along its line (two down the same line open a trench), Maelstrom 100 in its middle, Back Drop landing 30 (four on the same spot), the Maul 10 (the only basic attack that touches the floor: ten blows on one spot open it, five after a Shatter).

**The arena wall.** 36 sections of **30 HP** (half a wood wall; at 60 bots opened 0–0.7 sections a round, too rare to matter), each standing on two tiles of the outer ring. A section is damaged by anything that hits it: a projectile that reaches the wall, a melee arc, a blast, a body slammed into it (20): the second body thrown into the same section opens it. A broken section is a **gap** for the rest of the round. A section also goes when both tiles under it have dropped.

**The abyss.** Whatever has no floor under its centre falls, and a fall is **death on the spot**: no health, shield or counter matters. (Instant death is the rule *for now*; alternatives are in §8.)

- Walking, blinking or landing a leap onto a hole or out through a gap: a fall.
- A **knockback across a hole**, or out through a gap: a fall, credited to whoever did it (so is a fall while being dragged by a Maelstrom or the Moon's well). Where the wall section still stands, the same shove is a slam.
- **Fast movement passes over holes; only where it ends counts.** A pull (a hook, and its caster pulled to his companion: no champion has one right now), being carried by a charge (Ram), the charge itself, a scurry (Side Scuttle) and a roll (Tumble) travel over the holes on their way, as a leap does. If the movement ends over a hole it is a fall, credited to whoever pulled or carried (the charger or the scurrier falls on their own account, unless a stun stopped them over the hole: then it is the stunner's kill, like a Counter punishing a Ram). Why the split: a shove *pushes* the body along the floor, and a 3–5 m shove over a hole is the ring-out the arena is built around; a pull or a dash is a yank through the air, and dropping its victim into every crack on the way turned the Harpoon into an 11 m kill button (§8).
- Slow drags (the Maelstrom's whirl, the Moon's well) are walking-speed, along the floor: a hole on the way is a fall.
- A champion **in the air during a leap** is not falling: holes only matter where it lands. Landing on a hole is a fall, without the landing blow.
- **Flying companions** (the Wisp) ignore holes. Walking ones (the Hound) fall when thrown or when the floor goes from under them, and come back after the usual 15 s on the nearest floor; on their own they walk along the edge of a hole, never into it.
- Pillars, walls and crates fall with the tile under their centre (§2.2). The orb hovers and does not care.
- Everything is whole again when the next round starts. On the training range, "reset arena" (5) mends it, and a champion that fell stands back up on the nearest floor.

Design intent: fights wear the arena down where they happen. The first exchanges crack the floor, the next ones open holes, and every hole and gap turns a 3 m shove into a kill. Destroying cover and the wall is a choice that costs time not spent on the enemy.

### 2.5 Fog of war

What is behind a concrete wall is not seen, as in Battlerite: a wall is where contact is broken, a cooldown is waited out and an ambush starts.

- **A team sees** whatever any of its living champions, or its companions on the field, has a straight line to. Sight is shared and has no range limit. A companion left on watch is a pair of eyes.
- **Sight is cut by** concrete walls, stone pillars and the walls Cairn raises (so a Raise Wall also breaks contact, and from outside nobody inside a Colosseum is seen). Wood barriers, crates, the orb and the arena wall are seen over. A broken wall hides nothing.
- **Hidden**: the enemy's model, health bar, status and the off-screen arrow. A mark stays for 1.4 s where it was last seen.
- **Never hidden**: projectiles, ground telegraphs, rifts, sounds. Every danger stays readable; a telegraph may give away that someone is casting behind a wall.
- **A hit reveals both ends for 1 s**: whoever deals or takes damage is seen wherever it stands (damage over time reveals only its victim).
- The floor nobody on the team sees is darkened. The fog is lifted in the kill cam and between rounds, and a team with nobody left standing sees everything.
- Bots play by the same rule: they do not aim at what they do not see, and walk round the wall to where the enemy was last seen.
- **Traps are the one hidden danger** (the `trap` kind; no champion has one right now), on purpose: a trap is set in plain sight (a wind-up with its circle on the ground, then 0.8 s of arming that everybody sees), and after that only its own side and an enemy within 3 m of it see it (`trapVisibleTo`). It is not seen along a line of sight from afar like a unit: hidden is the point of it. A companion with a `revealRange` (the Owl, 6 m) sees veiled champions and traps from further away.

Numbers are in `rules.vision`; the rule is `visibleTo` in `packages/sim/src/vision.ts` (ADR 0006).

### 2.6 Mechanics lab (training range, under playtest)

A layout of the training range for trying floor surfaces and interactive objects by hand before any arena is built around them. The range opens on it; **6** (or the panel button "Mechanics lab") switches between the lab and the arena's own layout and resets the range. It exists only in training: a real match never has it (`state.training.lab` is false), so duels, 2v2 and bots are unchanged. Data in `packages/content/src/lab.ts` (surfaces, layout) and `rules.bumper` / `rules.spikes` / `rules.barrel`; the rules in `packages/sim/src/surfaces.ts`; scenarios in `packages/sim/src/lab.test.ts`.

**Surfaces** are per floor tile (a patch paints every tile whose centre it covers), apply to whatever has its centre on the tile and is on the ground, and never change during a match, so they are derived from content rather than stored in the state:

| Surface | Effect |
|---|---|
| Ice | Acceleration and deceleration ×4 (0.6 s); a knockback that starts on it goes ×1.5; crates slide (friction ×0.25) |
| Shallow water | Speed ×0.85; puts a burn out; knockback ×0.8 |
| Mud | Speed ×0.6; knockback ×0.5 |
| Glass | 30 HP instead of 100; loses 8 HP a second for every champion standing on it |
| Grate | Ground strikes do not damage it |
| Hot stone | Burns 4/s while you stand on it and 1 s after |
| Conveyor | Carries units and crates 2.5 m/s along its arrows (not a unit being shoved) |
| Tall grass | A unit in it is unseen by enemies further than 3 m (fog of war, like a veil; a hit still reveals it) |
| Pit | No tile from the start of the round |

**Objects:**

- **Bumper** (cannot be broken): touching it kicks you 2.2 m away; a body shoved into it bounces back 4.5 m instead of slamming (no stun, no damage), still credited to whoever shoved.
- **Spiked wall** (200 HP, low): a slam into it deals +15.
- **Powder barrel** (an explosive crate, 20 HP): broken, it burns for 0.9 s (it can still be pushed, thrown, lifted), then explodes: r 2.6, 15 dmg and a 3.5 m knockback to everyone (both teams), 40 to structures (it sets off other barrels), floor 100 in r 1.6 (a hole). Credited to whoever last moved it. Answers a §8 question: melee kits get a way to open the floor.
- **Portal pair** (two-way): whatever enters one ring (units, crates, projectiles) comes out of the other with the same offset and velocity, so walking, flying and being shoved carry on. It has to leave the ring before a portal takes it again. Leaping and floating champions pass over. Sight does not go through.
- **Jump pad**: a champion that steps on it is thrown to a marked spot in 0.8 s, as a leap without a landing blow (holes under the flight do not matter; landing on one does).

Layout: stations around the dummy (0, −4): ice with a crate on it in the west, water and the first portal north-west, mud and hot stone south-west, glass with a grate bridge in the east, a conveyor running into a pit north-east, grass and the second portal (with a pit right behind it) south-east; behind the dummy a spiked wall between two bumpers; two pads across the range; three barrels. Arena concepts to build from what proves itself, one signature mechanic each: an ice field (fire melts it), portal gates (two halves over a chasm, one breakable bridge), a forge (conveyors into shafts, barrels), a grass thicket (instead of concrete and fog), a pinball arena (bumpers, spiked rim), a quarry (islands joined by fragile decking).

### 2.7 Arenas: the glass hall

Every arena shares the floor's shape (469 tiles in 12 rings), the wall, the spawns, the orb and sudden death (`arena` in `packages/content/src/arena.ts`). An arena's own **layout** says what the floor is made of and what stands on it: `arenas` in `packages/content/src/arenas.ts`, the same shape as the mechanics lab (surfaces, obstacles, portals, pads). The match picks one with `MatchConfig.arena` (`classic` when left out); the training range opens on the lab and **6** switches to the picked arena. Layouts are point-symmetric, tile for tile (`arenas.test.ts`). ADR 0010.

**The glass hall** (`glass`). One signature mechanic: **the floor is glass over the abyss.**

| Surface | Effect |
|---|---|
| **Tempered glass** (most of the floor) | 60 HP instead of 100: Ring of Fire twice, a Leap landing twice, Quill Bed twice, the Maul six times open it. Loses 2 HP a second under every champion standing on it (a camped tile goes in 30 s). A knockback that starts on it goes **×1.15**; acceleration ×1.3 (a little slippery); crates slide further. Cracks are white. |
| Stone | Ordinary floor: the safe way round. |
| Grate | Never breaks: spawns and the two bridges. |

```
                 spawn (grate)
                 ═════════
        C/B ·  ◆◆◆◆◆◆◆◆◆◆◆  · crate / barrel in the outer glass
           · ◆◆  · W ·  ◆◆ ·          W  glass pane (low, see-through)
          · ◆◆ S · · · S ◆◆ ·         S  stone pillar (the only sight cover)
    R ◆◆◆◆◆═════ (orb) ═════◆◆◆◆◆ R   R  resonator on a stone pad
          · ◆◆ S · · · S ◆◆ ·         ◆  stone girders (a diamond)
           · ◆◆  · W ·  ◆◆ ·          ·  tempered glass
        C/B ·  ◆◆◆◆◆◆◆◆◆◆◆  ·         ═  grate bridge
                 ═════════
                 spawn (grate)
```

- **The way round**: a diamond of stone girders through both spawns and both flanks. Safe, long.
- **The orb's island** (stone, r ≈ 4 m) sits in a **glass moat**. Straight from the spawn is short and over glass, past a low glass pane; from a flank it is a **grate bridge** that never breaks, past a resonator. Taking the orb is a choice of route.
- **Four stone pillars** at the moat's corners are the only cover that cuts sight (§2.5): crossing the glass is not a free shot, and a wall on glass goes down with its tile.
- **Two resonators** (flanks, x = ±12): crystal pillars, 60 HP, no cover value (they glow). Broken, one **rings out**: 10 damage and a 3 m knockback to everyone within 3.5 m (both teams, nobody credited), 30 to structures, and **60 to every tile within 4.5 m**: the glass around it shatters (a 1.5 s crumble, as always), stone only cracks, the grate holds. Use it to cut the enemy's flank route or to drop the floor under someone fighting there. `rules.resonator`.
- **Outer glass** between the girders and the wall: a powder barrel and a crate in each half, where a shove ends near the rim.
- **Sudden death** as everywhere: the zone and the rifts.

Design intent: on stone the floor goes where blasts land; here it goes where people *stand*, so every fight has a clock on it, the shortest route is the most fragile one, and the orb (now shoveable) is a weapon: bash it into someone on cracked glass. First bot batch (20 matches a pairing, normal): ring-outs 2% → 6% of rounds, falls on one's own 2% → 5%, rounds about 1 s shorter, win rates within noise of the stone arena; bots almost never break a resonator on purpose (they do not know about them yet).

Ideas not built yet, for later arenas or a second pass here: a **glass roof** that drops shards in sudden death instead of rifts; **lenses** (focus a projectile that passes through into a bigger hit); **mirror panes** that bounce shots like a ricochet wall; a **capture plate** on the island that charges the orb for the team standing on it.

### Readability rules

- Team colors: **ally = cyan `#39d0ff`**, **enemy = red `#ff4d3d`**. Used for the ring under the feet, telegraph outlines and health bars.
- Every cast or delayed ability has a telegraph: outline in team color, fill in the ability color, fill progress = time left.
- Every wind-up is also visible **on the caster**: a cast bar under the health bar, a charge glow growing on the weapon, the ability's HUD slot lit.
- Projectiles carry a ground marker in the owner's team color, the size of their hitbox.
- Area hits flash the exact area that was hit; ultimates announce themselves with a ring, the ability name and a sound.
- Every gameplay event has a sound (`assets/sfx`), panned and attenuated by position. Round-flow cues (countdown, fight, round won or lost) and the knockout play on their own bus and duck the rest of the mix, music included.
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
| `moveSpeed` | Top speed, m/s (the arena is 36 m across) | about 6; 5.5 slowest · 6.5 fastest (tested) |
| `radius` | Collision and hit radius | 0.7 m |
| `weight` | Divides knockback distance (§2.3) | 0.9 light · 1 normal · 1.2 heavy; allowed 0.8–1.3 |

Every kit fills the same seven slots, and a slot means the same thing on every champion, so a player who knows one champion knows where the escape and the answer are on all of them, and an opponent knows what to expect. These are strong defaults ("almost always"), not laws: break one only when the kit still has an escape, a defensive answer and a way to move an enemy.

| Slot | Key | Role | Usual forms | Typical cooldown |
|---|---|---|---|---|
| primary | LMB | Basic attack: spammable, the main energy source | projectile, melee cone | 0.3–0.5 s after a 0.2–0.4 s wind-up |
| secondary | RMB | Alternative attack or the signature skill-shot | heavy projectile, hook | 4.5–6 s |
| mobility | Space | Escape or repositioning | blink, leap, dash, roll; sometimes a self-buff (haste, brief immunity) | 7 s |
| q | Q | **Defence**: the answer to the enemy's move | counter, parry, reflecting shield, absorb shield, a stance that guards one side, heal | 9.5 s |
| e | E | **Strike or area skill**; usually the kit's knockback or control | bash, ground AoE, nova, stun | 8 s |
| companion | R | One command for the companion; costs a quarter of the energy bar (25) | sentry, pounce | 4.5–6 s |
| ultimate | X | Costs the whole energy bar (100) | big AoE, channel | none |

Where the knockback sits is a choice: usually on E (Grakk's Shield Bash), sometimes on the defensive Q as a "get off me" (Pyra's Flame Shield pushes while it shields, so her E is free to be a stun). What matters is that the kit has one (§2.3).

### Pyra — Fire Mage, ranged

HP 170 · speed 6.0 m/s · weight 0.9 (light: shoved 11% further). Kites, applies burn, punishes bad positioning.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Fire Bolt | Projectile | Wind-up 0.3 s (move ×0.55), 19.3 m/s, range 13 m, 11 dmg + fading snare 25% over 0.7 s, cd 0.31 s. Spine VFX: `pyra_cast`, `pyra_bolt_loop` on the bolt, `pyra_bolt_hit` |
| RMB | Fireball | Heavy projectile | Wind-up 0.6 s (move ×0.4), 14.5 m/s, range 15 m, 20 dmg + burn 4/s for 3 s, cd 4.4 s. Splits into 3 when passing through the Wisp. Spine VFX: `pyra_cast_big`, `pyra_fireball_loop` on the ball (smaller on the three shards), `pyra_fireball_hit` |
| Space | Blink | Teleport to cursor | Up to 7 m, cd 7 s. Spine VFX: `pyra_blink_out` where she left, `pyra_blink_in` where she arrives |
| Q | Flame Shield | Knockback + shield | Instant. Enemies within 3.4 m: 6 dmg, knocked back **3 m** (slam); pushes crates; shield 25 for 2.5 s, cd 9.5 s. (It was 5 m before the floor could be broken: an instant, unannounced shove that long is a ring-out button.) Spine VFX: `pyra_nova` |
| E | Ring of Fire | Delayed AoE at cursor | Wind-up 0.2 s, max range 11 m, r 2.6 m, delay 0.85 s, 18 dmg + stun 0.8 s, **floor 50**, cd 8 s. Spine VFX: `pyra_ring_burst` when it goes off |
| R | Wisp | Companion command | See §2.1 |
| X | Meteor | Big delayed AoE | 100 energy, wind-up 0.3 s, max range 13 m, r 3.6 m, delay 1.2 s, 45 dmg + stun 0.5 s, **floor 100** (the crater drops). Spine VFX over the code-drawn rock: `pyra_meteor_warn` on the ground for the whole fall, `pyra_meteor_sparks` on the impact |

### Grakk — Warrior, melee

HP 212 · speed 6.1 m/s · weight 1.2 (heavy: shoved 17% less). Was 220 HP and 6.4 m/s: the toughest-but-one and the fastest-but-one at once broke the "tougher is slower" rule, and bots won 85–90% of Grakk–Gochu games. Second pass (November 2026): HP 220 → 212, Counter stun 1 → 0.75 s, empowered Cleave 26 → 24; his bot average went from 64% to about 50% (100 matches a pairing: 42% against Pyra, 33% against Cairn, 53% against Lune, 74% against Gochu). Third pass (November 2026): Cleave narrowed to a chop (±60° → ±25°, 2.9 → 3.2 m) and the Harpoon replaced by Axe Throw (12 dmg + fading slow 40% over 1.5 s; no pull). A first try at 16 dmg + 50% over 2 s took his bot average from about 51% to 57% (40 matches a pairing); at the final numbers, 100 matches a pairing: 42% against Pyra, 31% against Cairn, 50% against Lune, 87% against Gochu, 49% against Quill. Bots aim the narrow cone almost perfectly, so its cost shows in human play, not in this table. Closes distance, slows, doesn't let go.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Cleave | Melee cone (a chop) | Wind-up 0.28 s (move ×0.8), range 3.2 m, **±25°**, 14 dmg + fading snare 25% over 0.6 s, cd 0.37 s. Empowered: 24 dmg + slow 50% 1.5 s. Spine VFX: `grakk_cleave_slash` on the swing, `grakk_cleave_hit` on a hit (×1.3 empowered) |
| RMB | Axe Throw | Projectile skill-shot | Wind-up 0.35 s (move ×0.5), 18 m/s, range 10 m, hitbox r 0.45 m, 12 dmg + **fading slow 40% over 1.5 s**, pushes crates (6 m/s), cd 6 s. No pull. Drawn as his own axe, cut from his model (`assets/characters/grakk_axe.glb`, `tools/characters/extract_prop.py`; `visual.shape: "prop"`), twice its size in his hand, spinning flat, with no trail. The axe stays in his hand while the thrown one flies (the model is one skinned mesh). Spine VFX: `grakk_axe_throw`, `grakk_axe_hit` (for now the Harpoon's two animations) |
| Space | Leap | Arc jump | Up to 8 m in 0.55 s, landing marker shown. Landing r 2.4 m: 14 dmg + slow 40% 1.5 s, **floor 34**, cd 7 s. Spine VFX: `grakk_leap_land` |
| Q | Counter | Stance | 1 s, move ×0.5. Negates a hit; attacker within 8 m: stun 0.75 s + 12 dmg; empowers next LMB for 3 s, cd 9.5 s. Spine VFX: `grakk_counter_stance`, `grakk_counter_hit` when it is struck |
| E | Shield Bash | Melee cone | Wind-up 0.25 s, range 3.1 m, ±52°, 10 dmg + stun 0.5 s, knockback 3 m; **slam: stun 1.2 s, +10 dmg**; pushes crates, cd 8 s. Spine VFX: `grakk_bash_hit` |
| R | Hound | Companion command | See §2.1. Spine VFX on its blows: `grakk_hound_bite`, `grakk_hound_pin` |
| X | Whirlwind | Channel | 100 energy, 2.4 s, move ×1.15, unstoppable, 7 dmg every 0.3 s in r 3.2 m. Spine VFX: `grakk_whirlwind_loop` around him while he spins, `grakk_whirlwind_tick` on every tick, `grakk_whirlwind_end` |

### Cairn — Mason, melee

HP 240 · speed 5.9 m/s · weight 1.25 (the heaviest: shoved 20% less). Rebuilds the arena to suit him and drives the enemy into it: everything he does is done to the ground or to stone. The toughest and the slowest; no stun of his own: his damage is in his maul and in slams.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Maul | Ground smash | Wind-up 0.32 s (move ×0.8), then the maul comes down on a circle of r 1.6 m whose middle is 1.9 m in front of him (it reaches 3.5 m ahead and starts under his feet): 18 dmg + fading snare 25% over 0.6 s, **floor 10** (not the tile he stands on), cd 0.42 s. Bats crates away from him (9 m/s: enough to hurt who they reach). **Knocks the resting Boulder on, 6 m away from him** (§2.1) |
| RMB | Raise Wall | Raised wall | Wind-up 0.35 s, up to 7 m away, 3 m wide across the aim, 40 HP, stands 5 s, at most two (a third crumbles the oldest), cd 5 s |
| Space | Ram | Charge | **Wind-up 0.22 s** (move ×0.5) with its path drawn on the ground, then 2–6 m (to the cursor) at 20 m/s. First enemy: 12 dmg, carried to the end of the charge and 1.5 m further; **slam: stun 1 s, +10 dmg**. Shoves crates. **Into the resting Boulder: it rolls 8 m along the charge and the charge ends there**, cd 7 s |
| Q | Stoneskin | Brace | 1 s: no damage, no control, no movement; then r 3 m: 6 dmg + knockback 3 m (slam). The answer to a Leap or a Meteor, cd 9.5 s |
| E | Shatter | Ground line | Wind-up 0.4 s, 8 m long, 1.8 m wide, 22 dmg + slow 35% 1.2 s, **floor 50** on every tile it crosses (not the one he stands on). His own wall on the line bursts: r 3 m, 14 dmg + knockback 3.5 m away from the wall. cd 8 s |
| R | Boulder | Companion command | See §2.1 |
| X | Colosseum | Ring of walls | 100 energy, wind-up 0.4 s, up to 9 m away, r 4.5 m, ten pieces of 40 HP, 5 s. Inside, **slam damage ×2**, for everyone, Cairn included. Pieces go up only where there is floor: at the edge the arena wall closes the ring, a hole leaves a gap |

### Lune — Moon priestess, manipulator

HP 170 · speed 6.5 m/s · weight 0.85 (the lightest: shoved 18% further). Marks the enemy with her shards and cashes the marks in with what she moves: Ebb at range, Surge up close, crates, the Maelstrom. She moves the enemy, the objects on the field and herself. Her kills are ring-outs and crates.

The volley and the mark replaced a single 8 dmg shard (16 dmg/s, the weakest basic attack): bots won about 40% of her matchups with it (20% against Grakk), and she had nothing to do between cooldowns. The shards alone are still modest; the damage is in the combo shards → Ebb (9 + 8 + 12 = 29, from range) or shards → Surge (9 + 10 + 12 = 31).

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Moonshard | Projectile volley | Wind-up 0.2 s (move ×0.65, also while the volley is out), then **3 shards 0.08 s apart**, each aimed at the cursor as it is then: 26 m/s, range 11 m, 3 dmg + fading snare 25% over 0.5 s + **a moon mark**; cd 0.34 s from the first shard (a volley every 0.54 s, 16.7 dmg/s if all land). A stun, a shove or her own cancel (C) cuts the volley short. **Moon mark**: up to 3 stacks, 3 s, refreshed by each shard; her next blow that is not a shard (Surge, a crate she threw or sent flying, the Moon's crates, Maelstrom) spends them for **+4 dmg per stack** (+12 for a full volley). Burns, zones and slams do not spend them (the shove that caused a slam already did); another champion's blow neither |
| RMB | Ebb | Shove shot | Wind-up 0.35 s (move ×0.5), heavy, 19 m/s, range 12 m, hitbox r 0.5 m, 8 dmg + knockback 3 m along its flight (slam); **spends moon marks** (8 + 12 after a full volley). A crate in its way is sent on at 16 m/s and hits like any flying crate. cd 5.5 s |
| Space | Flight | Flight | 1.5 s, move ×1.25 (about 12 m): no knockback, no pull, no falling; passes over holes, crates and wood barriers, not over concrete or raised walls; cannot cast. Ending it over a hole is a fall. cd 7 s |
| Q | Gravity Well | Gravity well | Instant. A well of r 1.8 m opens 2.6 m in front of her for 2 s: enemy projectiles that fly into it are swallowed (her own pass). Every 0.5 s the tiles within 1.3 m of its middle take **floor 50**: cracked at 0.5 s, crumbling from 1 s, a hole 3–4 tiles wide at 2.5 s. It moves nobody: the hole is a moat she chooses, and a ring-out for whoever is shoved over it. cd 9.5 s |
| E | Surge | Melee cone | Wind-up 0.25 s, range 3.2 m, ±45°, 10 dmg + knockback 3.5 m; crates fly about 7 m. cd 6.5 s |
| R | Moon | Companion command | See §2.1 |
| X | Maelstrom | Delayed AoE | 100 energy, wind-up 0.3 s, max range 11 m, r 3.5 m; for 0.9 s enemies inside are dragged to the middle at 4.5 m/s, then 26 dmg + root 0.6 s, **floor 100 within 2.2 m**: the middle drops, the rim of it stays |

The Maul was a melee cone (range 3 m, ±55°, above the ground) until November 2026. It became a blow into the ground so that the kit reads as one idea (the mason works the floor and the stone on it), and so that the Boulder is something to play with after it stops: sent out, it is a second projectile waiting where it lies. Same damage, wind-up and cooldown; the circle covers about what the arc did. In bot batches (normal, 40 matches a pairing) nothing moved beyond noise: Cairn won 32% → 25% against Pyra, 67% → 77% against Grakk, 48% → 57% against Lune, 80% → 80% against Gochu, 68% → 55% against Quill, and the floor lost no more tiles than before (rounds are too short for ten blows on one spot). The bot knocks the Boulder on only when it happens to lie between it and the enemy (it then stands still for the blow, so that the Boulder goes straight); what a person does with it is the open question (§8).

Changed from the first concept sheets to fit the game as it is now: Cairn is a melee champion (the Pebble shot became a maul swing); Q and E trade places on both (Q defends, E strikes); the ultimate is on X; companions have no free default behaviour (§2.1), so the Boulder does not walk beside Cairn blocking shots and the Moon does not orbit Lune; the crate-lifting Lift was replaced by Ebb (it was a dead button once the four crates were broken, and gave her nothing against a melee dive); Maelstrom's hole is a real one (§2.4), so it stays for the round instead of closing after 4 s.

### Gochu — Crab infiltrator, melee skirmisher

HP 190 · speed 6.5 m/s · weight 0.9 (light). A small, wiry crab who stands upright on two legs and has four arms (one big claw, one dainty claw, a thin lower pair); a runaway from a pot of chili ramen. One sentence: **vanishes, strikes from the steam, shoves the enemy into something solid and slips away sideways.**

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Sear Claw | Melee cone | Wind-up 0.21 s (move ×0.85), range 2.75 m, ±55°, 12 dmg + fading snare 25% over 0.6 s, cd 0.30 s. **Ambush** (empowered by Broth Steam): 26 dmg + slow 45% (1 s) |
| RMB | Spicy Tteokbokki | Projectile | Wind-up 0.32 s (move ×0.55), 19 m/s, range 12 m, 21 dmg + burn 4/s for 3 s, cd 4.2 s. Was 18 dmg at 17.5 m/s: he was the weakest bot in every pairing |
| Space | Side Scuttle | Scurry dash | 2.5–6.5 m in 0.28 s, slips through champions, leaves 3 chili-sauce zones (r 1.5 m, 3 s: 5 dmg + burn 3/s + slow 25% every 0.5 s), cd 5.5 s |
| Q | Broth Steam | Veil (stealth) | Instant. A steam cloud where it starts; unseen by enemies for 2.2 s unless one is within 2.5 m (they see a shimmer), move ×1.25, empowers the next Sear Claw for 3 s. Starting any other ability, a direct hit, a slam or a flying crate ends it (burns and zones do not), and with it the unspent ambush: only Sear Claw spends it. cd 9 s |
| E | Spicy Crab | Melee cone | Wind-up 0.28 s, range 3.3 m, ±52°, 18 dmg + knockback 4 m (**slam: stun 1 s, +10 dmg**); shoves crates, cd 7.0 s |
| R | Kimchi Jar | Companion command | See §2.1 |
| X | Crab Ramen | Delayed AoE + zone | 100 energy, wind-up 0.3 s, max range 11 m, r 3.4 m, delay 0.8 s, 28 dmg + burn 5/s, **floor 65**, leaves 3.5 s broth zone (6 dmg + burn 4/s + slow 35% every 0.5 s) |

Burn belongs to the ranged and lingering parts of the kit (Tteokbokki, sauce, broth); the close-range hits are about the ambush and the shove.

Combos the kit is built around:

- **Ambush**: Q → walk in unseen → Ambush Sear Claw (slow) → Spicy Crab into a wall → slam stun → Sear Claw.
- **Jar anvil**: Kimchi Jar rolls and stands behind the enemy (it is the wall when there is none) → Spicy Crab into the jar (slam, 1 s stun) → Sear Claw pinches.
- **Pot finisher**: with a full bar, any Spicy Crab slam (wall, pillar, crate or jar) → Crab Ramen at once: it lands at 0.3 + 0.8 s, as the 1 s stun ends. Not right after the jar: the command costs 25 of the 100 energy the ultimate needs.
- **Through and back**: Side Scuttle through the enemy (sauce behind) → turn → Spicy Crab sends them back across the sauce.
- **Way out**: Tteokbokki from range, Side Scuttle away over the sauce, Broth Steam when they still follow.

Stealth rules: the veil is part of fog of war (ADR 0006). `visibleTo` hides a veiled champion from every enemy eye further than the reveal range, line of sight or not, and before the 1 s reveal that damage gives (so a burn ticking on it does not show it). Bots therefore chase it to where they last saw it; the client hides its model, bar, edge arrow and damage numbers, draws a shimmer for an enemy within the reveal range and a see-through model for its own side. Online, the host still sends its position to the guest (the same prototype limitation as the fog).

### Quill — Porcupine bruiser, close range

HP 205 · speed 6.0 m/s · weight 1.0. An upright porcupine with a crown of bone quills tipped with venom magenta. One sentence: **backs into the enemy: at arm's length his quills land whole, a long quill nails them to whatever is behind them, and a hit in his back takes half and is answered.** The reference is Dota's Bristleback and the animal itself (a porcupine attacks by running backwards into what threatens it).

His reach is a shotgun's: more than a melee swing, far less than a ranged champion's. He is the roster's defensive champion, with two buttons that cut damage (§3 "Character design guide"), and his defence has a stated hole: **it reduces damage and nothing else.** A shove throws him as far as anyone (weight 1.0), a ground strike comes from below his quills, and a ranged champion who keeps away takes one quill in five.

| Slot | Ability | Behaviour | Starting values |
|---|---|---|---|
| LMB | Quill Spray | Projectile **fan of 5**, 9° apart | Wind-up 0.3 s (move ×0.75), 22 m/s, range 7 m, **4 dmg a quill** + fading snare 25% over 0.6 s, cd 0.45 s. All five land within about 2.7 m (20 dmg, 26.7 dmg/s: a little above the melee champions, and only from inside their reach), three within 5.5 m (12), one further out (4) |
| RMB | Long Quill | Projectile, shoves | Wind-up 0.4 s (move ×0.5), heavy, 22 m/s, range 11 m, hitbox r 0.3 m, 14 dmg + knockback 3 m along its flight; **slam: stun 1 s** ("nailed"). cd 5.5 s. Mechanically close to Lune's Ebb; what is his own is the longer slam stun |
| Space | Tumble | Roll | **Spins on the spot 0.6 s**, then rolls 3–8 m (to the cursor as it is then) in 0.4 s; **takes 50% less damage** from the press to the end of the roll (`guard`). First enemy: 12 dmg + knockback 3 m the way he rolls (**slam: stun 0.8 s**), and the roll ends there. Cooldown 8 s, paid at the press. It is a way in, not a way out: 0.6 s on the spot is longer than any melee wind-up |
| Q | Bristle | Bristle stance | Wind-up 0.3 s (move ×0.6: he turns his back to the cursor), then 1.5 s, move ×0.6, turning at 100°/s. Direct hits from the 150° arc he has turned to the aim: **−50%**, and each is answered with a **Quill Spray** along his facing, at most once per 0.3 s (five in a stance at most). Ground strikes pass. He cannot attack or cast; C drops the stance. cd 9.5 s |
| E | Back Drop | Leap, landing throws | Jumps back first to a point up to 4 m in 0.5 s (7 m at first, cut after the bot batch) and comes down on his quills: r 2.2 m, 12 dmg + knockback 2.5 m away from where he lands, **floor 30**. cd 8 s. His only ground strike, and a way in that is not the Tumble: land just short of the enemy and they go on into the wall behind them |
| R | Hoglet | Companion command | See §2.1 |
| X | Quillburst | Projectile **ring of 16** | 100 energy, wind-up 1 s (move ×0.2: he curls into a ball that spins faster and faster while the quills stand out of it; when they fly they are gone from him, and his coat grows back over 3 s, a look only), then 16 long quills 22.5° apart, 24 m/s, range 10 m, hitbox r 0.3 m: 24 dmg + knockback 4.5 m (**slam: stun 1.4 s, +15 dmg**). One quill a target, thrown straight away from him. Within about 5 m no gap between two quills is wide enough to stand in; further out it can be dodged. The quills do 4 damage to walls, so the arena wall behind the enemy stands and they are nailed to it, not thrown out through it. With the Hoglet curled up somewhere, it fires its ring of 8 at the same moment |

**Quills in the enemy** (`barbs`, status `quills`). Every hit of his leaves a quill stuck in the enemy, a whole spray one: Quill Spray, the Bristle answer, Long Quill, Tumble, Back Drop, the Hoglet's ball and ring, Quillburst. Up to **5**, each hit refreshing them to **4 s**. The next slam he causes drives them all in: per quill **+3 slam damage, +0.06 s of stun, +30% damage to the wall or obstacle** (five: +15, +0.3 s, two and a half times as hard on the wall). A Long Quill into a wall after a few sprays hits for 14 + 10 + 15 and nails for 1.3 s; a wall that would take two shoves takes one. They are spent on the slam, and only his own count (another champion's slam does not spend them, and his first hit replaces anyone else's).

Changed from the first draft (a marksman: a ricochet shot, a charged Longshot, a Recoil, a reflecting Quill Coat, a Spike Trap, the Owl, a piercing Impaler). Nothing in that kit but the Coat had to do with being covered in quills, and a sniper wants nobody near him while a porcupine wants to be touched. The kinds it used stay in the sim (§2 "Ability archetypes").

Art, as it stands. The portrait, the select tile and the animated model were made for the marksman and are kept: the same porcupine, and his clips are mapped to the new abilities by what the body does (`characters.ts`): the quick throw for Quill Spray, the coiled throw for Long Quill, the library's jump backward for Back Drop (the body turned about), the guard pose held through Bristle and through Tumble (the view turns the back to the aim, and turns the body over in the roll), the coil held through Quillburst's wind-up and let go. His shots are **drawn as quills** (`visual.shape: "quill"`: a long venom tip, a dark band and a short bone root, turned to the way it flies, with no halo and only a wisp of a trail), not as glowing balls. Drawn icons: Quill Spray, Long Quill and Tumble use icons of the first set (`spray`, `needle`, `tumble`), the ultimate keeps the great spike (`impaler`); Bristle and the Hoglet have line icons, Back Drop borrows Grakk's leap icon, and the Hoglet a placeholder model, until theirs are made. Not made yet: clips of his own for the roll and the bristle (a curl, a turn-about), the trap on the portrait's belt.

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
- **Pin cushion**: sprays point-blank (a quill each) → Long Quill or Back Drop into the wall behind them: the slam drives them all in.
- **Bowling**: Hoglet down → Tumble into it: the ball goes ahead into the enemy, the roll follows into the same enemy.
- **Two centres**: Hoglet behind the enemy → Quillburst: thrown at the Hoglet by his ring, or caught by its ring on the way.
- **Everyone out**: Quillburst when they are slowed, stunned or point-blank, with a wall, a hole or the Hoglet behind them.

### Dummy

Training target: 300 HP, no abilities, not pickable.

### Character design guide

Rules for inventing a champion. How one is drawn (line, palettes, portraits, icons) is in [`ART_STYLE.md`](ART_STYLE.md).

- **Anyone can be a champion.** Humans are not the default: beasts, constructs, spirits, undead, things with too many arms are all welcome, as long as the silhouette reads from the top-down camera and the kit fills the seven slots. (Pyra and Grakk happen to be human and stay human.)
- **Start from one sentence**: what this champion does to the enemy's position. "Keeps them away and punishes where they stand" (Pyra), "catches up and doesn't let go" (Grakk). The kit, the companion and the look follow from it.
- **Fill the slots by their roles** (table above): LMB and RMB attack, Space escapes, Q defends, E strikes or controls. A new champion should feel familiar under the fingers in the first ten seconds.
- **No button that depends on a resource that runs out.** Crates break and do not come back; a skill that does nothing without one is a dead slot for the rest of the round (Lune's Lift). Let objects *add* to a skill (Ebb sends a crate on), never *gate* it.
- **Decide what each movement does over a hole** (§2.4): a shove (knockback) is the ring-out tool and drops the enemy into the first hole it slides over; a pull, a carry, a charge or a scurry flies over holes and only its end point counts; a slow drag (a whirl, a well) is along the floor. A long instant-death line from range (a pull through every hole on the way) is not allowed.
- **Give the kit a way to move an enemy** and decide what it combines with: a wall (slam), a hole or a gap in the wall (ring-out), a rift, the zone, a delayed AoE, the companion (§2.3). A knockback with nothing to push into is a wasted button.
- **Decide how the kit takes the arena apart** (§2.4): which abilities strike the ground and how hard (`floorDamage`), and which only break walls. A kit with no ground strike cannot make holes and has to use the ones the enemy makes.
- **One hard defensive tool, not two, unless defence is what the champion is.** A kit with a counter and a shield and an escape has no weakness to play around. A veil (stealth) counts as the defensive tool. A champion whose concept is defence may have two defensive buttons (Quill: a stance and a guarded roll), on one condition: the kit names what its defence does *not* cover, and the rest of the kit does not cover it either (Quill's cut damage and never stop a shove, a ground strike or a kiter).
- **Build control from the status table** (§2 "Status effects") before inventing a status. Hard control (`stun`, `silence`) on anything but a telegraphed or punishing ability makes a kit oppressive; a fading `slow` is the default on basic attacks. A genuinely new status is a design decision: it must read on the screen: a tag of at most 6 letters with a colour of its own (§2 "Status effects"), and a visual on the model, because another status can take the one slot over the health bar from it.
- **The companion extends the kit** (§2.1); it never covers the kit's weakness for free.
- **Pick a palette nobody else owns** before any art is made; it also sets the signature `color` in content (telegraphs, VFX, UI).
- **Stats**: three numbers the player sees: `hp`, `moveSpeed` and `weight`, within the reference ranges above. A champion that is tougher or heavier is slower or shorter-ranged: rank the roster by HP and by speed, and a champion near the top of both (Grakk at 220 HP and 6.4 m/s) needs a reason or a nerf.
- **Every basic attack gives the kit something to do between cooldowns.** If it is weak by design, it should set up the rest of the kit (Lune's marks are spent by her other blows), so the player is never only waiting. No hidden stats (armour, crit, attack speed): the same hit always takes the same number off. Damage reduction exists only as a visible, timed status (`guard`, a bristle stance; §2 "Status effects"), never as a number on the champion.

### Adding content

- **New champion from existing mechanics**: add `packages/content/src/champions/<id>.ts` (stats, seven abilities, optional companion, bot profile), register it in `packages/content/src/index.ts`, add a model in `apps/client/src/game/render/Units.ts` and an emblem and line icons in `ui/icons.ts`. Painted art is optional and comes later: a portrait, a select tile and ability icons in `assets/art/`, registered in `ui/art.ts` (the menu and the HUD fall back to the line icons without it). Decide the champion's palette first (`ART_STYLE.md`), then follow `assets/art/README.md`. The sim, the bot (it decides per ability *kind*), the HUD, telegraphs and the menu pick it up from the data. `content.test.ts` checks the kit is complete and dodgeable.
- **New mechanic**: add a `kind` to the `Ability` union in `types.ts` and one function to `behaviors` in `packages/sim/src/abilities.ts` (TypeScript refuses to compile until every kind has one). Add a scenario test, a bot rule in `bot.ts` if bots should use it, and a telegraph in `Fx.ts` if it has a wind-up shape of its own. Decide which side of the §2.4 rule it is on: if it strikes the ground it takes a `floorDamage` number and calls `damageFloor`; either way it calls `damageStructuresInArea` (or `damageObstacle` / `damageRim`) for what it hits.
- **Statuses on a hit, a zone or the caster**: list them as data, `status: [{ id: "slow", duration: 1.2, amount: 0.35 }]` on an `OnHit`, `self: [...]` on any ability, or a `buff` ability. `content.test.ts` checks each spec (a duration, an amount where the status takes one).
- **New status**: a row in `STATUSES` (`statuses.ts`): category, stacking, what it blocks, and how it reads (its `label`: one bare word of at most 6 letters; a `color` no other status has; its `rank`, which decides who gets the one slot over the health bar, §2 "Status effects"). Most need nothing else: immunity, stacking, blocking, ticking, the tag over the health bar and snapshots follow from the row. Damage or healing over time is a row as well (`tickInterval` + `periodic: "damage" | "heal"`, like burn and regen): a poison needs no sim code. Only a status that does something the flags cannot say needs code, in one place: a speed effect in `statusSpeedFactor`, a sight rule in `vision.ts` (`status.ts` has the queries). Add a test in `status.test.ts`.
- **New on-hit effect that is not a status** (a new kind of displacement): add a field to `OnHit` and handle it in `applyOnHit` (`combat.ts`).
- **New companion**: a `CompanionDef` in `companions.ts` (attack: none / ranged / melee; command: sentry / pounce / roll / well), and a model for its id in `CompanionView` (`render/Units.ts`). A rolling companion that its owner should be able to knock on while it lies: `companionPush` (meters) on the owner's ground smash or charge.
- **New sound**: drop `assets/sfx/<id>.mp3` (variants as `<id>_2.mp3`, ...), add it to `apps/client/src/audio/manifest.ts`, reference the id from the ability's `sfx`. Sources and post-processing: `assets/sfx/README.md`.
- **New music track**: put the download in `art-source/sfx/music/`, add it to `tools/sfx/import-music.mjs`, run it, list the id in `MUSIC` in the manifest and the source in `assets/music/README.md` (CC0 or equivalent only).

### Bots

Same rules as players, no cheating: a bot produces the same per-tick input a human does (move, aim, pressed slots) and waits out the same wind-ups. Ability usage is decided per ability kind, so a champion built from existing kinds gets a working bot. Difficulty scales reaction time, aim error, target leading, dodge chance and ability use rate. Behaviours: keep preferred range, strafe, dodge projectiles and AoEs, use mobility/counter defensively, contest the orb, avoid the zone and erupting rifts, command the companion, attack the player's companion when it is close, shoot through breakable wood cover, look for slams (Shield Bash / Flame Shield with a wall behind the target). (Grakk's bot combo *Hound pins → Harpoon to the Hound* sleeps with the Harpoon gone: it fires for any projectile with `throughCompanion: pullCaster`.)

Per kind, for Quill's mechanics: a fan is fired like any basic projectile, a ring only from where no gap between two of its shots is wide enough to stand in, and at an enemy who is held (stunned, slowed, winding up) or point-blank, eagerly with a wall or a hole behind them; a bristle stance goes up at the first sight of a blow that has a side (eagerly against a melee swing from within reach, never against a ground strike), toward a shot that will land after the stance is up, and against a channel grinding next to the bot; a roll is started at an enemy who cannot step aside, or from further than 4.5 m as a way in, and only when it ends on floor; a post companion is sent just behind the enemy, as a wall is. For the kinds without a champion (the marksman kit): a charged shot is started at a target in the clear and let go once it reaches (held to the full charge when the target cannot step aside or has a wall or a hole behind it); a reflect answers a projectile about to hit or a heavy shot being wound up close by; a trap goes where the enemy is heading, or between the two at once when a melee champion is closing in; enemy traps a bot can see are stepped round; a recoil is a mobility skill aimed at the mirror point of where the bot wants to go, and only when the slide ends on floor; a projectile that shoves is fired eagerly at an enemy with a wall or a hole behind them.

Per kind, for the newer mechanics: a gravity well is opened toward a shot that is about to hit, or in front of a heavy shot being wound up (as a wall is); a wall goes behind the enemy (something to slam them into) or in front of a heavy shot being wound up; a charge is used when it ends on floor (holes on the way do not matter), and eagerly when the carry would end in a wall or over a hole; a shove shot (Ebb) is fired eagerly at an enemy within 4 m or with a wall or a hole behind them; a brace answers a hit it sees coming or a Leap landing on it, never on a tile that the next ground strike would take (half its health gone); a ground smash is used like a melee arc, and aimed at the bot's own resting Boulder when the enemy stands further along the same line, within its roll; a held crate is thrown as soon as there is a line; a float answers a shove or a hook being wound up, or gets a bot off a tile that is about to drop; a swap takes a bot away from an enemy on top of it, to the crate furthest from that enemy. A charge is started only from close or at an enemy who cannot step aside, and is kept on the enemy through its wind-up. In 2v2 a bot fights the nearest enemy still standing.

Bots and the abyss (§2.4): a bot predicts its own path a third of a second ahead (with its momentum) and steers around holes, crumbling tiles and gaps in the wall; walks off a crumbling tile by the shortest way and jumps off if walking is too slow; never blinks, leaps, charges or scurries onto a hole. It looks for ring-outs: it shoves when the enemy has a hole or a gap behind them. (A pull flies over holes, so a hook is never thrown for one.)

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
| Audio | Web Audio API: one-shot samples (`assets/sfx`: ElevenLabs sound effects, Kenney CC0 packs, cues synthesized by `tools/sfx/synth.mjs`) and streamed music loops (`assets/music`, CC0) | Engine in `apps/client/src/audio`; sound ids are referenced from ability data. |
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
- Owns all gameplay: movement, collisions (circles vs circles and the arena edge), abilities, projectiles, ground effects, statuses, orb, zone, the floor and the wall coming apart, rounds.
- Emits **gameplay events**: `AbilityCast`, `ProjectileSpawned`, `Hit`, `StatusApplied`, `Died`, `OrbBroken`, `FloorCrumble`, `Fall`, `RoundEnded`, …
- Runs identically on the server (authoritative) and on the client (prediction, bots, offline practice).

| Module | Owns |
|---|---|
| `state.ts` | State types, `createMatch`, round reset |
| `match.ts` | `step`: phases, input, system order, round/match flow, training commands |
| `abilities.ts` | `tryCast → wind-up → fire`, one behaviour per ability kind |
| `vision.ts` | Fog of war: `visibleTo(state, team, unit)`, a pure query used by bots and the client (ADR 0006) |
| `combat.ts` | `hurt`, `heal`, knockback/pull, slams, `applyOnHit`; damage to walls, pillars, the arena wall and the floor |
| `status.ts` | Status effects: `applyStatus` (immunity, stacking, interrupts), ticking, cleanse, and the queries (`hasStatus`, `blocked`, `isUnstoppable`, `statusSpeedFactor`…) |
| `units.ts` | Champion timers, movement, casting, channelling, collisions |
| `projectiles.ts` | Projectiles, delayed ground effects, lingering hazard zones |
| `companions.ts` | Companions: summoning, their commands (sentry, pounce, roll, gravity well), leaving |
| `obstacles.ts` | Raised walls and Colosseums running out, crates |
| `floor.ts` | Floor layout (tiles) and wall sections from content; "is there floor here" queries |
| `terrain.ts` | Crumbling tiles dropping; obstacles, wall sections and units falling into the abyss |
| `hazards.ts` | Orb, sudden death (zone, rifts) |
| `bot.ts` | Bot AI |
| `headless.ts` | `runBotMatch` for batches and tests |

### 5.2 Content as data (`packages/content`)

- Champions and abilities are typed data: numbers, shapes, timings, statuses, VFX/SFX ids.
- Ability **behaviour** is a small set of reusable building blocks (projectile, cone, ground AoE, dash, stance, channel) plus hooks for special cases.
- Balance changes touch data only, never sim logic.

### 5.3 Netcode model

> Prototype note: an initial WebRTC P2P implementation (host-authoritative Team 0 + Guest prediction/reconciliation, 20 Hz snapshots) is live for static Vercel hosting — see [`docs/adr/0003-webrtc-p2p-prototype.md`](adr/0003-webrtc-p2p-prototype.md).

1. Client sends **inputs** every tick: move vector, aim point, pressed buttons, sequence number.
2. Server simulates authoritatively and sends **snapshots** (positions, HP, statuses, cooldowns) plus events.
3. Client **predicts its own champion** (movement, cast starts) and **reconciles**: on a snapshot, rewind to the server state and replay unacknowledged inputs.
4. Other entities are rendered **interpolated** ~100 ms in the past.
5. Own projectiles may be spawned predictively for responsiveness and matched to server ids.
6. **Hits and damage are decided only by the server.** Lag compensation (rewinding targets on hit checks) comes later, if needed.

### 5.4 Client (`apps/client`)

- Reads sim state, interpolates and drives meshes, animations, VFX, audio and HUD. **Never mutates sim state.**
- `game/Game.ts` runs the loop (fixed ticks + render interpolation) and input; `game/render/GameView.ts` owns the scene and maps events to effects and sounds; `render/Fx.ts` draws telegraphs, `render/Hazards.ts` the zone and rifts, `render/Floor.ts` the floor tiles and the arena wall, `render/Overlay.ts` health and cast bars; `game/Hud.ts` the HUD; `ui/` the React menu and training panel.
- **The floor** (`render/Floor.ts`) is drawn from sim state, not from events, so a kill cam rewind or a snapshot that skips ahead always shows what the sim has. All standing tiles are one mesh sharing one painted texture (the seams in the picture are the tile edges; cracks are painted onto it as tiles lose health). A crumbling or dropping tile is taken out of that mesh and becomes a mesh of its own for as long as it shakes and falls.
- The main menu (`ui/Menu.tsx`) has no panel over the scene: the bot-vs-bot demo fight is the backdrop and stays visible in the middle. Left: the champion picker (a row of portrait tiles that wraps as the roster grows) and the picked champion (name, role, the three stats, the kit as an icon row that mirrors the HUD slots). Right: the champion's portrait. Bottom centre: the play bar (mode, bot difficulty or the online lobby, the start button), drawn in the ink style. Switching champions is never a cut: the portrait and the text cross-fade, the outgoing portrait leaves first and the new one follows, and the demo fight cross-fades: the old fight keeps playing above the restarted one while it fades away, so the screen never goes dark and never freezes. Reference text never goes on the front page: ability descriptions show one at a time under the icon row, controls and arena rules live in the "How to play" dialog (`ui/HowToPlay.tsx`).
- **Text chat** (`ui/Chat.tsx`, bottom left, see-through): Enter opens it, Shift+Enter opens it on the team channel, Tab switches "all"/"team". Closed, it shows new lines for 10 s and fades them out. Online the text goes over its own P2P channel (`chat`) as `ChatPacket` (`packages/protocol/src/chat.ts`): no name travels with it, the receiver labels a line by the peer it came from; the sender never sends a team message to a peer on the other team, and the receiver drops one anyway. Text and the peer's name are cleaned up (one line, no control or invisible characters, 200 / 24 characters); a flood guard (a burst of 5, then one message per 0.8 s) holds back sending and drops excess on arrival. In a 1v1 room the opponent is always on the other team, so team messages stay local until there are human teammates.
- Maps gameplay events to presentation through data: an ability names its sounds (`sfx`) and its Spine effects (`vfx: { fire, hit }`, `mark` for a delayed area's warning, `loop` for what is held on a channelling caster or on a projectile in flight, `tick` / `end` for a channel, e.g. `grakk.cleave` → `grakk_cleave_slash` / `grakk_cleave_hit`; a companion names the effects of its own blows the same way); the ids are resolved by `audio/manifest.ts` and `render/vfx/spineManifest.ts`. `render/SpineFx.ts` plays them; an ability without one gets plain particles.
- Camera: perspective, FOV 45°, height ~26 m, ~12.5 m back, follows the player with look-ahead toward the cursor (28%, clamped to 6 m).
- **Kill cam** (`game/killcam.ts`): when a round is decided the client rewinds 0.6 s and **re-simulates** the final blow (the sim is deterministic and its state is plain data, so a short history of state + input is enough; in dev builds the replay is compared with the live state and a mismatch is logged). It is shown from a low side camera (1.9 m high, 8.5–13 m away, perpendicular to the line of the blow, on the side with a clear view), time eases from 0.5× down to 0.1× at the hit and back to normal, sounds are pitched down, the HUD gives way to letterbox bars. Space skips it; it is disabled with `prefers-reduced-motion`. Online (P2P): the host records the replay, sends it to the guest when the round is decided and holds the match for the kill cam's real-time length (about 6 s) while both players watch; the guest stops predicting until the host moves on.
- **Ragdolls** (`render/Ragdoll.ts`): a champion that dies is thrown by the killing blow (speed grows with the blow's damage: a Cleave tosses the body a few meters, a Meteor across the arena), folds at the hips and neck, tumbles, bounces off the floor and slams into walls, pillars and crates; weapon and shield fly off on their own. The body flies away from where the hit physically came from (the attacker or its companion, a projectile's path, the centre of a blast), which the damage event reports separately from who gets the credit. Only a blow that landed within the last 0.4 s throws the body (the hit itself, or the wall slam right after it); when burn, the zone or a rift finishes the job later, the body just crumples. It is a four-point chain solved with position-based dynamics on the client: cosmetic only, the sim knows nothing about it. A body thrown over a hole or over the wall drops into the abyss; a champion that *fell* (the sim says so) is not thrown at all: the body tips in with the speed it had, and the kill cam watches from above, looking down into the hole. The kill cam stays in slow motion for the flight and follows the body. The model is put back together when the champion is alive again.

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
- Arena look (prototype): sun-baked sandstone, warm dusk light, stone pillars with braziers. The arena is the top of a hollow rock shaft; the stands are across a chasm, and far below something glows. A hole reads as darkness with a dim red depth, never as a bright colour: bright orange on the floor is reserved for danger about to happen (crumbling tiles, rift warnings, telegraphs).
- **VFX pipeline**: BoneGyre → Spine 4.2 export (the `bundle/` folder: `.skel` + `.json`, `.atlas`, one PNG page) → `assets/vfx/<file>/` → an entry in `render/vfx/spineManifest.ts` → the id in the ability's `vfx`. `spine-core` poses the skeleton; `render/SpineFx.ts` draws it on top of characters (ADR 0011). The procedure step by step, with the sprites and layer settings that worked: [`VFX_GUIDE.md`](VFX_GUIDE.md).
  - Scale: **175 Spine px = 1 m**. An effect is authored with the blow going toward **+X** and shows on its **first frame**: the character's wind-up is the anticipation, so nothing in the effect waits for a later frame (a test checks it).
  - Two placements. **`floor`**: laid flat at a height, +X turned to the aim: swings and releases seen from above, drawn around the caster (no gravity in the effect). **`billboard`**: facing the camera, mirrored when the blow goes left on screen and tilted with it (at most 0.55 rad): hits on a body, a little toward the attacker so that the body does not hide them.
  - One skeleton file may hold several effects as animations (`grakk_fx`: `cleave_slash`, `cleave_hit`, `bash_hit`, `harpoon_throw`, `harpoon_hit` (played by Axe Throw until its own are drawn); `grakk_skills_fx`: `leap_land`, `counter_stance`, `counter_hit`, `hound_bite`, `hound_pin`, `whirlwind_loop`, `whirlwind_tick`, `whirlwind_end`; `pyra_fx`: `bolt_loop`, `bolt_hit`, `fireball_loop`, `fireball_hit`, `cast`, `blink_out`, `blink_in`, `nova`, `ring_burst`; `pyra_meteor_fx`: `meteor_warn`, `meteor_sparks`); they share one atlas page and one draw call. One atlas page per file.
  - **A loop** (`loop: true` in the manifest, a seamless loop in BoneGyre) is not played but *held*: `SpineFx.hold` is called every frame while it should show, it follows the position given and is gone on the first frame nobody held it. Grakk's Whirlwind is one: the blades turn around him for the whole channel (a 0.6 s loop, a damage tick every half loop), a `tick` one-shot flashes on each tick and an `end` one-shot throws the blades apart.
  - **A projectile is a 3D core with a Spine loop held on it.** The core (`render/vfx/projectileCore.ts`) is a small boiling ball of light in the projectile's own colours (`visual.core`, `visual.glow`), longer along its flight, with a soft halo: the part that has volume. What trails behind it is the ability's `vfx.loop`, laid flat, turned along the flight and scaled to the core (`coreSize` in the manifest is the core radius the loop was drawn for, so a Fireball's three shards and the Wisp's sparks get the same loop smaller). The loop keeps its middle clear for the core. A projectile without a loop keeps its sparks.
  - **A delayed area's warning** (`vfx.mark`) is a one-shot stretched to the area's delay, drawn over the team-coloured marker: Meteor's ground heats from crimson to yellow, cracks glow and rings pulse faster until the rock lands.
  - **Fire** is drawn as light: flashes, rings, sparks, embers and a boiling fire puff. Flame-tongue sprites are kept to the two projectile trails; everywhere else they were tried they looked poor and were removed.
  - Look: light, not ink. Soft gradient sprites, additive, a white-hot core in the champion's signature colour; no flat toon fills or outlines (they read as stickers over the 3D scene).
  - **Authored in code** when an effect is mostly volume and motion rather than a drawn frame sequence: Three.js meshes with small cel shaders (hard colour bands, an ink edge in the outline colour), the shared particle cloud and inked smoke sprites. They live in `apps/client/src/game/render/vfx/`, one module per effect on a shared kit (`kit.ts`: noise and cel shader chunks, the ribbon and burn shaders, textures, fades, puffs, debris and one permanent lamp, so an effect never changes the light count). Every ultimate but Grakk's has one (his Whirlwind is a Spine loop, above):
    - **Meteor** (Pyra): a molten inked rock with a banded flame trail dives in from the upper right, so the whole fall stays in frame; a flash, a fireball dome that burns away, shockwaves, debris, smoke, floor cracks that cool before the tiles crumble. Two Spine one-shots add to it: the ground warming up under the fall and more sparks on the impact.
    - **Maelstrom** (Lune): a whirlpool on the ground whose eye opens as the pull goes on, a ring of water at its rim; on the burst a spout, a breaking crown of water and falling droplets.
    - **Colosseum** (Cairn): the earth splits and rubble flies along the ring as the walls rise; a ring of moss runes turns inside while it stands and flickers before the walls come down; a slam inside cracks the ground in his colour.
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

- Pacing: move speed, acceleration, projectile speed and cooldowns were set from a first playtest on the training range. Wind-up lengths are per champion and still open.
- Round length: bot mirrors of Grakk end in ≈10 s. Is time-to-kill too short once humans dodge?
- Rifts: 8 damage per 0.3 s, two pairs open at a time, centre kept clear — pressure or noise?
- Basic-attack snares (25%): do they make kiting or sticking too easy? Is a 1 s cancel cooldown the right price for a feint?
- Snapshot rate for M2 (the sim ticks at 60 Hz; snapshots can be 20–30 Hz).
- Custom room server vs Colyseus (Colyseus state sync may fight a custom prediction model).
- Is WebSocket good enough at real-world latency, or is WebRTC needed early?
- 3D character pipeline: who makes models and animations (Mixamo, AI-generated, outsourced)?
- Companions are summon-only now (§2.1). Does a companion that is on the field for 3–6 s per 25 energy still feel like *your* companion, or like one more ability with a model? Should the cheapest thing it does (the Wisp's sparks) go up to make the summon worth it?
- Crates are ammunition that runs out (40 HP, no respawn). Four per round is little; Lune's Ebb and Moon use them but no longer depend on them: more crates on the arena, or a crate drop during the round?
- Quill's bruiser kit is a first draft (November 2026). Started at 190 HP and 5.9 m/s: his bot dealt as much as the melee champions it fought and died first, winning 27% against Grakk and 5% against Cairn; at 205 HP, 6.0 m/s and a 9° fan, in bot batches (normal, 40 matches a pairing) he wins 55% against Pyra, 40% against Grakk, **15% against Cairn** (22% before Cairn's Maul started striking the ground and his bot stopped calling blows off), 57% against Lune and 57% against Gochu. His stance takes about 15 damage off a round and is used about once a round by the bot; a person who turns it to the right blow at the right time will get more out of it than that. Open: is 50% on two buttons too much in human hands (it is not in the bots'), does the Long Quill → Tumble chain hold an enemy too long, does a ring that cannot be dodged within 5 m need its 1 s wind-up to be interruptible by more than a shove, and should the stance's answer reach further than the 7 m of a quill (against ranged champions it only ever halves).
- Quill's second pass (November 2026): Quill Bed became Back Drop (a leap back first that throws), the Hoglet can be bowled with the Tumble and echoes the Quillburst, and every hit leaves a quill that the next slam drives in. Bot batches (normal, 40 matches a pairing), Quill's wins before → after: Pyra 55% → **82%** (ring-outs 5% → 26% of rounds: Back Drop and the bowled Hoglet throw a light champion into holes), Grakk 40% → 47%, Cairn 15% → 40%, Lune 57% → 55%, Gochu 57% → **80%**. He is now too strong against Pyra and Gochu in the bots' hands. Levers, in order: Back Drop's knockback (2.5 m) or its cooldown (8 s), the per-quill slam damage (3), the ball's knockback (3.5 m). Untried on purpose until a person has played the new kit: the bot lands Back Drop just short of the enemy whenever a wall or a hole is behind them, which a person under pressure will not always do.
- Cairn and Lune are first drafts, and after the Ram and the Boulder got their wind-ups the bots that play them are the weakest: in bot batches (normal, 40 matches a pairing) Cairn wins 47% against Grakk, 22% against Pyra and 60% against Lune; Lune won 17% against Pyra and 5% against Grakk with her old single-shard basic attack; with the Moonshard volley, moon marks and Ebb, and Grakk at 6.1 m/s (November 2026, 100 matches a pairing) she wins 44% against Pyra, 36% against Grakk, 59% against Cairn and 76% against Gochu. Gochu is now the weakest bot; after the Tteokbokki buff (21 dmg, 19 m/s) he wins 54% against Pyra, 15% against Grakk, 21% against Cairn, 28% against Lune: his melee ambush runs into Counter and into heavier melee kits, which a ranged buff does not fix. Cairn mirrors still end in the abyss far more than anything else. Bots do not play walls, swaps, crates or a telegraphed charge the way a person would, so these say more about the bots than about the kits: playtest before tuning.
- Lune's Gravity Well makes a hole on every cast (cd 9.5 s), where Ring of Fire needs two on the same spot. Does the floor run out too fast in her matches (tiles lost per round in bot batches)? If so: smaller `floorRadius`, or damage that only cracks.
- 2v2: with four ground-strikers the floor may go too fast, and a Colosseum or a Maelstrom catches two. Is 100 HP per tile still right for four players? Should allies' walls block allies?
- Cairn's Boulder can be knocked on while it lies (Maul 6 m, Ram 8 m; §2.1), inside the same 4 s of cover. Is 4 s enough to walk to it and use it more than once, or should a push give it time back? Is a shove that comes without the curl-up (announced only by the Maul's 0.32 s or the Ram's 0.22 s, with the path drawn) readable enough next to a hole? Should the Maul's floor damage (10) be higher, now that it is the mason's signature?
- Slam frequency: with this obstacle density, are slams too common?
- **A fall is instant death** (§2.4), by decision, for now. With it a round can end at full health from one shove, (Harpoon across a hole was a kill at 11 m until pulls started passing over holes.) Alternatives if that proves too swingy: heavy damage plus a respawn at the edge, or a fall only being lethal below some health.
- Destruction pacing: tile 100 HP, Ring of Fire 50, Leap 34, Meteor 100, crumble 1.5 s. In bot batches Pyra loses 13–37 tiles a round, Grakk mirrors lose none (they end in 10 s, and Grakk needs three landings on one spot). Should every kit have a faster way to open the floor? Should basic attacks chip it? (Cairn's Maul does since November 2026, 10 a blow: in bot batches it opened nothing by itself.)
- Nothing is rebuilt during a round any more (wood walls used to come back after 20 s). With crates, walls and pillars all gone for good, does a long round run out of things to slam into and throw? Is that the point (the late round is about the abyss), or does the arena need more cover to start with?
- Sudden death and destruction overlap: the message already says "the arena is collapsing", but the zone only deals damage and rifts only burn. Should sudden death drop the outer rings instead of shrinking a damage zone, and should a rift's eruption crack the tiles along it?
- The arena wall: 36 sections of 30 HP (halved from 60, where a gap was too rare to matter), two slams or three Fire Bolts each. Is a gap now too cheap to open?
- Should the first arenas start with holes or open edges already in them (pits as level design), not only the ones the fight makes? The mechanics lab (§2.6) has pits from the start to try it.
- Mechanics lab (§2.6): which surfaces and objects earn a place on a real arena? Candidates first: ice, powder barrels, bumpers and spikes (cheap, change where a shove ends); portals next.
- `weight` is per champion (0.9 / 1.2) and now decides who reaches a hole from a shove. Is the spread right with ring-outs in the game, and should `radius` follow it (bigger and heavier, smaller and lighter)?
- A summon costs 25 energy, and a round starts at 0: the first companion comes only after the first exchanges. Start rounds with one quarter filled?
- More companions per champion: chosen before the match, or swapped mid-match?
- 2v2 is in with bots. Next: online teams, 3v3, picking the ally's and the opponents' champions instead of drawing them.
- Final game name.

---

## 9. Rules for Agents (Claude Code)

- `packages/sim` must never import Three.js, React or the DOM.
- All gameplay numbers live in `packages/content`. No magic numbers in sim or client code.
- Every gameplay change comes with a sim test (unit test or scripted scenario).
- The client never decides hits or damage; it predicts and presents.
- Keep the simulation deterministic for a given seed and input stream (no wall-clock time, no unseeded randomness).
- Run a headless bot-vs-bot batch (`pnpm sim:batch`) only when the user asks for one: it is slow. After balance or AI changes, suggest it instead of starting it.
- Treat `prototype/` as reference only. Do not import from it.
