// Imports CC0 sounds from Kenney packs into assets/sfx/, with the same post-processing as the rest of the set:
// leading silence cut at -42 dB, mean level about -17 dB with the peak capped at -1 dB, 3 ms fade-in, mono MP3.
//
// Usage: node tools/sfx/import-kenney.mjs
// Expects the packs unzipped under art-source/sfx/kenney/extracted/<pack>/ (zips from kenney.nl, git-ignored).
// Each id gets variants: <id>.mp3, <id>_2.mp3, ... ; keep the count in apps/client/src/audio/manifest.ts in sync.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(ROOT, "art-source/sfx/kenney/extracted");
const OUT = join(ROOT, "assets/sfx");

const MEAN_DB = -17;
const PEAK_DB = -1;

/** id → [pack-relative files]. Order matters: the first one is <id>.mp3. */
const range = (pack, stem, n = 5) =>
  Array.from({ length: n }, (_, i) => `${pack}/Audio/${stem}_${String(i).padStart(3, "0")}.ogg`);

const MAP = {
  hurt: range("kenney_impact-sounds", "impactPunch_medium"),
  heavy_hit: range("kenney_impact-sounds", "impactPunch_heavy"),
  shield_block: range("kenney_impact-sounds", "impactMetal_medium"),
  ui_click: range("kenney_interface-sounds", "click", 5).map((f) => f.replace(/_(\d{3})/, (_, d) => `_${String(Number(d) + 1).padStart(3, "0")}`)),
};

function volume(file, pre) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", `${pre},volumedetect`, "-f", "null", "-"], {
    encoding: "utf8",
  });
  const mean = Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1]);
  const max = Number(/max_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1]);
  if (!Number.isFinite(mean) || !Number.isFinite(max)) throw new Error(`could not measure ${file}`);
  return { mean, max };
}

for (const [id, list] of Object.entries(MAP)) {
  list.forEach((rel, i) => {
    const src = join(SRC, rel);
    if (!existsSync(src)) throw new Error(`missing ${src}`);
    const trim = "aformat=channel_layouts=mono,silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse";
    const { mean, max } = volume(src, trim);
    const gain = Math.min(MEAN_DB - mean, PEAK_DB - max);
    const name = i === 0 ? `${id}.mp3` : `${id}_${i + 1}.mp3`;
    spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-af", `${trim},volume=${gain.toFixed(2)}dB,afade=t=in:d=0.003`, "-ac", "1", "-ar", "44100", "-b:a", "96k", join(OUT, name)], { stdio: "inherit" });
    console.log(`${name.padEnd(20)} <- ${rel}  (gain ${gain.toFixed(1)} dB)`);
  });
}
