// What the board of everyone's mastery shows (ADR 0071), for all champions or for one.

import { isChampionId, masteryLevel, totalXp, type ChampionId } from "@smash/content";
import type { Masters } from "../net/serverLobby.ts";

export interface MasterRow {
  name: string;
  me: boolean;
  /** Of every champion together, or of the one asked for. */
  xp: number;
  /** The champions played, the most first; a server newer than this page may name some it does not have. */
  champions: { id: ChampionId; level: number }[];
}

/** The rows for `champion` (null: for all), the most experience first. */
export function masterRows({ players, me }: Masters, champion: ChampionId | null): MasterRow[] {
  return (players ?? [])
    .map(({ name, xp }, i) => ({
      name,
      me: i === me,
      xp: champion ? (xp[champion] ?? 0) : totalXp(xp),
      champions: Object.entries(xp)
        .sort((a, b) => b[1] - a[1])
        .flatMap(([id, n]) => (isChampionId(id) && n > 0 && (!champion || id === champion) ? [{ id, level: masteryLevel(n).level }] : [])),
    }))
    .filter((r) => r.xp > 0)
    .sort((a, b) => b.xp - a.xp);
}
