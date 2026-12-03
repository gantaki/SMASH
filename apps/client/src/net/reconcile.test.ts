import type { OnlineMatchConfig } from "@smash/protocol";
import { INPUT_GRACE_TICKS, toNetInput } from "./remoteInput.ts";
import { describe, expect, it } from "vitest";
import { championOfSlot, championOfTeam, champions, emptyInput, setStatus, step, type PlayerInput } from "@smash/sim";
import {
  GuestSession,
  HostSession,
  guestSlotOf,
  isKillCamPacket,
  pickCoopBots,
  type GameSnapshot,
  type KillCamPacket,
} from "./reconcile.ts";
import { REPLAY_TICKS } from "./replay.ts";

const CFG: OnlineMatchConfig = {
  seed: 123456,
  champions: ["pyra", "grakk"],
  matchId: 1,
};

const moveInput = (x: number, z: number, aimX = 0, aimZ = 0): PlayerInput => ({
  move: { x, z },
  aim: { x: aimX, z: aimZ },
  press: [],
  holdPrimary: false,
  cancel: false,
  ex: [],
  held: [],
});

describe("netcode reconciliation", () => {
  it("accepts the new match's first command after late commands, snapshots and a replay from the previous match", () => {
    const cfg = { ...CFG, matchId: CFG.matchId + 1 }; // Even when the seed and players are identical.
    const host = new HostSession(cfg);
    const guest = new GuestSession(cfg, 1);
    const oldSnapshot: GameSnapshot = {
      matchId: CFG.matchId, tick: 600, state: {}, events: [], inputAcks: [null, { seq: 600, queueDepth: 0 }],
    };
    host.pushInput(1, toNetInput(CFG.matchId, 600, moveInput(-1, 0)));
    host.pushInput(1, guest.stepLocal(moveInput(1, 0)));
    expect(guest.applySnapshot(oldSnapshot)).toBeNull();
    expect(guest.applySnapshot({ ...oldSnapshot, matchId: cfg.matchId, tick: NaN })).toBeNull();
    const oldReplay = { matchId: CFG.matchId, tick: 600, start: host.state, inputs: [[null, null], [null, null]] };
    expect(isKillCamPacket(oldReplay)).toBe(true);
    expect(guest.freeze(oldReplay)).toBe(false);
    expect(guest.pendingCount).toBe(1);
    host.stepTick(emptyInput());
    host.stepTick(emptyInput());
    const { snapshot } = host.stepTick(emptyInput());
    expect(snapshot!.inputAcks[1]?.seq).toBe(1);
    expect(guest.applySnapshot(snapshot!)).not.toBeNull();
    expect(guest.pendingCount).toBe(0);
    expect(guest.frozen).toBe(false);
  });

  it("isolates five remote players' commands, timeouts and acknowledgements in a 3v3 match", () => {
    const cfg: OnlineMatchConfig = { ...CFG, champions: ["pyra", "grakk", "lune", "cairn", "quill", "gochu"] };
    const host = new HostSession(cfg);
    const guests = cfg.champions.slice(1).map((_, i) => new GuestSession(cfg, i + 1));
    const tick = (silentSlot = -1) => {
      guests.forEach((guest, i) => {
        const slot = i + 1;
        const input = guest.stepLocal(moveInput(slot % 2 === 0 ? 1 : -1, 0));
        if (slot !== silentSlot) host.pushInput(slot, input);
      });
      const { snapshot } = host.stepTick(moveInput(0, -1));
      if (snapshot) for (const guest of guests) guest.applySnapshot(snapshot);
      return snapshot;
    };
    while (host.state.phase !== "fight") tick();
    tick();
    const lastHeard = host.state.tick;
    let snap: GameSnapshot | null = null;
    for (let t = 0; t < INPUT_GRACE_TICKS + 3 || !snap; t++) snap = tick(2);
    expect(snap.inputAcks.map((ack) => ack?.seq)).toEqual([undefined, snap.tick, lastHeard, snap.tick, snap.tick, snap.tick]);
    expect(championOfSlot(host.state, 2).move.x).toBe(0);
    expect(championOfSlot(host.state, 4).move.x).toBe(1);
    expect(championOfSlot(host.state, 5).move.x).toBe(-1);
    expect(guests[1]!.pendingCount).toBe(snap.tick - lastHeard);
    expect(guests[4]!.pendingCount).toBe(0);
    for (let i = 0; i < 3; i++) tick();
    expect(guests[1]!.pendingCount).toBe(0);
    expect(championOfSlot(host.state, 2).move.x).toBe(1);
    for (const guest of guests) expect(guest.state.units).toEqual(host.state.units);
  });

  it("converges Guest and Host state under simulated latency", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);

    const inputDelay = 3;
    const snapDelay = 3;
    const inFlightInputs: { deliverAt: number; payload: unknown }[] = [];
    const inFlightSnaps: { deliverAt: number; payload: GameSnapshot }[] = [];

    // Run through countdown (3s = 180 ticks) + 60 ticks of movement + 20 ticks idle quiescence
    for (let t = 0; t < 260; t++) {
      // Deliver inputs arriving at tick t to host
      while (inFlightInputs.length && inFlightInputs[0]!.deliverAt <= t) {
        host.pushInput(1, inFlightInputs.shift()!.payload);
      }
      // Deliver snapshots arriving at tick t to guest
      while (inFlightSnaps.length && inFlightSnaps[0]!.deliverAt <= t) {
        guest.applySnapshot(inFlightSnaps.shift()!.payload);
      }

      const guestLocal =
        t >= 180 && t < 240 ? moveInput(1, 0, 2, 4) : moveInput(0, 0, 0, 6);
      const hostLocal =
        t >= 180 && t < 240 ? moveInput(-1, 0, -2, -4) : moveInput(0, 0, 0, -6);

      const net = guest.stepLocal(guestLocal);
      inFlightInputs.push({ deliverAt: t + inputDelay, payload: net });

      const { snapshot } = host.stepTick(hostLocal);
      if (snapshot) inFlightSnaps.push({ deliverAt: t + snapDelay, payload: snapshot });
    }

    // Flush remaining snapshots and inputs so both settle
    for (let t = 260; t < 275; t++) {
      while (inFlightInputs.length && inFlightInputs[0]!.deliverAt <= t) {
        host.pushInput(1, inFlightInputs.shift()!.payload);
      }
      while (inFlightSnaps.length && inFlightSnaps[0]!.deliverAt <= t) {
        guest.applySnapshot(inFlightSnaps.shift()!.payload);
      }
      const net = guest.stepLocal(emptyInput());
      inFlightInputs.push({ deliverAt: t + inputDelay, payload: net });
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) inFlightSnaps.push({ deliverAt: t + snapDelay, payload: snapshot });
    }
    while (inFlightSnaps.length) {
      guest.applySnapshot(inFlightSnaps.shift()!.payload);
    }

    const hostG = championOfTeam(host.state, 1);
    const guestG = championOfTeam(guest.state, 1);
    const hostH = championOfTeam(host.state, 0);
    const guestH = championOfTeam(guest.state, 0);

    expect(guestG.x).toBeCloseTo(hostG.x, 4);
    expect(guestG.z).toBeCloseTo(hostG.z, 4);
    expect(guestG.hp).toBe(hostG.hp);
    expect(guestH.x).toBeCloseTo(hostH.x, 4);
    expect(guestH.z).toBeCloseTo(hostH.z, 4);
    expect(guest.state.phase).toBe("fight");
  });

  it("replays unacknowledged inputs cleanly without snapping Guest backwards", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);

    // Advance past countdown in lockstep
    for (let t = 0; t < 180; t++) {
      host.pushInput(1, guest.stepLocal(emptyInput()));
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) guest.applySnapshot(snapshot);
    }

    // Guest moves right for 6 ticks; host only receives first 3 inputs
    const queued: unknown[] = [];
    for (let t = 0; t < 6; t++) {
      queued.push(guest.stepLocal(moveInput(1, 0)));
    }
    const predictedX = championOfTeam(guest.state, 1).x;
    expect(predictedX).toBeGreaterThan(0);

    let lastSnap: GameSnapshot | null = null;
    for (let t = 0; t < 3; t++) {
      host.pushInput(1, queued[t]);
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) lastSnap = snapshot;
    }
    expect(lastSnap).not.toBeNull();
    // Apply snapshot that only acknowledged the first 3 inputs; 3 remain unacknowledged
    guest.applySnapshot(lastSnap!);
    expect(guest.pendingCount).toBe(3);
    expect(championOfTeam(guest.state, 1).x).toBeCloseTo(predictedX, 4);
  });

  it("ignores stale or out-of-order snapshots", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);

    const snaps: GameSnapshot[] = [];
    for (let t = 0; t < 9; t++) {
      host.pushInput(1, guest.stepLocal(emptyInput()));
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) snaps.push(snapshot);
    }

    expect(snaps.length).toBeGreaterThanOrEqual(3);
    const newest = snaps[snaps.length - 1]!;
    const older = snaps[0]!;

    expect(guest.applySnapshot(newest)).not.toBeNull();
    expect(guest.applySnapshot(older)).toBeNull();
    expect(guest.applySnapshot(newest)).toBeNull();
  });

  it("preserves press and cancel edges when trimming a burst guest input queue", () => {
    const host = new HostSession(CFG);
    // Advance past countdown
    for (let t = 0; t < 180; t++) host.stepTick(emptyInput());

    // Burst 8 inputs: slots 1 & 2 (which will be dropped during trim) carry 'q' and cancel: true
    for (let seq = 1; seq <= 8; seq++) {
      host.pushInput(1, {
        matchId: CFG.matchId,
        seq,
        moveX: 0,
        moveZ: 0,
        aimX: 0,
        aimZ: 5,
        press: seq === 1 ? ["q"] : [],
        holdPrimary: false,
        cancel: seq === 2,
      });
    }

    const { events } = host.stepTick(emptyInput());
    const guest = championOfTeam(host.state, 1);
    // Queue trimmed to 4 (dropping seq 1..4), so head (seq 5) absorbed 'q' and cancel=true.
    // On this tick, tryCast('q') starts or cancel ran before buffer; verify 'q' was processed (cast or cooldown started).
    const castQ = events.some((e) => e.t === "castStart" && e.unit === guest.id && e.slot === "q");
    expect(castQ || guest.cast?.slot === "q" || guest.cooldowns.q > 0).toBe(true);
  });

  it("keeps each press's own EX modifier when a burst is trimmed: a plain press stays plain, an EX press stays EX", () => {
    /** The guest's Axe Throw pressed on a tick that gets dropped, with or without the modifier; the head has another press with it. */
    const started = (withModifier: boolean) => {
      const host = new HostSession(CFG);
      for (let t = 0; t < 180; t++) host.stepTick(emptyInput());
      const guest = championOfTeam(host.state, 1);
      guest.energy = 100;
      for (let seq = 1; seq <= 8; seq++) {
        host.pushInput(1, {
          matchId: CFG.matchId,
          seq,
          moveX: 0,
          moveZ: 0,
          aimX: 0,
          aimZ: 5,
          press: seq === 1 ? ["secondary"] : seq === 5 ? ["q"] : [],
          holdPrimary: false,
          cancel: false,
          ex: seq === 1 && withModifier ? ["secondary"] : seq === 5 ? ["q"] : [],
        });
      }
      const { events } = host.stepTick(emptyInput());
      return events.find((e) => e.t === "castStart" && e.unit === guest.id && e.slot === "secondary");
    };
    expect(started(false)).toMatchObject({ abilityId: "grakk.axeThrow" });
    expect(started(true)).toMatchObject({ abilityId: "grakk.axeThrow.ex" });
  });

  it("delivers authoritative SimEvents exactly once per snapshot batch", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);

    let hostEventCount = 0;
    let guestEventCount = 0;
    for (let t = 0; t < 185; t++) {
      host.pushInput(1, guest.stepLocal(emptyInput()));
      const { events, snapshot } = host.stepTick(emptyInput());
      hostEventCount += events.length;
      if (snapshot) {
        const res = guest.applySnapshot(snapshot);
        if (res) guestEventCount += res.events.length;
      }
    }

    expect(hostEventCount).toBeGreaterThan(0);
    // At tick 185, tick 184 & 185 haven't been flushed unless critical, so trigger next snapshot at tick 186
    host.pushInput(1, guest.stepLocal(emptyInput()));
    const last = host.stepTick(emptyInput());
    hostEventCount += last.events.length;
    if (last.snapshot) {
      const res = guest.applySnapshot(last.snapshot);
      if (res) guestEventCount += res.events.length;
    }

    expect(guestEventCount).toBe(hostEventCount);
  });
});

