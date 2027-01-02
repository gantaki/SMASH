// A bot's walk made known ahead (ADR 0074): online a bot walks what it decided `botWalkLead` ago, and the state says so.
import { botWalkLead } from "@smash/content";
import { describe, expect, it } from "vitest";
import { championOfSlot, createMatch, emptyInput, plannedWalk, step, type MatchState } from "./index.ts";
import { TICK_DT } from "./tick.ts";

const match = (botsWalkAhead: boolean): MatchState =>
  createMatch({ testGround: true, seed: 5, mode: "duel", botsWalkAhead, players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "bot", difficulty: "hard" }] });
const LEAD = Math.round(botWalkLead / TICK_DT);

describe("a bot's walk made known ahead", () => {
  it("says on every tick what the bot will walk for the next 0.2 s", () => {
    const state = match(true);
    const said = new Map<number, { x: number; z: number }>();
    let turns = 0;
    for (let t = 0; t < 900; t++) {
      const before = championOfSlot(state, 1).move;
      step(state, [emptyInput()]);
      const bot = championOfSlot(state, 1);
      const was = said.get(state.tick);
      if (was && !bot.dead) expect(bot.move, `tick ${state.tick}`).toEqual(was);
      if (Math.hypot(bot.move.x - before.x, bot.move.z - before.z) > 0.1) turns++;
      const ahead = plannedWalk(state, 1, state.tick + LEAD);
      if (ahead && !bot.dead) said.set(state.tick + LEAD, ahead);
      else said.clear();
    }
    expect(turns).toBeGreaterThan(10);
    // Only what is still to come is kept.
    expect(state.botWalks![1]!.length).toBeLessThanOrEqual(LEAD + 1);
  });

  it("is not there offline, nor for a player", () => {
    const offline = match(false);
    step(offline, [emptyInput()]);
    expect(offline.botWalks).toBeUndefined();
    expect(plannedWalk(offline, 1, offline.tick)).toBeNull();
    const online = match(true);
    step(online, [emptyInput()]);
    expect(plannedWalk(online, 0, online.tick)).toBeNull();
  });
});
