# Tala — Clockwork sheriff, ranged

> id `tally` · data [`packages/content/src/champions/tally.ts`](../../packages/content/src/champions/tally.ts),
> companion `ticker` in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> [`packages/sim/src/tally.test.ts`](../../packages/sim/src/tally.test.ts) · status: art and animated model; the kit is a
> first draft, playtested by the owner and tuned on the training range, HP 180

A wind-up automaton in the shape of a woman, built around the drum of a revolver: a wide patina hat, a brass body, six
chambers round her waist that are lit while they hold a round, a key turning in her back. One sentence: **counts to
six: from afar she has the rifle, up close she blasts the enemy into the wall behind them and is thrown the other way,
a rifle shot's length from a stunned target.** The references are Battlerite's Jade and the gunslingers of other
games (a dash that reloads, a drum emptied at once).

She is the roster's third ranged champion, built so as not to be its third kiter. Her revolver is a short ranged
basic attack (9 m), **her bullets do not slow**, and after six shots she cannot shoot for 1.2 s, which everyone can
see. Her defence has a stated hole: it frees her and makes her fast, and it stops nothing that reaches her. No stun of
her own, no shield, no damage reduction.

**The drum is what the kit is played on.** Six rounds are counted by both players (pips over her health bar, in the
slot and on her body), and four of her buttons pull on them in different directions: the Six-Shooter hits harder with
every round, so it wants the drum shot down to its last, hot ones; the Fanfire is wider the more rounds are left; the
Overwind lasts longer the more rounds it is fed; the Kickback gives all six back, cold.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Six-Shooter | A drum of 6, each round harder: **3, 4, 5, 6, 7, 8 dmg** (33 a drum). The sixth shot puts her under `reload` (no basic attack); 1.2 s without a shot refills it too. A full drum starts cold | Wind-up 0.04 s (move ×0.2), 36 m/s, 9 m, r 0.3 m, cd 0.1 s (a shot every 0.14 s), reload 1.2 s |
| Shift+LMB | Fanfire (EX) | Every round left at once, 6° apart; one hit a target: 8 dmg + knockback 4.5 m within 2 m, falling to 1.5 m at 8.5 m. Empties the drum | 25 energy, wind-up 0.25 s (move ×0), its own cooldown 6 s (`exCooldown`) |
| RMB | Longshot | Rifle shot, 28 dmg. **Pierces up to 2** enemies, crates or wood, 7 dmg less each; stone, concrete and raised walls stop it. Sets her Ticker off | Wind-up **0.9 s standing still** (move ×0), 48 m/s, 17 m, r 0.35 m, cd 6 s |
| Space | Kickback | Recoil: cone ahead, 8 dmg + knockback 3 m; she **jumps back in an arc, over anything, a tall wall included**, *Immaterial* in the middle. **The drum is full again** | Wind-up 0.2 s (move ×0.6), cone 3.5 m ±35°, 7 m back through the air in 0.4 s, cd 8 s |
| Q | Overwind | **Spends the rounds left**: a cleanse (control and debuffs), then haste 35% for 0.4 s a round (2.4 s on a full drum); the drum reloads | Instant, cd 8.9 s |
| E | Lasso | Projectile: 4 dmg + **`tied` 2 s** on the first enemy champion hit (a companion takes the damage only): tied to her by 8 m of wire. Going further from her than 8 m (walking, a dash, a shove, or her own Kickback away) snaps it into **`root` 0.75 s**. Her death, or the bearer leaving the field, ends it with nothing | Wind-up 0.25 s (move ×0.1), 34 m/s, 9 m, r 0.35 m, cd 9 s |
| R | Ticker | 30 HP. A mine, **thrown**; **lies 0.5 s** in plain sight, then runs 3 s at 6.5 m/s at an enemy champion within 3 m. **Blows up on touch or at the end**: r 2.2 m, 16 dmg + knockback 3 m, enemies only. Killed first, it does not | Up to 9 m, cd 10 s, 25 energy |
| X | Drumfire | **4 slugs 0.35 s apart**, each aimed anew. Three: 14 dmg + fading slow 50% over 1 s; **the last: 20 dmg + knockback 4 m**. Standing still; a stun or a shove cuts it short | 100 energy, wind-up 0.4 s, 34 m/s, 14 m, r 0.5 m |

A slam is the shared rule (stun 0.7 s, 10 dmg; [`MECHANICS.md`](../MECHANICS.md) "Knockback and the slam").

## How it plays

**The Ticker** is a second shove, set down ahead of time and then moved or set off by her guns: bullets knock it on
without waking it (a drum walks it 9 m), the Kickback kicks it 6 m at 22 m/s, awake, to go off on the first enemy in
its way, and the Longshot sets it off at once and flies on through the blast. What keeps it fair is the half second it
lies: whoever walks away at once is out of its reach when it wakes (`content.test.ts` holds that); only the Kickback
and the Longshot cut it short, and both are announced. At 6.5 m/s, a little under a walk, it catches nobody who walks:
it makes its prey keep walking until the fuse is out.