describe("snapshot bandwidth and remote prediction", () => {
  it("sends only the state fields that changed, and the guest rebuilds the full state from them", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const sizes: number[] = [];
    let first: GameSnapshot | null = null;
    let last: GameSnapshot | null = null;
    for (let t = 0; t < 240; t++) {
      host.pushInput(1, JSON.parse(JSON.stringify(guest.stepLocal(moveInput(t % 120 < 60 ? 1 : -1, 0)))));
      const { snapshot } = host.stepTick(moveInput(0, t % 90 < 45 ? 1 : -1));
      if (!snapshot) continue;
      const wire = JSON.stringify(snapshot);
      sizes.push(wire.length);
      first ??= snapshot;
      last = snapshot;
      guest.applySnapshot(JSON.parse(wire) as GameSnapshot);
    }
    // The first snapshot carries everything; later ones leave out what did not move (obstacles, floor, config).
    expect(Object.keys(first!.state)).toContain("obstacles");
    expect(Object.keys(last!.state)).not.toContain("obstacles");
    expect(Object.keys(last!.state)).not.toContain("config");
    expect(Object.keys(last!.state)).toContain("units");
    expect(sizes[sizes.length - 1]!).toBeLessThan(sizes[0]! / 2);
    // Everything the guest did not predict matches the host exactly.
    expect(JSON.stringify(guest.state.obstacles)).toBe(JSON.stringify(host.state.obstacles));
    expect(guest.state.score).toEqual(host.state.score);
  });

  it("never draws the host's champion stepping back while it walks steadily", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const delay = 6;
    const wire: { at: number; run: () => void }[] = [];
    let backSteps = 0;
    let prevX = championOfTeam(guest.state, 0).x;
    for (let t = 0; t < 240; t++) {
      const due = wire.filter((p) => p.at <= t);
      for (const p of due) wire.splice(wire.indexOf(p), 1);
      for (const p of due) p.run();
      const net = guest.stepLocal(emptyInput());
      if (net) wire.push({ at: t + delay, run: () => host.pushInput(1, net) });
      const { snapshot } = host.stepTick(moveInput(1, 0));
      if (snapshot) wire.push({ at: t + delay, run: () => guest.applySnapshot(snapshot) });
      const x = championOfTeam(guest.state, 0).x;
      if (guest.state.phase === "fight" && x < prevX - 1e-6) backSteps++;
      prevX = x;
    }
    expect(championOfTeam(host.state, 0).x).toBeGreaterThan(1);
    expect(backSteps).toBe(0);
  });

  it("never stalls or steps back the host champion at 100 ms RTT", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const delay = 3;
    const wire: { at: number; run: () => void }[] = [];
    let backSteps = 0;
    let stallTicks = 0;
    let prevX = championOfTeam(guest.state, 0).x;
    for (let t = 0; t < 300; t++) {
      const due = wire.filter((p) => p.at <= t);
      for (const p of due) wire.splice(wire.indexOf(p), 1);
      for (const p of due) p.run();
      const net = guest.stepLocal(emptyInput());
      if (net) wire.push({ at: t + delay, run: () => host.pushInput(1, net) });
      const { snapshot } = host.stepTick(moveInput(1, 0));
      if (snapshot) wire.push({ at: t + delay, run: () => guest.applySnapshot(snapshot) });
      const x = championOfTeam(guest.state, 0).x;
      if (guest.state.phase === "fight" && t > 200) {
        if (x < prevX - 1e-6) backSteps++;
        else if (Math.abs(x - prevX) < 1e-6) stallTicks++;
      }
      prevX = x;
    }
    expect(backSteps).toBe(0);
    expect(stallTicks).toBe(0);
  });

  it("adjusts guest clockScale toward target host queue depth", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    let snap: GameSnapshot | null = null;
    for (let i = 0; i < 3 && !snap; i++) snap = host.stepTick(emptyInput()).snapshot;
    const first = snap!;
    guest.applySnapshot(first);

    // Feed queueDepth = 0 repeatedly -> guest speeds up slightly (> 1).
    for (let i = 1; i <= 15; i++) {
      guest.applySnapshot({ matchId: CFG.matchId, tick: first.tick + i * 3, inputAcks: [null, { seq: 0, queueDepth: 0 }], state: {}, events: [] });
    }
    expect(guest.clockScale).toBeGreaterThan(1);
    expect(guest.clockScale).toBeLessThanOrEqual(1.025);

    // Feed queueDepth = 5 repeatedly -> guest slows down slightly (< 1).
    for (let i = 16; i <= 40; i++) {
      guest.applySnapshot({ matchId: CFG.matchId, tick: first.tick + i * 3, inputAcks: [null, { seq: 0, queueDepth: 5 }], state: {}, events: [] });
    }
    expect(guest.clockScale).toBeLessThan(1);
    expect(guest.clockScale).toBeGreaterThanOrEqual(0.975);

    // Feed queueDepth = 2 repeatedly -> settles back inside the deadzone (= 1).
    for (let i = 41; i <= 70; i++) {
      guest.applySnapshot({ matchId: CFG.matchId, tick: first.tick + i * 3, inputAcks: [null, { seq: 0, queueDepth: 2 }], state: {}, events: [] });
    }
    expect(guest.clockScale).toBe(1);
  });
});

