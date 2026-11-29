# Battle music

Energetic rock loops, one picked at random per match (`MUSIC` in `apps/client/src/audio/manifest.ts`).
All tracks are CC0 (public domain) from OpenGameArt; no attribution required.

| Id | Source | Kind |
|---|---|---|
| `jrpg_battle` | [JRPG Epic Rock Battle Theme #1](https://opengameart.org/content/jrpg-epic-rock-battle-theme-1) (loop version) | seamless loop |
| `rocky_loop` | [rocky musicloop](https://opengameart.org/content/rocky-musicloop) | seamless loop |
| `rock_theme_3` | [Rock Theme 3](https://opengameart.org/content/rock-theme-3) (loop version) | seamless loop |
| `metal_energetic` | [Metal Song - Energetic](https://opengameart.org/content/metal-song-energetic) | song, faded end |
| `megasong` | [Megasong](https://opengameart.org/content/megasong) | song, faded end |

`node tools/sfx/import-music.mjs` rebuilds the `.ogg` files from the downloads in `art-source/sfx/music/`
(git-ignored): linear gain to -16 LUFS, Vorbis q5. Songs lose their silent lead-in and get a 2.5 s fade-out.
