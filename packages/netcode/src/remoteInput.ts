import { canonicalInput, sanitizeNetInput, type NetInput } from "@smash/protocol";
import { emptyInput, type PlayerInput } from "@smash/sim";

/** Smooth short packet gaps. At 60 Hz nine missing ticks are 150 ms. */
export const INPUT_GRACE_TICKS = 9;
/**
 * How far an online sim catches up at once after it was held up (a long frame, a busy thread), in ticks: half a
 * second. Time beyond it is dropped rather than run in one burst that would hold everything up again. A player's page
 * held up longer than this sends commands for this much of it, so the ticks a host plays on a held command stand for at
 * most this many of them (RemoteInputBuffer.covered).
 */
export const ONLINE_CATCH_UP_TICKS = 30;
const MAX_QUEUE = 6;
const TRIM_QUEUE_TO = 4;

/**
 * The command as it is sent and as the host plays it (inputPacket.ts): its numbers to a thousandth, its slots in a
 * set order. The player predicts with this, not with its raw input, so prediction and host play the same command.
 */
export function toNetInput(matchId: number, seq: number, input: PlayerInput): NetInput {
  return canonicalInput({
    matchId, seq,
    moveX: input.move.x, moveZ: input.move.z,
    aimX: input.aim.x, aimZ: input.aim.z,
    press: [...input.press], holdPrimary: input.holdPrimary, cancel: input.cancel,
    ex: [...input.ex], held: [...input.held],
  });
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

/**
 * One remote player's commands in one match. The host chooses the slot from the connection.
 *
 * A tick that finds no command plays the one held, and stands for the player's next command: the player's own sim ran
 * that tick too, on the command it sent for it. When that command comes in late (the player's page stalled and sent the
 * stall's commands at once after it, or a packet came late), its tick has been played already: it is dropped, its
 * presses carried on to the next command kept; if no command waits by the next tick, it is played after all (the
 * commands are coming later than they did: the queue takes up the delay). The acknowledgement names the last command
 * a tick stood for (`covered`), so the player's prediction replays only the commands after it. Queued and played late
 * instead, as they used to be, they were counted twice in the player's prediction (in the snapshot's state, played on
 * the held command, and again from its own list), then cut off by the queue's bound: the champion jumped ahead and was
 * pulled back after every stall, and a page that stalled often (the fight's first seconds, still loading) twitched on
 * the spot.
 */
export class RemoteInputBuffer {
  private readonly queue: NetInput[] = [];
  private lastReceived = 0;
  private consumed = 0;
  /** Ticks since the last command played that found none waiting. */
  private missingTicks = 0;
  /**
   * The newest command dropped as late since the last tick, with the presses of those dropped before it: for the next
   * command kept, or played itself if none waits by the next tick.
   */
  private carried: NetInput | null = null;
  /** Ticks so far that found no command waiting and played the last one held (NetMeter.ts). */
  starved = 0;
  private held: PlayerInput;

  constructor(private readonly matchId: number, aim: PlayerInput["aim"]) {
    this.held = { ...emptyInput(), aim };
  }

  /**
   * The last command the ticks played so far stand for: the last one played, and one more for each tick since that
   * played the held command (at most ONLINE_CATCH_UP_TICKS of them). None before the player's first command: until it
   * comes the player is not playing yet (the match starts before its page hears so).
   */
  get covered(): number {
    return this.consumed > 0 ? this.consumed + Math.min(this.missingTicks, ONLINE_CATCH_UP_TICKS) : 0;
  }

  get acknowledgement() {
    return { seq: this.covered, queueDepth: this.queue.length };
  }

  push(raw: unknown): void {
    const net = sanitizeNetInput(raw);
    if (!net || net.matchId !== this.matchId || net.seq <= this.lastReceived) return;
    this.lastReceived = net.seq;
    // Late: a tick has stood for it already. Commands come in order, so nothing waits after it.
    if (net.seq <= this.covered) {
      this.carried = this.carried ? mergePresses([this.carried], net) : net;
      return;
    }
    if (this.carried) {
      mergePresses([this.carried], net);
      this.carried = null;
    }
    this.queue.push(net);
    // Bound the queue even when rendering is suspended and the host is not ticking.
    if (this.queue.length > MAX_QUEUE) {
      const dropped = this.queue.splice(0, this.queue.length - TRIM_QUEUE_TO);
      mergePresses(dropped, this.queue[0]!);
    }
  }

  next(): PlayerInput {
    // Late commands and none waiting: the player's commands are coming, later than they did (a link that got slower
    // for good, a page behind the match's clock). The newest is played rather than none, so the queue takes up the new
    // delay; dropped, every command after it would be one tick late too, and the champion would stand still.
    const net = this.queue.shift() ?? this.carried;
    this.carried = null;
    if (net) {
      this.consumed = net.seq;
      this.missingTicks = 0;
      const input = fromNetInput(net);
      this.held = { ...input, press: [], ex: [], cancel: false };
      return input;
    }
    this.starved++;
    if (++this.missingTicks === INPUT_GRACE_TICKS + 1) {
      this.held = { ...emptyInput(), aim: this.held.aim };
    }
    return this.held;
  }
}

/** Gives `into` the presses of the `dropped` commands before it: the earliest press of each ability, with its EX. */
function mergePresses(dropped: readonly NetInput[], into: NetInput): NetInput {
  const edges = new Map<NetInput["press"][number], boolean>();
  for (const command of [...dropped, into]) {
    for (const slot of command.press) {
      if (!edges.has(slot)) edges.set(slot, command.ex.includes(slot));
    }
  }
  into.press = [...edges.keys()];
  into.ex = into.press.filter((slot) => edges.get(slot));
  into.cancel ||= dropped.some((input) => input.cancel);
  return into;
}
