// What a shoved body gets from what it runs into (docs/MECHANICS.md "Knockback and the slam", ADR 0029): a slam against what is hard, a bump
// against what is soft (wood), a bounce off a bumper. What each obstacle is is OBSTACLES, what that makes of a shove
// BODY_IMPACT; the rules are rules.slam and rules.bump.
import { describe, expect, it } from "vitest";
import { BODY_IMPACT, OBSTACLES, quill, rules, tally, type ObstacleKind } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, createRng, emptyInput, shoveOutcome, step, type ChampionUnit, type MatchState, type Obstacle, type SimEvent } from "./index.ts";
import { pressStrike, setDownImpact, shoveImpact } from "./impact.ts";
import { wallBehind } from "./bot.ts";
import { applyOnHit, knock, shoveDistance, shoveProgress } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { addBarbs, addStacks, barbStacks, currentSlow, statusOf } from "./status.ts";

interface Scene {
  state: MatchState;
  ctx: Ctx;
  a: ChampionUnit;
  b: ChampionUnit;
  run(seconds: number): SimEvent[];
}

/** `champ` (team 0) against a Grakk (team 1) on the classic arena, past the countdown, neither doing anything. */
function scene(champ = "grakk"): Scene {
  const state = createMatch({
    testGround: true,
    seed: 5,
    mode: "duel",
    arena: "classic",
    players: [
      { champion: champ, controller: "human" },
      { champion: "grakk", controller: "human" },
    ],
  });
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  const inputs = [emptyInput(), emptyInput()];
  const s: Scene = {
    state,
    ctx: { state, events: [], rng: createRng(1), dt: TICK_DT },
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) out.push(...step(state, inputs));
      return out;
    },
  };
  s.run(rules.countdown + TICK_DT);
  expect(state.phase).toBe("fight");
  return s;
}

describe("repeat wall slams", () => {
  const wall = { nx: -1, nz: 0, depth: 0, solid: { what: "wall" }, body: "hard", spiked: false } as const;

  it("ends another throw without a second slam, damage, stun, or spending the new quills", () => {
    const { ctx, state, a, b } = scene("quill");
    knock(ctx, b, 1, 0, 4, 0.25, a);
    shoveImpact(ctx, b, wall);
    expect(statusOf(b, "stun")?.time).toBeCloseTo(0.7);
    addBarbs(ctx, b, 2, a);
    pressStrike(ctx, b, wall);
    expect(setDownImpact(ctx, b, wall, a)).toBeNull();
    const ticks = Math.round(rules.slam.repeatDelay / TICK_DT);
    state.tick += ticks - 1;
    knock(ctx, b, 1, 0, 4, 0.25, a);
    shoveImpact(ctx, b, wall);
    expect(b.forced).toBeNull();
    expect(b.hp).toBe(b.maxHp - rules.slam.damage);
    expect(barbStacks(b, a.id)).toBe(2);
    expect(statusOf(b, "stun")?.time).toBeCloseTo(0.7);
    expect(ctx.events.filter(e => e.t === "slam")).toHaveLength(1);
    state.tick++;
    knock(ctx, b, 1, 0, 4, 0.25, a);
    shoveImpact(ctx, b, wall);
    expect(barbStacks(b, a.id)).toBe(0);
    expect(ctx.events.filter(e => e.t === "slam")).toHaveLength(2);
  });

  it("shares the window across hard surfaces only and keeps each target independent", () => {
    const { ctx, a, b } = scene();
    pressStrike(ctx, b, wall);
    expect(setDownImpact(ctx, a, wall, b)).toBe("slam");
    pressStrike(ctx, a, wall);
    expect(setDownImpact(ctx, b, wall, a)).toBeNull();
    expect(setDownImpact(ctx, b, { ...wall, body: "soft" }, a)).toBe("bump");
    expect(ctx.events.filter(e => e.t === "slam").map(e => e.unit)).toEqual([b.id, a.id]);
  });
});

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};

const of = <T extends SimEvent["t"]>(ev: SimEvent[], t: T) => ev.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

/** The wooden barrier in front of team 0's spawn: long side along x, at (0, 6.5). */
const barrier = (s: Scene): Obstacle => s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
const concrete = (s: Scene): Obstacle => s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;

