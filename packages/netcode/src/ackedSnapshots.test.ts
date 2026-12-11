// The server's snapshots over a link that loses and reorders them (ADR 0063): each builds on the newest snapshot the
// player has said it applied, and every event since then rides again until it has.

import { describe, expect, it } from "vitest";
import { packInputs, unpackInputs, type OnlineMatchConfig } from "@smash/protocol";
import { championOfSlot, createRng, emptyInput, type MatchState, type PlayerInput, type SimEvent } from "@smash/sim";
import { GuestSession, HostSession, MatchHost, SnapshotStream, isFinalSnapshot, type GameSnapshot } from "./reconcile.ts";
import { snapshotJson } from "./wire.ts";

/** The guest (slot 1) against a bot, so the fight has hits, deaths and rounds: events to deliver. */
const CFG: OnlineMatchConfig = { seed: 4242, champions: ["pyra", "grakk"], matchId: 7, bots: [0] };
const GUEST = 1;

const walk = (t: number): PlayerInput => ({
  ...emptyInput(),
  move: { x: Math.cos(t / 37), z: Math.sin(t / 53) },
  aim: { x: Math.cos(t / 11) * 5.123456789, z: Math.sin(t / 13) * 5.987654321 },
  press: t % 41 === 0 ? ["primary"] : t % 97 === 0 ? ["q"] : [],
  holdPrimary: t % 30 < 12,
});

interface Flight<T> { at: number; payload: T }

function deliver<T>(queue: Flight<T>[], t: number, take: (payload: T) => void): void {
  queue.sort((a, b) => a.at - b.at);
  while (queue.length && queue[0]!.at <= t) take(queue.shift()!.payload);
}

/**
 * A server match (MatchHost and an "acked" stream) and a guest over a lossy link: `snapLoss` of the snapshots lost,
 * the rest delayed by 2 to 9 ticks (so they overtake each other); `inputLoss` of the input packets lost, each carrying
 * the last four commands and the newest snapshot applied.
 */
function playLossy(ticks: number, snapLoss: number, inputLoss: number) {
  const rng = createRng(99).next;
  const host = new MatchHost(CFG);
  const stream = new SnapshotStream(CFG.matchId, "acked");
  const guest = new GuestSession(CFG, GUEST);
  const hostEvents: SimEvent[] = [];
  const guestEvents: SimEvent[] = [];
  const snaps: Flight<string>[] = [];
  const packets: Flight<string>[] = [];
  const recent: ReturnType<GuestSession["stepLocal"]>[] = [];
  let sent = 0;
  let applied = 0;
  let auth: MatchState | null = null;
  const take = (wire: string) => {
    const res = guest.applySnapshot(JSON.parse(wire) as GameSnapshot);
    if (!res) return;
    applied++;
    auth = res.authState;
    guestEvents.push(...res.events);
  };
  const serve = (wire: string) => {
    const packet = unpackInputs(JSON.parse(wire))!;
    for (const input of packet.inputs) host.pushInput(GUEST, input);
    if (packet.ack !== null) stream.ack(packet.ack);
  };
  for (let t = 0; t < ticks; t++) {
    deliver(packets, t, serve);
    deliver(snaps, t, take);
    recent.push(guest.stepLocal(walk(t)));
    if (recent.length > 4) recent.shift();
    if (rng() >= inputLoss) packets.push({ at: t + 4, payload: JSON.stringify(packInputs(recent, guest.ackTick)) });
    const events = host.step();
    hostEvents.push(...events);
    const snap = stream.afterTick(host.state, events, host.acks());
    if (!snap) continue;
    sent++;
    if (isFinalSnapshot(snap)) snaps.push({ at: t + 3, payload: snapshotJson(snap) });
    else if (rng() >= snapLoss) snaps.push({ at: t + 2 + Math.floor(rng() * 8), payload: snapshotJson(snap) });
  }
  // The link heals: what is in flight lands, and a few more lossless ticks confirm the last snapshots.
  for (let t = ticks; t < ticks + 30; t++) {
    deliver(packets, t, serve);
    deliver(snaps, t, take);
    recent.push(guest.stepLocal(emptyInput()));
    if (recent.length > 4) recent.shift();
    packets.push({ at: t + 1, payload: JSON.stringify(packInputs(recent, guest.ackTick)) });
    const events = host.step();
    hostEvents.push(...events);
    const snap = stream.afterTick(host.state, events, host.acks());
    if (snap) snaps.push({ at: t + 1, payload: snapshotJson(snap) });
  }
  deliver(snaps, Infinity, take);
  return { host, guest, hostEvents, guestEvents, sent, applied, auth: auth! as MatchState };
}

