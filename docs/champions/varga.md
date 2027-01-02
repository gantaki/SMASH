# Varga — Blood priestess, support

> id `varga` · data [`packages/content/src/champions/varga.ts`](../../packages/content/src/champions/varga.ts),
> [`companions.ts`](../../packages/content/src/companions.ts) (`bat`) · sim [`blood.ts`](../../packages/sim/src/blood.ts),
> [`vein.ts`](../../packages/sim/src/vein.ts), [`possess.ts`](../../packages/sim/src/possess.ts),
> [`bat.ts`](../../packages/sim/src/bat.ts), [`spheres.ts`](../../packages/sim/src/spheres.ts) · tests
> `packages/sim/src/varga.test.ts` · [ADR 0073](../adr/0073-a-champion-inside-another-by-its-own-lunge.md) · status: first
> gameplay draft with a four-view Tripo body, expressive state-timed animation, articulated bat, painted menu art and icons, approved living-blood V5 effects, borrowed sounds; duels between bots played once
> ([OPEN_QUESTIONS.md](../OPEN_QUESTIONS.md#the-last-bot-batch)) · HP 180

**She hits the enemy, and her friend heals.** A ranged support whose basic attack is her heal while a vein ties her to
somebody. What she has not drawn from the enemy, she pays for herself. After Bloodline Champions' Blood Priest (the priced heal
that hits make cheaper, Possession, Blood Shield, the shove that wears off with distance) and Battlerite's Pestilus
(Infest, into friend or foe). As every support ([GAME_DESIGN.md §5](../GAME_DESIGN.md#character-design-guide), "A support heals")
she is an ally of her own.

## Blood

- A hit of her orb (also when fired from the ridden Bat) or her burst out of an enemy gives **a charge for each enemy champion (or the orb), four at
  most**. They are drops over her health bar, seen by everyone, and go together 5 s after the latest.
- **Vein spends them all and costs 5 health for each one short of four.** Full, it is free. Empty, it costs 20: for a friend
  a real gift, for herself a loss.
- The price never kills her. It is not damage: no shield takes it, and the enemy gets no energy for it. The heal cap follows
  it down.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Blood Orb | Projectile; draws a charge and heals her a little. On the Bat's prey it makes the Bat bite at once | Wind-up 0.35 s (move ×0.1), 30 m/s, 11 m, r 0.42, 10 dmg, 2 health to her, cd 0.35 s (14 dmg/s) |
| RMB | Vein | Ties the first in line. **An ally**: a heal at once, and another for every hit of hers or bite of the Bat while it holds. **An enemy**: a blow at once, a slow while it holds, and every such hit on them heals her, by less. Nobody: nothing, and nothing paid. Paid for in blood | Wind-up 0.3 s (move ×0.6), 9 m, r 0.6. 10 health or 10 dmg, then 5 health a hit to an ally or 3 to her, for 3 s. `slow` 20% on an enemy, breaks past 11 m. cd 6 s |
| Space | Possession | A lunge into the first champion in the way. An enemy: stunned while she is inside; as she leaves it hurts. A friend: she rides inside, untouchable, and they are guarded. **Her Bat: she plays it** (below); with its lunge endpoint within 3 m of the bat, it quickly flies to meet her if their paths are clear. Earlier hosts and walls still stop the lunge. Space again lets her out of any of them at once, toward the cursor: an arrow shows the way (not in the Bat), and her key stands over the host's bar. Meeting nobody, a dash | Wind-up 0.3 s (move ×0.3), 7 m in 0.3 s. Enemy up to 0.6 s, 10 dmg. Ally up to 1.5 s, `guard` 40%. Out 5 m in 0.2 s. cd 10 s |
| Shift+Space | Puppeteer (EX) | Possession, but an enemy is not stunned and not hurt: **she walks them by her own keys**, and they can do nothing else. Into an ally or the Bat it is Possession | 25 energy. Up to 1.5 s, `puppet`: at their own pace (6.6 m/s, about 10 m in all) |
| Q | Blood Pact | On the ally nearest the cursor or on her: a share of every hit is not taken but dealt back to whoever struck. Worn by an ally, it heals Varga by as much; worn by her, nobody | 8 m. `pact` 33% for 2.5 s. cd 9.5 s |
| E | Open Wound | A shot whose shove wears off with the way, and a wound every champion of her side heals from by striking it | Wind-up 0.4 s (move ×0.1), 34 m/s, 10 m, 8 dmg, knockback 4 m within 2 m down to 1.5 m at 8 m. `wound` 25% for 3 s. cd 8.5 s |
| R | Bat | Companion, flies, HP 30. Patrols round the point; the first enemy on its ground is bitten three times, and the blood goes to whoever of her side the cursor is nearest. Killed on the way, it is lost | 25 energy, cd 13 s. Up to 11 m, patrol 5 s within 4.5 m at 9 m/s, chase 11 m/s for 4 s. 5 dmg a bite every 0.7 s, 6 health a bite |
| X | Blood Rite | A sign of blood opens round where she stands. When it goes off, it hurts the enemies in it, and out of each of them spheres fly to her side, each to one drawn by lot | 100 energy, wind-up 0.3 s (move ×0), delay 1 s, r 6 m, 30 dmg. 3 spheres an enemy, 6 health each, to those within 9 m of that enemy, flight 10 m/s |

**In the Bat** (3.5 s): 9 m/s (she walks 6.6), 40 health more, and its LMB is her ordinary **Blood Orb**: the original ranged
projectile, damage, healing, blood charges, 0.35 s cast and cooldown. During that cast its pace is 70% (6.3 m/s before other
modifiers), not the hero's 10%. The projectile originates from the bat, credited to Varga. The bat can be stunned, shoved and
shot down; she is out where it was and unfinished casts cancel. Autonomous R bites remain their own command; at the end it
carries home what it already drank. For a clear Space/EX lunge, if the bat is within 3 m of the actual clamped endpoint it
flies rapidly to meet it (30 m/s nominal meeting speed); it never pulls her through a wall or another host.

## How it plays

- **She is a vampire.** About 59 health of her own a round between bots, half of it 2 at a time off her orb: it asks for hits and not for a
  button, and whoever steps aside from the orbs starves her. The owner wants it so.
- **Vein first, then hit.** Three seconds are about four orbs. Ten health are sure, the rest is aim: 25 with three hits.
- **An enemy in the way takes the vein meant for a friend.** Step to where the line is clear, or take the blood off them instead.
- **Charges before Vein, and they do not wait**: four orbs in a row pay for it, and five seconds without a hit lose them.
- **Stand where she sees both.** Within 11 m of the friend and 11 m of the enemy: the pair pulled apart breaks the vein.
- **Possession is three buttons in one**: a hold on an enemy, a way in or out with a friend, or 3.5 s as a fighter. It is one ten-second
  cooldown, so each use gives up the others.
- **Vein on the enemy, then the Bat**: every autonomous bite and landed ridden orb feeds her. It is how she fights alone, and it spends everything she has.
- **Puppeteer is for where they stand**: off a hurt friend, out of their own side, into fire, onto her friends. Ten metres of it. Possession's stun
  is for what they are doing.
- **The rite is a place to be held in.** A second is enough to walk out: cast it, then lunge into the enemy inside it, or let a friend
  hold them.
- **The pact is read by the enemy.** It is worth most on whoever is about to be hit hard; whoever sees it waits 2.5 s.

**How she is beaten:** step aside from her orbs (no hits, no heal, and the next Vein costs her); pull the two she ties apart; shoot the
Bat down, with her inside or not; walk out of the sign; catch her after a lunge that met nobody, ten seconds from the next.

## Open

- Does she stand a chance against a ranged kit? Between bots she hardly takes a match off Lune, Chanchu, Borza, Pyra or Senba. To be
  played by hand first. Levers: the orb's 10 damage or its 0.35 s wind-up, Vein's 10 on an enemy.
- Is the price felt as a penalty for missing, or as a tax? With four charges and five seconds it is harder to fill than it was. Levers:
  5 health → 4, or 5 s → 7 s.
- Is 1.5 s of an enemy's legs fair? It is the longest hold that damage does not break. Lever: 1.5 s → 1.2. (The owner wants
  their pace left as it is.)
  The rite takes the whole bar, so the two are not paid for together: a friend's ultimate is what she walks them into.
- Is she too strong in the Bat? Its blows cost her nothing and she cannot be hurt. Levers: its 40 health, 9 m/s flight speed or 70% ranged-cast pace.
- Is the way out of an enemy at once too good an escape? Levers: 4 m out in place of 5, or a shortest stay of 0.2 s.
- Is one second enough to read the sign, and is it ever met without a hold? Levers: the delay, the 6 m.
- Does a friend mind being ridden? They lose nothing, and there is no way for them to refuse.

## Look

Her four-view Tripo body has white swept hair, a high crimson collar, an asymmetric dark teal coat and red sash,
and empty hands (no bowl). The 19,295-triangle mesh keeps its full geometry, a 1024 colour atlas, the cleaned Mixamo
rig, and 13 clips keyed for her own kit (`varga_clips.py`). LMB scoops and releases with the right hand; RMB draws
a vein with the left; E rakes out with the right; Q is an immediate ward; R calls and sends the bat. Space/EX contracts
during wind-up, lunges as the simulation moves her, and unfolds when she emerges. The X gesture plants the sign at
the end of its 0.30 s wind-up; the sign's delayed damage and the subsequent heal spheres stay independent of her pose.
The bat is a 7,080-triangle skinned companion with 17 joints and articulated wing segments, hover/glide/flight loops,
bite and recoil. It keeps its existing height and ridden-size cues. Both source GLBs and build instructions are in
`docs/MODELS.md`.

Her approved V5 effect language is living crimson blood: advected four-channel turbulence, small dimensional drops, a
continuous wave of blood under enemies affected by Open Wound, separate flowing Vein and possession ribbons, and a
fixed-center Blood Rite with three bright round red spheres per struck enemy. The LMB has no separate HP-return flight.
The spheres are actual sim entities, heal on arrival, and fly at 10 m/s. Runtime lives in
`apps/client/src/game/render/vfx/varga`, with preview sources in `tools/vfx-preview/varga`. Painted portrait, tile,
the loading portrait and the seven ability icons are registered. Her own sounds and voice are still owed.
