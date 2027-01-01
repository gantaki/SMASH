// One match on the authoritative server (ADR 0051): the sim at 60 ticks a second, paced by the death slow motion,
// from the players' commands, and a stream of snapshots to each player, each a delta from the newest snapshot that
// player has applied (ADR 0063). No rendering, no browser timers: the loop
// is the server's own, so a player's slow machine or hidden tab no longer holds the match up for the other.
//
// Transport-free: the players are links that take snapshots, and time comes from the caller (index.ts runs it on a
// timer; the tests step it by hand).

import {
  DeathSlowMo,
  MatchHost,
  ONLINE_CATCH_UP_TICKS,
  SnapshotStream,
  type GameSnapshot,
} from "@smash/netcode";
import type { OnlineMatchConfig } from "@smash/protocol";
import { createTickClock, type MatchState } from "@smash/sim";

/** What the match needs of a player's connection. */
export interface MatchPlayerLink {
  sendSnapshot(snap: GameSnapshot): void;
  /** False while earlier snapshots are still waiting to go: the next one is held (SnapshotStream.afterTick). */
  canSendSnapshot(): boolean;
  /** The fight starts (everyone has loaded, or the wait is over). */
  sendGo(matchId: number): void;
  /** The match is paused while a player is away, or goes on (ADR 0055). */
  sendHold(matchId: number, held: boolean): void;
}

/** How long the match waits on its loading screen for a player that has not loaded, in seconds. */
export const LOAD_WAIT_S = 20;
/** How long the fight is paused for a page that loads the match again in the middle of it, in seconds. */
export const RELOAD_WAIT_S = 30;
/** The match runs on this long after it is decided, so the last snapshots reach the players, in seconds. */
export const AFTER_END_S = 2;
/** The clock the snapshot streams time their players' confirmations on (ADR 0064): monotonic, in milliseconds. */
const monotonicMs = (): number => performance.now();

type Phase = "loading" | "running" | "over";

/**
 * Where a seat's player is (ADR 0055). While any is not "on", the fight is paused (`held`): no tick runs, so nothing
 * happens to the champion of a player who is not there. A page loading the match again pauses it for RELOAD_WAIT_S at
 * most; a player away, for as long as its seat is held (the caller gives the seat up after RESUME_GRACE_MS). "on": connected, sent every snapshot. "away": dropped, its seat held; nothing is
 * sent and its events are not kept (they would be played all at once on its return). "reloading": back on a page loaded
 * again, which has to load the match before it takes snapshots (the first one would start its fight).
 */
type SeatState = "on" | "away" | "reloading";

interface Seat {
  slot: number;
  link: MatchPlayerLink;
  stream: SnapshotStream;
  loaded: boolean;
  state: SeatState;
  /** How long its page has been loading the match again: it pauses the fight for RELOAD_WAIT_S at most. */
  reloadingFor: number;
}

export class ServerMatch {
  private readonly host: MatchHost;
  private readonly seats = new Map<string, Seat>();
  private readonly clock = createTickClock(ONLINE_CATCH_UP_TICKS);
  private readonly deathSlow = new DeathSlowMo();
  private phase: Phase = "loading";
  private loadingFor = 0;
  /** The fight is paused for a player who is not there (ADR 0055). */
  private held = false;
  private endedFor = 0;
  /** Ticks run, and ticks of time dropped because the server fell behind (the health check reports them). */
  ticks = 0;

  constructor(
    readonly config: OnlineMatchConfig,
    players: ReadonlyMap<string, { slot: number; link: MatchPlayerLink }>,
    private readonly onOver: () => void = () => {},
    private readonly onBegin: () => void = () => {},
  ) {
    this.host = new MatchHost(config);
    for (const [id, { slot, link }] of players) {
      this.seats.set(id, { slot, link, stream: new SnapshotStream(config.matchId, "acked", monotonicMs), loaded: false, state: "on", reloadingFor: 0 });
    }
    this.deathSlow.reset(this.host.state);
  }

  get state(): MatchState {
    return this.host.state;
  }

  get running(): boolean {
    return this.phase === "running";
  }

