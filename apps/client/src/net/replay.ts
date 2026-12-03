// Recording the last moments of a round so they can be re-simulated: the kill cam replay.
// The sim is deterministic and its state is plain data, so a replay is just the state it starts from plus the
// inputs of every tick after it. Offline the client records it; online the host does and sends it to the guest.

import { TICK_DT, step, type MatchState, type PlayerInput } from "@smash/sim";

/** What each player slot held during one tick (null for bots, which decide for themselves). */
export type TickInputs = (PlayerInput | null)[];

export interface Replay {
  /** State before the first recorded tick. */
  start: MatchState;
  /** Inputs of each recorded tick, oldest first. Stepping `start` through them reproduces the fight. */
  inputs: TickInputs[];
}

/** How much of the fight is replayed when a round is decided, in seconds of game time. */
export const REPLAY_SECONDS = 0.6;
export const REPLAY_TICKS = Math.round(REPLAY_SECONDS / TICK_DT);

/** Longest replay a peer is allowed to send (a sanity bound on untrusted input). */
const MAX_REPLAY_TICKS = REPLAY_TICKS * 4;
/** Clone a keyframe once every N ticks (10 Hz instead of 60 Hz) and step forward in take(). */
const KEYFRAME_STEP = 6;

/** Keeps the last REPLAY_TICKS ticks of a round. */
export class ReplayRecorder {
  private inputs: TickInputs[] = [];
  private keyframes: { offset: number; state: MatchState }[] = [];

  /** Call before stepping the tick, with the inputs it is about to be stepped with. */
  record(state: MatchState, inputs: TickInputs): void {
    const idx = this.inputs.length;
    const lastKf = this.keyframes[this.keyframes.length - 1];
    if (!lastKf || idx - lastKf.offset >= KEYFRAME_STEP) {
      this.keyframes.push({ offset: idx, state: structuredClone(state) });
    }
    this.inputs.push(inputs);
    while (this.keyframes.length >= 2 && this.inputs.length - this.keyframes[1]!.offset >= REPLAY_TICKS) {
      this.keyframes.shift();
    }
    const cut = this.keyframes[0]?.offset ?? 0;
    if (cut > 0) {
      this.inputs.splice(0, cut);
      for (const kf of this.keyframes) kf.offset -= cut;
    }
  }

  /** Hands over what was recorded and starts afresh. Null if there is too little to replay. */
  take(): Replay | null {
    const inputs = this.inputs;
    const keyframes = this.keyframes;
    this.inputs = [];
    this.keyframes = [];
    if (inputs.length < 2 || keyframes.length === 0) return null;
    const target = Math.max(0, inputs.length - REPLAY_TICKS);
    let kf = keyframes[0]!;
    for (let i = 1; i < keyframes.length; i++) {
      if (keyframes[i]!.offset <= target) kf = keyframes[i]!;
      else break;
    }
    const start = kf.state;
    for (let i = kf.offset; i < target; i++) step(start, inputs[i]!);
    return { start, inputs: inputs.slice(target) };
  }

  clear(): void {
    this.inputs = [];
    this.keyframes = [];
  }
}

/** Shape check for a replay that arrived from another peer. The content is trusted as much as their snapshots are. */
export function isReplay(raw: unknown): raw is Replay {
  if (typeof raw !== "object" || raw === null) return false;
  const r = raw as { start?: unknown; inputs?: unknown };
  if (typeof r.start !== "object" || r.start === null || !Array.isArray((r.start as { units?: unknown }).units)) return false;
  const players = (r.start as Partial<MatchState>).config?.players;
  return Array.isArray(players) && [2, 4, 6].includes(players.length) &&
    Array.isArray(r.inputs) && r.inputs.length >= 2 && r.inputs.length <= MAX_REPLAY_TICKS &&
    r.inputs.every((frame) => Array.isArray(frame) && frame.length === players.length);
}
