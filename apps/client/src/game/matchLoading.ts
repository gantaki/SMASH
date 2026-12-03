// The loading screen before a fight (ADR 0028): how long it shows, and who stands on it. Pure: Game.ts does the
// loading, ui/MatchLoading.tsx draws it.

import { championOfSlot, champions, teamOfSlot, type MatchState } from "@smash/sim";

/** Shown at least this long, so that the line-up reads and does not flash by. Seconds. */
export const MATCH_LOAD_MIN_S = 1.6;
/** Whatever is still loading then is left to finish during the fight: a stuck file must not hold the match. Seconds. */
export const MATCH_LOAD_MAX_S = 25;
/** Online host: how long it waits for the guest to load once it has itself, before starting without it. Seconds. */
export const PEER_LOAD_WAIT_S = 20;
/** Online guest: how often it says again that it has loaded, until the host starts the fight. Seconds. */
export const LOADED_RESEND_S = 1;
/** The fade from the loading screen to the fight; matches `match-loading-out` in styles.css. Seconds. */
export const MATCH_LOAD_FADE_S = 0.4;

/** Who fights, as the loading screen shows them: the viewer's side (the viewer first), then the other side. */
export interface Lineup {
  allies: string[];
  foes: string[];
}

export function lineupOf(state: MatchState, viewerSlot: number): Lineup {
  const me = championOfSlot(state, viewerSlot);
  const team = teamOfSlot(viewerSlot);
  const all = champions(state);
  return {
    allies: [me.champion, ...all.filter((u) => u.team === team && u.id !== me.id).map((u) => u.champion)],
    foes: all.filter((u) => u.team !== team).map((u) => u.champion),
  };
}

/**
 * The bar's fill, 0..1: what has loaded, but never ahead of the time the screen shows for at least (a bar that is
 * full while the screen waits out its minimum looks stuck), and full once the fight starts.
 */
export function matchLoadProgress(elapsedS: number, share: number, begun: boolean): number {
  if (begun) return 1;
  return Math.max(0, Math.min(share, elapsedS / MATCH_LOAD_MIN_S, 0.97));
}
