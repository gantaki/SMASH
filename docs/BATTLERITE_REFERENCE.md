# Battlerite as a reference

What Battlerite's champions do, read for what this game can learn from them. Source: the Battlerite wiki's ability data for all 28 champions (battlerite.fandom.com, game version 2.2), read on 1 December 2026. Numbers below are Battlerite's, quoted to show scale; ours are in `packages/content` and are set by our own playtests, never copied.

This is a reference for mechanics and for the shape of a kit. Champions, names, looks and lore stay Battlerite's: we take ideas of how a button plays, not a character.

## 1. The buttons

Battlerite gives every champion seven buttons and up to three EX versions.

| Battlerite | Role there | Here (after [ADR 0021](adr/0021-e-is-control.md)) |
|---|---|---|
| LMB | Basic attack, the energy source | LMB: the same |
| RMB | The heavy skill-shot, or the support's heal (§8) | RMB: the heavy hit, and the kit's signature ([ADR 0062](adr/0062-rmb-is-the-heavy-hit.md)) |
| Space | Mobility, almost always with a moment of being immaterial | Space: mobility, out of reach through a whole leap ([ADR 0067](adr/0067-in-the-air-out-of-reach.md)), immaterial for a moment of a blink and of a dash that only gets away ([ADR 0047](adr/0047-immaterial-frames.md)) |
| Q | Defence: a counter, a block, a cloak, a shield on an ally | Q: defence |
| **E** | **Control**: 24 of the 28 E's stun, root, silence, petrify, panic, pull or shove (§2) | **E: control** |
| R | A second utility on a 15 s cooldown: a team shield, a second escape, a wall, a heavy single blow | R: what the kit puts on the field: a companion, a spirit, a totem (25 energy, 10–15 s) |
| F | The ultimate (full energy bar) | X: the ultimate (full energy bar) |
| Shift + a button | EX version for a quarter of the bar; two or three a champion | Shift + a button: one or two EX a champion, for a quarter of the bar; one of two may cost half |

What our R puts on the field (a companion, a spirit, a totem: `GAME_DESIGN.md` §5 "R") sits where Battlerite has its long-cooldown R: a second, slower button of the kit that changes a fight when it is used, not every few seconds.

## 2. The E button: control

Every E in the game, with its EX version where that is interesting.

