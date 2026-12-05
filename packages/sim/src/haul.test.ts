// Haul, the walrus harpooner (GAME_DESIGN §3). Three rules: the Harpoon drags the enemy to him; the Harpoon into his
// own Anchor drags him to the Anchor; an enemy dragged into the Anchor is slammed into it. Then the EX that throws the
// catch over him, the line that grounds, the guard that stops no shove, and the grab that carries and throws.
import { describe, expect, it } from "vitest";
import { anchor, arena, haul, testGround, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, buildObstacles, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, step, trainingCommand, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { applyOnHit, hurt, movable } from "./combat.ts";
import { applyStatus, statusOf } from "./status.ts";

interface Scene {
  state: MatchState;
  /** Haul (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** Haul (slot 0) against `foe`; both human and standing still. `bare`: nothing stands on the floor. */
function scene(foe = "grakk", bare = false): Scene {
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "haul", controller: "human" }, { champion: foe, controller: "human" }] });
  const inputs = [emptyInput(), emptyInput()];
  const a = championOfTeam(state, 0);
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
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        for (const input of inputs) {
          input.press = [];
          input.ex = [];
        }
      }
      return out;
    },
  };
  s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  if (bare) state.obstacles = [];
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((sum, e) => sum + e.amount, 0);
const gap = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

const gaff = haul.abilities.primary!;
const harpoon = haul.abilities.secondary!;
const keelhaul = harpoon.ex!;
const slide = haul.abilities.mobility!;
const blubber = haul.abilities.q!;
const tangle = haul.abilities.e!;
const heave = haul.abilities.ultimate!;
const post = anchor.command;
if (gaff.kind !== "cone" || harpoon.kind !== "projectile" || keelhaul.kind !== "projectile" || slide.kind !== "scurry" || blubber.kind !== "buff" || tangle.kind !== "projectile" || heave.kind !== "heave" || post.kind !== "roll" || !post.stopsOnHit || !slide.shoves) {
  throw new Error("Haul's kit changed shape: these tests are written for a cone, a hook and its EX, a scurry that shoves, a buff, a shot, a grab and an anchor thrown along the ground");
}
const drag = harpoon.onHit.pull!;
const toss = keelhaul.onHit.knockback!;
const thrown = heave.onHit.knockback!;
const through = harpoon.throughCompanion!;
if (through.kind !== "fling" || toss.over === undefined) throw new Error("The Harpoon rips his Anchor out, and Keelhaul throws over him");
const fling = through;
const COVER_TIME = post.coverTime;

/** Puts the Anchor down at (x, z), lying as cover, as if it had been thrown there. */
function layAnchor(s: Scene, x: number, z: number): void {
  Object.assign(s.pet, { dead: false, respawn: 0, mode: "cover", modeTime: COVER_TIME, x, z, tx: x, tz: z, hp: anchor.hp });
}

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3]; the line z = 4.5 from x = -9 to x = 6 is clear.
const wall = testGround.obstacles.find((o) => o.kind === "concrete" && o.x === 8 && o.z === 0);
if (wall?.kind !== "concrete") throw new Error("These tests are written for the classic arena's concrete wall at (8, 0)");
/** The x of the wall's face on the side of the middle. */
const WALL_FACE = 8 - wall.halfDepth;
const stunned = (ev: SimEvent[], u: { id: number }) => of(ev, "status").some((e) => e.unit === u.id && e.status === "stun");

describe("Gaff", () => {
  it("is a melee cone: its damage on who stands in it, and no slow; nothing on who stands beside it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -6 + gaff.range - 0.5, 4.5);
    s.press(0, "primary", s.b.x, s.b.z);
    const ev = s.run((gaff.castTime ?? 0) + 0.1);
    expect(damageTo(ev, s.b)).toBe(gaff.onHit.damage);
    expect(hasStatus(s.b, "slow")).toBe(false);
    expect(s.b.forced).toBeNull();
  });
});

describe("Gaff: the chain (ConeAbility.combo)", () => {
  const chain = (gaff as Extract<typeof gaff, { kind: "cone" }>).combo!;
  /** One swing at (x, z), and the time until the next may start (wind-up, then its cooldown and the moment after). */
  const swing = (s: Scene, x: number, z: number) => {
    s.press(0, "primary", x, z);
    return s.run((gaff.castTime ?? 0) + Math.max(gaff.cooldown, rules.afterCast.basicMelee) + 0.05);
  };
  const stand = (s: Scene) => {
    place(s.a, -6, 4.5);
    place(s.b, -6 + gaff.range - 0.4, 4.5);
  };

  it("the 4th swing in a row hooks: its own damage, a fading slow, and the enemy dragged in to him", () => {
    expect(chain.every).toBe(4);
    const s = scene();
    stand(s);
    const first: SimEvent[] = [];
    for (let i = 0; i < chain.every - 1; i++) {
      stand(s);
      first.push(...swing(s, s.b.x, s.b.z));
    }
    stand(s);
    expect(damageTo(first, s.b)).toBe((chain.every - 1) * gaff.onHit.damage);
    expect(hasStatus(s.b, "slow")).toBe(false);
    expect(s.a.weapon.chain).toBe(chain.every - 1);
    const before = gap(s.a, s.b);
    const hook = swing(s, s.b.x, s.b.z);
    expect(damageTo(hook, s.b)).toBe(chain.onHit.damage);
    expect(statusOf(s.b, "slow")?.fading).toBe(true);
    expect(gap(s.a, s.b)).toBeLessThan(before - 0.5);
    expect(gap(s.a, s.b)).toBeCloseTo(chain.onHit.pull!.stopDistance, 1);
    // And it starts over: the next swing is a plain one.
    expect(s.a.weapon.chain).toBe(0);
    s.run(1.2);
    stand(s);
    expect(damageTo(swing(s, s.b.x, s.b.z), s.b)).toBe(gaff.onHit.damage);
  });

  it("counts a swing that misses: three at the air, and the next one at the enemy hooks", () => {
    const s = scene();
    stand(s);
    for (let i = 0; i < chain.every - 1; i++) swing(s, -12, 4.5);
    expect(damageTo(swing(s, s.b.x, s.b.z), s.b)).toBe(chain.onHit.damage);
  });

  it("waits out a pause shorter than its window: the hook is still ready 2 s after the 3rd swing", () => {
    const s = scene();
    stand(s);
    for (let i = 0; i < chain.every - 1; i++) swing(s, -12, 4.5);
    s.run(chain.window - 0.5);
    expect(s.a.weapon.chain).toBe(chain.every - 1);
    expect(damageTo(swing(s, s.b.x, s.b.z), s.b)).toBe(chain.onHit.damage);
  });

  it("starts over after a pause longer than its window", () => {
    const s = scene();
    stand(s);
    for (let i = 0; i < chain.every - 1; i++) swing(s, -12, 4.5);
    s.run(chain.window + 0.1);
    expect(s.a.weapon.chain).toBe(0);
    expect(damageTo(swing(s, s.b.x, s.b.z), s.b)).toBe(gaff.onHit.damage);
  });
});

