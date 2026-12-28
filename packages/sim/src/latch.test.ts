// Atrax, the jumping spider (docs/champions/atrax.md): a line that reels him in and a perch on what it stuck to, a leap with a
// second press that is better off a wall, a counter that vaults, a cone of silk that slows, a stake he throws (an iron
// post, a wall for everybody), and a frenzy. Every landing of his makes the next bite the heavy one.
import { describe, expect, it } from "vitest";
import { anchor, gochu, latch, rules, stake, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, leapsOffWall, pointVisibleTo, seenBy, step, visibleTo, type ChampionUnit, type CompanionUnit, type MatchState, type Obstacle, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { damageObstacle, hurt, knock } from "./combat.ts";
import { blocker } from "./geometry.ts";
import { spawnZone } from "./projectiles.ts";
import { powerReady, applyStatus, statFactor, statusOf, statusTime } from "./status.ts";
import { secondPressOf } from "./secondPress.ts";

interface Scene {
  state: MatchState;
  /** Atrax (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
  /** Runs until an event of this kind happens (at most `limit` seconds); everything that happened on the way. */
  until(t: SimEvent["t"], limit?: number): SimEvent[];
}

/** Atrax (slot 0) against `foe`; everyone human and standing still, the foe put well out of the way. */
function scene(foe = "grakk"): Scene {
  const players = [
    { champion: "latch", controller: "human" as const },
    { champion: foe, controller: "human" as const },
  ];
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const a = championOfTeam(state, 0);
  const tick = (out: SimEvent[]) => {
    const ev = step(state, inputs);
    out.push(...ev);
    for (const input of inputs) {
      input.press = [];
      input.ex = [];
    }
    return ev;
  };
  const s: Scene = {
    state,
    a,
    b: championOfTeam(state, 1),
    pet: companionOf(state, a)!,
    inputs,
    press(who, slot, x, z, ex = false) {
      inputs[who]!.press = [slot];
      inputs[who]!.aim = { x, z };
      inputs[who]!.ex = ex ? [slot] : [];
    },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) tick(out);
      return out;
    },
    until(t, limit = 3) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(limit / TICK_DT); i < n; i++) if (tick(out).some((e) => e.t === t)) return out;
      throw new Error(`no ${t} within ${limit} s`);
    },
  };
  s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  place(s.b, 0, -11);
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((sum, e) => sum + e.amount, 0);
const fired = (ev: SimEvent[], id: string) => of(ev, "abilityFire").filter((e) => e.abilityId === id).length;

const fang = latch.abilities.primary!;
const dragline = latch.abilities.secondary!;
const pounce = latch.abilities.mobility!;
const wallrunner = pounce.ex!;
const backflip = latch.abilities.q!;
const spray = latch.abilities.e!;
const frenzy = latch.abilities.ultimate!;
const stakeCmd = stake.command;
if (
  fang.kind !== "cone" || !fang.empoweredOnHit || dragline.kind !== "projectile" || !dragline.tether || pounce.kind !== "leap" || !pounce.recast || !pounce.offWall ||
  wallrunner.kind !== "leap" || backflip.kind !== "counter" || !backflip.vault || spray.kind !== "cone" || frenzy.kind !== "buff" || stakeCmd.kind !== "stake"
) {
  throw new Error("Atrax's kit changed shape: these tests are written for a cone, a line, a leap with a recast, a counter that vaults, a cone of silk, a stake and a frenzy");
}
const tether = dragline.tether;
const recast = pounce.recast;
const offWall = pounce.offWall;
const vaultSpec = backflip.vault;
const frenzySpec = frenzy.status.find((st) => st.id === "frenzy")!;
const stun = offWall.status.find((st) => st.id === "stun")!;

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3], its face toward the middle at x = 7.65. The
// line z = 2 from the middle to that face is clear (the crate at (4, 0) is beside it), and so is the line z = 4.5 from
// x = -9 to x = 6. A body touching the wall's face has its centre at x = 6.95; up on it, he sits on its ridge, x = 8.
const FACE = 7.65;
const AT_WALL = FACE - latch.stats.radius;
const RIDGE = 8;

/** Throws the Dragline at the concrete wall from (1, 2) and waits until he is up on it. */
function perchOnWall(s: Scene): SimEvent[] {
  place(s.a, 1, 2);
  s.press(0, "secondary", 8, 2);
  const ev = s.until("perch");
  expect(s.a.perch?.kind).toBe("obstacle");
  expect(hasStatus(s.a, "perch")).toBe(true);
  return ev;
}

// A stake thrown from (-7, 4.5) to (-3, 4.5) is driven in at (-3, 4.5), clear of the wooden barrier at (0, 6.5) and of
// the crates.
const STAKE_X = -3;
const STAKE_Z = 4.5;

/** Throws the Grapple Stake from (-7, 4.5) to (-3, 4.5) and waits until it stands; returns it. */
function driveStake(s: Scene): Obstacle {
  place(s.a, -7, STAKE_Z);
  s.a.energy = rules.energy.max;
  s.press(0, "companion", STAKE_X, STAKE_Z);
  s.until("stakeDrive");
  const w = s.state.obstacles.find((o) => o.kind === "stake");
  expect(w).toBeDefined();
  return w!;
}

