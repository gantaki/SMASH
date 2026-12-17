// What stands over a unit's health bar in place of its name: one status tag, a short word in the status's own colour
// with a bar under it that runs down as the status does. Decided here, as data; Overlay only draws it.
//
// There is one slot, so there is one rule for who gets it (statuses.ts, StatusRank): the highest rank, and among
// equals the one that ends soonest. A short status cuts in ahead of a long one and gives the slot back when it is
// over; a stun cuts in ahead of everything. What does not fit in the slot is not listed anywhere else: the model
// shows it (flames, slow motes, moon motes).
//
// A status brings its tag from content (`label`, `color`, `rank`), so a new status shows up without a line here.
// Tags are the status labels as they are, in capitals.

import { STATUSES, STATUS_IDS, getChampion, type StatusId, type StatusRank } from "@smash/content";
import { statusOf, type ChampionUnit, type Unit } from "@smash/sim";

export interface Tag {
  /** Stays the same while the tag stays: a status id, or an action. */
  key: string;
  /** One short word (statuses.ts, LABEL_MAX_LETTERS), with a count for a status that stacks: "lune ×2". */
  text: string;
  /** #rrggbb */
  color: string;
  rank: StatusRank;
  /** Share of its time still to run, 1 → 0. */
  left: number;
}

interface Clock {
  time: number;
  total: number;
}

/**
 * An action that gives the immunity a status gives reads as that status: a brace is invulnerable and an unstoppable
 * channel is unstoppable, to the sim (isInvulnerable, isUnstoppable) and so to whoever is looking at the champion.
 */
function actionClock(u: ChampionUnit, id: StatusId): Clock | null {
  const abilities = getChampion(u.champion).abilities;
  if (id === "invulnerable" && u.brace) {
    const a = abilities[u.brace.slot];
    if (a?.kind === "brace" && a.empowerOnBreak) return null;
    return { time: u.brace.time, total: a?.kind === "brace" ? a.duration : u.brace.time };
  }
  if (id === "unstoppable" && u.channel) {
    const a = abilities[u.channel.slot];
    if (a?.kind === "channel" && a.unstoppable) return { time: u.channel.time, total: a.duration };
  }
  return null;
}

const share = (c: Clock): number => (c.total > 0 ? Math.max(0, Math.min(1, c.time / c.total)) : 1);

/** The tag over a living unit right now, or null when its name stays. */
export function unitTag(u: Unit, controlOnly = false): Tag | null {
  let best: Tag | null = null;
  let bestTime = 0;
  for (const id of STATUS_IDS) {
    const def = STATUSES[id];
    if (def.rank === 0) continue;
    // The player's fixed portrait calls out hard control even when a shorter buff wins overhead.
    if (controlOnly && (def.category !== "control" || def.rank < 3)) continue;
    const s = statusOf(u, id);
    const action = u.kind === "champion" ? actionClock(u, id) : null;
    if (!s && !action) continue;
    // Under both the status and the action, the one that lasts longer is the one to count down.
    const clock: Clock = s && (!action || s.time >= action.time) ? s : action!;
    // The highest rank wins; among equals the one with the least time left; among those, the first in the table.
    if (best && (def.rank < best.rank || (def.rank === best.rank && clock.time >= bestTime))) continue;
    best = { key: id, text: def.amount === "stacks" && s ? `${def.label} ×${s.amount}` : def.label, color: def.color, rank: def.rank, left: share(clock) };
    bestTime = clock.time;
  }
  return best;
}
