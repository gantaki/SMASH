// What the server keeps of a match (ADR 0068): whose it was, who won, and who pays for leaving.
import { describe, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION, RESUME_GRACE_MS, type ClientMessage, type MasteryXp, type RoomFormat, type ServerMessage } from "@smash/protocol";
import { TICK_DT, createRng, type MatchState } from "@smash/sim";
import { supabaseAccounts, supabaseFromEnv } from "./accounts.ts";
import { GameServer, MASTERS_KEPT_MS, type PlayerConnection } from "./game.ts";
import { RELOAD_WAIT_S } from "./match.ts";
import type { MatchResult } from "./results.ts";

const settle = () => new Promise<void>((done) => setTimeout(done, 0));

class Client {
  readonly got: ServerMessage[] = [];
  link: PlayerConnection;
  constructor(server: GameServer, name: string, account?: string, silent = false) {
    this.link = server.connect({ send: (text) => void this.got.push(JSON.parse(text) as ServerMessage), bufferedAmount: () => 0, close: () => {} });
    if (silent) return;
    this.say({ t: "hello", version: PROTOCOL_VERSION, name });
    if (account) this.say({ t: "auth", token: `token-${account}` });
  }
  say(msg: ClientMessage): void {
    this.link.receive(JSON.stringify(msg));
  }
  get room() {
    return this.got.filter((m) => m.t === "room").at(-1)!.room;
  }
  last<T extends ServerMessage["t"]>(t: T) {
    return this.got.filter((m) => m.t === t).at(-1) as Extract<ServerMessage, { t: T }> | undefined;
  }
  get token() {
    return this.got.find((m) => m.t === "welcome")!.token;
  }
}

/** A server whose tokens are "token-<account>", and everyone seated in a room of `format`, in team order, fighting. */
async function fight(format: RoomFormat, players: { name: string; account?: string; team?: 0 | 1 }[], fightOn = true, had: Record<string, MasteryXp | null> = {}, now = () => 0) {
  const rng = createRng(3);
  const kept: MatchResult[] = [];
  const timers: (() => void)[] = [];
  const verify = vi.fn(async (token: string) => (token.startsWith("token-") ? token.slice("token-".length) : null));
  const mastery = vi.fn(async (account: string) => (account in had ? had[account]! : {}));
  const everyone = vi.fn(async () => (had.down === null ? null : Object.entries(had).map(([account, xp]) => ({ account, name: account.toUpperCase(), xp: xp ?? {} }))));
  const server = new GameServer({
    randomInt: (n) => rng.int(n),
    random: () => rng.next(),
    now,
    schedule: (ms, fn) => {
      if (ms === RESUME_GRACE_MS) timers.push(fn);
      return () => void timers.splice(timers.indexOf(fn) >>> 0, 1);
    },
    accounts: { verify, mastery, everyone, record: async (r) => void kept.push(structuredClone(r)) },
  });
  const clients = players.map((p) => new Client(server, p.name, p.account));
  await settle();
  const [host, ...rest] = clients;
  host!.say({ t: "create", champion: "pyra", arena: "classic", format });
  rest.forEach((c, i) => {
    c.say({ t: "join", code: host!.room.code, champion: "grakk" });
    c.say({ t: "team", team: players[i + 1]!.team ?? 1 });
  });
  if (format.vs === "bots") host!.say({ t: "start" });
  else for (const c of clients) c.say({ t: "ready", ready: true });
  if (fightOn) for (const c of clients) c.say({ t: "loaded", matchId: 1 });
  server.advance(TICK_DT * 3);
  const state = () => (server as unknown as { matches: Map<unknown, { state: MatchState }> }).matches.values().next().value!.state;
  const expire = () => timers.shift()!();
  /** The fight is decided, and its last seconds run out. */
  const end = (winner: 0 | 1, score: [number, number]) => {
    Object.assign(state(), { phase: "matchEnd", winner, score });
    server.advance(1);
    server.advance(1.5);
    server.advance(1);
  };
  return { server, clients, kept, verify, mastery, everyone, end, expire };
}

