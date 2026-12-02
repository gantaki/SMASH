// Host-authoritative netcode engine: Host runs the sim at 60 Hz and emits 20 Hz snapshots;
// Guest predicts its own champion locally and reconciles against authoritative snapshots.
// A room plays a duel (host against guest) or co-op (host and guest together against two bots, 2v2): the host is
// always player slot 0, the guest slot 1 in a duel and slot 2 in co-op (slots alternate teams, see MatchConfig).
//
// Snapshots are deltas: a top-level field of the match state is sent only when it changed since the previous
// snapshot (the obstacles and the floor are most of the state and rarely change). This relies on the channel
// being reliable and ordered, which the WebRTC data channel is.

import { playableChampions, type AbilitySlot, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import { NET_SNAPSHOT_EVERY_TICKS, sanitizeNetInput, type NetInput, type NetSnapshot, type OnlineMode } from "@smash/protocol";
import { championOfSlot, createMatch, step, type MatchState, type PlayerInput, type PlayerSetup, type SimEvent } from "@smash/sim";
import { ReplayRecorder, isReplay, type Replay, type TickInputs } from "./replay.ts";

/** `state` holds only the top-level fields that changed since the previous snapshot. */
export type GameSnapshot = NetSnapshot<Partial<MatchState>, SimEvent>;

/**
 * Sent by the host when a round is decided: the last moments of the fight, for the kill cam.
 * `tick` is the tick that decided the round; the host holds the match there until it calls release().
 */
export interface KillCamPacket extends Replay {
  tick: number;
}

/** Shape check for a kill cam packet that arrived from the other peer. */
export function isKillCamPacket(raw: unknown): raw is KillCamPacket {
  return isReplay(raw) && Number.isInteger((raw as { tick?: unknown }).tick);
}

export interface OnlineMatchConfig {
  seed: number;
  hostChampion: ChampionId;
  guestChampion: ChampionId;
  /** The stone arena when left out. */
  arena?: ArenaId;
  /** A duel when left out. */
  mode?: OnlineMode;
  /** Co-op: the two bots' champions. */
  bots?: readonly ChampionId[];
  /** Co-op: how well the bots play. */
  difficulty?: BotDifficulty;
}

/** The host's player slot. */
export const HOST_SLOT = 0;
/** The guest's player slot: the other team in a duel, the host's team in co-op. */
export const guestSlotOf = (cfg: Pick<OnlineMatchConfig, "mode">): number => (cfg.mode === "coop" ? 2 : 1);

const CRITICAL_EVENTS = new Set<SimEvent["t"]>(["phase", "roundEnd", "matchEnd"]);
const MAX_GUEST_QUEUE = 6;
const TRIM_GUEST_QUEUE_TO = 4;
const MAX_PENDING_INPUTS = 60;
/**
 * The guest predicts the host's champion past the latest snapshot, holding its last move, then keeps it still.
 * The cap adapts to round-trip time so steady movement neither stalls between snapshots nor steps back on arrival.
 */
const REMOTE_EXTRAPOLATION_TICKS = 4;
const REMOTE_STEP_SLACK = 4;
const MAX_REMOTE_EXTRAPOLATION_TICKS = 14;
/** Target buffered guest inputs on the host and gentle guest clock sync parameters. */
const TARGET_GUEST_QUEUE = 2;
const QUEUE_EMA_ALPHA = 0.25;
const CLOCK_DEADZONE = 0.6;
const CLOCK_GAIN = 0.018;
const MAX_CLOCK_ADJUST = 0.025;

export function toNetInput(seq: number, input: PlayerInput): NetInput {
  return {
    seq,
    moveX: input.move.x,
    moveZ: input.move.z,
    aimX: input.aim.x,
    aimZ: input.aim.z,
    press: [...input.press],
    holdPrimary: input.holdPrimary,
    cancel: input.cancel,
    ex: [...input.ex],
    held: [...input.held],
  };
}

export function fromNetInput(net: NetInput): PlayerInput {
  return {
    move: { x: net.moveX, z: net.moveZ },
    aim: { x: net.aimX, z: net.aimZ },
    press: [...net.press],
    holdPrimary: net.holdPrimary,
    cancel: net.cancel,
    ex: [...net.ex],
    held: [...net.held],
  };
}

function buildOnlineMatch(cfg: OnlineMatchConfig): MatchState {
  const host: PlayerSetup = { champion: cfg.hostChampion, controller: "human" };
  const guest: PlayerSetup = { champion: cfg.guestChampion, controller: "human" };
  const bot = (champion: ChampionId | undefined, fallback: ChampionId): PlayerSetup => ({
    champion: champion ?? fallback,
    controller: "bot",
    difficulty: cfg.difficulty ?? "normal",
  });
  return createMatch({
    seed: cfg.seed,
    mode: "duel",
    arena: cfg.arena,
    // Slots alternate teams: in co-op the host (0) and the guest (2) are team 0, the bots (1, 3) team 1.
    players:
      cfg.mode === "coop"
        ? [host, bot(cfg.bots?.[0], cfg.guestChampion), guest, bot(cfg.bots?.[1], cfg.hostChampion)]
        : [host, guest],
  });
}

/**
 * Co-op: the bots play two champions neither player picked (any two when fewer are free). Randomness outside
 * the sim, on the host only; the picks travel in matchStart.
 */
export function pickCoopBots(taken: readonly ChampionId[], random: () => number = Math.random): ChampionId[] {
  const roster = playableChampions.map((c) => c.id as ChampionId);
  const free = roster.filter((id) => !taken.includes(id));
  const pool = free.length >= 2 ? free : roster;
  const out: ChampionId[] = [];
  const bag = [...pool];
  for (let i = 0; i < 2; i++) {
    const at = Math.floor(random() * bag.length);
    out.push(bag.length ? bag.splice(at, 1)[0]! : pool[0]!);
  }
  return out;
}

/** One tick's inputs by player slot: the two players' where they sit, null for the bots. */
function slotInputs(state: MatchState, guestSlot: number, host: PlayerInput, guest: PlayerInput): TickInputs {
  const inputs: TickInputs = state.config.players.map(() => null);
  inputs[HOST_SLOT] = host;
  inputs[guestSlot] = guest;
  return inputs;
}

/** Authoritative host session (slot 0, team 0). */
export class HostSession {
  readonly state: MatchState;
  readonly guestSlot: number;
  private readonly guestQueue: NetInput[] = [];
  private lastReceivedSeq = 0;
  private ackSeq = 0;
  private lastGuestContinuous: PlayerInput;
  private readonly pendingEvents: SimEvent[] = [];
  private readonly recorder = new ReplayRecorder();
  private holding = false;
  /** JSON of each top-level state field as last sent: unchanged fields are left out of the next snapshot. */
  private readonly sent = new Map<string, string>();
  private sentInitial = false;

  constructor(cfg: OnlineMatchConfig) {
    this.state = buildOnlineMatch(cfg);
    this.guestSlot = guestSlotOf(cfg);
    const guest = championOfSlot(this.state, this.guestSlot);
    this.lastGuestContinuous = {
      move: { x: 0, z: 0 },
      aim: { x: guest.x, z: guest.z + (guest.team === 0 ? -6 : 6) },
      press: [],
      holdPrimary: false,
      cancel: false,
      ex: [],
      held: [],
    };
  }

  pushGuestInput(raw: unknown): void {
    const net = sanitizeNetInput(raw);
    if (!net || net.seq <= this.lastReceivedSeq) return;
    this.lastReceivedSeq = net.seq;
    // While the match is held for the kill cam the guest is watching a replay: nothing it sends counts.
    if (!this.holding) this.guestQueue.push(net);
  }

  /** True between a round being decided and release(): the sim does not advance. */
  get isHolding(): boolean {
    return this.holding;
  }

  /** Both players have watched the kill cam: let the match go on. */
  release(): void {
    this.holding = false;
  }

  stepTick(hostInput: PlayerInput): { events: SimEvent[]; snapshot: GameSnapshot | null; replay: KillCamPacket | null } {
    if (this.holding) return { events: [], snapshot: null, replay: null };
    if (this.guestQueue.length > MAX_GUEST_QUEUE) {
      const dropCount = this.guestQueue.length - TRIM_GUEST_QUEUE_TO;
      const head = this.guestQueue[dropCount]!;
      const mergedPress: AbilitySlot[] = [];
      const mergedEx: AbilitySlot[] = [];
      let mergedCancel = false;
      for (let i = 0; i < dropCount; i++) {
        const dropped = this.guestQueue[i]!;
        if (dropped.press.length) {
          // Each press keeps its own modifier; of two presses of one slot the earlier counts (as in the sim's buffer).
          for (const slot of dropped.press) if (!mergedPress.includes(slot) && dropped.ex.includes(slot)) mergedEx.push(slot);
          mergedPress.push(...dropped.press);
        }
        if (dropped.cancel) mergedCancel = true;
      }
      if (mergedPress.length) {
        head.ex = [...mergedEx, ...head.ex.filter((slot) => !mergedPress.includes(slot))];
        head.press = [...mergedPress, ...head.press];
      }
      if (mergedCancel) head.cancel = true;
      this.guestQueue.splice(0, dropCount);
    }

    let guestInput: PlayerInput;
    const next = this.guestQueue.shift();
    if (next) {
      this.ackSeq = next.seq;
      guestInput = fromNetInput(next);
      this.lastGuestContinuous = {
        move: { ...guestInput.move },
        aim: { ...guestInput.aim },
        press: [],
        holdPrimary: guestInput.holdPrimary,
        cancel: false,
        ex: [],
        held: [...guestInput.held],
      };
    } else {
      guestInput = {
        move: { ...this.lastGuestContinuous.move },
        aim: { ...this.lastGuestContinuous.aim },
        press: [],
        holdPrimary: this.lastGuestContinuous.holdPrimary,
        cancel: false,
        ex: [],
        held: [...this.lastGuestContinuous.held],
      };
    }

    const inputs = slotInputs(this.state, this.guestSlot, hostInput, guestInput);
    if (this.state.phase === "fight") this.recorder.record(this.state, inputs);
    const events = step(this.state, inputs);
    this.pendingEvents.push(...events);

    const shouldSnap =
      this.state.tick % NET_SNAPSHOT_EVERY_TICKS === 0 || events.some((e) => CRITICAL_EVENTS.has(e.t));

    let snapshot: GameSnapshot | null = null;
    if (shouldSnap) {
      snapshot = {
        tick: this.state.tick,
        ackSeq: this.ackSeq,
        state: this.changedFields(),
        events: this.pendingEvents.splice(0),
        queueDepth: this.guestQueue.length,
      };
    }

    // A round was decided: hand out the replay of its last moments and hold the match while it is watched.
    let replay: KillCamPacket | null = null;
    if (events.some((e) => e.t === "roundEnd")) {
      const recorded = this.recorder.take();
      if (recorded) {
        replay = { tick: this.state.tick, ...recorded };
        this.holding = true;
        this.guestQueue.length = 0;
      }
    }
    return { events, snapshot, replay };
  }

  /** A copy of the state fields that changed since the last snapshot. */
  private changedFields(): Partial<MatchState> {
    const out: Record<string, unknown> = {};
    if (!this.sentInitial) {
      for (const [key, value] of Object.entries(this.state)) {
        if (key !== "config" && key !== "training") this.sent.set(key, JSON.stringify(value));
        out[key] = structuredClone(value);
      }
      this.sentInitial = true;
      return out as Partial<MatchState>;
    }
    for (const [key, value] of Object.entries(this.state)) {
      // The bots' memory goes too (co-op): the guest steps them in its prediction and must decide as the host does.
      if (key === "config" || key === "training") continue;
      if (Array.isArray(value) && value.length === 0 && this.sent.get(key) === "[]") continue;
      const json = JSON.stringify(value);
      if (this.sent.get(key) === json) continue;
      this.sent.set(key, json);
      out[key] = structuredClone(value);
    }
    return out as Partial<MatchState>;
  }
}

/** Guest prediction & reconciliation session (slot 1 in a duel, slot 2 in co-op). */
export class GuestSession {
  state: MatchState;
  readonly guestSlot: number;
  /**
   * The events of the last stepLocal's predicted tick. Only what the guest's own presses answer at once is read from
   * them (a refused press); everything else waits for the host's snapshot.
   */
  localEvents: SimEvent[] = [];
  private lastSnapTick = -1;
  private nextSeq = 1;
  private pendingInputs: NetInput[] = [];
  private remoteHold: PlayerInput;
  /** The latest authoritative state, without any prediction on top. */
  private lastAuth: MatchState;
  /** While >= 0 the host is holding the match at this tick (kill cam): nothing is predicted. */
  private frozenAt = -1;
  /** Ticks the host's champion has been predicted past the latest snapshot. */
  private remoteTicks = 0;
  private remoteCap = REMOTE_EXTRAPOLATION_TICKS;
  private emaQueue = TARGET_GUEST_QUEUE;
  private remoteStill: PlayerInput;

  constructor(cfg: OnlineMatchConfig) {
    this.state = buildOnlineMatch(cfg);
    this.guestSlot = guestSlotOf(cfg);
    this.lastAuth = structuredClone(this.state);
    const host = championOfSlot(this.state, HOST_SLOT);
    this.remoteHold = {
      move: { x: 0, z: 0 },
      aim: { x: host.x, z: host.z - 6 },
      press: [],
      holdPrimary: false,
      cancel: false,
      ex: [],
      held: [],
    };
    this.remoteStill = { ...this.remoteHold, move: { x: 0, z: 0 } };
  }

  get pendingCount(): number {
    return this.pendingInputs.length;
  }

  get frozen(): boolean {
    return this.frozenAt >= 0;
  }

  /** Gentle sim clock multiplier to keep the host's guest-input jitter buffer near TARGET_GUEST_QUEUE. */
  get clockScale(): number {
    if (this.frozenAt >= 0) return 1;
    const err = TARGET_GUEST_QUEUE - this.emaQueue;
    if (Math.abs(err) <= CLOCK_DEADZONE) return 1;
    const adj = (err - Math.sign(err) * CLOCK_DEADZONE) * CLOCK_GAIN;
    return 1 + Math.max(-MAX_CLOCK_ADJUST, Math.min(MAX_CLOCK_ADJUST, adj));
  }

  /**
   * The host decided a round at `tick` and holds the match there. Stop predicting (the prediction would run on
   * into the next round) until a snapshot from a later tick shows the host moving again.
   */
  freeze(tick: number): void {
    this.frozenAt = Math.max(tick, this.lastSnapTick);
    this.pendingInputs = [];
    this.state = structuredClone(this.lastAuth);
  }

  /** Predicts one tick with the local input. Returns the input to send, or null while the match is held. */
  stepLocal(localInput: PlayerInput): NetInput | null {
    this.localEvents = [];
    if (this.frozenAt >= 0) return null;
    const net = toNetInput(this.nextSeq++, localInput);
    this.pendingInputs.push(net);
    if (this.pendingInputs.length > MAX_PENDING_INPUTS) this.pendingInputs.shift();
    this.localEvents = this.state.phase !== "matchEnd" ? step(this.state, slotInputs(this.state, this.guestSlot, this.remoteInput(), localInput)) : [];
    return net;
  }

  private remoteInput(): PlayerInput {
    return this.remoteTicks++ < this.remoteCap ? this.remoteHold : this.remoteStill;
  }

  applySnapshot(snap: GameSnapshot): { events: SimEvent[]; authState: MatchState } | null {
    if (snap.tick <= this.lastSnapTick) return null;
    this.lastSnapTick = snap.tick;
    if (typeof snap.queueDepth === "number" && Number.isFinite(snap.queueDepth)) {
      this.emaQueue = this.emaQueue * (1 - QUEUE_EMA_ALPHA) + snap.queueDepth * QUEUE_EMA_ALPHA;
    }
    const auth = { ...this.lastAuth, ...snap.state } as MatchState;
    this.lastAuth = auth;
    if (this.frozenAt >= 0) {
      if (snap.tick <= this.frozenAt) {
        // Still held: show exactly what the host has.
        this.state = structuredClone(auth);
        return { events: snap.events, authState: auth };
      }
      this.frozenAt = -1;
    }
    this.pendingInputs = this.pendingInputs.filter((i) => i.seq > snap.ackSeq);

    const rebuilt = structuredClone(auth);
    const hostChamp = championOfSlot(auth, HOST_SLOT);
    this.remoteHold = {
      move: { ...hostChamp.move },
      aim: { ...hostChamp.aim },
      press: [],
      holdPrimary: false,
      cancel: false,
      ex: [],
      // A key the host holds to charge is predicted held on, as its aim is.
      held: [...hostChamp.held],
    };
    this.remoteStill = { ...this.remoteHold, move: { x: 0, z: 0 } };
    this.remoteCap = Math.min(MAX_REMOTE_EXTRAPOLATION_TICKS, Math.max(REMOTE_EXTRAPOLATION_TICKS, this.pendingInputs.length + REMOTE_STEP_SLACK));
    this.remoteTicks = 0;

    for (const pending of this.pendingInputs) {
      if (rebuilt.phase === "matchEnd") break;
      step(rebuilt, slotInputs(rebuilt, this.guestSlot, this.remoteInput(), fromNetInput(pending)));
    }

    this.state = rebuilt;
    return { events: snap.events, authState: auth };
  }
}
