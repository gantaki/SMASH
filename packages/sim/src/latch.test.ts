// Atrax, the jumping spider (GAME_DESIGN §3): a line that reels him in and a perch on what it stuck to, a leap with a
// second press that is better off a wall, a counter that vaults, a shot that throws to the wall behind, a companion
// that is a wall for him alone, and a ricochet. Every landing of his makes the next bite the heavy one.
import { describe, expect, it } from "vitest";
import { anchor, gochu, kite, latch, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, leapsOffWall, ricochetPath, step, visibleTo, wallThrowPreview, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { hurt, knock } from "./combat.ts";
import { spawnZone } from "./projectiles.ts";
import { applyStatus, removeStatus, statusOf, statusTime } from "./status.ts";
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
const snag = latch.abilities.e!;
const ricochet = latch.abilities.ultimate!;
if (
  fang.kind !== "cone" || !fang.empoweredOnHit || dragline.kind !== "projectile" || !dragline.tether || pounce.kind !== "leap" || !pounce.recast || !pounce.offWall ||
  wallrunner.kind !== "leap" || backflip.kind !== "counter" || !backflip.vault || snag.kind !== "projectile" || !snag.onHit.wallThrow || ricochet.kind !== "ricochet" || kite.command.kind !== "hang"
) {
  throw new Error("Atrax's kit changed shape: these tests are written for a cone, a line, a leap with a recast, a counter that vaults, a wall throw, a hanging companion and a ricochet");
}
const tether = dragline.tether;
const recast = pounce.recast;
const offWall = pounce.offWall;
const vaultSpec = backflip.vault;
const wallThrow = snag.onHit.wallThrow;
const empowered = pounce.landed!.find((st) => st.id === "empowered")!;
const stun = offWall.status.find((st) => st.id === "stun")!;

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3], its face toward the middle at x = 7.65. The
// line z = 2 from the middle to that face is clear (the crate at (4, 0) is beside it), and so is the line z = 4.5 from
// x = -9 to x = 6. A body touching the wall's face has its centre at x = 6.95.
const FACE = 7.65;
const AT_WALL = FACE - latch.stats.radius;

/** Throws the Dragline at the concrete wall from (1, 2) and waits until he is up on it. */
function perchOnWall(s: Scene): SimEvent[] {
  place(s.a, 1, 2);
  s.press(0, "secondary", 8, 2);
  const ev = s.until("perch");
  expect(s.a.perch?.kind).toBe("obstacle");
  expect(hasStatus(s.a, "perch")).toBe(true);
  return ev;
}

/** Sends the Kite to (x, z) and waits until it hangs there. */
function hangKite(s: Scene, x: number, z: number): void {
  s.a.energy = rules.energy.max;
  s.press(0, "companion", x, z);
  s.run(1.2);
  expect(s.pet.dead).toBe(false);
  expect(s.pet.mode).toBe("sentry");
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
    expect(statusTime(s.a, "empowered")).toBeGreaterThan(empowered.duration - 0.2);
    s.press(0, "primary", s.b.x, s.b.z);
    expect(damageTo(s.run(fang.castTime! + fang.cooldown + 0.1), s.b)).toBe(fang.empoweredOnHit!.damage);
    expect(hasStatus(s.a, "empowered")).toBe(false);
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
    expect(s.a.x).toBeCloseTo(AT_WALL, 1);
    expect(s.a.z).toBeCloseTo(2, 1);
    // Being reeled in is not yet a landing: the perch is where it ends.
    expect(hasStatus(s.a, "empowered")).toBe(false);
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
    s.press(1, "primary", AT_WALL, 2.1);
    const ev = s.run(0.7);
    expect(damageTo(ev, s.a)).toBeGreaterThan(0);
    expect(s.a.perch).not.toBeNull();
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
    expect(hasStatus(s.a, "empowered")).toBe(true);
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
    expect(s.a.x).toBeCloseTo(AT_WALL, 1);
    expect(s.a.z).toBeCloseTo(2, 0);
  });

  it("the perch runs out by itself after its time: a landing too", () => {
    const s = scene();
    perchOnWall(s);
    const ev = s.run(tether.perch + 0.1);
    expect(s.a.perch).toBeNull();
    expect(of(ev, "touchDown")).toHaveLength(1);
    expect(hasStatus(s.a, "empowered")).toBe(true);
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
    expect(hasStatus(s.a, "empowered")).toBe(true);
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
    expect(hasStatus(s.a, "empowered")).toBe(false);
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
    expect(hasStatus(s.a, "empowered")).toBe(false);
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
    expect(hasStatus(s.a, "empowered")).toBe(true);
    // The first landing's strike spent (or let go): the second leap does not arm another.
    removeStatus(ctxOf(s.state), s.a, "empowered", "consumed");
    s.press(0, "mobility", 20, 4.5);
    const ev = s.run(pounce.duration + 0.2);
    expect(of(ev, "touchDown")).toHaveLength(1);
    expect(hasStatus(s.a, "empowered")).toBe(false);
    // Nor Wallrunner's, which lands with a blow.
    const t = scene();
    place(t.a, -6, 4.5);
    t.a.energy = rules.energy.exCost;
    t.press(0, "mobility", 20, 4.5, true);
    t.run(wallrunner.duration + 0.2);
    expect(hasStatus(t.a, "empowered")).toBe(true);
    removeStatus(ctxOf(t.state), t.a, "empowered", "consumed");
    t.press(0, "mobility", 20, 4.5);
    const second = t.run(wallrunner.duration + 0.2);
    expect(of(second, "leapLand")).toHaveLength(1);
    expect(hasStatus(t.a, "empowered")).toBe(false);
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
    s.run(0.1);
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
    expect(hasStatus(s.a, "empowered")).toBe(true);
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
    expect(hasStatus(s.b, "stun")).toBe(true);
    // The second press needs no Shift and no energy: it is the second leap of the version in play.
    const again = wallrunner.recast!.maxRange + wallrunner.offWall!.reach;
    place(s.b, s.a.x + again, 6.1);
    s.press(0, "mobility", 20, 4.5);
    const second = s.run(wallrunner.duration + 0.1);
    expect(s.a.x).toBeCloseTo(-6 + reach + again, 1);
    expect(of(second, "leapLand")).toHaveLength(1);
    expect(damageTo(second, s.b)).toBe(wallrunner.landing.onHit.damage);
  });
});

