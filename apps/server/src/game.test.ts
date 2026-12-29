import { describe, expect, it } from "vitest";
import { GuestSession, type GameSnapshot } from "@smash/netcode";
import { CLOSE_TAKEN_OVER, MATCH_FOUND_MS, PROTOCOL_VERSION, RESUME_GRACE_MS, packInputs, type ClientMessage, type OnlineMatchConfig, type ServerMessage } from "@smash/protocol";
import type { ChampionId } from "@smash/content";
import { championOfSlot, createRng, emptyInput, TICK_DT } from "@smash/sim";
import { GameServer, LIST_PUSH_MS, type CloseInfo, type PlayerConnection } from "./game.ts";
import { LOAD_WAIT_S, RELOAD_WAIT_S } from "./match.ts";

/** A player's client, as the server sees it: messages in, messages out. */
class FakeClient {
  readonly got: ServerMessage[] = [];
  private link: PlayerConnection;
  /** The token of the first welcome: the one the client keeps to come back. */
  token = "";
  /** Connections of this client the server closed (a newer one took the player over), and the last close code. */
  closedByServer = 0;
  closeCode: number | undefined;
  session: GuestSession | null = null;
  /** What the server sends is lost on the way (a connection dying). */
  deaf = false;
  slot = -1;
  matchId = 0;
  applied = 0;

  constructor(private readonly server: GameServer) {
    this.link = this.open();
  }

  private open(): PlayerConnection {
    return this.server.connect({
      send: (text) => this.arrive(JSON.parse(text) as ServerMessage),
      bufferedAmount: () => 0,
      close: (code) => {
        this.closedByServer++;
        this.closeCode = code;
      },
    });
  }

  say(msg: ClientMessage): void {
    this.link.receive(JSON.stringify(msg));
  }

  /** Leaves on purpose (the menu's Leave): says so, then closes. */
  leave(): void {
    this.say({ t: "leave" });
    this.link.close({ code: 1000 });
  }

  /** The connection drops (a network gone, a tab the browser stopped). */
  drop(info: CloseInfo = { code: 1006 }): void {
    this.link.close(info);
  }

  /** A new connection, as after a drop; the old one is kept to close later (`dropOld`). */
  reconnect(): PlayerConnection {
    const old = this.link;
    this.link = this.open();
    return old;
  }

  /** Comes back with its token. `reloaded`: the page was loaded again and has no match. */
  resume(reloaded = false): void {
    if (reloaded) {
      this.session = null;
      this.matchId = 0;
    }
    this.reconnect();
    this.say({ t: "resume", version: PROTOCOL_VERSION, token: this.token, matchId: this.matchId, report: { closeCode: 1006, hidden: true, hiddenMs: 12_000 } });
  }

  last<T extends ServerMessage["t"]>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.got.filter((m) => m.t === t).at(-1) as Extract<ServerMessage, { t: T }> | undefined;
  }

  private arrive(msg: ServerMessage): void {
    if (this.deaf) return;
    this.got.push(msg);
    if (msg.t === "welcome" && !this.token) this.token = msg.token;
    if (msg.t === "matchStart") {
      const { t: _t, slot, ...cfg } = msg;
      this.slot = slot;
      this.matchId = cfg.matchId;
      this.session = new GuestSession(cfg as OnlineMatchConfig, slot);
    }
    if (msg.t === "snap" && this.session) {
      if (this.session.applySnapshot(JSON.parse(JSON.stringify(msg.snap)) as GameSnapshot)) this.applied++;
    }
  }
}

/** The server's clock and timers, stepped by hand. */
class FakeTime {
  now = 1_000_000;
  private timers: { at: number; fn: () => void }[] = [];
  schedule = (ms: number, fn: () => void) => {
    const timer = { at: this.now + ms, fn };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((t) => t !== timer);
    };
  };
  pass(ms: number): void {
    this.now += ms;
    const due = this.timers.filter((t) => t.at <= this.now);
    this.timers = this.timers.filter((t) => t.at > this.now);
    for (const t of due) t.fn();
  }
}

const setup = () => {
  const rng = createRng(3);
  const time = new FakeTime();
  const log: { event: string; fields: Record<string, unknown> }[] = [];
  const server = new GameServer({
    randomInt: (n) => rng.int(n),
    random: () => rng.next(),
    now: () => time.now,
    schedule: time.schedule,
    log: (event, fields) => log.push({ event, fields }),
  });
  const a = new FakeClient(server);
  const b = new FakeClient(server);
  a.say({ t: "hello", version: PROTOCOL_VERSION, name: "Alice" });
  b.say({ t: "hello", version: PROTOCOL_VERSION, name: "Bob" });
  return { server, a, b, time, log };
};

const startDuel = () => {
  const ctx = setup();
  const { a, b } = ctx;
  a.say({ t: "create", champion: "pyra", format: { size: 1, vs: "players" } });
  const code = a.last("room")!.room.code;
  b.say({ t: "join", code, champion: "grakk" });
  b.say({ t: "team", team: 1 });
  a.say({ t: "ready", ready: true, arena: "classic" });
  b.say({ t: "ready", ready: true });
  return { ...ctx, code };
};

