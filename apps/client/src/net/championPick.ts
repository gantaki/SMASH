// The player's pick, on the client: a champion or the random pick (`RANDOM_PICK`, protocol's lobby.ts). A server room
// and the quick match send the pick as it is and the server draws the champion when the match starts; a match the page
// runs itself (Practice, the training range, a P2P room) draws it here.

import { getChampion, isChampionId, playableChampions, type Champion, type ChampionId } from "@smash/content";
import { RANDOM_PICK, type ChampionPick } from "@smash/protocol";

const roster = (): ChampionId[] => playableChampions.map((c) => c.id).filter((id): id is ChampionId => isChampionId(id));

/** A playable champion drawn with `roll` (0 ≤ roll() < 1): one not in `taken`, while there is one. */
export function drawChampion(taken: readonly ChampionId[] = [], roll: () => number = Math.random): ChampionId {
  const all = roster();
  const free = all.filter((id) => !taken.includes(id));
  const pool = free.length > 0 ? free : all;
  return pool[Math.min(pool.length - 1, Math.floor(roll() * pool.length))]!;
}

/** The champion a pick plays: itself, or one drawn for the random pick. */
export const championOf = (pick: ChampionPick, roll: () => number = Math.random): ChampionId =>
  pick === RANDOM_PICK ? drawChampion([], roll) : pick;

/** The champion picked, for the interface; null for the random pick (it shows a question mark). */
export const pickedChampion = (pick: ChampionPick): Champion | null => (pick === RANDOM_PICK ? null : getChampion(pick));
