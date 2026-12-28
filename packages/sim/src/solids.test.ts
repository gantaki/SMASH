// What is solid, asked in one way (solids.ts), and what a body gets from it (impact.ts): an obstacle, a unit lying as
// cover and the arena wall answer the same question with what they are made of (Body), and a shove, its forecast and
// a body set down all go by that answer.
import { describe, expect, it } from "vitest";
import { ARENA_WALL, OBSTACLES, anchor, arena, hoglet, kimchiJar, rules } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, contactAt, coverTraits, createMatch, createRng, emptyInput, liesAsCover, shoveOutcome, step, type ChampionUnit, type CompanionUnit, type Contact, type MatchState, type SimEvent } from "./index.ts";
import { wallBehind } from "./bot.ts";
import { knock } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { setDownImpact, shoveImpact } from "./impact.ts";
import { currentSlow, statusOf } from "./status.ts";

interface Scene {
  state: MatchState;
  ctx: Ctx;
  a: ChampionUnit;
  b: ChampionUnit;
  pet: CompanionUnit;
  run(seconds: number): SimEvent[];
}

/** `champ` (team 0) against a Grakk (team 1) on the classic arena, past the countdown, neither doing anything. */
function scene(champ = "haul"): Scene {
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
  const a = championOfTeam(state, 0);
  const s: Scene = {
    state,
    ctx: { state, events: [], rng: createRng(1), dt: TICK_DT },
    a,
    b: championOfTeam(state, 1),
    pet: companionOf(state, a)!,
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

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};

/** Puts team 0's companion down at (x, z), lying as cover, as if its command had left it there. */
const lay = (s: Scene, x: number, z: number, hp: number) => Object.assign(s.pet, { dead: false, respawn: 0, mode: "cover", modeTime: 6, x, z, tx: x, tz: z, hp, maxHp: hp });

const of = <T extends SimEvent["t"]>(ev: SimEvent[], t: T) => ev.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

describe("what is solid (solids.ts)", () => {
  it("an obstacle answers with its row of OBSTACLES, the arena wall with ARENA_WALL", () => {
    const s = scene();
    const wood = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    const onWood = contactAt(s.state, wood.x, wood.z - wood.halfDepth - 0.5, 0.7)!;
    expect(onWood.solid).toEqual({ what: "obstacle", obstacle: wood });
    expect(onWood.body).toBe(OBSTACLES.wood.body);
    const concrete = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    expect(contactAt(s.state, concrete.x - concrete.halfDepth - 0.5, 0, 0.7)!.body).toBe("hard");
    const atWall = contactAt(s.state, 0, arena.radius - 0.2, 0.7)!;
    expect(atWall.solid).toEqual({ what: "wall" });
    expect(atWall.body).toBe(ARENA_WALL.body);
    expect(atWall.spiked).toBe(false);
    expect(contactAt(s.state, 0, 0, 0.7)).toBeNull();
  });

  it("what a kit left lying is solid only while it lies, and is what its own `cover` says: the Anchor is hard", () => {
    const s = scene();
    expect(anchor.cover).toEqual({ body: "hard" });
    expect(liesAsCover(s.pet)).toBe(false);
    expect(contactAt(s.state, 0.5, 0, 0.7)).toBeNull();
    lay(s, 0, 0, anchor.hp);
    expect(liesAsCover(s.pet)).toBe(true);
    expect(coverTraits(s.state, s.pet)).toBe(anchor.cover);
    const c = contactAt(s.state, 0.5, 0, 0.7)!;
    expect(c.solid).toEqual({ what: "unit", unit: s.pet });
    expect(c.body).toBe("hard");
    expect(c.nx).toBeCloseTo(1);
    expect(c.depth).toBeCloseTo(anchor.radius + 0.7 - 0.5);
    // Not to itself: a unit lying as cover is not in its own way.
    expect(contactAt(s.state, 0.5, 0, 0.7, { skipUnitId: s.pet.id })).toBeNull();
    // Still in the air (thrown, not lying yet), it is no wall.
    s.pet.mode = "roll";
    expect(contactAt(s.state, 0.5, 0, 0.7)).toBeNull();
  });

  it("a spiked companion says so in its `cover`, as a spiked wall does in its row", () => {
    const s = scene("quill");
    lay(s, 0, 0, hoglet.hp);
    expect(contactAt(s.state, 0.5, 0, 0.7)).toMatchObject({ body: "hard", spiked: true });
    expect(OBSTACLES.spikes).toMatchObject({ body: "hard", spiked: true });
  });

  it("of two things touched at once: the one the body is deepest in when it was thrown, the hardest when it was set down", () => {
    const s = scene();
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.x === 4 && o.z === 0)!;
    // The Anchor beside the crate, and a body touching both: a little way into the Anchor, well into the crate.
    lay(s, crate.x - crate.radius - anchor.radius, 0, anchor.hp);
    const x = crate.x - 0.6;
    const z = 0.9;
    const deepest = contactAt(s.state, x, z, 0.7)!;
    const hardest = contactAt(s.state, x, z, 0.7, { pick: "hardest" })!;
    expect(deepest.solid).toEqual({ what: "obstacle", obstacle: crate });
    expect(deepest.body).toBe("soft");
    expect(hardest.solid).toEqual({ what: "unit", unit: s.pet });
    expect(hardest.depth).toBeLessThan(deepest.depth);
  });

  it("a query can leave out what a slide throws aside", () => {
    const s = scene();
    const wood = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.x === 4 && o.z === 0)!;
    expect(contactAt(s.state, crate.x, crate.z, 0.7, { skipMovable: true })).toBeNull();
    expect(contactAt(s.state, wood.x, wood.z, 0.7, { skipMovable: true })).not.toBeNull();
  });
});

