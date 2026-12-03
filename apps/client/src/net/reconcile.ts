// Host-authoritative netcode engine: Host runs the sim at 60 Hz and emits 20 Hz snapshots;
// Guest predicts its own champion locally and reconciles against authoritative snapshots.
//
// Snapshots are deltas: a top-level field of the match state is sent only when it changed since the previous
// snapshot (the obstacles and the floor are most of the state and rarely change). This relies on the channel
// being reliable and ordered, which the WebRTC data channel is.

import { playableChampions, type ChampionId } from "@smash/content";
import { NET_SNAPSHOT_EVERY_TICKS, isMatchId, type OnlineMatchConfig, type NetInput, type NetSnapshot } from "@smash/protocol";
import { championOfSlot, createMatch, emptyInput, step, type MatchState, type PlayerInput, type SimEvent } from "@smash/sim";
import { RemoteInputBuffer, fromNetInput, toNetInput } from "./remoteInput.ts";
import { ReplayRecorder, isReplay, type Replay, type TickInputs } from "./replay.ts";

/** `state` holds only the top-level fields that changed since the previous snapshot. */
export type GameSnapshot = NetSnapshot<Partial<MatchState>, SimEvent>;

/**
 * Sent by the host when a round is decided: the last moments of the fight, for the kill cam.
 * `tick` is the tick that decided the round; the host holds the match there until it calls release().
 */
export interface KillCamPacket extends Replay {
  matchId: number;
  tick: number;
}

/** Shape check for a kill cam packet that arrived from the other peer. */
export function isKillCamPacket(raw: unknown): raw is KillCamPacket {
  return isReplay(raw) && "matchId" in raw && isMatchId(raw.matchId) && "tick" in raw && Number.isSafeInteger(raw.tick);
}

/** The host's player slot. */
export const HOST_SLOT = 0;
/** The guest's player slot: the other team in a duel, the host's team in co-op. */
export const guestSlotOf = (cfg: Pick<OnlineMatchConfig, "mode">): number => (cfg.mode === "coop" ? 2 : 1);

const CRITICAL_EVENTS = new Set<SimEvent["t"]>(["phase", "roundEnd", "matchEnd"]);
const MAX_PENDING_INPUTS = 60;
/**
 * The guest predicts remote champions past the latest snapshot, holding their last moves, then keeps them still.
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

function buildOnlineMatch(cfg: OnlineMatchConfig): MatchState {
  return createMatch({
    seed: cfg.seed,
    mode: "duel",
    arena: cfg.arena,
    players: cfg.champions.map((champion, slot) => cfg.mode === "coop" && slot % 2 === 1
      ? { champion, controller: "bot", difficulty: cfg.difficulty ?? "normal" }
      : { champion, controller: "human" }),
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

/** Authoritative host session (Team 0). */
export class HostSession {
  readonly state: MatchState;
  private readonly remoteInputs: (RemoteInputBuffer | null)[];
  private readonly pendingEvents: SimEvent[] = [];
  private readonly recorder = new ReplayRecorder();
  private holding = false;
  /** JSON of each top-level state field as last sent: unchanged fields are left out of the next snapshot. */
  private readonly sent = new Map<string, string>();
  private sentInitial = false;

  constructor(private readonly cfg: OnlineMatchConfig) {
    this.state = buildOnlineMatch(cfg);
    this.remoteInputs = cfg.champions.map((_, slot) => {
      if (slot === HOST_SLOT || this.state.config.players[slot]!.controller === "bot") return null;
      return new RemoteInputBuffer(cfg.matchId, { ...championOfSlot(this.state, slot).aim });
    });
  }

