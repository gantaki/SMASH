// The Carom table's feel (ADR 0019): hitstop on a big impact, the speed of ball impacts for sound and shake, and the
// read-only forecasts the client draws as aim lines (a ball's roll, a bank shot's path).
import { describe, expect, it } from "vitest";
import { arenas, rules } from "@smash/content";
import { TICK_DT, ballPath, championOfTeam, createMatch, createRng, emptyInput, shotPath, step, type ChampionUnit, type MatchState, type Obstacle, type PlayerInput, type SimEvent } from "./index.ts";
import { knock } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { ramHitstop } from "./carom.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  input: PlayerInput;
  ctx: Ctx;
  run(seconds: number): SimEvent[];
}

/** Cue against Rail on the Carom table, past the countdown, every ball off the table. */
function scene(): Scene {
  const state = createMatch({ seed: 4, mode: "duel", arena: "carom", players: [{ champion: "cue", controller: "human" }, { champion: "rail", controller: "human" }] });
  const input = emptyInput();
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    input,
    ctx: { state, events: [], rng: createRng(1), dt: TICK_DT },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) out.push(...step(state, [input, emptyInput()]));
      return out;
    },
  };
  s.run(rules.countdown + TICK_DT);
  for (const o of state.obstacles) if (o.kind === "ball") o.alive = false;
  return s;
}

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};

function ball(s: Scene, x: number, z: number, weight: "light" | "heavy" = "light"): Obstacle {
  const o = s.state.obstacles.find((q) => q.kind === "ball" && q.ball === weight && !q.alive)!;
  Object.assign(o, { alive: true, x, z, vx: 0, vz: 0, back: -1, feeder: -1, pusher: -1, pusherTeam: -1 });
  return o;
}

const side = arenas.carom.pockets!.find((p) => p.z === 0 && p.x > 0)!;

describe("hitstop", () => {
  it("freezes the whole table for a moment when a champion is slammed, and keeps the presses made meanwhile", () => {
    const s = scene();
    place(s.a, -9, 6);
    place(s.b, -10.5, 6);
    knock(s.ctx, s.b, -1, 0, 4, 0.2, s.a);
    let events: SimEvent[] = [];
    for (let i = 0; i < 30 && !of(events, "slam").length; i++) events = s.run(TICK_DT);
    expect(s.state.hitstop).toBeCloseTo(rules.carom.hitstop.slam, 9);
    const roundTime = s.state.roundTime;
    const at = { x: s.a.x, z: s.a.z };
    // Frozen: the clock and the bodies hold still, nothing happens; a press waits.
    s.input.move = { x: 1, z: 0 };
    s.input.press = ["primary"];
    s.input.aim = { x: -12, z: 6 };
    expect(step(s.state, [s.input, emptyInput()])).toEqual([]);
    s.input.press = [];
    expect(s.state.roundTime).toBe(roundTime);
    expect({ x: s.a.x, z: s.a.z }).toEqual(at);
    expect(s.a.buffer.map((b) => b.slot)).toEqual(["primary"]);
    // Then it runs again, and the press goes off.
    const after = s.run(rules.carom.hitstop.slam + 0.3);
    expect(s.state.hitstop).toBe(0);
    expect(of(after, "castStart").some((e) => e.unit === s.a.id && e.slot === "primary")).toBe(true);
  });

  it("is longest when a champion falls into a pocket, and grows with a ram's speed", () => {
    const s = scene();
    place(s.b, side.x - side.radius - 1, 0);
    knock(s.ctx, s.b, 1, 0, 4, 0.2, s.a);
    let events: SimEvent[] = [];
    for (let i = 0; i < 30 && !of(events, "pocket").length; i++) events = s.run(TICK_DT);
    expect(s.state.hitstop).toBeCloseTo(rules.carom.hitstop.pocket, 9);
    const r = rules.carom.hitstop.ram;
    expect(ramHitstop(r.from - 1)).toBe(0);
    expect(ramHitstop(r.from)).toBeCloseTo(r.min, 9);
    expect(ramHitstop(r.to * 2)).toBeCloseTo(r.max, 9);
  });

  it("is not a thing on the ordinary arenas", () => {
    const state = createMatch({ seed: 1, mode: "duel", arena: "classic", players: [{ champion: "grakk", controller: "human" }, { champion: "pyra", controller: "human" }] });
    const ctx: Ctx = { state, events: [], rng: createRng(1), dt: TICK_DT };
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, []);
    const b = championOfTeam(state, 1);
    b.x = 0;
    b.z = 15;
    knock(ctx, b, 0, 1, 4, 0.2, championOfTeam(state, 0));
    for (let i = 0; i < 30; i++) step(state, []);
    expect(state.hitstop).toBe(0);
  });
});

describe("ball impacts", () => {
  it("say how fast they were: a clack between two balls, a thump off a cushion", () => {
    const s = scene();
    place(s.a, -9, 8);
    place(s.b, 9, -8);
    const a = ball(s, 0, 3);
    ball(s, 0, 0, "heavy");
    a.vz = -12;
    // Another one straight at the north cushion.
    ball(s, 6, -9).vz = -14;
    const events = s.run(2);
    const clack = of(events, "ballClack");
    expect(clack.length).toBeGreaterThan(0);
    expect(clack[0]!.speed).toBeGreaterThan(8);
    expect(of(events, "ballCushion").length).toBeGreaterThan(0);
  });
});

describe("aim forecasts", () => {
  it("ballPath: a ball sent at a side pocket ends in it, as the sim then rolls it", () => {
    const s = scene();
    const b = ball(s, side.x - 5, 0);
    const path = ballPath(s.state, b, 1, 0, 14);
    expect(path.end).toBe("pocket");
    b.vx = 14;
    const events = s.run(1.5);
    expect(of(events, "potted").some((e) => e.id === b.id)).toBe(true);
  });

  it("ballPath: off a cushion and back, ending at rest where the sim stops it", () => {
    const s = scene();
    place(s.a, -9, 8);
    place(s.b, 9, -8);
    const b = ball(s, 0, -6);
    const path = ballPath(s.state, b, 0, -1, 12);
    expect(path.end).toBe("rest");
    expect(path.points.length).toBe(3);
    b.vz = -12;
    s.run(3);
    const last = path.points[path.points.length - 1]!;
    expect(Math.hypot(b.x - last.x, b.z - last.z)).toBeLessThan(0.3);
  });

  it("ballPath: ends at the first unit in its way", () => {
    const s = scene();
    place(s.b, 0, -4);
    const b = ball(s, 0, 0);
    expect(ballPath(s.state, b, 0, -1, 12)).toMatchObject({ end: "unit", unit: s.b.id });
  });

  it("shotPath: a bank shot off the east cushion comes back to a unit on the far side", () => {
    const s = scene();
    place(s.a, 6, 4);
    place(s.b, 6, -4);
    const dx = 12.5 - 6;
    const l = Math.hypot(dx, 4);
    const path = shotPath(s.state, s.a, dx / l, -4 / l, 32, 0.35, 2);
    expect(path).toMatchObject({ end: "unit", unit: s.b.id });
    expect(path.points.length).toBe(3);
  });
});