describe("Harpoon, rule 1: it drags the enemy to him", () => {
  it("stops them in front of him, hurt once and not slammed", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    s.press(0, "secondary", s.b.x, s.b.z);
    const ev = s.run(1.4);
    expect(damageTo(ev, s.b)).toBe(harpoon.onHit.damage);
    expect(gap(s.a, s.b)).toBeCloseTo(drag.stopDistance, 1);
    expect(s.b.z).toBeCloseTo(4.5, 3);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(harpoon.cooldown - 1.5);
  });

  it("pulls the orb and yanks a crate to his feet, as the hook always did", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 14, -14);
    Object.assign(s.state.orb, { alive: true, x: 1, z: 4.5, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    s.press(0, "secondary", 1, 4.5);
    const ev = s.run(2.5);
    expect(of(ev, "orbShove")).toHaveLength(1);
    expect(s.state.orb.x).toBeLessThan(-3);
    expect(s.state.orb.x).toBeGreaterThan(s.a.x);
  });
});

describe("Anchor (R): thrown along the ground, then cover", () => {
  it("the Anchor is spun, thrown along the ground to the point, and lies there as cover", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 14, -14);
    s.press(0, "companion", 1, 4.5);
    // Spun overhead first: still beside him.
    s.run(post.windup - 0.05);
    expect(s.pet.mode).toBe("roll");
    expect(gap(s.pet, s.a)).toBeLessThan(2);
    const ev = s.run(0.05 + 7 / anchor.commandSpeed + 0.2);
    expect(s.pet.mode).toBe("cover");
    expect(Math.hypot(s.pet.x - 1, s.pet.z - 4.5)).toBeLessThan(0.6);
    expect(damageTo(ev, s.b)).toBe(0);
    // A quarter of the bar (what is left is what the dais gave him meanwhile).
    expect(s.a.energy).toBeLessThan(rules.energy.start - (haul.abilities.companion!.energyCost ?? 0) + 3);
    // ...for its cover time, and then it is gone.
    s.run(COVER_TIME - 0.3);
    expect(s.pet.dead).toBe(false);
    s.run(0.6);
    expect(s.pet.dead).toBe(true);
  });

  it("the first enemy it hits takes its blow, stunned and thrown on, and it lies where it hit", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, -1, 4.5);
    s.press(0, "companion", 3, 4.5);
    const ev = s.run(post.windup + 0.5);
    expect(damageTo(ev, s.b)).toBe(post.onHit.damage);
    expect(stunned(ev, s.b)).toBe(true);
    expect(s.b.x).toBeCloseTo(-1 + post.onHit.knockback!.distance, 0);
    // It stopped at the hit: short of the point it was thrown at.
    expect(s.pet.mode).toBe("cover");
    expect(s.pet.x).toBeLessThan(0);
  });

  it("thrown into a wall, the blow is a slam", () => {
    const s = scene();
    place(s.a, 1, 0);
    place(s.b, WALL_FACE - s.b.radius - 1.5, 0);
    s.press(0, "companion", WALL_FACE - 0.5, 0);
    const ev = s.run(post.windup + 0.6);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBeGreaterThan(post.onHit.damage);
  });

  it("stops at a wall in its way and lies in front of it", () => {
    const s = scene();
    place(s.a, 3, 1.5);
    s.press(0, "companion", 12, 1.5);
    s.run(post.windup + 0.8);
    expect(s.pet.mode).toBe("cover");
    expect(s.pet.x).toBeLessThan(WALL_FACE);
  });

});