/** Both clients play `ticks` ticks: each predicts and sends its command, the server runs its tick. */
function play(server: GameServer, clients: FakeClient[], ticks: number, input = (_c: FakeClient, _t: number) => emptyInput()) {
  for (let t = 0; t < ticks; t++) {
    for (const c of clients) {
      const net = c.session!.stepLocal(input(c, t));
      c.say(packInputs([net], c.session!.ackTick));
    }
    server.advance(TICK_DT);
  }
}

describe("game server", () => {
  it("welcomes a player and refuses a client of another protocol", () => {
    const rng = createRng(1);
    const server = new GameServer({ randomInt: (n) => rng.int(n), random: () => rng.next() });
    const c = new FakeClient(server);
    expect(c.got[0]).toMatchObject({ t: "welcome", version: PROTOCOL_VERSION });
    c.say({ t: "create", champion: "pyra", format: { size: 1, vs: "players" } });
    expect(c.last("error")?.code).toBe("bad_message");
    c.say({ t: "hello", version: PROTOCOL_VERSION - 1, name: "Old" });
    expect(c.last("error")?.code).toBe("bad_version");
  });

  it("starts a match when both are ready, and the fight once both have loaded", () => {
    const { server, a, b } = startDuel();
    expect(a.slot).toBe(0);
    expect(b.slot).toBe(1);
    expect(a.last("room")!.room.playing).toBe(true);
    server.advance(1);
    expect(a.last("go")).toBeUndefined();
    a.say({ t: "loaded", matchId: a.matchId });
    expect(a.last("go")).toBeUndefined();
    b.say({ t: "loaded", matchId: b.matchId });
    expect(a.last("go")?.matchId).toBe(1);
    expect(b.last("go")?.matchId).toBe(1);
  });

  it("starts the fight without a player that never loads", () => {
    const { server, a } = startDuel();
    a.say({ t: "loaded", matchId: a.matchId });
    server.advance(LOAD_WAIT_S + 0.1);
    expect(a.last("go")).toBeDefined();
  });

  it("runs the match from both players' commands, and each player's state follows the server's", () => {
    const { server, a, b } = startDuel();
    for (const c of [a, b]) c.say({ t: "loaded", matchId: c.matchId });
    // Past the countdown, then everyone walks: the host's champion east, the other's west.
    play(server, [a, b], 60 * 5, (c) => ({ ...emptyInput(), move: { x: c.slot === 0 ? 1 : -1, z: 0 } }));
    const match = (server as unknown as { matches: Map<unknown, { state: import("@smash/sim").MatchState }> }).matches.values().next().value!;
    expect(a.applied).toBeGreaterThan(50);
    expect(b.applied).toBeGreaterThan(50);
    const serverA = championOfSlot(match.state, 0);
    const serverB = championOfSlot(match.state, 1);
    expect(serverA.x).toBeGreaterThan(-100);
    for (const c of [a, b]) {
      const mine = championOfSlot(c.session!.state, c.slot);
      const onServer = c.slot === 0 ? serverA : serverB;
      // The prediction runs a few ticks ahead of the last snapshot: close, not equal.
      expect(Math.hypot(mine.x - onServer.x, mine.z - onServer.z)).toBeLessThan(1.5);
    }
  });

  it("keeps totals that only grow: matches, ticks, the snapshots and commands of each path", () => {
    const { server, a, b } = startDuel();
    for (const c of [a, b]) c.say({ t: "loaded", matchId: c.matchId });
    play(server, [a, b], 30);
    const during = server.totals();
    expect(during.started).toBe(1);
    expect(during.ticks).toBeGreaterThan(0);
    expect(during.traffic.snapshots.tcp).toBeGreaterThan(0);
    expect(during.traffic.snapshotBytes.tcp).toBeGreaterThan(during.traffic.snapshots.tcp);
    expect(during.traffic.inputPackets.tcp).toBe(60);
    expect(during.traffic.snapshots.udp).toBe(0);
    expect(server.playerPaths()).toEqual({ udp: 0, tcp: 2, lobby: 0, away: 0 });
    b.leave();
    expect(server.playerPaths()).toEqual({ udp: 0, tcp: 0, lobby: 1, away: 0 });
    const after = server.totals();
    expect(after).toMatchObject({ abandoned: 1, played: 0 });
    expect(after.ticks).toBe(during.ticks);
  });

  it("builds each player's snapshots on the newest one it confirmed with its commands (ADR 0063)", () => {
    const { server, a, b } = startDuel();
    for (const c of [a, b]) c.say({ t: "loaded", matchId: c.matchId });
    play(server, [a, b], 60);
    const confirmed = b.session!.ackTick;
    expect(confirmed).toBeGreaterThan(0);
    // b's confirmations stop getting through (its snapshots are lost): every delta to it still builds on the last.
    for (let t = 0; t < 30; t++) {
      a.say(packInputs([a.session!.stepLocal(emptyInput())], a.session!.ackTick));
      b.say(packInputs([b.session!.stepLocal(emptyInput())], confirmed));
      server.advance(TICK_DT);
    }
    const toB = b.last("snap")!.snap as GameSnapshot;
    const toA = a.last("snap")!.snap as GameSnapshot;
    expect(toB.base).toBe(confirmed);
    expect(toA.base).toBeGreaterThan(confirmed);
    expect(toB.eventTicks).toHaveLength(toB.events.length);
    expect(b.session!.missedCount).toBe(0);
  });

  it("sends a full snapshot to a player that asks for one", () => {
    const { server, a, b } = startDuel();
    for (const c of [a, b]) c.say({ t: "loaded", matchId: c.matchId });
    play(server, [a, b], 30);
    a.say({ t: "resync", matchId: a.matchId });
    play(server, [a, b], 1);
    const snap = a.last("snap")!.snap as GameSnapshot;
    expect(snap.base).toBe(-1);
    expect((b.last("snap")!.snap as GameSnapshot).base).not.toBe(-1);
  });

  it("stops the match when a player leaves, and tells the other", () => {
    const { server, a, b } = startDuel();
    for (const c of [a, b]) c.say({ t: "loaded", matchId: c.matchId });
    play(server, [a, b], 10);
    b.leave();
    expect(server.matchCount).toBe(0);
    const room = a.last("room")!.room;
    expect(room.players).toHaveLength(1);
    expect(room.playing).toBe(false);
  });

  it("starts a rematch when both ask for one after the match", () => {
    const { server, a, b } = startDuel();
    (server as unknown as { matches: Map<unknown, { stop(): void }> }).matches.values().next().value!.stop();
    a.say({ t: "rematch", ready: true, champion: "lune" });
    b.say({ t: "rematch", ready: true });
    expect(a.last("matchStart")).toMatchObject({ matchId: 2, champions: ["lune", "grakk"] });
  });

  it("passes chat on: everything in a duel to the other player, a team message to the team only", () => {
    const { a, b } = startDuel();
    a.say({ t: "chat", channel: "all", text: "gl hf" });
    expect(b.last("chat")).toMatchObject({ from: "Alice", team: 0, text: "gl hf" });
    a.say({ t: "chat", channel: "team", text: "secret" });
    expect(b.last("chat")?.text).toBe("gl hf");
  });

  it("takes a new name said with hello again, and shows it in the room at once", () => {
    const { a, b } = startDuel();
    a.say({ t: "hello", version: PROTOCOL_VERSION, name: "  Alicia " });
    expect(b.last("room")!.room.players.find((p) => p.name === "Alicia")).toBeDefined();
    a.say({ t: "chat", channel: "all", text: "hi" });
    expect(b.last("chat")?.from).toBe("Alicia");
  });

  it("answers pings", () => {
    const { a } = setup();
    a.say({ t: "ping", id: 7, sentAt: 123 });
    expect(a.last("pong")).toMatchObject({ id: 7, sentAt: 123 });
  });
});

