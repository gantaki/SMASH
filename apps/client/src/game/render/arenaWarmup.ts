// The arenas warmed on the title screen (ADR 0054): each is built once as a view of its own on the page's renderer
// (stage.ts), with four champions of the roster, and prepared the way the loading screen prepares a match
// (GameView.prepare: models in, programs compiled and used once, textures up). The views go; what they compiled and
// uploaded stays on the renderer, so the menu's demo on any arena, and a match on it, finds it ready.

import { ARENA_IDS } from "@smash/content";
import { createMatch } from "@smash/sim";
import { GameView } from "./GameView.ts";

/** Champions in each arena's view: the roster is spread over the arenas, so that every model is warmed too. */
const PLAYERS = 4;
/** While the warm-up is held, it looks again this often whether it may go on. */
const HOLD_POLL_MS = 1000;

/** Where the warm-up stands: how much is done (0..1), and when it is all done. */
export interface ArenaWarmup {
  share(): number;
  readonly done: Promise<void>;
}

let warmup: ArenaWarmup | null = null;

/**
 * Warms every arena on the canvas's renderer, one after another; started once a session, every later call gets the
 * same warm-up. `roster` is in the order the champions are to be warmed (the featured one first). A view draws on the
 * canvas only while `covered` says the title screen hides it; after that it still prepares, but draws nothing, so the
 * menu's demo is never drawn over. Its models load without taking a match's place (GameView `warmup`), and no arena
 * is begun or gone on with once `allowed` says no (a match is loading: what is left is not worth its bandwidth and GPU). While `held`
 * says so (another tab of the browser is in a room: the graphics card is that tab's match's, and every tab of a
 * browser draws through one GPU process), no arena is begun either, but the warm-up waits and goes on after; the title
 * screen is not kept up for it meanwhile.
 */
export function warmArenas(
  canvas: HTMLCanvasElement,
  roster: readonly string[],
  covered: () => boolean,
  allowed: () => boolean,
  held: () => boolean = () => false,
): ArenaWarmup {
  if (warmup) return warmup;
  let share = 0;
  // Once the warm-up has waited, the title screen counts it as done: it would otherwise stand until its maximum.
  let screenFree = false;
  const done = (async () => {
    for (const [i, arena] of ARENA_IDS.entries()) {
      while (allowed() && held()) {
        screenFree = true;
        await new Promise((r) => setTimeout(r, HOLD_POLL_MS));
      }
      if (!allowed()) break;
      const champions = Array.from({ length: PLAYERS }, (_, k) => roster[(i * PLAYERS + k) % Math.max(1, roster.length)]!);
      const state = createMatch({
        seed: i + 1,
        mode: "duel",
        players: champions.map((champion) => ({ champion, controller: "bot" as const, difficulty: "normal" as const })),
        arena,
      });
      const view = new GameView(canvas, document.createElement("div"), state, 0, null, { message() {} }, null, true);
      view.orbit = true;
      // prepare() counts frames drawn: the first ones build what the scene shows from the start.
      let raf = 0;
      let time = 0;
      let gone = false;
      const go = (): void => {
        if (gone) return;
        gone = true;
        cancelAnimationFrame(raf);
        view.dispose();
      };
      const frame = (): void => {
        // A match is loading: this arena is dropped where it stands, or the rest of it would compile, and switch
        // every material to the void and back (zone.ts), in that match's first seconds.
        if (!allowed()) return go();
        view.drawn = covered();
        view.render(state, 1, 0, (time += 1 / 60), { x: 0, z: 0 }, 1 / 60);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      try {
        await view.prepare((p) => (share = (i + p) / ARENA_IDS.length));
      } catch (e) {
        console.warn(`[arena warm-up] ${arena}`, e);
      } finally {
        go();
      }
      share = (i + 1) / ARENA_IDS.length;
    }
    // Stopped early: the title screen is not held for it.
    share = 1;
  })();
  warmup = { share: () => (screenFree ? 1 : share), done };
  return warmup;
}
