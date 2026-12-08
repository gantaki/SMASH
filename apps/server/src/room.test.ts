import { describe, expect, it } from "vitest";
import { isRoomCode } from "@smash/protocol";
import { createRng } from "@smash/sim";
import { RoomRegistry } from "./room.ts";

const registry = () => {
  const rng = createRng(7);
  return new RoomRegistry((n) => rng.int(n));
};

const random = () => 0.5;
const DUEL = { format: { size: 1, vs: "players" } } as const;
const COOP = { format: { size: 2, vs: "bots" } } as const;

describe("rooms", () => {
  it("are made with a code, the maker as host on team 0, and are listed while public", () => {
    const r = registry();
    const room = r.create("a", "Alice", "pyra", DUEL);
    expect(isRoomCode(room.code)).toBe(true);
    expect(room.hostId).toBe("a");
    expect(room.state().players).toMatchObject([{ id: "a", name: "Alice", champion: "pyra", ready: false, team: 0 }]);
    expect(r.listed()).toEqual([room]);
    r.create("b", "Bob", "lune", { visibility: "private" });
    expect(r.listed()).toEqual([room]);
  });

  it("seat as many as the format takes, and refuse unknown codes and one too many", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    expect(r.join(room.code, "b", "B", "grakk")).toBe(room);
    expect(r.join(room.code, "c", "C", "grakk")).toBe("room_full");
    expect(r.join("ZZZZ", "c", "C", "grakk")).toBe("room_not_found");
    const big = r.create("d", "D", "pyra", { format: { size: 3, vs: "players" } });
    for (const id of ["e", "f", "g", "h", "i"]) expect(r.join(big.code, id, id, "lune")).toBe(big);
    expect(r.join(big.code, "j", "J", "lune")).toBe("room_full");
    // Newcomers fill the emptier team.
    expect(big.onTeam(0).map((p) => p.id)).toEqual(["d", "f", "h"]);
    expect(big.onTeam(1).map((p) => p.id)).toEqual(["e", "g", "i"]);
  });

  it("start a duel once both are ready, team 0 in slot 0 and team 1 in slot 1", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    r.join(room.code, "b", "B", "grakk");
    expect(room.setReady("a", true, { arena: "forge", difficulty: "hard" })).toBe(false);
    expect(room.setReady("b", true)).toBe(true);
    const plan = room.startMatch(random, 42);
    expect(plan.config).toMatchObject({ matchId: 1, seed: 42, champions: ["pyra", "grakk"], bots: [], arena: "forge", difficulty: "hard" });
    expect([...plan.slots]).toEqual([["a", 0], ["b", 1]]);
    expect(room.playing).toBe(true);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
  });

  it("play against bots on the slots of the other team and the empty seats, with champions nobody picked", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", COOP);
    r.join(room.code, "b", "B", "grakk");
    room.setReady("a", true);
    room.setReady("b", true);
    const plan = room.startMatch(random, 1);
    expect(plan.config.champions).toHaveLength(4);
    expect(plan.config.champions[0]).toBe("pyra");
    expect(plan.config.champions[2]).toBe("grakk");
    expect(plan.config.bots).toEqual([1, 3]);
    expect(plan.config.champions.filter((c) => c === "pyra" || c === "grakk")).toHaveLength(2);
    expect(plan.slots.get("b")).toBe(2);
  });

  it("start a 3v3 against bots with whoever is in, a bot ally in each empty seat", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", { format: { size: 3, vs: "bots" } });
    expect(room.setReady("a", true)).toBe(true);
    const plan = room.startMatch(random, 1);
    expect(plan.config.champions).toHaveLength(6);
    expect(plan.config.bots).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(plan.config.champions).size).toBe(6);
  });

  it("start a match against players only with every seat taken", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", { format: { size: 2, vs: "players" } });
    r.join(room.code, "b", "B", "grakk");
    r.join(room.code, "c", "C", "lune");
    for (const id of ["a", "b", "c"]) expect(room.setReady(id, true)).toBe(false);
    r.join(room.code, "d", "D", "cairn");
    for (const id of ["a", "b", "c"]) room.setReady(id, true);
    expect(room.setReady("d", true)).toBe(true);
    const plan = room.startMatch(random, 1);
    // Team 0 (a, c) on slots 0 and 2, team 1 (b, d) on 1 and 3.
    expect([...plan.slots]).toEqual([["a", 0], ["c", 2], ["b", 1], ["d", 3]]);
    expect(plan.config.bots).toEqual([]);
    expect(plan.config.champions).toEqual(["pyra", "grakk", "lune", "cairn"]);
  });

  it("move a player to the other team while it has a seat free, taking back everyone's ready", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", { format: { size: 2, vs: "players" } });
    r.join(room.code, "b", "B", "grakk");
    room.setReady("a", true);
    expect(room.setTeam("b", 0)).toBe("ok");
    expect(room.onTeam(0).map((p) => p.id)).toEqual(["a", "b"]);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
    r.join(room.code, "c", "C", "lune");
    expect(room.setTeam("c", 0)).toBe("team_full");
    const bots = r.create("x", "X", "pyra", COOP);
    expect(bots.setTeam("x", 1)).toBe("refused");
  });

  it("only take the host's setup; a new format seats everyone again and takes back their ready", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    r.join(room.code, "b", "B", "grakk");
    room.setReady("b", true, { arena: "forge" });
    expect(room.setup("b", COOP)).toBe("not_host");
    expect(room.setup("a", { ...COOP, name: "  Our\nroom  ", visibility: "private" })).toBeNull();
    expect(room.state()).toMatchObject({ format: { size: 2, vs: "bots" }, name: "Our room", visibility: "private" });
    expect(room.onTeam(0)).toHaveLength(2);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
    // Against players again: they are split between the teams.
    expect(room.setup("a", { format: { size: 2, vs: "players" } })).toBeNull();
    expect(room.onTeam(0)).toHaveLength(2);
    expect(room.setup("a", DUEL)).toBeNull();
    expect(room.players.map((p) => p.team)).toEqual([0, 1]);
    r.join(room.code, "c", "C", "lune");
    expect(room.setup("a", { format: { size: 1, vs: "bots" } })).toBe("too_many");
    room.setReady("a", true);
    room.setReady("b", true);
    // The arena came with the guest's ready: only the host's counts.
    expect(room.startMatch(random, 1).config.arena).toBe("classic");
  });

  it("an arena change by the host takes back the ready of everyone who agreed to the old one", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    r.join(room.code, "b", "B", "grakk");
    room.setReady("b", true);
    room.setup("a", { arena: "classic" });
    expect(room.state().players.find((p) => p.id === "b")?.ready).toBe(true);
    room.setup("a", { arena: "forge" });
    expect(room.state().players.find((p) => p.id === "b")?.ready).toBe(false);
  });

  it("start a rematch when both ask for one after a match, with the champions picked meanwhile", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    r.join(room.code, "b", "B", "grakk");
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

  it("hand the host on when it leaves, and close when empty", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", DUEL);
    r.join(room.code, "b", "B", "grakk");
    room.setReady("b", true);
    r.leave("a");
    expect(room.hostId).toBe("b");
    expect(room.state().players[0]!.ready).toBe(false);
    r.leave("b");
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
    expect(room.setup("a", { visibility: "public" })).toBeNull();
    expect(room.visibility).toBe("matched");
    expect(room.readyAll()).toBe(true);
  });

  it("summarise a room for the list", () => {
    const r = registry();
    const room = r.create("a", "Alice", "pyra", { format: { size: 2, vs: "players" }, arena: "frost", name: "Fun" });
    r.join(room.code, "b", "Bob", "grakk");
    expect(room.summary()).toEqual({
      code: room.code,
      name: "Fun",
      hostName: "Alice",
      format: { size: 2, vs: "players" },
      arena: "frost",
      players: [{ team: 0, champion: "pyra" }, { team: 1, champion: "grakk" }],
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
