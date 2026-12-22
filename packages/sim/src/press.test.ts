// The Press (ADR 0044, docs/ARENAS.md "Arenas"): an arena whose side walls close in during sudden death, in place of a void.
// Played on the arena itself, which these tests are about.
import { describe, expect, it } from "vitest";
import { arena, arenas, latch, rules } from "@smash/content";
import {
  TICK_DT,
  arenaOutline,
  arenaShape,
  championOfTeam,
  createMatch,
  emptyInput,
  hasStatus,
  runBotMatch,
  step,
  trainingCommand,
  wallDistance,
  wallReach,
  type ChampionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { knock } from "./combat.ts";
import { createRng } from "./rng.ts";
import { startRound } from "./state.ts";
import { BOT_MATCH_TIMEOUT_MS } from "./testLimits.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

const layout = arenas.press;
const cfg = layout.press!;
const outline = layout.shape!;
if (outline.kind !== "rect" || cfg.axis !== "x") throw new Error("These tests are written for the Press's side walls closing along x");
const steps = cfg.steps;
/** Seconds a step takes from its warning to its walls at rest. */
const stepTime = (i: number) => rules.press.warn + ((i === 0 ? outline.halfWidth : steps[i - 1]!.half) - steps[i]!.half) / rules.press.speed;

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  /** Team 0's input (team 1 stands still). */
  input: PlayerInput;
  run(seconds: number): SimEvent[];
  /** Runs on to the moment sudden death starts; returns what happened on its first tick. */
  toSuddenDeath(): SimEvent[];
}

