// With `botsPlayInputs`, a bot given an input plays it instead of deciding (ADR 0061): a player's prediction carries the server's bots on
// with their last command, as it does the other players, so their minds run on the server only.

import { describe, expect, it } from "vitest";
import { rules } from "@smash/content";
import { TICK_DT, createMatch, emptyInput, step, type ChampionUnit } from "./index.ts";

function duel() {
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "pyra", controller: "bot", difficulty: "hard" }, { champion: "grakk", controller: "human" }] });
  for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, emptyInput()]);
  const bot = state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 0)!;
  return { state, bot };
}

describe("A bot given an input", () => {
  it("walks where the input says and presses nothing, its memory untouched", () => {
    const { state, bot } = duel();
    const memory = JSON.stringify(state.bots);
    const walk = { ...emptyInput(), move: { x: 1, z: 0 }, aim: { x: bot.x + 5, z: bot.z } };
    const x0 = bot.x;
    for (let i = 0; i < 30; i++) step(state, [walk, emptyInput()], { botsPlayInputs: true });
    expect(bot.x).toBeGreaterThan(x0 + 1);
    expect(bot.move).toEqual({ x: 1, z: 0 });
    expect(bot.cast).toBeNull();
    expect(JSON.stringify(state.bots)).toBe(memory);
  });

  it("decides for itself when its input is null, or without the option", () => {
    for (const run of [(s: ReturnType<typeof duel>["state"]) => step(s, [null, emptyInput()], { botsPlayInputs: true }), (s: ReturnType<typeof duel>["state"]) => step(s, [emptyInput(), emptyInput()])]) {
      const { state } = duel();
      const memory = JSON.stringify(state.bots);
      for (let i = 0; i < 120; i++) run(state);
      expect(JSON.stringify(state.bots)).not.toBe(memory);
    }
  });
});
