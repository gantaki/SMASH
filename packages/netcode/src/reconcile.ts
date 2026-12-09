// Authoritative netcode engine: whoever runs the match (the server, ADR 0051, or a P2P host, ADR 0003) runs the sim
// at 60 Hz and emits 20 Hz snapshots; each player predicts its own champion and reconciles against the snapshots.
//
// MatchHost runs the match from the players' commands; a SnapshotStream turns its ticks into snapshots for one
// recipient (the server keeps one per player, so a slow link holds back only its own player's snapshots).
// HostSession is the P2P host: a MatchHost that also plays slot 0 itself, with one stream to its guest.
//
// Snapshots are deltas: a patch of what changed since the previous snapshot, down to the field of a unit
// (statePatch.ts; the obstacles and the floor are most of the state and rarely change). Each names the snapshot it
// builds on (`base`); a guest that missed one asks for a full snapshot (`resync`) and waits for it.

import { playableChampions, type ChampionId } from "@smash/content";
import { NET_SNAPSHOT_EVERY_TICKS, type OnlineMatchConfig, type NetInput, type NetSnapshot } from "@smash/protocol";
import { championOfSlot, createMatch, emptyInput, step, type MatchState, type PlayerInput, type SimEvent } from "@smash/sim";
import { RemoteInputBuffer, fromNetInput, toNetInput } from "./remoteInput.ts";
import { applyStatePatch, diffState, type StatePatch } from "./statePatch.ts";

/**
 * A full snapshot (`base` -1) holds every field of the state in `state`; a delta holds in `state` the patch from the
 * snapshot of tick `base`.
 */
export type GameSnapshot = NetSnapshot<Partial<MatchState> | StatePatch, SimEvent>;

/** The last snapshot travels reliably because a frozen match may never produce another delta. */
export const isFinalSnapshot = (snap: GameSnapshot): boolean => snap.base === -1 && snap.state.phase === "matchEnd";

/**
 * Never sent: the guest builds `config` and `training` itself from the match config, and never reads the bots' memory
 * (`bots`): it carries the bots on with their last command, as it does the other players (ADR 0061).
 */
const UNSENT_FIELDS: ReadonlySet<string> = new Set(["config", "training", "bots"]);

/** What each player slot held during one tick: what the guest predicts every champion but its own to do. */
type TickInputs = (PlayerInput | null)[];

/** The host's player slot. */
export const HOST_SLOT = 0;
/** The guest's player slot: the other team in a duel, the host's team in co-op. */
export const guestSlotOf = (cfg: Pick<OnlineMatchConfig, "mode">): number => (cfg.mode === "coop" ? 2 : 1);

/**
 * Sent at once, not on the next snapshot tick. A death too: it slows the game (render/feel.ts), the host at once, and
 * the guest, which slows from the snapshots, must learn of it before the host's slowed ticks hold it back.
 */
const CRITICAL_EVENTS = new Set<SimEvent["t"]>(["phase", "roundEnd", "matchEnd", "death"]);
const MAX_PENDING_INPUTS = 60;
/**
 * The guest predicts remote champions past the latest snapshot, holding their last moves, then keeps them still.
 * The cap adapts to round-trip time so steady movement neither stalls between snapshots nor steps back on arrival:
 * the ticks it replays (the round trip) plus the wait for the next snapshot and a late one's jitter (150 ms). Too
 * tight, a champion running steadily stops in the prediction whenever a snapshot is a little late, and its run is
 * drawn as a stutter (walk, idle, run again): a ceiling of 4 ticks over the replay, at most 14, stopped every remote
 * champion between every two snapshots at a round trip over 230 ms. The ceiling only bounds how
 * far a champion is carried on through a real stall of the link (two thirds of a second).
 */
