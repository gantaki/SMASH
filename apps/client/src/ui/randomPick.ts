// The champion picker's "?" tile: a champion drawn at random from the roster, never the one already picked (pressing
// it always changes the pick).

import { isChampionId, playableChampions, type ChampionId } from "@smash/content";

/** A playable champion other than `current`, drawn with `roll` (0 ≤ roll() < 1); `current` itself when it is the only one. */
export function randomChampion(current: ChampionId, roll: () => number = Math.random): ChampionId {
  const others = playableChampions.map((c) => c.id).filter((id): id is ChampionId => isChampionId(id) && id !== current);
  if (others.length === 0) return current;
  return others[Math.min(others.length - 1, Math.floor(roll() * others.length))]!;
}
