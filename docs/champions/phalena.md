# Phalena — Moth of the lantern, support

> id `hush` · data [`packages/content/src/champions/hush.ts`](../../packages/content/src/champions/hush.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`lanternMoth`) · tests `packages/sim/src/hush.test.ts`
> · status: art, simulated duels, human review pending · HP 175

**Puts to sleep whoever presses, and keeps her ally on their feet.** The roster's healer, with sleep for control. As
every support ([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals"), she is an ally of her
own. Her heals: dust through a friend, a pollen cloud her friend has only to touch, the lantern's light,
Vigil. She uses the support's statuses (`sleep`, `regen`, `weaken`, `blind`) and adds no status of her own; no shield on
a friend (that is Trill's).

**The kit is played on the light.** The Lantern Moth hangs where she sends it and heals whoever stands in its light.
Her dust passes through friends and through the lantern, and every Mothdust that passes through it makes the light
stronger and patches the lantern up. So her basic attack is a poke at the enemy and fuel for the light at once, and
where she stands decides which: in line with the lantern and the enemy, it is both. Moonpollen is the heal she puts down
for her friend to touch: a cloud that hangs 2.5 s, gives whoever of her side comes into it a heal and a regen they keep
when they step out, and blinds whoever of the enemy's comes into it, so a diver who follows her friend in loses them:
on her ally, under her own feet in a duel, or across the way a diver must come.

Every heal of hers is held back by the heal cap (`GAME_DESIGN.md` "Resources"): a heal brings a champion back to at most
the lowest health it has had this round plus 40. She wipes off a scratch whole and never a beating: she buys time for
her ally, not a second bar.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Mothdust | Dust bolt that passes through her ally and the Lantern Moth. On an enemy champion she heals 2. Her ally heals 4 at once (`allyHeal`), every dust; the lantern is fed | Wind-up 0.4 s (move ×0.2), 30 m/s, 11 m, r 0.4. 9 dmg, 20 when waking a champion she put to sleep. cd 0.25 s (a shot every 0.65 s, about 14 dmg/s, about 6 health a second to an ally in her line). Lantern: +1/s light, +5 HP |
| RMB | Moonpollen | Circle at a point that settles into a cloud and hangs 2.5 s (`cloud`). Whoever comes into it, as it settles or while it hangs, gets it once and keeps it when they step out: an ally, her included, 8 health at once and `regen` 8/s for 2 s (24 in all); an enemy, companions too, `blind` 1.5 s (they see 4 m), no damage, so it wakes no sleeper. Over her hanging lantern as it settles, it feeds it as four Mothdust would (`allies.feedsCompanion` 4): the light at its full | Wind-up 0.45 s (move ×0.6), up to 10 m, r 2.5 m, settles 0.2 s after, hangs 2.5 s, cd 5.5 s |
| Shift+RMB | Moonburst (EX) | A single blast throws enemies away from the centre. Spends all charges of her hanging lantern in the blast for +2 damage each. Shares Moonpollen’s cooldown and leaves no healing or blind. | 25 energy, 0.45 s cast + 0.2 s delay, range 10 m, radius 2.5 m, 16–24 damage, 3 m knockback, cd 5.5 s |
| Space | Flit | Blink, *Immaterial* as she fades out. A puff of dust where she was and another where she lands (`departure.atArrival`) blind the enemies in them | Wind-up 0.2 s (move ×0.8), recovery 0.15 s, up to 7 m. Each puff r 2.5 m: `blind` 2 s (they see 4 m). cd 7 s |
| Q | Wingbeat | A wind round her for 1.5 s (`gust`, Battlerite's Gust without turning shots): it goes with her, and enemies inside are blown away from her, faster than they walk. Not a shove: no damage, no slam. Each enemy champion it first catches is weakened; she gets a shield. A hanging Lantern Moth inside is blown on along her aim; crates and the orb are blown off | Wind-up 0.15 s (move ×0.5), r 3 m, 1.5 s, 9 m/s. `weaken` 35% for 2.5 s, once. Self `shield` 25 for 2.5 s. Lantern blown 5 m. cd 9 s |
| E | Lullaby | Delayed circle on the ground; enemies inside fall asleep, companions included. Any damage wakes them | Wind-up 0.25 s (move ×0.6), up to 10 m, r 2.4 m, delay 0.8 s. 0 dmg, `sleep` 2 s. cd 8 s |
| R | Lantern Moth | Companion, flies, HP 40. Flies to a point and hangs there. She and her ally in its light get `regen` at the light's strength, put on again every 0.5 s for 0.75 s, so it wears off shortly after stepping out. Fed by her dust; no attack; blocks enemy shots like every companion | 25 energy, cd 14 s. Up to 10 m, hangs 6 s, light r 3.5 m. Light 3/s, +1/s per Mothdust up to 7/s; +5 HP per Mothdust up to 40 |
| X | Vigil | Channel round her: allies inside (herself too) get `regen`, enemies are slowed, and run its whole length, the enemies still inside fall asleep (`finale`). Every tick feeds the lantern if it is in the circle. Can be stopped by a stun, a silence or a shove: then nobody sleeps | 100 energy. 2.5 s, move ×0.4, r 5 m, a tick every 0.5 s. `regen` 10/s (30 health in the range test including the regen tail), `slow` 40%, at the end `sleep` 1.5 s |

## How it plays

- **Shoot through the friend.** Her ally in front of her, fighting: every Mothdust heals them and hits the enemy
  behind. One shot can heal the ally, feed the lantern and hit the enemy.
- **Feed the light.** The lantern next to her, four Mothdust through it: 7/s for what is left of the 6 s, while the
  same shots fly on at the enemy. Unfed, 6 s at 3/s is 18 health; fed to full in the first second, about 40, which is
  as much as the heal cap lets through anyway (`content.test.ts` holds the base light under the cap's margin).
- **The lantern is the one companion that heals and the one that is healed**: the "a companion has no heals" rule has an
  exception for its own HP, from her dust.
- **Pick the angle.** Lullaby gives her two seconds to place Moonburst just beyond the sleeper, opposite the
  wall. The hit wakes them for 16 damage, or up to 24 with light. A hard wall adds 10 damage and a 0.7 s stun.
  On open ground a waking Mothdust may do more damage and keeps Moonpollen free to heal.
- **Spend the light.** Each little moth orbiting the lantern is one charge, up to four. If the blast overlaps her
  hanging lantern at impact, all enemies hit get the same bonus. Even a miss spends the charges. The lantern
  keeps its remaining time and health, and heals at 3/s again until fed. Kill it before the blast to deny the bonus.
- **Sleep tests the ally's discipline.** Any damage wakes the sleeper: a burn's tick or a stray bolt as much as a blow.
  That is the 2v2 decision the kit brings: hit the sleeper now, or set up the shove that comes after. A hit that deals
  0 damage is only a touch, so Lullaby's circle and Vigil's slowing tick wake nobody.
- **Wingbeat is her hard defence, not a shove.** For 1.5 s the diver cannot stay on her: the wind blows faster than a
  walk, and goes where she goes. Their direct hits and outgoing heals lose 35% for 2.5 s. A weaken rather than a bigger shield: a
  second shield on top of the regen would be a second heal, and WEAK reads over the enemy. It carries nobody far and
  slams nobody into a wall (as a 3.5 m shove it set up the hardest combo in her kit, too much for a support); a ranged
  enemy shoots on through it, since it turns no shots. It ends after 1.5 s: a melee champion who waits it out has her.
- **Send the light.** Her ally retreats past her; Wingbeat with the lantern beside her blows it 5 m after them and
  keeps the chaser off her.
- **Put the pollen where the friend will touch it.** One cloud every 5.5 s, 24 health to whoever of her side touches it
  in its 2.5 s, and theirs to keep: on the ally the enemy is chasing (led like a shot), under her own feet when she is
  the one dived, or where the lantern hangs to fill its light. The diver who runs into it after them is blinded: in the
  fog they lose whoever they chased. It deals nothing, so it can go on a fight where an enemy sleeps without waking them.
- **Flit and vanish.** A melee champion on her: Flit 7 m, the puff blinds them to 4 m, and she is in the fog unless
  their ally or a companion keeps an eye on her. A second puff where she lands blinds whoever waits there (the ranged
  enemy she runs past, or one she flits onto to peel for her ally). Neither puff is a hit: no damage, and they do not
  give her away.
- **Vigil on the lantern.** The six ticks, including one at each endpoint, feed it to full; when the channel ends, the light keeps healing at 7/s.
- **Vigil against the enemy.** Slowed 40% in a 5 m circle for 2.5 s, an enemy has to walk out or sleep 1.5 s where it
  ends, and a sleeper then waits for her ally's shove into a wall. Stopped early, it puts nobody to
  sleep: the enemy's answer is the stun, the silence or the shove, or simply walking out in time.
- **Wake a target in a duel.** A Mothdust hit on a champion sleeping from her own Lullaby or
  Vigil deals 20 damage instead of 9. The hit wakes them and heals her once for 2. Another player's
  sleep gives her no bonus. A prior hit from an ally costs her the opening. She can hold the shot
  until just before they wake, allowing for wind-up and travel time.

How she is beaten: kill the lantern (40 HP, and its killer gets 20 energy); walk out of the filling circle; keep out of her pollen, or walk in knowing you are blind for 1.5 s; bait Wingbeat and wait out its 1.5 s, then dive; shoot through it; stun, silence or shove her out of Vigil, or walk out of it before it ends; pin her against a wall; out-damage the heal cap.

## Open

- Moonpollen still needs a dedicated icon. Its `pollen` clip sweeps the lantern across the aim.
- Wingbeat starts with the old cone gesture (`beat`). The wings keep moving for the 1.5 s gust, leaving
  the arms free to cast. Review the coverage of the floor telegraph in a team fight.
- Watch the wind against ranged dives: it turns no shots, by choice.
- Her first E, Eyespots (a fear shot), waits on the shelf in `packages/sim/src/testKinds.ts`. Without it she has no
  free ranged peel outside Lullaby. Check how often she can afford Moonburst.

- The heal cap is not drawn. With a healer in the game, the part of the bar a heal can still bring back needs a quiet
  tint of its own, or her ally cannot tell whether standing in the light is worth it.
- Check whether the charge moths stay readable in a team fight and how often spending the heal secures a kill.
- Watch on screen: her wings spread wider than her 0.7 m body from above and may hide telegraphs under her; her
  foxfire next to Krom's moss.

## Look

Not human at all: a big fluffy night moth upright, a round body of fur and an enormous ruff, glossy black eyes, two
feathered antennae, four thin arms (two hold the lantern, one hushes), wings spread like a cape with foxfire eye-spots.
Animated model `assets/characters/hush.glb`; the Lantern Moth is `assets/characters/lanternMoth.glb`, modelled from
above like a pinned specimen so the camera sees its wings whole, its glowing abdomen the lantern, brighter the stronger
its light. Concepts in `art-source/characters/hush/`. Portrait, tile and six drawn ability icons; Eyespots has a line
icon. Code effects in `apps/client/src/game/render/vfx/hush/` (foxfire and pale dust, ash billows for Wingbeat's wind). The client adds independent wings and a lantern pivot in `mothRig.ts`. Dust, pollen, sleep and the lantern use original procedural sounds. Vigil resolves only on a completed channel. She has no voice of her own. Palette: [`ART_STYLE.md`](../ART_STYLE.md) §3.
