// How a bot walks round what stands between it and whoever it is after (bot.ts `wayTo`).
import { describe, expect, it } from "vitest";
import type { ArenaId } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, step } from "./index.ts";
import { wayTo } from "./bot.ts";
import { blocker } from "./geometry.ts";
import { runBotMatch } from "./headless.ts";

const duel = (arena: ArenaId) => {
  const state = createMatch({ seed: 3, mode: "duel", arena, players: ["pyra", "lune"].map((champion) => ({ champion, controller: "human" as const })) });
  state.phase = "fight";
  return { state, a: championOfTeam(state, 0), b: championOfTeam(state, 1) };
};

describe("a bot's way round", () => {
  it("is straight on with nothing in the way", () => {
    const { state, a, b } = duel("quay");
    Object.assign(a, { x: -4, z: 0 });
    Object.assign(b, { x: 4, z: 0 });
    expect(wayTo(state, a, b)).toBe(b);
  });

  it("goes round the Mill Quay's guardian and its two hedges as one, from their face to the other side", () => {
    const { state, a } = duel("quay");
    const goal = { x: 11.2, z: -4.5 };
    // Where the ranged bots used to stand until the zone came: leaning on the hedge.
    Object.assign(a, { x: -11.2, z: 4.5 });
    expect(blocker(state, a, goal, undefined, true)).not.toBeNull();
    let turns = 0;
    for (let i = 0; i < 20 / TICK_DT; i++) {
      const to = wayTo(state, a, goal);
      const l = Math.hypot(to.x - a.x, to.z - a.z);
      if (to === goal && l < 1) break;
      if (l < 0.3) turns++;
      step(state, [{ ...emptyInput(), move: { x: (to.x - a.x) / (l || 1), z: (to.z - a.z) / (l || 1) } }, emptyInput()]);
    }
    expect(Math.hypot(goal.x - a.x, goal.z - a.z)).toBeLessThan(1.2);
    expect(turns).toBeLessThan(60);
  });

  // Each of these used to hold a round past 110 s: two ranged bots on either side of the yard, neither seeing the other.
  it.each([["pyra", "lune", 3], ["ferro", "feint", 4], ["tally", "pyra", 3], ["quill", "hush", 4]] as const)("ranged bots find each other on the Mill Quay: %s and %s", (one, two, seed) => {
    const r = runBotMatch({ seed, champions: [one, two], difficulty: "normal", arena: "quay" });
    expect(r.roundTimes.length).toBeGreaterThan(2);
    expect(Math.max(...r.roundTimes)).toBeLessThan(90);
  }, 30_000);
});