const DUEL: RoomFormat = { size: 1, vs: "players" };
const TWOS: RoomFormat = { size: 2, vs: "players" };
const four = [{ name: "A", account: "a" }, { name: "B", account: "b", team: 0 as const }, { name: "C", account: "c" }, { name: "D", account: "d" }];
/** By account (or name): won true/false/null, and whether it left. */
const outcome = (r: MatchResult) => Object.fromEntries(r.players.map((p) => [p.name || `bot${p.slot}`, [p.won, p.left]]));

describe("the match history", () => {
  it("keeps a match played out, for the accounts that played it", async () => {
    const { kept, end } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }]);
    end(1, [1, 3]);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ arena: "classic", teamSize: 1, vs: "players", difficulty: null, quick: false, finished: true, winner: 1, score: [1, 3] });
    expect(kept[0]!.players).toMatchObject([
      { slot: 0, team: 0, account: "a", bot: false, name: "A", champion: "pyra", won: false, left: false, stats: { damage: 0, kills: 0 } },
      { slot: 1, team: 1, account: "b", bot: false, name: "B", champion: "grakk", won: true, left: false },
    ]);
  });

  it("names the bots and their level against bots", async () => {
    const { kept, end } = await fight({ size: 1, vs: "bots" }, [{ name: "A", account: "a" }]);
    end(0, [3, 0]);
    expect(kept[0]).toMatchObject({ vs: "bots", difficulty: "normal", winner: 0 });
    expect(kept[0]!.players.map((p) => [p.account, p.bot, p.won])).toEqual([["a", false, true], [null, true, false]]);
  });

  it("a player without an account plays as nobody, and a match of nobody's is not kept", async () => {
    const one = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B" }]);
    one.end(0, [3, 2]);
    expect(one.kept[0]!.players.map((p) => p.account)).toEqual(["a", null]);
    const none = await fight(DUEL, [{ name: "A" }, { name: "B" }]);
    none.end(0, [3, 2]);
    expect(none.kept).toEqual([]);
  });

  it("two pages of one account do not win against themselves", async () => {
    const { kept, end } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "A2", account: "a" }]);
    end(0, [3, 0]);
    expect(kept).toEqual([]);
  });

  it("leaving is losing, and the other wins", async () => {
    const { clients, kept } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }]);
    clients[0]!.say({ t: "leave" });
    expect(kept[0]).toMatchObject({ finished: false, winner: 1, score: [0, 0] });
    expect(outcome(kept[0]!)).toEqual({ A: [false, true], B: [true, false] });
  });

  it("leaving on the loading screen costs nothing", async () => {
    const { clients, kept } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }], false);
    clients[0]!.say({ t: "leave" });
    expect(kept).toEqual([]);
  });

  it("leaving once it is decided changes nothing", async () => {
    const { server, clients, kept } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }]);
    const state = (server as unknown as { matches: Map<unknown, { state: MatchState }> }).matches.values().next().value!.state;
    Object.assign(state, { phase: "matchEnd", winner: 0, score: [3, 0] });
    clients[0]!.say({ t: "leave" });
    expect(outcome(kept[0]!)).toEqual({ A: [true, false], B: [false, false] });
  });

  it("the leaver's team-mate does not lose with them", async () => {
    const { clients, kept } = await fight(TWOS, four);
    clients[0]!.say({ t: "leave" });
    expect(outcome(kept[0]!)).toEqual({ A: [false, true], B: [null, false], C: [true, false], D: [true, false] });
  });

  it("a connection that does not come back is a player who left", async () => {
    const { clients, kept, expire } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }]);
    clients[1]!.link.close({ code: 1006 });
    expect(kept).toEqual([]);
    expire();
    expect(outcome(kept[0]!)).toEqual({ A: [true, false], B: [false, true] });
  });

  it("whoever does not wait for an absent player is not the one who left", async () => {
    const { clients, kept } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }]);
    clients[1]!.link.close({ code: 1006 });
    clients[0]!.say({ t: "leave" });
    expect(outcome(kept[0]!)).toEqual({ A: [true, false], B: [false, true] });
  });

  it("a page that loads again for longer than the fight waits does not take the blame for whoever leaves then", async () => {
    const { server, clients, kept } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }]);
    clients[1]!.link.close({ code: 1006 });
    const back = new Client(server, "B", undefined, true);
    back.say({ t: "resume", version: PROTOCOL_VERSION, token: clients[1]!.token, matchId: 0 });
    for (let i = 0; i < RELOAD_WAIT_S + 2; i++) server.advance(1);
    clients[0]!.say({ t: "leave" });
    expect(outcome(kept[0]!)).toEqual({ A: [false, true], B: [true, false] });
  });

  it("a match stays the account's that began it, whoever is shown in the middle", async () => {
    const { clients, kept, end } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B" }]);
    clients[0]!.say({ t: "auth", token: "token-other" });
    clients[1]!.say({ t: "auth", token: "token-late" });
    await settle();
    end(1, [0, 3]);
    expect(kept[0]!.players.map((p) => p.account)).toEqual(["a", null]);
    // The mastery told is the account's now shown: this match is not in it.
    expect(clients.map((c) => c.last("mastery")!.gained)).toEqual([undefined, undefined]);
  });

  it("nobody is to blame when everyone's connection is lost", async () => {
    const { clients, kept, expire } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B", account: "b" }]);
    for (const c of clients) c.link.close({ code: 1006 });
    expire();
    expect(kept).toEqual([]);
  });

  it("nobody wins with players gone from both teams", async () => {
    const { clients, kept } = await fight(TWOS, four);
    clients[0]!.link.close({ code: 1006 });
    clients[2]!.link.close({ code: 1006 });
    clients[1]!.say({ t: "leave" });
    expect(kept[0]!.winner).toBeNull();
    expect(outcome(kept[0]!)).toEqual({ A: [false, true], B: [null, false], C: [false, true], D: [null, false] });
  });

  it("a token is checked once, a bad one leaves the player without an account, and there is a limit", async () => {
    const { clients, verify } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B" }]);
    clients[0]!.say({ t: "auth", token: "token-a" });
    expect(verify).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 50; i++) clients[1]!.say({ t: "auth", token: `bad-${i}` });
    clients[1]!.say({ t: "auth", token: 5 as unknown as string });
    expect(verify.mock.calls.length).toBeLessThanOrEqual(21);
  });

  it("a server without accounts says so and ignores a token", () => {
    const rng = createRng(1);
    const server = new GameServer({ randomInt: (n) => rng.int(n), random: () => rng.next() });
    const c = new Client(server, "A", "a");
    expect(c.got.find((m) => m.t === "welcome")).not.toHaveProperty("accounts");
    expect(c.got.some((m) => m.t === "error")).toBe(false);
  });
});