  get over(): boolean {
    return this.phase === "over";
  }

  get droppedTicks(): number {
    return this.clock.dropped;
  }

  /** Ticks the server ran without a fresh command from a player (a late or lost packet), all players together. */
  get inputStarved(): number {
    let n = 0;
    for (const seat of this.seats.values()) n += this.host.inputStats(seat.slot)?.starved ?? 0;
    return n;
  }

  /** `pacedTicks` of the streams replaced when a player came back on a new connection. */
  private pacedBefore = 0;

  /** Ticks a snapshot due was held back because its player's link was backed up (ADR 0064), all players together. */
  get pacedTicks(): number {
    let n = this.pacedBefore;
    for (const seat of this.seats.values()) n += seat.stream.backedUpTicks;
    return n;
  }

  /** The fight is paused for a player who is not there. */
  get isHeld(): boolean {
    return this.held;
  }

  /** The match was played out (a side won), not stopped halfway (a player left). */
  get decided(): boolean {
    return this.host.state.phase === "matchEnd";
  }

  slotOf(playerId: string): number | undefined {
    return this.seats.get(playerId)?.slot;
  }

  pushInput(playerId: string, raw: unknown): void {
    const seat = this.seats.get(playerId);
    if (seat) this.host.pushInput(seat.slot, raw);
  }

  /**
   * The player has applied the snapshot of `tick` (it says so with its commands): its later snapshots build on it
   * (SnapshotStream.ack, ADR 0063).
   */
  ack(playerId: string, matchId: number, tick: number): void {
    if (matchId === this.config.matchId) this.seats.get(playerId)?.stream.ack(tick);
  }

  /** The player's loading screen is done. */
  loaded(playerId: string, matchId: number): void {
    const seat = this.seats.get(playerId);
    if (!seat || matchId !== this.config.matchId) return;
    seat.loaded = true;
    if (seat.state === "reloading") {
      // Back in the fight, paused for it: snapshots from a full one, and its own go.
      seat.state = "on";
      seat.stream.requestFull();
      if (this.phase === "running") seat.link.sendGo(this.config.matchId);
      this.updateHold(seat.link);
    }
    if (this.phase === "loading" && [...this.seats.values()].every((s) => s.loaded)) this.begin();
  }

  /** The player's connection dropped: its seat is held and the fight paused (`updateHold`), nothing is sent to it. */
  away(playerId: string): void {
    const seat = this.seats.get(playerId);
    if (!seat) return;
    seat.state = "away";
    this.updateHold();
  }

  /**
   * The player is back on a new connection (`link`). `matchId`: the match its page still has. The same one: it goes on
   * from a full snapshot. Another (0 after a reload): returns false, and the caller sends it this match's start again;
   * it gets snapshots once it says it has loaded, and its commands are counted from 1 again.
   */
  rejoin(playerId: string, link: MatchPlayerLink, matchId: number): boolean {
    const seat = this.seats.get(playerId);
    if (!seat) return true;
    seat.link = link;
    this.pacedBefore += seat.stream.backedUpTicks;
    seat.stream = new SnapshotStream(this.config.matchId, "acked", monotonicMs);
    seat.stream.requestFull();
    if (matchId === this.config.matchId) {
      seat.state = "on";
      if (this.phase === "running") link.sendGo(this.config.matchId);
      this.updateHold(link);
      return true;
    }
    seat.state = "reloading";
    seat.loaded = false;
    seat.reloadingFor = 0;
    this.host.resetInput(seat.slot);
    // The others are told at once; this page hears it once it has the match again (`loaded`).
    this.updateHold();
    return false;
  }

  /**
   * Pauses the fight while a seat is not "on" (a page loading the match again for RELOAD_WAIT_S at most), and goes on
   * when all are back; the seats that are there are told when it changes. A decided match is never paused: it runs
   * out its last seconds. `told`: a link to tell the state in any case (a player just back).
   */
  private updateHold(told?: MatchPlayerLink): void {
    const seats = [...this.seats.values()];
    const reloading = seats.some((s) => s.state === "reloading" && s.reloadingFor < RELOAD_WAIT_S);
    const held = this.phase === "running" && this.host.state.phase !== "matchEnd" && (seats.some((s) => s.state === "away") || reloading);
    if (held !== this.held) {
      this.held = held;
      for (const s of seats) if (s.state === "on") s.link.sendHold(this.config.matchId, held);
      return;
    }
    if (told && this.phase === "running") told.sendHold(this.config.matchId, held);
  }