describe("Fang: weak, heavy after a landing", () => {
  it("a Pounce's landing empowers the next bite, and one bite spends it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -1, 4.5);
    s.press(0, "mobility", -1, 4.5);
    const land = s.run(pounce.duration + 0.1);
    expect(of(land, "touchDown")).toHaveLength(1);
    expect(damageTo(land, s.b)).toBe(pounce.landing.onHit.damage);
    // In open ground it is no leap off a wall: nobody is stunned.
    expect(hasStatus(s.b, "stun")).toBe(false);
    s.run(4);
    expect(s.a.status.empowered).toBeUndefined();
    expect(powerReady(s.a)).toBe(true);
    s.press(0, "primary", s.b.x, s.b.z);
    expect(damageTo(s.run(fang.castTime! + fang.cooldown + 0.1), s.b)).toBe(fang.empoweredOnHit!.damage);
    expect(powerReady(s.a)).toBe(false);
    s.press(0, "primary", s.b.x, s.b.z);
    expect(damageTo(s.run(0.4), s.b)).toBe(fang.onHit.damage);
  });

  it("a bite that was not earned by a landing is the plain one", () => {
    const s = scene();
    place(s.a, -3, 4.5);
    place(s.b, -1, 4.5);
    s.press(0, "primary", -1, 4.5);
    expect(damageTo(s.run(0.4), s.b)).toBe(fang.onHit.damage);
  });
});

