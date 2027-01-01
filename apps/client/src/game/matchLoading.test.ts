import { describe, expect, it } from "vitest";
import { championOfSlot, createMatch } from "@smash/sim";
import { MATCH_LOAD_MAX_S, MATCH_LOAD_MIN_S, MATCH_PORTRAIT_WAIT_S, PEER_LOAD_WAIT_S, fightersOf, lineupFor, lineupOfSlots, matchLoadProgress, offlinePlayers, roomPicks } from "./matchLoading.ts";

describe("match loading screen", () => {
  it("shows the viewer's side first, the viewer first on it", () => {
    // Slots alternate teams: 0 and 2 against 1 and 3.
    expect(lineupOfSlots(["pyra", "grakk", "lune", "cairn"], 0)).toEqual({ allies: ["pyra", "lune"], foes: ["grakk", "cairn"] });
    expect(lineupOfSlots(["pyra", "grakk", "lune", "cairn"], 1)).toEqual({ allies: ["grakk", "cairn"], foes: ["pyra", "lune"] });
    expect(lineupOfSlots(["tally", "hush"], 0)).toEqual({ allies: ["tally"], foes: ["hush"] });
  });

  it("knows the line-up before the match is built, as the match then places it", () => {
    const base = { champion: "pyra", others: ["grakk", "lune", "cairn", "hush", "wick"], difficulty: "normal" as const };
    expect(lineupFor({ ...base, mode: "bots" })).toEqual({ allies: ["pyra"], foes: ["grakk"] });
    expect(lineupFor({ ...base, mode: "bots", teamSize: 2 })).toEqual({ allies: ["pyra", "lune"], foes: ["grakk", "cairn"] });
    expect(lineupFor({ ...base, mode: "bots", teamSize: 3 })).toEqual({ allies: ["pyra", "lune", "hush"], foes: ["grakk", "cairn", "wick"] });
    expect(lineupFor({ ...base, mode: "training" })).toEqual({ allies: ["pyra"], foes: ["dummy"] });
    expect(lineupFor({ ...base, mode: "training", sparring: { champion: "hush", difficulty: "hard" } })).toEqual({ allies: ["pyra"], foes: ["hush"] });
    expect(lineupFor({ ...base, mode: "training", allyDummy: true })).toEqual({ allies: ["pyra", "dummy"], foes: ["dummy"] });
    // Online: the room's champions by slot, seen from the guest's slot.
    expect(lineupFor({ ...base, mode: "online", online: { champions: ["tally", "wick"], localSlot: 1 } })).toEqual({ allies: ["wick"], foes: ["tally"] });
    // The match Game.ts builds from the same players puts each where the line-up said.
    const players = offlinePlayers({ ...base, mode: "bots", teamSize: 3 });
    expect(players.map((p) => p.controller)).toEqual(["human", "bot", "bot", "bot", "bot", "bot"]);
    const state = createMatch({ seed: 1, mode: "duel", players });
    players.forEach((p, slot) => expect(championOfSlot(state, slot).champion).toBe(p.champion));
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
    // The portraits hold the build only a moment: they are what the screen shows, not what the fight needs.
    expect(MATCH_PORTRAIT_WAIT_S).toBeLessThan(MATCH_LOAD_MIN_S);
  });

  it("knows a room's line-up before its match: the seated players' picks, each once, without the random ones", () => {
    const players = [
      { team: 0 as const, champion: "pyra" },
      { team: 1 as const, champion: "grakk" },
      { team: 0 as const, champion: "random" },
      { team: 1 as const, champion: "pyra" },
      // A spectator's pick is not in the match.
      { team: null, champion: "cairn" },
    ];
    expect(roomPicks(players)).toEqual(["pyra", "grakk"]);
    expect(roomPicks([])).toEqual([]);
  });
});

describe("the people of an online match", () => {
  it("stand in the line-up's order, a bot without a name or a level", () => {
    const m = { champions: ["pyra", "grakk", "lune", "cairn"], localSlot: 2, playerNames: ["A", "B", "C", null], levels: [20, 3, null, null] };
    expect(lineupOfSlots(m.champions, 2).allies).toEqual(["lune", "pyra"]);
    expect(fightersOf(m)).toEqual({ allies: [{ name: "C", level: null }, { name: "A", level: 20 }], foes: [{ name: "B", level: 3 }, { name: null, level: null }] });
    // A server from before mastery.
    expect(fightersOf({ champions: ["pyra", "grakk"], localSlot: 0 }).foes).toEqual([{ name: null, level: null }]);
  });
});
