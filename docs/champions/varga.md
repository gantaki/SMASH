# Varga — Blood priestess, melee support

> id `varga` · data [`packages/content/src/champions/varga.ts`](../../packages/content/src/champions/varga.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`bat`) · sim [`blood.ts`](../../packages/sim/src/blood.ts),
> [`siphon.ts`](../../packages/sim/src/siphon.ts),
> [`possess.ts`](../../packages/sim/src/possess.ts), [`bat.ts`](../../packages/sim/src/bat.ts),
> [`tide.ts`](../../packages/sim/src/tide.ts) · tests `packages/sim/src/varga.test.ts` ·
> [ADR 0071](../adr/0071-a-champion-inside-another-by-its-own-lunge.md) · status: first draft to try the kit: a code
> placeholder for a model, line icons, borrowed sounds, no playtest and no bot batch yet · HP 195

**Takes blood off the enemy and gives it to her side. What she does not take, she pays herself.** A melee support who has to
fight to heal. After Bloodline Champions' Blood Priest (the priced heal that hits make cheaper, Possession, Blood
Shield) and Battlerite's Pestilus (Infest, into friend or foe). As every support
([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals") she is an ally of her own.

## Blood

- A cut of her sickle or her burst out of an enemy gives **a charge for each enemy champion (or the orb), three at most**. They
  are drops over her health bar, seen by everyone, and go together 8 s after the latest.
- **Siphon spends them all and costs 5 health for each one short of three.** Full, it is free. Empty, it costs 15, and the 12
  that come back to her do not cover it: from afar she heals friends at her own cost, never herself.
- The price never kills her. It is not damage: no shield takes it, and the enemy gets no energy for it. The heal cap follows
  it down.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Sickle | A swing that draws a charge from each enemy champion. On the Bat's prey it makes the Bat bite at once | Wind-up 0.3 s (move ×0.8), 2.8 m, 100°, 11 dmg, cd 0.35 s (17 dmg/s) |
| RMB | Siphon | She throws her own blood: a friend it passes is healed, the first enemy it strikes is hurt, and **their blood flies back to her**, healing every friend on that way and her. Paid for in blood | Wind-up 0.45 s (move ×0.4), 32 m/s, 9 m, r 0.5. Out: 8 health, 16 dmg. Back: 18 m/s, 12 health within 0.9 m. cd 5 s |
| Shift+RMB | Blood Rite (EX) | The same for no blood and no health, through up to three enemies, and the blood of each comes back | 25 energy, 18 health each |
| Space | Possession | A lunge into the first champion in the way. An enemy: stunned while she is inside; as she leaves it hurts. A friend: she rides inside, untouchable, and they are guarded. **Space again lets her out of either at once, along the arrow** that follows the cursor from the first moment. Her Bat can be entered too. Meeting nobody, a dash | Wind-up 0.3 s (move ×0.3), 7 m in 0.3 s. Enemy up to 0.6 s, 10 dmg. Ally up to 1.5 s, `guard` 40%. Out 5 m in 0.2 s. cd 10 s |
| Q | Blood Pact | On the ally nearest the cursor or on her: a share of every hit is not taken but dealt back to whoever struck, and heals Varga by as much | 8 m. `pact` 33% for 2.5 s. cd 9.5 s |
| E | Open Wound | A barb that drags the enemy toward her, and a wound every champion of her side heals from by striking it | Wind-up 0.4 s (move ×0.1), 34 m/s, 8 m, 8 dmg, 3 m tug. `wound` 25% for 3 s. cd 8.5 s |
| R | Bat | Companion, flies, HP 30. Goes for the enemy nearest the point, bites three times, then carries the blood to whoever of her side the cursor is nearest. Killed on the way, it is lost | 25 energy, cd 13 s. Up to 11 m, looks within 3.5 m. 5 dmg a bite every 0.7 s, 6 health a bite |
| X | Red Tide | A wave out from her, then back: those it struck are pulled in, her side inside heals, more for each enemy champion struck | 100 energy, wind-up 0.6 s (move ×0). r 7 m in 0.35 s, 22 dmg; back 0.3 s later: 3.5 m pull, 10 health and 6 an enemy |

## How it plays

- **Three cuts, then the throw.** The sickle fills the charges, Siphon spends them. Alone it is 16 damage and 12 health.
- **Siphon is a line, and she chooses it twice.** Out, it heals whoever stands between her and the enemy. Back, it follows
  her: moving while the blood is in the air drags its way across a friend who was not in line. A friend in front of her, as
  hers should be, gets both, 20 in all.
- **The lunge is a hold or a dash, and she decides inside.** Staying holds the enemy for 0.6 s. Leaving at once gives the hold
  up for the way: twelve metres in all, through the enemy, with the blow and the charge. In a friend it is a way in or out.
- **The barb is her answer to a shooter:** three metres nearer, with a wound on them, is where the sickle pays.
- **Ride in, step out behind.** A friend with a leap takes her over the line; she comes out past the enemy, and Open Wound
  drags them back into her side.
- **The pact is read by the enemy.** It is worth most on whoever is about to be hit hard; whoever sees it waits 2.5 s.
- **Point the cursor for the Bat's way home**, not at the press: it chooses whom to feed as it turns back.
- **The middle gives her nothing of its own**: she closes no ground. She wins the orb by staying alive on it.

**How she is beaten:** keep out of the sickle's reach (without charges her heal costs her); stand so that no friend of hers is in
line; take the blow of the throw on a companion; wait the pact out; catch her after a lunge that met nobody, ten seconds
from the next; shoot the Bat on its way home.

## Open

- Is the price felt as a penalty for missing, or as a tax? If it is a tax: lower it from 5 to 4, or let two charges do.
- Is the way out of an enemy at once too good an escape? Levers: 4 m out in place of 5, or a shortest stay of 0.2 s.
- Does she reach a shooter often enough with one lunge and one barb? Levers: the barb's tug 3 → 4 m, its range 8 → 9 m.
- Is the blood's way back read by her friends, so that they step into it? Lever: its breadth, 0.9 m.
- Does a friend mind being ridden? They lose nothing, and there is no way for them to refuse.
- The pact, the wound, Siphon and the Bat all heal: does she outlast what a duel should? The heal cap is the brake. Levers: the pact's
  33%, the wound's 25%.

## Look

None yet. She is a placeholder built in code (`buildVarga` in `render/Units.ts`): a garnet robe to the floor, a high
split collar, white hair to the waist, a big silver sickle with a red edge in her right hand. The Bat is a few plain shapes. Owed: a
palette (the wheel is full, and garnet sits by Pyra's crimson, Zari's raspberry and the enemy red: `ART_STYLE.md` §3; `#d84a62` is a stand-in), a portrait and a tile, drawn icons, a model (she is
in `PLACEHOLDERS` of `tests/assets.test.ts` until then), effects, sounds of her own, a voice.