  pushInput(slot: number, raw: unknown): void {
    this.remoteInputs[slot]?.push(raw, this.holding);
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
    const inputs = this.remoteInputs.map((buffer, slot) => slot === HOST_SLOT ? hostInput : buffer?.next() ?? null);
    if (this.state.phase === "fight") this.recorder.record(this.state, inputs);
    const events = step(this.state, inputs);
    this.pendingEvents.push(...events);

    const shouldSnap =
      this.state.tick % NET_SNAPSHOT_EVERY_TICKS === 0 || events.some((e) => CRITICAL_EVENTS.has(e.t));

    let snapshot: GameSnapshot | null = null;
    if (shouldSnap) {
      snapshot = {
        matchId: this.cfg.matchId,
        tick: this.state.tick,
        inputAcks: this.remoteInputs.map((buffer) => buffer?.acknowledgement ?? null),
        state: this.changedFields(),
        events: this.pendingEvents.splice(0),
      };
    }

    // A round was decided: hand out the replay of its last moments and hold the match while it is watched.
    let replay: KillCamPacket | null = null;
    if (events.some((e) => e.t === "roundEnd")) {
      const recorded = this.recorder.take();
      if (recorded) {
        replay = { matchId: this.cfg.matchId, tick: this.state.tick, ...recorded };
        this.holding = true;
        for (const buffer of this.remoteInputs) buffer?.clear();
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

/** A client predicts its assigned slot and extrapolates all other champions from the last snapshot. */
export class GuestSession {
  state: MatchState;
  private lastSnapTick = -1;
  private nextSeq = 1;
  private pendingInputs: NetInput[] = [];
  localEvents: SimEvent[] = [];
  private remoteHold: TickInputs = [];
  /** The latest authoritative state, without any prediction on top. */
  private lastAuth: MatchState;
  /** While >= 0 the host is holding the match at this tick (kill cam): nothing is predicted. */
  private frozenAt = -1;
  /** Ticks remote champions have been predicted past the latest snapshot. */
  private remoteTicks = 0;
  private remoteCap = REMOTE_EXTRAPOLATION_TICKS;
  private emaQueue = TARGET_GUEST_QUEUE;
  private remoteStill: TickInputs = [];
  private lastReplayTick = -1;

  constructor(private readonly cfg: OnlineMatchConfig, private readonly localSlot: number) {
    this.state = buildOnlineMatch(cfg);
    if (!Number.isInteger(localSlot) || localSlot <= 0 || localSlot >= cfg.champions.length || this.state.config.players[localSlot]?.controller !== "human") {
      throw new RangeError("The guest needs an assigned remote player slot");
    }
    this.lastAuth = structuredClone(this.state);
    this.updateRemoteInputs(this.state);
  }

  private updateRemoteInputs(state: MatchState): void {
    this.remoteHold = state.config.players.map((player, slot) => {
      if (player.controller === "bot") return null;
      const champion = championOfSlot(state, slot);
      return { ...emptyInput(), aim: { ...champion.aim }, held: [...champion.held], move: { ...champion.move } };
    });
    this.remoteStill = this.remoteHold.map((input) => input && { ...emptyInput(), aim: input.aim });
    this.remoteTicks = 0;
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
  freeze(packet: unknown): packet is KillCamPacket {
    if (!isKillCamPacket(packet) || packet.matchId !== this.cfg.matchId ||
        packet.tick < this.lastSnapTick || packet.tick <= this.lastReplayTick) return false;
    this.lastReplayTick = packet.tick;
    this.frozenAt = packet.tick;
    this.pendingInputs = [];
    this.state = structuredClone(this.lastAuth);
    return true;
  }

  /** Predicts one tick with the local input. Returns the input to send, or null while the match is held. */
  stepLocal(localInput: PlayerInput): NetInput | null {
    this.localEvents = [];
    if (this.frozenAt >= 0) return null;
    const net = toNetInput(this.cfg.matchId, this.nextSeq++, localInput);
    this.pendingInputs.push(net);
    if (this.pendingInputs.length > MAX_PENDING_INPUTS) this.pendingInputs.shift();
    if (this.state.phase !== "matchEnd") {
      this.localEvents = step(this.state, this.predictionInputs(localInput));
    }
    return net;
  }

  private predictionInputs(local: PlayerInput): TickInputs {
    const remote = this.remoteTicks++ < this.remoteCap ? this.remoteHold : this.remoteStill;
    return remote.map((input, slot) => slot === this.localSlot ? local : input);
  }

  applySnapshot(snap: GameSnapshot): { events: SimEvent[]; authState: MatchState } | null {
    if (snap?.matchId !== this.cfg.matchId || !Number.isSafeInteger(snap.tick) || snap.tick <= this.lastSnapTick ||
        !snap.state || typeof snap.state !== "object" || !Array.isArray(snap.events)) return null;
    const ack = snap.inputAcks?.[this.localSlot];
    if (!ack || !Number.isSafeInteger(ack.seq) || ack.seq < 0 || !Number.isSafeInteger(ack.queueDepth) || ack.queueDepth < 0) return null;
    this.lastSnapTick = snap.tick;
    this.emaQueue = this.emaQueue * (1 - QUEUE_EMA_ALPHA) + ack.queueDepth * QUEUE_EMA_ALPHA;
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
    this.pendingInputs = this.pendingInputs.filter((i) => i.seq > ack.seq);

    const rebuilt = structuredClone(auth);
    this.updateRemoteInputs(auth);
    this.remoteCap = Math.min(MAX_REMOTE_EXTRAPOLATION_TICKS, Math.max(REMOTE_EXTRAPOLATION_TICKS, this.pendingInputs.length + REMOTE_STEP_SLACK));

    for (const pending of this.pendingInputs) {
      if (rebuilt.phase === "matchEnd") break;
      step(rebuilt, this.predictionInputs(fromNetInput(pending)));
    }

    this.state = rebuilt;
    return { events: snap.events, authState: auth };
  }
}
