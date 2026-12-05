// Host-authoritative netcode engine: Host runs the sim at 60 Hz and emits 20 Hz snapshots;
// Guest predicts its own champion locally and reconciles against authoritative snapshots.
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

/** Never sent: the guest builds them itself from the match config. */
const UNSENT_FIELDS: ReadonlySet<string> = new Set(["config", "training"]);

/** What each player slot held during one tick (null for bots, which decide for themselves). */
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
  /** The state as last sent, and its tick: the next snapshot is a patch from it. Null: the next one is full. */
  private lastSent: MatchState | null = null;
  private lastSentTick = -1;
  /** A snapshot fell due while the link was busy: the next tick it is clear sends one. */
  private snapshotOwed = false;
  /** Ticks so far that held back a snapshot due (NetMeter.ts). */
  heldTicks = 0;

  constructor(private readonly cfg: OnlineMatchConfig) {
    this.state = buildOnlineMatch(cfg);
    this.remoteInputs = cfg.champions.map((_, slot) => {
      if (slot === HOST_SLOT || this.state.config.players[slot]!.controller === "bot") return null;
      return new RemoteInputBuffer(cfg.matchId, { ...championOfSlot(this.state, slot).aim });
    });
  }

  /** A guest missed a snapshot (it asked with `resync`): the next one is full. */
  requestFull(): void {
    this.lastSent = null;
  }

  /** A remote player's commands as the host plays them: how many wait, and the ticks so far that found none (NetMeter.ts). */
  inputStats(slot: number): { queue: number; starved: number } | null {
    const buffer = this.remoteInputs[slot];
    return buffer ? { queue: buffer.acknowledgement.queueDepth, starved: buffer.starved } : null;
  }

  pushInput(slot: number, raw: unknown): void {
    this.remoteInputs[slot]?.push(raw);
  }

  /**
   * `canSend`: false while the link to the guests is still carrying earlier snapshots. A snapshot due then is held, not
   * queued behind them: the next tick the link is clear sends one with everything since the last that went (the fields
   * that changed and every event), so a link slower than the snapshots costs a lower snapshot rate, never a delay
   * that grows for the rest of the match.
   */
  stepTick(hostInput: PlayerInput, canSend = true): { events: SimEvent[]; snapshot: GameSnapshot | null } {
    const inputs = this.remoteInputs.map((buffer, slot) => slot === HOST_SLOT ? hostInput : buffer?.next() ?? null);
    const events = step(this.state, inputs);
    this.pendingEvents.push(...events);

    const shouldSnap = this.snapshotOwed ||
      this.state.tick % NET_SNAPSHOT_EVERY_TICKS === 0 || events.some((e) => CRITICAL_EVENTS.has(e.t));

    let snapshot: GameSnapshot | null = null;
    this.snapshotOwed = shouldSnap && !canSend;
    if (this.snapshotOwed) this.heldTicks++;
    if (shouldSnap && canSend) {
      // The bots' memory goes too (co-op): the guest steps them in its prediction and must decide as the host does.
      const full = this.lastSent === null;
      const state = full ? this.allFields() : structuredClone(diffState(this.lastSent!, this.state, UNSENT_FIELDS));
      snapshot = {
        matchId: this.cfg.matchId,
        tick: this.state.tick,
        base: full ? -1 : this.lastSentTick,
        inputAcks: this.remoteInputs.map((buffer) => buffer?.acknowledgement ?? null),
        state,
        events: this.pendingEvents.splice(0),
      };
      this.lastSent = structuredClone(this.state);
      this.lastSentTick = this.state.tick;
    }
    return { events, snapshot };
  }

  private allFields(): Partial<MatchState> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(this.state)) if (!UNSENT_FIELDS.has(key)) out[key] = structuredClone(value);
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
  /** Ticks remote champions have been predicted past the latest snapshot. */
  private remoteTicks = 0;
  private remoteCap = REMOTE_EXTRAPOLATION_TICKS;
  private emaQueue = TARGET_GUEST_QUEUE;
  private remoteStill: TickInputs = [];
  private missedSnapshot = false;
  /** Snapshots so far that could not be applied: one before them was missed (NetMeter.ts). */
  missedCount = 0;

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
