import { describe, expect, it } from "vitest";
import { championOfTeam, createMatch, emptyInput, step } from "./index.ts";

function channel(champion: "hush" | "grakk") {
  const state = createMatch({
    mode: "duel", testGround: true, seed: 21,
    players: [{ champion, controller: "human" }, { champion: "cairn", controller: "human" }],
  });
  state.phase = "fight";
  const me = championOfTeam(state, 0);
  const foe = championOfTeam(state, 1);
  Object.assign(me, { x: -2, z: 0, face: Math.PI / 2, energy: 100, hp: 130 });
  Object.assign(foe, { x: 0, z: 0 });
  const ticks: number[] = [];
  const impacts: number[] = [];
  for (let i = 0; i < 220; i++) {
    const input = emptyInput();
    input.aim = { x: foe.x, z: foe.z };
    if (!i) input.press = ["ultimate"];
    for (const e of step(state, [input, emptyInput()])) {
      if (e.t === "channelTick") ticks.push(i);
      if (e.t === "obstacleHit") impacts.push(i);
    }
  }
  return { ticks, impacts, me, foe };
}

describe("channel feedback in the training range", () => {
  it("Vigil heals through its last pulse without striking the crate", () => {
    const { ticks, impacts, me, foe } = channel("hush");
    expect(ticks).toEqual([0, 30, 60, 90, 120, 150]);
    expect(impacts).toEqual([]);
    expect(me.hp).toBe(160);
    expect(foe.hp).toBe(foe.maxHp);
  });

  it("Whirlwind still damages both the target and the crate", () => {
    const { ticks, impacts, foe } = channel("grakk");
    expect(ticks).toEqual([0, 18, 36, 54, 72, 90, 108, 126, 144]);
    expect(impacts.length).toBeGreaterThan(0);
    expect(foe.hp).toBe(foe.maxHp - 63);
  });
});