const REMOTE_EXTRAPOLATION_TICKS = 4;
const REMOTE_STEP_SLACK = NET_SNAPSHOT_EVERY_TICKS + 6;
const MAX_REMOTE_EXTRAPOLATION_TICKS = 40;
/** A prediction plays every slot's input, the bots' included (ADR 0061). */
const PREDICTION = { botsPlayInputs: true } as const;
/** Target buffered guest inputs on the host and gentle guest clock sync parameters. */
const TARGET_GUEST_QUEUE = 2;
const QUEUE_EMA_ALPHA = 0.25;
const CLOCK_DEADZONE = 0.6;
const CLOCK_GAIN = 0.018;
const MAX_CLOCK_ADJUST = 0.025;

/** A bot plays this slot: one of `bots` (the server's rooms), else an odd slot of a P2P co-op room. */
export const isBotSlot = (cfg: Pick<OnlineMatchConfig, "mode" | "bots">, slot: number): boolean =>
  cfg.bots ? cfg.bots.includes(slot) : cfg.mode === "coop" && slot % 2 === 1;

function buildOnlineMatch(cfg: OnlineMatchConfig): MatchState {
  return createMatch({
    seed: cfg.seed,
    mode: "duel",
    arena: cfg.arena,
    players: cfg.champions.map((champion, slot) => isBotSlot(cfg, slot)
      ? { champion, controller: "bot", difficulty: cfg.difficulty ?? "normal" }
      : { champion, controller: "human" }),
  });
}

/**
 * Co-op: the bots play two champions neither player picked (any two when fewer are free). Randomness outside
 * the sim, on the host only; the picks travel in matchStart.
 */
export function pickCoopBots(taken: readonly ChampionId[], random: () => number): ChampionId[] {
  return pickBots(taken, 2, random);
}

/** `count` champions for bots, none of them taken while enough are free (any otherwise), none twice while it can be. */
export function pickBots(taken: readonly ChampionId[], count: number, random: () => number): ChampionId[] {
  const roster = playableChampions.map((c) => c.id as ChampionId);
  const free = roster.filter((id) => !taken.includes(id));
  const pool = free.length >= count ? free : roster;
  const out: ChampionId[] = [];
  const bag = [...pool];
  for (let i = 0; i < count; i++) {
    const at = Math.floor(random() * bag.length);
    out.push(bag.length ? bag.splice(at, 1)[0]! : pool[0]!);
  }
  return out;
}

/** Runs an online match from the players' commands: the slots in `localSlots` are played by the caller's input. */
export class MatchHost {
  readonly state: MatchState;
  private readonly remoteInputs: (RemoteInputBuffer | null)[];

  constructor(readonly cfg: OnlineMatchConfig, private readonly localSlots: readonly number[] = []) {
    this.state = buildOnlineMatch(cfg);
    this.remoteInputs = cfg.champions.map((_, slot) => {
      if (localSlots.includes(slot) || this.state.config.players[slot]!.controller === "bot") return null;
      return new RemoteInputBuffer(cfg.matchId, { ...championOfSlot(this.state, slot).aim });
    });
  }

  /** The slots whose commands come over the network. */
  get remoteSlots(): number[] {
    return this.remoteInputs.flatMap((buffer, slot) => (buffer ? [slot] : []));
  }

  /** A remote player's commands as the match plays them: how many wait, and the ticks so far that found none. */
  inputStats(slot: number): { queue: number; starved: number } | null {
    const buffer = this.remoteInputs[slot];
    return buffer ? { queue: buffer.acknowledgement.queueDepth, starved: buffer.starved } : null;
  }

  pushInput(slot: number, raw: unknown): void {
    this.remoteInputs[slot]?.push(raw);
  }

  /**
   * The player of a remote slot starts its commands over (a page loaded again counts them from 1): what came before
   * is forgotten, and the champion stands still, aiming where it aimed, until the first new command.
   */
  resetInput(slot: number): void {
    if (!this.remoteInputs[slot]) return;
    this.remoteInputs[slot] = new RemoteInputBuffer(this.cfg.matchId, { ...championOfSlot(this.state, slot).aim });
  }

  /** The last command played and those waiting, by slot (null where no command comes over the network). */
  acks(): GameSnapshot["inputAcks"] {
    return this.remoteInputs.map((buffer) => buffer?.acknowledgement ?? null);
  }

