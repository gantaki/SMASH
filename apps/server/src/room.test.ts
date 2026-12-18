import { describe, expect, it } from "vitest";
import { playableChampions } from "@smash/content";
import { RANDOM_PICK, ROOM_SPECTATORS, isRoomCode } from "@smash/protocol";
import { createRng } from "@smash/sim";
import { RoomRegistry, type Room } from "./room.ts";

const registry = () => {
  const rng = createRng(7);
  return new RoomRegistry((n) => rng.int(n));
};

const random = () => 0.5;
const DUEL = { format: { size: 1, vs: "players" } } as const;
const COOP = { format: { size: 2, vs: "bots" } } as const;

/** Joins `id` and seats it on `team`. */
const sit = (r: RoomRegistry, room: Room, id: string, champion: string, team: 0 | 1) => {
  expect(r.join(room.code, id, id.toUpperCase(), champion)).toBe(room);
  expect(room.setTeam(id, team)).toBe("ok");
};

describe("rooms", () => {
  it("are made with a code, the maker as host on the first seat, and are listed while public", () => {
    const r = registry();
    const room = r.create("a", "Alice", "pyra", DUEL);
    expect(isRoomCode(room.code)).toBe(true);
    expect(room.hostId).toBe("a");
    expect(room.state().players).toMatchObject([{ id: "a", name: "Alice", champion: "pyra", ready: false, team: 0 }]);
    expect(r.listed()).toEqual([room]);
    r.create("b", "Bob", "lune", { visibility: "private" });
    expect(r.listed()).toEqual([room]);
  });

  it("let newcomers in as spectators, who take a free seat", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    expect(r.join(room.code, "b", "B", "grakk")).toBe(room);
    expect(room.state().players.find((p) => p.id === "b")?.team).toBeNull();
    expect(room.setTeam("b", 0)).toBe("team_full");
    expect(room.setTeam("b", 1)).toBe("ok");
    r.join(room.code, "c", "C", "lune");
    expect(room.setTeam("c", 1)).toBe("team_full");
    // A seat given up is free for the next one.
    expect(room.setTeam("b", null)).toBe("ok");
    expect(room.setTeam("c", 1)).toBe("ok");
    expect(room.onTeam(null).map((p) => p.id)).toEqual(["b"]);
  });

  it("hold the seats and as many spectators besides, and refuse unknown codes and one too many", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    for (let i = 0; i < 1 + ROOM_SPECTATORS; i++) expect(r.join(room.code, `s${i}`, "S", "grakk")).toBe(room);
    expect(r.join(room.code, "z", "Z", "grakk")).toBe("room_full");
    expect(r.join("ZZZZ", "c", "C", "grakk")).toBe("room_not_found");
  });

  it("start a duel once both seated are ready, team 0 in slot 0 and team 1 in slot 1, spectators left out", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    sit(r, room, "b", "grakk", 1);
    r.join(room.code, "s", "S", "lune");
    expect(room.setReady("s", true)).toBe(false);
    expect(room.setReady("a", true, { arena: "forge", difficulty: "hard" })).toBe(false);
    expect(room.setReady("b", true)).toBe(true);
    const plan = room.startMatch(random, 42);
    expect(plan.config).toMatchObject({ matchId: 1, seed: 42, champions: ["pyra", "grakk"], bots: [], arena: "forge", difficulty: "hard" });
    expect([...plan.slots]).toEqual([["a", 0], ["b", 1]]);
    expect(room.playing).toBe(true);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
  });

  it("start against bots on the host's Start, with bots on the other team and the empty seats", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", COOP);
    sit(r, room, "b", "grakk", 0);
    expect(room.setReady("a", true)).toBe(false);
    expect(room.start("b")).toBe(false);
    expect(room.start("a")).toBe(true);
    const plan = room.startMatch(random, 1);
    expect(plan.config.champions).toHaveLength(4);
    expect(plan.config.champions[0]).toBe("pyra");
    expect(plan.config.champions[2]).toBe("grakk");
    expect(plan.config.bots).toEqual([1, 3]);
    expect(plan.config.playerNames).toEqual(["A", null, "B", null]);
    expect(plan.config.champions.filter((c) => c === "pyra" || c === "grakk")).toHaveLength(2);
    expect(plan.slots.get("b")).toBe(2);
    // Against bots nobody sits on team 1.
    room.endMatch();
    expect(room.setTeam("b", 1)).toBe("refused");
  });

  it("start a 3v3 against bots with one player, a bot ally in each empty seat", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", { format: { size: 3, vs: "bots" } });
    expect(room.start("a")).toBe(true);
    const plan = room.startMatch(random, 1);
    expect(plan.config.champions).toHaveLength(6);
    expect(plan.config.bots).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(plan.config.champions).size).toBe(6);
  });

  it("keep the random pick hidden until the match starts, then draw a champion nobody else picked", () => {
    const r = registry();
    const room = r.create("a", "A", RANDOM_PICK, COOP);
    sit(r, room, "b", "grakk", 0);
    // The room shows the pick, not a champion: nobody knows it yet.
    expect(room.state().players.find((p) => p.id === "a")?.champion).toBe(RANDOM_PICK);
    expect(room.summary().players[0]?.champion).toBe(RANDOM_PICK);
    expect(room.start("a")).toBe(true);
    const roster = playableChampions.map((c) => c.id);
    const plan = room.startMatch(random, 1);
    const drawn = plan.config.champions[plan.slots.get("a")!]!;
    expect(roster).toContain(drawn);
    expect(drawn).not.toBe("grakk");
    expect(new Set(plan.config.champions).size).toBe(4);
    // The pick stays random: the next match draws again.
    room.endMatch();
    expect(room.state().players.find((p) => p.id === "a")?.champion).toBe(RANDOM_PICK);
  });

  it("take the random pick as a pick, and refuse what is neither a champion nor random", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    expect(room.pick("a", RANDOM_PICK)).toBe(true);
    expect(room.state().players[0]?.champion).toBe(RANDOM_PICK);
    expect(room.pick("a", "nobody")).toBe(false);
    expect(room.pick("a", "lune")).toBe(true);
    expect(room.state().players[0]?.champion).toBe("lune");
  });

  it("start a match against players only with every seat taken", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", { format: { size: 2, vs: "players" } });
    sit(r, room, "b", "grakk", 1);
    sit(r, room, "c", "lune", 0);
    for (const id of ["a", "b", "c"]) expect(room.setReady(id, true)).toBe(false);
    sit(r, room, "d", "cairn", 1);
    for (const id of ["a", "b", "c"]) room.setReady(id, true);
    expect(room.setReady("d", true)).toBe(true);
    const plan = room.startMatch(random, 1);
    // Team 0 (a, c) on slots 0 and 2, team 1 (b, d) on 1 and 3.
    expect([...plan.slots]).toEqual([["a", 0], ["c", 2], ["b", 1], ["d", 3]]);
    expect(plan.config.bots).toEqual([]);
    expect(plan.config.champions).toEqual(["pyra", "grakk", "lune", "cairn"]);
    expect(plan.config.playerNames).toEqual(["A", "B", "C", "D"]);
  });

  it("take back everyone's ready when a seat is taken or given up, not when a spectator comes or goes", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", { format: { size: 2, vs: "players" } });
    room.setReady("a", true);
    r.join(room.code, "s", "S", "lune");
    room.setAway("s", 30_000);
    expect(room.state().players[0]!.ready).toBe(true);
    room.setAway("s", null);
    r.leave("s");
    expect(room.state().players[0]!.ready).toBe(true);
    sit(r, room, "b", "grakk", 0);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
  });

  it("only take the host's setup; a new format seats everyone again, the overflow as spectators", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    sit(r, room, "b", "grakk", 1);
    room.setReady("b", true, { arena: "forge" });
    expect(room.setup("b", COOP)).toBe("not_host");
    expect(room.setup("a", { ...COOP, name: "  Our\nroom  ", visibility: "private" })).toBeNull();
    expect(room.state()).toMatchObject({ format: { size: 2, vs: "bots" }, name: "Our room", visibility: "private" });
    expect(room.onTeam(0).map((p) => p.id)).toEqual(["a", "b"]);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
    // 1v1 against bots seats one: the other watches.
    expect(room.setup("a", { format: { size: 1, vs: "bots" } })).toBeNull();
    expect(room.onTeam(0).map((p) => p.id)).toEqual(["a"]);
    expect(room.onTeam(null).map((p) => p.id)).toEqual(["b"]);
    // Against players again, the spectator takes the free seat.
    room.setup("a", DUEL);
    expect(room.setTeam("b", 1)).toBe("ok");
    room.setReady("a", true);
    room.setReady("b", true);
    // The arena came with the guest's ready: only the host's counts.
    expect(room.startMatch(random, 1).config.arena).toBe("classic");
  });

  it("split the seated between the teams when a 2v2 against bots turns into a duel against players", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", COOP);
    sit(r, room, "b", "grakk", 0);
    room.setup("a", DUEL);
    expect(room.players.map((p) => p.team)).toEqual([0, 1]);
  });

  it("an arena change by the host takes back the ready of everyone who agreed to the old one", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    sit(r, room, "b", "grakk", 1);
    room.setReady("b", true);
    room.setup("a", { arena: "classic" });
    expect(room.state().players.find((p) => p.id === "b")?.ready).toBe(true);
    room.setup("a", { arena: "forge" });
    expect(room.state().players.find((p) => p.id === "b")?.ready).toBe(false);
  });

  it("start a rematch when everyone seated asks for one, with the champions picked meanwhile", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    sit(r, room, "b", "grakk", 1);
    room.setReady("a", true);
    room.setReady("b", true);
    room.startMatch(random, 1);
    expect(room.setRematch("a", true)).toBe(false);
    room.endMatch();
    expect(room.setRematch("a", true, "lune")).toBe(false);
    // A new pick takes back that player's rematch.
    room.setRematch("b", true);
    room.pick("b", "cairn");
    expect(room.state().players.find((p) => p.id === "b")?.rematch).toBe(false);
    expect(room.setRematch("b", true)).toBe(true);
    const plan = room.startMatch(random, 2);
    expect(plan.config).toMatchObject({ matchId: 2, champions: ["lune", "cairn"] });
  });

  it("start the next match when a player seated since the last one says Ready and the others Rematch", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    sit(r, room, "b", "grakk", 1);
    room.setReady("a", true);
    room.setReady("b", true);
    room.startMatch(random, 1);
    room.endMatch();
    // B leaves after the match; C, who watched, takes the seat from the room while A is on the score screen.
    r.join(room.code, "c", "C", "lune");
    r.leave("b");
    expect(room.setTeam("c", 1)).toBe("ok");
    expect(room.setRematch("a", true)).toBe(false);
    expect(room.setReady("c", true)).toBe(true);
  });

  it("keeps both rematch votes available when a spectator drops", () => {
    const r = registry();
    const room = r.create("a", "Alice", "pyra", DUEL);
    sit(r, room, "b", "grakk", 1);
    r.join(room.code, "s", "Spectator", "lune");
    room.startMatch(random, 1);
    room.endMatch();
    room.setRematch("a", true);
    room.setAway("s", 30_000);
    expect(room.setRematch("b", true)).toBe(true);
  });

  it("against bots, bring a player seated since the last match along with the rematch of those who played it", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", COOP);
    room.startMatch(random, 1);
    room.endMatch();
    r.join(room.code, "c", "C", "lune");
    expect(room.setTeam("c", 0)).toBe("ok");
    expect(room.setRematch("a", true)).toBe(true);
    expect(room.startMatch(random, 2).slots.has("c")).toBe(true);
    // C played that one: the next rematch asks it too.
    room.endMatch();
    expect(room.setRematch("a", true)).toBe(false);
    expect(room.setRematch("c", true)).toBe(true);
  });

  it("take back a rematch agreed to when the host changes the room meanwhile", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    sit(r, room, "b", "grakk", 1);
    room.setReady("a", true);
    room.setReady("b", true);
    room.startMatch(random, 1);
    room.endMatch();
    // The host watches meanwhile; B asks for a rematch, then the host changes the arena.
    room.setTeam("a", null);
    sit(r, room, "c", "lune", 0);
    expect(room.setRematch("b", true)).toBe(false);
    expect(room.setup("a", { arena: "forge" })).toBeNull();
    expect(room.state().players.find((p) => p.id === "b")?.rematch).toBe(false);
    expect(room.setReady("c", true)).toBe(false);
    // The host's own rematch with another arena takes back the others' too.
    room.setTeam("c", null);
    expect(room.setTeam("a", 0)).toBe("ok");
    room.setRematch("b", true);
    expect(room.setRematch("a", true, undefined, { arena: "frost" })).toBe(false);
    expect(room.state().players.find((p) => p.id === "b")?.rematch).toBe(false);
    expect(room.setRematch("b", true)).toBe(true);
  });

  it("take back a rematch agreed to when a seat changes hands meanwhile", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", { format: { size: 3, vs: "bots" } });
    sit(r, room, "b", "grakk", 0);
    room.startMatch(random, 1);
    room.endMatch();
    // A asks for a rematch; a spectator then takes the third seat: B's rematch alone does not start the new lineup.
    expect(room.setRematch("a", true)).toBe(false);
    r.join(room.code, "c", "C", "lune");
    expect(room.setTeam("c", 0)).toBe("ok");
    expect(room.state().players.find((p) => p.id === "a")?.rematch).toBe(false);
    expect(room.setRematch("b", true)).toBe(false);
    expect(room.setRematch("a", true)).toBe(true);
  });

  it("hand the host on to a seated player when it leaves, and close when empty", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    r.join(room.code, "s", "S", "lune");
    sit(r, room, "b", "grakk", 1);
    room.setReady("b", true);
    r.leave("a");
    expect(room.hostId).toBe("b");
    expect(room.state().players.find((p) => p.id === "b")!.ready).toBe(false);
    r.leave("b");
    expect(room.hostId).toBe("s");
    r.leave("s");
    expect(r.roomCount).toBe(0);
  });

  it("make a quick match's room unlisted and closed to codes, its players seated team by team", () => {
    const r = registry();
    const players = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), champion: "pyra" as const }));
    const room = r.createMatched(players, { size: 2, vs: "players" }, "forge");
    expect(room.state()).toMatchObject({ visibility: "matched", arena: "forge", hostId: "a" });
    expect(room.players.map((p) => p.team)).toEqual([0, 0, 1, 1]);
    expect(r.listed()).toEqual([]);
    expect(r.roomOf("c")).toBe(room);
    expect(r.join(room.code, "z", "Z", "lune")).toBe("room_not_found");
    // Fixed as the queue drew it: no settings, no seat moves.
    expect(room.setup("a", { visibility: "public", format: { size: 3, vs: "players" } })).toBe("matched");
    expect(room.visibility).toBe("matched");
    expect(room.setTeam("c", 0)).toBe("refused");
    expect(room.readyAll()).toBe(true);
  });

  it("summarise a room for the list: its seats and how many watch", () => {
    const r = registry();
    const room = r.create("a", "Alice", "pyra", { format: { size: 2, vs: "players" }, arena: "frost", name: "Fun" });
    sit(r, room, "b", "grakk", 1);
    r.join(room.code, "s", "S", "lune");
    expect(room.summary()).toEqual({
      code: room.code,
      name: "Fun",
      hostName: "Alice",
      format: { size: 2, vs: "players" },
      arena: "frost",
      players: [{ team: 0, champion: "pyra" }, { team: 1, champion: "grakk" }],
      spectators: 1,
      playing: false,
    });
  });

  it("refuse champions that are not playable", () => {
    const r = registry();
    const room = r.create("a", "A", "nobody", DUEL);
    expect(room.state().players[0]!.champion).not.toBe("nobody");
    expect(room.pick("a", "nobody")).toBe(false);
  });
});
