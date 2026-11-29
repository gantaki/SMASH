# Grakk Skills FX

The effects of Grakk's other abilities and of his ultimate. Authored in BoneGyre (project "SMASH Grakk Skills FX"),
exported as Spine 4.2 with the runtime bundle. One skeleton, eight animations; the game plays them through
`apps/client/src/game/render/SpineFx.ts`. Files and re-export steps are as in `../grakk_fx/README.md`, under the
`grakk_skills_fx` name (atlas page 1060×1414).

| Animation (`smash_grakk_skills_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `leap_land` | `grakk_leap_land` | Leap lands | floor, on the ground at the landing point (radius 2.4 m) |
| `counter_stance` | `grakk_counter_stance` | Counter starts | floor, around Grakk, 1 m up |
| `counter_hit` | `grakk_counter_hit` | the stance is struck | billboard on Grakk, 1.3 m up, turned to the attacker |
| `hound_bite` | `grakk_hound_bite` | the Hound bites | billboard on its target, 0.8 m up |
| `hound_pin` | `grakk_hound_pin` | the Hound's pounce lands | billboard on its target, 1 m up |
| `whirlwind_loop` | `grakk_whirlwind_loop` | Whirlwind, for as long as it lasts | floor, around Grakk, 1 m up; a held loop that follows him (radius 3.2 m) |
| `whirlwind_tick` | `grakk_whirlwind_tick` | every Whirlwind damage tick | floor, around Grakk |
| `whirlwind_end` | `grakk_whirlwind_end` | Whirlwind stops | floor, around Grakk |

`whirlwind_loop` is a seamless 0.6 s loop (18 frames at 30 fps; the ability ticks every 0.3 s). Every other
animation is a one-shot that shows on frame 0 and is empty on its last frame.
