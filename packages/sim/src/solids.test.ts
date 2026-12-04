// What is solid, asked in one way (solids.ts), and what a body gets from it (impact.ts): an obstacle, a unit lying as
// cover and the arena wall answer the same question with what they are made of (Body), and a shove, its forecast and
// a body set down all go by that answer.
import { describe, expect, it } from "vitest";
import { ARENA_WALL, OBSTACLES, anchor, arena, hoglet, rules } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, contactAt, coverTraits, createMatch, createRng, emptyInput, liesAsCover, shoveOutcome, step, wallBehind, type ChampionUnit, type CompanionUnit, type Contact, type MatchState, type SimEvent } from "./index.ts";
import { knock } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { shoveImpact } from "./impact.ts";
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

  it("a query can leave out what a flight passes over, and what a slide throws aside", () => {
    const s = scene();
    const wood = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.x === 4 && o.z === 0)!;
    const concrete = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    expect(contactAt(s.state, wood.x, wood.z, 0.7, { skipLow: true })).toBeNull();
    expect(contactAt(s.state, concrete.x, concrete.z, 0.7, { skipLow: true })).not.toBeNull();
    expect(contactAt(s.state, crate.x, crate.z, 0.7, { skipMovable: true })).toBeNull();
    expect(contactAt(s.state, wood.x, wood.z, 0.7, { skipMovable: true })).not.toBeNull();
  });
});

describe("what a body gets from what it meets (impact.ts)", () => {
  it("a shove into the Anchor while it lies is a slam, and says what it was thrown into; the Anchor takes the blow", () => {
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
    expect(s.pet.hp).toBe(anchor.hp - rules.impact.structureDamage);
    // Stopped against it, not past it.
    expect(s.b.z).toBeCloseTo(3 - anchor.radius - s.b.radius, 1);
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

  it("the outcome follows the body, not the kind of thing: something soft a kit left lying would bump, and take the blow", () => {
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
    expect(s.pet.hp).toBe(anchor.hp - rules.impact.structureDamage);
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