describe("what a body is shoved into", () => {
  it("is decided by what it is made of: stone and concrete slam, wood bumps, a bumper bounces", () => {
    const impact = (kind: ObstacleKind) => BODY_IMPACT[OBSTACLES[kind].body];
    expect(impact("concrete")).toBe("slam");
    expect(impact("stone")).toBe("slam");
    expect(impact("spikes")).toBe("slam");
    expect(impact("wall")).toBe("slam");
    expect(impact("furrow")).toBe("slam");
    expect(impact("wood")).toBe("bump");
    expect(impact("crate")).toBe("bump");
    expect(impact("bumper")).toBe("bounce");
  });

  it("wood: the body stops against it, takes the bump's damage and a fading slow, and is not stunned", () => {
    const s = scene();
    const wood = barrier(s);
    place(s.a, 0, 0);
    place(s.b, wood.x, wood.z - 1.5);
    knock(s.ctx, s.b, 0, 1, 3, 0.2, s.a);
    const ev = s.run(0.25);
    expect(of(ev, "bump")).toEqual([expect.objectContaining({ unit: s.b.id, into: { kind: "obstacle", id: wood.id } })]);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(s.b.forced).toBeNull();
    // Stopped against the barrier's face, not past it.
    expect(s.b.z).toBeCloseTo(wood.z - wood.halfDepth - s.b.radius, 1);
    expect(statusOf(s.b, "stun")).toBeUndefined();
    expect(s.b.hp).toBe(s.b.maxHp - rules.bump.damage);
    // The slow is the rule's, and it fades: weaker a moment later, gone when its time is up.
    const spec = rules.bump.status.find((x) => x.id === "slow")!;
    expect(spec.fading).toBe(true);
    expect(statusOf(s.b, "slow")?.total).toBeCloseTo(spec.duration);
    const early = currentSlow(s.b);
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThanOrEqual(spec.amount!);
    s.run(spec.duration / 2);
    expect(currentSlow(s.b)).toBeLessThan(early);
    s.run(spec.duration);
    expect(currentSlow(s.b)).toBe(0);
    // The barrier takes the body's blow, as it does from a slam.
    expect(wood.hp).toBe(wood.maxHp - rules.impact.structureDamage);
  });

  it("concrete: the same shove is a slam, the stun and the damage of rules.slam", () => {
    const s = scene();
    const wall = concrete(s);
    place(s.a, wall.x - 6, 0);
    place(s.b, wall.x - 2, 0);
    knock(s.ctx, s.b, 1, 0, 3, 0.2, s.a);
    const ev = s.run(0.25);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(of(ev, "bump")).toHaveLength(0);
    expect(statusOf(s.b, "stun")?.total).toBeCloseTo(rules.slam.stun);
    expect(s.b.hp).toBe(s.b.maxHp - rules.slam.damage);
  });

  it("a crate: a bump, and the crate is sent off the way the body was going, credited to the shover", () => {
    const s = scene();
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.x === 4 && o.z === 0)!;
    place(s.a, 4, -6);
    place(s.b, 4, -2.2);
    knock(s.ctx, s.b, 0, 1, 3, 0.2, s.a);
    const ev = s.run(0.25);
    expect(of(ev, "bump").map((e) => e.into)).toEqual([{ kind: "obstacle", id: crate.id }]);
    expect(statusOf(s.b, "stun")).toBeUndefined();
    expect(crate.z).toBeGreaterThan(0);
    expect(crate.pusher).toBe(s.a.id);
    expect(crate.hp).toBe(crate.maxHp - rules.impact.structureDamage);
  });

  it("an ability's own slam numbers are for a slam only, but a bump drives Hystrix's quills in: their damage and their stun", () => {
    const s = scene("quill");
    const wood = barrier(s);
    const barbs = quill.barbs!;
    place(s.a, wood.x, wood.z - 6);
    place(s.b, wood.x, wood.z - 1.5);
    addBarbs(s.ctx, s.b, 3, s.a);
    expect(barbStacks(s.b, s.a.id)).toBe(3);
    // The Long Quill's nail, driven into wood: its own longer stun is a slam's, not a bump's.
    const longQuill = quill.abilities.secondary!;
    const pin = longQuill.kind === "projectile" ? longQuill.onHit.pin! : null;
    expect(pin?.stun).toBeGreaterThan(rules.slam.stun);
    applyOnHit(s.ctx, s.b, { damage: 0, pin: pin! }, s.a, wood.x, wood.z - 6);
    const ev = s.run(TICK_DT * 15);
    expect(of(ev, "bump")).toEqual([expect.objectContaining({ unit: s.b.id, stacks: 3 })]);
    expect(of(ev, "slam")).toHaveLength(0);
    // Spent, and every quill counted: the stun is the quills' alone, the damage the bump's and theirs.
    expect(barbStacks(s.b, s.a.id)).toBe(0);
    expect(of(ev, "status").filter((e) => e.unit === s.b.id && e.status === "stun").map((e) => e.duration)).toEqual([expect.closeTo(3 * barbs.slamStun, 6)]);
    expect(s.b.hp).toBe(s.b.maxHp - rules.bump.damage - 3 * barbs.slamDamage);
    expect(currentSlow(s.b)).toBeGreaterThan(0);
  });

  it("a bump with no quills in the body is the bump's alone, Hystrix's or not", () => {
    const s = scene("quill");
    const wood = barrier(s);
    place(s.a, wood.x, wood.z - 6);
    place(s.b, wood.x, wood.z - 1.5);
    knock(s.ctx, s.b, 0, 1, 3, 0.2, s.a);
    const ev = s.run(0.25);
    expect(of(ev, "bump")).toEqual([expect.objectContaining({ stacks: 0 })]);
    expect(statusOf(s.b, "stun")).toBeUndefined();
    expect(s.b.hp).toBe(s.b.maxHp - rules.bump.damage);
  });

  it("the forecast bots go by says a bump, not a slam, and is what happens", () => {
    const s = scene();
    const wood = barrier(s);
    place(s.b, wood.x, wood.z - 1.5);
    const out = shoveOutcome(s.state, s.b, 0, 1, 3);
    expect(out.impact).toBe("bump");
    expect(out.slam).toBe(false);
    // Nothing hard behind the body: a bot does not count wood as a wall to shove into.
    expect(wallBehind(s.state, { x: wood.x, z: wood.z - 4 }, s.b, 3)).toBe(false);
    const wall = concrete(s);
    place(s.b, wall.x - 2, 0);
    expect(wallBehind(s.state, { x: wall.x - 5, z: 0 }, s.b, 3)).toBe(true);
    expect(shoveOutcome(s.state, s.b, 1, 0, 3).impact).toBe("slam");

    place(s.b, wood.x, wood.z - 1.5);
    knock(s.ctx, s.b, 0, 1, 3, 0.2, s.a);
    s.run(0.25);
    expect(s.b.x).toBeCloseTo(out.x, 1);
    expect(s.b.z).toBeCloseTo(out.z, 1);
  });
});