Decisions behind the numbers:

- **The reload is a status, not a hidden timer**: RELOAD over her health bar, her LMB slot struck through.
- **The Kickback is three things at once** (her shove, her escape, her reload): spent on a second drum, there is no way
  out for eight seconds; kept for the way out, the reload is hers to sit through. **The way back is a jump**, not a
  slide: a wall behind her is no trap, she goes over it, and a wall between her and the enemy after it is her cover.
- **Two cones that shove, with different jobs.** The Kickback is free, reaches 3.5 m and takes her away. The Fanfire
  costs a quarter of the bar and the drum, reaches 8.5 m and leaves her where she stands; its own cooldown keeps every
  reload from being another blast.
- **Longshot does not shove or slow.** It is damage bought with a setup (a slam, a mine about to go off, a Drumfire
  slow, the Lasso's snap), and it reaches through things: crates, wood and companions are not cover from it.
- **Drumfire's first three slugs slow, the fourth throws**: one slam at the end, not four against the same wall.
- **The mine hurts enemies only**, or it would stun her against her own wall every time she used it as a way out.
- **The Overwind is paid in rounds.** A free cleanse and sprint would be the best Q in the roster; hers is worth the
  most when the drum is worth the least (full and cold).
- **The Lasso** holds nobody still; it keeps them in her revolver's reach (9 m) or makes leaving it cost a root.
  It replaced a 1 s root: a trap would have repeated her Ticker, and a plain root was the same E as Quill Rain's. Its
  root is earned twice over: by the enemy walking out, or by her own Kickback throwing her 9 m from a tied target.

Combos the kit is built around:

- **Wall, then rifle**: enemy on top of her, wall behind them → Kickback (slam) → she is about 11 m away with a full
  drum → Longshot.
- **Two drums**: six bullets → Kickback → six more: 66 dmg in two and a half seconds, and no way out for eight.
- **The mine**: shoot it a step at a time toward the enemy; kick it 6 m into them with the Kickback; set it off beside
  them with a Longshot through it; or tie them and throw it under them.
- **The far wall**: an enemy 3 or 4 m from a wall, out of the Kickback's reach → Fanfire.
- **Cold run**: slowed or pinned with a fresh drum → Overwind: free, fast for 2.4 s, shooting again in 1.2 s. Two
  rounds left are 15 dmg or 0.8 s of speed and a cleanse, not both.
- **To the wall**: Drumfire's three slows hold the enemy in the fourth's path; a wall within 4 m behind them makes it
  a slam.

How she is beaten: come in on the seventh count with her Kickback spent; do not stand a few metres in front of a wall
while she can reach you; shoot the Ticker while it lies, or keep walking; outrange the revolver (Pyra and Lune do); a
root keeps her from recoiling, a silence from overwinding.

## Open

- **Wall, then rifle**: the slam's 0.7 s stun is shorter than the Longshot's 0.9 s wind-up. Does the combo still work?
- Do people read the pips? Is 3 dmg on the first round too little to fire, 8 on the last too much to give up?
- Is the Overwind (a cleanse and a sprint, cd 8.9 s) the strongest Q in the roster, or is the drum a real price?
- Do a 9 m revolver, bullets that do not slow and a 1.2 s reload make her reachable enough for melee kits?
- A 7 m jump over any wall on an 8 s cooldown: is she too hard to pin down?
- The Lasso against melee: a tied melee champion walks *toward* her and never snaps it. Does she miss the old 1 s
  root, or does the Kickback (which snaps it) make up for it?
- Is the Kickback too much on one button? Is a recoil away from the aim readable? Does she need two shoving cones?
- The Ticker: worth a quarter of the bar, or a mine nobody has time to play? Is 6.5 m/s too slow to threaten?
- Does the Longshot through wood make wood worthless as cover against her? Does Drumfire hold too long?

## Look

Her design is her portrait (`assets/art/portraits/tally.webp`): a brass automaton with a revolver's drum for a corset,
a winding key, a patina hat and duster, a revolver and a lever-action rifle. Animated model `assets/characters/tally.glb`
([`MODELS.md`](../MODELS.md)); the rifle is slung on her back and shouldered for the Longshot and Drumfire. Shots are
drawn as bullets (`visual.shape: "bullet"`); the Longshot's is the heavy one, its head, tracer and halo twice a
revolver bullet's. Drumfire is louder with every chamber: a larger flash at the muzzle, a
ring of light under her and a burst where each slug strikes, the last the largest. Spine effects in `assets/vfx/tally_*` and code effects in
`apps/client/src/game/render/vfx/tally/`. The Ticker has a brass dial, teal enamel housing, four hinged legs
and a winding key. Its fuse light stays dark while idle and pulses faster on the chase. The Lasso’s wire is
drawn from her hand to the bearer's waist while it holds, brightening as it nears its 8 m, and flares where it
snaps (`vfx/tally/Lasso.ts`); she
borrows other champions' sounds and has no voice lines yet. Palette: [`ART_STYLE.md`](../ART_STYLE.md) §3.
