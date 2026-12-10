// Draws the arena's cursor (docs/ART_STYLE.md §7 "Cursor") and writes what the game loads:
//   node tools/art/cursors.ts
// (Chromium through Playwright, as the browser tests: PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH names another one.)
// The drawing is code, not a paint file: an SVG whose unit is one CSS pixel of the cursor, the point of aim in its
// middle, in the interface's ink (the outline) and bone (the fill). The light comes from the upper left, as on the
// menu's inked plates: the lit half of a blade bone, the other shaded. Written to art-source/ui/cursors/aim.svg (the
// source) and, drawn by Chromium, to assets/art/ui/cursors/aim.png and aim@2x.png (CURSOR_SIZE px and twice that;
// apps/client/src/game/cursor.ts, held to this file by cursor.test.ts).

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const ROOT = join(import.meta.dirname, "../..");
/** The cursor's side in CSS pixels; its hot spot is the middle. The game's CURSOR_SIZE. */
const SIZE = 56;
const MID = SIZE / 2;

const INK = "#0b0705";
const BONE = "#fff4e2";
const SHADE = "#dcc39c";

/** The ink round a blade. */
const OUTLINE = 2.6;
/** A blade pointing down at the middle, by its distance from it: where its point is, where it is widest, its far end. */
const POINT = 5.5;
const WAIST = 17.2;
const BACK = 25.5;
const HALF_WIDTH = 5.4;

const blade = (side: -1 | 0 | 1) => {
  const left = `L${MID - HALF_WIDTH} ${MID - WAIST} `;
  const right = `L${MID + HALF_WIDTH} ${MID - WAIST} `;
  const point = `M${MID} ${MID - POINT} `;
  const back = `L${MID} ${MID - BACK} `;
  return side === 0 ? `${point}${right}${back}${left}Z` : `${point}${side < 0 ? left : right}${back}Z`;
};

/** Four daggers pointing in at the point of aim, with nothing in the middle: what is aimed at is seen between them. */
export const DRAWING =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">` +
  [0, 90, 180, 270]
    .map((angle) => {
      // After the turn the lit side must still be the upper left: the left half up and to the right, the right half otherwise.
      const lit = blade(angle === 0 || angle === 90 ? -1 : 1);
      return `<g transform="rotate(${angle} ${MID} ${MID})"><path d="${blade(0)}" fill="${SHADE}" stroke="${INK}" stroke-width="${OUTLINE}" stroke-linejoin="round"/><path d="${lit}" fill="${BONE}"/></g>`;
    })
    .join("") +
  `</svg>\n`;

if (import.meta.main) {
  const sources = join(ROOT, "art-source/ui/cursors");
  const served = join(ROOT, "assets/art/ui/cursors");
  mkdirSync(sources, { recursive: true });
  mkdirSync(served, { recursive: true });
  writeFileSync(join(sources, "aim.svg"), DRAWING);
  // As playwright.config.mjs: a machine whose Chromium is not the one this Playwright downloads names its own.
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  for (const scale of [1, 2]) {
    const page = await (await browser.newContext({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: scale })).newPage();
    await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(DRAWING).toString("base64")}" width="${SIZE}" height="${SIZE}" style="display:block"></body>`);
    await page.screenshot({ path: join(served, scale === 1 ? "aim.png" : "aim@2x.png"), omitBackground: true });
    await page.context().close();
  }
  await browser.close();
}