/** The server's one running match (the tests reach in for its state). */
const matchOf = (server: GameServer) =>
  (server as unknown as { matches: Map<unknown, import("./match.ts").ServerMatch> }).matches.values().next().value!;

const fighting = () => {
  const ctx = startDuel();
  for (const c of [ctx.a, ctx.b]) c.say({ t: "loaded", matchId: c.matchId });
  play(ctx.server, [ctx.a, ctx.b], 60 * 4);
  return ctx;
};

describe("game server: a dropped connection and its return (ADR 0055)", () => {
  it("holds a dropped player's seat and pauses the match: the other is told how long it waits", () => {
    const { server, a, b, time, log } = fighting();
    b.drop({ code: 1006, heartbeat: true });
    expect(server.matchCount).toBe(1);
    const room = a.last("room")!.room;
    expect(room.playing).toBe(true);
    expect(room.players.find((p) => p.name === "Bob")?.away).toBe(RESUME_GRACE_MS);
    expect(server.playerPaths().away).toBe(1);
    expect(log.find((l) => l.event === "drop")?.fields).toMatchObject({ code: 1006, heartbeat: true, inMatch: true, holdMs: RESUME_GRACE_MS });
    // Paused: the other player is told, no tick runs, nothing goes to the dropped one.
    expect(a.last("hold")).toMatchObject({ matchId: 1, held: true });
    const tick = matchOf(server).state.tick;
    const before = b.got.length;
    time.pass(5000);
    play(server, [a], 60);
    expect(matchOf(server).state.tick).toBe(tick);
    expect(b.got.length).toBe(before);
  });

  it("gives the seat up when the wait is over: the match stops, as if the player had left", () => {
    const { server, a, b, time, log } = fighting();
    b.drop();
    time.pass(RESUME_GRACE_MS + 1);
    expect(server.matchCount).toBe(0);
    expect(a.last("room")!.room.players).toHaveLength(1);
    expect(server.totals()).toMatchObject({ abandoned: 1, returns: { dropped: 1, expired: 1, resumed: 0 } });
    expect(log.some((l) => l.event === "expire")).toBe(true);
    // Too late: the token holds nothing any more.
    b.resume();
    expect(b.last("error")?.code).toBe("resume_failed");
  });

  it("takes a player back into its match with its token: a full snapshot, and its commands count again", () => {
    const { server, a, b, time, log } = fighting();
    b.drop();
    time.pass(4000);
    play(server, [a], 60);
    b.resume();
    expect(b.last("resumed")).toBeDefined();
    expect(a.last("room")!.room.players.every((p) => p.away === undefined)).toBe(true);
    expect(log.find((l) => l.event === "resume")?.fields).toMatchObject({ awayMs: 4000, inMatch: true, report: { closeCode: 1006, hidden: true } });
    // The pause is over, for both.
    for (const c of [a, b]) expect(c.last("hold")).toMatchObject({ held: false });
    const tick = matchOf(server).state.tick;
    play(server, [a, b], 10);
    expect(matchOf(server).state.tick).toBe(tick + 10);
    const applied = b.applied;
    play(server, [a, b], 3);
    const back = b.got.findIndex((m) => m.t === "resumed");
    const first = b.got.slice(back).find((m) => m.t === "snap") as Extract<ServerMessage, { t: "snap" }> | undefined;
    expect((first?.snap as GameSnapshot | undefined)?.base).toBe(-1);
    expect(b.applied).toBeGreaterThan(applied);
    // Its commands move its champion again.
    play(server, [a, b], 60, (c) => ({ ...emptyInput(), move: { x: c === b ? 1 : 0, z: 0 } }));
    const x0 = championOfSlot(matchOf(server).state, b.slot).x;
    play(server, [a, b], 30, (c) => ({ ...emptyInput(), move: { x: c === b ? 1 : 0, z: 0 } }));
    expect(championOfSlot(matchOf(server).state, b.slot).x).toBeGreaterThan(x0);
    expect(server.totals().returns).toEqual({ dropped: 1, resumed: 1, expired: 0 });
  });

  it("sends a page loaded again its match once more, and snapshots only once it has loaded", () => {
    const { server, a, b, time } = fighting();
    b.drop({ code: 1001 });
    time.pass(2000);
    b.resume(true);
    expect(b.last("matchStart")).toMatchObject({ matchId: 1, slot: 1 });
    const snaps = () => b.got.filter((m) => m.t === "snap").length;
    const before = snaps();
    const gos = b.got.filter((m) => m.t === "go").length;
    // Paused while its page loads the match again; the other is told.
    const tick = matchOf(server).state.tick;
    play(server, [a], 30);
    expect(snaps()).toBe(before);
    expect(matchOf(server).state.tick).toBe(tick);
    expect(a.last("hold")?.held).toBe(true);
    b.say({ t: "loaded", matchId: b.matchId });
    expect(b.got.filter((m) => m.t === "go").length).toBe(gos + 1);
    expect(a.last("hold")?.held).toBe(false);
    // The new page counts its commands from 1: the server takes them.
    play(server, [a, b], 60, (c) => ({ ...emptyInput(), move: { x: c === b ? -1 : 0, z: 0 } }));
    expect(b.applied).toBeGreaterThan(10);
    const x0 = championOfSlot(matchOf(server).state, b.slot).x;
    play(server, [a, b], 30, (c) => ({ ...emptyInput(), move: { x: c === b ? -1 : 0, z: 0 } }));
    expect(championOfSlot(matchOf(server).state, b.slot).x).toBeLessThan(x0);
  });

  it("takes a player over from a connection the server still thinks open, and ignores that one's late close", () => {
    const { server, a, b } = fighting();
    const old = b.reconnect();
    b.say({ t: "resume", version: PROTOCOL_VERSION, token: b.token, matchId: b.matchId });
    expect(b.last("resumed")).toBeDefined();
    // The old connection is closed by the server, with the code that tells its page not to take the seat back.
    expect(b.closedByServer).toBe(1);
    expect(b.closeCode).toBe(CLOSE_TAKEN_OVER);
    old.close({ code: 1006 });
    expect(server.matchCount).toBe(1);
    expect(a.last("room")!.room.players.every((p) => p.away === undefined)).toBe(true);
  });

  it("gives a page loading the match again RELOAD_WAIT_S at most before the fight goes on", () => {
    const { server, a, b } = fighting();
    b.drop();
    b.resume(true);
    const tick = matchOf(server).state.tick;
    server.advance(RELOAD_WAIT_S + 0.5);
    play(server, [a], 10);
    expect(matchOf(server).state.tick).toBeGreaterThan(tick);
    expect(a.last("hold")?.held).toBe(false);
  });

  it("counts each page's RELOAD_WAIT_S on its own: a second reload does not lengthen the first's", () => {
    const { server, a, b } = fighting();
    a.drop();
    a.resume(true);
    server.advance(20);
    b.drop();
    b.resume(true);
    server.advance(5);
    b.say({ t: "loaded", matchId: b.matchId });
    expect(matchOf(server).isHeld).toBe(true);
    // A's page has been loading for RELOAD_WAIT_S: the fight goes on without waiting more.
    server.advance(RELOAD_WAIT_S - 25 + 0.5);
    expect(matchOf(server).isHeld).toBe(false);
  });

  it("lets a token from another tab take a seat only while its player is away", () => {
    const { server, a, b } = fighting();
    const other = new FakeClient(server);
    other.say({ t: "resume", version: PROTOCOL_VERSION, token: b.token, matchId: 0, ifAway: true });
    expect(other.last("error")?.code).toBe("resume_failed");
    expect(b.closedByServer).toBe(0);
    b.drop();
    const again = new FakeClient(server);
    again.say({ t: "resume", version: PROTOCOL_VERSION, token: b.token, matchId: 0, ifAway: true });
    expect(again.last("resumed")).toBeDefined();
    expect(again.last("matchStart")).toMatchObject({ slot: 1 });
    expect(a.last("room")!.room.players).toHaveLength(2);
  });

  it("refuses an unknown token, and a resume on a connection that already said hello", () => {
    const { a } = setup();
    const c = new FakeClient((a as unknown as { server: GameServer }).server);
    c.say({ t: "resume", version: PROTOCOL_VERSION, token: "nope", matchId: 0 });
    expect(c.last("error")?.code).toBe("resume_failed");
    a.say({ t: "resume", version: PROTOCOL_VERSION, token: a.token, matchId: 0 });
    expect(a.last("error")?.code).toBe("bad_message");
  });

  it("forgets a player that drops out of any room at once", () => {
    const { server, a } = setup();
    a.drop();
    expect(server.stats().players).toBe(1);
    a.resume();
    expect(a.last("error")?.code).toBe("resume_failed");
  });

  it("starts no match while a player is away, and holds a lobby seat too", () => {
    const { server, a, b, time } = setup();
    a.say({ t: "create", champion: "pyra", format: { size: 1, vs: "players" } });
    b.say({ t: "join", code: a.last("room")!.room.code, champion: "grakk" });
    b.say({ t: "team", team: 1 });
    b.say({ t: "ready", ready: true });
    a.drop();
    b.say({ t: "ready", ready: true });
    expect(server.matchCount).toBe(0);
    time.pass(1000);
    a.resume();
    a.say({ t: "ready", ready: true });
    expect(server.matchCount).toBe(1);
    expect(a.last("matchStart")).toBeDefined();
  });

  it("sends the archived result after a reload, and again for a resync of the same match", () => {
    const { server, a, b } = fighting();
    const match = matchOf(server);
    Object.assign(match.state, { phase: "roundEnd", phaseTime: 0, score: [3, 1] });
    server.advance(TICK_DT);
    b.leave();
    expect(a.last("room")!.room).toMatchObject({ playing: false, decided: true });
    a.drop();
    a.resume(true);
    expect(a.last("matchStart")!.matchId).toBe(1);
    a.say({ t: "loaded", matchId: 1 });
    expect(a.session!.state).toMatchObject({ phase: "matchEnd", score: [3, 1] });
    const count = a.got.filter((m) => m.t === "snap").length;
    a.say({ t: "resync", matchId: 77 });
    expect(a.got.filter((m) => m.t === "snap")).toHaveLength(count);
    a.say({ t: "resync", matchId: 1 });
    expect(a.got.filter((m) => m.t === "snap")).toHaveLength(count + 1);
    expect(a.last("snap")!.snap).toMatchObject({ base: -1, events: [], state: { winner: 0 } });
    const replacement = new FakeClient(server);
    replacement.say({ t: "hello", version: PROTOCOL_VERSION, name: "New player" });
    replacement.say({ t: "join", code: a.last("room")!.room.code, champion: "trill" });
    replacement.say({ t: "team", team: 1 });
    replacement.say({ t: "ready", ready: true });
    a.say({ t: "rematch", ready: true });
    expect(replacement.last("matchStart")).toMatchObject({ matchId: 2, slot: 1, champions: ["pyra", "trill"] });
  });

  it("shows a player back after its match ended how it ended", () => {
    const { server, a, b } = fighting();
    // The deciding tick's snapshot is lost on B's dying connection, and B drops (a decided match is not paused).
    const match = matchOf(server);
    b.deaf = true;
    match.state.tick++;
    match.state.phase = "matchEnd";
    b.drop();
    expect(match.isHeld).toBe(false);
    server.advance(3);
    expect(server.matchCount).toBe(0);
    b.deaf = false;
    b.resume();
    const snap = b.last("snap")!.snap as GameSnapshot;
    expect(snap.base).toBe(-1);
    expect(b.session!.state.phase).toBe("matchEnd");
    expect(a.last("room")!.room.playing).toBe(false);
  });
});

