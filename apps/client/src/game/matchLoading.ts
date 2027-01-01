// The loading screen before a fight (ADR 0028): how long it shows, and who stands on it. Pure: Game.ts does the
// loading, ui/MatchLoading.tsx draws it.

import { isChampionId, type BotDifficulty } from "@smash/content";
import { teamOfSlot, type PlayerSetup } from "@smash/sim";
import type { GameMode } from "./Game.ts";

/** Shown at least this long, so that the line-up reads and does not flash by. Seconds. */
export const MATCH_LOAD_MIN_S = 1.6;
/** Whatever file is still loading then is left to come in during the fight: a stuck one must not hold the match. Seconds. */
export const MATCH_LOAD_MAX_S = 25;
/**
 * With every file in, the match waits on for this machine to compile and draw what the fight shows, up to this long
 * more: started sooner, a slow machine would do it in the fight's first seconds, and freeze there. Seconds.
 */
export const MATCH_COMPILE_MAX_S = 45;
/** Online host: how long it waits for the guest to load once it has itself, before starting without it. Seconds. */
export const PEER_LOAD_WAIT_S = 20;
/**
 * How long a match waits, its loading screen up, for the portraits of its line-up before it is built: building it
 * holds the page, and a portrait that has not arrived by then is drawn only once it lets go. The small portraits it
 * shows are in since the title screen (ui/loading.ts), so this is no wait at all unless that screen gave up on a
 * slow line before they came. Seconds.
 */
export const MATCH_PORTRAIT_WAIT_S = 1.2;
/** Online guest: how often it says again that it has loaded, until the host starts the fight. Seconds. */
export const LOADED_RESEND_S = 1;
/** The fade from the loading screen to the fight; matches `match-loading-out` in styles.css. Seconds. */
export const MATCH_LOAD_FADE_S = 0.4;

/** Who fights, as the loading screen shows them: the viewer's side (the viewer first), then the other side. */
export interface Lineup {
  allies: string[];
  foes: string[];
}

/** What decides who plays a match: Game.ts's options, without what draws it. */
export interface MatchPlayers {
  mode: GameMode;
  champion: string;
  /** Against bots: how many a side, the player's team-mates bots too (1v1, 2v2, 3v3). */
  teamSize?: 1 | 2 | 3;
  /** Who the other slots play, slot 1 first: the bots, and the demo's opponent. */
  others: readonly string[];
  difficulty: BotDifficulty;
  sparring?: { champion: string; difficulty: BotDifficulty };
  /** Training: a dummy on the player's side too (slot 2). */
  allyDummy?: boolean;
  /** Online: the champions by slot, and the viewer's slot. */
  online?: { champions: readonly string[]; localSlot: number };
}

/**
 * Who plays an offline match, by slot. Slots alternate teams: the player, an opponent (the range's dummy or sparring
 * bot), then, in a 2v2 or a 3v3, the player's bot allies and the other bots in turn; on the range, the ally dummy.
 */
export function offlinePlayers(o: MatchPlayers): PlayerSetup[] {
  const bot = (champion: string): PlayerSetup => ({ champion, controller: "bot", difficulty: o.difficulty });
  const other = (i: number) => o.others[i % Math.max(1, o.others.length)] ?? o.champion;
  const me: PlayerSetup = { champion: o.champion, controller: o.mode === "demo" ? "bot" : "human", difficulty: o.difficulty };
  if (o.mode === "training") {
    const dummy: PlayerSetup = { champion: "dummy", controller: "dummy" };
    return [me, o.sparring ? { champion: o.sparring.champion, controller: "bot", difficulty: o.sparring.difficulty } : dummy, ...(o.allyDummy ? [dummy] : [])];
  }
  const seats = 2 * (o.mode === "bots" ? (o.teamSize ?? 1) : 1);
  return [me, ...Array.from({ length: seats - 1 }, (_, i) => bot(other(i)))];
}

/** What each slot has, by side in the line-up's order: the viewer's side (the viewer first), then the other. */
export function bySide<T>(slots: readonly T[], viewerSlot: number): { allies: T[]; foes: T[] } {
  const team = teamOfSlot(viewerSlot);
  const others = slots.map((value, slot) => ({ value, slot })).filter((p) => p.slot !== viewerSlot);
  return {
    allies: [slots[viewerSlot]!, ...others.filter((p) => teamOfSlot(p.slot) === team).map((p) => p.value)],
    foes: others.filter((p) => teamOfSlot(p.slot) !== team).map((p) => p.value),
  };
}

/** The line-up of champions given by slot. */
export const lineupOfSlots = (champions: readonly string[], viewerSlot: number): Lineup => bySide(champions, viewerSlot);

/** Who plays a champion online, as the loading screen names them. */
export interface Fighter {
  name: string | null;
  /** Its mastery of the champion (ADR 0070), where known. */
  level: number | null;
}

/** The people of an online match, in the line-up's order. */
export function fightersOf(m: { champions: readonly string[]; localSlot: number; playerNames?: readonly (string | null)[]; levels?: readonly (number | null)[] }): { allies: Fighter[]; foes: Fighter[] } {
  return bySide(m.champions.map((_, slot) => ({ name: m.playerNames?.[slot] ?? null, level: m.levels?.[slot] ?? null })), m.localSlot);
}

/**
 * The champions a room's seated players have picked, each once: who a match of that room will show, known while the
 * room still waits (a random pick is drawn only when the match starts). The page fetches what they need ahead of the
 * match's loading screen (App.tsx).
 */
export function roomPicks(players: readonly { team: 0 | 1 | null; champion: string }[]): string[] {
  return [...new Set(players.filter((p) => p.team !== null && isChampionId(p.champion)).map((p) => p.champion))];
}

/** The line-up of a match before it is built, so that the loading screen shows it, faces loaded, from its first frame. */
export function lineupFor(o: MatchPlayers): Lineup {
  if (o.mode === "online" && o.online) return lineupOfSlots(o.online.champions, o.online.localSlot);
  return lineupOfSlots(offlinePlayers(o).map((p) => p.champion), 0);
}

/**
 * The bar's fill, 0..1: what has loaded, but never ahead of the time the screen shows for at least (a bar that is
 * full while the screen waits out its minimum looks stuck), and full once the fight starts.
 */
export function matchLoadProgress(elapsedS: number, share: number, begun: boolean): number {
  if (begun) return 1;
  return Math.max(0, Math.min(share, elapsedS / MATCH_LOAD_MIN_S, 0.97));
}