  /** One tick. `local`: the input of each local slot, by slot. */
  step(local: Readonly<Record<number, PlayerInput>> = {}): SimEvent[] {
    const inputs = this.remoteInputs.map((buffer, slot) =>
      this.localSlots.includes(slot) ? (local[slot] ?? emptyInput()) : (buffer?.next() ?? null));
    return step(this.state, inputs);
  }
}

/**
 * The snapshots of one match for one recipient. Each is a patch from the last one sent to it; a recipient that missed
 * one asks for a full one (`requestFull`).
 */
export class SnapshotStream {
  private readonly pendingEvents: SimEvent[] = [];
  /** The state as last sent, and its tick: the next snapshot is a patch from it. Null: the next one is full. */
  private lastSent: MatchState | null = null;
  private lastSentTick = -1;
  /** A snapshot fell due while the link was busy: the next tick it is clear sends one. */
  private snapshotOwed = false;
  /** Ticks so far that held back a snapshot due (NetMeter.ts). */
  heldTicks = 0;

  constructor(private readonly matchId: number) {}

  /** The recipient missed a snapshot (it asked with `resync`): the next one is full. */
  requestFull(): void {
    this.lastSent = null;
    this.snapshotOwed = true;
  }

  /** A full snapshot of the state as it is, whatever the tick: for a player back after its match ended (ADR 0055). */
  fullNow(state: MatchState, inputAcks: GameSnapshot["inputAcks"]): GameSnapshot {
    this.pendingEvents.length = 0;
    this.lastSent = structuredClone(state);
    this.lastSentTick = state.tick;
    this.snapshotOwed = false;
    return { matchId: this.matchId, tick: state.tick, base: -1, inputAcks, state: allFields(state), events: [] };
  }

  /**
   * After each tick. `canSend`: false while the link to the recipient is still carrying earlier snapshots. A snapshot
   * due then is held, not queued behind them: the next tick the link is clear sends one with everything since the last
   * that went (the fields that changed and every event), so a link slower than the snapshots costs a lower snapshot
   * rate, never a delay that grows for the rest of the match. `sent`: the state as it is now, cloned (a caller with
   * several streams clones it once a tick for all of them).
   */
  afterTick(
    state: MatchState,
    events: readonly SimEvent[],
    inputAcks: GameSnapshot["inputAcks"],
    canSend = true,
    sent: () => MatchState = () => structuredClone(state),
  ): GameSnapshot | null {
    this.pendingEvents.push(...events);
    if (events.some((e) => e.t === "matchEnd")) this.requestFull();
    if (this.lastSentTick === state.tick && !this.snapshotOwed && !this.pendingEvents.length) return null;
    const shouldSnap = this.snapshotOwed ||
      state.tick % NET_SNAPSHOT_EVERY_TICKS === 0 || events.some((e) => CRITICAL_EVENTS.has(e.t));
    // A final full state has its own reliable path. A busy fast channel must not hold it past the match's lifetime.
    this.snapshotOwed = shouldSnap && !canSend && state.phase !== "matchEnd";
    if (this.snapshotOwed) this.heldTicks++;
    if (!shouldSnap || this.snapshotOwed) return null;
    const full = this.lastSent === null;
    const snapshot: GameSnapshot = {
      matchId: this.matchId,
      tick: state.tick,
      base: full ? -1 : this.lastSentTick,
      inputAcks,
      state: full ? allFields(state) : structuredClone(diffState(this.lastSent!, state, UNSENT_FIELDS)),
      events: this.pendingEvents.splice(0),
    };
    this.lastSent = sent();
    this.lastSentTick = state.tick;
    return snapshot;
  }
}

function allFields(state: MatchState): Partial<MatchState> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) if (!UNSENT_FIELDS.has(key)) out[key] = structuredClone(value);
  return out as Partial<MatchState>;
}

/** The P2P host (ADR 0003): plays slot 0 itself and sends one stream of snapshots to its guest. */
export class HostSession {
  private readonly host: MatchHost;
  private readonly stream: SnapshotStream;