describe("Harpoon, rule 2: into his own Anchor, it hooks it, and he rips it out at the cursor", () => {
  /** Haul at (-6, 4.5), the Anchor lying at (ax, az), the harpoon thrown at it; the cursor then held at (cx, cz). */
  const hook = (s: Scene, ax: number, az: number, cx: number, cz: number) => {
    place(s.a, -6, 4.5);
    layAnchor(s, ax, az);
    s.press(0, "secondary", ax, az);
    // The cursor where the Anchor is to fly, held there from the throw on.
    const ev = s.run(harpoon.castTime! + 0.02);
    s.inputs[0]!.aim = { x: cx, z: cz };
    return ev;
  };
  /** Until the harpoon reaches it, the line has held, and the Anchor has flown and come down. */
  const throughFlight = (s: Scene) => s.run(1.2 + fling.latch + 1);

  it("hooks it where it lies: he is not dragged, the enemy behind it is not touched, and the line holds for its latch", () => {
    const s = scene("grakk", true);
    place(s.b, 6, 4.5);
    hook(s, 0, 4.5, 0, 12);
    const ev = s.run(0.5);
    expect(of(ev, "yank").map((e) => e.phase)).toEqual(["start"]);
    expect(s.a.yank?.pet).toBe(s.pet.id);
    expect(s.a.x).toBeLessThan(-5.5);
    expect(damageTo(ev, s.b)).toBe(0);
    // Still lying while the line holds; he can start nothing else and walks slowly.
    expect(s.pet.mode).toBe("cover");
    s.a.cooldowns.e = 0;
    s.press(0, "e", 6, 4.5);
    s.inputs[0]!.move = { x: 0, z: -1 };
    const z0 = s.a.z;
    s.run(0.25);
    expect(s.a.cast).toBeNull();
    expect(z0 - s.a.z).toBeLessThan(rules.movement.speed * 0.25 * fling.latchMoveMultiplier + 0.05);
    s.inputs[0]!.move = { x: 0, z: 0 };
    const rip = s.run(fling.latch);
    expect(of(rip, "yank").map((e) => e.phase)).toEqual(["rip"]);
    expect(of(rip, "companionFling").map((e) => e.path)).toEqual(["line"]);
  });

  it("line (the content's own): flies low from where it lay toward the cursor, and the first enemy takes the blow along its flight", () => {
    expect(fling.path).toBe("line");
    const s = scene("grakk", true);
    place(s.b, 0, 8.5);
    hook(s, 0, 4.5, 0, 14);
    const ev = throughFlight(s);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
    // Shoved on the way it flew (+z), a strong shove.
    expect(s.b.z - 8.5).toBeGreaterThan(fling.onHit.knockback!.distance * 0.8);
    expect(Math.abs(s.b.x)).toBeLessThan(0.3);
    // It ended in him, and lies there as cover for what its cover time had left.
    expect(s.pet.mode).toBe("cover");
    expect(s.pet.z).toBeGreaterThan(6.5);
    expect(s.pet.z).toBeLessThan(8.5);
    expect(s.pet.modeTime).toBeLessThan(COVER_TIME - fling.latch);
  });

  it("line: the enemy shoved into a wall is slammed", () => {
    const s = scene();
    // Only the wall: a crate on the way would be shoved into him first.
    s.state.obstacles = s.state.obstacles.filter((o) => o.kind === "concrete" && o.x === 8 && o.z === 0);
    place(s.b, WALL_FACE - s.b.radius - 2, 0);
    // The Anchor lies left of the enemy, the cursor at the wall beyond him.
    layAnchor(s, s.b.x - 4, 0);
    place(s.a, s.b.x - 4, -5);
    s.press(0, "secondary", s.pet.x, s.pet.z);
    s.run(harpoon.castTime! + 0.02);
    s.inputs[0]!.aim = { x: WALL_FACE + 2, z: 0 };
    const ev = s.run(1.2 + fling.latch + 1);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage + rules.slam.damage);
  });

  it("line: a wall in its way ends it in front of the wall; the orb and a crate are shoved on without stopping it", () => {
    const s = scene();
    place(s.b, 14, -14);
    const crate = buildObstacles([{ kind: "crate", x: 3, z: 1.5, radius: 0.75, hp: 1e6 }], () => s.state.nextId++)[0]!;
    s.state.obstacles = [...s.state.obstacles.filter((o) => o.kind === "concrete" && o.x === 8 && o.z === 0), crate];
    Object.assign(s.state.orb, { alive: true, x: 5, z: 1.5, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    layAnchor(s, 0, 1.5);
    place(s.a, 0, -4);
    s.press(0, "secondary", 0, 1.5);
    s.run(harpoon.castTime! + 0.02);
    s.inputs[0]!.aim = { x: 12, z: 1.5 };
    s.run(1.2 + fling.latch + 0.8);
    expect(Math.hypot(crate.vx, crate.vz) + Math.abs(crate.x - 3)).toBeGreaterThan(0.5);
    expect(crate.hp).toBe(1e6 - fling.onHit.damage);
    expect(s.state.orb.x).toBeGreaterThan(5.5);
    expect(s.pet.mode).toBe("cover");
    expect(s.pet.x).toBeCloseTo(WALL_FACE - s.pet.radius, 0);
  });

  it("lob: over the wall, to the cursor's point, and everyone round where it lands is shoved away from it", () => {
    const s = scene();
    s.state.training.fling = "lob";
    // The enemy beyond the concrete wall, a little past where it will land.
    place(s.b, 10.4, 0);
    layAnchor(s, 5, 0);
    place(s.a, 5, -5);
    s.press(0, "secondary", 5, 0);
    s.run(harpoon.castTime! + 0.02);
    s.inputs[0]!.aim = { x: 9.8, z: 0 };
    const ev = s.run(1.2 + fling.latch + 1);
    expect(of(ev, "companionFling").map((e) => e.path)).toEqual(["lob"]);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
    expect(s.b.x).toBeGreaterThan(10.4 + 2);
    expect(s.pet.x).toBeGreaterThan(8 + wall.halfDepth);
    expect(s.pet.mode).toBe("cover");
  });

  it("lob: no further than its range from where it lay", () => {
    const s = scene("grakk", true);
    s.state.training.fling = "lob";
    place(s.b, 14, -14);
    hook(s, -3, 4.5, 16, 4.5);
    throughFlight(s);
    expect(s.pet.x).toBeCloseTo(-3 + fling.range, 0);
  });

  it("sling: yanked to him, then flung on past him toward the cursor: an enemy beyond him takes it", () => {
    const s = scene("grakk", true);
    s.state.training.fling = "sling";
    place(s.b, 0, 4.5);
    // The Anchor behind him: it comes to him, then goes on along the cursor (+x) from where he stands.
    hook(s, -6, 10.5, 6, 4.5);
    const ev = throughFlight(s);
    expect(of(ev, "companionFling").map((e) => e.path)).toEqual(["sling"]);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
    expect(s.b.x).toBeGreaterThan(fling.onHit.knockback!.distance * 0.8);
    // He was not hit by his own Anchor.
    expect(damageTo(ev, s.a)).toBe(0);
  });

  it("swing: round him on the chain, from where it lay to the cursor's side, and the first enemy on the arc takes it", () => {
    const s = scene("grakk", true);
    s.state.training.fling = "swing";
    // Haul at (-6, 4.5), the Anchor 5 m to his +x; the cursor straight to his +z: a quarter turn.
    const r = 5;
    const a = Math.PI / 4;
    place(s.b, -6 + Math.sin(a) * r, 4.5 + Math.cos(a) * r);
    hook(s, -6 + r, 4.5, -6, 12);
    const ev = throughFlight(s);
    expect(of(ev, "companionFling").map((e) => e.path)).toEqual(["swing"]);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
    // Shoved along the arc (from +x round to +z: toward -x and +z), not away from him.
    expect(s.b.x).toBeLessThan(-6 + Math.sin(a) * r - 1);
    expect(Math.hypot(s.pet.x + 6, s.pet.z - 4.5)).toBeCloseTo(r, 0);
  });

  it("pull (the rule before, on the training range): drags him to the Anchor at once, and nothing flies", () => {
    const s = scene();
    s.state.training.fling = "pull";
    place(s.a, -6, 4.5);
    place(s.b, 4, 4.5);
    layAnchor(s, 0, 4.5);
    s.press(0, "secondary", s.b.x, s.b.z);
    const ev = s.run(1.2);
    expect(of(ev, "yank")).toHaveLength(0);
    expect(gap(s.a, s.pet)).toBeCloseTo(fling.stopDistance, 1);
    expect(damageTo(ev, s.b)).toBe(0);
  });

  it("a stun on him lets go of the line: the Anchor stays where it lay", () => {
    const s = scene("grakk", true);
    place(s.b, 0, 8.5);
    hook(s, 0, 4.5, 0, 14);
    s.run(0.5);
    expect(s.a.yank).not.toBeNull();
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 });
    const ev = s.run(fling.latch + 1);
    expect(of(ev, "yank").map((e) => e.phase)).toEqual(["lost"]);
    expect(of(ev, "companionFling")).toHaveLength(0);
    expect(s.pet.mode).toBe("cover");
    expect(Math.hypot(s.pet.x, s.pet.z - 4.5)).toBeLessThan(0.01);
    expect(damageTo(ev, s.b)).toBe(0);
  });

  it("the training range picks the way by its command; a match plays the content's own", () => {
    const state = createMatch({ testGround: true, seed: 5, mode: "training", players: [{ champion: "haul", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
    expect(state.training.fling).toBeNull();
    trainingCommand(state, { t: "setFling", path: "swing" });
    expect(state.training.fling).toBe("swing");
    trainingCommand(state, { t: "resetArena" });
    expect(state.training.fling).toBe("swing");
    const duel = scene();
    trainingCommand(duel.state, { t: "setFling", path: "lob" });
    expect(duel.state.training.fling).toBeNull();
  });
});

describe("Harpoon, rule 3: an enemy dragged into the Anchor is slammed into it", () => {
  it("standing at his Anchor, the harpoon flies on over it (there is nowhere to drag him), and the catch is slammed into it in front of him", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    // Up against him, between him and the enemy.
    layAnchor(s, -6 + s.a.radius + anchor.radius + 0.1, 4.5);
    s.press(0, "secondary", s.b.x, s.b.z);
    const ev = s.run(1.4);
    expect(of(ev, "companionInteract")).toHaveLength(0);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(stunned(ev, s.b)).toBe(true);
    expect(damageTo(ev, s.b)).toBe(harpoon.onHit.damage + rules.slam.damage);
    expect(s.b.x - s.pet.x).toBeCloseTo(s.b.radius + s.pet.radius, 1);
    expect(s.pet.hp).toBe(anchor.hp - rules.impact.structureDamage);
    // He was not moved.
    expect(s.a.x).toBeCloseTo(-6, 2);
  });

  it("is a field of his pull: the same drag without it passes the Anchor and slams nobody", () => {
    for (const slams of [true, false]) {
      const s = scene("grakk", true);
      place(s.a, -6, 4.5);
      place(s.b, 3, 4.5);
      layAnchor(s, -2, 4.5);
      applyOnHit(ctxOf(s.state), s.b, { damage: 0, pull: { ...drag, slamsIntoCompanion: slams } }, s.a, s.a.x, s.a.z);
      const ev = s.run(0.8);
      expect(of(ev, "slam").length, `slams: ${slams}`).toBe(slams ? 1 : 0);
      expect(stunned(ev, s.b), `slams: ${slams}`).toBe(slams);
    }
  });

  it("only while the Anchor lies: one still in the air is no wall", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 3, 4.5);
    layAnchor(s, -2, 4.5);
    s.pet.mode = "go";
    s.pet.modeTime = 5;
    Object.assign(s.pet, { tx: -2, tz: 12 });
    applyOnHit(ctxOf(s.state), s.b, { damage: 0, pull: drag }, s.a, s.a.x, s.a.z);
    const ev = s.run(0.2);
    expect(of(ev, "slam")).toHaveLength(0);
  });
});

