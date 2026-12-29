# Solara · Sun paladin

Solara is a melee support with 190 health and a sun hammer. She dashes through a friend to heal them both, comes back through the enemy and brings the charged hammer down. Her position relative to the disc determines who pays, and the disc is a friend to dash through as well. Her model for the dash and the hammer is Battlerite's Ulric (Intervene, Hammer of Justice).

| Key | Ability | Effect |
|---|---|---|
| LMB | Sun Sweep | A sun hammer swung over 100°, 2.8 m ahead, after 0.3 s. Each enemy struck takes 12 damage, the orb too. Charged by Sunrise (POWER, kept until the next swing, a miss spends it): brought down in both hands after 0.5 s, 22 damage and `stun` 0.5 s. |
| RMB | Solar Bloom | Target a circle up to 9 m away. After 0.25 s heal herself and allies within 2.5 m for 11. Hold for 0.8 s to spend 10 health on release and heal for 22 within 3.5 m. Excess healing grants up to 7 shield for 2 s. Two charges, one back every 6 s. |
| Shift + RMB, F | Comet | Spend 25 energy and a charge of Solar Bloom. After 0.35 s the hammer flies to the cursor (up to 10 m, 30 m/s) through everyone for 12 damage and lies there for 2 s, then flies back to wherever she is (24 m/s, through walls): 14 damage and a 3 m knockback toward her. Meanwhile she has no Sun Sweep and no second Comet. A dash through the lying hammer takes it up and counts as a friend passed. |
| Space | Sunrise | Dash 3–7 m in 0.35 s through everyone, *Immaterial* but for its first and last 0.05 s. An enemy passed takes 10 damage (the orb and an enemy's R too). An ally passed heals 8, and so does she, once a dash. Passing an ally, her standing disc or her hammer lying where she threw it (Comet) resets the cooldown, once in 4 s off the same one. Passing anybody charges the hammer. Cooldown 7 s. |
| Shift + Space | Sunfall | Spend 50 energy. After 0.2 s leap up to 9 m, *Airborne* for 0.6 s, and land with 20 damage within 3 m and a 3 m knockback away from the landing. A thrown hammer is back in her hand as she takes off. Shares Sunrise's cooldown. |
| Q | I've Got You | Link to one ally in 8 m for 2.5 s. The link breaks beyond 11 m or if either leaves play. Self-cast grants 18 shield for 2 s instead. |
| E | Solar Flare | A 0.25 s cast places a marker that bursts 0.5 s later. Enemies in 2.5 m take 10 damage and see only 2.5 m for 1.5 s. |
| R | Second Sun | Spend 25 energy. The targetable disc stands for 7 s. When Solara is within 4 m, the disc pays her costs with its 35 health. |
| X | Second Dawn | Spend 100 energy and 30 health after a 0.75 s wind-up. Cleanse Solara and shield her for 23 for 3 s. A wave expands to 7 m in 0.4 s from the release point. It cleanses and heals other allies for 32 before the arena healing cap. Enemies take 30 damage and 5 m knockback over 0.3 s. |

## Playing the front line

Place Solar Bloom between Solara and a wounded ally to heal both. A quick cast is free. The charged bloom spends health even on a miss.

**The turn**: disc down between her and the enemy, Sunrise through the disc and the enemy (8 health back, 10 damage, the dash ready again), the charged hammer from behind them, and the second dash out, or through a friend. In a fight with a friend beside her the friend is the disc. The charged hammer is seen by everybody: it burns in her hand from the dash to the swing, and its 0.5 s wind-up can be walked out of, so it lands on an enemy who has just spent their way out, or is thrown to her by the hammer on its way back. Two charges of Bloom are for the moment two friends are low, or for a free small one on herself and a paid one on them.

**The hammer out of her hand** is borrowed from Dota's Dawnbreaker (Celestial Hammer): reach against a shooter, paid for with two seconds without a strike. Thrown *past* the enemy it brings them to her on the way back; walking while it lies there turns the line it will come along. Or it is a friend she has put on the field herself: throw it, dash through it, and the dash is ready again with the hammer armed. Sunfall is the other way in, for half the bar, when the disc and the friends are elsewhere.

**Against her**: without a friend or the disc on her way the dash is a plain 7 s one. While the hammer lies there she cannot strike: go at her, or stand off the line between it and her, which lights up 0.6 s before it comes. Break the disc (35 health), and step out of the raised hammer's 2.8 m.

## Payment order

After shields, a 40 damage hit on the linked ally leaves 20 on the ally. Solara takes the full remaining 20. With 5 health on her active disc she spends 5 from it and 15 of her own. The disc only covers her own costs and the share taken for someone else. Ordinary incoming hits still hurt her.

A sacrifice always leaves at least one health. Q redirects only the affordable part. Solar Bloom falls back to the small heal if necessary. Dawn checks affordability again on release in case the disc broke during the wind-up. All healing respects the arena's recoverable health limit.

## Model and effects

See [the build instructions](../../art-source/characters/solara/README.md) for the Tripo import, clip authoring and web export.

The body and mantle share one rig. Five chains of four bones animate the mantle. The clips contain baked motion and the client adds spring drag during changes of speed and direction. Five locomotion loops and a hit reaction accompany thirteen ability clips, including gather and gift for the two phases of RMB. The strikes, the throw, the leap and the dash (`swingR`, `swingL`, `smite`, `hurl`, `coil`, `sunfall`, `surge`) are keyed by hand on the built rig (`tools/blender/solara_clips.py`, run by `key_clips.py`). The game supplies movement and ragdoll. The independent disc in `Units.ts` dims one of its eight rays per eighth of health spent.

The `solara.spark` ability ID is Sun Sweep's. Her rig carries no weapon: the sun hammer forms out of light in her right fist when she swings (`vfx/solara/hammer.ts`, laid on the bones of her hand through `FxCtx.fist`), stays a second after and goes when she needs open hands. Its head draws a ribbon behind it. It is a model of its own, ivory, gold and blue as her armour, drawn first (`art-source/props/solara_hammer/`) and built straight off that sheet by `tools/blender/sun_hammer.py`. One swing goes from her right to her left and the next comes back, and the crescent of the arc it struck opens from the side it came from. Charged, it stays in her hand, larger, its edges burning gold, until it is swung. Thrown, it is the same hammer, larger still, spinning flat; it lies in a ring that closes as its two seconds run out. The dash opens a pair of wings behind her; a friend passed is blessed in blue, the disc flares, and a blue dial closes on her when the dash comes back. Gold marks the strike, the expanding wave and the point that pays a health cost. Blue marks healing and shields. The disc and the flare use their actual gameplay radii. Solar Bloom opens eight blue petals. A gold ring marks the charged bloom. Sunfall takes off on the same wings, held wide, and lights the floor out to the reach of its blow. The hammer's way back to her lights up 0.6 s before it comes.

`vfx/Solara.ts` drives the effects from simulation events and state. `vfx/solara/sunlight.ts` contains the shader passes and pools their meshes. Every pass participates in the game’s shader warm-up. The `sunburst` take adds an overhead gather to Second Dawn. The Solar Bloom gather follows the full charge time. A low double beat marks health paid by Solara, a metallic tick marks the disc paying, and a rising fifth marks healing. A split cost plays both at their respective positions.