describe("Dragline: a line that reels him in", () => {
  it("sticks to a wall: he is pulled to it and perches there, off the ground", () => {
    const s = scene();
    const ev = perchOnWall(s);
    expect(of(ev, "tether").map((e) => e.perch)).toEqual([true]);
    // Up on the wall's ridge, over the spot beside it the line pulled him to (where he comes down).
    expect(s.a.x).toBeCloseTo(RIDGE, 1);
    expect(s.a.z).toBeCloseTo(2, 1);
    expect(s.a.perch?.x).toBeCloseTo(AT_WALL, 1);
    // Being reeled in is not yet a landing: the perch is where it ends.
    expect(powerReady(s.a)).toBe(false);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(dragline.cooldown - 1);
  });

  it("perched, he cannot walk and no shove takes hold", () => {
    const s = scene();
    perchOnWall(s);
    const at = { x: s.a.x, z: s.a.z };
    s.inputs[0]!.move = { x: -1, z: 0 };
    knock(ctxOf(s.state), s.a, -1, 0, 4, 0.2, s.b);
    expect(s.a.forced).toBeNull();
    s.run(0.5);
    expect(s.a.x).toBeCloseTo(at.x);
    expect(s.a.z).toBeCloseTo(at.z);
  });

  it("perched, a zone under him does not tick on him and a ground strike does not reach him; both do once he is down", () => {
    const s = scene("gochu");
    perchOnWall(s);
    const sauce = gochu.abilities.mobility!;
    if (sauce.kind !== "scurry" || !sauce.trail) throw new Error("Gochu's Side Scuttle no longer leaves a trail");
    spawnZone(ctxOf(s.state), s.b.id, s.b.team, s.a.x, s.a.z, sauce.trail.zone, sauce.id);
    expect(damageTo(s.run(0.8), s.a)).toBe(0);
    expect(hurt(ctxOf(s.state), s.a, 20, s.b, { ground: true })).toBe(false);
    // Down by himself when the perch's time is up: the sauce is still there.
    const down = s.run(tether.perch);
    expect(s.a.perch).toBeNull();
    expect(damageTo(down, s.a)).toBeGreaterThan(0);
    expect(hurt(ctxOf(s.state), s.a, 20, s.b, { ground: true })).toBe(true);
  });

  it("perched, a shot still hits him", () => {
    const s = scene("pyra");
    place(s.b, 1, 2);
    place(s.a, 1.5, 4.5);
    // Thrown from beside her at the wall behind the line z = 2: he ends up at the wall, in her line of fire.
    s.press(0, "secondary", 8, 2.2);
    const reel = s.run(0.8);
    expect(of(reel, "perch")).toHaveLength(1);
    // Her bolt, fired once he hangs there.
    s.press(1, "primary", RIDGE, 2.1);
    const ev = s.run(0.7);
    expect(damageTo(ev, s.a)).toBeGreaterThan(0);
    expect(s.a.perch).not.toBeNull();
  });

  it("perched, a shot from the far side of his wall hits him; one aimed beside him along the wall is stopped by it", () => {
    const s = scene("pyra");
    perchOnWall(s);
    place(s.b, 14, 2);
    s.press(1, "primary", RIDGE, 2);
    expect(damageTo(s.run(0.6), s.a)).toBeGreaterThan(0);
    // Aimed at the wall 2 m along from him: the wall takes it.
    const t = scene("pyra");
    perchOnWall(t);
    place(t.b, 14, 0);
    t.press(1, "primary", RIDGE, 0);
    expect(damageTo(t.run(0.6), t.a)).toBe(0);
  });

  it("from the ridge he leaps any way, over the wall to its far side too", () => {
    const s = scene();
    perchOnWall(s);
    s.press(0, "mobility", 14, 2);
    s.run(pounce.duration + 0.1);
    expect(s.a.perch).toBeNull();
    expect(s.a.x).toBeGreaterThan(FACE + 0.7);
  });

  it("his own line from the ridge flies over the wall under him", () => {
    const s = scene();
    perchOnWall(s);
    place(s.b, 12, 2);
    s.a.cooldowns.secondary = 0;
    s.press(0, "secondary", 12, 2);
    const ev = s.run(0.8);
    expect(of(ev, "tether").map((e) => e.perch)).toEqual([false]);
    expect(damageTo(ev, s.b)).toBeGreaterThan(0);
  });

  it("perched, a line to him is not walled off by the wall he sits on (what bots and companions ask before they shoot)", () => {
    const s = scene();
    place(s.b, 2, 4);
    perchOnWall(s);
    expect(blocker(s.state, s.b, s.a)).toBeNull();
    expect(blocker(s.state, s.a, s.b)).toBeNull();
    // Down beside it, a foe across the wall is behind it again.
    s.run(tether.perch + 0.2);
    place(s.b, 11, 2);
    expect(blocker(s.state, s.b, s.a)?.kind).toBe("concrete");
  });

  it("perched and unstoppable, a line thrown on that cannot move him leaves him up there", () => {
    const s = scene();
    perchOnWall(s);
    place(s.b, 3, 2);
    applyStatus(ctxOf(s.state), s.a, { id: "unstoppable", duration: 2 }, {});
    s.a.cooldowns.secondary = 0;
    s.press(0, "secondary", 3, 2);
    s.run(0.6);
    expect(s.a.perch).not.toBeNull();
    expect(s.a.x).toBeCloseTo(RIDGE, 1);
  });

  it("LMB lets go: he drops beside the wall, which is a landing, and bites with the next press", () => {
    const s = scene();
    perchOnWall(s);
    s.press(0, "primary", 0, 2);
    const ev = s.run(0.1);
    expect(s.a.perch).toBeNull();
    expect(hasStatus(s.a, "perch")).toBe(false);
    expect(of(ev, "touchDown")).toHaveLength(1);
    expect(fired(ev, fang.id)).toBe(0);
    expect(powerReady(s.a)).toBe(true);
    expect(s.a.x).toBeCloseTo(AT_WALL, 1);
  });

  it("a held LMB does not let go of the perch: that takes a press", () => {
    const s = scene();
    s.inputs[0]!.holdPrimary = true;
    perchOnWall(s);
    s.run(0.5);
    expect(s.a.perch).not.toBeNull();
    s.press(0, "primary", 0, 2);
    s.run(0.05);
    expect(s.a.perch).toBeNull();
  });

  it("a leap started while the line is in the air is taken over by the line", () => {
    const s = scene();
    place(s.a, 1, 2);
    s.press(0, "secondary", 8, 2);
    s.run(dragline.castTime! + 0.05);
    // (Toward the crate at (4, 0): pulled past it, he still ends on the wall.)
    s.press(0, "mobility", 1, -6);
    s.until("perch");
    expect(s.a.leap).toBeNull();
    expect(s.a.x).toBeCloseTo(RIDGE, 1);
    expect(s.a.z).toBeCloseTo(2, 0);
  });

  it("the perch runs out by itself after its time: a landing too", () => {
    const s = scene();
    perchOnWall(s);
    const ev = s.run(tether.perch + 0.1);
    expect(s.a.perch).toBeNull();
    expect(of(ev, "touchDown")).toHaveLength(1);
    expect(powerReady(s.a)).toBe(true);
  });

  it("from a perch he sees and is seen over every wall within reach, not past it; his side sees what he sees; down, the walls cut it again", () => {
    const s = scene();
    // Behind the other concrete wall (x = -8), across the arena from the one he perches on: 18.6 m from his perch.
    place(s.b, -10.5, 0);
    place(s.a, 1, 2);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    perchOnWall(s);
    expect(Math.hypot(s.a.x - s.b.x, s.a.z - s.b.z)).toBeLessThan(rules.vision.range);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    expect(seenBy(s.state, s.a, s.b)).toBe(true);
    expect(pointVisibleTo(s.state, 0, { x: -10.5, z: 1 })).toBe(true);
    // Further than his reach: the fog is still the fog.
    place(s.b, -13, 0);
    expect(Math.hypot(s.a.x - s.b.x, s.a.z - s.b.z)).toBeGreaterThan(rules.vision.range);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    // Up there he is seen over the walls too, by an eye within its reach.
    place(s.b, -10.5, 0);
    expect(visibleTo(s.state, 1, s.a)).toBe(true);
    s.run(tether.perch + 1.2);
    expect(s.a.perch).toBeNull();
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
  });

  it("on his stake's top he sees over the walls too", () => {
    const s = scene();
    const w = driveStake(s);
    place(s.a, -7, STAKE_Z);
    // Behind the concrete wall at x = -8.
    place(s.b, -11, -2);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    s.press(0, "mobility", STAKE_X, STAKE_Z + stakeCmd.radius + pounce.ontoTop!.snap - 0.2);
    s.run(pounce.duration + 0.1);
    expect(s.a.perch).toMatchObject({ kind: "obstacle", id: w.id });
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
  });

  it("from a perch on a wall that cuts sight he sees both sides of it, and is seen from both", () => {
    const s = scene();
    place(s.b, 11, 1);
    place(s.a, 1, 2);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    perchOnWall(s);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    expect(visibleTo(s.state, 1, s.a)).toBe(true);
    s.run(tether.perch + 1.2);
    expect(s.a.perch).toBeNull();
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
  });

  it("sticks to an enemy: its damage, and he is pulled to them: a landing", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(1);
    expect(damageTo(ev, s.b)).toBe(dragline.onHit.damage);
    expect(of(ev, "tether").map((e) => e.perch)).toEqual([false]);
    expect(s.a.perch).toBeNull();
    expect(of(ev, "touchDown")).toHaveLength(1);
    expect(powerReady(s.a)).toBe(true);
    // Beside them: no further than two bodies and a little, no nearer than the line stops him.
    const gap = Math.hypot(s.a.x - s.b.x, s.a.z - s.b.z);
    expect(gap).toBeLessThan(s.a.radius + s.b.radius + 0.1);
    expect(gap).toBeGreaterThanOrEqual(tether.stopDistance - 1e-6);
    expect(s.b.x).toBeCloseTo(0, 0);
  });

  it("a line that meets nothing does nothing", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(1);
    expect(of(ev, "tether")).toEqual([]);
    expect(s.a.x).toBeCloseTo(-6);
    expect(s.a.reel).toBeNull();
  });

  it("perched on something that breaks, he comes down with it", () => {
    const s = scene();
    perchOnWall(s);
    // What he hangs on goes (as a raised wall crumbles): the concrete wall at x = 8 taken away.
    const wall = s.state.obstacles.find((o) => o.id === s.a.perch!.id)!;
    expect(wall.kind).toBe("concrete");
    wall.alive = false;
    const ev = s.run(0.1);
    expect(s.a.perch).toBeNull();
    expect(of(ev, "touchDown")).toHaveLength(1);
  });

  it("a crate is low: the line does not take hold on it, and he stays where he was", () => {
    const s = scene();
    // The crate at (4, 0): thrown at from (0, 0).
    place(s.a, 0, 0);
    s.press(0, "secondary", 4, 0);
    const ev = s.run(dragline.castTime! + 0.5);
    expect(of(ev, "perch")).toEqual([]);
    expect(of(ev, "touchDown")).toEqual([]);
    expect(s.a.perch).toBeNull();
    expect(s.a.x).toBeCloseTo(0, 1);
    expect(powerReady(s.a)).toBe(false);
  });

  it("an enemy companion lying as cover is low: no perch on it, no leap off it; the line pulls him to it as to any enemy", () => {
    const s = scene("haul");
    const post = companionOf(s.state, s.b)!;
    // Rosmar's Anchor lying as cover at (4, 2), as if thrown there.
    if (anchor.command.kind !== "roll") throw new Error("the Anchor is thrown and lies");
    Object.assign(post, { dead: false, respawn: 0, mode: "cover", modeTime: anchor.command.coverTime, x: 4, z: 2, tx: 4, tz: 2, hp: anchor.hp });
    place(s.a, -2, 2);
    s.press(0, "secondary", 4, 2);
    const ev = s.until("tether");
    s.run(0.4);
    expect(of(ev, "perch")).toEqual([]);
    expect(s.a.perch).toBeNull();
    // Pulled to it, stopping short, and down beside it.
    expect(4 - s.a.x).toBeCloseTo(dragline.tether!.stopDistance, 0);
    // Beside it and aimed away from it, a leap is a plain one.
    s.inputs[0]!.aim = { x: -10, z: 2 };
    s.run(TICK_DT);
    expect(leapsOffWall(s.state, s.a, pounce)).toBe(false);
  });

  it("held by a stun on the perch, he is knocked off at once, and the fall is no landing", () => {
    const s = scene();
    perchOnWall(s);
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 1 }, { source: s.b });
    const ev = s.run(TICK_DT * 2);
    expect(s.a.perch).toBeNull();
    expect(hasStatus(s.a, "perch")).toBe(false);
    expect(powerReady(s.a)).toBe(false);
    // Down beside the wall, where he hung.
    expect(s.a.x).toBeCloseTo(AT_WALL, 0);
    expect(of(ev, "touchDown")).toHaveLength(1);
  });

  it("a root or a silence alone does not knock him off: only hard control does", () => {
    for (const id of ["root", "silence"] as const) {
      const s = scene();
      perchOnWall(s);
      applyStatus(ctxOf(s.state), s.a, { id, duration: 0.5 }, { source: s.b });
      s.run(TICK_DT * 2);
      expect(s.a.perch, id).not.toBeNull();
    }
  });
});