describe("kill cam over the network", () => {
  /** Host and guest joined by a link with `delay` ticks each way; messages are serialized like on a real channel. */
  function link(delay: number) {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const wire: { at: number; run: () => void }[] = [];
    const packets: KillCamPacket[] = [];
    let now = 0;
    const later = (run: () => void) => wire.push({ at: now + delay, run });
    const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
    const tick = (hostInput: PlayerInput = emptyInput(), guestInput: PlayerInput = emptyInput()) => {
      const due = wire.filter((p) => p.at <= now);
      for (const p of due) wire.splice(wire.indexOf(p), 1);
      for (const p of due) p.run();
      const net = guest.stepLocal(guestInput);
      if (net) {
        const sent = clone(net);
        later(() => host.pushInput(1, sent));
      }
      const out = host.stepTick(hostInput);
      if (out.snapshot) {
        const snap = clone(out.snapshot);
        later(() => guest.applySnapshot(snap));
      }
      if (out.replay) {
        const packet = clone(out.replay);
        packets.push(packet);
        later(() => {
          if (isKillCamPacket(packet)) guest.freeze(packet);
        });
      }
      now++;
      return out;
    };
    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) tick();
    };
    /** Plays until the fight is on, then lets the guest's champion burn to death. */
    const decideRound = () => {
      // Countdown (3 s) plus more than a full replay window of fighting.
      run(180 + REPLAY_TICKS + 20);
      // A slow burn: the death comes more than a replay window later, so the whole replay is plain simulation
      // (a state edited by the test inside the window could not be re-simulated).
      const doomed = championOfTeam(host.state, 1);
      doomed.hp = 14;
      setStatus(doomed, "burn", { time: 5, amount: 10, tick: 0.5 });
      for (let i = 0; i < 200 && !packets.length; i++) tick();
    };
    return { host, guest, packets, tick, run, decideRound };
  }

  it("sends the last moments when a round is decided, and they replay into the host's state", () => {
    const w = link(3);
    w.decideRound();
    expect(w.packets).toHaveLength(1);
    const packet = w.packets[0]!;
    expect(isKillCamPacket(packet)).toBe(true);
    expect(packet.inputs).toHaveLength(REPLAY_TICKS);
    expect(packet.tick).toBe(w.host.state.tick);
    const replayed = structuredClone(packet.start);
    let deaths = 0;
    for (const inputs of packet.inputs) deaths += step(replayed, inputs).filter((e) => e.t === "death").length;
    expect(deaths).toBe(1);
    expect(replayed).toEqual(JSON.parse(JSON.stringify(w.host.state)));
  });

  it("holds the match until the host releases it, ignoring what the guest sends meanwhile", () => {
    const w = link(3);
    w.decideRound();
    expect(w.host.isHolding).toBe(true);
    const held = w.host.state.tick;
    const guestBefore = championOfTeam(w.host.state, 1).x;
    for (let i = 0; i < 300; i++) w.tick(emptyInput(), moveInput(1, 0));
    expect(w.host.state.tick).toBe(held);
    expect(w.host.state.phase).toBe("roundEnd");
    w.host.release();
    w.run(10);
    expect(w.host.state.tick).toBe(held + 10);
    expect(championOfTeam(w.host.state, 1).x).toBe(guestBefore);
  });

  it("freezes the guest on the deciding tick instead of predicting into the next round", () => {
    const w = link(3);
    w.decideRound();
    w.run(10);
    expect(w.guest.frozen).toBe(true);
    expect(w.guest.stepLocal(emptyInput())).toBeNull();
    // Long enough for an unfrozen prediction to run through the round-end delay and the next countdown.
    w.run(400);
    expect(w.guest.state.tick).toBe(w.host.state.tick);
    expect(w.guest.state.phase).toBe("roundEnd");
    expect(w.guest.state.round).toBe(1);

    w.host.release();
    w.run(200);
    expect(w.guest.frozen).toBe(false);
    expect(w.host.state.round).toBe(2);
    expect(w.guest.state.round).toBe(2);
    // Back to normal: the guest predicts ahead of the host's last snapshot again.
    expect(w.guest.pendingCount).toBeGreaterThan(0);
  });

  it("freezes correctly even if the replay arrives before the deciding snapshot", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const snaps: GameSnapshot[] = [];
    let packet: KillCamPacket | null = null;
    for (let i = 0; i < 600 && !packet; i++) {
      if (i === 240) {
        const doomed = championOfTeam(host.state, 1);
        doomed.hp = 14;
        setStatus(doomed, "burn", { time: 5, amount: 10, tick: 0.5 });
      }
      const out = host.stepTick(emptyInput());
      if (out.snapshot) snaps.push(JSON.parse(JSON.stringify(out.snapshot)) as GameSnapshot);
      if (out.replay) packet = out.replay;
    }
    const deciding = snaps.pop()!;
    for (const s of snaps) guest.applySnapshot(s);
    guest.freeze(packet!);
    expect(guest.frozen).toBe(true);
    guest.applySnapshot(deciding);
    expect(guest.frozen).toBe(true);
    expect(guest.state.tick).toBe(packet!.tick);
    expect(guest.state.phase).toBe("roundEnd");
  });

  it("rejects malformed replays", () => {
    expect(isKillCamPacket(null)).toBe(false);
    expect(isKillCamPacket({ tick: 5, start: {}, inputs: [] })).toBe(false);
    expect(isKillCamPacket({ tick: 5, start: { units: [] }, inputs: [[null, null]] })).toBe(false);
    expect(isKillCamPacket({ tick: "5", start: { units: [] }, inputs: [[null, null], [null, null]] })).toBe(false);
    expect(isKillCamPacket({ tick: 5, start: { units: [] }, inputs: [[null, null], [null]] })).toBe(false);
    expect(isKillCamPacket({ tick: 5, start: { units: [] }, inputs: Array.from({ length: 5000 }, () => [null, null]) })).toBe(false);
  });
});