function scene(champ = "grakk", foe = "pyra"): Scene {
  const state = createMatch({
    seed: 3,
    mode: "duel",
    arena: "press",
    players: [
      { champion: champ, controller: "human" },
      { champion: foe, controller: "human" },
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
    toSuddenDeath() {
      // Skip the quiet part of the round: nobody is hurt in it, and the walls stand.
      state.roundTime = arena.suddenDeath.startAt - TICK_DT / 2;
      return s.run(TICK_DT);
    },
  };
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};

describe("the Press", () => {
  it("is laid out so the press never reaches the spawns or the dais, and its steps close in", () => {
    let last = outline.halfWidth;
    let after = -Infinity;
    for (const st of steps) {
      expect(st.half).toBeLessThan(last);
      // A step is over well before the next one starts.
      expect(st.after - after).toBeGreaterThan(rules.press.warn + outline.halfWidth / rules.press.speed);
      last = st.half;
      after = st.after;
    }
    const narrowest = steps[steps.length - 1]!.half - arena.wallMargin;
    for (const sp of layout.spawns!) expect(Math.abs(sp.x)).toBeLessThan(narrowest);
    // The shards are the flanks': out before the first step has closed, and nearer the enemy's spawn than twice as far as one's own.
    for (const sh of layout.shards) {
      expect(Math.abs(sh.x) + rules.shards.radius).toBeLessThan(steps[0]!.half);
      const [near, far] = layout.spawns!.map((sp) => Math.hypot(sp.x - sh.x, sp.z - sh.z)).sort((a, b) => a - b) as [number, number];
      expect(far / near).toBeLessThan(2.1);
    }
    expect(layout.orbDais!).toBeLessThanOrEqual(steps[steps.length - 1]!.half);
  });

  it("takes the shards its walls pass over, and none comes back there", () => {
    const s = scene();
    s.run(arena.suddenDeath.startAt - 1 - s.state.roundTime);
    expect(s.state.shards.every((sh) => sh.alive)).toBe(true);
    const ev = s.run(steps[1]!.after + rules.press.warn + 2 + rules.shards.respawn);
    expect(of(ev, "shardVoid")).toHaveLength(4);
    expect(s.state.shards.some((sh) => sh.alive)).toBe(false);
  });

  it("stands until sudden death: the walls are where the arena is built", () => {
    const s = scene();
    const ev = s.run(arena.suddenDeath.startAt - 1 - s.state.roundTime);
    expect(of(ev, "pressWarn")).toHaveLength(0);
    expect(s.state.press!.half).toBe(outline.halfWidth);
    expect(arenaShape(s.state)).toBe(arenaOutline(s.state));
  });

  it("warns, then closes in to each step at its speed, the wall where it stands being the arena's wall", () => {
    const s = scene();
    place(s.a, 0, 2);
    place(s.b, 0, -2);
    const first = s.toSuddenDeath();
    expect(of(first, "pressWarn").map((e) => e.half)).toEqual([steps[0]!.half]);
    // All through the warning the walls stand.
    let ev = s.run(rules.press.warn - 2 * TICK_DT);
    expect(s.state.press!.half).toBe(outline.halfWidth);
    ev = s.run(2 * TICK_DT);
    expect(of(ev, "pressMove")).toHaveLength(1);
    // Half way through the move, half way there.
    const move = (outline.halfWidth - steps[0]!.half) / rules.press.speed;
    s.run(move / 2);
    expect(s.state.press!.half).toBeCloseTo((outline.halfWidth + steps[0]!.half) / 2, 1);
    s.run(move / 2 + TICK_DT);
    expect(s.state.press!.half).toBe(steps[0]!.half);
    const shape = arenaShape(s.state);
    expect(shape.kind === "rect" && shape.halfWidth).toBe(steps[0]!.half);
    expect(shape.kind === "rect" && shape.halfDepth).toBe(outline.halfDepth);
    // Every step in turn, to the narrowest: it stands through its warning, and is where it says once it has moved.
    const runTo = (since: number) => s.run(since - (s.state.roundTime - s.state.suddenDeath.startedAt));
    for (let i = 1; i < steps.length; i++) {
      runTo(steps[i]!.after + rules.press.warn - TICK_DT);
      expect(s.state.press!.half, `step ${i}`).toBe(steps[i - 1]!.half);
      runTo(steps[i]!.after + stepTime(i) + 2 * TICK_DT);
      expect(s.state.press!.half, `step ${i}`).toBe(steps[i]!.half);
      // Keep the duel out of the zone's way and the walls': both in the middle.
      place(s.a, 0, 2);
      place(s.b, 0, -2);
    }
  });

  it("strikes whoever stays in its way once: a slam into its spikes, the rule's own, credited to nobody", () => {
    const s = scene();
    place(s.a, 0, 2);
    // Pyra stands still in the band the first step covers.
    place(s.b, 13, -2);
    s.toSuddenDeath();
    const hp = s.b.hp;
    const ev = s.run(stepTime(0) + 0.1);
    const slams = of(ev, "slam").filter((e) => e.unit === s.b.id);
    expect(slams).toHaveLength(1);
    expect(slams[0]!.into.kind).toBe("wall");
    expect(hp - s.b.hp).toBe(rules.slam.damage + rules.spikes.slamDamage);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id).every((e) => e.source === -1)).toBe(true);
    expect(hasStatus(s.b, "stun")).toBe(true);
    // Set down inside the wall where it stopped, and nobody else touched.
    expect(s.b.x).toBeCloseTo(steps[0]!.half - arena.wallMargin, 6);
    expect(wallDistance(arenaShape(s.state), s.b.x, s.b.z).distance).toBeGreaterThanOrEqual(arena.wallMargin - 1e-6);
    expect(of(ev, "slam").filter((e) => e.unit === s.a.id)).toHaveLength(0);
  });

  it("moves in one immaterial as it reaches it, and strikes it once its frames are over, while it still moves (ADR 0047)", () => {
    const s = scene();
    place(s.a, 0, 2);
    place(s.b, 13, -2);
    s.toSuddenDeath();
    // Pyra held fading out over her Blink's wind-up while the wall reaches her and moves her in.
    const held: SimEvent[] = [];
    for (let i = 0; i < Math.round((stepTime(0) + 0.1) / TICK_DT) && s.b.x > 12.6; i++) {
      s.b.cast = { slot: "mobility", time: 0.1, total: 0.2 };
      held.push(...s.run(TICK_DT));
    }
    expect(s.b.x, "moved in").toBeLessThanOrEqual(12.6);
    expect(of(held, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(0);
    expect(hasStatus(s.b, "stun")).toBe(false);
    // There again, and the wall still moving: struck once.
    s.b.cast = null;
    const ev = s.run(stepTime(0));
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(1);
  });

  it("strikes nobody who walks out of the band in the warning", () => {
    const s = scene();
    place(s.a, 13, 2);
    place(s.b, 0, -2);
    s.toSuddenDeath();
    s.input.move = { x: -1, z: 0 };
    const hp = s.a.hp;
    const ev = s.run(stepTime(0) + 0.1);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(s.a.hp).toBe(hp);
    expect(s.a.x).toBeLessThan(steps[0]!.half - arena.wallMargin);
  });

  it("makes a shove into the wall where it now stands a slam there", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, 0, -2);
    s.toSuddenDeath();
    s.run(stepTime(0) + 0.1);
    // Two metres in from the moved wall, thrown at it (clear of the concrete on the flank and the crates).
    place(s.b, steps[0]!.half - 2, -5);
    knock({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, 1, 0, 3, 0.2, s.a);
    const ev = s.run(0.4);
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id && e.into.kind === "wall")).toHaveLength(1);
    expect(s.b.x).toBeLessThan(steps[0]!.half);
  });

  it("slams a body shoved into it as it moves once, not twice", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, 0, -5);
    s.toSuddenDeath();
    s.run(rules.press.warn + 2 * TICK_DT);
    expect(s.state.press!.half).toBeLessThan(outline.halfWidth);
    // Thrown at the moving wall from close by: the shove reaches it while it is still on its way in.
    place(s.b, s.state.press!.half - arena.wallMargin - 0.3, -5);
    const hp = s.b.hp;
    knock({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, 1, 0, 3, 0.2, s.a);
    const ev = s.run(0.6);
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(1);
    expect(hp - s.b.hp).toBe(rules.slam.damage + rules.spikes.slamDamage);
  });

  it("crushes what stands where it passes, and only that", () => {
    const s = scene();
    place(s.a, 0, 2);
    place(s.b, 0, -2);
    s.toSuddenDeath();
    const ev = s.run(steps[1]!.after + stepTime(1) + 0.1);
    expect(s.state.press!.half).toBe(steps[1]!.half);
    const standing = (kind: string) => s.state.obstacles.filter((o) => o.kind === kind && o.alive).length;
    // The crates and powder barrels by the side walls and the concrete on the flanks are gone; the pillars, the
    // barriers stand. A barrel crushed is gone, not set off.
    expect(standing("crate")).toBe(0);
    expect(of(ev, "explosion")).toHaveLength(0);
    expect(standing("concrete")).toBe(0);
    expect(standing("stone")).toBe(4);
    expect(standing("wood")).toBe(2);
    expect(of(ev, "obstacleBreak").map((e) => e.kind).sort()).toEqual(["concrete", "concrete", ...Array<string>(arenas.press.obstacles.filter((o) => o.kind === "crate").length).fill("crate")]);
    // The next step takes the pillars.
    place(s.a, 0, 2);
    place(s.b, 0, -2);
    s.run(steps[2]!.after - steps[1]!.after + stepTime(2));
    expect(standing("stone")).toBe(0);
    expect(standing("wood")).toBe(2);
  });

  it("has no void behind the zone: the zone closes as on every arena, the void stays past the wall", () => {
    const s = scene();
    place(s.a, 0, 2);
    place(s.b, 0, -2);
    s.toSuddenDeath();
    const reach = wallReach(arenaOutline(s.state));
    for (let t = 0; t < 4; t++) {
      s.run(10);
      place(s.a, 0, 2);
      place(s.b, 0, -2);
      expect(s.state.suddenDeath.voidRadius).toBeGreaterThan(reach);
      expect(s.state.suddenDeath.zoneRadius).toBeCloseTo(reach - (s.state.roundTime - s.state.suddenDeath.startedAt) * arena.suddenDeath.zone.shrinkSpeed, 6);
    }
    expect(s.state.obstacles.some((o) => o.kind === "wood" && o.alive)).toBe(true);
  });

  it("starts every round with its walls where they stood, and what they crushed back", () => {
    const s = scene();
    place(s.a, 0, 2);
    place(s.b, 0, -2);
    s.toSuddenDeath();
    s.run(steps[1]!.after + stepTime(1) + 0.1);
    startRound(s.state);
    expect(s.state.press!.half).toBe(outline.halfWidth);
    expect(arenaShape(s.state)).toBe(arenaOutline(s.state));
    expect(s.state.obstacles.filter((o) => !o.alive)).toHaveLength(0);
  });

  it("goes back when the range turns sudden death off", () => {
    const state = createMatch({ seed: 1, mode: "training", arena: "press", players: [{ champion: "grakk", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
    trainingCommand(state, { t: "toggleSuddenDeath" });
    for (let i = 0, n = Math.round((steps[1]!.after + stepTime(1) + 0.1) / TICK_DT); i < n; i++) step(state, [emptyInput(), null]);
    expect(state.press!.half).toBe(steps[1]!.half);
    expect(state.obstacles.some((o) => o.kind === "crate" && o.alive)).toBe(false);
    trainingCommand(state, { t: "toggleSuddenDeath" });
    expect(state.press!.half).toBe(outline.halfWidth);
    expect(state.obstacles.filter((o) => o.kind === "crate" && o.alive)).toHaveLength(arenas.press.obstacles.filter((o) => o.kind === "crate").length);
  });

  it("brings a champion up on its wall down and strikes him as it moves", () => {
    const s = scene("latch");
    const line = latch.abilities.secondary!;
    place(s.b, 0, -2);
    // Latch throws his line at the east wall from 3 m and is up on it.
    place(s.a, outline.halfWidth - 3, 2);
    s.input.aim = { x: outline.halfWidth, z: 2 };
    s.input.press = ["secondary"];
    s.run((line.kind === "projectile" ? line.castTime! : 0) + 0.6);
    expect(s.a.perch?.kind).toBe("wall");
    // The wall moves at once (its warning cut short to fit in the perch).
    s.state.suddenDeath = { ...s.state.suddenDeath, active: true, startedAt: s.state.roundTime };
    s.state.press = { step: 1, half: outline.halfWidth, target: steps[0]!.half, warn: 0, struck: [] };
    const ev = s.run(0.6);
    expect(s.a.perch).toBeNull();
    expect(of(ev, "slam").filter((e) => e.unit === s.a.id)).toHaveLength(1);
    expect(s.a.x).toBeLessThanOrEqual(steps[0]!.half - arena.wallMargin + 1e-6);
  });

  it("bots finish a match on it, sudden death and all", () => {
    expect(runBotMatch({ seed: 11, champions: ["grakk", "pyra"], arena: "press" }).winner).not.toBe(-1);
  }, BOT_MATCH_TIMEOUT_MS);
});
