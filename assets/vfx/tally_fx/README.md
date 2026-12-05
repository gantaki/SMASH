# Clementine FX

The effects of Clementine's revolver. Authored in BoneGyre (project "SMASH Clementine FX"), exported as Spine 4.2 with the
runtime bundle. One skeleton, three animations; the game plays them through
`apps/client/src/game/render/SpineFx.ts`. Files and re-export steps are as in `../grakk_fx/README.md`, under the
`tally_fx` name (atlas page 774×1134).

Palette: powder `#fff3c4` for the hot cores, brass `#d9b358` only as a flicker in a flash's body, patina `#40d9a0`
→ `#14694e` for the glow, rings and embers, a grey-green powder smoke (normal blend). Her patina keeps her shots
apart from Grakk's gold.

| Animation (`smash_tally_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `six_fire` | `tally_six_fire` | every Six-Shooter shot | floor, 0.9 m in front of Clementine, 1.15 m up; lit for about 4 frames of its 10, as she fires every 0.18 s |
| `fanfire` | `tally_fanfire` | Fanfire (EX Six-Shooter): the drum fanned out at once | floor, 0.9 m in front of Clementine, 1.15 m up; jets and tracers spread over about 30° (a full drum) and reach about 2 m |
| `six_hit` | `tally_six_hit` | a Six-Shooter or Fanfire bullet lands | billboard where it landed, 1.15 m up, 0.2 m back toward the shooter; sparks thrown back the way it came |

Kickback, Overwind and the Ticker's blast are in `../tally_skills_fx`, the rifle and the Longshot in `../tally_rifle_fx`, the Drumfire in `../tally_drumfire_fx`.