describe("Keelhaul (EX Harpoon): thrown over him", () => {
  it("lands the catch behind him, and he is not moved by it", () => {
    const s = scene();
    place(s.a, -2, 4.5);
    place(s.b, 5, 4.5);
    s.a.face = Math.PI / 2;
    s.press(0, "secondary", s.b.x, s.b.z, true);
    const ev = s.run(1.4);
    expect(of(ev, "abilityFire").map((e) => e.abilityId)).toEqual([keelhaul.id]);
    // Paid for with a quarter of the bar (what is left is what the hit and the dais gave back).
    expect(s.a.energy).toBeLessThan(rules.energy.start - rules.energy.exCost + 10);
    expect(damageTo(ev, s.b)).toBe(keelhaul.onHit.damage);
    expect(s.b.x).toBeCloseTo(-2 - toss.over!, 1);
    expect(s.b.z).toBeCloseTo(4.5, 2);
    expect(s.a.x).toBeCloseTo(-2, 2);
    expect(of(ev, "slam")).toHaveLength(0);
  });

  it("with a wall behind him, the catch is slammed into it", () => {
    const s = scene();
    // His back to the concrete wall at x = 8, off the crate in the middle.
    place(s.a, 5, 1.5);
    place(s.b, -2, 1.5);
    s.press(0, "secondary", s.b.x, s.b.z, true);
    const ev = s.run(1.4);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(stunned(ev, s.b)).toBe(true);
    expect(damageTo(ev, s.b)).toBe(keelhaul.onHit.damage + rules.slam.damage);
    expect(s.b.x).toBeCloseTo(WALL_FACE - s.b.radius, 1);
    expect(s.a.x).toBeCloseTo(5, 2);
  });

  it("with his Anchor behind him, into the Anchor", () => {
    const s = scene("grakk", true);
    place(s.a, -2, 4.5);
    place(s.b, 5, 4.5);
    layAnchor(s, -4, 4.5);
    s.press(0, "secondary", s.b.x, s.b.z, true);
    const ev = s.run(1.4);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(s.pet.hp).toBe(anchor.hp - rules.impact.structureDamage);
    expect(s.b.x - s.pet.x).toBeCloseTo(s.b.radius + s.pet.radius, 1);
  });

  it("a crate is hauled past his side to rest behind him, and so is the orb", () => {
    const s = scene("grakk", true);
    place(s.a, 0, 4.5);
    place(s.b, 14, -14);
    s.a.energy = rules.energy.max;
    Object.assign(s.state.orb, { alive: true, x: 6, z: 4.5, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    s.press(0, "secondary", 6, 4.5, true);
    s.run(3);
    // Past him (he stands at x = 0), not through him: he was not pushed.
    expect(s.state.orb.x).toBeLessThan(-1);
    expect(Math.abs(s.state.orb.z - 4.5)).toBeGreaterThan(s.a.radius);
    expect(s.a.x).toBeCloseTo(0, 2);
    expect(s.a.z).toBeCloseTo(4.5, 2);

    const t = scene("grakk", true);
    place(t.a, 0, 4.5);
    place(t.b, 14, -14);
    t.a.energy = rules.energy.max;
    t.state.obstacles = buildObstacles([{ kind: "crate", x: 6, z: 4.5, radius: 0.75, hp: 1e6 }], () => t.state.nextId++);
    t.press(0, "secondary", 6, 4.5, true);
    t.run(3);
    const crate = t.state.obstacles[0]!;
    expect(crate.x).toBeLessThan(-1);
    expect(Math.abs(crate.z - 4.5)).toBeGreaterThan(t.a.radius);
    expect(t.a.x).toBeCloseTo(0, 2);
    expect(t.a.z).toBeCloseTo(4.5, 2);
  });
});

describe("Belly Slide", () => {
  /** Haul's slide pressed toward (x, z) and its key held down until `let go` is called (ScurryAbility.held). */
  const slideHeld = (s: Scene, x: number, z: number) => {
    s.inputs[0]!.held = ["mobility"];
    s.press(0, "mobility", x, z);
  };
  const letGo = (s: Scene) => {
    s.inputs[0]!.held = [];
  };
  const speed = slide.maxRange / slide.duration;

  it("held, slides on to its longest, wherever the cursor is: the cursor gives only the way", () => {
    expect(slide.held).toBe(true);
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 14, -14);
    // The cursor a step ahead of him: held, he slides the whole way all the same.
    slideHeld(s, -5, 4.5);
    s.run(slide.duration + 0.5);
    expect(s.a.x).toBeCloseTo(-6 + slide.maxRange, 1);
    expect(s.a.z).toBeCloseTo(4.5, 3);
    expect(s.a.scurry).toBeNull();
  });

  it("let go, stops where he is; let go at once, still slides its shortest", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 14, -14);
    // Pressed and let go in the same moment: the shortest slide.
    s.press(0, "mobility", 6, 4.5);
    s.run(slide.duration + 0.5);
    expect(s.a.x).toBeCloseTo(-6 + slide.minRange, 0);
    expect(s.a.x - -6).toBeGreaterThanOrEqual(slide.minRange - 0.05);
    // Held for 0.4 s, then let go: as far as he got in that time, between the shortest and the longest.
    place(s.a, -6, 4.5);
    s.a.cooldowns.mobility = 0;
    s.run(0.5);
    slideHeld(s, 6, 4.5);
    s.run(0.4);
    letGo(s);
    s.run(slide.duration);
    expect(s.a.x - -6).toBeCloseTo(speed * 0.4, 0);
    expect(s.a.x - -6).toBeGreaterThan(slide.minRange + 0.5);
    expect(s.a.x - -6).toBeLessThan(slide.maxRange - 0.5);
  });

  it("slides to its longest, shoving a champion in the way aside", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -4, 4.6);
    slideHeld(s, -6 + slide.maxRange, 4.5);
    const ev = s.run(slide.duration + 0.4);
    expect(s.a.x).toBeCloseTo(-6 + slide.maxRange, 0);
    expect(damageTo(ev, s.b)).toBe(slide.shoves!.onHit.damage);
    // Thrown off the line, to the side it stood on, about the shove's distance.
    expect(s.b.z - 4.5).toBeGreaterThan(slide.shoves!.onHit.knockback!.distance * 0.8);
  });

  it("its shove is a light one: no damage, and a champion shoved into a wall is only stopped there, not slammed", () => {
    expect(slide.shoves!.onHit.knockback!.distance).toBeLessThan(rules.impact.minShove);
    const s = scene();
    s.state.obstacles = s.state.obstacles.filter((o) => o.kind === "concrete" && o.x === 8 && o.z === 0);
    // Sliding along the wall's face, the enemy between him and it.
    const lane = WALL_FACE - 1.6;
    place(s.a, lane, -3);
    place(s.b, lane + 0.5, 0);
    slideHeld(s, lane, -3 + slide.maxRange);
    const ev = s.run(slide.duration + 0.6);
    expect(s.b.x).toBeCloseTo(WALL_FACE - s.b.radius, 1);
    expect(of(ev, "slam")).toEqual([]);
    expect(stunned(ev, s.b)).toBe(false);
    expect(damageTo(ev, s.b)).toBe(0);
  });

  it("shoves the orb and a crate aside and slides on, where they would have stopped him", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 14, -14);
    Object.assign(s.state.orb, { alive: true, x: -4, z: 4.5, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    slideHeld(s, -6 + slide.maxRange, 4.5);
    s.run(slide.duration + 0.4);
    expect(s.a.x).toBeCloseTo(-6 + slide.maxRange, 0);
    expect(Math.abs(s.state.orb.z - 4.5)).toBeGreaterThan(1);
  });

  it("a crate on the way is sent off sideways, and does not stop him", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 14, -14);
    const crate = scene().state.obstacles.find((o) => o.kind === "crate")!;
    Object.assign(crate, { x: -3.5, z: 4.8, vx: 0, vz: 0 });
    s.state.obstacles = [crate];
    slideHeld(s, -6 + slide.maxRange, 4.5);
    s.run(slide.duration + 0.4);
    expect(s.a.x).toBeCloseTo(-6 + slide.maxRange, 0);
    expect(s.state.obstacles[0]!.z).toBeGreaterThan(5.3);
  });
});

