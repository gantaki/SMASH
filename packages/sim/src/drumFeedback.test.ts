import { describe, expect, it } from "vitest";
import type { AbilitySlot } from "@smash/content";
import { championOfTeam, createMatch, emptyInput, step, type SimEvent } from "./index.ts";

function exercise(ammo: number, presses: Record<number, AbilitySlot>, ex = false) {
  const state = createMatch({ testGround: true, mode: "duel", seed: 21,
    players: [{ champion: "tally", controller: "human" }, { champion: "grakk", controller: "human" }] });
  state.phase = "fight";
  const me = championOfTeam(state, 0);
  Object.assign(me, { x: -2, z: 0, energy: 100, ammo });
  Object.assign(championOfTeam(state, 1), { x: 2, z: 0 });
  const events: SimEvent[] = [];
  for (let i = 0; i < 180; i++) {
    const input = emptyInput();
    input.aim = { x: 2, z: 0 };
    const slot = presses[i];
    if (slot) {
      input.press = [slot];
      if (ex) input.ex = [slot];
    }
    events.push(...step(state, [input, emptyInput()]));
  }
  return {
    before: events.filter(e => e.t === "abilityFire").map(e => e.ammoBefore),
    refills: events.filter(e => e.t === "magazineFull").map(e => e.idle),
    damage: events.flatMap(e => e.t === "damage" && e.source === me.id && e.targetKind === "champion" ? [e.amount] : []),
  };
}

describe("magazine feedback", () => {
  it("preserves the shot index through batching and signals the completed reload only once", () => {
    const data = exercise(6, { 0: "primary", 11: "primary", 22: "primary", 33: "primary", 44: "primary", 55: "primary" });
    expect(data.before).toEqual([6, 5, 4, 3, 2, 1]);
    expect(data.damage).toEqual([3, 4, 5, 6, 7, 8]);
    expect(data.refills).toEqual([false]);
  });
  it("distinguishes a quiet top-up from Kickback and never calls a full drum a refill", () => {
    expect(exercise(6, { 0: "primary" }).refills).toEqual([true]);
    expect(exercise(3, { 0: "mobility" }).refills).toEqual([false]);
    expect(exercise(6, { 0: "mobility" }).refills).toEqual([]);
  });
  it.each([1, 3, 6])("counts the %i rounds spent by Overwind and Fanfire", (ammo) => {
    for (const data of [exercise(ammo, { 0: "q" }), exercise(ammo, { 0: "primary" }, true)]) {
      expect(data.before).toEqual([ammo]);
      expect(data.refills).toEqual([false]);
    }
  });
});
