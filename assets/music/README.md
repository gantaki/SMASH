# Music

Each match picks one battle track at random. The main menu has its own track (see `MUSIC` and `MENU_MUSIC` in
`apps/client/src/audio/manifest.ts`). All tracks were made by gantaki with Suno.

| Id | Source | Kind |
|---|---|---|
| `breakneck_reel` | Breakneck Reel (`Fiddle Runs.mp3`) | song, faded end |
| `riot_in_the_rafters` | Riot in the Rafters (`Fiddle Runs (1).mp3`) | song, faded end |
| `last_dance_at_dawn` | Last Dance at Dawn (`Fiddle Runs (2).mp3`) | song, faded end |
| `main_theme_battle` | made for SMASH (Suno), a battle track | song, faded end |
| `natural_and_coherent` | made for SMASH (Suno), a battle track ("Natural and Coherent") | song, faded end |
| `half_time_pulse` | made for SMASH (Suno), a battle track ("Half-Time Pulse", `Half-Time_Pulse.mp3`) | song, faded end |
| `main_menu` | made for SMASH (Suno), the main menu's track (the short cut, `main_menu_short.mp3`) | song, 2 s fade-in, faded end |

`node tools/sfx/import-music.mjs` rebuilds the `.ogg` files from the downloads in `art-source/sfx/music/`
(git-ignored): linear gain to -16 LUFS, Vorbis q5. Songs lose their silent lead-in and get a 2.5 s fade-out.
