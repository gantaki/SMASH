# Jana Skills FX (her tricks)

Enhancers over Jana's code effects for her tricks (`apps/client/src/game/render/vfx/feint/`, a hybrid:
`docs/VFX_GUIDE.md` §10). Authored in BoneGyre (project "SMASH Jana Skills FX"), exported as Spine 4.2 with the
runtime bundle. One skeleton, five animations; Lure's hit is played by the view, the rest by her module through
`FxCtx.spine`, each over the code effect and to whoever sees that. Files and re-export steps are as in
`../grakk_fx/README.md`, under the `feint_skills_fx` name (atlas page 738×1751).

Palette: violet as in `../feint_hits_fx/README.md`; Lure in its magenta (hot `#fff0fd`, main `#f76cff`, deep
`#9c2cc9`). The cracks and the hook have a dark partner in the normal blend under them, so they read over the code's
white glints on a pale floor. Nothing in them tells a double from her: each is symmetric, or follows the shot only.

| Animation (`smash_jana_skills_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `lure_hit` | `feint_lure_hit` (Lure's `vfx.hit`) | Lure lands | billboard, 1.15 m up, 0.35 m back toward the thrower: a magenta hook drawn back toward her, lines pulling the same way, a ring, glints |
| `switch_flash` | `feint_switch_flash` (Switch's `vfx.fire`; Hall's `vfx.hit`) | both ends of a Switch (her own team only); every figure as her hall goes up | billboard, 1.05 m up: a slit of mirror light, a thin ring, lines rising |
| `double_summon` | `feint_double_summon` (Double's `vfx.fire`) | the Double steps out: at it and at her | billboard, 1.05 m up: the slit splitting in two that slide apart, a ring of about 2.4 m, shards rising |
| `double_pop` | `feint_double_pop` (Double's `vfx.end`) | every double, image and copy of hers that pops or goes; she, popping in a Fake Out | billboard, 1.15 m up: glass cracking out from a point (about 1.1 m), a thin ring, shards falling |
| `hall_enter` | `feint_hall_enter` (Hall's `vfx.fire`) | the hall goes up | floor, on its centre: a thin ring landing on the 5 m circle, an inner echo, lines out from the middle, glints round the ring |
