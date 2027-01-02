// Authoritative netcode engine: whoever runs the match (the server, ADR 0051, or a P2P host, ADR 0003) runs the sim
// at 60 Hz and emits 20 Hz snapshots; each player predicts its own champion and reconciles against the snapshots.
//
// MatchHost runs the match from the players' commands; a SnapshotStream turns its ticks into snapshots for one
// recipient (the server keeps one per player, so a slow link holds back only its own player's snapshots).
// HostSession is the P2P host: a MatchHost that also plays slot 0 itself, with one stream to its guest.
//
// Snapshots are deltas: a patch of what changed since an earlier snapshot, down to the field of a unit
// (statePatch.ts; the obstacles and the floor are most of the state and rarely change). Each names the snapshot it
// builds on (`base`). Over a reliable, ordered link (a P2P room) that is the previous one sent. The server sends them
// unreliably and unordered (ADR 0063): each builds on the newest snapshot the player says it has applied (the tick
// rides on its commands), so a lost one is simply passed over, and every event since that snapshot rides again until
// the player has it. A guest that cannot apply a delta still asks for a full snapshot (`resync`) and waits for it.

import { playableChampions, type ChampionId } from "@smash/content";
import { NET_SNAPSHOT_EVERY_TICKS, type OnlineMatchConfig, type NetInput, type NetSnapshot } from "@smash/protocol";
import { championOfSlot, createMatch, emptyInput, plannedWalk, step, type MatchState, type PlayerInput, type SimEvent } from "@smash/sim";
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
/**
 * Applied snapshots a guest keeps to apply later deltas on: more than the server keeps to build them on (ACKED_HISTORY),
 * so a delta it builds can always be applied.
 */
