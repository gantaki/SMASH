# Music

Energetic rock tracks, one picked at random per match, and the main menu's own track (`MUSIC` and `MENU_MUSIC` in
`apps/client/src/audio/manifest.ts`). Three battle tracks are CC0 (public domain) from OpenGameArt; no attribution
required. The menu track and the battle tracks `main_theme_battle` and `natural_and_coherent` were made for SMASH by the project's author (Suno).

| Id | Source | Kind |
|---|---|---|
| `rock_theme_3` | [Rock Theme 3](https://opengameart.org/content/rock-theme-3) (loop version) | seamless loop |
| `metal_energetic` | [Metal Song - Energetic](https://opengameart.org/content/metal-song-energetic) | song, faded end |
| `megasong` | [Megasong](https://opengameart.org/content/megasong) | song, faded end |
| `main_theme_battle` | made for SMASH (Suno), a battle track | song, faded end |
| `natural_and_coherent` | made for SMASH (Suno), a battle track ("Natural and Coherent") | song, faded end |
| `main_menu` | made for SMASH (Suno), the main menu's track (the short cut, `main_menu_short.mp3`) | song, 2 s fade-in, faded end |

`node tools/sfx/import-music.mjs` rebuilds the `.ogg` files from the downloads in `art-source/sfx/music/`
(git-ignored): linear gain to -16 LUFS, Vorbis q5. Songs lose their silent lead-in and get a 2.5 s fade-out.
