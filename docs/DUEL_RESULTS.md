# Duel results

Normal bots on Stone Arena and Forge. Each of the 171 distinct pairings played once on each side on both arenas, for 684 matches per version. Each champion played 72 matches, 36 on each arena. No mirrors or unfinished matches. The baseline is `0cd7bfd8`. The comparison ends at `e75e7cd9`, before the next changes to Pyra and Borza.

The same arenas, seeds and starting sides were used for every comparison. For roster indices i < j in `playableChampions`, the Stone Arena seed was 1000 + 131i + 17j. Forge added 15838. Both sides used the same seed. Reproduce with `runBotMatch` in `packages/sim/src/headless.ts`. The second and third passes replayed all 204 and 140 matches affected by their kit changes. The current results use the latest run for each pair. Earlier results were retained only where neither kit changed. The first pass changed wall slams, Hystrix and Phalena. The second changed Borza, Gochu and Atrax. The third changed Gochu and Atrax again.

## Overall and by arena

Each cell with an arrow shows the baseline and the current result. Arena columns give match wins out of 36. The opponent column counts distinct opponents beaten at least once out of 18. Round time is fighting time in seconds. Overtime is the share of rounds reaching sudden death.

| Champion | Wins / 72 | Stone | Forge | Opponents | Rounds won | Round time | Overtime |
|---|---:|---:|---:|---:|---:|---:|---:|
| Pyra | 56 → 62 | 29 → 31 | 27 → 31 | 17 → 18 | 71% → 75% | 29.1 → 28.7 | 34% → 34% |
| Borza | 66 → 60 | 32 → 28 | 34 → 32 | 17 → 18 | 80% → 71% | 32.4 → 35.2 | 50% → 58% |
| Senba | 49 → 53 | 25 → 24 | 24 → 29 | 16 → 17 | 61% → 64% | 43.8 → 43.1 | 79% → 79% |
| Rosmar | 47 → 53 | 26 → 27 | 21 → 26 | 15 → 17 | 62% → 66% | 26.7 → 26.6 | 25% → 25% |
| Jana | 45 → 49 | 22 → 25 | 23 → 24 | 15 → 16 | 59% → 63% | 36.4 → 35.7 | 59% → 58% |
| Chanchu | 49 → 48 | 25 → 25 | 24 → 23 | 16 → 15 | 62% → 63% | 42.1 → 40.2 | 75% → 72% |
| Hystrix | 68 → 45 | 33 → 22 | 35 → 23 | 18 → 16 | 83% → 58% | 19.0 → 21.1 | 5% → 9% |
| Krom | 48 → 44 | 26 → 22 | 22 → 22 | 17 → 16 | 61% → 58% | 35.8 → 35.1 | 59% → 57% |
| Phalena | 33 → 44 | 17 → 24 | 16 → 20 | 13 → 14 | 48% → 60% | 68.2 → 64.2 | 95% → 95% |
| Tala | 34 → 36 | 18 → 20 | 16 → 16 | 13 → 12 | 48% → 50% | 37.5 → 37.6 | 62% → 64% |
| Lune | 39 → 35 | 16 → 17 | 23 → 18 | 15 → 14 | 53% → 50% | 35.1 → 34.7 | 54% → 54% |
| Trill | 32 → 32 | 14 → 14 | 18 → 18 | 12 → 11 | 43% → 46% | 39.9 → 38.9 | 70% → 68% |
| Tenebra | 32 → 27 | 15 → 14 | 17 → 13 | 14 → 14 | 48% → 43% | 37.5 → 37.8 | 59% → 61% |
| Ferro | 31 → 27 | 16 → 16 | 15 → 11 | 11 → 11 | 45% → 40% | 37.9 → 37.2 | 66% → 64% |
| Solara | 17 → 18 | 8 → 10 | 9 → 8 | 6 → 7 | 31% → 30% | 34.4 → 34.1 | 49% → 51% |
| Gochu | 7 → 17 | 3 → 10 | 4 → 7 | 2 → 6 | 13% → 30% | 21.2 → 23.1 | 12% → 15% |
| Grakk | 15 → 15 | 7 → 5 | 8 → 10 | 5 → 7 | 30% → 29% | 26.1 → 25.4 | 25% → 22% |
| Zari | 12 → 11 | 7 → 6 | 5 → 5 | 9 → 7 | 29% → 26% | 35.3 → 35.4 | 60% → 58% |
| Atrax | 4 → 8 | 3 → 2 | 1 → 6 | 2 → 6 | 11% → 23% | 24.9 → 24.2 | 19% → 17% |