describe("mastery (ADR 0070)", () => {
  const two = [{ name: "A", account: "a" }, { name: "B", account: "b" }];

  it("is told to its player, and its level on the picked champion to everyone in the room and the match", async () => {
    const { clients } = await fight(DUEL, two, true, { a: { pyra: 999_999, lune: 50 } });
    expect(clients[0]!.got.find((m) => m.t === "mastery")).toEqual({ t: "mastery", xp: { pyra: 999_999, lune: 50 } });
    expect(clients[1]!.room.players.map((p) => p.level)).toEqual([20, 1]);
    expect(clients[1]!.last("matchStart")!.levels).toEqual([20, 1]);
  });

  it("follows the pick, and a random pick shows none", async () => {
    const { clients, end } = await fight(DUEL, two, true, { a: { lune: 50 } });
    end(0, [3, 0]);
    clients[0]!.say({ t: "pick", champion: "lune" });
    expect(clients[1]!.room.players[0]!.level).toBe(2);
    clients[0]!.say({ t: "pick", champion: "random" });
    expect(clients[1]!.room.players[0]!.level).toBeUndefined();
  });

  it("grows by the match just played, more for the winner", async () => {
    const { clients, end } = await fight(DUEL, two, true, { a: { pyra: 100 } });
    end(0, [3, 1]);
    expect(clients[0]!.last("mastery")).toEqual({ t: "mastery", xp: { pyra: 160 }, gained: { matchId: 1, champion: "pyra", xp: 60 } });
    expect(clients[1]!.last("mastery")).toEqual({ t: "mastery", xp: { grakk: 40 }, gained: { matchId: 1, champion: "grakk", xp: 40 } });
    expect(clients[0]!.room.players[0]!.level).toBe(3);
  });

  it("gives half against bots, and nothing to whoever left", async () => {
    const bots = await fight({ size: 1, vs: "bots" }, [two[0]!]);
    bots.end(0, [3, 0]);
    expect(bots.clients[0]!.last("mastery")!.gained!.xp).toBe(25);
    const left = await fight(DUEL, two);
    left.clients[0]!.say({ t: "leave" });
    expect(left.clients[0]!.last("mastery")!.gained).toBeUndefined();
    expect(left.clients[1]!.last("mastery")!.gained!.xp).toBe(20);
  });

  it("is asked for again when the token is shown again, if it did not come the first time", async () => {
    const had: Record<string, MasteryXp | null> = { a: null };
    const { clients, mastery } = await fight(DUEL, two, true, had);
    expect(clients[0]!.last("mastery")).toBeUndefined();
    had.a = { pyra: 50 };
    clients[0]!.say({ t: "auth", token: "token-a" });
    clients[0]!.say({ t: "auth", token: "token-a" });
    await settle();
    clients[0]!.say({ t: "auth", token: "token-a" });
    expect(clients[0]!.last("mastery")).toEqual({ t: "mastery", xp: { pyra: 50 } });
    expect(mastery.mock.calls.filter(([who]) => who === "a")).toHaveLength(2);
  });

  it("is told again to a page loaded again in its room", async () => {
    const { server, clients } = await fight(DUEL, two, true, { a: { pyra: 50 } });
    clients[0]!.link.close({ code: 1001 });
    const back = new Client(server, "A", undefined, true);
    back.say({ t: "resume", version: PROTOCOL_VERSION, token: clients[0]!.token, matchId: 0 });
    expect(back.last("mastery")).toEqual({ t: "mastery", xp: { pyra: 50 } });
  });

  describe("everyone's (ADR 0071)", () => {
    const ask = async (c: Client) => {
      c.say({ t: "masters" });
      await settle();
      return c.last("masters");
    };

    it("is a board by experience, with the asker's place and nobody's account", async () => {
      const { clients } = await fight(DUEL, [two[0]!, { name: "B" }], true, { c: { pyra: 10 }, a: { pyra: 30, lune: 30 }, d: { nagi: 40 }, none: {} });
      const players = [{ name: "A", xp: { pyra: 30, lune: 30 } }, { name: "D", xp: { nagi: 40 } }, { name: "C", xp: { pyra: 10 } }];
      expect(await ask(clients[0]!)).toEqual({ t: "masters", players, me: 0 });
      expect(await ask(clients[1]!)).toEqual({ t: "masters", players });
    });

    it("is asked of the database once a minute, and again at once after no answer", async () => {
      let now = 0;
      const had: Record<string, MasteryXp | null> = { a: { pyra: 10 }, down: null };
      const { clients, everyone } = await fight(DUEL, two, true, had, () => now);
      expect(await ask(clients[0]!)).toEqual({ t: "masters", players: null });
      delete had.down;
      await Promise.all([ask(clients[0]!), ask(clients[1]!)]);
      expect(clients[1]!.last("masters")!.players).toHaveLength(1);
      expect(everyone).toHaveBeenCalledTimes(2);
      now = MASTERS_KEPT_MS;
      await ask(clients[0]!);
      expect(everyone).toHaveBeenCalledTimes(3);
    });
  });

  it("is not shown where it is not known: no account, or no answer", async () => {
    const { clients, end } = await fight(DUEL, [{ name: "A", account: "a" }, { name: "B" }], true, { a: null });
    expect(clients[0]!.last("matchStart")!.levels).toEqual([null, null]);
    end(0, [3, 0]);
    expect(clients.flatMap((c) => c.got.filter((m) => m.t === "mastery"))).toEqual([]);
  });
});

