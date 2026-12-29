// What the loading screen waits for, and for how long. Pure: the component (LoadingScreen.tsx) does the fetching.

import { arena, rules, surfaces } from "@smash/content";
import { t } from "../i18n/t.ts";
import { ABILITY_ART, LOADING_ART, LOGO, MODE_ART, PORTRAITS, PORTRAITS_SMALL, TILES } from "./art.ts";

/** Shown at least this long, so that on a fast line it reads as a title card and not as a flash. Seconds. */
export const LOADING_MIN_S = 2;
/**
 * Never longer than this: whatever is still loading then goes on loading behind the menu. Long enough for the
 * menu assets, the featured champion and the warm-up of every arena on an ordinary connection and GPU. Seconds.
 */
export const LOADING_MAX_S = 15;
/** The fade from the loading screen to the menu; matches `loading-out` in styles.css. Seconds. */
export const LOADING_FADE_S = 0.45;

/**
 * The faces of the interface: the title face, the label face and the text face in the weights the menu uses, each with
 * the letters to load it for. The title's Cyrillic face holds nothing else, so it is asked for with a Cyrillic letter,
 * and only for a page in Russian.
 */
export function loadingFonts(cyrillic: boolean): readonly (readonly [font: string, text: string])[] {
  const faces: (readonly [string, string])[] = [['400 1em "Knewave"', "A"], ['400 1em "Russo One"', "A"], ["400 1em Rubik", "A"], ["600 1em Rubik", "A"]];
  if (cyrillic) faces.push(['400 1em "Title Cyrillic"', "Б"]);
  return faces;
}

/**
 * How much each kind of thing counts towards the bar: an image or a face is small, the menu's track and the sounds a
 * few times more, the featured champion's model (megabytes) and the warm-up of the arenas (every arena built, its
 * models in, its shaders compiled: render/arenaWarmup.ts) the most.
 */
export const LOADING_WEIGHT = { image: 1, font: 1, music: 8, sounds: 8, models: 25, arenas: 40 } as const;

/**
 * The images the main menu shows first: the logo, the mode icons, every champion's tile, the first champion's
 * portrait and the ability icons (small); and every champion's small portrait, which the loading screen before a
 * fight shows (any champion can stand in a line-up, and its screen must not wait for a face). The other portraits
 * load behind the menu, one after another (`menuPortraits`, App.tsx). The menu's track, the sounds and the featured
 * model are loaded by the screen too (LoadingScreen.tsx), the track first of all.
 */
export function loadingAssets(firstChampion: string): { images: string[] } {
  const images = new Set<string>([
    LOGO,
    ...Object.values(LOADING_ART),
    ...Object.values(MODE_ART),
    ...Object.values(TILES),
    ...Object.values(ABILITY_ART),
    ...Object.values(PORTRAITS_SMALL),
  ]);
  const portrait = PORTRAITS[firstChampion];
  if (portrait) images.add(portrait);
  return { images: [...images] };
}

/**
 * The portraits the menu has not shown yet, in the order they are fetched behind it: the champion on screen is in
 * already (`loadingAssets`), the rest follow in the roster's order, so that a pick shows its portrait at once and the
 * end of a match has the one that was played.
 */
export function menuPortraits(shown: string, roster: readonly string[]): string[] {
  return roster.filter((id) => id !== shown).flatMap((id) => PORTRAITS[id] ?? []);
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
  // A value of the markup that holds a {{placeholder}} reads "{{{stun}} s}": the inner pair is filled first.
  return [
    t("Tip: knock a foe into stone and they are [stun] for {{{stun}} s} and take {{{damage}} damage}.", { stun: rules.slam.stun, damage: rules.slam.damage }),
    t("Tip: wood gives. A foe knocked into it is not stunned, only [slow], and takes {{{damage}} damage}.", { damage: rules.bump.damage }),
    t("Tip: every attack shows its wind-up on the ground. Step out of it."),
    t("Tip: hold the stone dais alone and each of you on it charges {{{rate}} energy} a second.", { rate: e.center.perSecond }),
    t("Tip: press F or hold Shift with the marked ability to cast its EX for {{{cost}} energy}. A few cost {{{dear}}}.", { cost: e.exCost, dear: e.dearExCost }),
    t("Tip: press up to {{{time}} s} early. A blue key means the ability is queued.", { time: rules.pressGrace }),
    t("Tip: Q or Space can interrupt your own attack wind-up. An ultimate locks them out for {{{time}} s}.", { time: rules.ultimateCommit }),
    t("Tip: press C to cancel a wind-up. Its cooldown is not spent."),
    t("Tip: behind a concrete wall the enemy loses sight of you."),
    t("Tip: wood breaks, stone does not. Crates can be pushed and thrown at the enemy."),
    t("Tip: break the orb in the middle for {{{heal}} health} and {{{energy}} energy}.", { heal: arena.orb.reward.heal, energy: arena.orb.reward.energy }),
    t("Tip: E is control: it holds, moves or shuts down your foe."),
    t("Tip: the first to win {{{rounds}} rounds} takes the match.", { rounds: rules.roundsToWin }),
    t("Tip: a round starts with no energy. Land hits or hold the dais to earn your first R."),
    t("Tip: green shards need room for {{{health}} health}. Gold shards give up to {{{energy}} energy}.", { health: rules.shards.health, energy: rules.shards.energy }),
    t("Tip: a heal brings health back only to {{{margin}} health} above the lowest it has been this round.", { margin: rules.healCap.margin }),
    t("Tip: from {{{at}} s} sudden death shrinks the safe zone. Outside it you take damage.", { at: arena.suddenDeath.startAt }),
    t("Tip: on the Forge a trough of fire throws sparks for {{{warn}} s}, then erupts. Shove your foe across it.", { warn: rules.rifts.cycle.warn }),
    t("Tip: on the Mill Quay the canals carry whoever is in them at {{{flow}} m/s}, each its own way.", { flow: surfaces.canal.flow ?? 0 }),
  ];
}