  constructor(cfg: OnlineMatchConfig) {
    this.host = new MatchHost(cfg, [HOST_SLOT]);
    this.stream = new SnapshotStream(cfg.matchId);
  }

  get state(): MatchState {
    return this.host.state;
  }

  /** Ticks so far that held back a snapshot due (NetMeter.ts). */
  get heldTicks(): number {
    return this.stream.heldTicks;
  }

  /** A guest missed a snapshot (it asked with `resync`): the next one is full. */
  requestFull(): void {
    this.stream.requestFull();
  }

  inputStats(slot: number): { queue: number; starved: number } | null {
    return this.host.inputStats(slot);
  }

  pushInput(slot: number, raw: unknown): void {
    this.host.pushInput(slot, raw);
  }

  /** `canSend`: SnapshotStream.afterTick. */
  stepTick(hostInput: PlayerInput, canSend = true): { events: SimEvent[]; snapshot: GameSnapshot | null } {
    const events = this.host.step({ [HOST_SLOT]: hostInput });
    return { events, snapshot: this.stream.afterTick(this.host.state, events, this.host.acks(), canSend) };
  }
}

/** A player predicts its own slot and extrapolates all other champions from the last snapshot. */
export class GuestSession {
  private predicted: MatchState;
  /**
   * Snapshots were applied since the prediction was last rebuilt: it is rebuilt (the state rewound to the latest
   * snapshot and the pending commands replayed) once, when next read, however many came in between (ADR 0061).
   */
  private stale = false;
  private lastSnapTick = -1;
  private nextSeq = 1;
  private pendingInputs: NetInput[] = [];
  localEvents: SimEvent[] = [];
  private remoteHold: TickInputs = [];
  /** The latest authoritative state, without any prediction on top. */
  private lastAuth: MatchState;
  /** Ticks remote champions have been predicted past the latest snapshot. */
  private remoteTicks = 0;
  private remoteCap = REMOTE_EXTRAPOLATION_TICKS;
  private emaQueue = TARGET_GUEST_QUEUE;
  private remoteStill: TickInputs = [];
  private missedSnapshot = false;
  /** Snapshots so far that could not be applied: one before them was missed (NetMeter.ts). */
  missedCount = 0;
  /**
   * The host has played the ticks of our commands up to this one already, on the command it held (RemoteInputBuffer):
   * a page held up long enough runs them after the snapshot that says so, and they are in its state. They are sent
   * (the host drops them as late) but not predicted again.
   */
  private playedThrough = 0;
  /** Presses of commands not predicted (`playedThrough`): the host carries them on to the next command, and so do we. */
  private carried: { press: PlayerInput["press"][number][]; ex: PlayerInput["ex"][number][]; cancel: boolean } | null = null;

  constructor(private readonly cfg: OnlineMatchConfig, private readonly localSlot: number) {
    this.predicted = buildOnlineMatch(cfg);
    if (!Number.isInteger(localSlot) || localSlot < 0 || localSlot >= cfg.champions.length || this.predicted.config.players[localSlot]?.controller !== "human") {
      throw new RangeError("The player needs a human slot of the match");
    }
    this.lastAuth = structuredClone(this.predicted);
    this.updateRemoteInputs(this.predicted);
  }

  /** The predicted state: the latest snapshot with the pending commands replayed on it. */
  get state(): MatchState {
    if (this.stale) this.rebuild();
    return this.predicted;
  }

  /**
   * Every champion but the player's own (the other players and the bots alike) is carried on with the command it last
   * played: the bots' minds run on the server only, never in a prediction (ADR 0061).
   */
  private updateRemoteInputs(state: MatchState): void {
    this.remoteHold = state.config.players.map((_, slot) => {
      const champion = championOfSlot(state, slot);
      return { ...emptyInput(), aim: { ...champion.aim }, held: [...champion.held], move: { ...champion.move } };
    });
    this.remoteStill = this.remoteHold.map((input) => input && { ...emptyInput(), aim: input.aim });
    this.remoteTicks = 0;
  }