describe("Backflip: a counter that vaults", () => {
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
    expect(statusOf(s.a, "empowered")?.time ?? 0).toBeGreaterThan(backflip.empowerDuration - 0.5);
  });

  it("is empowered when it lands, not when the hit is blocked", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, -1.5, 4.5);
    s.press(0, "q", -1.5, 4.5);
    s.press(1, "primary", -4, 4.5);
    s.until("vault");
    expect(hasStatus(s.a, "empowered")).toBe(false);
    s.until("touchDown");
    expect(hasStatus(s.a, "empowered")).toBe(true);
  });

  it("an attacker out of the vault's reach: a short vault toward his aim", () => {
    const s = scene("pyra");
    place(s.a, -4, 4.5);
    place(s.b, -4 + vaultSpec.reach + 2, 4.5);
    s.press(1, "primary", -4, 4.5);
    s.run(0.3);
    s.press(0, "q", -4, -10);
    const ev = s.run(1);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(s.a.x).toBeCloseTo(-4, 1);
    expect(s.a.z).toBeCloseTo(4.5 - vaultSpec.fallback, 1);
    expect(hasStatus(s.a, "empowered")).toBe(true);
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

describe("Snag: a shove that needs a wall", () => {
  it("with something solid within its reach behind the enemy, they are thrown to it: a slam", () => {
    const s = scene();
    place(s.a, -1, 2);
    place(s.b, 5, 2);
    expect(wallThrowPreview(s.state, { ...s.a, aim: { x: 5, z: 2 } }, snag.range, snag.radius, wallThrow.reach)?.slam).toBe(true);
    s.press(0, "e", 5, 2);
    const ev = s.run(1.2);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBe(snag.onHit.damage + rules.slam.damage);
    expect(s.b.x).toBeCloseTo(FACE - s.b.radius, 1);
    // A throw, not what it leaves otherwise.
    expect(of(ev, "status").filter((e) => e.unit === s.b.id).map((e) => e.status)).toEqual(["stun"]);
  });

  it("with the wall further than its reach, or none at all, they are not moved: a slow instead", () => {
    const s = scene();
    place(s.a, -5, 2);
    // More than the reach of open floor between them and the wall.
    place(s.b, AT_WALL - wallThrow.reach - 0.5, 2);
    const from = s.b.x;
    expect(wallThrowPreview(s.state, { ...s.a, aim: { x: s.b.x, z: 2 } }, snag.range, snag.radius, wallThrow.reach)?.slam).toBe(false);
    s.press(0, "e", s.b.x, 2);
    const ev = s.run(1.2);
    expect(of(ev, "slam")).toEqual([]);
    expect(damageTo(ev, s.b)).toBe(snag.onHit.damage);
    expect(s.b.x).toBeCloseTo(from);
    expect(of(ev, "status").filter((e) => e.unit === s.b.id).map((e) => e.status)).toEqual(["slow"]);
  });
});

describe("Kite: a wall for him alone", () => {
  it("flies to the point and hangs there for its time, then leaves", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    hangKite(s, -2, 4.5);
    expect(s.pet.x).toBeCloseTo(-2, 0);
    expect(s.a.energy).toBe(rules.energy.max - rules.energy.commandCost);
    s.run(kite.command.kind === "hang" ? kite.command.duration : 0);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(0);
  });

  it("stops no shot: a bolt hits it and flies on to whoever is behind", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 4, 4.5);
    hangKite(s, -2, 4.5);
    s.press(1, "primary", -6, 4.5);
    const ev = s.run(1.5);
    expect(s.pet.hp).toBeLessThan(kite.hp);
    expect(damageTo(ev, s.a)).toBeGreaterThan(0);
  });

  it("stops no body: an enemy thrown through it does not slam", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    hangKite(s, -2, 4.5);
    place(s.b, -3.5, 4.5);
    knock(ctxOf(s.state), s.b, 1, 0, 3, 0.2, s.a);
    const ev = s.run(0.5);
    expect(of(ev, "slam")).toEqual([]);
    expect(s.b.x).toBeCloseTo(-0.5, 1);
  });

  it("takes the Dragline: he is pulled to it and perches on it, and comes down when it leaves", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    hangKite(s, -2, 4.5);
    s.press(0, "secondary", 0, 4.5);
    s.until("perch");
    expect(s.a.perch).toMatchObject({ kind: "unit", id: s.pet.id });
    expect(Math.hypot(s.a.x - s.pet.x, s.a.z - s.pet.z)).toBeLessThan(0.2);
    // The Kite is taken away under him.
    s.pet.dead = true;
    const ev = s.run(0.1);
    expect(s.a.perch).toBeNull();
    expect(of(ev, "touchDown")).toHaveLength(1);
  });

  it("a Pounce from beside it is off a wall, for him and nobody else", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    hangKite(s, -4, 4.5);
    place(s.a, -3.1, 4.5);
    s.press(0, "mobility", 20, 4.5);
    s.run(pounce.duration + 0.1);
    expect(s.a.x).toBeCloseTo(-3.1 + pounce.maxRange + offWall.reach, 1);
    // The enemy's own leap beside it is a leap in open ground: the Kite is no wall to them.
    expect(leapsOffWall(s.state, { ...s.b, x: -4.9, z: 4.5, aim: { x: -10, z: 4.5 } }, pounce)).toBe(false);
    expect(leapsOffWall(s.state, { ...s.a, x: -4.9, z: 4.5, aim: { x: -10, z: 4.5 } }, pounce)).toBe(true);
  });
});