describe("snapshots that may be lost or come out of order (ADR 0063)", () => {
  it("delivers every event exactly once and in order, with a fifth of the snapshots lost and the rest reordered", () => {
    const { host, guest, hostEvents, guestEvents, sent, applied, auth } = playLossy(2400, 0.2, 0.1);
    expect(hostEvents.some((e) => e.t === "death")).toBe(true);
    expect(applied).toBeLessThan(sent * 0.85);
    expect(guestEvents).toEqual(JSON.parse(snapshotJson(hostEvents)));
    // Never once stuck: no delta it could not apply, so no full snapshot asked for.
    expect(guest.missedCount).toBe(0);
    expect(guest.needsFull).toBe(false);
    // The authoritative state matches the server's once the link is whole again.
    expect(auth.tick).toBe(host.state.tick);
    expect(auth.score).toEqual(host.state.score);
    expect(auth.phase).toBe(host.state.phase);
    for (const slot of [0, 1]) {
      const a = championOfSlot(auth, slot);
      const h = championOfSlot(host.state, slot);
      expect(a.hp).toBeCloseTo(h.hp, 3);
      expect(a.x).toBeCloseTo(h.x, 3);
      expect(a.z).toBeCloseTo(h.z, 3);
    }
    expect(JSON.stringify(auth.obstacles)).toBe(snapshotJson(host.state.obstacles));
  });

  it("builds each delta on the newest snapshot confirmed, and sends an event again until a later one is", () => {
    const host = new MatchHost(CFG);
    const stream = new SnapshotStream(CFG.matchId, "acked");
    const snapAt = (events: SimEvent[] = []) => {
      for (;;) {
        const all = [...host.step(), ...events];
        events = [];
        const snap = stream.afterTick(host.state, all, host.acks());
        if (snap) return snap;
      }
    };
    const first = snapAt();
    expect(first.base).toBe(-1);
    // Nothing confirmed: full again, not a delta the player may lack the base of.
    expect(snapAt().base).toBe(-1);
    stream.ack(first.tick);
    const ping: SimEvent = { t: "phase", phase: "fight", round: 1 };
    const second = snapAt([ping]);
    expect(second.base).toBe(first.tick);
    expect(second.events).toContainEqual(ping);
    expect(second.eventTicks).toHaveLength(second.events.length);
    // `second` was lost: the next delta still builds on `first` and carries the event again.
    const third = snapAt();
    expect(third.base).toBe(first.tick);
    expect(third.events).toContainEqual(ping);
    // A tick never sent, or older than the newest confirmed, changes nothing.
    stream.ack(third.tick + 1);
    stream.ack(first.tick - 3);
    expect(snapAt().base).toBe(first.tick);
    stream.ack(third.tick);
    const fifth = snapAt();
    expect(fifth.base).toBe(third.tick);
    expect(fifth.events).not.toContainEqual(ping);
    // A player that cannot apply a delta asks for a full one: the next is full, and earlier ticks are forgotten.
    stream.requestFull();
    expect(snapAt().base).toBe(-1);
    stream.ack(fifth.tick);
    expect(snapAt().base).toBe(-1);
  });

  it("applies a delta on an older snapshot than the latest, and passes over one older than what it has", () => {
    const host = new MatchHost(CFG);
    const stream = new SnapshotStream(CFG.matchId, "acked");
    const guest = new GuestSession(CFG, GUEST);
    const out: GameSnapshot[] = [];
    for (let t = 0; out.length < 5; t++) {
      host.pushInput(GUEST, guest.stepLocal(walk(t)));
      const snap = stream.afterTick(host.state, host.step(), host.acks());
      if (!snap) continue;
      out.push(JSON.parse(snapshotJson(snap)) as GameSnapshot);
      if (out.length === 1) {
        expect(guest.applySnapshot(out[0]!)).not.toBeNull();
        stream.ack(guest.ackTick);
      }
    }
    // Every delta after the first builds on it; the guest takes the fourth, then the third (late) is passed over, and
    // the fifth still applies on the first though the fourth is newer.
    expect(out.slice(1).every((s) => s.base === out[0]!.tick)).toBe(true);
    expect(guest.applySnapshot(out[3]!)).not.toBeNull();
    expect(guest.applySnapshot(out[2]!)).toBeNull();
    expect(guest.applySnapshot(out[4]!)).not.toBeNull();
    expect(guest.ackTick).toBe(out[4]!.tick);
    expect(guest.missedCount).toBe(0);
  });

  it("sends the final snapshot whole and takes it as confirmed: the frozen match sends nothing more", () => {
    const host = new MatchHost(CFG);
    const stream = new SnapshotStream(CFG.matchId, "acked");
    const acks = host.acks();
    stream.afterTick(host.state, [], acks);
    host.state.tick = 9;
    host.state.phase = "matchEnd";
    const final = stream.afterTick(host.state, [{ t: "matchEnd", winner: 0, score: [3, 1] }], acks)!;
    expect(isFinalSnapshot(final)).toBe(true);
    expect(final.events).toContainEqual({ t: "matchEnd", winner: 0, score: [3, 1] });
    expect(stream.afterTick(host.state, [], acks)).toBeNull();
    expect(stream.afterTick(host.state, [], acks)).toBeNull();
  });

  it("keeps a P2P host's reliable stream as it was: deltas on the last sent, each event once, no ticks", () => {
    const host = new HostSession({ ...CFG, bots: undefined });
    const guest = new GuestSession({ ...CFG, bots: undefined }, 1);
    let last: GameSnapshot | null = null;
    for (let t = 0; t < 200; t++) {
      host.pushInput(1, guest.stepLocal(walk(t)));
      const { snapshot } = host.stepTick(emptyInput());
      if (!snapshot) continue;
      if (last) expect(snapshot.base).toBe(last.tick);
      expect(snapshot.eventTicks).toBeUndefined();
      expect(guest.applySnapshot(snapshot)).not.toBeNull();
      last = snapshot;
    }
  });

  it("predicts the player's own champion with the command as the server plays it, to the last digit", () => {
    const host = new MatchHost(CFG);
    const stream = new SnapshotStream(CFG.matchId, "acked");
    const guest = new GuestSession(CFG, GUEST);
    // Odd numbers on purpose: a third of the way, aim to seventeen digits.
    const odd = (t: number): PlayerInput => ({ ...emptyInput(), move: { x: 1 / 3, z: -2 / 3 }, aim: { x: Math.PI * (t % 7), z: Math.E } });
    let snap: GameSnapshot | null = null;
    for (let t = 0; t < 400; t++) {
      host.pushInput(GUEST, unpackInputs(JSON.parse(JSON.stringify(packInputs([guest.stepLocal(odd(t))], guest.ackTick))))!.inputs[0]);
      snap = stream.afterTick(host.state, host.step(), host.acks()) ?? snap;
      if (snap && t % 3 === 0) {
        guest.applySnapshot(snap);
        stream.ack(guest.ackTick);
      }
    }
    // Every command is played: rebuilt from the server's state at a snapshot, the prediction lands where the server is.
    const mine = championOfSlot(guest.state, GUEST);
    const server = championOfSlot(host.state, GUEST);
    expect(guest.state.tick).toBe(host.state.tick);
    expect(mine.aim).toEqual(server.aim);
    expect(mine.x).toBeCloseTo(server.x, 3);
    expect(mine.z).toBeCloseTo(server.z, 3);
  });
});

