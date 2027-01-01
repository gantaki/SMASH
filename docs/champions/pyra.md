# Pyra — Fire mage, ranged

> id `pyra` · data [`packages/content/src/champions/pyra.ts`](../../packages/content/src/champions/pyra.ts),
> the Wisp in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/eSkills.test.ts` ("Pyra's Firewall"), `packages/sim/src/scenario.test.ts` (Fire Bolt, Flame Shield)
> · status: art and playtested, HP 170

She keeps her distance and sets enemies alight: bolts that keep a burn going, fireballs that burn, and a wall of fire
she shoots through. She controls by distance, burn and the shove on her shield, not by locking the enemy down: her only
stun is the Meteor's. Low health; she punishes bad positioning.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Fire Bolt | A bolt. On a foe that burns, the burn runs 1 s longer, never past the length it was put on for. On a foe that does not burn it lights nothing | Wind-up 0.35 s (move ×0.1), 30 m/s, 11 m, hitbox 0.44 m, 10 dmg, cd 0.4 s |
| RMB | Fireball | A heavy ball that burns. Through the Wisp it splits into 3 | Wind-up 0.75 s (move ×0.25), 38 m/s, 13 m, 18 dmg + burn 4/s for 3 s, cd 5 s. Shards: 9 m, 12 dmg + burn 3/s for 2 s |
| Space | Blink | Teleport to the cursor. The arrival spot is drawn during the wind-up, which can be interrupted. *Immaterial* as she fades out and for 0.1 s after she lands | Wind-up 0.2 s (move ×0.8), up to 8 m, cd 7 s |
| Shift+Space | Flash Fire (EX) | Blink, and a blast where she lands; its reach is drawn during the wind-up. Flings crates | 25 energy. Within 2.5 m: 6 dmg + knockback 3 m away from her |
| Q | Flame Shield | Instant nova: a short shove and a shield. Pushes crates | Within 3.4 m: 6 dmg + knockback 3 m. Shield 25 for 2.5 s. cd 9.5 s |
| E | Firewall | A stripe of fire across the aim. Blocks nothing: bodies, shots and sight pass. Kindles her shots and charges the Wisp (below) | Wind-up 0.3 s (move ×0.6), up to 4 m away, 6 m long, 0.8 m thick, 3.5 s, cd 10 s. In it: burn 3/s for 2 s + fading slow 50% over 1 s, put on again every 0.5 s |
| R | Wisp | Flying companion, 30 HP. Flies to a point and holds it as a sentry, shooting sparks at enemies in reach | 25 energy, up to 11 m, 6 s. Spark: 4 dmg every 0.8 s, 18 m/s, 6 m. cd 11 s |
| X | Meteor | A delayed strike at a point | 100 energy, wind-up 0.2 s (move ×0), up to 13 m, r 4 m, 1 s delay, 45 dmg + stun 0.8 s |

What crossing her own Firewall does (only her shots and her own Wisp; an ally's shots are not kindled):

| Through the wall | Effect |
|---|---|
| Fire Bolt | Adds burn 2/s for 2 s to its hit |
| Fireball | Hitbox 0.62 → 0.8 m, burn 4/s → 6/s. Kindled and then split, its shards burn 4/s |
| Wisp (touches the wall, or is out when it goes up on it) | Charged for the rest of its time out: a spark every 0.7 s, 5 dmg, 26 m/s, flying 10 m (5 → 7.1 dmg/s) |
| A spark (charged Wisp or not) | Adds burn 2/s for 2 s |

## How it plays

- **The Wisp is her lens, the wall her forge.** A Fireball sent through the Wisp splits into three; a shot sent through
  the wall is kindled. Place the Wisp close to the target. Three shards on one enemy deal 36 on
  impact and a single burn for 6 more, or 8 through Firewall. At range the fan spreads out and a
  single shard with its burn deals 18, or 20 through Firewall. An unsplit ball deals 30 or 36.
- **The Fire Bolt keeps burns alight** (as Battlerite's Ashka keeps Ignite going): what the Fireball, the Firewall and
  the Wisp light, her bolts keep burning between Fireballs.
- **The Firewall's gain is small on purpose.** Burns do not add up: `burn` stacks as *most*, so one burn runs, the one
  with more left to give. A kindled bolt or spark adds damage only while no bigger burn runs, and kindled shards and a
  kindled ball do not burn three times over. The bonus is a floor under her damage, not a multiplier. A cycle where
  everything lines up is worth about 10–20 extra damage (a kindled Fireball's +6, bolts' burn between balls, the
  charged Wisp's +12 at most): under half a health block, paid for with the E's cooldown and the Wisp's quarter of the
  bar.
- **The Firewall is control first.** Alone, it makes a melee champion go round 6 m of stripe or arrive slowed and
  burning, and a shove through it (Flame Shield, Flash Fire) drags them across it.
- **Flame Shield's shove is short** (3 m) because it is instant and unannounced: enough to make room, not to reach a
  wall from anywhere.
- **Flash Fire costs her the escape.** It is the mage's own slam: she has to land beside the enemy, on the side away
  from the wall, and has no Blink left to leave with.
- **Against her**: walk round the wall, or fight where it is not between you; kill the Wisp (30 HP, +20 energy for
  the killer); get on her once Blink is spent.

## Open

- Kindle her ally's shots too in 2v2 (a plain burn 2/s), or only her own?
- Is the charged Wisp readable? It burns bigger and brighter, and its sparks already look like small Fire Bolts.
- Does the Firewall's slow hold a melee champion too long at the stripe?

## Look

Model `assets/characters/pyra.glb`: four-view Tripo body with the Mixamo preset, 16,427 triangles without
decimation, and a separate 1,964-triangle staff rigidly fitted to the left hand. The colour map is atlased for the
toon renderer. Her own idle, walk, run and flinch are retargeted onto the new rig with planted feet and a staff
carry. Seven spells are hand-keyed in `tools/blender/pyra_clips.py`: the Bolt snaps forward, Fireball gathers into
a cupped palm and pushes out, Firewall sweeps sideways, Blink folds into a crouch, Flame Shield opens in a broad
burst, Wisp flicks away and Meteor rises overhead before a downward cast. Spine flashes where she casts and where a bolt lands, and where she blinks out and
in (`pyra_fx`). In code: the bolt and the Fireball in flight with ribbons of flame, the ball gathered in her hand and
its blast cooling over cracks (`render/vfx/FireShots.ts`); three ribbons of fire braided along a Blink
(`BlinkTrail.ts`); a ring of low flames and a shell of heat for Flame Shield (`FlameShield.ts`); a white-hot fissure
with flames that surge on every burn tick for the Firewall (`Firewall.ts`); the Wisp a living flame
(`Wisp.ts`); the Meteor from cast to smoke (`Meteor.ts`).