  /** A snapshot was missed: deltas cannot be applied until a full one comes (the client asks with `resync`). */
  get needsFull(): boolean {
    return this.missedSnapshot;
  }

  get pendingCount(): number {
    return this.pendingInputs.length;
  }

  /** Gentle sim clock multiplier to keep the host's guest-input jitter buffer near TARGET_GUEST_QUEUE. */
  get clockScale(): number {
    const err = TARGET_GUEST_QUEUE - this.emaQueue;
    if (Math.abs(err) <= CLOCK_DEADZONE) return 1;
    const adj = (err - Math.sign(err) * CLOCK_DEADZONE) * CLOCK_GAIN;
    return 1 + Math.max(-MAX_CLOCK_ADJUST, Math.min(MAX_CLOCK_ADJUST, adj));
  }

  /** Predicts one tick with the local input. Returns the input to send. */
  stepLocal(localInput: PlayerInput): NetInput {
    this.localEvents = [];
    const seq = this.nextSeq++;
    if (seq <= this.playedThrough) {
      const c = (this.carried ??= { press: [], ex: [], cancel: false });
      for (const slot of localInput.press) if (!c.press.includes(slot)) c.press.push(slot);
      for (const slot of localInput.ex) if (!c.ex.includes(slot)) c.ex.push(slot);
      c.cancel ||= localInput.cancel;
      return toNetInput(this.cfg.matchId, seq, localInput);
    }
    if (this.carried) {
      const c = this.carried;
      this.carried = null;
      localInput = {
        ...localInput,
        press: [...c.press, ...localInput.press.filter((slot) => !c.press.includes(slot))],
        ex: [...c.ex, ...localInput.ex.filter((slot) => !c.ex.includes(slot))],
        cancel: c.cancel || localInput.cancel,
      };
    }
    // Rebuilt first, if a snapshot came: the replay must not take in this command, which is stepped below.
    const state = this.state;
    const net = toNetInput(this.cfg.matchId, seq, localInput);
    this.pendingInputs.push(net);
    if (this.pendingInputs.length > MAX_PENDING_INPUTS) this.pendingInputs.shift();
    if (state.phase !== "matchEnd") {
      this.localEvents = step(state, this.predictionInputs(localInput), PREDICTION);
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
    const full = snap.base === -1;
    if (!full && snap.base !== this.lastSnapTick) {
      this.missedSnapshot = true;
      this.missedCount++;
      return null;
    }
    this.missedSnapshot = false;
    this.lastSnapTick = snap.tick;
    this.emaQueue = this.emaQueue * (1 - QUEUE_EMA_ALPHA) + ack.queueDepth * QUEUE_EMA_ALPHA;
    const auth = full
      ? { ...this.lastAuth, ...(snap.state as Partial<MatchState>) } as MatchState
      : applyStatePatch(this.lastAuth, snap.state as StatePatch);
    this.lastAuth = auth;
    this.pendingInputs = this.pendingInputs.filter((i) => i.seq > ack.seq);
    // The latest word, not the highest: a host that takes up a longer delay plays some commands after all.
    this.playedThrough = ack.seq;

    this.stale = true;
    return { events: snap.events, authState: auth };
  }

  /** Rewinds to the latest snapshot and replays the commands it has not played yet. */
  private rebuild(): void {
    this.stale = false;
    const auth = this.lastAuth;
    const rebuilt = structuredClone(auth);
    this.updateRemoteInputs(auth);
    this.remoteCap = Math.min(MAX_REMOTE_EXTRAPOLATION_TICKS, Math.max(REMOTE_EXTRAPOLATION_TICKS, this.pendingInputs.length + REMOTE_STEP_SLACK));
    for (const pending of this.pendingInputs) {
      if (rebuilt.phase === "matchEnd") break;
      step(rebuilt, this.predictionInputs(fromNetInput(pending)), PREDICTION);
    }
    this.predicted = rebuilt;
  }
}
