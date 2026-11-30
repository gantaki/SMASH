// Where a shove would end (GAME_DESIGN §2.3): the forecast bots go by has to be what happens.
import { describe, expect, it } from "vitest";
import { arena, grakk, rules, type ArenaId } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, shoveOutcome, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  input: PlayerInput;
  run(seconds: number): SimEvent[];
}

/** `champ` (team 0, human) against `foe` (team 1, standing still), past the countdown. */
function scene(champ: string, foe = "pyra", lab = false, arenaId: ArenaId = "classic"): Scene {
  const state = createMatch({
    seed: 9,
    mode: lab ? "training" : "duel",
    lab,
    arena: arenaId,
    players: [
      { champion: champ, controller: "human" },
      { champion: lab ? "dummy" : foe, controller: lab ? "dummy" : "human" },
    ],
  });
  const input = emptyInput();
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    input,
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, [input, null]));
        input.press = [];
      }
      return out;
    },
  };
  if (!lab) s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};

describe("shoveOutcome", () => {
  it("in the open, ends where the shove ends: its distance divided by the target's weight", () => {
    const s = scene("pyra", "grakk");
    place(s.b, -4.5, 12);
    const out = shoveOutcome(s.state, s.b, 0, -1, 3);
    expect(out.slam).toBe(false);
    expect(out.x).toBeCloseTo(-4.5);
    expect(out.z).toBeCloseTo(12 - 3 / grakk.stats.weight);
    // Carried by a charge, the weight does not count.
    expect(shoveOutcome(s.state, s.b, 0, -1, 3, true).z).toBeCloseTo(9);
  });

  it("is a slam into a wall, into the arena wall and into a companion lying as cover, where the body stops", () => {
    const s = scene("cairn");
    const wall = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(s.b, wall.x - 2.5, 0);
    const intoWall = shoveOutcome(s.state, s.b, 1, 0, 4);
    expect(intoWall.slam).toBe(true);
    expect(intoWall.x).toBeCloseTo(wall.x - wall.halfDepth - s.b.radius, 1);

    place(s.b, 0, arena.radius - 2.5);
    const intoRim = shoveOutcome(s.state, s.b, 0, 1, 4);
    expect(intoRim.slam).toBe(true);
    expect(Math.hypot(intoRim.x, intoRim.z)).toBeCloseTo(arena.radius - arena.wallMargin, 1);

    const boulder = companionOf(s.state, s.a)!;
    Object.assign(boulder, { dead: false, respawn: 0, mode: "cover", modeTime: 9, x: -4.5, z: 6 });
    place(s.b, -4.5, 9);
    expect(shoveOutcome(s.state, s.b, 0, -1, 3).slam).toBe(true);
    expect(shoveOutcome(s.state, s.b, 0, 1, 3).slam).toBe(false);
  });

  it("a bumper is not a slam: it throws the body back out", () => {
    const s = scene("grakk", "pyra", true);
    const bumper = s.state.obstacles.find((o) => o.kind === "bumper")!;
    place(s.b, bumper.x, bumper.z + bumper.radius + s.b.radius + 1);
    expect(shoveOutcome(s.state, s.b, 0, -1, 3).slam).toBe(false);
  });
});
