// Draws the arena's cursor (docs/ART_STYLE.md §7 "Cursor") and its variants, and writes what the game loads:
//   node tools/art/cursors.ts
// (Chromium through Playwright, as the browser tests: PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH names another one.)
// The drawings are code, not a paint file: each is an SVG on a 64-unit canvas with the point of aim in its middle, in
// the interface's ink (the outline), bone (the fill) and one accent. The light comes from the upper left on every one,
// as on the menu's inked plates: the lit half bone, the other shaded. Written to art-source/ui/cursors/<id>.svg (the
// source) and, drawn by Chromium, to assets/art/ui/cursors/<id>.png and <id>@2x.png (CURSOR_SIZE px and twice that;
// apps/client/src/game/cursor.ts). The ids are that file's CURSORS: cursor.test.ts holds the two together.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const ROOT = join(import.meta.dirname, "../..");
/** The cursor's side in CSS pixels; its hot spot is the middle. The game's CURSOR_SIZE. */
const SIZE = 40;

const INK = "#0b0705";
const BONE = "#fff4e2";
const SHADE = "#dcc39c";
const GOLD = "#ffc93c";
const FIRE = "#ff7a2b";

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">${body}</svg>\n`;
const dot = (r: number, fill: string, w = 2.2) => `<circle cx="32" cy="32" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${w}"/>`;
const at = (angle: number, inner: string) => `<g transform="rotate(${angle} 32 32)">${inner}</g>`;
const QUARTERS = [0, 90, 180, 270];

/** A shape with a spine down its middle (x = 32), pointing up, on all four sides: shaded, the lit half over it. */
const faceted = (outline: string, leftHalf: string, rightHalf: string, w = 3) =>
  QUARTERS.map((a) => {
    // After the turn the lit side must still be the upper left: the left half up and to the right, the right half otherwise.
    const lit = a === 0 || a === 90 ? leftHalf : rightHalf;
    return at(a, `<path d="${outline}" fill="${SHADE}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/><path d="${lit}" fill="${BONE}"/>`);
  }).join("");

const ticks = (from: number, to: number, colour: string, w: number) => QUARTERS.map((a) => at(a, `<path d="M32 ${from} V${to}" stroke="${colour}" stroke-width="${w}" stroke-linecap="round"/>`)).join("");

/** The brush's four strokes: thin toward the point, cut ragged where the brush left the page; no two alike. */
const BRUSH = [
  "M32 25.5 C29.4 21 26.4 14.6 27 8.4 L30 4.6 L32 7.2 L36.8 3.4 C38.4 10.6 35.8 19.4 32 25.5 Z",
  "M32 25.5 C29 20.6 26.8 14 27.6 7.6 L30.8 5.2 L32.6 7.8 L36.4 2.8 C38 10 35.4 19.8 32 25.5 Z",
  "M32 25.5 C29.6 21.2 26 15 26.8 9 L29.6 4 L32.2 6.8 L36.6 4.2 C38.6 11.2 36 19 32 25.5 Z",
  "M32 25.5 C29.2 20.8 26.6 14.2 27.2 8 L30.4 5 L31.8 7.6 L37 3 C38.2 10.2 35.6 19.6 32 25.5 Z",
];

export const DRAWINGS: Record<string, string> = {
  // Four daggers pointing in, the middle left open for what is aimed at.
  blades: svg(faceted("M32 25 L37.8 12.5 L32 3.5 L26.2 12.5 Z", "M32 25 L26.2 12.5 L32 3.5 Z", "M32 25 L37.8 12.5 L32 3.5 Z") + dot(2.7, GOLD)),
  // A sight: a ring, four notches, a point.
  ring: svg(
    ticks(4, 14.5, INK, 7.6) +
      `<circle cx="32" cy="32" r="15" fill="none" stroke="${INK}" stroke-width="7.6"/><circle cx="32" cy="32" r="15" fill="none" stroke="${BONE}" stroke-width="3.2"/>` +
      ticks(4, 14.5, BONE, 3.2) +
      dot(2.5, FIRE),
  ),
  // Four broadheads flying in at the point.
  arrows: svg(faceted("M32 21.5 L41.5 8 L32 12.8 L22.5 8 Z", "M32 21.5 L22.5 8 L32 12.8 Z", "M32 21.5 L41.5 8 L32 12.8 Z", 3.1) + dot(2.7, FIRE)),
  // A wind rose: long points on the axes, short gold ones between.
  compass: svg(
    [45, 135, 225, 315].map((a) => at(a, `<path d="M32 13 L35.4 23.5 L32 26.5 L28.6 23.5 Z" fill="${GOLD}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>`)).join("") +
      faceted("M32 2.5 L36.4 23.5 L32 27.5 L27.6 23.5 Z", "M32 2.5 L27.6 23.5 L32 27.5 Z", "M32 2.5 L36.4 23.5 L32 27.5 Z", 2.8) +
      dot(2, BONE, 2),
  ),
  // Four strokes of a loaded brush (the logo's hand).
  brush: svg(BRUSH.map((d, i) => at(i * 90, `<path d="${d}" fill="${BONE}" stroke="${INK}" stroke-width="2.9" stroke-linejoin="round"/>`)).join("") + dot(2.8, FIRE)),
  // The smallest that still reads: a gold point and four short marks.
  point: svg(ticks(12, 19.5, INK, 7.2) + ticks(12, 19.5, BONE, 3) + dot(3.2, GOLD, 2.4)),
};

if (import.meta.main) {
  const sources = join(ROOT, "art-source/ui/cursors");
  const served = join(ROOT, "assets/art/ui/cursors");
  mkdirSync(sources, { recursive: true });
  mkdirSync(served, { recursive: true });
  // As playwright.config.mjs: a machine whose Chromium is not the one this Playwright downloads names its own.
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  for (const [id, drawing] of Object.entries(DRAWINGS)) {
    writeFileSync(join(sources, `${id}.svg`), drawing);
    for (const scale of [1, 2]) {
      const page = await (await browser.newContext({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: scale })).newPage();
      await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(drawing).toString("base64")}" width="${SIZE}" height="${SIZE}" style="display:block"></body>`);
      await page.screenshot({ path: join(served, scale === 1 ? `${id}.png` : `${id}@2x.png`), omitBackground: true });
      await page.context().close();
    }
    console.log(id);
  }
  await browser.close();
}
