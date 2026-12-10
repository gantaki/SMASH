// The arena's cursor (docs/ART_STYLE.md §7 "Cursor"): one drawn crosshair for every champion, in the interface's ink
// and bone, over the fight and its HUD. Presentation only. The pictures are drawn by tools/art/cursors.ts into
// assets/art/ui/cursors/ at CURSOR_SIZE and twice that; the browser picks by the screen's density.
//
// More than one drawing is kept while the cursor is being chosen: the game plays DEFAULT_CURSOR, and `?cursor=<id>` in
// the address tries another. Once one is chosen the rest go, and the parameter with them.

/** The drawings there are (tools/art/cursors.ts DRAWINGS; cursor.test.ts holds the two together). */
export const CURSORS = ["blades", "ring", "arrows", "compass", "brush", "point"] as const;
export type CursorId = (typeof CURSORS)[number];

export const DEFAULT_CURSOR: CursorId = "blades";

/** A cursor's side in CSS pixels; its hot spot (the point of aim) is the middle. */
export const CURSOR_SIZE = 40;

/** The cursor an address asks for (`?cursor=ring`), or the default. */
export function cursorOf(search: string): CursorId {
  const asked = new URLSearchParams(search).get("cursor");
  return (CURSORS as readonly string[]).includes(asked ?? "") ? (asked as CursorId) : DEFAULT_CURSOR;
}

export const cursorImage = (id: CursorId, scale: 1 | 2 = 1): string => `/art/ui/cursors/${id}${scale === 2 ? "@2x" : ""}.png`;

/**
 * The CSS `cursor` value of a drawing: the sharper picture on a dense screen where the browser can choose (`dense`),
 * the plain crosshair behind both if the picture does not load.
 */
export function cursorCss(id: CursorId, dense: boolean): string {
  const spot = CURSOR_SIZE / 2;
  const image = dense ? `image-set(url("${cursorImage(id)}") 1x, url("${cursorImage(id, 2)}") 2x)` : `url("${cursorImage(id)}")`;
  return `${image} ${spot} ${spot}, crosshair`;
}

/** Sets the arena's cursor for the page (`--aim-cursor`, read by `.stage` and `.hud` in styles.css). */
export function installCursor(search = location.search): void {
  const id = cursorOf(search);
  const dense = cursorCss(id, true);
  document.documentElement.style.setProperty("--aim-cursor", CSS.supports("cursor", dense) ? dense : cursorCss(id, false));
}
