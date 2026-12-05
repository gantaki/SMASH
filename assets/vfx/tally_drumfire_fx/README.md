# Clementine Drumfire FX

The effects of Clementine's ultimate, Drumfire: four heavy slugs 0.35 s apart, the last of which throws. Authored in
BoneGyre (project "SMASH Clementine Drumfire FX"), exported as Spine 4.2 with the runtime bundle. One skeleton, four
animations; the game plays them through `apps/client/src/game/render/SpineFx.ts`. Files and re-export steps are as in
`../grakk_fx/README.md`, under the `tally_drumfire_fx` name (atlas page 774×1134).

Palette: brass `#d9b358` is the main colour here (the ability's own), powder `#fff3c4` for the hot cores, patina
`#40d9a0` → `#14694e` as the cool end, grey-green and dark verdigris smoke (normal blend). The wind-up's glint is the
rifle's, in `../tally_rifle_fx`.

| Animation (`smash_tally_drumfire_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `drumfire_fire` | `tally_drumfire_fire` | every slug leaving the rifle (`abilityFire`, then `burstShot`) | floor, 1.1 m in front of Clementine, 1.15 m up: a flash, a 2.8 m jet, side jets, sparks, a spent casing flipped out to the side |
| `drumfire_loop` | `tally_drumfire_loop` | a slug in flight | floor, held on the slug, along its flight; drawn for its 0.075 m head, over the tracer the game draws |
| `drumfire_hit` | `tally_drumfire_hit` | slugs one to three landing | billboard where it landed, 1.15 m up, 0.2 m back toward the shooter |
| `drumfire_last_hit` | `tally_drumfire_last_hit` (`vfx.lastHit`) | the fourth slug landing, the one that throws | billboard as above: a bigger flash, a streak the way the target is thrown, two rings, sparks all round, dark smoke |