describe("Pounce: a leap with a second press", () => {
  it("a second press within its window is a second, shorter leap that lands on nobody; the cooldown runs from the first", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    s.press(0, "mobility", 10, 4.5);
    s.run(pounce.duration + 0.2);
    expect(s.a.x).toBeCloseTo(-6 + pounce.maxRange, 1);
    place(s.b, s.a.x + recast.maxRange, 6);
    s.press(0, "mobility", 20, 4.5);
    const ev = s.run(pounce.duration + 0.2);
    expect(s.a.x).toBeCloseTo(-6 + pounce.maxRange + recast.maxRange, 1);
    expect(of(ev, "leapLand")).toEqual([]);
    expect(damageTo(ev, s.b)).toBe(0);
    // A landing all the same.
    expect(of(ev, "touchDown")).toHaveLength(1);
    const elapsed = 2 * (pounce.duration + 0.2);
    expect(s.a.cooldowns.mobility).toBeCloseTo(pounce.cooldown - elapsed, 1);
    // No third leap.
    s.press(0, "mobility", 20, 4.5);
    expect(fired(s.run(0.3), pounce.id)).toBe(0);
  });

  it("the second leap is a way out: its landing does not empower the next bite, the first leap's still does", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    s.press(0, "mobility", 10, 4.5);
    s.run(pounce.duration + 0.2);
    expect(powerReady(s.a)).toBe(true);
    // The first landing's strike spent (or let go): the second leap does not arm another.
    s.a.weapon.power = null;
    s.press(0, "mobility", 20, 4.5);
    const ev = s.run(pounce.duration + 0.2);
    expect(of(ev, "touchDown")).toHaveLength(1);
    expect(powerReady(s.a)).toBe(false);
    // Nor Wallrunner's, which lands with a blow.
    const t = scene();
    place(t.a, -6, 4.5);
    t.a.energy = rules.energy.exCost;
    t.press(0, "mobility", 20, 4.5, true);
    t.run(wallrunner.duration + 0.2);
    expect(powerReady(t.a)).toBe(true);
    t.a.weapon.power = null;
    t.press(0, "mobility", 20, 4.5);
    const second = t.run(wallrunner.duration + 0.2);
    expect(of(second, "leapLand")).toHaveLength(1);
    expect(powerReady(t.a)).toBe(false);
  });

  it("the window of the second press is read as a second press of Space, counting down from its start", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    expect(secondPressOf(s.a)).toBeNull();
    s.press(0, "mobility", 10, 4.5);
    s.run(0.5);
    const open = secondPressOf(s.a)!;
    expect(open.slot).toBe("mobility");
    expect(open.open).toBe(true);
    expect(open.window).toBe(recast.window);
    expect(open.left).toBeCloseTo(recast.window - 0.5, 1);
    s.run(recast.window);
    expect(secondPressOf(s.a)).toBeNull();
  });

  it("pressed during the first leap, the second follows the landing", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    s.press(0, "mobility", 10, 4.5);
    s.run(pounce.duration - 0.15);
    s.press(0, "mobility", 20, 4.5);
    const ev = s.run(2 * pounce.duration + 0.2);
    expect(fired(ev, pounce.id)).toBe(1);
    expect(s.a.x).toBeCloseTo(-6 + pounce.maxRange + recast.maxRange, 1);
  });

  it("after the window the second press is refused: the button is on its cooldown", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    s.press(0, "mobility", 10, 4.5);
    s.run(recast.window + 0.1);
    expect(s.a.recast).toBeNull();
    s.press(0, "mobility", 20, 4.5);
    const ev = s.run(0.6);
    expect(of(ev, "pressDenied").map((e) => e.reason)).toEqual(["cooldown"]);
    expect(s.a.x).toBeCloseTo(-6 + pounce.maxRange, 1);
  });

  it("off a wall (beside it, aimed away): further, and the landing stuns", () => {
    const s = scene();
    place(s.a, AT_WALL, 2);
    s.inputs[0]!.aim = { x: -10, z: 2 };
    s.run(TICK_DT);
    expect(leapsOffWall(s.state, s.a, pounce)).toBe(true);
    const reach = pounce.maxRange + offWall.reach;
    place(s.b, AT_WALL - reach, 3.6);
    s.press(0, "mobility", -10, 2);
    const ev = s.run(pounce.duration + 0.1);
    expect(s.a.x).toBeCloseTo(AT_WALL - reach, 1);
    expect(damageTo(ev, s.b)).toBe(pounce.landing.onHit.damage);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(stun.duration - 0.2);
  });

  it("beside a wall but aimed into it, or more than its reach from one, is a plain leap", () => {
    const s = scene();
    place(s.a, AT_WALL, 2);
    s.press(0, "mobility", 20, 2);
    s.run(pounce.duration + 0.1);
    expect(s.a.x).toBeCloseTo(AT_WALL + pounce.maxRange, 1);
    const t = scene();
    place(t.a, AT_WALL - offWall.within - 0.3, 2);
    t.press(0, "mobility", -10, 2);
    t.run(pounce.duration + 0.1);
    expect(t.a.x).toBeCloseTo(AT_WALL - offWall.within - 0.3 - pounce.maxRange, 1);
  });

  it("beside a crate, aimed away from it, is a plain leap: a crate is low, no wall to leap off", () => {
    const s = scene();
    // The crate at (4, 0), radius 0.75: his body touching it from the west.
    place(s.a, 4 - 0.75 - latch.stats.radius - 0.05, 0);
    s.inputs[0]!.aim = { x: -10, z: 0 };
    s.run(TICK_DT);
    expect(leapsOffWall(s.state, s.a, pounce)).toBe(false);
  });

  it("from a perch it is off a wall, and leaves the perch without landing first", () => {
    const s = scene();
    perchOnWall(s);
    const from = s.a.x;
    const reach = pounce.maxRange + offWall.reach;
    place(s.b, from - reach, 3.6);
    s.press(0, "mobility", -10, 2);
    const first = s.run(0.1);
    expect(s.a.perch).toBeNull();
    expect(of(first, "touchDown")).toEqual([]);
    s.run(pounce.duration);
    expect(s.a.x).toBeCloseTo(from - reach, 1);
    expect(hasStatus(s.b, "stun")).toBe(true);
    expect(powerReady(s.a)).toBe(true);
  });

  it("Wallrunner (EX): both leaps are off a wall wherever he is, and the second lands with a blow as well", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    s.a.energy = rules.energy.exCost;
    const reach = wallrunner.maxRange + wallrunner.offWall!.reach;
    place(s.b, -6 + reach, 6.1);
    s.press(0, "mobility", 20, 4.5, true);
    const first = s.run(TICK_DT);
    expect(s.a.energy).toBe(0);
    first.push(...s.run(wallrunner.duration + 0.1));
    expect(s.a.x).toBeCloseTo(-6 + reach, 1);
    expect(damageTo(first, s.b)).toBe(wallrunner.landing.onHit.damage);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(statusOf(s.b, "slow")?.amount).toBe(0.5);
    // The second press needs no Shift and no energy: it is the second leap of the version in play.
    const again = wallrunner.recast!.maxRange + wallrunner.offWall!.reach;
    place(s.b, s.a.x + again, 6.1);
    s.press(0, "mobility", 20, 4.5);
    const second = s.run(wallrunner.duration + 0.1);
    expect(s.a.x).toBeCloseTo(-6 + reach + again, 1);
    expect(of(second, "leapLand")).toHaveLength(1);
    expect(damageTo(second, s.b)).toBe(wallrunner.landing.onHit.damage);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(statusOf(s.b, "slow")?.amount).toBe(0.5);
  });
});

