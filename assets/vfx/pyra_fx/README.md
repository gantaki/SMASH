# Pyra FX

The effects of Pyra's abilities. Authored in BoneGyre (project "SMASH Pyra FX"), exported as Spine 4.2 with the
runtime bundle. One skeleton, nine animations; the game plays them through
`apps/client/src/game/render/SpineFx.ts`. Files and re-export steps are as in `../grakk_fx/README.md`, under the
`pyra_fx` name (atlas page 779×1707).

Palette: flame yellow `#ffe2a0`, ember orange `#ff7a2b`, crimson `#cc2405`, wine-dark smoke `#3a0d14`; her violet
lining `#a06bff` only on Blink.

| Animation (`smash_pyra_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `cast` | `pyra_cast`, `pyra_cast_big` (×1.5) | Fire Bolt / Fireball leaves the hand | floor, 0.9 m in front of Pyra, 1.15 m up |
| `bolt_loop` | `pyra_bolt_loop` | a Fire Bolt in flight (and the Wisp's sparks, smaller) | floor, held on the projectile, turned along its flight; drawn for a core of 0.24 m |
| `bolt_hit` | `pyra_bolt_hit` | a Fire Bolt lands | billboard where it landed |
| `fireball_loop` | `pyra_fireball_loop` | a Fireball in flight (and its three shards, smaller) | floor, held on the projectile; drawn for a core of 0.44 m |
| `fireball_hit` | `pyra_fireball_hit` | a Fireball lands | billboard where it landed |
| `blink_out` | `pyra_blink_out` | Blink, where she left | floor, 1 m up |
| `blink_in` | `pyra_blink_in` | Blink, where she arrives | floor, 1 m up |
| `nova` | `pyra_nova` | Flame Shield | floor, around Pyra, 0.6 m up (radius 3.4 m) |
| `ring_burst` | `pyra_ring_burst` | Ring of Fire goes off | floor, on the ground at its centre (radius 2.6 m) |

The two loops are seamless (0.4 s and 0.6 s) and keep their middle clear: the projectile's core is a 3D mesh the
game draws there (`render/vfx/projectileCore.ts`). They are the only animations that use the flame-tongue sprite.
