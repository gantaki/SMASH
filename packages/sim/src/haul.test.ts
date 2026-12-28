// Rosmar, the walrus harpooner (docs/champions/rosmar.md). Three rules: the Harpoon drags the enemy to him; the Harpoon into his
// own Anchor hooks it, and he swings it round him; an enemy dragged into the Anchor is slammed into it. Then the EX that throws the
// catch over him, the line that grounds, the guard that stops no shove, and the grab that carries and throws.
import { describe, expect, it } from "vitest";
import { anchor, arena, haul, lab, testGround, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, buildObstacles, flightLength, flightPoint, planFlight, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, step, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { applyOnHit, hurt, movable } from "./combat.ts";
import { applyStatus, statusOf } from "./status.ts";

interface Scene {
  state: MatchState;
  /** Rosmar (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** Rosmar (slot 0) against `foe`; both human and standing still. `bare`: nothing stands on the floor. */
const QUARTER = rules.energy.commandCost;

function scene(foe = "grakk", bare = false): Scene {
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "haul", controller: "human" }, { champion: foe, controller: "human" }] });
  const inputs = [emptyInput(), emptyInput()];
  const a = championOfTeam(state, 0);
  // A quarter of the bar in every hand: these tests are about the kit, not the opening (a round starts empty).
  for (const u of state.units) if (u.kind === "champion") u.energy = QUARTER;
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
  throw new Error("Rosmar's kit changed shape: these tests are written for a cone, a hook and its EX, a scurry that shoves, a buff, a shot, a grab and an anchor thrown along the ground");
}
const drag = harpoon.onHit.pull!;
const toss = keelhaul.onHit.knockback!;
const thrown = heave.onHit.knockback!;
const through = harpoon.throughCompanion!;
if (through.kind !== "fling" || toss.over === undefined) throw new Error("The Harpoon swings his Anchor round him, and Keelhaul throws over him");
const fling = through;
const exThrough = keelhaul.throughCompanion;
if (exThrough?.kind !== "fling" || exThrough.sweep < 360 || fling.sweep > 180) throw new Error("The Harpoon swings the Anchor a half circle at most, Keelhaul a full one");
const exFling = exThrough;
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

  it("its hit names the Harpoon in the damage event (a voice line is chosen by it)", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    s.press(0, "secondary", s.b.x, s.b.z);
    const hits = s.run(1.4).filter((e) => e.t === "damage" && e.target === s.b.id);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ abilityId: harpoon.id, source: s.a.id });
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
    expect(s.a.energy).toBeLessThan(QUARTER - (haul.abilities.companion!.energyCost ?? 0) + 3);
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
    // It stopped at the hit: short of the point it was thrown at, and lies there as cover (a swing can follow: rule 2).
    expect(s.pet.mode).toBe("cover");
    expect(s.pet.x).toBeLessThan(0);
    expect(of(ev, "companionLeave")).toHaveLength(0);
  });

  it("thrown into a wall, the blow is a slam", () => {
    const s = scene();
    // The wall stays; the crate on the way goes, so that the slam is the Anchor's own blow.
    s.state.obstacles = s.state.obstacles.filter((o) => o.kind !== "crate");
    place(s.a, 1, 0);
    place(s.b, WALL_FACE - s.b.radius - 1.5, 0);
    s.press(0, "companion", WALL_FACE - 0.5, 0);
    const ev = s.run(post.windup + 0.6);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBeGreaterThan(post.onHit.damage);
  });

  it("throws a crate in its way aside, off its line, and goes on through it", () => {
    const s = scene();
    place(s.b, -10, -10);
    // The test ground's crate at (4, 0), on the throw's line, a little left of it.
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.x === 4 && o.z === 0)!;
    crate.z = 0.2;
    place(s.a, 0, 0);
    s.press(0, "companion", 7, 0);
    s.run(post.windup + 0.8);
    // Past where the crate stood, nowhere near stopped at it.
    expect(s.pet.mode).toBe("cover");
    expect(s.pet.x).toBeGreaterThan(5.5);
    // Sent off to its own side of the line, not on ahead of the Anchor; credited to Rosmar.
    expect(crate.z).toBeGreaterThan(1.5);
    expect(crate.x).toBeLessThan(5);
    expect(crate.pusher).toBe(s.a.id);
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

describe("Harpoon, rule 2: into his own Anchor, it hooks it, and he swings it round him to the cursor", () => {
  /** Rosmar at (-6, 4.5), the Anchor lying at (ax, az), the harpoon (or Keelhaul) thrown at it; the cursor then held at (cx, cz). */
  const hook = (s: Scene, ax: number, az: number, cx: number, cz: number, ex = false) => {
    place(s.a, -6, 4.5);
    layAnchor(s, ax, az);
    if (ex) s.a.energy = rules.energy.max;
    s.press(0, "secondary", ax, az, ex);
    const ev = s.run(harpoon.castTime! + 0.02);
    // The cursor where it is to swing, held there from the throw on.
    s.inputs[0]!.aim = { x: cx, z: cz };
    // On until the line takes it (or the harpoon could have flown its whole way): the latch is counted from there.
    for (let i = 0; i < Math.round((harpoon.range / harpoon.speed + 0.1) / TICK_DT) && !s.a.yank; i++) ev.push(...s.run(TICK_DT));
    return ev;
  };
  /** Until the swing is over (at most 5 s), and what it shoved has landed. */
  const throughSwing = (s: Scene) => {
    const out: SimEvent[] = [];
    let swung = false;
    for (let i = 0; i < Math.round(5 / TICK_DT); i++) {
      out.push(...s.run(TICK_DT));
      swung ||= s.pet.mode === "fling";
      if (swung && s.pet.mode !== "fling") break;
    }
    out.push(...s.run(0.6));
    return out;
  };
  /** Up to the tick the swing starts in. */
  const toSwing = (s: Scene) => {
    for (let i = 0; i < Math.round(3 / TICK_DT) && s.pet.mode !== "fling"; i++) s.run(TICK_DT);
    expect(s.pet.mode).toBe("fling");
  };
  /** Where on a circle of radius r round Rosmar's (-6, 4.5) the angle a is (0 = +z, π/2 = +x). */
  const on = (a: number, r: number) => ({ x: -6 + Math.sin(a) * r, z: 4.5 + Math.cos(a) * r });

  it("hooks it where it lies: he is not dragged, the enemy behind it is not touched, and the line holds for its latch", () => {
    const s = scene("grakk", true);
    place(s.b, 6, 4.5);
    const w = Math.round(fling.latch / 4 / TICK_DT) * TICK_DT;
    const ev = [...hook(s, 0, 4.5, 0, 12), ...s.run(w)];
    expect(of(ev, "yank").map((e) => e.phase)).toEqual(["start"]);
    expect(s.a.yank?.pet).toBe(s.pet.id);
    expect(s.a.x).toBeLessThan(-5.5);
    expect(damageTo(ev, s.b)).toBe(0);
    // Still lying while the line holds, its cover time running on; he can start nothing else and walks slowly.
    expect(s.pet.mode).toBe("cover");
    const left = s.pet.modeTime;
    s.a.cooldowns.e = 0;
    s.press(0, "e", 6, 4.5);
    s.inputs[0]!.move = { x: 0, z: -1 };
    const z0 = s.a.z;
    s.run(w);
    expect(s.a.cast).toBeNull();
    expect(s.pet.modeTime).toBeCloseTo(left - w, 5);
    expect(z0 - s.a.z).toBeLessThan(rules.movement.speed * w * fling.latchMoveMultiplier + 0.05);
    s.inputs[0]!.move = { x: 0, z: 0 };
    const rip = s.run(fling.latch);
    expect(of(rip, "yank").map((e) => e.phase)).toEqual(["rip"]);
    expect(of(rip, "companionFling").map((e) => e.full)).toEqual([false]);
  });

  it("only while it lies as cover: through one still being thrown (R's wind-up), the harpoon flies on to the enemy behind it", () => {
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 4, 4.5);
    layAnchor(s, -1, 4.5);
    Object.assign(s.pet, { mode: "roll", modeTime: 5, rollX: 0, rollZ: 1, travel: 5 });
    s.press(0, "secondary", 4, 4.5);
    const ev = s.run(1.2);
    expect(of(ev, "yank")).toHaveLength(0);
    expect(of(ev, "companionInteract")).toHaveLength(0);
    expect(damageTo(ev, s.b)).toBe(harpoon.onHit.damage);
  });

  it("cannot run out of its cover time on the line: hooked with a moment left, it is still swung, and gone only once the swing is over", () => {
    const s = scene("grakk", true);
    const far = on(0, 5);
    place(s.b, far.x, far.z);
    hook(s, -1, 4.5, -6, 12);
    s.run(fling.latch / 4);
    expect(s.a.yank).not.toBeNull();
    s.pet.modeTime = 0.05;
    s.run(fling.latch * 0.75 - 0.03);
    expect(s.pet.dead).toBe(false);
    toSwing(s);
    const early = s.run(0.15);
    expect(s.pet.dead).toBe(false);
    expect(s.pet.mode).toBe("fling");
    const ev = [...early, ...throughSwing(s)];
    // Its blow lands all the same, at the end of the arc; then, its time out, it is gone.
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
    expect(s.pet.dead).toBe(true);
    expect(of(ev, "companionLeave").map((e) => e.unit)).toEqual([s.pet.id]);
  });

  it("with time left, it lies where the swing ended as cover for what its time has left", () => {
    const s = scene("grakk", true);
    place(s.b, 14, -14);
    hook(s, -1, 4.5, -6, 12);
    s.run(fling.latch / 4);
    const left = s.pet.modeTime;
    toSwing(s);
    const swing = s.pet.flight!.duration;
    throughSwing(s);
    expect(s.pet.mode).toBe("cover");
    expect(s.pet.dead).toBe(false);
    expect(Math.abs(s.pet.x + 6)).toBeLessThan(0.6);
    expect(s.pet.z).toBeGreaterThan(4.5 + 4);
    // What it had when hooked, less the latch, the swing and the half second after it.
    expect(s.pet.modeTime).toBeCloseTo(left - fling.latch - swing - 0.6, 0);
    expect(s.a.yank).toBeNull();
    // ...and it runs out there like any cover.
    s.run(s.pet.modeTime + 0.1);
    expect(s.pet.dead).toBe(true);
  });

  it("a shove set on it while it swings is not played out after: it lies where the swing ended", () => {
    const s = scene("grakk", true);
    place(s.b, 14, -14);
    hook(s, -1, 4.5, -6, 12);
    toSwing(s);
    // Whatever moves a body, set on it mid-swing (nothing takes hold of it there).
    place(s.b, 0, -10);
    applyOnHit(ctxOf(s.state), s.b, { damage: 0, knockback: toss }, s.a, s.b.x - 1, s.b.z);
    expect(s.b.forced).not.toBeNull();
    s.pet.forced = { ...s.b.forced! };
    s.b.forced = null;
    for (let i = 0; i < Math.round(3 / TICK_DT) && s.pet.mode === "fling"; i++) s.run(TICK_DT);
    expect(s.pet.mode).toBe("cover");
    const at = { x: s.pet.x, z: s.pet.z };
    s.run(0.5);
    expect(s.pet.forced).toBeNull();
    expect(gap(s.pet, at)).toBeLessThan(0.05);
  });

  it("nothing hurts it on the line: not while it is held, nor while it swings", () => {
    const s = scene("grakk", true);
    place(s.b, 14, -14);
    hook(s, -1, 4.5, -6, -3, true);
    s.run(fling.latch / 4);
    expect(s.a.yank).not.toBeNull();
    const hp = s.pet.hp;
    expect(hurt(ctxOf(s.state), s.pet, 1000, s.b)).toBe(false);
    expect(s.pet.hp).toBe(hp);
    toSwing(s);
    expect(hurt(ctxOf(s.state), s.pet, 1000, s.b)).toBe(false);
    expect(s.pet.dead).toBe(false);
    throughSwing(s);
    // Lying again, it can be broken as before.
    expect(s.pet.mode).toBe("cover");
    expect(hurt(ctxOf(s.state), s.pet, 1000, s.b)).toBe(true);
    expect(s.pet.dead).toBe(true);
  });

  it("swings round him the short way to the cursor's side, its blow on an enemy on the arc", () => {
    const s = scene("grakk", true);
    // The Anchor 5 m to his +x, the cursor straight to his -z: a quarter turn through +x/-z.
    const r = 5;
    const mid = on((Math.PI * 3) / 4, r);
    place(s.b, mid.x, mid.z);
    hook(s, -1, 4.5, -6, -3);
    const ev = throughSwing(s);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
    // Shoved along the arc (from +x round toward -z: toward -x and -z), not away from him.
    expect(s.b.x).toBeLessThan(mid.x - 1);
    expect(s.b.z).toBeLessThan(mid.z - 2);
    // It went on past them to the cursor's side (straight to his -z), and lies there.
    expect(s.pet.mode).toBe("cover");
    expect(Math.abs(s.pet.x + 6)).toBeLessThan(0.6);
    expect(s.pet.z).toBeLessThan(4.5 - 4);
    expect(s.a.yank).toBeNull();
  });

  it("goes no further than the cursor's side: an enemy past it, the other way round, is not touched", () => {
    const s = scene("grakk", true);
    const far = on(-Math.PI / 2, 5);
    place(s.b, far.x, far.z);
    hook(s, -1, 4.5, -6, 12);
    const ev = throughSwing(s);
    expect(damageTo(ev, s.b)).toBe(0);
    // It ended at the cursor's side: straight to his +z.
    expect(Math.abs(s.pet.x + 6)).toBeLessThan(0.6);
    expect(s.pet.z).toBeGreaterThan(4.5 + 4);
  });

  it("strikes every enemy on its way, each once, and goes on round", () => {
    const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: ["haul", "grakk", "pyra", "cairn"].map((champion) => ({ champion, controller: "human" as const })) });
    const inputs = state.units.filter((u) => u.kind === "champion").map(() => emptyInput());
    const run = (seconds: number) => {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        for (const input of inputs) input.press = [];
      }
      return out;
    };
    run(rules.countdown + 0.1);
    state.obstacles = [];
    const a = championOfTeam(state, 0);
    const pet = companionOf(state, a)!;
    const foes = state.units.filter((u): u is ChampionUnit => u.kind === "champion" && u.team !== a.team);
    const mates = state.units.filter((u): u is ChampionUnit => u.kind === "champion" && u.team === a.team && u !== a);
    expect(foes).toHaveLength(2);
    place(a, -6, 4.5);
    for (const m of mates) place(m, -6, -12);
    // Two enemies on the quarter from +x round to -z, the first a third of the way, the second two thirds.
    foes.forEach((f, i) => place(f, ...(Object.values(on(Math.PI / 2 + (Math.PI / 6) * (i + 1), 5)) as [number, number])));
    Object.assign(pet, { dead: false, respawn: 0, mode: "cover", modeTime: COVER_TIME, x: -1, z: 4.5, tx: -1, tz: 4.5, hp: anchor.hp });
    const me = inputs[state.units.filter((u) => u.kind === "champion").indexOf(a)]!;
    me.press = ["secondary"];
    me.aim = { x: -1, z: 4.5 };
    run(harpoon.castTime! + 0.02);
    me.aim = { x: -6, z: -3 };
    const ev = run(harpoon.castTime! + fling.latch + 1.5);
    for (const f of foes) expect(damageTo(ev, f), f.champion).toBe(fling.onHit.damage);
    expect(of(ev, "companionAttack").map((e) => e.target).sort()).toEqual(foes.map((f) => f.id).sort());
    expect(pet.mode).toBe("cover");
    expect(pet.z).toBeLessThan(4.5 - 4);
  });

  it("Keelhaul swings it a full circle, the cursor's side picking the way round: the enemy behind him takes it", () => {
    const s = scene("grakk", true);
    // Behind him from the Anchor; the cursor a quarter to his +z, so it goes round through +z first.
    const back = on(-Math.PI / 2, 5);
    place(s.b, back.x, back.z);
    hook(s, -1, 4.5, -6, 12, true);
    const ev = throughSwing(s);
    expect(of(ev, "companionFling").map((e) => e.full)).toEqual([true]);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
    // Round through +z: going toward -x at the top, then -z at his back.
    expect(s.b.z).toBeLessThan(back.z);
  });

  it("the arc bends toward the cursor's distance, read at the end of the latch: freely in toward him, hardly out", () => {
    const owner = { x: 0, z: 0, face: 0 };
    const pet = { x: 6, z: 0, radius: anchor.radius };
    const end = (aim: { x: number; z: number }, ex = false) => {
      const f = planFlight(owner, pet, fling, "secondary", ex, aim);
      const p = flightPoint(f, 1);
      return { f, r: Math.hypot(p.x, p.z) };
    };
    expect(end({ x: 0, z: 6 }).r).toBeCloseTo(6, 5);
    expect(end({ x: 0, z: 4.5 }).r).toBeCloseTo(4.5, 5);
    expect(end({ x: 0, z: 1 }).r).toBeCloseTo(6 - fling.bendIn, 5);
    expect(end({ x: 0, z: 6.3 }).r).toBeCloseTo(6.3, 5);
    expect(end({ x: 0, z: 12 }).r).toBeCloseTo(6 + fling.bendOut, 5);
    // Never in onto him: from close by it holds its least.
    const near = planFlight(owner, { x: 2, z: 0, radius: anchor.radius }, fling, "secondary", false, { x: 0, z: 0.3 });
    expect(Math.hypot(flightPoint(near, 1).x, flightPoint(near, 1).z)).toBeCloseTo(fling.stopDistance + anchor.radius, 5);
    // A full circle reaches the cursor's distance at the cursor's side, then holds it the rest of the way.
    const full = planFlight(owner, pet, exFling, "secondary", true, { x: 0, z: 4 });
    expect(full.a1 - full.a0).toBeCloseTo(-2 * Math.PI, 5);
    // The bend is over this share of its time in (it goes at one pace: its bending spiral's share of its length, which
    // is all but the round at r1 after it).
    const rest = Math.abs(full.a1 - full.a0) * (1 - full.bendAt) * full.r1;
    const at = flightPoint(full, (flightLength(full) - rest) / flightLength(full));
    expect(Math.hypot(at.x, at.z)).toBeCloseTo(4, 5);
    expect(at.x).toBeCloseTo(0, 5);
    expect(flightLength(full) / fling.speed).toBeCloseTo(full.duration, 5);
  });

  it("goes at one pace along its whole way, the bend included: a short turn with a long bend, a full circle that bends at once, a bend with no turn, a bend that turns far", () => {
    const owner = { x: 0, z: 0, face: 0 };
    const pet = { x: 6, z: 0, radius: anchor.radius };
    const cases = [
      planFlight(owner, pet, fling, "secondary", false, { x: Math.sin(Math.PI / 2 - 0.17) * 3.5, z: Math.cos(Math.PI / 2 - 0.17) * 3.5 }),
      planFlight(owner, pet, fling, "secondary", false, { x: Math.sin(Math.PI / 2 - 0.03) * 3.5, z: Math.cos(Math.PI / 2 - 0.03) * 3.5 }),
      planFlight(owner, pet, exFling, "secondary", true, { x: Math.sin(Math.PI / 2 - 0.03) * 3.5, z: Math.cos(Math.PI / 2 - 0.03) * 3.5 }),
      // The cursor on the very line from him through it, nearer: no turn to bend over (a full circle, and none at all).
      planFlight(owner, pet, exFling, "secondary", true, { x: 3.5, z: 0 }),
      planFlight(owner, pet, fling, "secondary", false, { x: 3.5, z: 0 }),
      // A quarter round that bends all the way in as it goes: its radius changes the pace an angle is gone at.
      planFlight(owner, pet, fling, "secondary", false, { x: 0, z: 3.5 }),
    ];
    for (const f of cases) {
      const n = 400;
      let walked = 0;
      let most = 0;
      for (let i = 1; i <= n; i++) {
        const p = flightPoint(f, (i - 1) / n);
        const q = flightPoint(f, i / n);
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        walked += d;
        most = Math.max(most, d);
      }
      // As long as it says it is, and never faster than its pace in any stretch of it.
      expect(walked).toBeCloseTo(flightLength(f), 1);
      expect(most).toBeLessThan((flightLength(f) / n) * 1.05);
      expect(f.duration).toBeCloseTo(flightLength(f) / fling.speed, 5);
    }
    // All bend and no turn: straight in, and its last blow is struck straight in too, not round.
    const straight = cases[4]!;
    for (const t of [0.5, 0.99, 1]) {
      const p = flightPoint(straight, t);
      expect(p.dx).toBeCloseTo(-1, 5);
      expect(p.dz).toBeCloseTo(0, 5);
    }
  });

  it("hooked out of the swing's reach (the harpoon flies further), it is brought in over the bend, never jumped", () => {
    const s = scene("grakk", true);
    place(s.b, 14, -14);
    hook(s, 4.4, 4.5, -6, 12);
    toSwing(s);
    let last = { x: s.pet.x, z: s.pet.z };
    // Its first tick of swinging was the one it started in: from where it lay.
    expect(gap(last, { x: 4.4, z: 4.5 })).toBeLessThan(fling.speed * TICK_DT * 1.25);
    let most = 0;
    while (s.pet.mode === "fling") {
      s.run(TICK_DT);
      most = Math.max(most, gap(s.pet, last));
      last = { x: s.pet.x, z: s.pet.z };
    }
    expect(most).toBeLessThan(fling.speed * TICK_DT * 1.25);
    expect(Math.hypot(s.pet.x + 6, s.pet.z - 4.5)).toBeLessThanOrEqual(fling.range + 0.01);
  });

  it("an enemy inside the circle it lay on, at the cursor, is reached by the bend", () => {
    const s = scene("grakk", true);
    // The Anchor 6 m out; the enemy 4 m out at the cursor: a plain circle would pass behind them.
    const at = on(0, 4);
    place(s.b, at.x, at.z);
    hook(s, 0, 4.5, at.x, at.z);
    const ev = throughSwing(s);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
  });

  it("while it swings he is busy and slow, and it goes round him where he walks", () => {
    const s = scene("grakk", true);
    place(s.b, 14, -14);
    hook(s, -1, 4.5, -6, -3, true);
    toSwing(s);
    expect(s.a.yank?.spin).toBe(true);
    s.a.cooldowns.e = 0;
    s.press(0, "e", 6, 4.5);
    s.inputs[0]!.move = { x: 0, z: 1 };
    const z0 = s.a.z;
    s.run(0.3);
    expect(s.a.cast).toBeNull();
    expect(s.a.z - z0).toBeGreaterThan(0.1);
    expect(s.a.z - z0).toBeLessThan(rules.movement.speed * 0.3 * fling.latchMoveMultiplier + 0.05);
    expect(s.pet.flight?.px).toBeCloseTo(s.a.x, 5);
    expect(s.pet.flight?.pz).toBeCloseTo(s.a.z, 5);
    s.inputs[0]!.move = { x: 0, z: 0 };
  });

  it("the enemy shoved into a wall is slammed", () => {
    const s = scene();
    s.state.obstacles = s.state.obstacles.filter((o) => o.kind === "concrete" && o.x === 8 && o.z === 0);
    // Rosmar at (2, 0) with the Anchor 4 m to his -z; the cursor to his +x: it comes round at the enemy, who has the wall at their back.
    place(s.a, 2, 0);
    layAnchor(s, 2, -4);
    place(s.b, 2 + Math.sin(Math.PI * 0.75) * 4, Math.cos(Math.PI * 0.75) * 4);
    s.press(0, "secondary", 2, -4);
    s.run(harpoon.castTime! + 0.02);
    s.inputs[0]!.aim = { x: 6, z: 0 };
    const ev = throughSwing(s);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage + rules.slam.damage);
  });

  it("a wall in its way ends it against the wall, short of the cursor, and it lies there", () => {
    const s = scene();
    s.state.obstacles = s.state.obstacles.filter((o) => o.kind === "concrete" && o.x === 8 && o.z === 0);
    place(s.b, 14, -14);
    // Rosmar at (5, 0), the Anchor 4 m to his +z, the cursor round past +x: the arc runs into the wall's face.
    place(s.a, 5, 0);
    layAnchor(s, 5, 4);
    s.press(0, "secondary", 5, 4);
    s.run(harpoon.castTime! + 0.02);
    s.inputs[0]!.aim = { x: 6, z: -4 };
    let most = -Infinity;
    let swung = false;
    for (let i = 0; i < Math.round(4 / TICK_DT) && !(swung && s.pet.mode !== "fling"); i++) {
      s.run(TICK_DT);
      swung ||= s.pet.mode === "fling";
      most = Math.max(most, s.pet.x);
    }
    // It lies against the wall, well short of the cursor's side.
    expect(s.pet.mode).toBe("cover");
    expect(most).toBeLessThan(WALL_FACE);
    expect(s.pet.z).toBeGreaterThan(0);
  });

  it("a crate and the orb on the arc are struck and sent on, and do not stop it", () => {
    const s = scene("grakk", true);
    const at = on((Math.PI * 3) / 4, 5);
    const orb = on(Math.PI * 0.6, 5);
    Object.assign(s.state.orb, { alive: true, x: orb.x, z: orb.z, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    const crate = buildObstacles([{ kind: "crate", x: at.x, z: at.z, radius: 0.75, hp: 1e6 }], () => s.state.nextId++)[0]!;
    s.state.obstacles = [crate];
    const far = on(Math.PI * 0.98, 5);
    place(s.b, far.x, far.z);
    hook(s, -1, 4.5, -6, -3);
    const ev = throughSwing(s);
    expect(crate.hp).toBe(1e6 - fling.onHit.damage);
    expect(Math.hypot(crate.vx, crate.vz) + Math.hypot(crate.x - at.x, crate.z - at.z)).toBeGreaterThan(0.5);
    expect(Math.hypot(s.state.orb.x - orb.x, s.state.orb.z - orb.z)).toBeGreaterThan(0.5);
    expect(damageTo(ev, s.b)).toBe(fling.onHit.damage);
  });

  /** What takes the swing out of his hands: a stun, a silence, a shove (each from the enemy). */
  const controls: Record<string, (s: Scene) => void> = {
    stun: (s) => applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 }, { source: s.b }),
    silence: (s) => applyStatus(ctxOf(s.state), s.a, { id: "silence", duration: 0.5 }, { source: s.b }),
    knockback: (s) => void applyOnHit(ctxOf(s.state), s.a, { damage: 0, knockback: { distance: 3, duration: 0.2 } }, s.b, s.a.x, s.a.z + 1),
  };

  for (const [name, control] of Object.entries(controls)) {
    it(`a ${name} on him during the latch lets go of the line: nothing is swung, and the Anchor stays where it lay`, () => {
      const s = scene("grakk", true);
      const at = on(0, 6);
      place(s.b, at.x, at.z);
      hook(s, 0, 4.5, at.x, at.z);
      s.run(fling.latch / 4);
      expect(s.a.yank?.spin).toBe(false);
      control(s);
      const ev = s.run(fling.latch + 1);
      expect(of(ev, "yank").map((e) => e.phase)).toEqual(["lost"]);
      expect(of(ev, "companionFling")).toHaveLength(0);
      expect(s.a.yank).toBeNull();
      expect(s.pet.mode).toBe("cover");
      expect(Math.hypot(s.pet.x, s.pet.z - 4.5)).toBeLessThan(0.01);
      expect(damageTo(ev, s.b)).toBe(0);
    });

    it(`a ${name} on him while it swings breaks the swing off: it stops where it is and lies there, and the enemy further on is not struck`, () => {
      const s = scene("grakk", true);
      const later = on(Math.PI * 0.9, 5);
      place(s.b, later.x, later.z);
      hook(s, -1, 4.5, -6, -3);
      toSwing(s);
      expect(s.a.yank?.spin).toBe(true);
      const where = { x: s.pet.x, z: s.pet.z };
      control(s);
      const ev = s.run(1);
      expect(of(ev, "yank").map((e) => e.phase)).toEqual(["lost"]);
      expect(s.a.yank).toBeNull();
      expect(s.pet.mode).toBe("cover");
      expect(gap(s.pet, where)).toBeLessThan(fling.speed * TICK_DT * 2);
      expect(damageTo(ev, s.b)).toBe(0);
      expect(of(ev, "companionAttack")).toHaveLength(0);
    });
  }

  describe("with portals (the lab's)", () => {
    const portal = lab.portals[0]!;
    /** Rosmar 5 m below the portal's first ring, his Anchor lying 5 m to his +x, hooked. */
    const labHook = () => {
      const state = createMatch({ testGround: true, seed: 3, mode: "training", lab: true, players: [{ champion: "haul", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
      const inputs = [emptyInput(), emptyInput()];
      const run = (seconds: number) => {
        const out: SimEvent[] = [];
        for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
          out.push(...step(state, inputs));
          inputs[0]!.press = [];
        }
        return out;
      };
      run(rules.countdown + 0.1);
      const a = championOfTeam(state, 0);
      const pet = companionOf(state, a)!;
      const dummy = championOfTeam(state, 1);
      place(dummy, 14, -14);
      state.obstacles = [];
      place(a, portal.a.x, portal.a.z - 5);
      Object.assign(pet, { dead: false, respawn: 0, mode: "cover", modeTime: COVER_TIME, x: a.x + 5, z: a.z, tx: a.x + 5, tz: a.z, hp: anchor.hp });
      inputs[0]!.press = ["secondary"];
      inputs[0]!.aim = { x: pet.x, z: pet.z };
      run(harpoon.castTime! + 0.25);
      expect(a.yank?.pet).toBe(pet.id);
      return { state, inputs, run, a, pet };
    };

    it("its swing passes over a portal's ring: it is not taken through", () => {
      const { inputs, run, a, pet } = labHook();
      // Round through +z (where the ring is), on toward -x.
      const end = -Math.PI / 2 + 0.2;
      inputs[0]!.aim = { x: a.x + Math.sin(end) * 5, z: a.z + Math.cos(end) * 5 };
      const ev = run(fling.latch + 1);
      expect(of(ev, "companionFling")).toHaveLength(1);
      expect(of(ev, "portal").filter((e) => e.unit === pet.id)).toHaveLength(0);
      expect(pet.mode).toBe("cover");
      expect(pet.x).toBeLessThan(a.x - 4);
    });

    it("taken through a portal while the line holds, he lets go of it: the Anchor stays where it lay", () => {
      const { run, a, pet } = labHook();
      place(a, portal.a.x, portal.a.z);
      const ev = run(fling.latch + 0.5);
      expect(of(ev, "portal").filter((e) => e.unit === a.id)).toHaveLength(1);
      expect(of(ev, "yank").map((e) => e.phase)).toEqual(["lost"]);
      expect(of(ev, "companionFling")).toHaveLength(0);
      expect(pet.mode).toBe("cover");
    });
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
    // His own throw into it costs it nothing.
    expect(s.pet.hp).toBe(anchor.hp);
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
    expect(s.a.energy).toBeLessThan(QUARTER - rules.energy.exCost + 14);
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
    // His own throw into it costs it nothing.
    expect(s.pet.hp).toBe(anchor.hp);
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
  /** Rosmar's slide pressed toward (x, z) and its key held down until `let go` is called (ScurryAbility.held). */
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

  it("aimed at his Anchor lying in reach, slides all the way to it and ends against it, key held or not", () => {
    const to = slide.toCompanion!;
    const s = scene("grakk", true);
    place(s.a, -6, 4.5);
    place(s.b, 14, -14);
    layAnchor(s, -6 + to.reach - 1, 4.5);
    // Pressed and let go at once, the cursor a metre off the Anchor.
    s.press(0, "mobility", s.pet.x - 1, 5);
    s.run((to.reach - 1) / speed + 0.4);
    expect(s.a.scurry).toBeNull();
    expect(gap(s.a, s.pet)).toBeCloseTo(s.a.radius + s.pet.radius, 0);
    expect(s.a.z).toBeCloseTo(4.5, 1);
  });

  it("an Anchor beyond reach, or the cursor off it, is the plain slide", () => {
    const to = slide.toCompanion!;
    for (const [ax, aimX] of [[-6 + to.reach + 1.5, -6 + to.reach + 1.5], [-6 + 8, -6 + 8 - to.snap - 1.5]] as const) {
      const s = scene("grakk", true);
      place(s.a, -6, 4.5);
      place(s.b, 14, -14);
      layAnchor(s, ax, 4.5);
      s.press(0, "mobility", aimX, 4.5);
      s.run(slide.duration + 0.5);
      // Pressed and let go: the shortest slide.
      expect(s.a.x, `Anchor at ${ax}, cursor at ${aimX}`).toBeCloseTo(-6 + slide.minRange, 0);
    }
  });

  it("at the Anchor he is set for rule 3: the next Harpoon flies on over it and slams its catch into it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    layAnchor(s, 2, 4.5);
    place(s.b, 9, 4.5);
    s.press(0, "mobility", 2, 4.5);
    s.run(0.9);
    expect(gap(s.a, s.pet)).toBeLessThan(s.a.radius + s.pet.radius + 0.2);
    s.press(0, "secondary", s.b.x, s.b.z);
    const ev = s.run(1.4);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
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
  /** Rosmar at (x, z) with a full bar grabs the enemy a step in front of him along +x; returns the events up to the catch. */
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

describe("Rosmar's bot", () => {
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
   * Rosmar's bot against a human `foe` who stands still, `gap` meters apart on the clear line z = 4.5; returns the events
   * of `seconds`, or up to the first one `until` picks.
   */
  function botAgainst(foe: string, gap: number, seconds: number, seed = 3, until?: (e: SimEvent) => boolean, energy: number = QUARTER): { ev: SimEvent[]; bot: ChampionUnit; foe: ChampionUnit; state: MatchState } {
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

  it("hooks its anchor lying as cover with the enemy in reach of its swing, holds the harpoon on it through the wind-up, and swings it at them", () => {
    const state = createMatch({ testGround: true, seed: 2, mode: "duel", players: [{ champion: "haul", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    state.obstacles = [];
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, -6, 4.5);
    // The enemy a quarter round from the anchor, as far from the bot as it is: on the circle it would be swung on.
    place(foe, -6, 9.5);
    Object.assign(companionOf(state, bot)!, { dead: false, respawn: 0, mode: "cover", modeTime: COVER_TIME, x: -1, z: 4.5, tx: -1, tz: 4.5, hp: anchor.hp });
    bot.energy = 0;
    // Its other buttons spent: the hook is what is asked of it.
    for (const slot of ["primary", "mobility", "q", "e", "companion"] as const) bot.cooldowns[slot] = 60;
    const ev: SimEvent[] = [];
    for (let i = 0; i < Math.round(4 / TICK_DT) && !of(ev, "companionFling").length; i++) ev.push(...step(state, inputs));
    expect(of(ev, "yank").filter((e) => e.unit === bot.id).map((e) => e.phase)).toEqual(["start", "rip"]);
    // Swung round at the enemy (who stands still): it comes round into them.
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