describe("a link that backs up (ADR 0064)", () => {
  const TICK_MS = 1000 / 60;
  /**
   * A server stream whose snapshots each come back confirmed `lagMs` after they were sent, except those `lost` says
   * are lost and while `stalled` says the confirmations are held up. `tickMs`: how long each tick takes on the clock
   * (longer while the fight is paused or slowed). Returns the ticks a snapshot went on.
   */
  function confirmations(
    ticks: number,
    lagMs: number,
    lost: (tick: number) => boolean,
    stalled: (t: number) => boolean,
    tickMs: (t: number) => number = () => TICK_MS,
  ) {
    const host = new MatchHost(CFG);
    let now = 0;
    const stream = new SnapshotStream(CFG.matchId, "acked", () => now);
    const sentAt: number[] = [];
    const pending: { at: number; tick: number }[] = [];
    for (let t = 0; t < ticks; t++) {
      const end = now + tickMs(t);
      // Confirmations come in as they arrive; those held up during a stall all come once it ends, the newest last.
      while (!stalled(t) && pending.length && pending[0]!.at <= end) {
        const next = pending.shift()!;
        now = Math.max(now, next.at);
        stream.ack(next.tick);
      }
      now = end;
      const events = host.step();
      const snap = stream.afterTick(host.state, events, host.acks());
      if (!snap || isFinalSnapshot(snap)) continue;
      sentAt.push(snap.tick);
      if (!lost(snap.tick)) pending.push({ at: now + lagMs, tick: snap.tick });
    }
    return { stream, sentAt };
  }
  const gaps = (ticks: number[]) => ticks.slice(1).map((t, i) => t - ticks[i]!);

  it("sends every snapshot on a link whose confirmations keep pace, at any round trip", () => {
    for (const lagMs of [70, 250, 500]) {
      const { stream, sentAt } = confirmations(600, lagMs, () => false, () => false);
      expect(stream.backedUpTicks).toBe(0);
      expect(Math.max(...gaps(sentAt.filter((t) => t > 60)))).toBeLessThanOrEqual(3);
    }
  });

  it("is not tripped by a lost snapshot, nor by three in a row: the next one's confirmation stands for them", () => {
    const { stream } = confirmations(600, 130, (tick) => tick % 60 < 9, () => false);
    expect(stream.backedUpTicks).toBe(0);
  });

  it("is not tripped by a paused fight or a death's slow motion: the ticks stop or slow, the network does not", () => {
    // A 250 ms round trip; the fight paused for three seconds at tick 300 while the snapshots in flight are confirmed,
    // or slowed to a third from tick 300 to 420.
    const paused = confirmations(900, 250, () => false, () => false, (t) => (t === 300 ? 3000 : TICK_MS));
    const slowed = confirmations(900, 250, () => false, () => false, (t) => (t >= 300 && t < 420 ? 3 * TICK_MS : TICK_MS));
    for (const { stream, sentAt } of [paused, slowed]) {
      expect(stream.backedUpTicks).toBe(0);
      expect(Math.max(...gaps(sentAt.filter((t) => t > 60)))).toBeLessThanOrEqual(3);
    }
  });

  it("sends one snapshot in twelve ticks while confirmations lag, and every one again once they catch up", () => {
    // Confirmations take 130 ms, then none come for a second: the link is backed up from 130 + 150 ms after the last
    // confirmed snapshot was sent, and the stream sends a snapshot every 12 ticks until the confirmations come back.
    const stalled = (t: number) => t >= 300 && t < 360;
    const { stream, sentAt } = confirmations(600, 130, () => false, stalled);
    expect(stream.backedUpTicks).toBeGreaterThan(0);
    const during = sentAt.filter((t) => t > 320 && t < 360);
    expect(Math.min(...gaps(during))).toBeGreaterThanOrEqual(12);
    expect(during.length).toBeGreaterThan(0);
    const after = sentAt.filter((t) => t > 400);
    expect(Math.max(...gaps(after))).toBeLessThanOrEqual(3);
  });

  it("never paces a P2P host's reliable stream", () => {
    const host = new MatchHost(CFG);
    const stream = new SnapshotStream(CFG.matchId, "sent");
    for (let t = 0; t < 300; t++) stream.afterTick(host.state, host.step(), host.acks());
    expect(stream.backedUp()).toBe(false);
    expect(stream.backedUpTicks).toBe(0);
  });

  it("still delivers every event once while it paces: they ride until a confirmed snapshot carries them", () => {
    // The lossy match of the first block, its confirmations held up for a second now and then.
    const { hostEvents, guestEvents } = playLossyStalled(2400);
    expect(hostEvents.length).toBeGreaterThan(50);
    expect(guestEvents).toEqual(JSON.parse(snapshotJson(hostEvents)));
  });
});