describe("only a strong shove makes an impact (rules.impact.minShove)", () => {
  const WEAK = rules.impact.minShove - 0.25;

  it("a weak shove into concrete is only stopped: no slam, no stun, no damage", () => {
    const s = scene();
    const wall = concrete(s);
    place(s.a, wall.x - 6, 0);
    place(s.b, wall.x - 1.5, 0);
    knock(s.ctx, s.b, 1, 0, WEAK, 0.2, s.a);
    expect(s.b.forced?.weak).toBe(true);
    const ev = s.run(0.25);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(of(ev, "bump")).toHaveLength(0);
    expect(s.b.forced).toBeNull();
    expect(statusOf(s.b, "stun")).toBeUndefined();
    expect(s.b.hp).toBe(s.b.maxHp);
    // Against its face, not through it.
    expect(s.b.x).toBeCloseTo(wall.x - wall.halfDepth - s.b.radius, 1);
  });

  it("a weak shove into wood is only stopped: no bump, the barrier takes nothing, a crate is not sent off", () => {
    const s = scene();
    const wood = barrier(s);
    place(s.a, 0, 0);
    place(s.b, wood.x, wood.z - 1.5);
    knock(s.ctx, s.b, 0, 1, WEAK, 0.2, s.a);
    const ev = s.run(0.25);
    expect(of(ev, "bump")).toHaveLength(0);
    expect(currentSlow(s.b)).toBe(0);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(wood.hp).toBe(wood.maxHp);

    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.x === 4 && o.z === 0)!;
    place(s.b, 4, -2.2);
    knock(s.ctx, s.b, 0, 1, WEAK, 0.2, s.a);
    s.run(0.25);
    expect(crate.z).toBe(0);
    expect(crate.hp).toBe(crate.maxHp);
  });

  it("the line is the shove's own distance and its body's light: at it, a slam; light that falls short of it changes nothing", () => {
    const s = scene("lune");
    const wall = concrete(s);
    place(s.a, wall.x - 6, 0);
    place(s.b, wall.x - 1.5, 0);
    knock(s.ctx, s.b, 1, 0, rules.impact.minShove, 0.2, s.a);
    expect(s.b.forced?.weak).toBeUndefined();
    expect(of(s.run(0.25), "slam").map((e) => e.unit)).toEqual([s.b.id]);

    // Light adds its meters (rules.displacement) and counts toward the line: a 1 m shove on three stacks (2.5 m) is
    // strong and slams, on two (2 m) it is weak and only stopped, however close the wall.
    const per = rules.displacement.lightPerStack;
    for (const [stacks, slams] of [[2, 0], [3, 1]] as const) {
      const t = scene("lune");
      const far = concrete(t);
      place(t.a, far.x - 8, 0);
      place(t.b, far.x - 1.2, 0);
      addStacks(t.ctx, t.b, "light", stacks, 5, 4, t.a);
      knock(t.ctx, t.b, 1, 0, 1, 0.2, t.a);
      expect(Math.hypot(t.b.forced!.vx, t.b.forced!.vz) * t.b.forced!.total, `${stacks}`).toBeCloseTo(1 + stacks * per, 3);
      expect(t.b.forced!.weak, `${stacks}`).toBe(slams ? undefined : true);
      const ev = t.run(0.25);
      expect(of(ev, "slam"), `${stacks}`).toHaveLength(slams);
      if (!slams) expect(t.b.x).toBeCloseTo(far.x - far.halfDepth - t.b.radius, 1);
    }
  });

  it("what carries a body is always strong: a charge that catches its enemy a step from the wall still slams it", () => {
    const s = scene();
    const wall = concrete(s);
    place(s.a, wall.x - 6, 0);
    place(s.b, wall.x - 1.5, 0);
    knock(s.ctx, s.b, 1, 0, 1.5, 0.2, s.a, 0, 0, true);
    expect(of(s.run(0.25), "slam").map((e) => e.unit)).toEqual([s.b.id]);
  });

  it("the forecast says so too: a weak shove ends at the wall with no impact, and a bot counts no wall behind", () => {
    const s = scene();
    const wall = concrete(s);
    place(s.b, wall.x - 1.5, 0);
    const out = shoveOutcome(s.state, s.b, 1, 0, WEAK);
    expect(out.impact).toBeNull();
    expect(out.slam).toBe(false);
    expect(out.x).toBeCloseTo(wall.x - wall.halfDepth - s.b.radius, 1);
    expect(wallBehind(s.state, { x: wall.x - 5, z: 0 }, s.b, WEAK)).toBe(false);
    expect(wallBehind(s.state, { x: wall.x - 5, z: 0 }, s.b, rules.impact.minShove)).toBe(true);
    // The light already on the body counts, in the forecast and for a bot: a 1 m shove on three stacks slams.
    addStacks(s.ctx, s.b, "light", 3, 5, 4, s.a);
    expect(shoveOutcome(s.state, s.b, 1, 0, 1).slam).toBe(true);
    expect(wallBehind(s.state, { x: wall.x - 5, z: 0 }, s.b, 1)).toBe(true);
  });

  it("Tala's Fanfire throws hardest at the muzzle: there it slams, at the end of its reach it only nudges", () => {
    const ex = tally.abilities.primary?.ex;
    const kb = ex?.kind === "projectile" ? ex.onHit.knockback : undefined;
    if (!kb?.falloff) throw new Error("Fanfire is a shove that fades with distance");
    expect(shoveDistance(kb, kb.falloff.from)).toBeGreaterThanOrEqual(rules.impact.minShove);
    expect(shoveDistance(kb, kb.falloff.to)).toBeLessThan(rules.impact.minShove);
    for (const [at, slams] of [[kb.falloff.from, 1], [kb.falloff.to, 0]] as const) {
      const s = scene();
      const wall = concrete(s);
      place(s.a, wall.x - 6, 0);
      place(s.b, wall.x - 1.2, 0);
      knock(s.ctx, s.b, 1, 0, shoveDistance(kb, at), kb.duration, s.a);
      expect(of(s.run(0.3), "slam"), `from ${at} m`).toHaveLength(slams);
    }
  });
});

