# Varga — Blood priestess, support

> id `varga` · data [`packages/content/src/champions/varga.ts`](../../packages/content/src/champions/varga.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`bat`) · sim [`blood.ts`](../../packages/sim/src/blood.ts),
> [`possess.ts`](../../packages/sim/src/possess.ts), [`bat.ts`](../../packages/sim/src/bat.ts),
> [`tide.ts`](../../packages/sim/src/tide.ts) · tests `packages/sim/src/varga.test.ts` ·
> [ADR 0068](../adr/0068-a-champion-inside-another-by-its-own-lunge.md) · status: first draft to try the kit: a code
> placeholder for a model, line icons, borrowed sounds, no playtest and no bot batch yet · HP 180

**Takes blood off the enemy and gives it to her side. What she does not take, she pays herself.** A support who has to
fight to heal. After Bloodline Champions' Blood Priest (the priced heal that hits make cheaper, Possession, Blood
Shield, the shove that wears off with distance) and Battlerite's Pestilus (Infest, into friend or foe). As every support
([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals") she is an ally of her own.

## Blood

- A hit of her orb, her burst out of an enemy or Blood Rite on an enemy champion (or the orb) gives **a charge, three at most**. They are
  drops over her health bar, seen by everyone, and go together 8 s after the latest.
- **Transfusion spends them all and costs 5 health for each one short of three.** Full, it is free. Empty, it costs 15:
  healing herself then gives back 3 of 18. So she cannot sit back and heal herself, but can still save a friend at her own cost.
- The price never kills her. It is not damage: no shield takes it, and the enemy gets no energy for it. The heal cap follows
  it down.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Blood Orb | Projectile; draws a charge. On the Bat's prey it makes the Bat bite at once | Wind-up 0.35 s (move ×0.1), 30 m/s, 11 m, r 0.42, 10 dmg, cd 0.35 s (14 dmg/s) |
| RMB | Transfusion | A circle that goes off at once: the one of her side nearest its middle, of those who can be healed, gets the most, the others a little. Paid for in blood | Wind-up 0.45 s (move ×0.6), up to 9 m, r 2.5 m. 18 health, 6 to the rest. cd 4.5 s |
| Shift+RMB | Blood Rite (EX) | The same for no blood and no health, a moment later, and it strikes the enemies inside; each one is a charge | 25 energy, delay 0.35 s, 16 dmg |
| Space | Possession | A lunge into the first champion in the way. An enemy: stunned while she is inside, then she bursts out toward the cursor and it hurts. A friend: she rides inside, untouchable, and they are guarded; Space again lets her out. Her Bat can be entered too. Meeting nobody, a dash | Wind-up 0.3 s (move ×0.3), 7 m in 0.3 s. Enemy `stun` 0.6 s, 10 dmg. Ally up to 1.5 s, `guard` 40%. Out 5 m in 0.2 s. cd 10 s |
| Q | Blood Pact | On the ally nearest the cursor or on her: a share of every hit is not taken but dealt back to whoever struck, and heals Varga by as much | 8 m. `pact` 33% for 2.5 s. cd 9.5 s |
| E | Open Wound | A shot whose shove wears off with the way, and a wound every champion of her side heals from by striking it | Wind-up 0.4 s (move ×0.1), 34 m/s, 10 m, 8 dmg, knockback 4 m within 2 m down to 1.5 m at 8 m. `wound` 25% for 3 s. cd 8.5 s |
| R | Bat | Companion, flies, HP 30. Goes for the enemy nearest the point, bites three times, then carries the blood to whoever of her side the cursor is nearest. Killed on the way, it is lost | 25 energy, cd 13 s. Up to 11 m, looks within 3.5 m. 5 dmg a bite every 0.7 s, 6 health a bite |
| X | Red Tide | A wave out from her, then back: those it struck are pulled in, her side inside heals, more for each enemy champion struck | 100 energy, wind-up 0.6 s (move ×0). r 7 m in 0.35 s, 22 dmg; back 0.3 s later: 3.5 m pull, 10 health and 6 an enemy |

## How it plays

- **Three orbs, then the heal.** That is the rhythm alone and beside a friend: 30 damage and 18 health about every four seconds.
- **The lunge is four buttons in one.** It stops a wind-up (an enemy held for 0.6 s), closes in behind somebody, gets her out of a fight inside
  a friend, or is a 7 m dash. It is one ten-second cooldown, so each use gives up the others.
- **Ride in, step out behind.** A friend with a leap takes her over the line; she comes out past the enemy, and Open Wound
  shoves them back into her side.
- **The pact is read by the enemy.** It is worth most on whoever is about to be hit hard; whoever sees it waits 2.5 s.
- **Point the cursor for the Bat's way home**, not at the press: it chooses whom to feed as it turns back.
- **The middle gives her nothing of its own**: she closes no ground. She wins the orb by staying alive on it.

**How she is beaten:** step aside from her orbs (without them every heal costs her); wait the pact out; catch her after a
lunge that met nobody, seven metres from her side and ten seconds from the next; shoot the Bat on its way home.

## Open

- Is the price felt as a penalty for missing, or as a tax? If it is a tax: lower it from 5 to 4, or let two charges do.
- A full hold on the way-out button: is 0.3 s of wind-up and her whole body for a shot enough warning? Lever: 0.5 s of stun.
- Does a friend mind being ridden? They lose nothing, and there is no way for them to refuse.
- The pact, the wound, Transfusion and the Bat all heal: does she outlast what a duel should? The heal cap is the brake. Levers: the pact's
  33%, the wound's 25%.
- While she is inside an enemy her player sees only the ring on them: is it clear that she comes out at the cursor?

## Look

None yet. She is a placeholder built in code (`buildVarga` in `render/Units.ts`): a garnet robe to the floor, a high
split collar, white hair to the waist, a silver bowl of blood in her right hand. The Bat is a few plain shapes. Owed: a
palette (the wheel is full, and garnet sits by Pyra's crimson, Zari's raspberry and the enemy red: `ART_STYLE.md` §3; `#d84a62` is a stand-in), a portrait and a tile, drawn icons, a model (she is
in `PLACEHOLDERS` of `tests/assets.test.ts` until then), effects, sounds of her own, a voice.