/** As `playLossy`, but every third second the player's packets are lost for a second: its confirmations stall. */
function playLossyStalled(ticks: number) {
  const rng = createRng(7).next;
  const host = new MatchHost(CFG);
  // The clock moves a tick's worth each tick: the confirmations' lag is what the stream measures.
  let now = 0;
  const stream = new SnapshotStream(CFG.matchId, "acked", () => now);
  const guest = new GuestSession(CFG, GUEST);
  const hostEvents: SimEvent[] = [];
  const guestEvents: SimEvent[] = [];
  const snaps: Flight<string>[] = [];
  const packets: Flight<string>[] = [];
  const recent: ReturnType<GuestSession["stepLocal"]>[] = [];
  const take = (wire: string) => {
    const res = guest.applySnapshot(JSON.parse(wire) as GameSnapshot);
    if (res) guestEvents.push(...res.events);
  };
  const serve = (wire: string) => {
    const packet = unpackInputs(JSON.parse(wire))!;
    for (const input of packet.inputs) host.pushInput(GUEST, input);
    if (packet.ack !== null) stream.ack(packet.ack);
  };
  for (let t = 0; t < ticks + 60; t++) {
    now = (t * 1000) / 60;
    deliver(packets, t, serve);
    deliver(snaps, t, take);
    recent.push(guest.stepLocal(t < ticks ? walk(t) : emptyInput()));
    if (recent.length > 4) recent.shift();
    const stall = t < ticks && t % 180 >= 120;
    if (!stall) packets.push({ at: t + 4, payload: JSON.stringify(packInputs(recent, guest.ackTick)) });
    const events = host.step();
    hostEvents.push(...events);
    const snap = stream.afterTick(host.state, events, host.acks());
    if (!snap) continue;
    if (t >= ticks || rng() >= 0.1) snaps.push({ at: t + 2 + Math.floor(rng() * 4), payload: snapshotJson(snap) });
  }
  expect(stream.backedUpTicks).toBeGreaterThan(0);
  return { hostEvents, guestEvents };
}