describe("Tangle", () => {
  it("grounds: a blink does not start, and the press is refused by name", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, -1, 4.5);
    s.press(0, "e", s.b.x, s.b.z);
    const ev = s.run((tangle.castTime ?? 0) + 0.5);
    expect(damageTo(ev, s.b)).toBe(tangle.onHit.damage);
    expect(hasStatus(s.b, "ground")).toBe(true);
    expect(hasStatus(s.b, "slow")).toBe(true);
    const at = { x: s.b.x, z: s.b.z };
    s.press(1, "mobility", 5, 4.5);
    const after = s.run(0.5);
    expect(of(after, "blink")).toHaveLength(0);
    expect(of(after, "pressDenied").map((e) => e.reason)).toEqual(["blocked"]);
    expect(s.b.x).toBe(at.x);
    // It walks and casts as ever.
    s.press(1, "primary", s.a.x, s.a.z);
    expect(of(s.run(0.6), "abilityFire").some((e) => e.unit === s.b.id)).toBe(true);
    // When the line is off, the blink is back.
    s.run(tangle.onHit.status!.find((st) => st.id === "ground")!.duration);
    expect(hasStatus(s.b, "ground")).toBe(false);
    s.press(1, "mobility", 5, 4.5);
    expect(of(s.run(0.5), "blink")).toHaveLength(1);
  });
});

