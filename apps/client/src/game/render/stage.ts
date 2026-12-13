// One renderer for the whole session (ADR 0054). Every view (the demo behind the menu, every match, the warm-up of
// the arenas) draws through the renderer of the page's one canvas, so a shader program compiled once, or a shared
// texture uploaded once, serves every view after it: switching the menu's arena or champion, going into a match and
// back compiles nothing that was compiled before (docs/PERFORMANCE.md §1). Each view frees what it made itself when it
// goes (GameView.dispose); the renderer, its programs and the shared textures stay.
//
// The arenas are warmed on it on the title screen (arenaWarmup.ts).

import * as THREE from "three";
import { settings } from "../../settings/settings.ts";
import { anchorShadersOn } from "./gfx.ts";

const renderers = new WeakMap<HTMLCanvasElement, THREE.WebGLRenderer>();
const kept = new WeakMap<THREE.WebGLRenderer, WeakSet<object>>();

/** Cap the 3D buffer only. The HTML interface and aiming coordinates stay in CSS pixels. */
export const stageRatio = (dpr: number, economy: boolean): number => Math.min(dpr || 1, economy ? 1.5 : 2);

/** The renderer of `canvas`, made the first time it is asked for and kept for as long as the canvas lives. */
export function stageRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  let renderer = renderers.get(canvas);
  if (renderer) return renderer;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(stageRatio(window.devicePixelRatio, settings.get().economy));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  // Counted over a whole frame, a post pass included (GameView.present resets it).
  renderer.info.autoReset = false;
  renderers.set(canvas, renderer);
  anchorShadersOn(renderer);
  return renderer;
}

/** The programs the renderer keeps for the session (programs.ts `keepPrograms`): one set for every view on it. */
export function keptPrograms(renderer: THREE.WebGLRenderer): WeakSet<object> {
  let set = kept.get(renderer);
  if (!set) kept.set(renderer, (set = new WeakSet()));
  return set;
}

/** Lets the renderer of a canvas whose context was lost go: the page gives the next view a canvas of its own. */
export function dropStage(canvas: HTMLCanvasElement): void {
  const renderer = renderers.get(canvas);
  if (!renderer) return;
  renderers.delete(canvas);
  renderer.dispose();
}
