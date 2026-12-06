import { describe, expect, it } from "vitest";
import { isRoomCode } from "@smash/protocol";
import { createRng } from "@smash/sim";
import { RoomRegistry } from "./room.ts";

const registry = () => {
  const rng = createRng(7);
  return new RoomRegistry((n) => rng.int(n));
};

const random = () => 0.5;

describe("rooms", () => {
  it("are made with a code, the maker as host", () => {
    const r = registry();
    const room = r.create("a", "Alice", "pyra", "duel");
    expect(isRoomCode(room.code)).toBe(true);
    expect(room.hostId).toBe("a");
    expect(room.state().players).toMatchObject([{ id: "a", name: "Alice", champion: "pyra", ready: false }]);
  });

  it("take two players, and refuse unknown codes and a third player", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", "duel");
    expect(r.join(room.code, "b", "B", "grakk")).toBe(room);
    expect(r.join(room.code, "c", "C", "grakk")).toBe("room_full");
    expect(r.join("ZZZZ", "c", "C", "grakk")).toBe("room_not_found");
  });

  it("start a match once both are ready, the host in slot 0 (duel) and the other in the guest's slot", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", "duel");
    r.join(room.code, "b", "B", "grakk");
    expect(room.setReady("a", true, { arena: "forge", difficulty: "hard" })).toBe(false);
    expect(room.setReady("b", true)).toBe(true);
    const plan = room.startMatch(random, 42);
    expect(plan.config).toMatchObject({ matchId: 1, seed: 42, champions: ["pyra", "grakk"], mode: "duel", arena: "forge", difficulty: "hard" });
    expect([...plan.slots]).toEqual([["a", 0], ["b", 1]]);
    expect(room.playing).toBe(true);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
  });

  it("play co-op with two bots that neither player picked", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", "coop");
    r.join(room.code, "b", "B", "grakk");
    room.setReady("a", true);
    room.setReady("b", true);
    const plan = room.startMatch(random, 1);
    expect(plan.config.champions).toHaveLength(4);
    expect(plan.config.champions[0]).toBe("pyra");
    expect(plan.config.champions[2]).toBe("grakk");
    expect(plan.config.champions.filter((c) => c === "pyra" || c === "grakk")).toHaveLength(2);
    expect(plan.slots.get("b")).toBe(2);
  });

  it("only take the host's settings and mode, and a mode change takes back everyone's ready", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", "duel");
    r.join(room.code, "b", "B", "grakk");
    room.setReady("b", true, { arena: "forge" });
    expect(room.setMode("b", "coop")).toBe(false);
    expect(room.setMode("a", "coop")).toBe(true);
    expect(room.state().players.every((p) => !p.ready)).toBe(true);
    room.setReady("a", true);
    room.setReady("b", true);
    expect(room.startMatch(random, 1).config.arena).toBe("classic");
  });

  it("start a rematch when both ask for one after a match, with the champions picked meanwhile", () => {
    const r = registry();
    const room = r.create("a", "A", "pyra", "duel");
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
    const room = r.create("a", "A", "pyra", "duel");
    r.join(room.code, "b", "B", "grakk");
    room.setReady("b", true);
    r.leave("a");
    expect(room.hostId).toBe("b");
    expect(room.state().players[0]!.ready).toBe(false);
    r.leave("b");
    expect(r.roomCount).toBe(0);
  });

  it("refuse champions that are not playable", () => {
    const r = registry();
    const room = r.create("a", "A", "nobody", "duel");
    expect(room.state().players[0]!.champion).not.toBe("nobody");
    expect(room.pick("a", "nobody")).toBe(false);
  });
});
