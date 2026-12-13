# Solara · Sun paladin

Solara is a melee support with 190 health. She can stand between a friend and a lethal blow, then win health back by hitting enemy champions. Her position relative to the disc determines who pays.

| Key | Ability | Effect |
|---|---|---|
| LMB | Sun Sweep | A 100° sweep reaches 2.8 m ahead after 0.3 s. Each enemy champion struck takes 12 damage and restores 3 health to Solara. The orb and companions never heal her. |
| RMB | Gift of Life | A blue projectile passes through enemies and heals the first ally for 14. Aim at her feet for self-healing. A full 0.8 s charge costs 10 health on release and heals 30. A miss still costs health. |
| Space | Sunrise | Leap up to 7 m. Deal 8 damage within 2.5 m on landing and recover 6 per enemy champion hit. |
| Shift + Space | Solar Wind | Spend 25 energy. The landing reaches 3.5 m, knocks enemies back 3.5 m and shields Solara and nearby allies for 16 for 2 s. Shares the base cooldown. |
| Q | I've Got You | Link to one ally in 8 m for 2 s. The link breaks beyond 11 m or if either leaves play. Self-cast grants 24 shield instead. |
| E | Solar Flare | A marker bursts after 0.65 s. Enemies in 2.5 m take 10 damage and see only 2.5 m for 1.5 s. |
| R | Second Sun | Spend 25 energy. The targetable disc stands for 7 s. When Solara is within 4 m, the disc pays her costs with its 35 health. |
| X | Second Dawn | Spend 100 energy and 30 health after a 0.65 s wind-up. Cleanse Solara and shield her for 25 for 3 s. A wave expands to 7 m in 0.6 s from the release point. It cleanses and heals other allies for 45 before the arena healing cap. Enemies take 22 damage and 4 m knockback. |

## Playing the front line

Take an angle where the sweep can catch two enemies and Gift of Life still has a clear line to the ally behind you. Landing on two champions with Sunrise and hitting both with one sweep restores up to 18 health. That covers the cost of a charged Gift with 8 to spare. Solar Wind gives the team a shield, but its knockback can push the targets out of reach for the sweep. Use the normal leap when you need to stay close.

## Payment order

After shields, a 40 damage hit on the linked ally leaves 20 on the ally. The other 20 is reduced by 40%, so Solara owes 12. With 5 health on her active disc she spends 5 from it and 7 of her own. The disc only covers her own costs and the share taken for someone else. Ordinary incoming hits still hurt her.

A sacrifice always leaves at least one health. Q redirects only the affordable part. Gift falls back to the small heal if necessary. Dawn checks affordability again on release in case the disc broke during the wind-up. All healing respects the arena's recoverable health limit.

## Model and effects

Run `blender -b -t 4 -P tools/blender/solara.py` from the root. It uses the front reference in `art-source/characters/solara` and writes the editable scene and unpacked GLB to its build directory. Copy that GLB to `assets/characters/solara.glb` and run `pnpm models:pack solara` for the client.

The body uses one material and one skinned mesh. The pauldrons, mantle and hem have their own joints. Idle, walk, run and hit accompany nine ability clips, including gather and gift for the two phases of RMB. The game supplies movement, the leap arc and ragdoll. The independent disc in `Units.ts` dims one of its eight rays per eighth of health spent.

The `spark` animation and the `solara.spark` ability ID both refer to Sun Sweep. The crescent tracks her facing until the strike, then finishes along the direction recorded at release. Gold marks the strike, the expanding wave and the point that pays a health cost. Blue marks healing and shields. The disc and the flare use their actual gameplay radii. The stronger Gift has a gold rim, and Solar Wind adds a blue shockwave to the landing.

`vfx/Solara.ts` drives the effects from simulation events and state. `vfx/solara/sunlight.ts` contains the shader passes and pools their meshes. Every pass participates in the game’s shader warm-up. Sounds use the shared game bank.
