// Converts downloaded music (the battle tracks and the menu track) into assets/music/<id>.ogg: loudness matched (linear gain to -16 LUFS),
// leading silence cut, and for full songs (not made as loops) a fade at the end so the restart is soft.
//
// Usage: node tools/sfx/import-music.mjs
// Sources live in art-source/sfx/music/ (git-ignored). Register new ids in apps/client/src/audio/manifest.ts (MUSIC).

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(ROOT, "art-source/sfx/music");
const OUT = join(ROOT, "assets/music");
const TARGET_LUFS = -16;
/** Fade at the end of full songs, seconds. */
const SONG_FADE = 2.5;

/** id → source file, whether it was authored as a seamless loop, and a fade-in at its start (seconds), if any. */
const TRACKS = {
  breakneck_reel: { file: "Fiddle Runs.mp3", title: "Breakneck Reel", loop: false },
  riot_in_the_rafters: { file: "Fiddle Runs (1).mp3", title: "Riot in the Rafters", loop: false },
  last_dance_at_dawn: { file: "Fiddle Runs (2).mp3", title: "Last Dance at Dawn", loop: false },
  main_theme_battle: { file: "main_theme_battle.mp3", loop: false },
  natural_and_coherent: { file: "natural_and_coherent.mp3", loop: false },
  half_time_pulse: { file: "half_time_pulse.mp3", title: "Half-Time Pulse", loop: false },
  // The main menu's own track (made for SMASH with Suno, the short cut), not one of the battle tracks. It fades in
  // over its first seconds, so every time it comes round it rises out of the end's fade.
  main_menu: { file: "main_menu_short.mp3", loop: false, fadeIn: 2 },
};

const ffmpeg = (args) => spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8" });

function measure(file, pre) {
  const r = ffmpeg(["-i", file, "-vn", "-af", `${pre}ebur128`, "-f", "null", "-"]);
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS\s*\n\s*Threshold/.exec(r.stderr)?.[1]);
  const dur = Number(/time=(\d+):(\d+):([\d.]+)/.exec(r.stderr)?.slice(1).reduce((s, v, i) => s + Number(v) * [3600, 60, 1][i], 0));
  if (!Number.isFinite(lufs) || !(dur > 0)) throw new Error(`could not measure ${file}`);
  return { lufs, dur };
}

mkdirSync(OUT, { recursive: true });
for (const [id, t] of Object.entries(TRACKS)) {
  const src = join(SRC, t.file);
  if (!existsSync(src)) {
    console.warn(`skip ${id}: missing ${t.file}`);
    continue;
  }
  // Loops keep their exact length; songs lose their silent lead-in.
  const pre = t.loop ? "" : "silenceremove=start_periods=1:start_threshold=-50dB,";
  const { lufs, dur } = measure(src, pre);
  const gain = TARGET_LUFS - lufs;
  const fade = (t.fadeIn ? `,afade=t=in:st=0:d=${t.fadeIn}` : "") + (t.loop ? "" : `,afade=t=out:st=${(dur - SONG_FADE).toFixed(2)}:d=${SONG_FADE}`);
  const r = ffmpeg(["-y", "-loglevel", "error", "-i", src, "-vn", "-af", `${pre}volume=${gain.toFixed(2)}dB,alimiter=limit=0.9:level=false${fade}`, "-ac", "2", "-ar", "44100", "-c:a", "libvorbis", "-q:a", "5", ...(t.title ? ["-metadata", `title=${t.title}`] : []), join(OUT, `${id}.ogg`)]);
  if (r.status !== 0) throw new Error(`${id}: ${r.stderr}`);
  console.log(`${id.padEnd(16)} ${dur.toFixed(1)} s  ${lufs.toFixed(1)} LUFS -> ${TARGET_LUFS} (${gain.toFixed(1)} dB)${t.loop ? "  loop" : "  song"}`);
}
