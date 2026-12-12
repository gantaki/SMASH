# Borza — Hunter, ranged

> id `borza` · data [`packages/content/src/champions/borza.ts`](../../packages/content/src/champions/borza.ts), the
> Hound in [`packages/content/src/companions.ts`](../../packages/content/src/companions.ts) · tests
> `packages/sim/src/borza.test.ts`, `packages/sim/src/scenario.test.ts` (the pounce's run-up) · status: first draft,
> portrait and tile, line icons, no model of her own, not playtested

A huntress who runs a hunt rather than a fight: whatever she lands marks the quarry, the Hound drives it, the jaw trap
holds it and the full draw of her crossbow slams it into a wall. Split off Grakk, who kept the shield, the axe and the
legion; she took the Hound. Battlerite's Jumong is the reference for the trap and the drawn shot, Taya's ultimate for
the hounds that come from afar.

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Bolt | A crossbow bolt. The second hit in a row on one enemy within 3 s, the Hound's bites included, marks it `prey`; every hit after renews the mark | Wind-up 0.35 s (stands), 34 m/s, 11 m, 14 dmg, cd 0.4 s. Prey 3 s |
| RMB | Windlass | Held to draw: further and harder the longer. The full draw goes through enemies and shoves | Draw 0.3–1.2 s (move ×0.2), 15 dmg at 10 m up to 22 dmg at 15 m; full: through 2, knockback 2.5 m. cd 6 s |
| Shift+RMB | Net Bolt (EX) | A weighted bolt in place of the draw: a `net` that holds everything, cut by damage | 25 energy. Wind-up 0.5 s, 12 m, 8 dmg, net up to 2.5 s, cut by 20 dmg |
| Space | Bound | A leap, *Immaterial* in the air but for take-off and landing; caltrops where she took off | Up to 7 m in 0.5 s. Caltrops r 2.5 m, 3 s: 2 dmg + slow 35% every 0.5 s. cd 8 s |
| Q | Cloak Toss | A counter: the cloak held up. Struck, she runs; a blow from close also blinds its dealer | 0.8 s. Struck: `haste` 40% 1.5 s. A blow from within 4 m: `blind` 1.5 s (sight 2.5 m) to its dealer. cd 10 s |
| E | Snare | A jaw trap set at a point. Seen by everyone while it arms; then only her side sees it, and an enemy up close | Up to 8 m, wind-up 0.25 s, arms 0.6 s, lies 20 s, r 1 m, seen from 2.5 m; two at most. 6 dmg + `root` 1.3 s + `prey` 3 s. cd 9 s |
| R | Hound | Companion, 35 HP, 6.5 m/s. Sprints to the point and pounces on the nearest enemy: the longer its run, the harder; a short `fear`. R again within 5 s: it breaks off and runs to the new point (her whistle). Then fights | 25 energy, up to 12 m. Pounce: 6 dmg + 1 a metre run, up to 16; `fear` 0.8 s; then 5 dmg/s for 4 s. cd 11 s |
| X | Pack | Three hounds run in from the arena wall behind the cursor, back toward her, ±25° apart. X again within 2 s: those still running turn toward the cursor | 100 energy, wind-up 0.4 s, 9 m/s. 10 dmg + 1 a metre run, up to 24; `prey` 3 s and `lure` 1 s (toward her). One runner a target |

`prey`: every hit on its bearer, from anybody, deals 15% more. `net`: nothing can be done under it, as under a stun; it
ends when its time is up or when the damage taken under it reaches its amount.

## How it plays

- **The mark is the hunt.** Two in a row on one target (no more than 3 s apart), the Snare or the Pack put `prey` on
  it: her side's damage on it counts 15% more. Every hit after renews it, so a hunt kept up keeps the mark on; three
  seconds without a hit and it falls off. The Hound's bites count toward the run, so the Hound on a target keeps the
  mark on while she repositions.
- **The Windlass is the choice between now and later.** A tap (0.3 s at the least) is a 15-damage poke at 10 m, still more than a Bolt; the full 1.2 s draw is 22,
  reaches 15 m, goes through two bodies and shoves 2.5 m: into a wall, a slam. It is her one shove and the reason she
  wants the quarry near a wall.
- **The Snare is earned control.** It holds 1.3 s, longer than a free root may (the control budget's rule 1), because
  the enemy walks onto it, after seeing where it was set: it is visible while it arms and lies still afterwards. Two at
  once let her close a lane or cover her own escape; Bound's caltrops and the Hound's fear drive the quarry onto them.
- **The Hound is sent, then steered.** Sent from afar it hits hardest (up to 16); its fear makes the target run from
  her for 0.8 s, which buys her distance or turns it toward a trap. R again within 5 s sends it elsewhere without a
  second cooldown: after a runner that changed course, or onto a second target.
- **Cloak Toss punishes the diver.** Whatever strikes the cloak, she runs at 40% more speed for 1.5 s; only a blow
  from within 4 m is answered too: the melee champion that reached her is half-blind meanwhile. A shot from afar is
  stopped and runs her off, nothing more.
- **The Pack comes from behind the enemy.** Aimed past the quarry, the hounds run in from the wall at its back toward
  her: whoever they reach is marked and walked toward her for a second, into her Windlass. The second press turns them
  if the quarry dodged.
- **Against her**: stay out of 11 m and the bolts do not reach; break line of sight for 3 s and the mark falls off; watch where a
  trap was set; kill the Hound (35 HP, +20 energy for the killer); stand off the walls when she draws.

## Look

Portrait and tile: `assets/art/portraits/borza.webp`, `assets/art/tiles/borza.webp` (sources and prompts in
`art-source/characters/borza/`): a royal huntress in a spruce-green hunting coat with cream frogging, a russet fox-fur
cap, a soot stripe across her eyes, an antler horn, a folded net and an iron trap at her belt, a bone whistle. The
crossbow is not in the portrait (the owner's call). Her palette: dark spruce green, russet fox-red, cream white,
blackened silver, antler-ivory and bone. The Hound is `assets/characters/hound.glb`, recoloured to her palette; the
Pack's runners are drawn as it, running. In the fight: a jaw trap on the floor (`Fx.ts`), the `net` as cords over the
body and the `prey` ring at the feet (`render/statusLooks.ts`), her cloak's counter shell in fox orange with threads.

Owed: her 3D model (no model of her own: the placeholder), her ability icons (line icons for now), her own sounds
(she borrows others'), her voice, and effects for the bolts, the draw, the net and the caltrops.

## Open

- The Snare's 1.3 s root is an exception to the free-control rule (`content.test.ts`); whether a hidden trap reads
  fairly in play is the question to playtest.
- The runners and the Hound are stopped by obstacles (a runner is a projectile): a Pack aimed across a pillar loses a
  hound.
- The fear runs from her, not from the Hound (a fear is its champion's): sent from behind the target, the Hound drives
  it away from her.
- Whether 15% is felt, and whether `prey` from three sources at once is too easy to keep up.