describe("Ricochet: he throws himself off the walls", () => {
  /** Winds the Ricochet up at (0, 2) along +x, toward the concrete wall. */
  function launch(s: Scene): void {
    place(s.a, 0, 2);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 20, 2);
    s.run(ricochet.castTime! + 0.02);
    expect(s.a.ricochet).not.toBeNull();
    // (He flies over the dais, which gives a little back.)
    expect(s.a.energy).toBeLessThan(1);
  }

  it("bounces off walls, hits whoever he passes through for less each pass, and lands empowered", () => {
    const s = scene();
    place(s.b, 3, 2);
    launch(s);
    const ev: SimEvent[] = [];
    // The cursor is kept on his line, where each bounce will send him, so that no bounce is steered.
    s.inputs[0]!.aim = { x: -20, z: 2 };
    ev.push(...s.until("ricochetBounce"));
    s.inputs[0]!.aim = { x: 20, z: 2 };
    ev.push(...s.until("ricochetBounce"));
    ev.push(...s.until("touchDown"));
    const passes = of(ev, "ricochetPass").filter((e) => e.target === s.b.id);
    expect(passes.map((e) => e.pass)).toEqual([1, 2, 3]);
    const hits = of(ev, "damage").filter((e) => e.target === s.b.id).map((e) => e.amount);
    expect(hits).toEqual([ricochet.onHit.damage, ricochet.onHit.damage - ricochet.passLoss, ricochet.onHit.damage - 2 * ricochet.passLoss]);
    expect(of(ev, "ricochetBounce").map((e) => e.bounces)).toEqual([1, 2]);
    expect(s.a.ricochet).toBeNull();
    expect(hasStatus(s.a, "empowered")).toBe(true);
    // 30 m in all: to the wall, across to the other, and back toward the middle.
    const flown = AT_WALL + 2 * AT_WALL + (s.a.x + AT_WALL);
    expect(flown).toBeCloseTo(ricochet.distance, 0);
  });

  it("cannot be stopped in flight: no stun, no shove", () => {
    const s = scene();
    launch(s);
    const ctx = ctxOf(s.state);
    expect(applyStatus(ctx, s.a, { id: "stun", duration: 1 }, { source: s.b })).toBe(false);
    knock(ctx, s.a, 0, 1, 4, 0.2, s.b);
    expect(s.a.forced).toBeNull();
    s.run(0.2);
    expect(s.a.ricochet).not.toBeNull();
    expect(s.a.z).toBeCloseTo(2);
  });

  it("the wind-up can be stopped like any other", () => {
    const s = scene();
    place(s.a, 0, 2);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 20, 2);
    s.run(0.2);
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 }, { source: s.b });
    s.run(1);
    expect(s.a.ricochet).toBeNull();
    expect(s.a.energy).toBe(rules.energy.max);
  });

  it("at a bounce the mirror direction is turned toward the cursor, by no more than its steer", () => {
    const s = scene();
    launch(s);
    // Straight back would be -x; the cursor is far off to the side of that.
    s.inputs[0]!.aim = { x: AT_WALL, z: 30 };
    const bounce = of(s.until("ricochetBounce"), "ricochetBounce")[0]!;
    const turned = Math.abs(Math.atan2(bounce.dz, -bounce.dx)) * (180 / Math.PI);
    expect(turned).toBeCloseTo(ricochet.steerDeg, 3);
    expect(bounce.dz).toBeGreaterThan(0);
  });

  it("the wall after its last bounce ends the flight", () => {
    const s = scene();
    place(s.a, 0, 2);
    // A flight with distance to spare, straight between the two walls.
    s.a.ricochet = { slot: "ultimate", dx: 1, dz: 0, left: 500, bounces: 0, passed: [], inside: [] };
    const ev: SimEvent[] = [];
    for (let k = 0; k < ricochet.bounces; k++) {
      // The cursor where this bounce will send him: no steering.
      s.inputs[0]!.aim = { x: k % 2 ? 20 : -20, z: 2 };
      ev.push(...s.until("ricochetBounce"));
    }
    ev.push(...s.until("touchDown", 5));
    expect(of(ev, "ricochetBounce")).toHaveLength(ricochet.bounces);
    expect(Math.abs(s.a.x)).toBeCloseTo(AT_WALL, 1);
  });

  it("the path drawn during the wind-up is the path he flies when nothing steers him", () => {
    const s = scene();
    place(s.a, 0, 2);
    s.a.aim = { x: 20, z: 2 };
    const path = ricochetPath(s.state, s.a, ricochet);
    expect(path).toHaveLength(4);
    expect(path[1]!.x).toBeCloseTo(AT_WALL, 1);
    expect(path[2]!.x).toBeCloseTo(-AT_WALL, 1);
    expect(path[3]!.x).toBeCloseTo(ricochet.distance - 3 * AT_WALL - AT_WALL, 0);
    // The telegraph's: two bounces and a short tail.
    const drawn = ricochetPath(s.state, s.a, ricochet, 2, 3);
    expect(drawn).toHaveLength(4);
    expect(drawn[3]!.x).toBeCloseTo(-AT_WALL + 3, 0);
  });
});

