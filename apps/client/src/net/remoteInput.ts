import { sanitizeNetInput, type NetInput } from "@smash/protocol";
import { emptyInput, type PlayerInput } from "@smash/sim";

/** Smooth short packet gaps. At 60 Hz nine missing ticks are 150 ms. */
export const INPUT_GRACE_TICKS = 9;
const MAX_QUEUE = 6;
const TRIM_QUEUE_TO = 4;

export function toNetInput(matchId: number, seq: number, input: PlayerInput): NetInput {
  return {
    matchId, seq,
    moveX: input.move.x, moveZ: input.move.z,
    aimX: input.aim.x, aimZ: input.aim.z,
    press: [...input.press], holdPrimary: input.holdPrimary, cancel: input.cancel,
    ex: [...input.ex], held: [...input.held],
  };
}

export function fromNetInput(net: NetInput): PlayerInput {
  return {
    move: { x: net.moveX, z: net.moveZ },
    aim: { x: net.aimX, z: net.aimZ },
    press: [...net.press],
    holdPrimary: net.holdPrimary,
    cancel: net.cancel,
    ex: [...net.ex], held: [...net.held],
  };
}

/** One remote player's commands in one match. The host chooses the slot from the connection. */
export class RemoteInputBuffer {
  private readonly queue: NetInput[] = [];
  private lastReceived = 0;
  private consumed = 0;
  private missingTicks = 0;
  private held: PlayerInput;

  constructor(private readonly matchId: number, aim: PlayerInput["aim"]) {
    this.held = { ...emptyInput(), aim };
  }

  get acknowledgement() {
    return { seq: this.consumed, queueDepth: this.queue.length };
  }

  push(raw: unknown, paused: boolean): void {
    const net = sanitizeNetInput(raw);
    if (!net || net.matchId !== this.matchId || net.seq <= this.lastReceived) return;
    this.lastReceived = net.seq;
    if (paused) return;
    this.queue.push(net);
    // Bound the queue even when rendering is suspended and the host is not ticking.
    if (this.queue.length > MAX_QUEUE) {
      const dropped = this.queue.splice(0, this.queue.length - TRIM_QUEUE_TO);
      const head = this.queue[0]!;
      // Retain the earliest press of each ability together with its EX modifier.
      const edges = new Map<NetInput["press"][number], boolean>();
      for (const command of [...dropped, head]) {
        for (const slot of command.press) {
          if (!edges.has(slot)) edges.set(slot, command.ex.includes(slot));
        }
      }
      head.press = [...edges.keys()];
      head.ex = head.press.filter((slot) => edges.get(slot));
      head.cancel ||= dropped.some((input) => input.cancel);
    }
  }

  clear(): void {
    this.queue.length = 0;
    this.held = { ...emptyInput(), aim: this.held.aim };
    this.missingTicks = 0;
  }

  next(): PlayerInput {
    const net = this.queue.shift();
    if (net) {
      this.consumed = net.seq;
      this.missingTicks = 0;
      const input = fromNetInput(net);
      this.held = { ...input, press: [], ex: [], cancel: false };
      return input;
    }
    if (++this.missingTicks === INPUT_GRACE_TICKS + 1) {
      this.held = { ...emptyInput(), aim: this.held.aim };
    }
    return this.held;
  }
}
