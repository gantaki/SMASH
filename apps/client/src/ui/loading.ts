// What the loading screen waits for, and for how long. Pure: the component (LoadingScreen.tsx) does the fetching.

import { arena, rules } from "@smash/content";
import { ABILITY_ART, LOADING_ART, LOGO, MODE_ART, PORTRAITS, TILES } from "./art.ts";

/** Shown at least this long, so that on a fast line it reads as a title card and not as a flash. Seconds. */
export const LOADING_MIN_S = 2;
/**
 * Never longer than this: whatever is still loading then goes on loading behind the menu. Long enough for the
 * menu assets and the featured champion on an ordinary connection. Seconds.
 */
export const LOADING_MAX_S = 15;
/** The fade from the loading screen to the menu; matches `loading-out` in styles.css. Seconds. */
export const LOADING_FADE_S = 0.45;

/** The faces of the interface: the title face, the label face and the text face in the weights the menu uses. */
export const LOADING_FONTS: readonly string[] = ['400 1em "Knewave"', '400 1em "Russo One"', "400 1em Rubik", "600 1em Rubik"];

/**
 * How much each kind of thing counts towards the bar: an image or a face is small, the menu's track and the sounds a
 * few times more, the featured champion's model (megabytes) the most.
 */
export const LOADING_WEIGHT = { image: 1, font: 1, music: 8, sounds: 8, models: 25 } as const;

/**
 * The images the main menu shows first: the logo, the mode icons, every champion's tile, the first champion's
 * portrait and the ability icons (small). The other portraits load behind the menu. The menu's track, the sounds and
 * the featured model are loaded by the screen too (LoadingScreen.tsx), the track first of all.
 */
export function loadingAssets(firstChampion: string): { images: string[] } {
  const images = new Set<string>([LOGO, ...Object.values(LOADING_ART), ...Object.values(MODE_ART), ...Object.values(TILES), ...Object.values(ABILITY_ART)]);
  const portrait = PORTRAITS[firstChampion];
  if (portrait) images.add(portrait);
  return { images: [...images] };
}

/** Whether the loading screen may go: everything is in and the minimum is up, or the maximum is up anyway. */
export function loadingDone(elapsedS: number, loaded: number, total: number): boolean {
  if (elapsedS >= LOADING_MAX_S) return true;
  return loaded >= total && elapsedS >= LOADING_MIN_S;
}

/**
 * Whether the screen must wait for a click or a key before it goes: browsers hold sound back until the player has
 * done something on the page, and the menu's music is to be playing when the menu shows. Not when the browser lets
 * the page play sound already, nor when the player has turned the music off (the sound switch leaves the music be).
 */
export function loadingNeedsGesture(audible: boolean, musicOn: boolean): boolean {
  return !audible && musicOn;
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

/**
 * One line under the loading screen, picked at random: a rule of the arena worth knowing before the first fight, in
 * the markup of the ability descriptions (packages/content/src/rich.ts). The numbers come from the rules.
 */
export function loadingTips(): string[] {
  const e = rules.energy;
  return [
    `Tip: knock a foe into stone and they are [stun] for {${rules.slam.stun} s} and take {${rules.slam.damage} damage}.`,
    `Tip: wood gives. A foe knocked into it is not stunned, only [slow], and takes {${rules.bump.damage} damage}.`,
    "Tip: every attack shows its wind-up on the ground. Step out of it.",
    `Tip: stand on the stone dais alone and your team charges {${e.center.perSecond} energy} a second.`,
    `Tip: hold Shift with a button that has an EX mark to play its EX version for {${e.exCost} energy}.`,
    "Tip: press C to cancel a wind-up. Its cooldown is not spent.",
    "Tip: behind a concrete wall the enemy loses sight of you.",
    "Tip: wood breaks, stone does not. Crates can be pushed and thrown at the enemy.",
    `Tip: break the orb in the middle for {${arena.orb.reward.heal} health} and {${arena.orb.reward.energy} energy}.`,
    "Tip: E is control: it holds, moves or shuts down your foe.",
  ];
}
