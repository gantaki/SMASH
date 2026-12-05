# Clementine Skills FX

The effects of Clementine's skills. Authored in BoneGyre (project "SMASH Clementine Skills FX"), exported as Spine 4.2 with the
runtime bundle. One skeleton, three animations; the game plays them through
`apps/client/src/game/render/SpineFx.ts`. Files and re-export steps are as in `../grakk_fx/README.md`, under the
`tally_skills_fx` name (atlas page 774×1586).

Palette as in `../tally_fx/README.md`: powder-hot cores, a brass flicker, patina glow, rings and embers, grey-green
and dark verdigris smoke (normal blend).

| Animation (`smash_tally_skills_fx_…`) | Manifest id | Plays on | Placement |
|---|---|---|---|
| `kickback` | `tally_kickback` | Kickback goes off (`abilityFire` of the recoil) | floor, origin on Clementine, 1.15 m up, the blast along her aim: a muzzle flash 0.9 m out, jets and sparks in the cone, a thin front of about 70° that runs out to about 3.4 m (the cone is 3.5 m) |
| `overwind` | `tally_overwind` | Overwind (`buff`) | floor, around Clementine, 1 m up: arcs unwinding around her, a release ring of about 2 m, sparks flung out |
| `ticker_blast` | `tally_ticker_blast` (the Ticker's `vfx.command`) | the Ticker goes off (`companionBlast`) | floor, on the mine, 0.4 m up: a ring of about 4.5 m across for the 2.2 m blast, sparks out to it, dark smoke |

The game still draws on its own what these do not: Kickback's cone on the ground (a telegraph), and the springs and
cogs a Ticker throws up (they fall under gravity, which a floor effect may not use).