describe("Backflip: a counter that vaults", () => {
  it("in the stance no button of his works, R included, and none ends it", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 8, -8);
    s.a.energy = rules.energy.max;
    s.press(0, "q", 0, 4.5);
    s.run(0.15);
    expect(hasStatus(s.a, "counter")).toBe(true);
    const idle = { ...s.a.cooldowns };
    for (const slot of ["primary", "secondary", "mobility", "e", "companion", "ultimate"] as const) {
      s.press(0, slot, 0, 4.5);
      s.run(TICK_DT * 2);
      expect(s.a.cast, slot).toBeNull();
      expect(s.a.cooldowns[slot], slot).toBe(idle[slot]);
    }
    expect(hasStatus(s.a, "counter")).toBe(true);
    expect(s.a.energy).toBe(rules.energy.max);
  });

  it("negates a direct hit and vaults over the attacker to land behind it, empowered; the attacker takes nothing", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, -1.5, 4.5);
    s.press(0, "q", -1.5, 4.5);
    s.press(1, "primary", -4, 4.5);
    const ev = s.run(0.4 + vaultSpec.duration + 0.2);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(damageTo(ev, s.a)).toBe(0);
    expect(damageTo(ev, s.b)).toBe(0);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(s.a.x).toBeCloseTo(-1.5 + vaultSpec.behind, 1);
    expect(s.a.z).toBeCloseTo(4.5, 1);
    expect(powerReady(s.a)).toBe(true);
  });

  it("is empowered when it lands, not when the hit is blocked", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, -1.5, 4.5);
    s.press(0, "q", -1.5, 4.5);
    s.press(1, "primary", -4, 4.5);
    s.until("vault");
    expect(powerReady(s.a)).toBe(false);
    s.until("touchDown");
    expect(powerReady(s.a)).toBe(true);
  });

  it("an attacker out of the vault's reach: a short vault toward his aim", () => {
    // Only a long shot reaches past the vault's reach: Tally's Longshot (a 0.9 s wind-up, then 48 m/s).
    const s = scene("tally");
    place(s.a, -6, 4.5);
    place(s.b, -6 + vaultSpec.reach + 2, 4.5);
    s.press(1, "secondary", -6, 4.5);
    s.run(0.9);
    s.press(0, "q", -6, -10);
    const ev = s.run(1);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(s.a.x).toBeCloseTo(-6, 1);
    expect(s.a.z).toBeCloseTo(4.5 - vaultSpec.fallback, 1);
    expect(powerReady(s.a)).toBe(true);
  });

  it("a ground strike is not turned: it lands, and the stance stays up", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, 1, 4.5);
    s.press(1, "mobility", -4, 4.5);
    s.run(0.2);
    s.press(0, "q", 1, 4.5);
    const ev = s.run(0.5);
    expect(of(ev, "counter")).toEqual([]);
    expect(of(ev, "vault")).toEqual([]);
    expect(damageTo(ev, s.a)).toBeGreaterThan(0);
  });
});