describe("what a body gets from what it meets (impact.ts)", () => {
  it("a shove into the Anchor while it lies is a slam, and says what it was thrown into; the Anchor takes nothing from its own side's throw", () => {
    const s = scene();
    lay(s, 0, 3, anchor.hp);
    place(s.a, 0, -4);
    place(s.b, 0, 0.5);
    knock(s.ctx, s.b, 0, 1, 3, 0.2, s.a);
    const ev = s.run(0.25);
    expect(of(ev, "slam")).toEqual([expect.objectContaining({ unit: s.b.id, into: { kind: "unit", id: s.pet.id } })]);
    expect(of(ev, "bump")).toHaveLength(0);
    expect(statusOf(s.b, "stun")?.total).toBeCloseTo(rules.slam.stun);
    expect(s.b.hp).toBe(s.b.maxHp - rules.slam.damage);
    expect(s.pet.hp).toBe(anchor.hp);
    // Stopped against it, not past it.
    expect(s.b.z).toBeCloseTo(3 - anchor.radius - s.b.radius, 1);
  });

  it("a throw of the other side's into the Anchor wears it down", () => {
    const s = scene();
    lay(s, 0, 3, anchor.hp);
    place(s.b, 0, -4);
    place(s.a, 0, 0.5);
    knock(s.ctx, s.a, 0, 1, 3, 0.2, s.b);
    expect(of(s.run(0.25), "slam")).toEqual([expect.objectContaining({ unit: s.a.id, into: { kind: "unit", id: s.pet.id } })]);
    expect(s.pet.hp).toBe(anchor.hp - rules.impact.structureDamage);
  });

  it("the same shove while the Anchor is not lying passes it, and the arena wall behind is what it slams into", () => {
    const s = scene();
    lay(s, 0, arena.radius - 4, anchor.hp);
    s.pet.mode = "roll";
    // Held where it is: the test is of what is solid, not of a roll.
    s.pet.travel = 0;
    place(s.a, 0, 6);
    place(s.b, 0, arena.radius - 5.5);
    knock(s.ctx, s.b, 0, 1, 6, 0.2, s.a);
    const slams = of(s.run(0.25), "slam").filter((e) => e.unit === s.b.id);
    expect(slams).toEqual([expect.objectContaining({ into: { kind: "wall", id: -1 } })]);
  });

  it("a slam into an obstacle names it", () => {
    const s = scene();
    const concrete = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(s.a, concrete.x - 6, 0);
    place(s.b, concrete.x - 2, 0);
    knock(s.ctx, s.b, 1, 0, 3, 0.2, s.a);
    expect(of(s.run(0.25), "slam")).toEqual([expect.objectContaining({ unit: s.b.id, into: { kind: "obstacle", id: concrete.id } })]);
  });

  it("the outcome follows the body, not the kind of thing: something soft a kit left lying would bump", () => {
    const s = scene();
    lay(s, 0, 3, anchor.hp);
    place(s.a, 0, -4);
    place(s.b, 0, 3 - anchor.radius - s.b.radius);
    knock(s.ctx, s.b, 0, 1, 3, 0.2, s.a);
    // No companion is soft today: the contact a soft one would give, by hand.
    const soft: Contact = { nx: 0, nz: -1, depth: 0, solid: { what: "unit", unit: s.pet }, body: "soft", spiked: false };
    shoveImpact(s.ctx, s.b, soft);
    expect(of(s.ctx.events, "bump")).toEqual([expect.objectContaining({ unit: s.b.id, into: { kind: "unit", id: s.pet.id } })]);
    expect(of(s.ctx.events, "slam")).toHaveLength(0);
    expect(s.b.forced).toBeNull();
    expect(statusOf(s.b, "stun")).toBeUndefined();
    expect(currentSlow(s.b)).toBeGreaterThan(0);
    expect(s.b.hp).toBe(s.b.maxHp - rules.bump.damage);
    expect(s.pet.hp).toBe(anchor.hp);
  });

  it("the forecast asks the same question: it says a slam into the Anchor, where the shove then ends", () => {
    const s = scene();
    lay(s, 0, 3, anchor.hp);
    place(s.a, 0, -4);
    place(s.b, 0, 0.5);
    const out = shoveOutcome(s.state, s.b, 0, 1, 3);
    expect(out.impact).toBe("slam");
    expect(wallBehind(s.state, s.a, s.b, 3)).toBe(true);
    knock(s.ctx, s.b, 0, 1, 3, 0.2, s.a);
    s.run(0.25);
    expect(s.b.x).toBeCloseTo(out.x, 1);
    expect(s.b.z).toBeCloseTo(out.z, 1);
    // Thin walls on the way count, not only what stands where the shove would end.
    const concrete = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(s.b, concrete.x - 1.2, 0);
    expect(wallBehind(s.state, { x: concrete.x - 4, z: 0 }, s.b, 5)).toBe(true);
  });
});