describe("Blubber", () => {
  it("halves what a hit takes off him, for its time", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, 4.5);
    s.press(0, "q", 0, 0);
    s.run(0.1);
    const guard = blubber.status.find((st) => st.id === "guard")!;
    expect(statusOf(s.a, "guard")?.amount).toBe(guard.amount);
    const hp = s.a.hp;
    hurt(ctxOf(s.state), s.a, 20, s.b);
    expect(hp - s.a.hp).toBeCloseTo(20 * (1 - guard.amount!));
    s.run(guard.duration);
    expect(hasStatus(s.a, "guard")).toBe(false);
    const later = s.a.hp;
    hurt(ctxOf(s.state), s.a, 20, s.b);
    expect(later - s.a.hp).toBeCloseTo(20);
  });

  it("stops no shove and no control", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, -8, 4.5);
    s.press(0, "q", 0, 0);
    s.run(0.1);
    expect(hasStatus(s.a, "guard")).toBe(true);
    expect(movable(s.a)).toBe(true);
    applyOnHit(ctxOf(s.state), s.a, { damage: 0, knockback: { distance: 3, duration: 0.2 }, status: [{ id: "stun", duration: 0.5 }] }, s.b, s.b.x, s.b.z);
    expect(hasStatus(s.a, "stun")).toBe(true);
    s.run(0.3);
    expect(s.a.x).toBeCloseTo(-3, 1);
  });
});