describe("Silk Spray: a cone of silk that slows", () => {
  it("everyone in the cone takes its damage and the fading slow, and nobody is moved; behind him nobody is touched", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -6 + spray.range - 1, 4.5);
    const from = { x: s.b.x, z: s.b.z };
    s.press(0, "e", 10, 4.5);
    const ev = s.run(spray.castTime! + 0.1);
    expect(damageTo(ev, s.b)).toBe(spray.onHit.damage);
    const slow = statusOf(s.b, "slow");
    expect(slow?.fading).toBe(true);
    expect(slow?.amount).toBe(spray.onHit.status![0]!.amount);
    expect(Math.hypot(s.b.x - from.x, s.b.z - from.z)).toBeLessThan(0.05);
    // The same press aimed away from them.
    const t = scene();
    place(t.a, -6, 4.5);
    place(t.b, -4, 4.5);
    t.press(0, "e", -20, 4.5);
    expect(damageTo(t.run(spray.castTime! + 0.1), t.b)).toBe(0);
  });
});

describe("Grapple Stake: a wall he throws", () => {
  it("is thrown to the point and driven in for its time, a round iron post; the thrown one is gone, the stake stands, then goes", () => {
    const s = scene();
    const w = driveStake(s);
    expect(s.a.energy).toBe(rules.energy.max - rules.energy.commandCost);
    expect(w.x).toBeCloseTo(STAKE_X, 0);
    expect(w.z).toBeCloseTo(STAKE_Z, 0);
    expect(w.shape).toBe("circle");
    expect(w.radius).toBeCloseTo(stakeCmd.radius);
    expect(w.hp).toBe(stakeCmd.hp);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(0);
    const ev = s.run(stakeCmd.duration + 0.1);
    expect(s.state.obstacles.some((o) => o.kind === "stake")).toBe(false);
    expect(of(ev, "wallExpire").map((e) => e.id)).toEqual([w.id]);
  });

  it("one at a time: a second stake takes the first one down", () => {
    const s = scene();
    const first = driveStake(s);
    s.a.cooldowns.companion = 0;
    s.a.energy = rules.energy.max;
    s.press(0, "companion", STAKE_X, STAKE_Z - 6);
    s.until("stakeDrive");
    const stakes = s.state.obstacles.filter((o) => o.kind === "stake");
    expect(stakes).toHaveLength(stakeCmd.maxActive);
    expect(stakes.some((o) => o.id === first.id)).toBe(false);
  });

  it("stops shots: an enemy bolt at him behind it strikes the stake instead", () => {
    const s = scene("pyra");
    const w = driveStake(s);
    place(s.b, 1, STAKE_Z);
    s.press(1, "primary", -7, STAKE_Z);
    const ev = s.run(1.2);
    expect(damageTo(ev, s.a)).toBe(0);
    expect(w.hp).toBeLessThan(stakeCmd.hp);
  });

  it("is iron: a body thrown into it is slammed, as into stone", () => {
    const s = scene();
    driveStake(s);
    place(s.a, -10, -4);
    place(s.b, -1.2, STAKE_Z);
    knock(ctxOf(s.state), s.b, -1, 0, 3.5, 0.2, s.a);
    const ev = s.run(0.4);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(hasStatus(s.b, "stun")).toBe(true);
    expect(s.b.x).toBeGreaterThan(STAKE_X);
  });

  it("takes the Dragline: he perches on it, and comes down when it goes (a landing)", () => {
    const s = scene();
    const w = driveStake(s);
    place(s.a, -9, STAKE_Z);
    s.press(0, "secondary", 0, STAKE_Z);
    s.until("perch");
    expect(s.a.perch).toMatchObject({ kind: "obstacle", id: w.id });
    expect(s.a.x).toBeLessThan(STAKE_X);
    // Broken under him.
    damageObstacle(ctxOf(s.state), w, stakeCmd.hp);
    const ev = s.run(0.1);
    expect(s.a.perch).toBeNull();
    expect(of(ev, "touchDown")).toHaveLength(1);
    expect(powerReady(s.a)).toBe(true);
  });

  it("a Pounce from beside it, aimed away, is off a wall", () => {
    const s = scene();
    driveStake(s);
    place(s.a, STAKE_X - stakeCmd.radius - latch.stats.radius - 0.2, STAKE_Z);
    expect(leapsOffWall(s.state, { ...s.a, aim: { x: -20, z: STAKE_Z } }, pounce)).toBe(true);
    expect(leapsOffWall(s.state, { ...s.a, aim: { x: 20, z: STAKE_Z } }, pounce)).toBe(false);
  });

  it("a Pounce aimed a little off it comes down on its top: a perch, no blow; coming off it is the landing", () => {
    const s = scene();
    const w = driveStake(s);
    place(s.a, -7, STAKE_Z);
    place(s.b, STAKE_X + 1.6, STAKE_Z);
    const off = pounce.ontoTop!.snap - 0.2;
    s.press(0, "mobility", STAKE_X, STAKE_Z + stakeCmd.radius + off);
    const ev = s.run(pounce.duration + 0.1);
    expect(s.a.perch).toMatchObject({ kind: "obstacle", id: w.id, slot: "mobility" });
    expect(hasStatus(s.a, "perch")).toBe(true);
    expect(of(ev, "leapLand")).toEqual([]);
    expect(damageTo(ev, s.b)).toBe(0);
    expect(powerReady(s.a)).toBe(false);
    // On its top, over the spot beside it on the side he came from, where he comes down.
    expect(s.a.x).toBeCloseTo(w.x, 5);
    expect(s.a.z).toBeCloseTo(w.z, 5);
    // The perch runs out: down, a landing, armed.
    const down = s.run(pounce.ontoTop!.perch + 0.1);
    expect(s.a.perch).toBeNull();
    expect(s.a.x).toBeLessThan(STAKE_X);
    expect(of(down, "touchDown")).toHaveLength(1);
    expect(powerReady(s.a)).toBe(true);
  });

  it("the second press finds it too, and an aim further off is a plain leap", () => {
    const s = scene();
    const w = driveStake(s);
    place(s.a, -12, STAKE_Z);
    s.press(0, "mobility", -7.5, STAKE_Z);
    s.run(pounce.duration + 0.1);
    expect(s.a.perch).toBeNull();
    // Out of the second leap's reach by half a metre: it stops short, inside the snap.
    s.press(0, "mobility", STAKE_X, STAKE_Z);
    s.run(pounce.duration + 0.1);
    expect(s.a.perch).toMatchObject({ kind: "obstacle", id: w.id });
    // Missed by more than the snap.
    const t = scene();
    driveStake(t);
    place(t.a, -7, STAKE_Z);
    t.press(0, "mobility", STAKE_X, STAKE_Z + stakeCmd.radius + pounce.ontoTop!.snap + 0.4);
    const ev = t.run(pounce.duration + 0.1);
    expect(t.a.perch).toBeNull();
    expect(of(ev, "leapLand")).toHaveLength(1);
  });
});