describe("where the rules meet (ADR 0041)", () => {
  const of = <T extends SimEvent["t"]>(ev: SimEvent[], t: T) => ev.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

  it("a weak shove into a lying Anchor, or into the arena wall, is only stopped; the Anchor takes nothing", () => {
    const weak = rules.impact.minShove - 0.25;
    const s = scene();
    lay(s, 0, 0, 60);
    place(s.a, -6, 0);
    place(s.b, -(s.pet.radius + s.b.radius + 0.4), 0);
    knock(s.ctx, s.b, 1, 0, weak, 0.2, s.a);
    const ev = s.run(0.25);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(s.b.forced).toBeNull();
    expect(statusOf(s.b, "stun")).toBeUndefined();
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(s.pet.hp).toBe(60);
    // Against it, not through it.
    expect(s.b.x).toBeCloseTo(-(s.pet.radius + s.b.radius), 1);

    const t = scene();
    t.state.obstacles = [];
    const edge = arena.radius - arena.wallMargin;
    place(t.a, 0, 0);
    place(t.b, edge - 0.5, 0);
    knock(t.ctx, t.b, 1, 0, weak, 0.2, t.a);
    const ev2 = t.run(0.25);
    expect(of(ev2, "slam")).toHaveLength(0);
    expect(statusOf(t.b, "stun")).toBeUndefined();
    expect(t.b.hp).toBe(t.b.maxHp);
    // The same shove at the line's own distance is a slam.
    place(t.b, edge - 0.5, 0);
    knock(t.ctx, t.b, 1, 0, rules.impact.minShove, 0.2, t.a);
    expect(of(t.run(0.25), "slam")).toHaveLength(1);
  });

  it("thrown at a wooden barrier with the Anchor lying a step nearer, the body hits the Anchor: a slam, not a bump", () => {
    const s = scene();
    const wood = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    const face = wood.z - wood.halfDepth;
    // The Anchor's near edge 0.3 m before the barrier's face; the body 0.1 m short of it, so its first step of the
    // shove carries it into both at once, and deeper into the Anchor.
    lay(s, wood.x, face - 0.3 + s.pet.radius, 60);
    place(s.a, wood.x, face - 8);
    place(s.b, wood.x, face - 0.3 - 0.1 - s.b.radius);
    knock(s.ctx, s.b, 0, 1, 4, 0.25, s.a);
    const ev = s.run(0.3);
    expect(of(ev, "bump")).toHaveLength(0);
    expect(of(ev, "slam")).toMatchObject([{ unit: s.b.id, into: { kind: "unit", id: s.pet.id } }]);
    expect(wood.hp).toBe(wood.maxHp);
    expect(s.pet.hp).toBe(60);
  });

  it("an own-side throw spills the jar it lands in, and only that: thrown into another unit of its owner's, the jar stands", () => {
    const spill = kimchiJar.command.kind === "jar" ? kimchiJar.command.spill : undefined;
    if (!spill) throw new Error("the Kimchi Jar spills when its own side throws a body into it");
    // Into the jar itself: it spills.
    const s = scene("gochu");
    lay(s, 0, 0, 60);
    place(s.a, -6, 0);
    place(s.b, -(s.pet.radius + s.b.radius + 0.4), 0);
    knock(s.ctx, s.b, 1, 0, 3, 0.2, s.a);
    expect(of(s.run(0.25), "companionSpill")).toHaveLength(1);

    // Into something else of Gochu's that lies as cover (as an effigy is its champion's, beside the companion): the jar,
    // lying elsewhere, is not what was hit.
    const t = scene("gochu");
    lay(t, 0, 8, 60);
    const other: CompanionUnit = { ...(JSON.parse(JSON.stringify(t.pet)) as CompanionUnit), id: t.state.nextId++, x: 0, z: 0, tx: 0, tz: 0 };
    t.state.units.push(other);
    place(t.a, -6, 0);
    place(t.b, -(other.radius + t.b.radius + 0.4), 0);
    knock(t.ctx, t.b, 1, 0, 3, 0.2, t.a);
    const ev = t.run(0.25);
    expect(of(ev, "slam")).toMatchObject([{ unit: t.b.id, into: { kind: "unit", id: other.id } }]);
    expect(of(ev, "companionSpill")).toHaveLength(0);
    expect(liesAsCover(t.pet)).toBe(true);
    expect(other.hp).toBe(60 - rules.impact.structureDamage);
  });

  it("a body set down against a bumper gets nothing: there is no shove to bounce", () => {
    const s = scene();
    const springy: Contact = { nx: 1, nz: 0, depth: 0.1, solid: { what: "wall" }, body: "springy", spiked: false };
    s.ctx.events.length = 0;
    expect(setDownImpact(s.ctx, s.b, springy, s.a)).toBeNull();
    expect(s.ctx.events).toHaveLength(0);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(s.b.forced).toBeNull();
  });

  it("a bot counts a carry or a throw as strong whatever its length, and a plain shove that short as nothing", () => {
    const s = scene();
    const concrete = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(s.b, concrete.x - concrete.halfDepth - s.b.radius - 0.5, 0);
    const from = { x: s.b.x - 3, z: 0 };
    const short = rules.impact.minShove - 0.75;
    expect(wallBehind(s.state, from, s.b, short)).toBe(false);
    expect(wallBehind(s.state, from, s.b, short, true)).toBe(true);
    // And what the bot counts on is what happens: a carry that short slams.
    knock(s.ctx, s.b, 1, 0, short, 0.2, s.a, undefined, undefined, true);
    expect(of(s.run(0.25), "slam")).toHaveLength(1);
  });
});