describe("Heave-Ho", () => {
  /** Haul at (x, z) with a full bar grabs the enemy a step in front of him along +x; returns the events up to the catch. */
  function grab(s: Scene, x: number, z: number): SimEvent[] {
    place(s.a, x, z);
    place(s.b, x + 2, z);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", s.b.x, s.b.z);
    return s.run((heave.castTime ?? 0) + 2 * TICK_DT);
  }

  it("catches the nearest enemy champion in the cone: it is held overhead, can do nothing, and goes where he walks", () => {
    const s = scene("pyra");
    const ev = grab(s, -6, 4.5);
    expect(of(ev, "heaveGrab").map((e) => [e.unit, e.target])).toEqual([[s.a.id, s.b.id]]);
    expect(s.a.energy).toBe(0);
    expect(s.a.heave?.target).toBe(s.b.id);
    expect(s.b.forced?.kind).toBe("carry");
    // He walks, slowed; the catch rides with him.
    s.inputs[0]!.move = { x: 0, z: -1 };
    // The catch presses everything it has: nothing starts.
    s.inputs[1]!.press = ["mobility"];
    s.inputs[1]!.aim = { x: 6, z: -6 };
    const during = s.run(0.5);
    expect(of(during, "blink")).toHaveLength(0);
    expect(of(during, "abilityFire").filter((e) => e.unit === s.b.id)).toHaveLength(0);
    expect(s.a.z).toBeLessThan(4.5 - 0.5 * rules.movement.speed * heave.moveMultiplier * 0.8);
    expect(s.a.z).toBeGreaterThan(4.5 - 0.5 * rules.movement.speed * heave.moveMultiplier * 1.05);
    expect(gap(s.a, s.b)).toBeLessThan(0.1);
    // He cannot start anything else meanwhile.
    s.press(0, "primary", 0, 0);
    expect(of(s.run(0.1), "castStart")).toHaveLength(0);
  });

  it("throws it along his aim as it is when the hold ends, for the throw's damage and distance", () => {
    const s = scene("grakk", true);
    grab(s, -6, 4.5);
    // Caught aiming along +x; by the release he aims along -z.
    s.inputs[0]!.aim = { x: -6, z: -10 };
    const ev = s.run(heave.hold + thrown.duration + 0.2);
    const out = of(ev, "heaveThrow");
    expect(out).toHaveLength(1);
    expect(out[0]!.dx).toBeCloseTo(0, 3);
    expect(out[0]!.dz).toBeCloseTo(-1, 3);
    expect(damageTo(ev, s.b)).toBe(heave.onHit.damage);
    expect(s.b.x).toBeCloseTo(-6, 1);
    expect(s.b.z).toBeCloseTo(4.5 - thrown.distance, 1);
    expect(of(ev, "slam")).toHaveLength(0);
    // He stood where he was: the throw did not push him back.
    expect(s.a.x).toBeCloseTo(-6, 2);
    expect(s.a.z).toBeCloseTo(4.5, 2);
    expect(s.a.heave).toBeNull();
  });

  it("into something solid, the throw is a slam like any shove", () => {
    const s = scene();
    // In front of the concrete wall at x = 8, aiming at it.
    grab(s, 3, 1.5);
    s.inputs[0]!.aim = { x: 12, z: 1.5 };
    const ev = s.run(heave.hold + thrown.duration + 0.2);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(stunned(ev, s.b)).toBe(true);
    expect(damageTo(ev, s.b)).toBe(heave.onHit.damage + rules.slam.damage);
    expect(s.b.x).toBeCloseTo(WALL_FACE - s.b.radius, 1);
  });

  it("nothing stops him while he holds it, and nothing takes the catch out of his hands", () => {
    const s = scene("grakk", true);
    grab(s, -6, 4.5);
    expect(hasStatus(s.a, "unstoppable")).toBe(true);
    const ctx = ctxOf(s.state);
    expect(applyStatus(ctx, s.a, { id: "stun", duration: 1 }, { source: s.b })).toBe(false);
    applyOnHit(ctx, s.a, { damage: 0, knockback: { distance: 4, duration: 0.2 } }, s.b, s.a.x - 1, s.a.z);
    expect(s.a.forced).toBeNull();
    // A shove at the catch (its own side's, or anybody's) does not move it either.
    applyOnHit(ctx, s.b, { damage: 0, knockback: { distance: 4, duration: 0.2 } }, null, s.b.x - 1, s.b.z);
    expect(s.b.forced?.kind).toBe("carry");
    const ev = s.run(heave.hold + 0.1);
    expect(of(ev, "heaveThrow")).toHaveLength(1);
    // The immunity ends with the hold.
    expect(hasStatus(s.a, "unstoppable")).toBe(false);
  });

  it("a miss costs the energy and does nothing else", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, -6 + heave.range + 2, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", s.b.x, s.b.z);
    const ev = s.run((heave.castTime ?? 0) + 0.3);
    expect(of(ev, "heaveGrab")).toHaveLength(0);
    expect(s.a.energy).toBe(0);
    expect(s.a.heave).toBeNull();
    expect(hasStatus(s.a, "unstoppable")).toBe(false);
    expect(s.b.forced).toBeNull();
  });

  it("does not catch what cannot be moved: an unstoppable enemy, one in the air", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, -4, 4.5);
    applyStatus(ctxOf(s.state), s.b, { id: "unstoppable", duration: 3 });
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", s.b.x, s.b.z);
    expect(of(s.run((heave.castTime ?? 0) + 0.2), "heaveGrab")).toHaveLength(0);
    expect(s.b.forced).toBeNull();
  });

  it("the catch is let go where it is if he dies holding it, and a dead catch ends the hold", () => {
    const s = scene("grakk", true);
    grab(s, -6, 4.5);
    hurt(ctxOf(s.state), s.a, 1e4, s.b, { exact: true });
    expect(s.a.dead).toBe(true);
    expect(s.b.forced).toBeNull();
    expect(s.a.heave).toBeNull();

    const t = scene("grakk", true);
    grab(t, -6, 4.5);
    hurt(ctxOf(t.state), t.b, 1e4, t.a, { exact: true });
    const ev = t.run(0.2);
    expect(t.a.heave).toBeNull();
    expect(of(ev, "heaveThrow")).toHaveLength(0);
  });

  it("the sweep of the grab bats the orb and a crate in the cone (the shove rule), catch or no catch", () => {
    const s = scene("grakk", true);
    place(s.a, 0, 4.5);
    place(s.b, 14, -14);
    Object.assign(s.state.orb, { alive: true, x: 2.5, z: 4.5, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 3, 4.5);
    const ev = s.run((heave.castTime ?? 0) + 1.5);
    expect(of(ev, "orbShove")).toHaveLength(1);
    expect(s.state.orb.x).toBeGreaterThan(4);
  });
});