| Champion | E | Form | What it does to the enemy | Scale |
|---|---|---|---|---|
| Alysia | Flash Freeze | Delayed ground AoE | Chill (a slow that grows with what is left of it); **Freeze if already chilled** | 0.8 s delay, 18 dmg, cd 8 s. EX Snow Cone: a 1.2 s channelled cone that freezes at full chill |
| Ashka | Molten Fist | Dash | Knockback + snare 25% 1.5 s | cd 9 s, immaterial while dashing |
| Bakko | Shield Dash | Dash that grabs | Carries the enemy ahead of him; **into a wall: 12 dmg + stun 0.45 s** | cd 8 s. EX Shield Slam: knockback + a snare from 0% that fades over 2.5 s, wall stun |
| Blossom | Boom Bloom | Thrown seed, delayed | A nudge on hit, then **stun 0.8 s around the seed** when it blooms | 1.1 s delay, cd 7 s |
| Croak | Noxious Lunge | Dash | None: 14 dmg, pierces | cd 9 s. The one E that is a second mobility |
| Destiny | Plasma Wall | Wall zone, 2 s | **Slows enemy projectiles** through it; snare 25% on whoever crosses | cd 10 s. EX Lockdown: a prison for 2.5 s, **leaving it is a stun 1.2 s** |
| Ezmo | Shackle | Ground AoE | Root 2 s + 10 dmg | 1 s cast + 0.3 s delay, cd 8 s |
| Freya | Thunderclap | Jump and slam around herself | A nudge + Static (her mark, §4) | cd 8 s. EX Thunderslam: a line that snares from 0% |
| Iva | Tazer | Projectile | **Spell Block**: an ability pressed within 0.5 s is cancelled and she is stunned 1.2 s | cd 7 s. EX Concussive Shot: incapacitate 2.7 s |
| Jade | Disabling Shot | Projectile | Snare 15% + Spell Block → silence 1.2 s | cd 8 s |
| Jamila | Hook Shot | Projectile | Pulls the two together; hooked to a wall, pulls herself | cd 9 s |
| Jumong | Bear Trap | Placed trap, 5 s | Root 1.8 s on whoever steps in | cd 8 s |
| Lucie | Panic Flask | Projectile | **Panic 2 s**: runs away at +30% speed; breaks after 20 damage | 0.7 s cast, cd 10 s. EX Petrify Bolt: AoE petrify |
| Oldur | Quicksand | Delayed ground AoE | Snare from 0% fading over 1 s; detonates his Time Bomb at once | 0.95 s delay, cd 7 s |
| Pearl | Bubble Barrier | Zone, 4 s | Shoves out on spawn; slows enemies **and enemy projectiles** inside | cd 10 s. EX Unstable Bubble: 1 s, then explodes for 26 dmg + knockback |
| Pestilus | Arachnophobia | Delayed ground AoE | Panic 1.5 s | 0.9 s delay, cd 8 s. EX Brain Bug: **he steers the victim's walking** for 2.5 s (breaks after 20 dmg) |
| Poloma | Ghost Wolf | Bouncing projectile | Soul Bind (her damage link); no hard control | cd 6 s |
| Raigon | Seismic Shock | Ground shock | **Knock-up 1.4 s**; recast: leap to the airborne enemy | 0.8 s cast, cd 9 s. EX: airborne 1 s, then incapacitate 1.7 s |
| Rook | Boulder Toss | Delayed ground AoE | Knockback, 16 dmg | 0.8 s delay, cd 6 s. EX Meat Bolt: snare 50% 2 s |
| Ruh Kaan | Claw of the Wicked | Projectile | **Pull** to him, heals him for the damage | 0.5 s cast, cd 7 s. EX: the same claw on an ally |
| Shen Rao | Dragon Roar | Two ground strikes | **First a small circle: root 1 s; then a larger one: silence 1 s** | 0.6 s delay, cd 7 s. EX: the second strike stuns |
| Shifu | Javelin | Projectile, 2 charges | None on the enemy: he leaps to whoever it hit, or to a wall | cd 10 s. EX Harpoon: drags the enemy to him |
| Sirius | Lunar Strike | Delayed ground AoE | **Petrify 3 s** (§3) | 0.9 s delay, cd 12 s |
| Taya | Wind Bomb | Delayed ground AoE | Pulls everyone to its middle; leaves a wind that hastes allies | 0.7 s delay, cd 10 s |
| Thorn | Entangling Roots | Projectile | Entangle 2.2 s (a petrify that heals him) | 0.7 s cast, cd 10 s |
| Ulric | Smite | Burst around himself | Knockback; his heal turns into a damaging shot for 3 casts | cd 9 s |
| Varesh | Shatter | Delayed shard | None of its own: detonates his two marks | 0.7 s delay, cd 6 s. EX Crush: bigger, and shoves |
| Zander | Sheep Trick | Delayed ground AoE | **Polymorph 2.2 s**: no abilities; breaks after 20 damage | 0.9 s delay, cd 10 s |

What the table says:

- **E is control.** 24 of 28 hold, move or shut down an enemy. The four that do not are a dash (Croak), a leap to a target (Shifu), and two that spend or spread a champion's own mark (Poloma, Varesh).
- **Forms, by how often:** a delayed ground AoE (11), a projectile skill-shot (8), a dash or grab (3), a burst around the caster (2), a zone or wall that lasts (2), a trap, a ground shock. The control is in something that can be seen coming.
- **Cooldowns 6–12 s, most 7–10 s**: longer than RMB, shorter than R.
- **What is controlled, by how often:** a shove (6), a pull (3), a root (3), a stun (2, plus one through Spell Block), a panic (2), a silence (through Spell Block), petrify, entangle, polymorph, knock-up, and slows and snares.

## 3. Battlerite's control vocabulary, against ours

