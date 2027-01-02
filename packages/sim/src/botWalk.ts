// A bot's walk made known ahead (ADR 0074). Online, every other champion is carried on from the last snapshot with the
// move it was making, so one that turns is drawn running on, then pulled back. Nobody knows where a player will turn. A
// bot can say: in a match the server runs, a bot walks where it decided to `botWalkLead` ago, and its moves decided and
// not yet made are in the state, so the players' predictions turn with it. Only the walk waits: what it presses and
// where it aims go at once.

import { botWalkLead } from "@smash/content";
import type { Vec2 } from "./math.ts";
import type { MatchState, PlannedMove } from "./state.ts";
import { TICK_DT } from "./tick.ts";

const LEAD_TICKS = Math.round(botWalkLead / TICK_DT);
/** A move that differs by less than this from the one before (a turn of about 6°) is the same: fewer to send. */
const SAME_MOVE = 0.1;

/** What the bot of `slot` decides to walk now goes to the end of its plan; returns what it walks this tick. */
export function planWalk(state: MatchState, slot: number, move: Vec2): Vec2 {
  const plan = (state.botWalks![slot] ??= []);
  const last = plan.at(-1);
  if (!last || Math.hypot(last.x - move.x, last.z - move.z) > SAME_MOVE) plan.push({ from: state.tick + LEAD_TICKS, x: move.x, z: move.z });
  while (plan.length > 1 && plan[1]!.from <= state.tick) plan.shift();
  return at(plan, state.tick);
}

/** What the bot of `slot` walks on `tick`, as its plan says; null where bots make none. */
export function plannedWalk(state: MatchState, slot: number, tick: number): Vec2 | null {
  const plan = state.botWalks?.[slot];
  return plan?.length ? at(plan, tick) : null;
}

function at(plan: readonly PlannedMove[], tick: number): Vec2 {
  const now = plan.filter((m) => m.from <= tick).at(-1);
  return now ? { x: now.x, z: now.z } : { x: 0, z: 0 };
}
