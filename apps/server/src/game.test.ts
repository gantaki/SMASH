import { describe, expect, it } from "vitest";
import { GuestSession, type GameSnapshot } from "@smash/netcode";
import { PROTOCOL_VERSION, type ClientMessage, type OnlineMatchConfig, type ServerMessage } from "@smash/protocol";
import { championOfSlot, createRng, emptyInput, TICK_DT } from "@smash/sim";
import { GameServer } from "./game.ts";
import { LOAD_WAIT_S } from "./match.ts";

/** A player's client, as the server sees it: messages in, messages out. */
class FakeClient {
  readonly got: ServerMessage[] = [];
  private readonly link: { receive(text: string): void; close(): void };
  session: GuestSession | null = null;
  slot = -1;
  matchId = 0;
  applied = 0;

  constructor(server: GameServer) {
    this.link = server.connect({
      send: (text) => this.arrive(JSON.parse(text) as ServerMessage),
      bufferedAmount: () => 0,
      close: () => {},
    });
  }

  say(msg: ClientMessage): void {
    this.link.receive(JSON.stringify(msg));
  }

  leave(): void {
    this.link.close();
  }

  last<T extends ServerMessage["t"]>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.got.filter((m) => m.t === t).at(-1) as Extract<ServerMessage, { t: T }> | undefined;
  }

  private arrive(msg: ServerMessage): void {
    this.got.push(msg);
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

const setup = () => {
  const rng = createRng(3);
  const server = new GameServer({ randomInt: (n) => rng.int(n), random: () => rng.next() });
  const a = new FakeClient(server);
  const b = new FakeClient(server);
  a.say({ t: "hello", version: PROTOCOL_VERSION, name: "Alice" });
  b.say({ t: "hello", version: PROTOCOL_VERSION, name: "Bob" });
  return { server, a, b };
};

const startDuel = () => {
  const ctx = setup();
  const { a, b } = ctx;
  a.say({ t: "create", champion: "pyra", mode: "duel" });
  const code = a.last("room")!.room.code;
  b.say({ t: "join", code, champion: "grakk" });
  a.say({ t: "ready", ready: true, arena: "classic" });
  b.say({ t: "ready", ready: true });
  return { ...ctx, code };
};

/** Both clients play `ticks` ticks: each predicts and sends its command, the server runs its tick. */
function play(server: GameServer, clients: FakeClient[], ticks: number, input = (_c: FakeClient, _t: number) => emptyInput()) {
  for (let t = 0; t < ticks; t++) {
    for (const c of clients) {
      const net = c.session!.stepLocal(input(c, t));
      c.say({ t: "in", inputs: [net] });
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
    c.say({ t: "create", champion: "pyra", mode: "duel" });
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
    expect(server.playerPaths()).toEqual({ udp: 0, tcp: 2, lobby: 0 });
    b.leave();
    expect(server.playerPaths()).toEqual({ udp: 0, tcp: 0, lobby: 1 });
    const after = server.totals();
    expect(after).toMatchObject({ abandoned: 1, played: 0 });
    expect(after.ticks).toBe(during.ticks);
  });

  it("sends a full snapshot to a player that asks for one", () => {
    const { server, a, b } = startDuel();
    for (const c of [a, b]) c.say({ t: "loaded", matchId: c.matchId });
    play(server, [a, b], 30);
    a.say({ t: "resync", matchId: a.matchId });
    play(server, [a, b], 3);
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
    expect(b.last("chat")).toMatchObject({ from: "Alice", text: "gl hf" });
    a.say({ t: "chat", channel: "team", text: "secret" });
    expect(b.last("chat")?.text).toBe("gl hf");
  });

  it("answers pings", () => {
    const { a } = setup();
    a.say({ t: "ping", id: 7, sentAt: 123 });
    expect(a.last("pong")).toMatchObject({ id: 7, sentAt: 123 });
  });
});
