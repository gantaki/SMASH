import { NET_SNAPSHOT_EVERY_TICKS, type OnlineMatchConfig } from "@smash/protocol";
import { INPUT_GRACE_TICKS, toNetInput } from "./remoteInput.ts";
import { describe, expect, it } from "vitest";
import { rules } from "@smash/content";
import { championOfSlot, championOfTeam, champions, createRng, emptyInput, setStatus, type PlayerInput } from "@smash/sim";
import {
  GuestSession,
  HostSession,
  MatchHost,
  SnapshotStream,
  isFinalSnapshot,
  guestSlotOf,
  isBotSlot,
  pickBots,
  pickCoopBots,
  type GameSnapshot,
} from "./reconcile.ts";

const CFG: OnlineMatchConfig = {
  seed: 123456,
  champions: ["pyra", "grakk"],
  matchId: 1,
};

it("delivers a standalone result, and resends a requested full state even on a frozen off-cadence tick", () => {
  const host = new HostSession(CFG);
  const stream = new SnapshotStream(CFG.matchId);
  const state = host.state;
  const acks = state.config.players.map(() => ({ seq: 0, queueDepth: 0 }));
  stream.fullNow(state, acks);
  state.tick = 7;
  state.phase = "matchEnd";
  state.winner = 0;
  state.score = [3, 1];
  const final = stream.afterTick(state, [{ t: "matchEnd", winner: 0, score: [3, 1] }], acks, false)!;
  expect(isFinalSnapshot(final)).toBe(true);
  expect(new GuestSession(CFG, 1).applySnapshot(final)?.authState.score).toEqual([3, 1]);
  expect(stream.afterTick(state, [], acks)).toBeNull();
  stream.requestFull();
  const resent = stream.afterTick(state, [], acks)!;
  expect(isFinalSnapshot(resent)).toBe(true);
  expect(resent.events).toEqual([]);
});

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
  it("accepts the new match's first command after late commands and snapshots from the previous match", () => {
    const cfg = { ...CFG, matchId: CFG.matchId + 1 }; // Even when the seed and players are identical.
    const host = new HostSession(cfg);
    const guest = new GuestSession(cfg, 1);
    const oldSnapshot: GameSnapshot = {
      matchId: CFG.matchId, tick: 600, base: -1, state: {}, events: [], inputAcks: [null, { seq: 600, queueDepth: 0 }],
    };
    host.pushInput(1, toNetInput(CFG.matchId, 600, moveInput(-1, 0)));
    host.pushInput(1, guest.stepLocal(moveInput(1, 0)));
    expect(guest.applySnapshot(oldSnapshot)).toBeNull();
    expect(guest.applySnapshot({ ...oldSnapshot, matchId: cfg.matchId, tick: NaN })).toBeNull();
    expect(guest.pendingCount).toBe(1);
    host.stepTick(emptyInput());
    host.stepTick(emptyInput());
    const { snapshot } = host.stepTick(emptyInput());
    // The command played, and two ticks played on it held since: they stand for the guest's next two commands.
    expect(snapshot!.inputAcks[1]?.seq).toBe(3);
    expect(guest.applySnapshot(snapshot!)).not.toBeNull();
    expect(guest.pendingCount).toBe(0);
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
    // The silent player's ticks were played on its last command, then on none: they stand for the commands it sent.
    expect(snap.inputAcks.map((ack) => ack?.seq)).toEqual([undefined, snap.tick, snap.tick, snap.tick, snap.tick, snap.tick]);
    expect(host.inputStats(2)!.starved).toBeGreaterThanOrEqual(snap.tick - lastHeard);
    expect(championOfSlot(host.state, 2).move.x).toBe(0);
    expect(host.inputStats(2)!.starved).toBeGreaterThan(host.inputStats(4)!.starved);
    expect(host.inputStats(0)).toBeNull();
    expect(championOfSlot(host.state, 4).move.x).toBe(1);
    expect(championOfSlot(host.state, 5).move.x).toBe(-1);
    expect(guests[1]!.pendingCount).toBe(0);
    expect(guests[4]!.pendingCount).toBe(0);
    for (let i = 0; i < 3; i++) tick();
    expect(guests[1]!.pendingCount).toBe(0);
    expect(championOfSlot(host.state, 2).move.x).toBe(1);
    for (const guest of guests) expect(guest.state.units).toEqual(host.state.units);
  });

  // A page held up (a long frame) runs the ticks it missed at once after, and sends their commands at once: the host has
  // played those ticks on the command it held. Counted twice, the champion jumped ahead on the snapshots of the stall
  // and was pulled back when its commands came in; a page that stalled often twitched on the spot.
  for (const snapsFirst of [false, true]) {
    it(`keeps a walking guest whose page stalls from being pulled back (${snapsFirst ? "snapshots" : "ticks"} first after the stall)`, () => {
      const host = new HostSession(CFG);
      const guest = new GuestSession(CFG, 1);
      const delay = 3;
      const inputs: { at: number; net: unknown }[] = [];
      const snaps: { at: number; snap: GameSnapshot }[] = [];
      // Walking toward +x from the fight's start (nothing stands in the way); the page stalls 8 ticks out of every 40.
      const fightAt = rules.countdown * rules.tickRate;
      const stalled = (t: number) => t % 40 >= 32;
      let missed = 0;
      let lastX = championOfSlot(guest.state, 1).x;
      let worstBack = 0;
      const watch = () => {
        const x = championOfSlot(guest.state, 1).x;
        worstBack = Math.max(worstBack, lastX - x);
        lastX = x;
      };
      const runTicks = (n: number, t: number) => {
        const walk = t >= fightAt ? moveInput(1, 0, 10, 0) : moveInput(0, 0, 10, 0);
        for (let i = 0; i < n; i++) inputs.push({ at: t + delay, net: guest.stepLocal(walk) });
        watch();
      };
      const applySnaps = (t: number) => {
        while (snaps.length && snaps[0]!.at <= t) guest.applySnapshot(snaps.shift()!.snap);
        watch();
      };
      for (let t = 0; t < fightAt + 240; t++) {
        while (inputs.length && inputs[0]!.at <= t) host.pushInput(1, inputs.shift()!.net);
        if (stalled(t)) missed++;
        else {
          if (!snapsFirst) runTicks(missed + 1, t);
          applySnaps(t);
          if (snapsFirst) runTicks(missed + 1, t);
          missed = 0;
        }
        const { snapshot } = host.stepTick(emptyInput());
        if (snapshot) snaps.push({ at: t + delay, snap: snapshot });
      }
      expect(championOfSlot(host.state, 1).x).toBeGreaterThan(8);
      expect(worstBack).toBeLessThan(1e-9);
      // Standing still, the guest settles where the host has it.
      for (let t = fightAt + 240; t < fightAt + 270; t++) {
        while (inputs.length && inputs[0]!.at <= t) host.pushInput(1, inputs.shift()!.net);
        inputs.push({ at: t + delay, net: guest.stepLocal(moveInput(0, 0, 10, 0)) });
        applySnaps(t);
        const { snapshot } = host.stepTick(emptyInput());
        if (snapshot) snaps.push({ at: t + delay, snap: snapshot });
      }
      expect(championOfSlot(guest.state, 1).x).toBeCloseTo(championOfSlot(host.state, 1).x, 6);
    });
  }

  it("keeps a walking guest's moves when its link gets slower for good", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const inputs: { at: number; net: unknown }[] = [];
    const snaps: { at: number; snap: GameSnapshot }[] = [];
    const fightAt = rules.countdown * rules.tickRate;
    const slowerAt = fightAt + 60;
    let stood = 0;
    for (let t = 0; t < fightAt + 240; t++) {
      // Commands take 3 ticks, then 7 from `slowerAt` on; the ones in flight keep their time (they come in order).
      const delay = t < slowerAt ? 3 : 7;
      while (inputs.length && inputs[0]!.at <= t) host.pushInput(1, inputs.shift()!.net);
      while (snaps.length && snaps[0]!.at <= t) guest.applySnapshot(snaps.shift()!.snap);
      const walking = t >= fightAt && t < fightAt + 200;
      inputs.push({ at: t + delay, net: guest.stepLocal(moveInput(walking ? 1 : 0, 0, 10, 0)) });
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) snaps.push({ at: t + 3, snap: snapshot });
      // Once its first step has come in, the host walks the champion every tick the guest did.
      if (t >= fightAt + 10 && t < fightAt + 200 && championOfSlot(host.state, 1).move.x === 0) stood++;
    }
    expect(stood).toBe(0);
    expect(championOfSlot(guest.state, 1).x).toBeCloseTo(championOfSlot(host.state, 1).x, 6);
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

    const snaps: GameSnapshot[] = [];
    for (let t = 0; t < 3; t++) {
      host.pushInput(1, queued[t]);
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) snaps.push(snapshot);
    }
    expect(snaps.length).toBeGreaterThan(0);
    // The last snapshot only acknowledged the first 3 inputs; 3 remain unacknowledged
    for (const snap of snaps) expect(guest.applySnapshot(snap)).not.toBeNull();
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

    for (const snap of snaps) expect(guest.applySnapshot(snap)).not.toBeNull();
    expect(guest.applySnapshot(older)).toBeNull();
    expect(guest.applySnapshot(newest)).toBeNull();
    expect(guest.needsFull).toBe(false);
  });

  it("asks for a full snapshot after missing one, and is whole again once it comes", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    let missed = 0;
    let asked = false;
    for (let t = 0; t < 400; t++) {
      host.pushInput(1, guest.stepLocal(moveInput(t % 100 < 50 ? 1 : -1, 0)));
      const { snapshot } = host.stepTick(moveInput(0, t % 70 < 35 ? 1 : -1));
      if (!snapshot) continue;
      // One snapshot in the fight is lost on the way: the deltas after it build on a state the guest never had.
      if (t >= 250 && !missed) {
        missed = snapshot.tick;
        continue;
      }
      const res = guest.applySnapshot(JSON.parse(JSON.stringify(snapshot)) as GameSnapshot);
      if (missed && !asked) {
        expect(res).toBeNull();
        expect(guest.needsFull).toBe(true);
        asked = true;
        host.requestFull();
      }
    }
    expect(missed).toBeGreaterThan(0);
    expect(asked).toBe(true);
    expect(guest.needsFull).toBe(false);
    expect(JSON.stringify(guest.state.obstacles)).toBe(JSON.stringify(host.state.obstacles));
    expect(guest.state.units.map((u) => u.hp)).toEqual(host.state.units.map((u) => u.hp));
    expect(guest.state.score).toEqual(host.state.score);
  });

  it("carries a replacement and one queued tap across snapshots without replaying either edge", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    for (let i = 0; i < rules.tickRate * rules.countdown; i++) {
      host.pushInput(1, guest.stepLocal(emptyInput()));
      const { snapshot } = host.stepTick(emptyInput());
      if (snapshot) guest.applySnapshot(snapshot);
    }
    const starts: string[] = [];
    const cancels: string[] = [];
    let queued = false;
    // The guest plays Grakk. Replace the first swing with Axe Throw, then queue a tap 0.15 s before release.
    for (let t = 0; t < rules.tickRate * 2; t++) {
      const input = emptyInput();
      input.press = t === 0 || t === 33 ? ["primary"] : t === 3 ? ["secondary"] : [];
      host.pushInput(1, guest.stepLocal(input));
      const { snapshot } = host.stepTick(emptyInput());
      if (!snapshot) continue;
      const result = guest.applySnapshot(JSON.parse(JSON.stringify(snapshot)) as GameSnapshot)!;
      for (const event of result.events) {
        if (event.t === "castStart") starts.push(event.slot);
        if (event.t === "castCancel") cancels.push(event.reason);
      }
      const authoritative = championOfSlot(host.state, 1);
      queued ||= authoritative.buffer.length > 0;
      expect(championOfSlot(guest.state, 1).buffer).toEqual(authoritative.buffer);
    }
    expect(queued).toBe(true);
    expect(cancels).toEqual(["replaced"]);
    expect(starts).toEqual(["primary", "secondary", "primary"]);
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

describe("a remote player starting its commands over", () => {
  it("takes commands counted from 1 again after resetInput, and none before it", () => {
    const host = new MatchHost(CFG);
    let seq = 0;
    for (let i = 0; i < 30; i++) {
      host.pushInput(1, toNetInput(CFG.matchId, ++seq, moveInput(1, 0)));
      host.step();
    }
    expect(host.acks()[1]?.seq).toBe(30);
    // A page loaded again counts from 1: refused until the slot starts over.
    host.pushInput(1, toNetInput(CFG.matchId, 1, moveInput(-1, 0)));
    expect(host.acks()[1]?.queueDepth).toBe(0);
    host.resetInput(1);
    expect(host.acks()[1]).toEqual({ seq: 0, queueDepth: 0 });
    host.pushInput(1, toNetInput(CFG.matchId, 1, moveInput(-1, 0)));
    host.step();
    expect(host.acks()[1]?.seq).toBe(1);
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
    // The first snapshot carries everything; later ones leave out what did not move (obstacles, floor, config), and of
    // the units only the fields that changed.
    expect(first!.base).toBe(-1);
    expect(Object.keys(first!.state)).toContain("obstacles");
    expect(last!.base).toBeGreaterThan(0);
    expect(Object.keys(last!.state)).not.toContain("obstacles");
    expect(Object.keys(last!.state)).not.toContain("config");
    expect(Object.keys(last!.state)).toContain("units");
    expect(JSON.stringify(last!.state)).not.toContain('"champion"');
    expect(sizes[sizes.length - 1]!).toBeLessThan(sizes[0]! / 8);
    // Everything the guest did not predict matches the host exactly.
    expect(JSON.stringify(guest.state.obstacles)).toBe(JSON.stringify(host.state.obstacles));
    expect(guest.state.score).toEqual(host.state.score);
  });

  it("holds snapshots while the link is busy, then sends one with everything since the last that went", () => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    let hostEvents = 0;
    let guestEvents = 0;
    let sent = 0;
    // The link carries one snapshot in five ticks' time: fewer go, none waits in a queue.
    for (let t = 0; t < 600; t++) {
      host.pushInput(1, guest.stepLocal(moveInput(t % 120 < 60 ? 1 : -1, 0)));
      const busy = t % 5 !== 0;
      const { events, snapshot } = host.stepTick(moveInput(0, t % 90 < 45 ? 1 : -1), !busy);
      hostEvents += events.length;
      if (busy) expect(snapshot).toBeNull();
      if (!snapshot) continue;
      sent++;
      const res = guest.applySnapshot(JSON.parse(JSON.stringify(snapshot)) as GameSnapshot);
      if (res) guestEvents += res.events.length;
    }
    // A snapshot held while due goes the first tick the link is clear, not up to three ticks later: every clear tick
    // but the very first (nothing was due yet) sends one.
    expect(sent).toBe(600 / 5 - 1);
    expect(host.heldTicks).toBeGreaterThan(0);
    expect(guest.pendingCount).toBeLessThanOrEqual(5);
    // The events of held ticks are not lost: each reaches the guest once, with the next snapshot that goes.
    for (;;) {
      host.pushInput(1, guest.stepLocal(emptyInput()));
      const { events, snapshot } = host.stepTick(emptyInput(), true);
      hostEvents += events.length;
      if (!snapshot) continue;
      guestEvents += guest.applySnapshot(snapshot)?.events.length ?? 0;
      break;
    }
    expect(hostEvents).toBeGreaterThan(0);
    expect(guestEvents).toBe(hostEvents);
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

  // A server's snapshots reach every player late by a varying amount, in order (a reliable channel holds a late one
  // and lets the next one out right behind it). A champion running steadily must stay running in the prediction
  // meanwhile: if it stops between two snapshots, its run is drawn as a stutter.
  it.each([
    { name: "50-150 ms", base: 3, jitter: 6 },
    { name: "a 400 ms round trip, 200-300 ms each way", base: 12, jitter: 6 },
  ])("keeps the host's champion running when snapshots come with the jitter of a real network ($name)", ({ base, jitter }) => {
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const rng = createRng(9);
    const wire: { at: number; run: () => void }[] = [];
    let lastArrival = 0;
    let slowTicks = 0;
    let fightTicks = 0;
    for (let t = 0; t < 900; t++) {
      const due = wire.filter((p) => p.at <= t);
      for (const p of due) wire.splice(wire.indexOf(p), 1);
      for (const p of due) p.run();
      const net = guest.stepLocal(emptyInput());
      wire.push({ at: t + base + rng.int(jitter), run: () => host.pushInput(1, net) });
      const { snapshot } = host.stepTick(moveInput(t % 240 < 120 ? 1 : -1, 0));
      if (snapshot) {
        lastArrival = Math.max(lastArrival, t + base + rng.int(jitter));
        wire.push({ at: lastArrival, run: () => guest.applySnapshot(snapshot) });
      }
      const mine = championOfTeam(guest.state, 0);
      // Away from the turns (and from when the guest learns of them), where the speed really drops.
      if (guest.state.phase === "fight" && (t - base * 2) % 120 > 40) {
        fightTicks++;
        if (Math.hypot(mine.vx, mine.vz) < rules.movement.speed * 0.5) slowTicks++;
      }
    }
    expect(fightTicks).toBeGreaterThan(300);
    expect(slowTicks).toBe(0);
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
      guest.applySnapshot({ matchId: CFG.matchId, tick: first.tick + i * 3, base: first.tick + (i - 1) * 3, inputAcks: [null, { seq: 0, queueDepth: 0 }], state: {}, events: [] });
    }
    expect(guest.clockScale).toBeGreaterThan(1);
    expect(guest.clockScale).toBeLessThanOrEqual(1.025);

    // Feed queueDepth = 5 repeatedly -> guest slows down slightly (< 1).
    for (let i = 16; i <= 40; i++) {
      guest.applySnapshot({ matchId: CFG.matchId, tick: first.tick + i * 3, base: first.tick + (i - 1) * 3, inputAcks: [null, { seq: 0, queueDepth: 5 }], state: {}, events: [] });
    }
    expect(guest.clockScale).toBeLessThan(1);
    expect(guest.clockScale).toBeGreaterThanOrEqual(0.975);

    // Feed queueDepth = 2 repeatedly -> settles back inside the deadzone (= 1).
    for (let i = 41; i <= 70; i++) {
      guest.applySnapshot({ matchId: CFG.matchId, tick: first.tick + i * 3, base: first.tick + (i - 1) * 3, inputAcks: [null, { seq: 0, queueDepth: 2 }], state: {}, events: [] });
    }
    expect(guest.clockScale).toBe(1);
  });
});

describe("a round decided online", () => {
  it("sends a death at once, not on the next snapshot tick: the guest slows down with the host", () => {
    // Three starts a tick apart: the deaths fall on every phase of the snapshot cycle, not only on a snapshot tick.
    const deathTicks = new Set<number>();
    for (const start of [240, 241, 242]) {
      // 2v2: the first death does not end the round (which is sent at once anyway).
      const host = new HostSession({ ...CFG, champions: ["pyra", "grakk", "pyra", "grakk"] });
      let died = false;
      for (let i = 0; i < 900 && !died; i++) {
        if (i === start) {
          const doomed = championOfSlot(host.state, 1);
          doomed.hp = 14;
          setStatus(doomed, "burn", { time: 5, amount: 10, tick: 0.5 });
        }
        const out = host.stepTick(emptyInput());
        if (!out.events.some((e) => e.t === "death")) continue;
        expect(host.state.phase).toBe("fight");
        died = true;
        deathTicks.add(host.state.tick % NET_SNAPSHOT_EVERY_TICKS);
        expect(out.snapshot).not.toBeNull();
        expect(out.snapshot!.events.some((e) => e.t === "death")).toBe(true);
      }
      expect(died).toBe(true);
    }
    expect(deathTicks.size).toBe(NET_SNAPSHOT_EVERY_TICKS);
  });

  it("plays straight on: the host never holds the match, and the guest predicts through the round's end", () => {
    const delay = 3;
    const host = new HostSession(CFG);
    const guest = new GuestSession(CFG, 1);
    const wire: { at: number; run: () => void }[] = [];
    const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
    let decided = -1;
    for (let now = 0; now < 900; now++) {
      const due = wire.filter((p) => p.at <= now);
      for (const p of due) wire.splice(wire.indexOf(p), 1);
      for (const p of due) p.run();
      if (now === 240) {
        // The guest's champion burns down: the round is the host's.
        const doomed = championOfTeam(host.state, 1);
        doomed.hp = 14;
        setStatus(doomed, "burn", { time: 5, amount: 10, tick: 0.5 });
      }
      const sent = clone(guest.stepLocal(moveInput(1, 0)));
      wire.push({ at: now + delay, run: () => host.pushInput(1, sent) });
      const before = host.state.tick;
      const out = host.stepTick(emptyInput());
      // Every call is a tick, the deciding one and those after it too.
      expect(host.state.tick).toBe(before + 1);
      if (out.events.some((e) => e.t === "roundEnd")) decided = now;
      if (out.snapshot) {
        const snap = clone(out.snapshot);
        wire.push({ at: now + delay, run: () => guest.applySnapshot(snap) });
      }
    }
    expect(decided).toBeGreaterThan(240);
    expect(host.state.score).toEqual([1, 0]);
    expect(host.state.round).toBe(2);
    expect(guest.state.round).toBe(2);
    // The guest still predicts ahead of the host's last snapshot.
    expect(guest.pendingCount).toBeGreaterThan(0);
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

  it("walks the bots as the host will, turns and all, and never runs their minds (ADR 0061, ADR 0074)", () => {
    const host = new HostSession(COOP);
    const guest = new GuestSession(COOP, 2);
    const idle = (slot: number): PlayerInput => {
      const u = championOfSlot(host.state, slot);
      return { ...emptyInput(), aim: { x: u.x, z: u.z - 6 } };
    };
    const hostIdle = idle(0);
    const guestIdle = idle(2);
    const delay = 4;
    const wire: { at: number; run: () => void }[] = [];
    const memory = JSON.stringify(guest.state.bots);
    // What each bot walks on each tick: as the host played it, and as the guest had it beforehand.
    const walked = new Map<string, { x: number; z: number }>();
    const predicted = new Map<string, { x: number; z: number; ahead: number }>();
    for (let t = 0; t < 900; t++) {
      for (const p of wire.filter((w) => w.at <= t)) {
        wire.splice(wire.indexOf(p), 1);
        p.run();
      }
      const net = JSON.parse(JSON.stringify(guest.stepLocal(guestIdle))) as unknown;
      wire.push({ at: t + delay, run: () => host.pushInput(2, net) });
      const out = host.stepTick(hostIdle);
      for (const slot of [1, 3]) if (!championOfSlot(host.state, slot).dead) walked.set(`${slot}@${host.state.tick}`, championOfSlot(host.state, slot).move);
      if (!out.snapshot) continue;
      // The bots' memory stays on the host.
      expect("bots" in out.snapshot.state).toBe(false);
      const snap = JSON.parse(JSON.stringify(out.snapshot)) as GameSnapshot;
      wire.push({
        at: t + delay,
        run: () => {
          const res = guest.applySnapshot(snap);
          if (!res || res.authState.phase !== "fight") return;
          for (const slot of [1, 3]) {
            if (!championOfSlot(res.authState, slot).dead) predicted.set(`${slot}@${guest.state.tick}`, { ...championOfSlot(guest.state, slot).move, ahead: guest.state.tick - res.authState.tick });
          }
        },
      });
    }
    // The bots fought: someone was hurt.
    expect(champions(host.state).some((u) => u.hp < u.maxHp || u.dead) || host.state.round > 1).toBe(true);
    let checked = 0;
    for (const [when, guess] of predicted) {
      const move = walked.get(when);
      if (!move) continue;
      expect(guess.ahead).toBeGreaterThan(4);
      expect(Math.hypot(guess.x - move.x, guess.z - move.z), when).toBeLessThan(0.001);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
    expect(new Set([...walked.values()].map((m) => `${m.x.toFixed(1)},${m.z.toFixed(1)}`)).size).toBeGreaterThan(20);
    // The guest never decided for a bot: their memory is as the match began.
    expect(JSON.stringify(guest.state.bots)).toBe(memory);
  });

  it("takes in snapshots that come together with one replay, the same prediction as one by one", () => {
    const run = (together: boolean) => {
      const host = new HostSession(COOP);
      const guest = new GuestSession(COOP, 2);
      const held: GameSnapshot[] = [];
      for (let t = 0; t < 600; t++) {
        const move = { ...emptyInput(), move: { x: Math.sin(t / 40), z: Math.cos(t / 55) } };
        host.pushInput(2, JSON.parse(JSON.stringify(guest.stepLocal(move))));
        const { snapshot } = host.stepTick(emptyInput());
        if (snapshot) held.push(JSON.parse(JSON.stringify(snapshot)) as GameSnapshot);
        // Every fourth snapshot tick, what came in is taken in: all at once, or each read as it comes.
        if (t % (4 * NET_SNAPSHOT_EVERY_TICKS) === 0) {
          for (const snap of held.splice(0)) {
            guest.applySnapshot(snap);
            if (!together) void guest.state;
          }
        }
      }
      return JSON.stringify(guest.state.units);
    };
    expect(run(true)).toBe(run(false));
  });

  it("ends the round for the players once the whole bot team is out", () => {
    const host = new HostSession(COOP);
    let decided = false;
    for (let i = 0; i < 900 && !decided; i++) {
      if (i === 240) {
        // Both bots burn down slowly: the round is the players' once the whole team is out.
        for (const slot of [1, 3]) {
          const bot = championOfSlot(host.state, slot);
          bot.hp = 14;
          setStatus(bot, "burn", { time: 5, amount: 10, tick: 0.5 });
        }
      }
      decided = host.stepTick(emptyInput()).events.some((e) => e.t === "roundEnd");
    }
    expect(decided).toBe(true);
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

  it("picks five different bots for a 3v3 against bots, none the player's", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const bots = pickBots(["pyra"], 5, random);
    expect(new Set(bots).size).toBe(5);
    expect(bots).not.toContain("pyra");
  });

  it("plays the slots a server's room names with bots, and a P2P co-op room's odd slots", () => {
    expect([0, 1, 2, 3, 4, 5].map((s) => isBotSlot({ bots: [1, 2, 3, 4, 5] }, s))).toEqual([false, true, true, true, true, true]);
    expect([0, 1, 2, 3].map((s) => isBotSlot({ mode: "coop" }, s))).toEqual([false, true, false, true]);
    expect(isBotSlot({ mode: "coop", bots: [] }, 1)).toBe(false);
    const host = new MatchHost({ ...CFG, champions: ["pyra", "grakk", "lune", "cairn", "gochu", "tally"], bots: [1, 3, 5] }, [0]);
    expect(host.state.units.filter((u) => u.kind === "champion").map((u) => (u as { controller: string }).controller)).toEqual(["human", "bot", "human", "bot", "human", "bot"]);
  });
});