describe("game server: rooms of every format, the list and the quick match", () => {
  /** `n` greeted clients on one server. */
  const crowd = (n: number) => {
    const ctx = setup();
    const more = Array.from({ length: Math.max(0, n - 2) }, (_, i) => {
      const c = new FakeClient(ctx.server);
      c.say({ t: "hello", version: PROTOCOL_VERSION, name: `P${i + 3}` });
      return c;
    });
    return { ...ctx, all: [ctx.a, ctx.b, ...more].slice(0, n) };
  };

  it("plays a 3v3 room of six players, each on its seat's slot", () => {
    const { server, all } = crowd(6);
    const [host, ...rest] = all;
    host!.say({ t: "create", champion: "pyra", format: { size: 3, vs: "players" }, arena: "press" });
    const code = host!.last("room")!.room.code;
    const champs = ["grakk", "lune", "cairn", "gochu", "tally"] as const;
    rest.forEach((c, i) => c.say({ t: "join", code, champion: champs[i]! }));
    // Everyone comes in as a spectator and takes a seat.
    expect(host!.last("room")!.room.players.map((p) => p.team)).toEqual([0, null, null, null, null, null]);
    rest.forEach((c, i) => c.say({ t: "team", team: ((i + 1) % 2) as 0 | 1 }));
    expect(host!.last("room")!.room.players.map((p) => p.team)).toEqual([0, 1, 0, 1, 0, 1]);
    for (const c of all) c.say({ t: "ready", ready: true });
    expect(server.matchCount).toBe(1);
    expect(all.map((c) => c.slot)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(host!.last("matchStart")).toMatchObject({ arena: "press", bots: [], champions: ["pyra", "grakk", "lune", "cairn", "gochu", "tally"] });
  });

  it("moves a player to the other team and refuses a full one", () => {
    const { a, b } = setup();
    a.say({ t: "create", champion: "pyra", format: { size: 2, vs: "players" } });
    b.say({ t: "join", code: a.last("room")!.room.code, champion: "grakk" });
    b.say({ t: "team", team: 0 });
    expect(a.last("room")!.room.players.map((p) => p.team)).toEqual([0, 0]);
    a.say({ t: "team", team: 1 });
    b.say({ t: "team", team: 1 });
    expect(a.last("room")!.room.players.map((p) => p.team)).toEqual([1, 1]);
    // A smaller format splits them, and the one left over watches.
    a.say({ t: "settings", format: { size: 1, vs: "players" } });
    expect(a.last("room")!.room.players.map((p) => p.team)).toEqual([0, 1]);
    b.say({ t: "team", team: 0 });
    expect(b.last("error")?.code).toBe("team_full");
    b.say({ t: "team", team: null });
    expect(a.last("room")!.room.players.map((p) => p.team)).toEqual([0, null]);
  });

  it("lets only the host change the room; a format with fewer seats sends the overflow to the spectators", () => {
    const { a, b } = setup();
    a.say({ t: "create", champion: "pyra", format: { size: 1, vs: "players" } });
    b.say({ t: "join", code: a.last("room")!.room.code, champion: "grakk" });
    b.say({ t: "team", team: 1 });
    b.say({ t: "settings", arena: "forge" });
    expect(b.last("error")?.code).toBe("not_host");
    a.say({ t: "settings", format: { size: 1, vs: "bots" } });
    expect(a.last("room")!.room.players.map((p) => p.team)).toEqual([0, null]);
    a.say({ t: "settings", arena: "forge", difficulty: "hard" });
    expect(b.last("room")!.room).toMatchObject({ arena: "forge", difficulty: "hard" });
  });

  it("refuses a join to a full room and leaves the player in the room they are in", () => {
    const { all } = crowd(10);
    const [host, ...rest] = all as FakeClient[];
    host!.say({ t: "create", champion: "pyra", format: { size: 1, vs: "players" } });
    const full = host!.last("room")!.room.code;
    // A 1v1 room holds its two seats and ROOM_SPECTATORS more.
    rest.slice(0, 7).forEach((c) => c.say({ t: "join", code: full, champion: "grakk" }));
    expect(host!.last("room")!.room.players).toHaveLength(8);
    const [mate, late] = rest.slice(7) as [FakeClient, FakeClient];
    late.say({ t: "create", champion: "lune" });
    mate.say({ t: "join", code: late.last("room")!.room.code, champion: "cairn" });
    late.say({ t: "join", code: full, champion: "lune" });
    expect(late.last("error")?.code).toBe("room_full");
    expect(mate.last("room")!.room.players.map((p) => p.name)).toContain(late.last("room")!.room.players[0]!.name);
    expect(mate.last("room")!.room.players).toHaveLength(2);
  });

  it("refuses the host's changes while the room plays, saying why", () => {
    const { a, b } = setup();
    a.say({ t: "create", champion: "pyra" });
    b.say({ t: "join", code: a.last("room")!.room.code, champion: "grakk" });
    b.say({ t: "team", team: 1 });
    a.say({ t: "ready", ready: true });
    b.say({ t: "ready", ready: true });
    a.say({ t: "settings", arena: "forge" });
    expect(a.last("error")?.code).toBe("room_playing");
  });

  it("starts a match against bots on the host's Start, the spectators watching from outside it", () => {
    const { server, a, b } = setup();
    a.say({ t: "create", champion: "pyra", format: { size: 2, vs: "bots" } });
    b.say({ t: "join", code: a.last("room")!.room.code, champion: "grakk" });
    b.say({ t: "start" });
    expect(b.last("error")?.code).toBe("not_host");
    a.say({ t: "start" });
    expect(server.matchCount).toBe(1);
    expect(a.last("matchStart")).toMatchObject({ bots: [1, 2, 3] });
    expect(a.slot).toBe(0);
    // A spectator leaving stops nothing.
    b.say({ t: "leave" });
    expect(server.matchCount).toBe(1);
  });

  it("refuses Start against players: their match waits for everyone ready", () => {
    const { server, a, b } = setup();
    a.say({ t: "create", champion: "pyra", format: { size: 1, vs: "players" } });
    a.say({ t: "start" });
    expect(a.last("error")?.code).toBe("cannot_start");
    a.say({ t: "settings", format: { size: 1, vs: "bots" } });
    b.say({ t: "join", code: a.last("room")!.room.code, champion: "grakk" });
    expect(b.last("room")!.room.players.map((p) => p.team)).toEqual([0, null]);
    expect(server.matchCount).toBe(0);
  });

  it("sends the public rooms and the numbers to whoever browses, and again when they change", () => {
    const { a, b, time } = setup();
    b.say({ t: "browse", on: true });
    expect(b.last("rooms")!.rooms).toEqual([]);
    expect(b.last("lobby")!.stats).toMatchObject({ online: 2, rooms: 0 });
    a.say({ t: "create", champion: "pyra", format: { size: 2, vs: "bots" }, name: "Bots night" });
    // Pushed once after a short wait, however many changes come meanwhile.
    const before = b.got.length;
    a.say({ t: "pick", champion: "lune" });
    expect(b.got.length).toBe(before);
    time.pass(LIST_PUSH_MS);
    expect(b.last("rooms")!.rooms).toMatchObject([{ name: "Bots night", hostName: "Alice", format: { size: 2, vs: "bots" }, players: [{ champion: "lune" }] }]);
    expect(b.last("lobby")!.stats.rooms).toBe(1);
    // A private room is not listed; one that closes leaves the list.
    a.say({ t: "settings", visibility: "private" });
    time.pass(LIST_PUSH_MS);
    expect(b.last("rooms")!.rooms).toEqual([]);
    b.say({ t: "browse", on: false });
    a.say({ t: "settings", visibility: "public" });
    const count = b.got.length;
    time.pass(LIST_PUSH_MS);
    expect(b.got.length).toBe(count);
  });

  it("matches two players of the 1v1 queue, shows the splash, then starts their match on an arena both accept", () => {
    const { server, a, b, time } = setup();
    a.say({ t: "queue", size: 1, champion: "pyra", arenas: ["forge", "frost"] });
    expect(a.last("queue")).toMatchObject({ queued: true, size: 1 });
    // The other queues are apart: a 2v2 player is not matched with a 1v1 one.
    b.say({ t: "queue", size: 2, champion: "grakk" });
    expect(a.last("matchFound")).toBeUndefined();
    b.say({ t: "queue", size: 1, champion: "grakk", arenas: ["frost", "press"] });
    expect(a.last("matchFound")?.inMs).toBe(MATCH_FOUND_MS);
    expect(b.last("matchFound")).toBeDefined();
    const room = a.last("room")!.room;
    expect(room).toMatchObject({ visibility: "matched", arena: "frost", format: { size: 1, vs: "players" } });
    expect(server.matchCount).toBe(0);
    time.pass(MATCH_FOUND_MS);
    expect(server.matchCount).toBe(1);
    expect(new Set([a.slot, b.slot])).toEqual(new Set([0, 1]));
    expect(server.lobbyStats().searching[1]).toBe(0);
  });

  it("queues the random pick, shows it on the splash, and draws the champion only when the match starts", () => {
    const { a, b, time } = setup();
    a.say({ t: "queue", size: 1, champion: "random" });
    expect(a.last("queue")).toMatchObject({ queued: true });
    b.say({ t: "queue", size: 1, champion: "grakk" });
    expect(a.last("room")!.room.players.find((p) => p.name === "Alice")?.champion).toBe("random");
    time.pass(MATCH_FOUND_MS);
    const { champions } = a.last("matchStart")!;
    expect(champions[a.slot!]).not.toBe("random");
    expect(champions[a.slot!]).not.toBe("grakk");
  });

  it("fills a 2v2 quick match from the queue's first four, the fifth waiting on", () => {
    const { server, all, time } = crowd(5);
    for (const c of all) c.say({ t: "queue", size: 2, champion: "pyra" });
    expect(all.slice(0, 4).every((c) => c.last("matchFound"))).toBe(true);
    expect(all[4]!.last("matchFound")).toBeUndefined();
    expect(server.lobbyStats().searching[2]).toBe(1);
    time.pass(MATCH_FOUND_MS);
    expect(all.slice(0, 4).map((c) => c.slot).sort()).toEqual([0, 1, 2, 3]);
  });

  it("puts the others back at the front of the queue when somebody leaves during the splash", () => {
    const { server, all, time } = crowd(3);
    const [a, b, c] = all as [FakeClient, FakeClient, FakeClient];
    a.say({ t: "queue", size: 1, champion: "pyra" });
    b.say({ t: "queue", size: 1, champion: "grakk" });
    c.say({ t: "queue", size: 1, champion: "lune" });
    const first = a.last("room")!.room.code;
    b.leave();
    expect(a.last("left")).toBeDefined();
    // A goes back to the front, ahead of C, and the two of them make the next match at once.
    expect(c.last("matchFound")).toBeDefined();
    const next = a.last("room")!.room;
    expect(next.code).not.toBe(first);
    expect(next.players.map((p) => p.name).sort()).toEqual(["Alice", "P3"]);
    time.pass(MATCH_FOUND_MS);
    expect(server.matchCount).toBe(1);
    expect(b.last("matchStart")).toBeUndefined();
  });

  it("puts a player back in the queue with the champion it picked during the splash", () => {
    const { server, all, time } = crowd(3);
    const [a, b, c] = all as [FakeClient, FakeClient, FakeClient];
    a.say({ t: "queue", size: 1, champion: "pyra" });
    b.say({ t: "queue", size: 1, champion: "grakk" });
    a.say({ t: "pick", champion: "lune" });
    b.leave();
    c.say({ t: "queue", size: 1, champion: "pyra" });
    expect(a.last("room")!.room.players.find((p) => p.name === "Alice")?.champion).toBe("lune");
    time.pass(MATCH_FOUND_MS);
    expect(server.matchCount).toBe(1);
  });

  it("calls a found match off for a player whose cancel crossed the news of it", () => {
    const { server, a, b, time } = setup();
    a.say({ t: "queue", size: 1, champion: "pyra" });
    b.say({ t: "queue", size: 1, champion: "grakk" });
    expect(a.last("matchFound")).toBeDefined();
    a.say({ t: "unqueue" });
    expect(a.last("left")).toBeDefined();
    expect(a.last("queue")).toMatchObject({ queued: false });
    expect(b.last("queue")).toMatchObject({ queued: true, size: 1 });
    time.pass(MATCH_FOUND_MS);
    expect(server.matchCount).toBe(0);
    expect(server.lobbyStats().searching[1]).toBe(1);
  });

  it("drops a quick match when a player's connection drops during the splash", () => {
    const { server, a, b, time } = setup();
    a.say({ t: "queue", size: 1, champion: "pyra" });
    b.say({ t: "queue", size: 1, champion: "grakk" });
    b.drop();
    time.pass(MATCH_FOUND_MS);
    expect(server.matchCount).toBe(0);
    expect(a.last("queue")).toMatchObject({ queued: true });
  });

  it("keeps a quick match's room as the queue drew it: no seat moves and no settings during the splash", () => {
    const { server, a, b, time } = setup();
    a.say({ t: "queue", size: 1, champion: "pyra" });
    b.say({ t: "queue", size: 1, champion: "grakk" });
    const teams = a.last("room")!.room.players.map((p) => p.team);
    a.say({ t: "team", team: null });
    b.say({ t: "team", team: null });
    expect(a.last("room")!.room.players.map((p) => p.team)).toEqual(teams);
    const host = a.last("room")!.room.hostId === a.last("welcome")!.playerId ? a : b;
    host.say({ t: "settings", format: { size: 3, vs: "players" }, arena: "press" });
    expect(host.last("error")?.code).toBe("not_host");
    expect(a.last("room")!.room.format.size).toBe(1);
    time.pass(MATCH_FOUND_MS);
    expect(server.matchCount).toBe(1);
  });

  it("tells a player that searching took them out of their room, and keeps them in it for a bad request", () => {
    const { a, b } = setup();
    a.say({ t: "create", champion: "pyra" });
    b.say({ t: "join", code: a.last("room")!.room.code, champion: "grakk" });
    b.say({ t: "queue", size: 1, champion: "nobody" as ChampionId });
    expect(b.last("error")?.code).toBe("bad_message");
    expect(a.last("room")!.room.players).toHaveLength(2);
    expect(b.last("left")).toBeUndefined();
    b.say({ t: "queue", size: 1, champion: "grakk" });
    expect(b.last("left")).toBeDefined();
    expect(a.last("room")!.room.players).toHaveLength(1);
  });

  it("takes a player out of the queue when it asks, and plays the champion it picked meanwhile", () => {
    const { server, a, b, time } = setup();
    a.say({ t: "queue", size: 1, champion: "pyra" });
    a.say({ t: "unqueue" });
    expect(a.last("queue")).toEqual({ t: "queue", queued: false });
    expect(server.lobbyStats().searching[1]).toBe(0);
    a.say({ t: "queue", size: 1, champion: "pyra" });
    a.say({ t: "pick", champion: "cairn" });
    b.say({ t: "queue", size: 1, champion: "grakk" });
    time.pass(MATCH_FOUND_MS);
    expect(a.last("matchStart")!.champions).toContain("cairn");
  });
});
