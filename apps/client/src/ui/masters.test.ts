import { describe, expect, it } from "vitest";
import type { MasteryXp } from "@smash/protocol";
import { masterRows } from "./masters.ts";

const board = {
  players: [
    { name: "Ann", xp: { pyra: 60, lune: 50 } },
    { name: "Bob", xp: { lune: 100 } },
    { name: "Cat", xp: { nagi: 10, later: 40 } as MasteryXp },
  ],
  me: 1,
};

describe("everyone's mastery (ADR 0071)", () => {
  it("lists everyone, the champions each has played the most first, without one this build does not have", () => {
    expect(masterRows(board, null)).toEqual([
      { name: "Ann", me: false, xp: 110, champions: [{ id: "pyra", level: 2 }, { id: "lune", level: 2 }] },
      { name: "Bob", me: true, xp: 100, champions: [{ id: "lune", level: 2 }] },
      { name: "Cat", me: false, xp: 50, champions: [{ id: "nagi", level: 1 }] },
    ]);
  });

  it("for one champion, ranks those who have played it by it alone", () => {
    expect(masterRows(board, "lune").map((r) => [r.name, r.xp, r.me])).toEqual([["Bob", 100, true], ["Ann", 50, false]]);
    expect(masterRows({ players: null }, null)).toEqual([]);
  });
});