describe("Supabase", () => {
  const ID = "11111111-2222-4333-8444-555555555555";
  const make = (answers: (Response | Error)[]) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const log: string[] = [];
    const accounts = supabaseAccounts({
      url: "https://x.supabase.co",
      secretKey: "sb_secret_x",
      newId: () => ID,
      log: (event) => void log.push(event),
      sleep: async () => {},
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        const a = answers.shift()!;
        if (a instanceof Error) throw a;
        return a;
      }) as typeof fetch,
    });
    return { accounts, calls, log };
  };
  const result = { finished: true } as MatchResult;

  it("is off without its address and key", () => {
    const rest = { newId: () => ID, log: () => {} };
    expect(supabaseFromEnv({ SUPABASE_URL: "https://x.supabase.co" }, rest)).toBeNull();
    expect(supabaseFromEnv({ SUPABASE_URL: "https://x.supabase.co/", SUPABASE_SECRET_KEY: "k" }, rest)).not.toBeNull();
  });

  it("asks whose a token is", async () => {
    const { accounts, calls } = make([Response.json({ id: ID }), new Response("no", { status: 403 }), new Error("down"), Response.json({ id: "x" })]);
    expect(await accounts.verify("t")).toBe(ID);
    expect(calls[0]!.init.headers).toMatchObject({ authorization: "Bearer t" });
    for (let i = 0; i < 3; i++) expect(await accounts.verify("t")).toBeNull();
  });

  it("works the experience out of what the account played, and passes over a champion that is gone", async () => {
    const { accounts, calls, log } = make([
      Response.json([
        { champion: "pyra", vs: "players", rounds: 4, wins: 1 },
        { champion: "pyra", vs: "bots", rounds: 4, wins: 1 },
        { champion: "gone", vs: "players", rounds: 9, wins: 9 },
      ]),
      new Response("", { status: 500 }),
    ]);
    expect(await accounts.mastery(ID)).toEqual({ pyra: 90 });
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ account: ID });
    expect(await accounts.mastery(ID)).toBeNull();
    expect(log).toEqual(["mastery_failed"]);
  });

  it("makes the experience of every account", async () => {
    const played = [{ champion: "pyra", vs: "players", rounds: 4, wins: 1 }, { champion: "gone", vs: "players", rounds: 9, wins: 9 }];
    const { accounts, calls, log } = make([Response.json([{ account: ID, name: "Ann", played }]), new Error("down")]);
    expect(await accounts.everyone()).toEqual([{ account: ID, name: "Ann", xp: { pyra: 60 } }]);
    expect(calls[0]!.url).toBe("https://x.supabase.co/rest/v1/rpc/everyone_played");
    expect(await accounts.everyone()).toBeNull();
    expect(log).toEqual(["masters_failed"]);
  });

  it("sends a match again under the same id until it is taken", async () => {
    const { accounts, calls, log } = make([new Error("down"), new Response("", { status: 503 }), new Response(null, { status: 204 })]);
    await accounts.record(result);
    expect(calls.map((c) => (JSON.parse(c.init.body as string) as { id: string }).id)).toEqual([ID, ID, ID]);
    expect(log).toEqual(["match_recorded"]);
  });

  it("gives up on a refusal at once, and on silence in the end", async () => {
    const refused = make([new Response("bad", { status: 400 })]);
    await refused.accounts.record(result);
    expect(refused.log).toEqual(["match_record_lost"]);
    const silent = make([1, 2, 3, 4].map(() => new Error("down")));
    await silent.accounts.record(result);
    expect(silent.calls).toHaveLength(4);
    expect(silent.log).toEqual(["match_record_lost"]);
  });
});
