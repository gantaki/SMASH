// What stands over a unit's health bar in place of its name: one status tag, a short word in the status's own colour
// with a bar under it that runs down as the status does. Overlay and Hud use the same word and mark.
//
// There is one slot, so there is one rule for who gets it (statuses.ts, StatusRank): the highest rank, and among
// equals the one that ends soonest. A short status cuts in ahead of a long one and gives the slot back when it is
// over; a stun cuts in ahead of everything. The viewer's portrait repeats hard control independently.
//
// A status brings its tag from content (`label`, `color`, `rank`), so a new status shows up without a line here.
// Tags are the status labels as they are, in capitals.

import { STATUSES, STATUS_IDS, getChampion, type StatusId, type StatusRank } from "@smash/content";
import { spiritOn, statusOf, type ChampionUnit, type MatchState, type Unit } from "@smash/sim";

export interface Tag {
  /** Stays the same while the tag stays: a status id, or an action. */
  key: StatusId;
  /** One short word (statuses.ts, LABEL_MAX_LETTERS), with a count for a status that stacks: "lune ×2". */
  text: string;
  /** #rrggbb */
  color: string;
  rank: StatusRank;
  /** Share of its time still to run, 1 → 0. */
  left: number;
}

// Silhouettes for the split-second decisions: stop, hold a shot, or keep attacking.
// The word and countdown remain the same for every status, including those without a mark.
const MARKS: Partial<Record<StatusId, string>> = {
  stun: "M8 0 10 5 16 6 11.5 10 13 16 8 13 3 16 4.5 10 0 6 6 5Z",
  root: "M7 0H9V5L13 2 15 4 9 8V10H12L16 14 14 16 11 12H9V16H7V12H5L2 16 0 14 4 10H7V7L2 5 3 2 7 4Z",
  silence: "M0 5H3L8 1V15L3 11H0ZM10 5 11.5 3.5 13 5.5 15 3.5 16 5 14.5 7.5 16 10 15 11.5 13 9.5 11.5 11.5 10 10 11.5 7.5Z",
  sleep: "M6 1H16V3L10 9H16V11H6V9L12 3H6ZM0 8H6V10L3 13H6V15H0V13L3 10H0Z",
  counter: "M7 0 0 6 7 12V8C11 8 13 10 15 15 16 7 13 4 7 4Z",
  block: "M1 1H15V5H1ZM1 6H7V10H1ZM9 6H15V10H9ZM1 11H15V15H1Z",
  invulnerable: "M8 0 16 8 8 16 0 8ZM8 4 4 8 8 12 12 8Z",
  unstoppable: "M0 2H4L9 8 4 14H0L5 8ZM7 2H11L16 8 11 14H7L12 8Z",
};

/** Shared by the overhead plate and the fixed portrait. Called only when the label changes. */
export function writeTag(el: HTMLElement, tag: Tag): void {
  el.textContent = tag.text;
  const path = MARKS[tag.key];
  if (path) el.insertAdjacentHTML("afterbegin", `<svg aria-hidden="true" viewBox="0 0 16 16"><path fill-rule="evenodd" d="${path}"/></svg>`);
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

/**
 * What a spirit gives the champion it sits on (the `spirit` command) is put on again and again for a moment at a time:
 * its time is the spirit's own, how long it still sits there.
 */
function riddenClock(state: MatchState, u: Unit): { ids: readonly StatusId[]; clock: Clock } | null {
  const pet = u.kind === "champion" ? spiritOn(state, u) : undefined;
  const owner = pet && state.units.find((o) => o.id === pet.owner);
  const cmd = owner?.kind === "champion" ? getChampion(owner.champion).companion?.command : undefined;
  if (!pet || cmd?.kind !== "spirit") return null;
  const given = pet.team === u.team ? cmd.ally.status : cmd.enemy.status;
  return { ids: given.map((s) => s.id), clock: { time: pet.modeTime, total: Math.max(cmd.sit.duration, pet.modeTime) } };
}

/** The tag over a living unit right now, or null when its name stays. */
export function unitTag(state: MatchState, u: Unit, controlOnly = false): Tag | null {
  const ridden = riddenClock(state, u);
  let best: Tag | null = null;
  let bestTime = 0;
  for (const id of STATUS_IDS) {
    const def = STATUSES[id];
    if (def.rank === 0) continue;
    // The player's fixed portrait calls out hard control even when a shorter buff wins overhead.
    if (controlOnly && (def.category !== "control" || def.rank < 3)) continue;
    const on = statusOf(u, id);
    const s = on && ridden?.ids.includes(id) && ridden.clock.time > on.time ? { ...on, ...ridden.clock } : on;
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