describe("Frenzy: every bite heavy, nothing else", () => {
  /** Atrax at (-3, 4.5) on top of the enemy at (-1, 4.5), in a frenzy. */
  function frenzied(): Scene {
    const s = scene();
    place(s.a, -3, 4.5);
    place(s.b, -1, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -1, 4.5);
    s.run(0.1);
    expect(statusTime(s.a, "frenzy")).toBeGreaterThan(frenzySpec.duration - 0.2);
    expect(s.a.energy).toBe(0);
    return s;
  }

  it("every bite is the heavy one, one after another, and he runs faster", () => {
    const s = frenzied();
    expect(statFactor(s.a, "moveSpeed")).toBeCloseTo(1 + frenzySpec.amount!);
    for (let k = 0; k < 3; k++) {
      s.press(0, "primary", s.b.x, s.b.z);
      const ev = s.run(0.8);
      expect(damageTo(ev, s.b), `bite ${k + 1}`).toBe(16);
      expect(hasStatus(s.b, "slow")).toBe(false);
    }
  });

  it("adds 50 ms only to the empowered wind-up during Frenzy", () => {
    const s = frenzied();
    s.run(0.2); // Let the ultimate recovery finish before pressing Fang.
    s.press(0, "primary", s.b.x, s.b.z);
    s.run(0.1);
    expect(s.a.cast?.total).toBeCloseTo(0.35);
  });

  it("struck back to back for the whole of it, the bites deal 80 damage: the heavy bite's longer wind-up paces it", () => {
    const s = frenzied();
    let dealt = 0;
    let bites = 0;
    for (let t = 0; t < frenzySpec.duration; t += TICK_DT) {
      place(s.b, s.a.x + 2, s.a.z);
      s.b.hp = s.b.maxHp;
      if (!s.a.cast) s.press(0, "primary", s.b.x, s.b.z);
      const ev = s.run(TICK_DT);
      dealt += damageTo(ev, s.b);
      bites += fired(ev, fang.id);
    }
    expect(fang.empoweredCastTime).toBe(0.3);
    expect(fang.frenzyCastTime).toBe(0.35);
    expect(bites).toBeGreaterThan(4);
    expect(dealt).toBe(80);
  });

  it("no other button works while it lasts, the command included; after it they do, and the bite is plain again", () => {
    const s = frenzied();
    for (const slot of ["secondary", "mobility", "q", "e", "companion"] as const) {
      s.press(0, slot, s.b.x, s.b.z);
      const ev = s.run(0.1);
      expect(of(ev, "abilityFire").filter((e) => e.unit === s.a.id), slot).toEqual([]);
    }
    s.run(frenzySpec.duration);
    expect(hasStatus(s.a, "frenzy")).toBe(false);
    // What it kept on ends with it.
    expect(powerReady(s.a)).toBe(false);
    s.press(0, "primary", s.b.x, s.b.z);
    expect(damageTo(s.run(0.8), s.b)).toBe(fang.onHit.damage);
    s.press(0, "e", s.b.x, s.b.z);
    expect(fired(s.run(spray.castTime! + 0.1), spray.id)).toBe(1);
  });

  it("he sees every enemy champion wherever it is, behind a wall that cuts sight too, by himself: not his side, not they him; only while it lasts", () => {
    const s = scene();
    place(s.b, 11, 1);
    place(s.a, 1, 2);
    expect(seenBy(s.state, s.a, s.b)).toBe(false);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", s.b.x, s.b.z);
    s.run(0.1);
    expect(hasStatus(s.a, "frenzy")).toBe(true);
    expect(seenBy(s.state, s.a, s.b)).toBe(true);
    // His own nose, not his side's eyes: an ally is shown nothing more.
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    // A hunter's sense, not a light: he is no easier to see for it.
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
    s.run(frenzySpec.duration);
    expect(seenBy(s.state, s.a, s.b)).toBe(false);
  });

  it("is no shield: a stun still takes hold, and the frenzy runs on under it", () => {
    const s = frenzied();
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 }, { source: s.b });
    expect(hasStatus(s.a, "stun")).toBe(true);
    expect(hasStatus(s.a, "frenzy")).toBe(true);
  });
});

