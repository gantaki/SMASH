# Pyra Meteor FX

Two additions to Pyra's Meteor. Authored in BoneGyre (project "SMASH Pyra Meteor FX"), exported as Spine 4.2 with
the runtime bundle. Files and re-export steps are as in `../grakk_fx/README.md`, under the `pyra_meteor_fx` name
(atlas page 516×1930). The rock, its trail, the fireball and the debris stay code (`render/vfx/Meteor.ts`), and so
does the team-coloured area marker: these are drawn over them.

| Animation (`smash_pyra_meteor_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `meteor_warn` | `pyra_meteor_warn` | the area is marked (`groundSpawn`), for the whole fall | floor, on the ground at the impact point (radius 3.6 m) |
| `meteor_sparks` | `pyra_meteor_sparks` | the impact (`groundBurst`) | floor, 0.4 m up |

`meteor_warn` is 1.2 s long, the ability's delay; the game stretches it to the delay if that number changes. It
grows to its brightest on its last frames, where the impact takes over.