  /** The player missed a snapshot: its next one is full. */
  resync(playerId: string, matchId: number): void {
    if (matchId === this.config.matchId) this.seats.get(playerId)?.stream.requestFull();
  }

  /** The player came back after the match ended: one full snapshot of how it ended, so its page shows the end. */
  sendFinal(playerId: string, link: MatchPlayerLink): void {
    if (!this.seats.has(playerId)) return;
    link.sendSnapshot(new SnapshotStream(this.config.matchId).fullNow(this.host.state, this.host.acks()));
  }

  /**
   * The slots of those who ended the match by leaving the fight (ADR 0068); empty while it is played, when it was
   * played out, when it stopped before the fight began, and when everyone's connection was lost (the server's own
   * network, more likely than all of them leaving).
   */
  left: readonly number[] = [];

  /**
   * Whose fault it is that `leaver` ends the fight. A player who leaves one paused for somebody absent did not end it:
   * the absent did. Somebody whose page has been loading longer than the fight waits for it is not waited for any more.
   */
  private whoLeft(leaver: string): number[] {
    const seats = [...this.seats.values()];
    const absent = seats.filter((s) => s.state === "away" || (s.state === "reloading" && s.reloadingFor < RELOAD_WAIT_S));
    if (absent.length === 0) return [this.seats.get(leaver)!.slot];
    return absent.length === seats.length && seats.length > 1 ? [] : absent.map((s) => s.slot);
  }

  /** The match is stopped: nothing more is sent. `leaver`: the player whose leaving stops it. */
  stop(leaver?: string): void {
    if (this.phase === "over") return;
    if (leaver !== undefined && this.seats.has(leaver) && this.phase === "running" && !this.decided) this.left = this.whoLeft(leaver);
    this.phase = "over";
    this.onOver();
  }

  /** Real time passes: runs the ticks that are due. */
  advance(seconds: number): void {
    if (this.phase === "over") return;
    if (this.phase === "loading") {
      this.loadingFor += seconds;
      if (this.loadingFor >= LOAD_WAIT_S) this.begin();
      return;
    }
    if (this.host.state.phase === "matchEnd") {
      this.endedFor += seconds;
      if (this.endedFor >= AFTER_END_S) return this.stop();
    }
    const reloading = [...this.seats.values()].filter((s) => s.state === "reloading");
    for (const seat of reloading) seat.reloadingFor += seconds;
    if (this.held || reloading.length > 0) {
      this.updateHold();
      // Paused: no tick, no slow motion, no time owed for later.
      if (this.held) return;
    }
    // Real time, not game time: the slow motion must not last longer because it slows the game.
    this.deathSlow.advance(seconds);
    const due = this.clock.advance(seconds * this.deathSlow.scale());
    for (let i = 0; i < due && this.phase === "running"; i++) this.tick();
  }

  private begin(): void {
    if (this.phase !== "loading") return;
    this.phase = "running";
    this.onBegin();
    // A page still loading gets its go when it has loaded (`loaded`).
    for (const seat of this.seats.values()) if (seat.state === "on") seat.link.sendGo(this.config.matchId);
    // A player who dropped on the loading screen: the fight starts paused for it.
    this.updateHold();
  }

  private tick(): void {
    const events = this.host.step();
    this.ticks++;
    this.deathSlow.observe(this.host.state);
    const acks = this.host.acks();
    // One copy of the state for every stream that sends this tick.
    let sent: MatchState | null = null;
    const clone = () => (sent ??= structuredClone(this.host.state));
    for (const seat of this.seats.values()) {
      if (seat.state !== "on") continue;
      const snap = seat.stream.afterTick(this.host.state, events, acks, seat.link.canSendSnapshot(), clone);
      if (snap) seat.link.sendSnapshot(snap);
    }
  }
}
