// What happens in a match, as the announcer's moments, told to one team: reads the simulation's events and state.
// Pure, like matchCues.ts: everyone on a team gets the same calls from the same events (ADR 0042), so nothing here
// depends on the screen, the camera or the fog.

import { rules } from "@smash/content";
import { champions, type MatchState, type SimEvent, type Team } from "@smash/sim";
import { ROUND_CALLS, type AnnouncerEvent } from "./announcer.ts";

export class AnnouncerCues {
  private readonly team: Team;
  private readonly viewer: number;

  /**
   * `team`: the team the calls are worded for ("Ally down", "Victory"); `viewer`: the unit id of the player's own
   * champion, whose death is its own line to say, not news.
   */
  constructor(team: Team, viewer: number) {
    this.team = team;
    this.viewer = viewer;
  }

  /** The match begins (its first countdown). */
  start(state: MatchState): AnnouncerEvent[] {
    if (state.config.mode === "training" || state.phase !== "countdown") return [];
    return this.roundCall(state);
  }

  /** The calls of one batch of events; `state` is the state after them. */
  read(events: readonly SimEvent[], state: MatchState): AnnouncerEvent[] {
    // The range has no rounds: nothing there to announce.
    if (state.config.mode === "training") return [];
    const out: AnnouncerEvent[] = [];
    const ended = events.some((e) => e.t === "roundEnd");
    for (const e of events) {
      switch (e.t) {
        case "phase":
          if (e.phase === "countdown") out.push(...this.roundCall(state));
          else if (e.phase === "fight") out.push("fight");
          break;
        case "suddenDeath":
          out.push("suddenDeath");
          break;
        case "orbBreak": {
          const by = state.units.find((u) => u.id === e.by);
          if (by) out.push(by.team === this.team ? "orbAlly" : "orbEnemy");
          break;
        }
        case "death": {
          // A death that ends the round is told by the round's end (and the champions' own lines), not as a fall.
          if (ended) break;
          const dead = state.units.find((u) => u.id === e.unit);
          if (dead?.kind !== "champion") break;
          const standing = champions(state).filter((u) => u.team === dead.team && !u.dead);
          // The last of a side fell: the round is over, whatever this batch says.
          if (standing.length === 0) break;
          if (dead.team !== this.team) out.push("enemyDown");
          // The viewer's own death is its champion's to say; a team-mate's is news, and the last one standing is told so.
          else if (dead.id !== this.viewer) out.push(standing.length === 1 && standing[0]!.id === this.viewer ? "lastStanding" : "allyDown");
          break;
        }
        case "roundEnd":
          if (e.winner === -1) out.push("draw");
          break;
        case "matchEnd":
          out.push(e.winner === this.team ? "victory" : "defeat");
          break;
        default:
          break;
      }
    }
    return out;
  }

  /** Over a countdown: what is at stake, or else the round's number. */
  private roundCall(state: MatchState): AnnouncerEvent[] {
    const point = rules.roundsToWin - 1;
    const mine = state.score[this.team] >= point;
    const theirs = state.score[this.team === 0 ? 1 : 0] >= point;
    if (mine && theirs) return ["finalRound"];
    if (mine || theirs) return ["matchPoint"];
    const call = ROUND_CALLS[state.round - 1];
    return call ? [call] : [];
  }
}
