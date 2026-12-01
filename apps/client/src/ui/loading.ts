// What the loading screen waits for, and for how long. Pure: the component (LoadingScreen.tsx) does the fetching.

import { MENU_MUSIC, MUSIC } from "../audio/manifest.ts";
import { ABILITY_ART, LOGO, MODE_ART, PORTRAITS, TILES } from "./art.ts";

/** Shown at least this long, so that on a fast line it reads as a title card and not as a flash. Seconds. */
export const LOADING_MIN_S = 2;
/** Never longer than this: whatever is still loading then goes on loading behind the menu. Seconds. */
export const LOADING_MAX_S = 5;
/** The fade from the loading screen to the menu; matches `loading-out` in styles.css. Seconds. */
export const LOADING_FADE_S = 0.45;

/** The faces of the interface: the title face, the label face and the text face in the weights the menu uses. */
export const LOADING_FONTS: readonly string[] = ['400 1em "Knewave"', '400 1em "Russo One"', "400 1em Rubik", "600 1em Rubik"];

/**
 * The images and the track the main menu shows first: the logo, the mode icons, every champion's tile, the first
 * champion's portrait, the ability icons (small) and the menu's music. The other portraits and the 3D models are
 * larger and load behind the menu.
 */
export function loadingAssets(firstChampion: string): { images: string[]; audio: string[] } {
  const images = new Set<string>([LOGO, ...Object.values(MODE_ART), ...Object.values(TILES), ...Object.values(ABILITY_ART)]);
  const portrait = PORTRAITS[firstChampion];
  if (portrait) images.add(portrait);
  const music = MUSIC[MENU_MUSIC];
  return { images: [...images], audio: music ? [music.file] : [] };
}

/** Whether the loading screen may go: everything is in and the minimum is up, or the maximum is up anyway. */
export function loadingDone(elapsedS: number, loaded: number, total: number): boolean {
  if (elapsedS >= LOADING_MAX_S) return true;
  return loaded >= total && elapsedS >= LOADING_MIN_S;
}

/**
 * The bar's fill, 0..1: what has loaded, but never ahead of the time it may show (a bar that is full while the screen
 * waits out its minimum looks stuck), and full once the screen goes.
 */
export function loadingProgress(elapsedS: number, loaded: number, total: number): number {
  if (loadingDone(elapsedS, loaded, total)) return 1;
  const share = total > 0 ? loaded / total : 1;
  return Math.min(share, elapsedS / LOADING_MIN_S, 0.97);
}
