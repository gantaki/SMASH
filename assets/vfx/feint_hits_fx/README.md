# Jana FX (her feathers)

Enhancers over Jana's code effects (`apps/client/src/game/render/vfx/feint/`, a hybrid: `docs/VFX_GUIDE.md` §10).
They add only what the code lacks: the blow's direction (cuts, lines, a shove front), a thin ring and sharp shards.
Authored in BoneGyre (project "SMASH Jana FX"), exported as Spine 4.2 with the runtime bundle. One skeleton, three
animations; the game plays them through `apps/client/src/game/render/SpineFx.ts`. Files and re-export steps are as in
`../grakk_fx/README.md`, under the `feint_hits_fx` name (atlas page 501×1751).

Palette: Jana's violet (hot `#f6f2ff`, main `#9a7cff`, deep `#4630c4`), additive, plus one dark partner in the normal
blend under Pincer's crescent. No cores: the code already draws a bright glint and flare at the same spot.

| Animation | Manifest id | Plays on | Placement |
|---|---|---|---|
| `quick_hit` | `feint_quick_hit` (Quick Feather's `vfx.hit`) | a Quick Feather lands on a body (hers or a double's) | billboard, 1.15 m up, 0.35 m back toward the thrower: a quill cut along the flight, a thin ring of about 1.5 m, speed lines on along the flight, shards |
| `pincer_hit` | `feint_pincer_hit` (Pincer's `vfx.hit`) | a Pincer lands | billboard, as above: two crossed cuts, a ring of about 2 m, two shove fronts, lines, shards |
| `pincer_fire` | `feint_pincer_fire` (Pincer's `vfx.fire`) | Pincer leaves the hand, hers and every double's that repeats it | floor, on the thrower, along the aim: a crescent at about 1 m with a dark partner, an air ring, lines, shards |
