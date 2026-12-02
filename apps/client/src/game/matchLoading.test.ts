import { describe, expect, it } from "vitest";
import { createMatch } from "@smash/sim";
import { MATCH_LOAD_MAX_S, MATCH_LOAD_MIN_S, PEER_LOAD_WAIT_S, lineupOf, matchLoadProgress } from "./matchLoading.ts";

const bot = (champion: string) => ({ champion, controller: "bot" as const, difficulty: "normal" as const });

describe("match loading screen", () => {
  it("shows the viewer's side first, the viewer first on it", () => {
    // Slots alternate teams: 0 and 2 against 1 and 3.
    const state = createMatch({ seed: 1, mode: "duel", players: [bot("pyra"), bot("grakk"), bot("lune"), bot("cairn")] });
    expect(lineupOf(state, 0)).toEqual({ allies: ["pyra", "lune"], foes: ["grakk", "cairn"] });
    expect(lineupOf(state, 1)).toEqual({ allies: ["grakk", "cairn"], foes: ["pyra", "lune"] });
    const duel = createMatch({ seed: 1, mode: "duel", players: [bot("tally"), bot("hush")] });
    expect(lineupOf(duel, 0)).toEqual({ allies: ["tally"], foes: ["hush"] });
  });

  it("fills the bar no faster than its minimum allows, never to the end before the fight, and full once it starts", () => {
    expect(matchLoadProgress(0, 1, false)).toBe(0);
    expect(matchLoadProgress(MATCH_LOAD_MIN_S / 2, 1, false)).toBeCloseTo(0.5);
    expect(matchLoadProgress(MATCH_LOAD_MIN_S * 2, 0.4, false)).toBeCloseTo(0.4);
    expect(matchLoadProgress(MATCH_LOAD_MIN_S * 2, 1, false)).toBeLessThan(1);
    expect(matchLoadProgress(0, 0, true)).toBe(1);
  });

  it("never holds a match without end: the host stops waiting for the guest well before the loading gives up", () => {
    expect(MATCH_LOAD_MIN_S).toBeLessThan(3);
    expect(PEER_LOAD_WAIT_S).toBeLessThanOrEqual(MATCH_LOAD_MAX_S);
    expect(MATCH_LOAD_MAX_S).toBeLessThanOrEqual(30);
  });
});