| Battlerite | What it is | Here |
|---|---|---|
| Stun | No moving, no abilities; 0.25–1.2 s | `stun` |
| Root | No moving; casts | `root` |
| Snare | A slow | `slow` |
| Fading snare | Speed to 0%, back to full over 1–3 s | `slow` with `fading` (ours start at 50–80%, never at 0: `GAME_DESIGN.md` §3) |
| Silence | No abilities | `silence` (MUTE) |
| Incapacitate | A long stun (1.5–2.7 s) that **any damage ends** | `sleep` |
| Panic | Runs away 1.5–2 s at a bonus speed; breaks after 20 damage | `fear` (does not break on damage) |
| Weaken | Deals less damage and healing | `weaken` |
| Blind | Sees little | `blind` |
| Phantom Cut, Time Bomb | Damage after a delay | `doom` |
| Knockback, pull | Forced movement; a wall bonus on some abilities | `knockback`, `pull`; **the slam is a rule for every strong shove** (2.25 m and up; `MECHANICS.md` "Knockback and the slam") |
| **Petrify** | A stun **with a shield of 20 on the victim**: it ends when the shield breaks, or after 2.7–3 s | not built: candidate |
| **Polymorph** | No abilities for 2.2 s; breaks after 20 damage | not built (`silence` that breaks on damage) |
| **Spell Block** | For 0.5 s, **the next ability pressed is cancelled** and punished (stun, silence, panic) | not built: candidate |
| **Knock-up** | Airborne for 1–1.8 s, then often incapacitated; the caster can leap to them | not built |
| Entangle | Petrify that heals the caster | (a petrify with a heal) |
| Chill → Freeze | A slow that **turns into a freeze** when it is put on again | not built: candidate rule (a status that escalates) |
| Brain Bug | The caster steers the victim's walking for 2.5 s | not built |
| Armor Break, Infest | Takes more damage | not built (a `damageTaken: "more"` row) |
| Charm | — (no one has it) | candidate: `fear` turned round, walks toward the source |

## 4. Rules read out of Battlerite's control

These are what keep seven buttons of control fair there; they are written into the design guide (`GAME_DESIGN.md` §5 "E is control").

1. **Unconditional hard control is short.** A stun, a silence or a root that lands for free lasts 0.25–1.2 s (Blossom's stun 0.8 s, Shen Rao's root 1 s, Iva's 1.2 s only after a mistake).
2. **Long control breaks.** Everything that holds for 1.5–3 s ends early: on any damage (incapacitate), after 20 damage (panic, polymorph, Brain Bug), or when a shield on the victim breaks (petrify, entangle). The attacker chooses: hit now and free them, or use the time to walk where they want. That choice is the play.
3. **The longer it holds, the longer it is announced.** Petrify 3 s comes 0.9 s after the circle; polymorph 2.2 s after 0.9 s; Ezmo's 2 s root after a 1 s cast. Short control can come out of a quick projectile.
4. **Hard control is earned by a condition.** A wall (Bakko, Rook's Smack incapacitates 2.2 s into a wall, Freya, Jamila, Jumong's ultimate), a status already on the target (Chill → Freeze, Static → Storm Mace, Time Bomb), or the enemy's own mistake (Spell Block punishes the press, Destiny's prison stuns whoever walks out). The slam is our version of the first, for every shove.
5. **Two steps in one button.** Shen Rao's Dragon Roar roots in a small circle and then silences in a larger one; Boom Bloom nudges on hit and stuns when it blooms; Pearl's EX holds, then shoves. One button, a read for each step.
6. **Control can act on projectiles, not only on bodies.** Destiny's wall and Pearl's bubble slow enemy shots; Oldur's rift reflects them; Shen Rao's wind turns them. A zone that bends shots is control of a ranged kit.

## 5. Other buttons: what is worth borrowing