const AUTH_HISTORY = 40;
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
    botsWalkAhead: true,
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
 * What a stream's deltas build on. "sent": the last snapshot sent, for a link that loses nothing and keeps the order
 * (a P2P room's channel). "acked": the newest snapshot the recipient says it has applied (`ack`), for a link that may
 * lose or reorder them (the server's, ADR 0063); every event since that snapshot is sent again, with its tick.
 */
export type SnapshotBaseline = "sent" | "acked";

/**
 * The sent states an "acked" stream keeps to build on, by tick: a second and a half of snapshots. An acknowledgement
 * older than that (a link stalled for longer) finds none, and the next snapshot is full.
 */
const ACKED_HISTORY = 32;
/** The events an "acked" stream keeps for a recipient that has acknowledged none of them (a dead link): the latest. */
const MAX_EVENT_LOG = 512;
/**
 * An "acked" stream's link is backed up when its oldest unconfirmed snapshot has waited longer than the quickest
 * confirmation lately seen by more than this, in milliseconds. A single lost snapshot never trips it: the next one's
 * confirmation comes a snapshot later and stands for both.
 */
export const ACK_SLACK_MS = 150;
/** While the link is backed up, an "acked" stream sends one snapshot in this many ticks (5 a second), not every one. */
export const BACKED_UP_EVERY_TICKS = 12;
/**
 * The confirmations whose lag gives the link's quickest (a minimum over the last ten seconds of snapshots). Lags are
 * measured on the clock, not in ticks: a paused fight or the slow motion of a death stops or slows the ticks, never
 * the network.
 */
const ACK_LAG_WINDOW = 200;

/**
 * The snapshots of one match for one recipient. Each is a patch from an earlier one (SnapshotBaseline); a recipient
 * that cannot apply one asks for a full one (`requestFull`).
 */
export class SnapshotStream {
  /** Events not yet known to be with the recipient, with the tick each happened on. */
  private readonly pendingEvents: { tick: number; event: SimEvent }[] = [];
  /** The state as last sent, and its tick: a "sent" stream's next snapshot is a patch from it. Null: the next one is full. */
  private lastSent: MatchState | null = null;
  private lastSentTick = -1;
  /** An "acked" stream's sent states, by tick, oldest first, with when each went (`clock`). */
  private readonly sentStates = new Map<number, { state: MatchState; at: number }>();
  /** The newest snapshot the recipient has applied, -1 for none (or none it can still build on). */
  private ackedTick = -1;
  /** A snapshot fell due while the link was busy: the next tick it is clear sends one. */
  private snapshotOwed = false;
  /** Ticks so far that held back a snapshot due (NetMeter.ts). */
  heldTicks = 0;
  /** How many milliseconds each recent confirmation came after the snapshot it confirms, oldest first (ACK_LAG_WINDOW). */
  private readonly ackLags: number[] = [];
  /** Snapshots held back because the link was backed up (`backedUp`), so far. */
  backedUpTicks = 0;

  /** `clock`: milliseconds, for how long confirmations take (`backedUp`); the server gives a monotonic one. */
  constructor(
    private readonly matchId: number,
    private readonly baseline: SnapshotBaseline = "sent",
    private readonly clock: () => number = Date.now,
  ) {}

  /** The recipient cannot apply our deltas (it asked with `resync`): the next one is full. */
  requestFull(): void {
    this.lastSent = null;
    this.ackedTick = -1;
    this.sentStates.clear();
    this.snapshotOwed = true;
  }

  /**
   * An "acked" stream's link is backed up: the oldest snapshot not yet confirmed has waited longer than confirmations
   * take on this link (the quickest lately) and ACK_SLACK_MS more. Snapshots then queue somewhere on the way, out of
   * the sender's sight (SCTP keeps its own queue below the data channel's `bufferedAmount`), and each one sent would
   * reach the player later than the last and grow the next delta: so the stream sends fewer until the confirmations
   * catch up (ADR 0064).
   */
  backedUp(): boolean {
    if (this.baseline !== "acked" || this.ackLags.length === 0) return false;
    for (const [t, sent] of this.sentStates) {
      if (t > this.ackedTick) return this.clock() - sent.at > Math.min(...this.ackLags) + ACK_SLACK_MS;
    }
    return false;
  }

  /**
   * An "acked" stream: the recipient has applied the snapshot of `tick`. Later deltas build on it, and the events up to
   * it are not sent again. One this stream did not send, or older than the last, is ignored.
   */
  ack(tick: number): void {
    if (this.baseline !== "acked" || !Number.isSafeInteger(tick) || tick <= this.ackedTick) return;
    const sent = this.sentStates.get(tick);
    if (!sent) return;
    this.ackLags.push(this.clock() - sent.at);
    if (this.ackLags.length > ACK_LAG_WINDOW) this.ackLags.shift();
    this.confirm(tick);
  }

  /** The recipient has the snapshot of `tick`: later deltas build on it, the events up to it are not sent again. */
  private confirm(tick: number): void {
    this.ackedTick = tick;
    for (const t of this.sentStates.keys()) {
      if (t >= tick) break;
      this.sentStates.delete(t);
    }
    this.dropEventsThrough(tick);
  }

  private dropEventsThrough(tick: number): void {
    let n = 0;
    while (n < this.pendingEvents.length && this.pendingEvents[n]!.tick <= tick) n++;
    this.pendingEvents.splice(0, n);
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
    for (const event of events) this.pendingEvents.push({ tick: state.tick, event });
    if (this.pendingEvents.length > MAX_EVENT_LOG) this.pendingEvents.splice(0, this.pendingEvents.length - MAX_EVENT_LOG);
    if (events.some((e) => e.t === "matchEnd")) this.requestFull();
    const unsentEvents = this.pendingEvents.length > 0 && this.pendingEvents[this.pendingEvents.length - 1]!.tick > this.lastSentTick;
    if (this.lastSentTick === state.tick && !this.snapshotOwed && !unsentEvents) return null;
    const shouldSnap = this.snapshotOwed ||
      state.tick % NET_SNAPSHOT_EVERY_TICKS === 0 || events.some((e) => CRITICAL_EVENTS.has(e.t));
    // A backed-up link (`backedUp`) still gets a snapshot now and then: one may be all that reaches the player, and its
    // confirmation is what ends the wait.
    const paced = shouldSnap && canSend && this.backedUp() && state.tick - this.lastSentTick < BACKED_UP_EVERY_TICKS;
    if (paced) this.backedUpTicks++;
    // A final full state has its own reliable path. A busy fast channel must not hold it past the match's lifetime.
    this.snapshotOwed = shouldSnap && (!canSend || paced) && state.phase !== "matchEnd";
    if (this.snapshotOwed) this.heldTicks++;
    if (!shouldSnap || this.snapshotOwed) return null;
    return this.baseline === "acked" ? this.ackedSnapshot(state, inputAcks, sent) : this.sentSnapshot(state, inputAcks, sent);
  }

  private sentSnapshot(state: MatchState, inputAcks: GameSnapshot["inputAcks"], sent: () => MatchState): GameSnapshot {
    const full = this.lastSent === null;
    const snapshot: GameSnapshot = {
      matchId: this.matchId,
      tick: state.tick,
      base: full ? -1 : this.lastSentTick,
      inputAcks,
      state: full ? allFields(state) : structuredClone(diffState(this.lastSent!, state, UNSENT_FIELDS)),
      events: this.pendingEvents.splice(0).map((e) => e.event),
    };
    this.lastSent = sent();
    this.lastSentTick = state.tick;
    return snapshot;
  }

  private ackedSnapshot(state: MatchState, inputAcks: GameSnapshot["inputAcks"], sent: () => MatchState): GameSnapshot {
    const base = this.ackedTick >= 0 ? this.sentStates.get(this.ackedTick)?.state : undefined;
    const snapshot: GameSnapshot = {
      matchId: this.matchId,
      tick: state.tick,
      base: base ? this.ackedTick : -1,
      inputAcks,
      state: base ? structuredClone(diffState(base, state, UNSENT_FIELDS)) : allFields(state),
      events: this.pendingEvents.map((e) => e.event),
      eventTicks: this.pendingEvents.map((e) => e.tick),
    };
    this.sentStates.set(state.tick, { state: sent(), at: this.clock() });
    while (this.sentStates.size > ACKED_HISTORY) this.sentStates.delete(this.sentStates.keys().next().value!);
    this.lastSentTick = state.tick;
    // The final snapshot goes over the reliable path (isFinalSnapshot): the recipient will have it, and the match is
    // frozen, so nothing after it builds on anything.
    if (isFinalSnapshot(snapshot)) this.confirm(state.tick);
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
  /**
   * The authoritative states of the snapshots applied lately, by tick, oldest first: a delta builds on one of them, not
   * always the latest (the server's builds on the newest we had told it of, ADR 0063). Shared with each other where
   * unchanged (applyStatePatch builds anew only what a patch changes), so keeping them costs little.
   */
  private readonly authHistory = new Map<number, MatchState>();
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
   * played (a bot walks on as it has planned, `predictionInputs`): the bots' minds run on the server only, never in a prediction (ADR 0061).
   */
  private updateRemoteInputs(state: MatchState): void {
    this.remoteHold = state.config.players.map((_, slot) => {
      const champion = championOfSlot(state, slot);
      return { ...emptyInput(), aim: { ...champion.aim }, held: [...champion.held], move: { ...champion.move } };
    });
    this.remoteStill = this.remoteHold.map((input) => input && { ...emptyInput(), aim: input.aim });
    this.remoteTicks = 0;
  }

  /** The tick of the newest snapshot applied, -1 before the first: sent with the commands (InputPacket's `a`). */
  get ackTick(): number {
    return this.lastSnapTick;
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
    // The command as sent, not as read: the host plays its rounded numbers, and so must the prediction.
    if (state.phase !== "matchEnd") {
      this.localEvents = step(state, this.predictionInputs(state, fromNetInput(net)), PREDICTION);
    }
    return net;
  }

  /** For the next tick of `state`. A bot walks as its plan says (botWalk.ts), where the host sent one. */
  private predictionInputs(state: MatchState, local: PlayerInput): TickInputs {
    const held = this.remoteTicks++ < this.remoteCap;
    const remote = held ? this.remoteHold : this.remoteStill;
    return remote.map((input, slot) => {
      if (slot === this.localSlot) return local;
      const move = held && input ? plannedWalk(state, slot, state.tick + 1) : null;
      return move ? { ...input!, move } : input;
    });
  }

  applySnapshot(snap: GameSnapshot): { events: SimEvent[]; authState: MatchState } | null {
    if (snap?.matchId !== this.cfg.matchId || !Number.isSafeInteger(snap.tick) || snap.tick <= this.lastSnapTick ||
        !snap.state || typeof snap.state !== "object" || !Array.isArray(snap.events)) return null;
    const ack = snap.inputAcks?.[this.localSlot];
    if (!ack || !Number.isSafeInteger(ack.seq) || ack.seq < 0 || !Number.isSafeInteger(ack.queueDepth) || ack.queueDepth < 0) return null;
    const full = snap.base === -1;
    const base = full ? undefined : this.authHistory.get(snap.base);
    if (!full && !base) {
      this.missedSnapshot = true;
      this.missedCount++;
      return null;
    }
    // Events that may come again carry their ticks: those up to the newest snapshot applied were played with it.
    const ticks = snap.eventTicks;
    const events = Array.isArray(ticks) && ticks.length === snap.events.length
      ? snap.events.filter((_, i) => !(ticks[i]! <= this.lastSnapTick))
      : snap.events;
    this.missedSnapshot = false;
    this.lastSnapTick = snap.tick;
    this.emaQueue = this.emaQueue * (1 - QUEUE_EMA_ALPHA) + ack.queueDepth * QUEUE_EMA_ALPHA;
    const auth = full
      ? { ...this.lastAuth, ...(snap.state as Partial<MatchState>) } as MatchState
      : applyStatePatch(base!, snap.state as StatePatch);
    this.lastAuth = auth;
    // Kept after a full one too: the server may have sent a delta on one before it (full snapshots repeat until one is
    // confirmed, and the confirmation of an earlier one can be on its way).
    this.authHistory.set(snap.tick, auth);
    while (this.authHistory.size > AUTH_HISTORY) this.authHistory.delete(this.authHistory.keys().next().value!);
    this.pendingInputs = this.pendingInputs.filter((i) => i.seq > ack.seq);
    // The latest word, not the highest: a host that takes up a longer delay plays some commands after all.
    this.playedThrough = ack.seq;

    this.stale = true;
    return { events, authState: auth };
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
      step(rebuilt, this.predictionInputs(rebuilt, fromNetInput(pending)), PREDICTION);
    }
    this.predicted = rebuilt;
  }
}
