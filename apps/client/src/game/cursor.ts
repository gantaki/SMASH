// The arena's cursor (docs/ART_STYLE.md §7 "Cursor"): one drawn crosshair for every champion, four blades pointing in
// at the point of aim, in the interface's ink and bone, over the fight and its HUD. It is the only sight: nothing is
// drawn on the floor under it. Presentation only. The picture is drawn by tools/art/cursors.ts into
// assets/art/ui/cursors/ at CURSOR_SIZE and twice that; the browser picks by the screen's density.

import { asset } from "../asset.ts";

/** The cursor's side in CSS pixels; its hot spot (the point of aim) is the middle. */
export const CURSOR_SIZE = 56;

export const cursorImage = (scale: 1 | 2 = 1): string => asset(`/art/ui/cursors/aim${scale === 2 ? "@2x" : ""}.png`);

/**
 * The CSS `cursor` value: the sharper picture on a dense screen where the browser can choose (`dense`), the plain
 * crosshair behind both. The plain one is also what a browser shows within half the cursor of the window's edge: one
 * this large may not hang over the edge.
 */
export function cursorCss(dense: boolean): string {
  const spot = CURSOR_SIZE / 2;
  const image = dense ? `image-set(url("${cursorImage()}") 1x, url("${cursorImage(2)}") 2x)` : `url("${cursorImage()}")`;
  return `${image} ${spot} ${spot}, crosshair`;
}

/** Sets the arena's cursor for the page (`--aim-cursor`, read by `.stage` and `.hud` in styles.css). */
export function installCursor(): void {
  const dense = cursorCss(true);
  document.documentElement.style.setProperty("--aim-cursor", CSS.supports("cursor", dense) ? dense : cursorCss(false));
}