## Pyra's damage before the follow-up

Replaying Pyra's 72 matches at `e75e7cd9` reproduced all winners and round scores. The table sums
damage events credited to Pyra against opposing champions after mitigation. It excludes damage
absorbed by shields, damage to pets and damage to objects. Killing blows include overkill.
A burn can come from several sources and a bolt can extend it. Count each tick once under Burn.

| Source | Damage share |
|---|---:|
| Fire Bolt, direct | 46.94% |
| Fireball, direct including shards | 20.07% |
| Burn, all sources | 17.65% |
| Wisp, direct | 6.08% |
| Meteor | 4.04% |
| Other direct damage | 2.94% |
| Slams | 2.28% |

Meteor has the largest single hit at 45. The bots rely on repeated bolts and rarely split a
Fireball. These shares describe those matches. A player who sets up a Wisp near a target can
land multiple shards and change the mix.

## Focused check of Phalena against Hystrix

The following series includes the four normal matches from the main table. Both difficulties used the
same ten seeds with sides reversed. Start at 1774 and add 15838 per seed, cycling through `classic`,
`forge`, `quay` and `frost`. Only the original four matches per pair contribute to the roster table.

| Phalena | Matches won before | Matches won now | Rounds won before | Rounds won now |
|---|---:|---:|---:|---:|
| Normal | 0/20 | 1/20 | 4/64 | 20/78 |
| Hard | 0/20 | 2/20 | 2/62 | 24/80 |

Both levels still favor Hystrix. Check whether Phalena players can save Flit to leave the firing arc,
avoid spending their shots on Bristle, and convert sleep into a waking shot before the zone closes.
Phalena already wins frequently against other champions. A blanket healing increase risks extending
those rounds further.

## Individual matchups

One cell gives the wins of the row over the column out of four matches. The baseline had 109 sweeps. The final run had 100. Four games cannot establish a hard counter. Use sweeps to select human playtests.

### Current

| Champion | Pyr | Bor | Sen | Ros | Jan | Cha | Hys | Kro | Pha | Tal | Lun | Tri | Ten | Fer | Sol | Goc | Gra | Zar | Atr |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Pyra | — | 3 | 2 | 4 | 2 | 2 | 2 | 4 | 4 | 4 | 4 | 4 | 3 | 4 | 4 | 4 | 4 | 4 | 4 |
| Borza | 1 | — | 1 | 2 | 4 | 4 | 2 | 2 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| Senba | 2 | 3 | — | 0 | 1 | 4 | 1 | 1 | 2 | 4 | 4 | 4 | 3 | 4 | 4 | 4 | 4 | 4 | 4 |
| Rosmar | 0 | 2 | 4 | — | 4 | 1 | 2 | 2 | 4 | 3 | 2 | 1 | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| Jana | 2 | 0 | 3 | 0 | — | 2 | 2 | 3 | 3 | 4 | 1 | 4 | 3 | 3 | 4 | 4 | 4 | 3 | 4 |
| Chanchu | 2 | 0 | 0 | 3 | 2 | — | 2 | 4 | 0 | 4 | 2 | 2 | 3 | 4 | 4 | 4 | 4 | 4 | 4 |
| Hystrix | 2 | 2 | 3 | 2 | 2 | 2 | — | 0 | 4 | 4 | 3 | 4 | 3 | 4 | 1 | 1 | 0 | 4 | 4 |
| Krom | 0 | 2 | 3 | 2 | 1 | 0 | 4 | — | 3 | 2 | 1 | 2 | 2 | 3 | 3 | 4 | 4 | 4 | 4 |
| Phalena | 0 | 0 | 2 | 0 | 1 | 4 | 0 | 1 | — | 3 | 1 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| Tala | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 2 | 1 | — | 4 | 2 | 4 | 3 | 4 | 4 | 4 | 4 | 3 |
| Lune | 0 | 0 | 0 | 2 | 3 | 2 | 1 | 3 | 3 | 0 | — | 3 | 1 | 3 | 4 | 1 | 3 | 3 | 3 |
| Trill | 0 | 0 | 0 | 3 | 0 | 2 | 0 | 2 | 0 | 2 | 1 | — | 3 | 3 | 4 | 4 | 4 | 0 | 4 |
| Tenebra | 1 | 0 | 1 | 0 | 1 | 1 | 1 | 2 | 0 | 0 | 3 | 1 | — | 1 | 3 | 4 | 2 | 2 | 4 |
| Ferro | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 1 | 1 | 1 | 3 | — | 4 | 4 | 4 | 4 | 3 |
| Solara | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 1 | 0 | 0 | 0 | 0 | 1 | 0 | — | 3 | 3 | 4 | 3 |
| Gochu | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 1 | — | 3 | 3 | 4 |
| Grakk | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 1 | 0 | 2 | 0 | 1 | 1 | — | 3 | 3 |
| Zari | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 4 | 2 | 0 | 0 | 1 | 1 | — | 1 |
| Atrax | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 | 1 | 3 | — |

