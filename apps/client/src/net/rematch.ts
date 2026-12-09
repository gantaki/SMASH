// Pure state transitions for online P2P rematch hero selection and readiness.

import { getChampion, isChampionId, type ChampionId } from "@smash/content";
import type { PeerControlMessage } from "@smash/protocol";

export interface RematchState {
  mine: boolean;
  /** Everyone else who played asks too. */
  theirs: boolean;
  /** Server rooms: how many of the players ask, of how many (a 2v2 or a 3v3 waits for all of them). */
  asking?: number;
  seated?: number;
}

export const EMPTY_REMATCH: RematchState = { mine: false, theirs: false };

export function isPlayableChampionId(id: unknown): id is ChampionId {
  return typeof id === "string" && isChampionId(id) && getChampion(id).playable;
}

export function applyLocalChampionPick<TMe extends { name: string; champion: ChampionId; ready: boolean }>(
  me: TMe,
  rematch: RematchState,
  champion: ChampionId,
  matchId?: number,
): { changed: boolean; me: TMe; rematch: RematchState; outgoing: PeerControlMessage[] } {
  if (me.champion === champion && !me.ready) {
    return { changed: false, me, rematch, outgoing: [] };
  }
  const nextMe: TMe = { ...me, champion, ready: false };
  const cancelRematch = me.champion !== champion && rematch.mine;
  const nextRematch = cancelRematch ? { ...rematch, mine: false } : rematch;
  const outgoing: PeerControlMessage[] = [{ t: "state", name: nextMe.name, champion: nextMe.champion, ready: false }];
  if (cancelRematch && matchId !== undefined) {
    outgoing.push({ t: "rematch", matchId, ready: false, champion: nextMe.champion });
  }
  return { changed: true, me: nextMe, rematch: nextRematch, outgoing };
}

export function applyLocalRematch(
  role: "host" | "guest" | null,
  me: { champion: ChampionId },
  opponent: { champion: ChampionId } | null,
  rematch: RematchState,
  ready: boolean,
  matchId: number,
): { rematch: RematchState; outgoing: PeerControlMessage; shouldStartMatch: boolean } {
  const nextRematch = { ...rematch, mine: ready };
  const outgoing: PeerControlMessage = { t: "rematch", matchId, ready, champion: me.champion };
  const shouldStartMatch = ready && role === "host" && nextRematch.theirs && opponent !== null;
  return { rematch: nextRematch, outgoing, shouldStartMatch };
}

export function applyPeerStateRematch(
  prevOpponent: { champion: ChampionId } | null,
  nextChampion: ChampionId,
  rematch: RematchState,
): RematchState {
  if (prevOpponent && prevOpponent.champion !== nextChampion && rematch.theirs) {
    return { ...rematch, theirs: false };
  }
  return rematch;
}

export function applyPeerRematch<TOpp extends { champion: ChampionId }>(
  role: "host" | "guest" | null,
  opponent: TOpp | null,
  rematch: RematchState,
  msg: Extract<PeerControlMessage, { t: "rematch" }>,
): { opponent: TOpp | null; rematch: RematchState; shouldStartMatch: boolean } {
  const wantsRematch = msg.ready !== false;
  const nextOpp =
    opponent && isPlayableChampionId(msg.champion) && opponent.champion !== msg.champion
      ? { ...opponent, champion: msg.champion }
      : opponent;
  const nextRematch = { ...rematch, theirs: wantsRematch };
  const shouldStartMatch = wantsRematch && role === "host" && nextRematch.mine && nextOpp !== null;
  return { opponent: nextOpp, rematch: nextRematch, shouldStartMatch };
}

/**
 * Server rooms: what the room as it is now says about the players of the match this client played. Somebody who played
 * it and left while it was being played stopped it (`interrupted`, it cannot go on); somebody who left once it was over
 * only left, and is dropped from `fighters`: whoever takes their seat plays the next match with the others.
 */
export function fightersAfterRoom(
  fighters: readonly string[],
  room: { playing: boolean; decided?: boolean; players: readonly { id: string }[] },
  wasPlaying: boolean,
): { fighters: readonly string[]; interrupted: boolean } {
  const left = fighters.filter((p) => !room.players.some((q) => q.id === p));
  if (left.length === 0) return { fighters, interrupted: false };
  if (room.playing || (wasPlaying && !room.decided)) return { fighters, interrupted: true };
  return { fighters: fighters.filter((p) => !left.includes(p)), interrupted: false };
}

/**
 * Server rooms: whether this client, which played the room's last match, has since been put among the spectators (the
 * host made the format smaller). It has no rematch to ask for then, and goes back to the room's lobby. Never during a
 * match, nor in a quick match's room (its seats are the queue's).
 */
export function benchedAfterMatch(
  room: { playing: boolean; visibility: string; players: readonly { id: string; team: 0 | 1 | null }[] } | null,
  myId: string | null | undefined,
): boolean {
  if (!myId) return false;
  if (!room || room.playing || room.visibility === "matched") return false;
  return room.players.find((p) => p.id === myId)?.team === null;
}
