// The countdown's spawn zone (rules.spawnZone, docs/GAME_DESIGN.md §2 "Match flow"): a team walks and aims in a half disc
// against its own wall before the fight, and starts nothing.
import { describe, expect, it } from "vitest";
import { ARENA_IDS, arenas, rules, type ArenaId } from "@smash/content";
import { championOfSlot, championOfTeam, createMatch, emptyInput, spawnZoneOf, spawnsOf, startRound, step, wallDistance, arenaShape, type MatchState, type PlayerInput } from "./index.ts";
import { TICK_DT } from "./tick.ts";

const duel = (arena: ArenaId = "classic"): MatchState =>
  createMatch({ seed: 3, mode: "duel", arena, players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }] });

const walking = (x: number, z: number): PlayerInput => ({ ...emptyInput(), move: { x, z }, aim: { x: 0, z: 0 } });

describe("spawn zone", () => {
  it("lets a champion walk in the countdown, as far as its zone's edge", () => {
    const state = duel();
    const a = championOfTeam(state, 0);
    const z0 = a.z;
    // Team 0 starts at +z: walk toward the middle for the whole countdown.
    const ticks = Math.floor(rules.countdown / TICK_DT) - 2;
    for (let i = 0; i < ticks; i++) step(state, [walking(0, -1), emptyInput()]);
    expect(state.phase).toBe("countdown");
    expect(a.z).toBeLessThan(z0 - 1);
    const zone = spawnZoneOf(state, 0)!;
    // Stopped at the edge, `ahead` past the spawn (less its body), not further.
    expect(Math.hypot(a.x - zone.x, a.z - zone.z)).toBeCloseTo(zone.radius - a.radius, 3);
    expect(a.z).toBeCloseTo(z0 - rules.spawnZone.ahead + a.radius, 3);
  });

  it("slides along the edge instead of stopping dead on it", () => {
    const state = duel();
    const a = championOfTeam(state, 0);
    for (let i = 0; i < 60; i++) step(state, [walking(0, -1), emptyInput()]);
    const x0 = a.x;
    for (let i = 0; i < 20; i++) step(state, [walking(Math.SQRT1_2, -Math.SQRT1_2), emptyInput()]);
    expect(state.phase).toBe("countdown");
    expect(a.x).toBeGreaterThan(x0 + 0.5);
    const zone = spawnZoneOf(state, 0)!;
    expect(Math.hypot(a.x - zone.x, a.z - zone.z)).toBeLessThanOrEqual(zone.radius - a.radius + 1e-6);
  });

  it("starts no ability in the countdown: a press waits for the fight", () => {
    const state = duel();
    const press = { ...walking(0, -1), press: ["secondary" as const] };
    const events = step(state, [press, emptyInput()]);
    for (let i = 0; i < 30; i++) events.push(...step(state, [walking(0, -1), emptyInput()]));
    expect(state.phase).toBe("countdown");
    expect(events.some((e) => e.t === "castStart")).toBe(false);
    expect(championOfTeam(state, 0).cast).toBeNull();
  });

  it("stands each team at its spawn again when the next round's countdown starts", () => {
    const state = duel();
    const a = championOfTeam(state, 0);
    for (let i = 0; i < 60; i++) step(state, [walking(1, 0), emptyInput()]);
    expect(a.x).toBeGreaterThan(1);
    startRound(state);
    expect(state.phase).toBe("countdown");
    expect(a.x).toBeCloseTo(spawnsOf(state)[0].x);
    expect(a.z).toBeCloseTo(spawnsOf(state)[0].z);
    expect(a.mvx).toBe(0);
  });

  for (const id of ARENA_IDS) {
    it(`on ${arenas[id].name}, holds both mates' spawns and only the team's own side`, () => {
      const state = createMatch({
        seed: 5,
        mode: "duel",
        arena: id,
        players: ["pyra", "grakk", "cairn", "lune"].map((champion) => ({ champion, controller: "human" as const })),
      });
      for (const team of [0, 1] as const) {
        const zone = spawnZoneOf(state, team)!;
        // Its centre is on the wall.
        expect(Math.abs(wallDistance(arenaShape(state), zone.x, zone.z).distance)).toBeLessThan(1e-6);
        for (const slot of [team, team + 2]) {
          const u = championOfSlot(state, slot);
          expect(Math.hypot(u.x - zone.x, u.z - zone.z)).toBeLessThan(zone.radius - u.radius);
        }
        // It stops short of the middle: the half behind the spawn, and a little room before it.
        expect(Math.hypot(zone.x, zone.z) - zone.radius).toBeGreaterThan(rules.spawnZone.ahead);
      }
    });
  }
});
