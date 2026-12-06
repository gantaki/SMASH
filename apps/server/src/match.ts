// One match on the authoritative server (ADR 0051): the sim at 60 ticks a second, paced by the death slow motion,
// from the players' commands, and a stream of snapshots to each player. No rendering, no browser timers: the loop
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
}

/** How long the match waits on its loading screen for a player that has not loaded, in seconds. */
export const LOAD_WAIT_S = 30;
/** The match runs on this long after it is decided, so the last snapshots reach the players, in seconds. */
export const AFTER_END_S = 2;

type Phase = "loading" | "running" | "over";

interface Seat {
  slot: number;
  link: MatchPlayerLink;
  stream: SnapshotStream;
  loaded: boolean;
}

export class ServerMatch {
  private readonly host: MatchHost;
  private readonly seats = new Map<string, Seat>();
  private readonly clock = createTickClock(ONLINE_CATCH_UP_TICKS);
  private readonly deathSlow = new DeathSlowMo();
  private phase: Phase = "loading";
  private loadingFor = 0;
  private endedFor = 0;
  /** Ticks run, and ticks of time dropped because the server fell behind (the health check reports them). */
  ticks = 0;

  constructor(
    readonly config: OnlineMatchConfig,
    players: ReadonlyMap<string, { slot: number; link: MatchPlayerLink }>,
    private readonly onOver: () => void = () => {},
  ) {
    this.host = new MatchHost(config);
    for (const [id, { slot, link }] of players) {
      this.seats.set(id, { slot, link, stream: new SnapshotStream(config.matchId), loaded: false });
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

  /** The player's loading screen is done. */
  loaded(playerId: string, matchId: number): void {
    const seat = this.seats.get(playerId);
    if (!seat || matchId !== this.config.matchId) return;
    seat.loaded = true;
    if (this.phase === "loading" && [...this.seats.values()].every((s) => s.loaded)) this.begin();
  }

  /** The player missed a snapshot: its next one is full. */
  resync(playerId: string, matchId: number): void {
    if (matchId === this.config.matchId) this.seats.get(playerId)?.stream.requestFull();
  }

  /** The match is stopped (a player left): nothing more is sent. */
  stop(): void {
    if (this.phase === "over") return;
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
    // Real time, not game time: the slow motion must not last longer because it slows the game.
    this.deathSlow.advance(seconds);
    const due = this.clock.advance(seconds * this.deathSlow.scale());
    for (let i = 0; i < due && this.phase === "running"; i++) this.tick();
  }

  private begin(): void {
    if (this.phase !== "loading") return;
    this.phase = "running";
    for (const seat of this.seats.values()) seat.link.sendGo(this.config.matchId);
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
      const snap = seat.stream.afterTick(this.host.state, events, acks, seat.link.canSendSnapshot(), clone);
      if (snap) seat.link.sendSnapshot(snap);
    }
  }
}