describe("snapshots", () => {
  it("continues identically from a JSON copy taken on the perch, in a leap's recast window and in a frenzy beside a stake", () => {
    const moments: ((s: Scene) => void)[] = [
      (s) => void perchOnWall(s),
      (s) => {
        place(s.a, -6, 4.5);
        s.press(0, "mobility", 10, 4.5);
        s.run(0.2);
      },
      (s) => {
        driveStake(s);
        place(s.b, -1, STAKE_Z);
        s.a.energy = rules.energy.max;
        s.press(0, "ultimate", -1, STAKE_Z);
        s.run(0.3);
        expect(hasStatus(s.a, "frenzy")).toBe(true);
      },
    ];
    for (const reach of moments) {
      const s = scene();
      reach(s);
      const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
      const inputs = s.inputs.map((i) => ({ ...i }));
      for (let i = 0; i < 180; i++) {
        step(s.state, s.inputs);
        step(copy, inputs);
      }
      expect(copy).toEqual(s.state);
    }
  });
});

describe("Atrax's bot", () => {
  it("up on a perch with the enemy within the leap off it, it pounces at them", () => {
    const state = createMatch({ testGround: true, seed: 2, mode: "duel", players: [{ champion: "latch", controller: "bot" }, { champion: "pyra", controller: "human" }] });
    for (let t = 0; t < (rules.countdown + 0.1) / TICK_DT; t++) step(state, [null, emptyInput()]);
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, RIDGE, 2);
    place(foe, RIDGE - 7, 2);
    const wall = state.obstacles.find((o) => o.kind === "concrete" && o.x === 8)!;
    bot.perch = { kind: "obstacle", id: wall.id, slot: "secondary", x: AT_WALL, z: 2 };
    bot.status.perch = { time: 1, total: tether.perch, amount: 0, fading: false, source: -1, slot: "secondary", tick: 0 };
    const input = botInput({ state, events: [], rng: createRng(1), dt: TICK_DT }, bot);
    expect(input.press).toEqual(["mobility"]);
  });

  it("plays the kit in a match: the line, the leap, the bite, the spray and the stake all get used", () => {
    const seen = new Set<string>();
    for (const foe of ["pyra", "grakk"]) {
      const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [{ champion: "latch", controller: "bot" }, { champion: foe, controller: "bot" }] });
      const me = championOfTeam(state, 0);
      for (let t = 0; t < 120 / TICK_DT && state.phase !== "matchEnd"; t++) {
        for (const e of step(state, [null, null])) if (e.t === "abilityFire" && e.unit === me.id) seen.add(e.abilityId);
      }
    }
    for (const a of [fang, dragline, pounce, spray, latch.abilities.companion!]) expect(seen.has(a.id), a.id).toBe(true);
  }, 30_000);
});
