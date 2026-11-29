// Host-authoritative netcode engine: Host runs the sim at 60 Hz and emits 20 Hz snapshots;
// Guest predicts its own champion locally and reconciles against authoritative snapshots.
//
// Snapshots are deltas: a top-level field of the match state is sent only when it changed since the previous
// snapshot (the obstacles and the floor are most of the state and rarely change). This relies on the channel
// being reliable and ordered, which the WebRTC data channel is.

import type { AbilitySlot, ArenaId, ChampionId } from "@smash/content";
import { NET_SNAPSHOT_EVERY_TICKS, sanitizeNetInput, type FloorDelta, type NetInput, type NetSnapshot } from "@smash/protocol";
import { championOfTeam, createMatch, step, type MatchState, type PlayerInput, type SimEvent } from "@smash/sim";
import { ReplayRecorder, isReplay, type Replay } from "./replay.ts";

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
}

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
  };
}

export function fromNetInput(net: NetInput): PlayerInput {
  return {
    move: { x: net.moveX, z: net.moveZ },
    aim: { x: net.aimX, z: net.aimZ },
    press: [...net.press],
    holdPrimary: net.holdPrimary,
    cancel: net.cancel,
  };
}

function buildOnlineMatch(cfg: OnlineMatchConfig): MatchState {
  return createMatch({
    seed: cfg.seed,
    mode: "duel",
    arena: cfg.arena,
    players: [
      { champion: cfg.hostChampion, controller: "human" },
      { champion: cfg.guestChampion, controller: "human" },
    ],
  });
}

/** Authoritative host session (Team 0). */
export class HostSession {
  readonly state: MatchState;
  private readonly guestQueue: NetInput[] = [];
  private lastReceivedSeq = 0;
  private ackSeq = 0;
  private lastGuestContinuous: PlayerInput;
  private readonly pendingEvents: SimEvent[] = [];
  private readonly recorder = new ReplayRecorder();
  private holding = false;
  /** JSON of each top-level state field as last sent: unchanged fields are left out of the next snapshot. */
  private readonly sent = new Map<string, string>();
  private sentFloorHp: number[] | null = null;
  private sentCrumbling = "";
  private sentInitial = false;

  constructor(cfg: OnlineMatchConfig) {
    this.state = buildOnlineMatch(cfg);
    const guest = championOfTeam(this.state, 1);
    this.lastGuestContinuous = {
      move: { x: 0, z: 0 },
      aim: { x: guest.x, z: guest.z + 6 },
      press: [],
      holdPrimary: false,
      cancel: false,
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
      let mergedCancel = false;
      for (let i = 0; i < dropCount; i++) {
        const dropped = this.guestQueue[i]!;
        if (dropped.press.length) mergedPress.push(...dropped.press);
        if (dropped.cancel) mergedCancel = true;
      }
      if (mergedPress.length) head.press = [...mergedPress, ...head.press];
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
      };
    } else {
      guestInput = {
        move: { ...this.lastGuestContinuous.move },
        aim: { ...this.lastGuestContinuous.aim },
        press: [],
        holdPrimary: this.lastGuestContinuous.holdPrimary,
        cancel: false,
      };
    }

    if (this.state.phase === "fight") this.recorder.record(this.state, [hostInput, guestInput]);
    const events = step(this.state, [hostInput, guestInput]);
    this.pendingEvents.push(...events);

    const shouldSnap =
      this.state.tick % NET_SNAPSHOT_EVERY_TICKS === 0 || events.some((e) => CRITICAL_EVENTS.has(e.t));

