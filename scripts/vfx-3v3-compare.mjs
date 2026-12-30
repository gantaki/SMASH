// Build a self-contained, frame-accurate review page from two vfx-3v3 captures.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [, , before, after, out] = process.argv;
if (!before || !after || !out) throw Error("Pass before and after directories and the destination HTML path");
const dirs = [before, after];
const traces = dirs.map(dir => JSON.parse(readFileSync(join(dir, "trace.json"), "utf8")));
const [a, b] = traces;
assert.equal(a.bloom, b.bloom, "Bloom settings differ");
for (const { frames, log } of traces) {
  assert.equal(log.length, 270);
  assert.equal(frames.length, 135);
  frames.forEach(({ tick }, i) => assert.equal(tick, i * 2));
  for (const { events } of log) {
    for (const event of events) {
      if (event.t === "projectileEnd") delete event.shielded;
      if (event.t === "damage") delete event.impactId;
    }
  }
}
for (let i = 0; i < a.log.length; i++) assert.deepEqual(a.log[i], b.log[i], "Simulation differs at tick " + i);
const work = mkdtempSync(join(tmpdir(), "smash-vfx-"));
try {
  const pairs = a.frames.map(() => []);
  for (const [side, dir] of dirs.entries()) {
    // Keep the camera fixed. Crop the same empty perimeter from every image.
    execFileSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", join(dir, "%03d.jpg"),
      "-vf", "crop=720:400:120:70", "-c:v", "libwebp", "-quality", "86", "-compression_level", "3",
      "-frames:v", String(pairs.length), "-start_number", "0", join(work, side + "-%03d.webp")]);
    pairs.forEach((pair, i) => {
      const path = join(work, side + "-" + String(i).padStart(3, "0") + ".webp");
      pair.push("data:image/webp;base64," + readFileSync(path).toString("base64"));
    });
  }
  const template = readFileSync(new URL("./vfx-3v3.html", import.meta.url), "utf8");
  const peaks = traces.map(t => Math.max(...t.frames.map(f => f.particles)));
  const html = template.replace("{{PEAKS}}", peaks.join(" → ")).replace("{{BLOOM}}", a.bloom ? "вкл." : "выкл.")
    .replace("{{BEFORE}}", pairs[83][0]).replace("{{AFTER}}", pairs[83][1]).replace("{{PAIRS}}", JSON.stringify(pairs));
  writeFileSync(out, html);
  console.log(out, pairs.length, "matching frames, peak particles", peaks);
} finally {
  rmSync(work, { recursive: true, force: true });
}
