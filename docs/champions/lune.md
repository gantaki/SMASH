# Lune — Moon priestess, controller

> id `lune` · data [`packages/content/src/champions/lune.ts`](../../packages/content/src/champions/lune.ts),
> the Moon in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/scenario.test.ts` ("Lune", "Moonring", "Moonshards caught in the Moon's orbit", "Lune: Moonshard
> volley and light"), `packages/sim/src/eSkills.test.ts` (the shove forecast and light) · status: art and playtested;
> Moonring's pool of light ([ADR 0056](../adr/0056-moonring-a-pool-not-a-wall.md)), the shorter, quicker volley and
> the Collapse's cut numbers not yet played, HP 170

**She decides which way things fall**: her shards and her Moonring make the enemy light, her wave throws them, her Moon
draws them in, and her Collapse throws everything out at once. Her E is the one that is not control
([ADR 0021](../adr/0021-e-is-control.md)): the owner's call, it is a setup for the shoves of the rest of her kit.

She is weak to whoever stays on her once Repulse is spent: her health and her damage are low, and every throw of hers
needs a wall, the Moon or the Collapse to land in. Her own shoves are short on purpose: her light is what makes them
throws.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Moonshard | A volley of shards, each aimed at the cursor as it is then. Each hit leaves a stack of `light`. A stun, a shove or her own cancel cuts the volley short | Wind-up 0.2 s (move ×0.2, also while the volley is out). 3 shards 0.12 s apart, 30 m/s, 9 m, hitbox 0.38 m, 4 dmg + 1 stack of light (up to 5, 2 s). cd 0.7 s from the first shot: a volley every 0.9 s |
| RMB | Ebb | A heavy wave with a weak nudge that her light turns into a throw: from **three stacks** it is strong and slams. The light stays on. A crate in its way is sent on and hits like a thrown one | Wind-up 0.75 s (move ×0.2), 40 m/s, 13 m, hitbox 0.5 m, 20 dmg + knockback 1 m (2 m on two stacks: only stopped at a wall; 2.5 m on three: a slam; 3.5 m on five). cd 5 s |
| Shift+RMB | Undertow (EX) | A wider wave that **brings its own light**: three stacks before it lands, so its 1 m nudge is always a strong 2.5 m throw (more on light already there, up to five) | 25 energy. 20 dmg, hitbox 0.8 m (Ebb 0.5), the wave drawn bigger; knockback 1 m + 3 stacks = 2.5 m (3.5 m on five) |
| Space | Flight | `hover`: off the ground, so no shove, pull or drag takes hold; passes over crates, wooden barriers and erupting rifts. Tall walls, the orb and the arena wall still stop her. **She attacks and casts in the air** (the owner's call); C lands her at once | 2 s at 125% speed, cd 7 s |
| Q | Repulse | A burst of moonlight at a point she picks, under her own feet too, after a short delay drawn on the floor: everything inside is thrown out from its middle | Cast 0.1 s (move ×0.6), up to 7 m, after 0.35 s, r 3 m: 4 dmg + knockback 2.5 m (0.3 s; 5 m on five stacks). cd 9 s |
| E | Moonring | A circle at a point, drawn for its delay; then a pool of moonlight lies there: every tick, enemies in it are hurt and made lighter. No wall and no slow: it holds nobody in | Wind-up 0.3 s (move ×0.3), up to 8 m, r 3 m, 0.5 s delay. Pool 3 s: every 0.5 s 4 dmg + 1 stack of light (the shards' own: up to 5, 2 s; five after 2 s in it, up to 24 dmg for one who stays). cd 9 s |
| R | Moon | Flying companion, 45 HP. Flies to a point and is a gravity well: enemies drift in, crates are flung in and hit who is in the way. Catches her shards in orbit and curves her other shots | 25 energy, up to 11 m, 4 s, r 5 m. Enemies pulled at 2.6 m/s, crates at 10 m/s. Up to 8 shards circling 1.8 m out at 16 m/s; other shots turn 90°/s. cd 12 s |
| X | Collapse | A delayed area that drags enemies to its middle, faster than a walk, then throws them all out | 100 energy, wind-up 0.3 s (move ×0), up to 11 m, r 4 m. 0.9 s of drag at 7 m/s (a walk is 6.6), then 30 dmg + knockback 3 m outward (5.5 m on five stacks) |

**Light** ([MECHANICS.md "Status effects"](../MECHANICS.md#status-effects)): each stack adds **0.5 m** to **anybody's**
shove or tug (hers, her ally's, a slam's shove), up to 2.5 m on five, and those meters count toward whether the shove
is strong (`rules.impact.minShove`, 2.25 m): a 1 m shove on three stacks slams. A drag has no distance to add to (her
Moon's pull, the Collapse's drag): each stack makes it 10% faster. `adrift` multiplies on top, never past ×1.5
(`rules.displacement.cap`). A carry (the Ram's) is not changed. The shove forecast bots use counts light too.
Meters rather than a share, on the owner's call: a share is worth nothing on a short shove, and her shoves are short.

## How it plays

- **Moonring loads a place for the throw.** Every half second whoever stands in the pool takes a little damage and a
  stack of light, the same stacks her shards leave; it does not hold them in or slow them, and a shove across its edge
  is only a shove, carried further. Laid where the enemy has to stand (by a wall, under the Moon, where the Collapse
  will drag), it makes the throw that follows go further: a second in it makes Ebb strong, two seconds is the cap.
- **The Moon is her sling and her lens.** It drags the enemy off the spot they chose (faster when light), toward a
  wall, under a Collapse, or into the path of the crates it pulls.
- **Shards feed the Moon's ring.** A Moonshard that heads into its pull closes in to 1.8 m and goes round it the way it
  was heading, its range held, hitting what it meets: 1.8 m reaches whoever the pull holds at its middle. When the well
  closes, the shards fly off along their circle with the range they had left. A shard she fires out of the pull from
  inside it goes out.
- **Her other shots curve toward the Moon** inside its pull (90° a second): round cover, at what it holds.
- **Repulse decides which way things fall, at a point.** Laid between her and a diver it throws him off her; laid past
  an enemy it throws him toward her, into a wall behind him or into the Moon's pull; laid under a crate it sends the
  crate. Its 0.35 s is drawn on the floor, so it can be stepped out of; that pays for a shove placed where she wants it
  (Battlerite's Alysia and Pestilus place their peel the same way). It was an instant nova round her with a shield and a
  dome that turned shots: three answers on one button, and the one nova Q left in the roster; the turning of shots is
  kept in the game for a kit to come (`testKinds.ts`). 2.5 m, strong on its own, 5 m on five stacks of light.
- **Ebb is the heavy hit, and the throw is earned** ([ADR 0062](../adr/0062-rmb-is-the-heavy-hit.md)). On its own it
  is 20 damage on 5 s and a 1 m nudge that slams nobody. Three stacks of light (a full volley that lands, or a second in
  her Moonring) make it 2.5 m and strong: a slam into anything hard. So the order is shards or the pool, then the wave;
  the enemy can count the stacks over their head and step out of the line before it lands. The light stays on for the
  next shove, hers or an ally's.
- **Undertow buys the setup**: a quarter of the bar does what a full volley or a second in the Moonring would, on a
  wider wave that is easier to land. The same damage: a surer throw, not a harder one. (It pulled, as Grakk's Hooked
  Axe does; two EX that were the same change, ADR 0062.)
- **Flight is a firing position**: two seconds where nothing shoves or pulls her and she still shoots, at 125% speed.
  The answer is damage: it is not a shield.
- **The Collapse drags faster than a walk** (7 against 6.6 m/s), so it cannot simply be walked out of; in Flight no drag
  takes hold. In, then out: slams all round, further on light targets (3 m, 5.5 m out of a Moonring). It was 8 m/s and 34 damage, cut on the owner's
  call: it hauled too hard for what it then dealt. On a target lit by Moonring the drag carries further.
- **Against her**: watch the floor for Repulse's circle and step out of it, then stay on her: she has no shield; step out of the Moonring's 0.5 s
  circle, or out of the pool; kill the Moon (45 HP, +20 energy for the killer).

## Open

- Repulse lost its shield (20) and its turning of shots for a shove she places: is she now too easy to dive? The first
  lever is the delay (0.35 s), then its radius; the shield is not to come back on this button.
- Is the bend toward the Moon easy to read from the wake of Ebb?
- Ebb went from a 14-damage, 3 m shove on 7 s to a 20-damage hit on 5 s with a 1 m nudge that her light makes a throw
  (strong from three stacks), and her other shoves were cut to match (Repulse 3.5 → 2.5 m, Collapse 4 → 3 m); Undertow
  became a throw that brings its own light: does she still throw often enough? The first levers are light's 0.5 m a stack and Ebb's 1 m. Unverified.
- Flight lets her cast now: two seconds of shooting where no shove or pull takes hold, on a 7 s cooldown, from the most
  fragile kit. If it makes her too hard to catch, the first lever is its cooldown, then its speed.
- Moonring lost its wall (ADR 0056), then its slow: her shoves need the map again, and nothing of hers holds a body
  still. Does she still slam enough, and does she get peeled off by a diver she can no longer slow?
- The volley went from 4 shards at 10 m to 3 at 9 m, quicker to start: her damage is lower still (12 a volley).

## Look

Model `assets/characters/lune.glb`. Every effect is in code (`render/vfx/lune/`): needles of light with dust left
hanging, and a spark circling the target for each stack of light (`Moonshard.ts`); the crest of a moon wave over a tide
strip following the curve of the shot, wider on Undertow (`Ebb.ts`), and two revolving crescents lifting with
her feet through Flight (`Flight.ts`). A wall of tide rushes out from the point of the burst
(`Repulse.ts`); a small moon in her hand and a pool of moonlight, its streaks drifting outward, where the circle closes (`Moonring.ts`); a half-lit moon
with tide flowing inward over the floor (`Moon.ts`); a spiral, a wall of tide closing in and a column of light for the
Collapse (`Collapse.ts`).

The `volley` gesture repeats only the release for the second and third shards. The `float` loop keeps
the legs in a hovering pose while the upper body casts. Glass tones mark one, three and five stacks
of light. Repulse has a quiet warning on release and a low push at detonation.

Voiceover: a sonorous tide priestess, slow and grand with a dry irony, who cries out only her Collapse; in the voice
Elariel X (`audio/voice/packs/lune.ts`; [`assets/voice/README.md`](../../assets/voice/README.md)).
