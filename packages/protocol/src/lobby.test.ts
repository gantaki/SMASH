import { describe, expect, it } from "vitest";
import { ARENA_IDS } from "@smash/content";
import {
  ROOM_NAME_MAX_LENGTH,
  freeTeamOf,
  formatOfMode,
  isRoomFormat,
  pickMatchArena,
  sanitizeArenaPool,
  sanitizeRoomName,
  seatsOf,
  slotOfSeat,
  teamSeatsOf,
} from "./index.ts";

describe("lobby", () => {
  it("knows the formats and how many people each seats", () => {
    expect(isRoomFormat({ size: 3, vs: "bots" })).toBe(true);
    expect(isRoomFormat({ size: 4, vs: "bots" })).toBe(false);
    expect(isRoomFormat({ size: 1, vs: "everyone" })).toBe(false);
    expect(isRoomFormat(null)).toBe(false);
    expect(seatsOf({ size: 3, vs: "players" })).toBe(6);
    expect(seatsOf({ size: 3, vs: "bots" })).toBe(3);
    expect(formatOfMode("duel")).toEqual({ size: 1, vs: "players" });
    expect(formatOfMode("coop")).toEqual({ size: 2, vs: "bots" });
  });

  it("puts a team's seats on its alternate slots", () => {
    expect([0, 1, 2].map((i) => slotOfSeat(0, i))).toEqual([0, 2, 4]);
    expect([0, 1, 2].map((i) => slotOfSeat(1, i))).toEqual([1, 3, 5]);
  });

  it("cleans a room's name to one short line", () => {
    expect(sanitizeRoomName("  Friday\n\tfights ")).toBe("Friday fights");
    expect(sanitizeRoomName(42)).toBe("");
    expect([...sanitizeRoomName("😀".repeat(80))]).toHaveLength(ROOM_NAME_MAX_LENGTH);
  });

  it("keeps the known arenas of a pool, and takes none as every arena", () => {
    expect(sanitizeArenaPool(["forge", "nowhere", "forge"])).toEqual(["forge"]);
    expect(sanitizeArenaPool([])).toEqual(ARENA_IDS);
    expect(sanitizeArenaPool("forge")).toEqual(ARENA_IDS);
  });

  it("draws a quick match's arena from those every pool has, else from any pool", () => {
    expect(pickMatchArena([["forge", "frost"], ["frost", "press"]], () => 0.99)).toBe("frost");
    const apart = [["forge"], ["press"]] as const;
    expect(pickMatchArena(apart, () => 0)).toBe("forge");
    expect(pickMatchArena(apart, () => 0.99)).toBe("press");
    expect(ARENA_IDS).toContain(pickMatchArena([], () => 0.5));
  });

  it("find the team with a free seat, the emptier first", () => {
    const duel = { size: 1, vs: "players" } as const;
    expect(freeTeamOf(duel, [{ team: 0 }, { team: null }])).toBe(1);
    expect(freeTeamOf(duel, [{ team: 0 }, { team: 1 }, { team: null }])).toBeNull();
    expect(freeTeamOf({ size: 3, vs: "players" }, [])).toBe(0);
    expect(freeTeamOf({ size: 2, vs: "bots" }, [{ team: 0 }])).toBe(0);
    expect(freeTeamOf({ size: 2, vs: "bots" }, [{ team: 0 }, { team: 0 }])).toBeNull();
    expect(teamSeatsOf({ size: 3, vs: "bots" }, 1)).toBe(0);
  });
});
