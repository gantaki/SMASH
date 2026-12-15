# Solara · Sun paladin

Solara is a melee support with 190 health. She can stand between a friend and a lethal blow, then win health back by hitting enemy champions. Her position relative to the disc determines who pays.

| Key | Ability | Effect |
|---|---|---|
| LMB | Sun Sweep | A 100° sweep reaches 2.8 m ahead after 0.3 s. Each enemy champion struck takes 12 damage and restores 3 health to Solara. The orb and companions never heal her. |
| RMB | Solar Bloom | Target a circle up to 9 m away. After 0.25 s heal herself and allies within 2.5 m for 12. Hold for 0.8 s to spend 10 health on release and heal for 24 within 3.5 m. Excess healing grants up to 8 shield for 2 s. Cooldown 5 s. |
| Space | Sunrise | Leap up to 7 m. Deal 8 damage within 2.5 m on landing and recover 6 per enemy champion hit. |
| Shift + Space | Solar Wind | Spend 25 energy. The landing reaches 3.5 m, knocks enemies back 3.5 m and shields Solara and nearby allies for 16 for 2 s. Shares the base cooldown. |
| Q | I've Got You | Link to one ally in 8 m for 2.5 s. The link breaks beyond 11 m or if either leaves play. Self-cast grants 24 shield for 2 s instead. |
| E | Solar Flare | A 0.25 s cast places a marker that bursts 0.5 s later. Enemies in 2.5 m take 10 damage and see only 2.5 m for 1.5 s. |
| R | Second Sun | Spend 25 energy. The targetable disc stands for 7 s. When Solara is within 4 m, the disc pays her costs with its 35 health. |
| X | Second Dawn | Spend 100 energy and 30 health after a 0.75 s wind-up. Cleanse Solara and shield her for 25 for 3 s. A wave expands to 7 m in 0.4 s from the release point. It cleanses and heals other allies for 35 before the arena healing cap. Enemies take 24 damage and 5 m knockback over 0.3 s. |

## Playing the front line

Place Solar Bloom between Solara and a wounded ally to heal both. A quick cast is free. The charged bloom spends health even on a miss. Landing on two champions with Sunrise and hitting both with one sweep restores up to 18 health. That covers the cost of a charged Bloom with 8 to spare. Solar Wind gives the team a shield, but its knockback can push the targets out of reach for the sweep. Use the normal leap when you need to stay close.

## Payment order

After shields, a 40 damage hit on the linked ally leaves 20 on the ally. Solara takes the full remaining 20. With 5 health on her active disc she spends 5 from it and 15 of her own. The disc only covers her own costs and the share taken for someone else. Ordinary incoming hits still hurt her.

A sacrifice always leaves at least one health. Q redirects only the affordable part. Solar Bloom falls back to the small heal if necessary. Dawn checks affordability again on release in case the disc broke during the wind-up. All healing respects the arena's recoverable health limit.

## Model and effects

Run `blender -b -t 4 -P tools/blender/solara.py` from the root. It uses the front reference in `art-source/characters/solara` and writes the editable scene and unpacked GLB to its build directory. Copy that GLB to `assets/characters/solara.glb` and run `pnpm models:pack solara` for the client.

The body uses one material and one skinned mesh. The pauldrons, mantle and hem have their own joints. Idle, walk, run and hit accompany nine ability clips, including gather and gift for the two phases of RMB. The game supplies movement, the leap arc and ragdoll. The independent disc in `Units.ts` dims one of its eight rays per eighth of health spent.

The `spark` animation and the `solara.spark` ability ID both refer to Sun Sweep. The crescent tracks her facing until the strike, then finishes along the direction recorded at release. Gold marks the strike, the expanding wave and the point that pays a health cost. Blue marks healing and shields. The disc and the flare use their actual gameplay radii. Solar Bloom opens eight blue petals. A gold ring marks the charged bloom. Solar Wind adds a blue shockwave to the landing.

`vfx/Solara.ts` drives the effects from simulation events and state. `vfx/solara/sunlight.ts` contains the shader passes and pools their meshes. Every pass participates in the game’s shader warm-up. The `sunburst` take adds an overhead gather to Second Dawn. The Solar Bloom gather follows the full charge time. A low double beat marks health paid by Solara, a metallic tick marks the disc paying, and a rising fifth marks healing. A split cost plays both at their respective positions.
