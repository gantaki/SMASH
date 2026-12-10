// Makes the small copies of the champions' portraits, the ones the loading screen before a fight shows
// (assets/art/README.md "Post-processing"):
//   pnpm portraits:small              every portrait that is new or was redrawn
//   pnpm portraits:small pyra hush    these champions'
//   pnpm portraits:small --force      all of them again
// It scales assets/art/portraits/<id>.webp down to assets/art/portraits-small/<id>.webp with ffmpeg (which must be
// installed) and records what each copy was made from (made-from.json: the portrait's SHA-256).
// apps/client/src/ui/art.test.ts compares each portrait with that record and fails on a copy that is missing or made
// from an older drawing.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ART = join(import.meta.dirname, "../../assets/art");
const FROM = join(ART, "portraits");
const TO = join(ART, "portraits-small");
const RECORD = join(TO, "made-from.json");
/** The copy's size in pixels: the line-up's frame is at most 200 CSS px wide, drawn at up to two device pixels each. */
const SIZE = { width: 400, height: 600 } as const;
/** WebP quality of the copy: an inked cutout with alpha keeps its line at this, at about a fifth of the portrait. */
const QUALITY = 82;

const args = process.argv.slice(2);
const force = args.includes("--force");
const asked = args.filter((a) => !a.startsWith("--"));
const all = readdirSync(FROM)
  .filter((f) => f.endsWith(".webp"))
  .map((f) => f.slice(0, -".webp".length))
  .sort();
const unknown = asked.filter((id) => !all.includes(id));
if (unknown.length) {
  console.error(`No portrait for ${unknown.join(", ")}: one of ${all.join(", ")}.`);
  process.exit(1);
}

let record: Record<string, string> = {};
try {
  record = JSON.parse(readFileSync(RECORD, "utf8")) as Record<string, string>;
} catch {
  // A first record.
}
mkdirSync(TO, { recursive: true });

const wanted = asked.length ? asked : all;
let made = 0;
for (const id of wanted) {
  const hash = createHash("sha256").update(readFileSync(join(FROM, `${id}.webp`))).digest("hex");
  if (!force && record[id] === hash && existsSync(join(TO, `${id}.webp`))) continue;
  execFileSync("ffmpeg", [
    ...["-v", "error", "-y", "-i", join(FROM, `${id}.webp`)],
    ...["-vf", `scale=${SIZE.width}:${SIZE.height}:flags=lanczos`, "-c:v", "libwebp", "-quality", String(QUALITY)],
    join(TO, `${id}.webp`),
  ]);
  record[id] = hash;
  made++;
  console.log(`  ${id}`);
}
// A portrait taken away takes its copy and its record with it.
let gone = 0;
for (const f of readdirSync(TO)) {
  if (!f.endsWith(".webp") || all.includes(f.slice(0, -".webp".length))) continue;
  rmSync(join(TO, f));
  gone++;
}
for (const id of Object.keys(record)) if (!all.includes(id)) delete record[id];
writeFileSync(RECORD, `${JSON.stringify(Object.fromEntries(Object.entries(record).sort()), null, 2)}\n`);
console.log(`${made} small portrait${made === 1 ? "" : "s"} made, ${wanted.length - made} up to date${gone ? `, ${gone} removed` : ""}.`);
