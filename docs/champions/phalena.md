# Phalena — Moth of the lantern, support

> id `hush` · data [`packages/content/src/champions/hush.ts`](../../packages/content/src/champions/hush.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`lanternMoth`) · tests `packages/sim/src/hush.test.ts`
> · status: art; no playtest and no bot batch yet · HP 180

**Puts to sleep whoever presses, and keeps her ally on their feet.** The roster's healer, with sleep for control. As
every support ([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals"), she is an ally of her
own. Her heals: dust through a friend, pollen she has to land, the lantern's light, Vigil. She uses the support's
statuses (`sleep`, `regen`, `weaken`, `blind`) and adds no status of her own; no shield on a friend (that is Trill's).

**The kit is played on the light.** The Lantern Moth hangs where she sends it and heals whoever stands in its light.
Her dust passes through friends and through the lantern, and every Mothdust that passes through it makes the light
stronger and patches the lantern up. So her basic attack is a poke at the enemy and fuel for the light at once, and
where she stands decides which: in line with the lantern and the enemy, it is both. Moonpollen is the heal she has to
land, on charges: on her ally, or under her own feet in a duel.

Every heal of hers is held back by the heal cap (`GAME_DESIGN.md` "Resources"): a heal brings a champion back to at most
the lowest health it has had this round plus 40. She wipes off a scratch whole and never a beating: she buys time for
her ally, not a second bar.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Mothdust | Dust bolt that passes through her ally and the Lantern Moth. On an enemy champion she heals 2. Her ally heals 4 at once (`allyHeal`), every dust; the lantern is fed | Wind-up 0.3 s (move ×0.2), 30 m/s, 11 m, r 0.4. 8 dmg. cd 0.25 s (a shot every 0.55 s: 14.5 dmg/s; about 7 health a second to an ally in her line). Lantern: +1/s light, +5 HP |
| Shift+LMB | Swarm (EX) | Five dusts in a fan, each a Mothdust. An ally heals 6 once, however many dusts pass (one volley). Each dust through the lantern feeds it: a fan through it is a full light at once | 25 energy. Wind-up 0.35 s (move ×0.2), 5 dusts 8° apart, 8 dmg each |
| RMB | Moonpollen | Circle at a point on **2 charges** (`uses`), a charge back every 8 s. Allies inside, her included, heal 18; the lantern inside is fed (`allies.feedsCompanion`). Nothing for the enemy: it wakes no sleeper | Wind-up 0.3 s (move ×0.6), up to 10 m, r 2.5 m, settles 0.4 s after |
| Space | Flit | Blink, *Immaterial* as she fades out. A puff of dust where she was blinds the enemies in it | Wind-up 0.2 s (move ×0.8), recovery 0.15 s, up to 7 m. Puff r 2.5 m: `blind` 2 s (they see 4 m). cd 7 s |
| Q | Wingbeat | Cone that shoves and weakens; she gets a shield. A hanging Lantern Moth in the cone is blown on along her aim. Shoves crates | Wind-up 0.15 s (move ×0.5), 4 m, ±50°. 4 dmg, knockback 3.5 m, `weaken` 35% for 2.5 s. Self `shield` 25 for 2.5 s. Lantern blown 5 m. cd 9 s |
| E | Lullaby | Delayed circle on the ground; enemies inside fall asleep, companions included. Any damage wakes them | Wind-up 0.25 s (move ×0.6), up to 10 m, r 2.4 m, delay 0.9 s. 0 dmg, `sleep` 1.8 s. cd 8 s |
| R | Lantern Moth | Companion, flies, HP 40. Flies to a point and hangs there. She and her ally in its light get `regen` at the light's strength, put on again every 0.5 s for 0.75 s, so stepping out ends it at once. Fed by her dust; no attack; blocks enemy shots like every companion | 25 energy, cd 12 s. Up to 10 m, hangs 6 s, light r 3.5 m. Light 3/s, +1/s per Mothdust up to 7/s; +5 HP per Mothdust up to 40 |
| X | Vigil | Channel round her: allies inside (herself too) get `regen`, enemies are slowed, and run its whole length, the enemies still inside fall asleep (`finale`). Every tick feeds the lantern if it is in the circle. Can be stopped by a stun, a silence or a shove: then nobody sleeps | 100 energy. 2.5 s, move ×0.4, r 5 m, a tick every 0.5 s. `regen` 10/s (about 25 health over the channel), `slow` 40%, at the end `sleep` 1.5 s |

## How it plays

- **Shoot through the friend.** Her ally in front of her, fighting: every Mothdust heals them and hits the enemy
  behind. One shot can heal the ally, feed the lantern and hit the enemy.
- **Feed the light.** The lantern next to her, four Mothdust through it: 7/s for what is left of the 6 s, while the
  same shots fly on at the enemy. Unfed, 6 s at 3/s is 18 health; fed to full in the first second, about 40, which is
  as much as the heal cap lets through anyway (`content.test.ts` holds the base light under the cap's margin).
- **The lantern is the one companion that heals and the one that is healed**: the "a companion has no heals" rule has an
  exception for its own HP, from her dust.
- **Lullaby, then the wall.** The sleeper cannot move: walk round until a wall is behind them (1.8 s is time to walk
  about 5 m), then Wingbeat for a slam, a stun and the weaken. Sleep sits on a telegraphed button only: 0.9 s of a
  filling circle, so whoever watches the ground walks out.
- **Sleep tests the ally's discipline.** Any damage wakes the sleeper: a burn's tick or a stray bolt as much as a blow.
  That is the 2v2 decision the kit brings: hit the sleeper now, or set up the shove that comes after. A hit that deals
  0 damage is only a touch, so Lullaby's circle and Vigil's slowing tick wake nobody.
- **Wingbeat is her one shove and her one hard defence.** The diver is thrown off, and what they do next takes a third
  less off. A weaken rather than a bigger shield: a second shield on top of the regen would be a second heal, and
  WEAK reads over the enemy. The shove is short (3.5 m), so a melee champion who gets past it has her against a wall.
- **Send the light.** Her ally retreats past her; Wingbeat with the lantern in the cone blows it 5 m after them and
  throws the chaser.
- **Land the pollen.** Two charges, 18 each: on the ally the enemy is chasing (led like a shot), under her own feet
  when she is the one dived, or where the lantern hangs to feed it too. It does nothing to the enemy, so it can go on a
  fight where an enemy sleeps without waking them.
- **Flit and vanish.** A melee champion on her: Flit 7 m, the puff blinds them to 4 m, and she is in the fog unless
  their ally or a companion keeps an eye on her. The puff is not a hit: no damage, and it does not give her away.
- **Vigil on the lantern.** The five ticks feed it to full; when the channel ends, the light keeps healing at 7/s.
- **Vigil against the enemy.** Slowed 40% in a 5 m circle for 2.5 s, an enemy has to walk out or sleep 1.5 s where it
  ends, and a sleeper then waits for her ally's shove or her Wingbeat into a wall. Stopped early, it puts nobody to
  sleep: the enemy's answer is the stun, the silence or the shove, or simply walking out in time.
- **Low damage, on purpose.** 14.5 dmg/s and a 4-damage shove: her kills are made by her ally, or by a slam after a
  sleep. In a duel her pressure is the lantern: an enemy who leaves it alive fights against 40 health more.

How she is beaten: kill the lantern (40 HP, and its killer gets 20 energy); walk out of the filling circle; bait
Wingbeat, then dive; stun, silence or shove her out of Vigil, or walk out of it before it ends; pin her against a wall; out-damage the heal cap.

## Open

- Moonpollen borrows a placeholder icon and Lullaby's throw; its effect is the generic circle. Its own icon, clip and
  effect are owed.
- Her first E, Eyespots (a fear shot), waits on the shelf in `packages/sim/src/testKinds.ts`. Without it she has no
  peel at range but Lullaby: does she need one back?

- The heal cap is not drawn. With a healer in the game, the part of the bar a heal can still bring back needs a quiet
  tint of its own, or her ally cannot tell whether standing in the light is worth it.
- The light's strength is shown only by the lantern's glow and its circle on the ground.
- Watch on screen: her wings spread wider than her 0.7 m body from above and may hide telegraphs under her; her
  foxfire next to Cairn's moss.

## Look

Not human at all: a big fluffy night moth upright, a round body of fur and an enormous ruff, glossy black eyes, two
feathered antennae, four thin arms (two hold the lantern, one hushes), wings spread like a cape with foxfire eye-spots.
Animated model `assets/characters/hush.glb`; the Lantern Moth is `assets/characters/lanternMoth.glb`, modelled from
above like a pinned specimen so the camera sees its wings whole, its glowing abdomen the lantern, brighter the stronger
its light. Concepts in `art-source/characters/hush/`. Portrait, tile and six drawn ability icons; Eyespots has a line
icon. Code effects in `apps/client/src/game/render/vfx/hush/` (foxfire and pale dust, ash for Wingbeat). Shared sounds,
no voice of her own. Palette: [`ART_STYLE.md`](../ART_STYLE.md) §3.