### Baseline

| Champion | Pyr | Bor | Sen | Ros | Jan | Cha | Hys | Kro | Pha | Tal | Lun | Tri | Ten | Fer | Sol | Goc | Gra | Zar | Atr |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Pyra | — | 0 | 2 | 4 | 2 | 3 | 1 | 3 | 4 | 4 | 3 | 3 | 3 | 4 | 4 | 4 | 4 | 4 | 4 |
| Borza | 4 | — | 4 | 4 | 4 | 4 | 0 | 2 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| Senba | 2 | 0 | — | 2 | 1 | 3 | 1 | 0 | 2 | 4 | 3 | 4 | 4 | 4 | 4 | 4 | 4 | 3 | 4 |
| Rosmar | 0 | 0 | 2 | — | 3 | 1 | 0 | 2 | 3 | 3 | 4 | 2 | 3 | 4 | 4 | 4 | 4 | 4 | 4 |
| Jana | 2 | 0 | 3 | 1 | — | 2 | 0 | 3 | 3 | 3 | 0 | 4 | 3 | 2 | 4 | 4 | 4 | 3 | 4 |
| Chanchu | 1 | 0 | 1 | 3 | 2 | — | 0 | 4 | 3 | 4 | 2 | 2 | 3 | 4 | 4 | 4 | 4 | 4 | 4 |
| Hystrix | 3 | 4 | 3 | 4 | 4 | 4 | — | 2 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| Krom | 1 | 2 | 4 | 2 | 1 | 0 | 2 | — | 4 | 3 | 3 | 2 | 2 | 2 | 4 | 4 | 4 | 4 | 4 |
| Phalena | 0 | 0 | 2 | 1 | 1 | 1 | 0 | 0 | — | 0 | 1 | 4 | 1 | 4 | 3 | 4 | 4 | 3 | 4 |
| Tala | 0 | 0 | 0 | 1 | 1 | 0 | 0 | 1 | 4 | — | 1 | 2 | 4 | 1 | 4 | 4 | 4 | 3 | 4 |
| Lune | 1 | 0 | 1 | 0 | 4 | 2 | 0 | 1 | 3 | 3 | — | 4 | 1 | 3 | 4 | 4 | 1 | 3 | 4 |
| Trill | 1 | 0 | 0 | 2 | 0 | 2 | 0 | 2 | 0 | 2 | 0 | — | 3 | 3 | 4 | 4 | 4 | 1 | 4 |
| Tenebra | 1 | 0 | 0 | 1 | 1 | 1 | 0 | 2 | 3 | 0 | 3 | 1 | — | 2 | 3 | 4 | 4 | 2 | 4 |
| Ferro | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 2 | 0 | 3 | 1 | 1 | 2 | — | 4 | 4 | 4 | 4 | 4 |
| Solara | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | — | 4 | 3 | 4 | 4 |
| Gochu | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — | 0 | 4 | 3 |
| Grakk | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 1 | 4 | — | 3 | 4 |
| Zari | 0 | 0 | 1 | 0 | 1 | 0 | 0 | 0 | 1 | 1 | 1 | 3 | 2 | 0 | 0 | 0 | 1 | — | 1 |
| Atrax | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 3 | — |
