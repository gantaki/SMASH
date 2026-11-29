# Grakk FX

Grakk's combat effects. Authored in BoneGyre (project "SMASH Grakk FX"), exported as Spine 4.2 with the runtime
bundle. One skeleton, five animations; the game plays them through `apps/client/src/game/render/SpineFx.ts`.

| File | Notes |
|---|---|
| `grakk_fx.skel` | Binary skeleton, the one the game loads |
| `grakk_fx.json` | Same data as text, for reading and diffing |
| `grakk_fx.atlas` | Region map as exported; only the page name was changed to `grakk_fx.png` |
| `grakk_fx.png` | Atlas page, 836×1671, straight (non-premultiplied) alpha |

| Animation | Manifest id | Plays on | Placement |
|---|---|---|---|
| `smash_grakk_fx_cleave_slash` | `grakk_cleave_slash` | Cleave goes off | floor, around Grakk, 1 m up; ×1.12 empowered |
| `smash_grakk_fx_cleave_hit` | `grakk_cleave_hit` | Cleave hits a target | billboard on the target, 1.25 m up; ×1.3 empowered |
| `smash_grakk_fx_bash_hit` | `grakk_bash_hit` | Shield Bash hits a target | billboard on the target, 1.25 m up |
| `smash_grakk_fx_harpoon_throw` | `grakk_axe_throw` | Axe Throw is released (drawn for the Harpoon) | floor, 0.9 m in front of Grakk, 1.15 m up |
| `smash_grakk_fx_harpoon_hit` | `grakk_axe_hit` | Axe Throw lands (drawn for the Harpoon) | billboard where it landed, 1.15 m up |

Authoring contract: 175 px = 1 m, the blow goes toward +X, every animation shows something on frame 0 and is empty
on its last frame (`docs/GAME_DESIGN.md` §6). Look: glowing gold with a white-hot core, additive; no toon fills.

## Re-exporting

In BoneGyre: Export with "Spine runtime bundle" on, Spine 4.2. Copy `bundle/*.{skel,json,atlas,png}` here under the
`grakk_fx` name and set the first line of the atlas to `grakk_fx.png`. Animation names must stay as in the table,
or change them in `apps/client/src/game/render/vfx/spineManifest.ts`.