describe("co-op online: both players against two bots", () => {
  const COOP: OnlineMatchConfig = {
    seed: 98765,
    champions: ["pyra", "cairn", "grakk", "lune"],
    matchId: 1,
    mode: "coop",
    difficulty: "hard",
  };

  it("puts the host and the guest on one team and the bots on the other", () => {
    const host = new HostSession(COOP);
    const guest = new GuestSession(COOP, 2);
    expect(guestSlotOf(COOP)).toBe(2);
    expect(guestSlotOf(CFG)).toBe(1);
    for (const s of [host.state, guest.state]) {
      const champs = champions(s);
      expect(champs.map((u) => [u.slot, u.team, u.champion, u.controller])).toEqual([
        [0, 0, "pyra", "human"],
        [1, 1, "cairn", "bot"],
        [2, 0, "grakk", "human"],
        [3, 1, "lune", "bot"],
      ]);
      expect(s.config.players[1]!.difficulty).toBe("hard");
    }
    expect(championOfSlot(host.state, guestSlotOf(COOP)).champion).toBe("grakk");
  });

  it("steers the guest's own champion with the guest's input, not the host's", () => {
    const host = new HostSession(COOP);
    const guest = new GuestSession(COOP, 2);
    for (let t = 0; t < 180; t++) {
      host.pushInput(2, guest.stepLocal(emptyInput()));
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) guest.applySnapshot(snapshot);
    }
    const before = championOfSlot(host.state, 2).x;
    const hostBefore = championOfSlot(host.state, 0).x;
    for (let t = 0; t < 30; t++) {
      host.pushInput(2, guest.stepLocal(moveInput(1, 0)));
      host.stepTick(emptyInput());
    }
    expect(championOfSlot(host.state, 2).x).toBeGreaterThan(before + 1);
    expect(championOfSlot(host.state, 0).x).toBeCloseTo(hostBefore, 1);
  });

  it("predicts the bots exactly as the host plays them (their memory travels in the snapshots)", () => {
    const host = new HostSession(COOP);
    const guest = new GuestSession(COOP, 2);
    // Both players stand still, aiming where they start out aiming: every input the guest predicts is the real one,
    // so whatever the guest predicts differently from the host is the bots deciding on stale memory.
    const idle = (slot: number): PlayerInput => {
      const u = championOfSlot(host.state, slot);
      return { ...emptyInput(), aim: { x: u.x, z: u.z - 6 } };
    };
    const hostIdle = idle(0);
    const guestIdle = idle(2);
    const delay = 4;
    const predicted = new Map<number, string>();
    const wire: { at: number; run: () => void }[] = [];
    let mismatches = 0;
    let compared = 0;
    for (let t = 0; t < 900; t++) {
      for (const p of wire.filter((w) => w.at <= t)) {
        wire.splice(wire.indexOf(p), 1);
        p.run();
      }
      const net = JSON.parse(JSON.stringify(guest.stepLocal(guestIdle))) as unknown;
      wire.push({ at: t + delay, run: () => host.pushInput(2, net) });
      predicted.set(guest.state.tick, JSON.stringify(guest.state.units));
      const out = host.stepTick(hostIdle);
      if (out.replay) host.release();
      const guess = predicted.get(host.state.tick);
      if (guess !== undefined && t > 2 * delay) {
        compared++;
        if (guess !== JSON.stringify(host.state.units)) mismatches++;
      }
      if (out.snapshot) {
        const snap = JSON.parse(JSON.stringify(out.snapshot)) as GameSnapshot;
        wire.push({ at: t + delay, run: () => guest.applySnapshot(snap) });
      }
    }
    // The bots fought: someone was hurt.
    expect(champions(host.state).some((u) => u.hp < u.maxHp || u.dead) || host.state.round > 1).toBe(true);
    expect(compared).toBeGreaterThan(500);
    expect(mismatches).toBe(0);
  });

  it("sends a four-slot kill cam that replays into the host's state", () => {
    const host = new HostSession(COOP);
    let packet: KillCamPacket | null = null;
    for (let i = 0; i < 900 && !packet; i++) {
      if (i === 240) {
        // Both bots burn down slowly: the round is the players' once the whole team is out.
        for (const slot of [1, 3]) {
          const bot = championOfSlot(host.state, slot);
          bot.hp = 14;
          setStatus(bot, "burn", { time: 5, amount: 10, tick: 0.5 });
        }
      }
      packet = host.stepTick(emptyInput()).replay;
    }
    expect(packet).not.toBeNull();
    const wire = JSON.parse(JSON.stringify(packet)) as unknown;
    expect(isKillCamPacket(wire)).toBe(true);
    const k = wire as KillCamPacket;
    expect(k.inputs.every((p) => p.length === 4)).toBe(true);
    const replayed = structuredClone(k.start);
    for (const inputs of k.inputs) step(replayed, inputs);
    expect(replayed).toEqual(JSON.parse(JSON.stringify(host.state)));
    expect(host.state.score).toEqual([1, 0]);
  });

  it("picks two bots that neither player plays", () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 50; i++) {
      const bots = pickCoopBots(["pyra", "grakk"], random);
      expect(bots).toHaveLength(2);
      expect(bots[0]).not.toBe(bots[1]);
      for (const b of bots) expect(["pyra", "grakk"]).not.toContain(b);
    }
  });
});