    let snapshot: GameSnapshot | null = null;
    if (shouldSnap) {
      const { state, floorPatch } = this.changedFields();
      snapshot = {
        tick: this.state.tick,
        ackSeq: this.ackSeq,
        state,
        events: this.pendingEvents.splice(0),
        queueDepth: this.guestQueue.length,
        ...(floorPatch ? { floorPatch } : {}),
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

  /** A copy of the state fields that changed since the last snapshot (plus compact tile-level floor deltas). */
  private changedFields(): { state: Partial<MatchState>; floorPatch?: FloorDelta } {
    const out: Record<string, unknown> = {};
    if (!this.sentInitial) {
      for (const [key, value] of Object.entries(this.state)) {
        if (key !== "config" && key !== "bots" && key !== "training" && key !== "floor") {
          this.sent.set(key, JSON.stringify(value));
        }
        out[key] = structuredClone(value);
      }
      this.sentFloorHp = [...this.state.floor.hp];
      this.sentCrumbling = JSON.stringify(this.state.floor.crumbling);
      this.sentInitial = true;
      return { state: out as Partial<MatchState> };
    }

    let floorPatch: FloorDelta | undefined;
    for (const [key, value] of Object.entries(this.state)) {
      if (key === "config" || key === "bots" || key === "training") continue;
      if (key === "floor") {
        const floor = this.state.floor;
        const prevHp = this.sentFloorHp!;
        const hpChanges: [number, number][] = [];
        for (let i = 0; i < floor.hp.length; i++) {
          const h = floor.hp[i]!;
          if (h !== prevHp[i]) {
            prevHp[i] = h;
            hpChanges.push([i, h]);
          }
        }
        const crumbJson = floor.crumbling.length === 0 && this.sentCrumbling === "[]" ? "[]" : JSON.stringify(floor.crumbling);
        const crumbChanged = crumbJson !== this.sentCrumbling;
        if (crumbChanged) this.sentCrumbling = crumbJson;
        if (hpChanges.length > 0 || crumbChanged) {
          floorPatch = {
            ...(hpChanges.length ? { hp: hpChanges } : {}),
            crumbling: structuredClone(floor.crumbling),
          };
        }
        continue;
      }
      if (Array.isArray(value) && value.length === 0 && this.sent.get(key) === "[]") continue;
      const json = JSON.stringify(value);
      if (this.sent.get(key) === json) continue;
      this.sent.set(key, json);
      out[key] = structuredClone(value);
    }
    return { state: out as Partial<MatchState>, floorPatch };
  }
}

/** Guest prediction & reconciliation session (Team 1). */
export class GuestSession {
  state: MatchState;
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
    this.lastAuth = structuredClone(this.state);
    const host = championOfTeam(this.state, 0);
    this.remoteHold = {
      move: { x: 0, z: 0 },
      aim: { x: host.x, z: host.z - 6 },
      press: [],
      holdPrimary: false,
      cancel: false,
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
    if (this.frozenAt >= 0) return null;
    const net = toNetInput(this.nextSeq++, localInput);
    this.pendingInputs.push(net);
    if (this.pendingInputs.length > MAX_PENDING_INPUTS) this.pendingInputs.shift();
    if (this.state.phase !== "matchEnd") {
      step(this.state, [this.remoteInput(), localInput]);
    }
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
    if (snap.floorPatch && typeof snap.floorPatch === "object") {
      const hp = [...this.lastAuth.floor.hp];
      if (Array.isArray(snap.floorPatch.hp)) {
        for (const entry of snap.floorPatch.hp) {
          if (!Array.isArray(entry) || entry.length !== 2) continue;
          const [tile, val] = entry;
          if (Number.isInteger(tile) && tile >= 0 && tile < hp.length && typeof val === "number" && Number.isFinite(val)) {
            hp[tile] = val;
          }
        }
      }
      const crumbling = Array.isArray(snap.floorPatch.crumbling) ? structuredClone(snap.floorPatch.crumbling) : this.lastAuth.floor.crumbling;
      auth.floor = { hp, crumbling };
    }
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
    const hostChamp = championOfTeam(auth, 0);
    this.remoteHold = {
      move: { ...hostChamp.move },
      aim: { ...hostChamp.aim },
      press: [],
      holdPrimary: false,
      cancel: false,
    };
    this.remoteStill = { ...this.remoteHold, move: { x: 0, z: 0 } };
    this.remoteCap = Math.min(MAX_REMOTE_EXTRAPOLATION_TICKS, Math.max(REMOTE_EXTRAPOLATION_TICKS, this.pendingInputs.length + REMOTE_STEP_SLACK));
    this.remoteTicks = 0;

    for (const pending of this.pendingInputs) {
      if (rebuilt.phase === "matchEnd") break;
      step(rebuilt, [this.remoteInput(), fromNetInput(pending)]);
    }

    this.state = rebuilt;
    return { events: snap.events, authState: auth };
  }
}