- **Basic attacks that build toward something.** Hits charge the weapon and cut the heavy skill's cooldown (Bakko, Raigon, Rook, Shifu, Jumong's bow); or the weapon charges over 5–8 s by itself and the next hit is heavy with a status (Blossom, Croak, Ruh Kaan, Sirius, Ulric). Our versions: Lune's marks, Tala's drum.
- **Hold to charge** (Destiny, Ezmo, Jamila, Jumong's ultimate): a minimum and maximum cast, with damage and range in between. The read is how long they hold. (Our charged-shot kind was removed with ADR 0012; Battlerite says it is a good shape for an RMB.)
- **Recasts.** A second press of the same button within a window: leap again (Croak), teleport to where the spirit landed (Poloma), relaunch a captured projectile (Oldur), send the summon somewhere else (Pestilus's Queen), choose where the eaten enemy is spat out (Pearl's Jaws), leap to the airborne enemy (Raigon).
- **Counters that pay off differently.** One timed window, many answers: vault up and blast (Destiny), teleport behind the attacker (Shifu), pull the attacker in (Freya), go invisible (Jamila), capture the projectile to throw it back (Oldur), reset a cooldown (Ruh Kaan), charge a wave that blinds when it ends (Ulric). A counter is not a kit's identity; its payoff is.
- **Shooting your own object.** Destiny's Mega Sphere explodes when her own shots hit it. Ours: the Wisp splits the Fireball, Tala's bullets push the Ticker.
- **Statuses that escalate or are detonated.** Chill becomes Freeze; Static makes the next Storm Mace a wall-incapacitate; Time Bomb and Varesh's two marks go off early when his other abilities touch them. Ours: Lune's marks, Hystrix's quills.
- **Removed from the fight**: Pearl's Jaws swallows enemies and spits them out where she picks; Oldur sends an ally out of time to land with a stun; Taya's Tornado lifts an ally out of danger and throws them on.
- **Bounces off walls**: Destiny's Pinball (three bounces, less damage each), Taya's boomerangs that turn back off a wall. Ours: the Boulder and the Kimchi Jar.
- **Damage that grows with distance travelled** (Rook's Rush, Ulric's Aegis): a charge that rewards starting far away.
- **Ally tools for team play**: shields on a target ally (most supports' Q or R), Ice Block (stasis for an ally), Clarity Potion (shoves enemies, cleanses allies, purges enemies).
- **Supports that win a duel.** A Battlerite support beats a fighter one on one with a heal on itself, blows of its own, control and its ultimate. Taken: every support has at least one button that heals allies, and the support is an ally of its own (`GAME_DESIGN.md` §5 "Supports"). A heal is mostly a skill shot on LMB or RMB, often a small circle on charges, that has to be landed; a shield or a buff on a friend goes on the ally nearest the cursor, or on the caster, at once. Supports differ in what they lean on: heals, shields, control, a fighter's blows or a tank's body. Trill is the first built this way.

## 6. The champions in one line each

The identity, and the one mechanic most worth remembering.

| Champion | Kit in a line | The idea to remember |
|---|---|---|
| Alysia | Ice ranged with ally shields | Chill escalates into Freeze; Ice Crown is a fragile wall that shoots icicles at whoever breaks it |
| Ashka | Fire ranged, burst | A delayed stun on Q and a firewall that blocks shots on R |
| Bakko | Shield warrior | A block that reflects shots and stuns melee; a grab that is a slam into a wall |
| Blossom | Nature healer | A basic attack that charges over 6 s; a hop into invisibility |
| Croak | Toxic assassin | Camouflage whose first hit stuns; a leap that can be recast |
| Destiny | Blaster ranged | Spell Block on the charged shot; a sphere her own shots detonate; a prison |
| Ezmo | Chaos mage | Ammo that reloads with his blink; a block that turns what it eats into ammo |
| Freya | Storm brawler | Static marks, then the mace thrown at a marked enemy shoves and incapacitates into a wall |
| Iva | Engineer with a shotgun | Oil left by her jet pack, set on fire by her rocket and flamethrower; Tazer punishes a press |
| Jade | Gunslinger | Four-round revolver and reload; a long-cast rifle that stuns and pierces |
| Jamila | Assassin | A charged dash that wall-jumps into an incapacitate; a hook to an enemy or a wall |
| Jumong | Archer | Bow charges let him recast his other shots; a pull into a wall that stuns two |
| Lucie | Alchemist healer | Panic as a peel; a cleanse that also shoves |
| Oldur | Time mage healer | Time Bomb detonated early; a block that captures a shot to throw back; an ally sent out of time |
| Pearl | Water healer | A bubble that slows enemies and their shots; Jaws swallows and spits out |
| Pestilus | Insect healer | Heals and damage on the same projectile; Brain Bug steers the enemy |
| Poloma | Spirit healer | Swaps places with whoever her spirit hit (EX); sends an ally into the spirit realm |
| Raigon | Swordmaster | Knock-up, then a leap to the airborne enemy |
| Rook | Giant bruiser | A slam into a wall incapacitates for 2.2 s; eats to heal |
| Ruh Kaan | Shadow warrior | A block that resets his heavy shot; a claw that pulls |
| Shen Rao | Storm monk | A two-step ground strike: root, then silence in a wider circle |
| Shifu | Spearman | A javelin to leap at a target or a wall; a counter that teleports behind |
| Sirius | Sun-and-moon support | Petrify 3 s on a 0.9 s delay |
| Taya | Boomerang ranged | Boomerangs that come back and hit on the way; a wind bomb that pulls together |
| Thorn | Treant tank | Every third basic attack pulls; burrows and comes up with a stun |
| Ulric | Paladin | A shield that charges and answers with a blinding wave; a knock-up shockwave |
| Varesh | Two-mark mage | Two marks on two buttons, detonated by a third |
| Zander | Illusionist | Illusions as decoys; polymorph; portals |

## 7. What we do not take

- **Seven buttons plus three EX and loadout perks (Battlerites).** We keep one or two EX a champion and no perks: the game is picked up from a link.
- **Damage over time that cannot kill** (Ignite, Toxin). Our burns can finish a round; the heal cap and the zone keep rounds short instead.
- **Wall stuns on a few abilities only.** Here it is a rule of the arena: every strong shove (2.25 m and up) into anything hard is a slam, and into wood a bump; only a light one is merely stopped (`MECHANICS.md` "Knockback and the slam"). That is the point of difference.

## 8. The RMB button: the heavy hit

Every RMB in the game, with its EX version where it has one on RMB. Read on 10 December 2026 from the wiki's ability
table (game versions 2.2–2.3). Wind-up and cooldown in seconds.

| Champion | RMB | Form | What it does | Wind-up, cd | EX on RMB |
|---|---|---|---|---|---|
| Alysia | Ice Lance | Shot | 22 + Chill; **+6 on a target already chilled** | 0.7, 4 | — |
| Ashka | Fire Storm | Three shots in a row | 16 + Ignite each (48 if all land) | 1.0, 7 | — |
| Bakko | Blood Axe | Thrown axe | 16, **+4 a weapon charge** (his basic attacks charge it) | 0.5, 3.5 | — |
| Blossom | Nourish | Heal at a point | The ally nearest the point: 12 + Butterflies (heal over time) | 0.45, 4 | — |
| Croak | Toxin Muck | Area at a point | 6 + Toxin; heals him 6 | 0.2, 5 | Sludge Spit: a shot, 10 + Toxin + Blind |
| Destiny | Charged Bolt | **Hold to charge** up to 1.2 s | 8–30 + Spell Block (a press within it is cancelled and silenced) | up to 1.2, 7 | Transform Weapon: a defensive stance, a shield |
| Ezmo | Chaos Grip | **Hold to charge** up to 1.3 s | 12–22; **close: knocks back; far: pulls** | up to 1.3, 8 | — |
| Freya | Storm Mace | Thrown mace | 12 + Static; **on a target with Static: takes it, knockback, incapacitate into a wall** | 0.3, 3 | — |
| Iva | Rocket X-67 | Shot that explodes | 26, and 12 around it; sets her Oil on fire | 0.7, 4 | — |
| Jade | Snipe | Piercing shot | **38 + stun**, standing still | 1.6, 6 | Snap Shot: 0.4 s, 12 + root, pierces |
| Jamila | Shuriken | Bouncing shot | 20 / 14 / 8 + snare, one bounce a target | 0.5, 5 | Blood Kunai: 8 + weaken, then bounces to the weakest ally and heals 20 |
| Jumong | Steady Shot | Shot | 28 | 1.0, 6 | Seeker's Arrow: 12, pierces, turns back to hit the same target twice more |
| Lucie | Healing Potion | Heal at a point | The ally nearest: 14 + Revitalize | 0.5, 6 | — |
| Oldur | Rejuvenating Sand | Heal at a point | The ally nearest: 12 + Rejuvenate | 0.5, 6 | — |
| Pearl | Healing Wave | Short channel | The ally nearest: 21 over 0.3 s | 0.4, 7 | — |
| Pestilus | Bloodsucker | Shot, both sides | 30 to an enemy, or heals an ally 30; **costs him 15** (it cannot kill him) | 0.7, 4 | Vomit: a cone, 10 + knockback + root |
| Poloma | Other Side | On an ally | The ally goes into the spirit realm: +40% speed, immaterial, no abilities; heals those near it 12 at the end | 0.1, 12 | — |
| Raigon | Retribution | Dash and cleave | 11, heals him 7; +3 and +2 a weapon charge | 0.1, 5 | — |
| Rook | Crushing Blow | Leap and slam | 18 + Armor Break + stun around where he lands | 0.1, 7 | — |
| Ruh Kaan | Shadow Bolt | Shot | 30 | 1.0, 5 | — (his ultimate swaps it for a claw that pulls) |
| Shen Rao | Storm Bolt | Shot | 10 + Storm Struck: **a slow that grows with how far the shot flew** | 0.75, 8 | — |
| Shifu | Impale | Lunge and thrust | A line, pierces: 10, +5 a weapon charge | 0.3, **2** | — |
| Sirius | Sunlight | Heal at a point | The ally nearest: 14 | 0.5, 5.5 | — |
| Taya | X-Strike | **Two boomerangs on arcs** | 12 each + stun on the way out; **+6 where the two cross** | 0.7, 6 | Spinning Boomerang: 16, pierces, comes back after 0.5 s for 24 + stun |
| Thorn | Leeching Thorns | Two shots | 12 + Thorns each | 0.6, 6 | Thorn Barrage: four |
| Ulric | Holy Light | Heal at a point | The ally nearest: 14 | 0.5, 5.5 | — |
| Varesh | Hand of Judgement | Shot | 22 + Judgement (one of his two marks) | 0.9, **2** | Hand of Punishment: 16, both marks, heals him 6 |
| Zander | Grand Conjuration | Piercing shot | 28 + Arcane Catalyst | 1.0, 6 | Spotlight: a heal at a point, 24 over 2 s, cleanses |

What the table says:

- **RMB is the heavy hit.** Of the 21 that are not a heal, most deal 22–38 to one target: two to four basic hits, with
  health of 140–260. Landing it wins a trade by itself.
- **The longer the wind-up, the harder it hits.** 1.0–1.6 s for 28–38 (Jade, Jumong, Ruh Kaan, Zander); 0.7 s for
  22–26 (Alysia, Iva); 0.3–0.5 s for 12–16 that the basic attacks build up (Bakko, Freya, Shifu).
- **Hardly any shoves.** Two, and both conditional: Storm Mace on a target with Static, Chaos Grip charged at close
  range. Hard control is paid for: Jade's stun with 1.6 s standing still, Taya's by the geometry of two arcs, Rook's
  from a leap into melee.
- **Forms, by how often:** a heavy shot (11), a support's heal (7, six of them "the ally nearest the point" with a rider
  of their own), a blow with a dash or a leap (3), two or three shots (3), hold to charge (2), a bounce, an area.
- **Cooldowns 2–8 s, most 4–6.** The 2–3.5 s ones are fed by something: basic attacks charge the weapon (Bakko, Shifu),
  the shot marks for another button (Varesh), or it takes a status off the target (Freya).
- **Two steps on one button.** Storm Mace marks, then the next one detonates the mark; Ice Lance hits a chilled target
  harder; the rocket lights Iva's own oil. The enemy can see the step coming.
- **Geometry, not only a line.** Two arcs crossing (Taya), a bounce from target to target (Jamila), a slow that grows
  with the distance flown (Shen Rao), close or far deciding a shove or a pull (Ezmo).
- **An EX on RMB changes the button's job**, not its rider: a quick weak version of a slow strong one (Jade 1.6 s → 0.4
  s), a heal out of a damage button (Jamila, Zander), a return that stuns (Taya), a homing shot (Jumong).
- **Even the heals differ**: each "ally nearest the point" heal has its own rider; Pestilus pays health for his,
  Poloma's saves instead of healing.

What we took from it: [ADR 0062](adr/0062-rmb-is-the-heavy-hit.md) and `GAME_DESIGN.md` §5 "RMB is the heavy hit".