describe("snapshots", () => {
  it("continues identically from a JSON copy taken on the perch, in a leap's recast window and in mid-ricochet", () => {
    const moments: ((s: Scene) => void)[] = [
      (s) => void perchOnWall(s),
      (s) => {
        place(s.a, -6, 4.5);
        s.press(0, "mobility", 10, 4.5);
        s.run(0.2);
      },
      (s) => {
        place(s.a, 0, 2);
        place(s.b, 3, 2);
        s.a.energy = rules.energy.max;
        s.press(0, "ultimate", 20, 2);
        s.run(ricochet.castTime! + 0.3);
        expect(s.a.ricochet).not.toBeNull();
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
    place(bot, AT_WALL, 2);
    place(foe, AT_WALL - 7, 2);
    const wall = state.obstacles.find((o) => o.kind === "concrete" && o.x === 8)!;
    bot.perch = { kind: "obstacle", id: wall.id, slot: "secondary" };
    bot.status.perch = { time: 1, total: tether.perch, amount: 0, fading: false, source: -1, slot: "secondary", tick: 0 };
    const input = botInput({ state, events: [], rng: createRng(1), dt: TICK_DT }, bot);
    expect(input.press).toEqual(["mobility"]);
  });

  it("plays the kit in a match: the line, the leap, the bite, the snag and the Kite all get used", () => {
    const seen = new Set<string>();
    for (const foe of ["pyra", "grakk"]) {
      const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [{ champion: "latch", controller: "bot" }, { champion: foe, controller: "bot" }] });
      const me = championOfTeam(state, 0);
      for (let t = 0; t < 120 / TICK_DT && state.phase !== "matchEnd"; t++) {
        for (const e of step(state, [null, null])) if (e.t === "abilityFire" && e.unit === me.id) seen.add(e.abilityId);
      }
    }
    for (const a of [fang, dragline, pounce, snag, latch.abilities.companion!]) expect(seen.has(a.id), a.id).toBe(true);
  }, 30_000);
});
