# Clementine Rifle FX

The effects of Clementine's rifle: the glint through a wind-up and the Longshot. Authored in BoneGyre (project "SMASH Clementine
Rifle FX"), exported as Spine 4.2 with the runtime bundle. One skeleton, four animations; the game plays them through
`apps/client/src/game/render/SpineFx.ts`. Files and re-export steps are as in `../grakk_fx/README.md`, under the
`tally_rifle_fx` name (atlas page 1032×876).

Palette: patina `#40d9a0` → `#14694e` is the main colour here (the Longshot's own), a near-white mint for the hot
cores, grey-green smoke (normal blend). The Drumfire's shots are in `../tally_drumfire_fx`.

| Animation (`smash_tally_rifle_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `rifle_aim` (loop) | `tally_rifle_aim` (`vfx.cast` of the Longshot and the Drumfire) | held for as long as the wind-up lasts | floor, on the muzzle 1.1 m in front of Clementine, 1.15 m up, along the aim; grows from ×0.6 to ×1.3 as the wind-up fills |
| `longshot_fire` | `tally_longshot_fire` | the Longshot leaves the rifle | floor, on the muzzle: a flash, a long jet, side jets, sparks, smoke (no ring: on the light floor a ring burns to a hard white disc) |
| `longshot_loop` (loop) | `tally_longshot_loop` | the Longshot in flight | floor, held on the bullet, along its flight; drawn for its 0.07 m head, over the 2.6 m tracer the game draws |
| `longshot_hit` | `tally_longshot_hit` | the Longshot lands; at ×0.7 where it goes through a target | billboard, 1.15 m up, 0.2 m back toward the shooter; a streak goes on through, the way the shot flies |