describe("the pace of a shove (rules.shove)", () => {
  it("covers its whole distance in its duration, most of it early, and pulls keep one pace", () => {
    const s = scene();
    s.state.obstacles = [];
    place(s.b, 0, 0);
    place(s.a, -8, 0);
    knock(s.ctx, s.b, 1, 0, 3, 0.3, s.a);
    s.run(0.15);
    // Half the time, shoveProgress(0.5) of the distance: four fifths at the rule's 2.5, far past a steady half.
    expect(s.b.x).toBeCloseTo(3 * shoveProgress(0.5), 2);
    expect(s.b.x).toBeGreaterThan(3 * 0.75);
    s.run(0.2);
    expect(s.b.forced).toBeNull();
    expect(s.b.x).toBeCloseTo(3, 6);
  });

  it("leaves a charge's carry at the charge's pace: the body stays in front of the charger, not shot ahead", () => {
    const s = scene();
    s.state.obstacles = [];
    place(s.b, 0, 0);
    place(s.a, -8, 0);
    knock(s.ctx, s.b, 1, 0, 6, 0.3, s.a, 0, 0, true);
    s.run(0.15);
    expect(s.b.x).toBeCloseTo(3, 1);
    s.run(0.2);
    expect(s.b.x).toBeCloseTo(6, 6);
  });

  it("is a curve from 0 to 1 that only goes forward, for any launch the rule allows", () => {
    for (const launch of [1, rules.shove.launch, 3]) {
      expect(shoveProgress(0, launch)).toBe(0);
      expect(shoveProgress(1, launch)).toBeCloseTo(1, 12);
      let last = 0;
      for (let i = 1; i <= 100; i++) {
        const y = shoveProgress(i / 100, launch);
        expect(y).toBeGreaterThanOrEqual(last - 1e-12);
        last = y;
      }
    }
  });
});
