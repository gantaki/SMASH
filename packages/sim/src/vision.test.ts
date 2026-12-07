// Fog of war by distance (docs/ARENAS.md "Fog of war"): an eye sees rules.vision.range and no further.
import { describe, expect, it } from "vitest";
import { rules } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, eyeSees, pointVisibleTo, step, visibleTo, type ChampionUnit, type MatchState } from "./index.ts";
import { createRng } from "./rng.ts";
import { applyStatus } from "./status.ts";

function duel(): { state: MatchState; a: ChampionUnit; b: ChampionUnit } {
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "grakk", controller: "human" }, { champion: "pyra", controller: "human" }] });
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  for (let i = 0, n = Math.round((rules.countdown + 0.1) / TICK_DT); i < n; i++) step(state, [emptyInput(), null]);
  return { state, a: championOfTeam(state, 0), b: championOfTeam(state, 1) };
}
const place = (u: ChampionUnit, x: number, z: number) => Object.assign(u, { x, z, mvx: 0, mvz: 0 });

describe("sight has a range", () => {
  const range = rules.vision.range;

  it("is about a screen: further than the longest shot, shorter than the arena is wide", () => {
    expect(range).toBeGreaterThanOrEqual(18);
    expect(range).toBeLessThanOrEqual(20);
  });

  it("does not see across the arena from a spawn, in the open", () => {
    const { state, a, b } = duel();
    // Along the line through the middle, clear of the stone arena's walls.
    place(a, -3, 12);
    place(b, -3, 12 - range - 0.2);
    expect(visibleTo(state, 0, b)).toBe(false);
    expect(visibleTo(state, 1, a)).toBe(false);
    place(b, -3, 12 - range + 0.2);
    expect(visibleTo(state, 0, b)).toBe(true);
    expect(visibleTo(state, 1, a)).toBe(true);
  });

  it("sees a point of the floor the same way, and a team with nobody standing sees everything", () => {
    const { state, a, b } = duel();
    place(a, -3, 12);
    expect(pointVisibleTo(state, 0, { x: -3, z: 12 - range + 0.2 })).toBe(true);
    expect(pointVisibleTo(state, 0, { x: -3, z: 12 - range - 0.2 })).toBe(false);
    expect(eyeSees(state, a, { x: -3 + range + 0.2, z: 12 })).toBe(false);
    a.dead = true;
    place(b, -3, 12 - range - 5);
    expect(visibleTo(state, 0, b)).toBe(true);
  });

  it("a hit shows both ends for a moment, however far apart they are", () => {
    const { state, a, b } = duel();
    place(a, -3, 12);
    place(b, -3, 12 - range - 3);
    expect(visibleTo(state, 0, b)).toBe(false);
    b.revealUntil = state.roundTime + rules.vision.revealTime;
    expect(visibleTo(state, 0, b)).toBe(true);
  });

  it("a blinded eye still sees only as far as its blind lets it", () => {
    const { state, a, b } = duel();
    place(a, -3, 12);
    place(b, -3, 6);
    expect(visibleTo(state, 0, b)).toBe(true);
    applyStatus({ state, events: [], rng: createRng(1), dt: TICK_DT }, a, { id: "blind", duration: 2, amount: 4 });
    expect(visibleTo(state, 0, b)).toBe(false);
    place(b, -3, 8.5);
    expect(visibleTo(state, 0, b)).toBe(true);
  });
});