describe("Haul's bot", () => {
  it("aims a catch held overhead at the nearest solid thing in the throw's reach", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "haul", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    // Beside the concrete wall at x = 8, with the crates gone: the wall to his right is the nearest thing to throw into.
    state.obstacles = state.obstacles.filter((o) => o.kind !== "crate");
    place(bot, 4, 1.5);
    place(foe, 4, 1.5);
    foe.forced = { vx: 0, vz: 0, time: 1, total: 1, kind: "carry", source: bot.id, slamStun: 0, slamDamage: 0, through: bot.id };
    bot.heave = { slot: "ultimate", target: foe.id, time: 0.4 };
    const input = botInput(ctxOf(state), bot);
    expect(input.press).toEqual([]);
    expect(input.aim.x - bot.x).toBeGreaterThan(thrown.distance * 0.9);
    expect(Math.abs(input.aim.z - bot.z)).toBeLessThan(thrown.distance * 0.45);
  });

  it("starts the grab with a full bar and the enemy well inside its reach", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "haul", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, -6, 4.5);
    place(foe, -4, 4.5);
    bot.energy = rules.energy.max;
    // Its other buttons spent: the grab is what is asked of it, not whether it gets round to it between them (each
    // ability is followed by a moment in which no other starts: rules.afterCast).
    for (const slot of ["secondary", "mobility", "q", "e", "companion"] as const) bot.cooldowns[slot] = 60;
    const ev: SimEvent[] = [];
    for (let i = 0; i < Math.round(2 / TICK_DT); i++) ev.push(...step(state, inputs));
    expect(of(ev, "castStart").some((e) => e.unit === bot.id && e.abilityId === heave.id)).toBe(true);
  });

  /**
   * Haul's bot against a human `foe` who stands still, `gap` meters apart on the clear line z = 4.5; returns the events
   * of `seconds`, or up to the first one `until` picks.
   */
  function botAgainst(foe: string, gap: number, seconds: number, seed = 3, until?: (e: SimEvent) => boolean, energy: number = rules.energy.start): { ev: SimEvent[]; bot: ChampionUnit; foe: ChampionUnit; state: MatchState } {
    const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: "haul", controller: "bot" }, { champion: foe, controller: "human" }] });
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    const bot = championOfTeam(state, 0);
    const other = championOfTeam(state, 1);
    place(bot, -6, 4.5);
    place(other, -6 + gap, 4.5);
    bot.energy = energy;
    const ev: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      ev.push(...step(state, inputs));
      if (until && ev.some(until)) break;
    }
    return { ev, bot, foe: other, state };
  }

  it("throws the line that grounds before the harpoon at an enemy whose blink is ready", () => {
    for (const seed of [1, 2, 3]) {
      // (With an empty bar: no Anchor to reel them into, which it would do first.)
      const { ev, bot } = botAgainst("pyra", 6, 4, seed, undefined, 0);
      const casts = of(ev, "castStart").filter((e) => e.unit === bot.id && (e.abilityId === tangle.id || e.abilityId === harpoon.id || e.abilityId === keelhaul.id));
      expect(casts[0]?.abilityId, `seed ${seed}`).toBe(tangle.id);
    }
  });

  it("standing at its anchor with the enemy beyond it, reels them into it", () => {
    const state = createMatch({ testGround: true, seed: 2, mode: "duel", players: [{ champion: "haul", controller: "bot" }, { champion: "pyra", controller: "human" }] });
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, -6, 4.5);
    place(foe, 1, 4.5);
    Object.assign(companionOf(state, bot)!, { dead: false, respawn: 0, mode: "cover", modeTime: COVER_TIME, x: -6 + bot.radius + anchor.radius + 0.05, z: 4.5, hp: anchor.hp });
    // A tick's choice, many times over from the same spot (the bot would walk on otherwise).
    const ctx = ctxOf(state);
    let pressed = false;
    for (let i = 0; i < 60 && !pressed; i++) pressed = botInput(ctx, bot).press.includes("secondary");
    expect(pressed).toBe(true);
  });

  it("hooks its anchor lying as cover with the enemy in reach of it, holds the harpoon on it through the wind-up, and rips it out at them", () => {
    const state = createMatch({ testGround: true, seed: 2, mode: "duel", players: [{ champion: "haul", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    state.obstacles = [];
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, -6, 4.5);
    place(foe, 4, 4.5);
    Object.assign(companionOf(state, bot)!, { dead: false, respawn: 0, mode: "cover", modeTime: COVER_TIME, x: -1, z: 4.5, tx: -1, tz: 4.5, hp: anchor.hp });
    bot.energy = 0;
    // Its other buttons spent: the hook is what is asked of it.
    for (const slot of ["primary", "mobility", "q", "e", "companion"] as const) bot.cooldowns[slot] = 60;
    const ev: SimEvent[] = [];
    for (let i = 0; i < Math.round(4 / TICK_DT) && !of(ev, "companionFling").length; i++) ev.push(...step(state, inputs));
    expect(of(ev, "yank").filter((e) => e.unit === bot.id).map((e) => e.phase)).toEqual(["start", "rip"]);
    // Ripped out at the enemy (who stands still): it flies into them.
    const after: SimEvent[] = [];
    for (let i = 0; i < Math.round(1 / TICK_DT); i++) after.push(...step(state, inputs));
    expect(of(after, "damage").some((e) => e.target === foe.id && e.amount === fling.onHit.damage)).toBe(true);
  });

  it("throws its anchor at the enemy, a ranged kit or not", () => {
    for (const foe of ["pyra", "grakk"] as const) {
      let thrown = false;
      for (const seed of [1, 2, 3, 4]) {
        // Up to the tick it is thrown in: where both stand then is what the throw was aimed by.
        const { ev, bot, foe: other } = botAgainst(foe, 7, 6, seed, (e) => e.t === "companionCommand");
        const cmd = of(ev, "companionCommand")[0];
        if (!cmd) continue;
        thrown = true;
        // Where it was sent, measured from the bot along the way to the enemy.
        const along = (cmd.x - bot.x) * (other.x - bot.x) + (cmd.z - bot.z) * (other.z - bot.z);
        expect(Math.sign(along), `${foe}, seed ${seed}`).toBe(1);
      }
      expect(thrown, foe).toBe(true);
    }
  });

  it("plays the kit: the gaff, the harpoon and its EX, the line, the slide, the guard and the anchor all get used over a few matches", () => {
    const used = new Set<string>();
    for (const [seed, foe] of [[1, "cairn"], [2, "pyra"], [3, "grakk"]] as const) {
      const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: "haul", controller: "bot" }, { champion: foe, controller: "bot" }] });
      const me = championOfTeam(state, 0);
      for (let t = 0; t < 120 / TICK_DT && state.phase !== "matchEnd"; t++) {
        for (const e of step(state, [null, null])) if (e.t === "abilityFire" && e.unit === me.id) used.add(e.abilityId);
      }
    }
    for (const a of [gaff, harpoon, keelhaul, tangle, blubber, haul.abilities.companion!, slide]) expect(used.has(a.id), a.id).toBe(true);
    // Whole bot matches: past the default 5 s on a loaded CI runner.
  }, 30_000);
});
