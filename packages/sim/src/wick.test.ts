// Tenebra, the candle witch (docs/champions/tenebra.md): a drip that feeds her candle, a candle that burns out and heals her, a
// puddle that runs under the floor and roots where it rises, a seal that lights a candle on whoever strikes it, a jinx
// on the enemy's next button, a circle that must not be crossed, and an effigy through which her side strikes its victim.
import { describe, expect, it } from "vitest";
import { secondPressOf } from "./secondPress.ts";
import { rules, votive, wick, type AbilitySlot, type OnHit } from "@smash/content";
import {
  TICK_DT,
  championOfTeam,
  companionOf,
  createMatch,
  effigyOf,
  emptyInput,
  hasStatus,
  hitsSolid,
  isEffigy,
  statusOf,
  statusTime,
  step,
  visibleTo,
  type ChampionUnit,
  type CompanionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { effigyVictim } from "./abilities.ts";
import { applyOnHit, hurt, knock } from "./combat.ts";
import { applyStatus, setStatus } from "./status.ts";

interface Scene {
  state: MatchState;
  /** Tenebra (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  /** Tenebra's ally (team 0) and the second enemy (team 1), in a 2v2. */
  ally?: ChampionUnit;
  b2?: ChampionUnit;
  pet: CompanionUnit;
  doll: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
  /** Runs until `done` says so (at most `max` seconds); returns what happened on the way. */
  until(done: (ev: SimEvent[]) => boolean, max?: number): SimEvent[];
}

/** Tenebra (slot 0) against `foe`, with `ally` beside her and Cairn as the second enemy in a 2v2; everyone human and standing still. */
function scene(foe = "grakk", ally?: string): Scene {
  const players = [
    { champion: "wick", controller: "human" as const },
    { champion: foe, controller: "human" as const },
    ...(ally
      ? [
          { champion: ally, controller: "human" as const },
          { champion: "cairn", controller: "human" as const },
        ]
      : []),
  ];
  const state = createMatch({ testGround: true, seed: 7, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const a = championOfTeam(state, 0);
  const bySlot = (slot: number) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot);
  const tick = (): SimEvent[] => {
    const ev = step(state, inputs);
    for (const input of inputs) {
      input.press = [];
      input.ex = [];
    }
    return ev;
  };
  const s: Scene = {
    state,
    a,
    b: bySlot(1)!,
    ally: ally ? bySlot(2) : undefined,
    b2: ally ? bySlot(3) : undefined,
    pet: companionOf(state, a)!,
    doll: effigyOf(state, a)!,
    inputs,
    press(who, slot, x, z, ex = false) {
      inputs[who]!.press = [slot];
      inputs[who]!.aim = { x, z };
      inputs[who]!.ex = ex ? [slot] : [];
    },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) out.push(...tick());
      return out;
    },
    until(done, max = 6) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(max / TICK_DT); i < n; i++) {
        const ev = tick();
        out.push(...ev);
        if (done(ev)) return out;
      }
      throw new Error("it never happened");
    },
  };
  s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  // In a 2v2 the others start far away, out of everything.
  if (s.ally) place(s.ally, -12, -6);
  if (s.b2) place(s.b2, -12, -9);
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const ctxOf = (state: MatchState): Ctx & { events: SimEvent[] } => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((sum, e) => sum + e.amount, 0);
const started = (ev: SimEvent[], u: { id: number }) => of(ev, "castStart").filter((e) => e.unit === u.id).map((e) => e.abilityId);
const fired = (ev: SimEvent[], u: { id: number }) => of(ev, "abilityFire").filter((e) => e.unit === u.id).map((e) => e.abilityId);

const drip = wick.abilities.primary!;
const candle = wick.abilities.secondary!;
const shortWick = candle.ex!;
const melt = wick.abilities.mobility!;
const seal = wick.abilities.q!;
const jinx = wick.abilities.e!;
const effigy = wick.abilities.ultimate!;
const command = votive.command;
if (drip.kind !== "projectile" || candle.kind !== "projectile" || shortWick.kind !== "projectile" || melt.kind !== "melt" || seal.kind !== "counter" || jinx.kind !== "projectile" || effigy.kind !== "effigy" || command.kind !== "candles") {
  throw new Error("Tenebra's kit changed shape: these tests are written for three shots, a melt, a counter, an effigy and candles");
}
const ring = command;
const doom = candle.onHit.status!.find((st) => st.id === "doom")!;
const shortDoom = shortWick.onHit.status!.find((st) => st.id === "doom")!;
const hex = jinx.onHit.status!.find((st) => st.id === "jinx")!;
const feed = drip.onHit.feedsDoom!;
const burst = doom.amount!;
const drain = doom.drain!;

/** Lights Tenebra's candle over the enemy as her Hex Candle would, without the shot. */
const light = (s: Scene, on: ChampionUnit = s.b, spec = doom) => applyStatus(ctxOf(s.state), on, spec, { source: s.a });
/** Puts Tenebra's jinx on a champion as her Jinx would, without the shot. */
const curse = (s: Scene, on: ChampionUnit = s.b) => applyStatus(ctxOf(s.state), on, hex, { source: s.a });

/** Her candle units, in the order they were made. */
const votivesOf = (s: Scene): CompanionUnit[] => s.state.units.filter((u): u is CompanionUnit => u.kind === "companion" && u.owner === s.a.id && !isEffigy(u));

/** Sets her Votives round (x, z) and waits until they are lit; returns them. */
function setVotives(s: Scene, x: number, z: number): CompanionUnit[] {
  s.a.energy = rules.energy.max;
  s.a.cooldowns.companion = 0;
  s.press(0, "companion", x, z);
  s.until((ev) => of(ev, "candleSet").length > 0);
  s.run(ring.armTime + TICK_DT * 2);
  const lit = votivesOf(s);
  expect(lit.map((c) => c.mode)).toEqual(lit.map(() => "candle"));
  for (const c of lit) expect(c.armLeft).toBe(0);
  return lit;
}

/** Raises the effigy of whoever is nearest (x, z) and returns it. */
function raise(s: Scene, x = s.b.x, z = s.b.z): CompanionUnit {
  s.a.energy = rules.energy.max;
  s.press(0, "ultimate", x, z);
  const ev = s.run(effigy.castTime! + 0.1);
  expect(of(ev, "effigy").map((e) => e.phase)).toEqual(["rise"]);
  expect(s.doll.dead).toBe(false);
  return s.doll;
}

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3] (its face at x = 7.65: a champion thrown at it
// stops at x = 6.95); the line z = 4.5 from x = -9 to x = 6 is clear, and so is z = 1.5 from x = -2 to the wall.

describe("Tenebra's numbers", () => {
  it("leave no way out between two lit votives, room to step off one while it is lit, and hold the jinx's silence to its budget", () => {
    // Two flames of a ring are closer than their reaches and a body: whoever stands inside steps on one to leave.
    const halfway = ring.spread * Math.sin(Math.PI / ring.count);
    expect(halfway).toBeLessThan(ring.reach + wick.stats.radius);
    // The middle of the ring is out of every flame's reach.
    expect(ring.spread).toBeGreaterThan(ring.reach + wick.stats.radius);
    // Whoever it is set on has its arming time to step off.
    expect(ring.reach + wick.stats.radius).toBeLessThan(ring.armTime * rules.movement.speed);
    // Her Hex Candle through any one of them reaches the middle.
    expect(ring.light).toBeGreaterThan(ring.spread);
    // A silence the enemy presses into: 2 s at most (the owner's call).
    expect(hex.fizzle!.silence).toBeLessThanOrEqual(2);
    // Her candle goes off on her rise and on a votive stepped on; the jinx leaves it be.
    expect(jinx.onHit.snuffsDoom).toBeFalsy();
    expect(melt.onRise.snuffsDoom).toBe(true);
    expect(ring.onSnuff.snuffsDoom).toBe(true);
    expect(shortDoom.duration).toBeLessThan(doom.duration);
    expect(shortDoom.amount).toBe(doom.amount);
    expect(shortDoom.drain).toBe(doom.drain);
    // Whoever lights it, it is the same candle: the seal's is the Hex Candle's, and fills it as the drips feed it.
    expect(seal.punish.status).toEqual([doom]);
    expect(seal.punish.fillsDoom).toEqual(feed);
    // Nothing reaches the puddle: it is no wisp to be hit on the way.
    expect(melt.invulnerable).not.toBe(false);
  });
});

describe("Hex Candle: a clock over the head", () => {
  it("burns out: its damage on the bearer, half of it back to Tenebra as health, and nobody is moved", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "secondary", 0, 4.5);
    const hit = s.until(() => hasStatus(s.b, "doom"));
    expect(damageTo(hit, s.b)).toBeCloseTo(candle.onHit.damage);
    expect(statusOf(s.b, "doom")!.source).toBe(s.a.id);
    // Hurt, with room under her heal cap.
    s.a.hp = s.a.maxHp - 40;
    s.a.healCap = s.a.maxHp;
    const ev = s.until((e) => of(e, "doomBurst").length > 0, doom.duration + 0.2);
    expect(of(ev, "doomBurst")[0]).toMatchObject({ unit: s.b.id, source: s.a.id, snuffed: false });
    expect(damageTo(ev, s.b)).toBeCloseTo(burst);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id).map((e) => e.amount)).toEqual([burst * drain]);
    expect(hasStatus(s.b, "doom")).toBe(false);
    s.run(0.3);
    expect(s.b.forced).toBeNull();
    expect(s.b.x).toBeCloseTo(0, 5);
  });

  it("a fed candle heals her as much more as it hurts more", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    light(s);
    statusOf(s.b, "doom")!.amount = burst + feed.times * feed.damage;
    s.a.hp = s.a.maxHp - 40;
    s.a.healCap = s.a.maxHp;
    const ev = s.run(doom.duration + 0.2);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id).map((e) => e.amount)).toEqual([(burst + feed.times * feed.damage) * drain]);
  });

  it("heals nobody when Tenebra is dead as it goes off", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    light(s);
    s.run(doom.duration - 0.2);
    hurt(ctxOf(s.state), s.a, s.a.hp + 50, s.b);
    expect(s.a.dead).toBe(true);
    const ev = s.run(0.5);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id)).toEqual([]);
  });

  it("a cleanse snuffs it for nothing: Tala's Overwind", () => {
    const s = scene("tally");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "secondary", 0, 4.5);
    s.until(() => hasStatus(s.b, "doom"));
    const hp = s.b.hp;
    s.a.hp = s.a.maxHp - 40;
    s.press(1, "q", 0, 9);
    const ev = s.run(doom.duration + 0.5);
    expect(fired(ev, s.b)).toEqual(["tally.overwind"]);
    expect(of(ev, "doomBurst")).toEqual([]);
    expect(s.b.hp).toBe(hp);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id)).toEqual([]);
  });

  it("an invulnerable bearer is not burnt, and she is not healed: the candle only goes out (ADR 0047)", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    light(s);
    s.a.hp = s.a.maxHp - 40;
    s.a.healCap = s.a.maxHp;
    s.run(doom.duration - 0.2);
    setStatus(s.b, "invulnerable", { time: 1 });
    const ev = s.run(0.5);
    expect(of(ev, "doomBurst").map((e) => ({ unit: e.unit, outlived: e.outlived }))).toEqual([{ unit: s.b.id, outlived: true }]);
    expect(damageTo(ev, s.b)).toBe(0);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id)).toEqual([]);
  });

  it("Short Wick: the same candle burns down in half the time, for a quarter of the bar", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    expect(s.a.energy).toBe(rules.energy.exCost);
    s.press(0, "secondary", 0, 4.5, true);
    const hit = s.until(() => hasStatus(s.b, "doom"));
    expect(fired(hit, s.a)).toEqual([shortWick.id]);
    expect(s.a.energy).toBeLessThan(rules.energy.exCost);
    expect(statusOf(s.b, "doom")!.total).toBe(shortDoom.duration);
    expect(of(s.run(shortDoom.duration - 0.2), "doomBurst")).toEqual([]);
    const ev = s.run(0.4);
    expect(of(ev, "doomBurst")[0]).toMatchObject({ unit: s.b.id, snuffed: false });
    expect(damageTo(ev, s.b)).toBeCloseTo(burst);
  });
});

describe("Short Wick: the EX shoves", () => {
  it("flies faster than the Hex Candle and throws its target back along its flight", () => {
    expect(shortWick.speed).toBeGreaterThan(candle.speed);
    expect(candle.onHit.knockback).toBeUndefined();
    const kb = shortWick.onHit.knockback!;
    expect(kb.distance).toBeGreaterThanOrEqual(rules.impact.minShove);
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "secondary", 0, 4.5, true);
    s.until(() => hasStatus(s.b, "doom"));
    expect(s.b.forced).not.toBeNull();
    s.run(kb.duration + 0.2);
    expect(s.b.x).toBeCloseTo(kb.distance, 0);
    expect(s.b.z).toBeCloseTo(4.5, 1);
  });

  it("into a wall it is a slam: the concrete wall at x = 8", () => {
    const s = scene();
    const kb = shortWick.onHit.knockback!;
    place(s.a, -2, 1.5);
    place(s.b, 6.95 - kb.distance + 1, 1.5);
    s.a.energy = rules.energy.max;
    s.press(0, "secondary", s.b.x, 1.5, true);
    const ev = s.until((e) => of(e, "slam").length > 0, 2);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
  });
});

describe("Drip: wax on the candle", () => {
  it("feeds her candle on the target, three times at most, and the burst is that much bigger", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    light(s, s.b, { ...doom, duration: 10 });
    const fed: number[] = [];
    for (let i = 0; i < feed.times + 1; i++) {
      s.press(0, "primary", 0, 4.5);
      fed.push(...of(s.run(drip.castTime! + drip.cooldown + 0.4), "doomFed").map((e) => e.fed));
    }
    expect(fed).toEqual([1, 2, 3]);
    const lit = statusOf(s.b, "doom")!;
    expect(lit.amount).toBe(burst + feed.times * feed.damage);
    // Fed, it burns down as it would have: the time is not started again.
    expect(lit.time).toBeLessThan(10 - 3);
    lit.time = 0.05;
    const ev = s.run(0.2);
    expect(of(ev, "damage").find((e) => e.target === s.b.id && e.dot)?.amount).toBeCloseTo(burst + feed.times * feed.damage);
  });

  it("feeds nothing where there is no candle of hers: none at all, or another champion's doom", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(1);
    expect(damageTo(ev, s.b)).toBeCloseTo(drip.onHit.damage);
    expect(of(ev, "doomFed")).toEqual([]);
    setStatus(s.b, "doom", { time: 5, amount: 9, source: s.b.id });
    s.press(0, "primary", 0, 4.5);
    expect(of(s.run(1), "doomFed")).toEqual([]);
    expect(statusOf(s.b, "doom")!.amount).toBe(9);
  });

  it("a new candle starts unfed", () => {
    const s = scene();
    light(s);
    applyOnHit(ctxOf(s.state), s.b, drip.onHit, s.a, s.b.x - 1, s.b.z);
    expect(statusOf(s.b, "doom")!.fed).toBe(1);
    // A heavier doom takes over (statuses.ts): it is another candle.
    light(s, s.b, { ...doom, amount: burst + feed.damage + 1 });
    expect(statusOf(s.b, "doom")!.fed).toBeUndefined();
  });
});

describe("Melt: Battlerite's Burrow, in wax", () => {
  it("sinks: invulnerable (nothing hurts, holds or shoves it), throws off a slow, and runs", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 12, -12);
    applyStatus(ctxOf(s.state), s.a, { id: "slow", duration: 3, amount: 0.4 }, { source: s.b });
    s.press(0, "mobility", 0, 4.5);
    s.run(TICK_DT * 2);
    expect(s.a.melt?.slot).toBe("mobility");
    expect(hasStatus(s.a, "slow")).toBe(false);
    expect(hasStatus(s.a, "invulnerable")).toBe(true);
    const hp = s.a.hp;
    expect(hurt(ctxOf(s.state), s.a, 10, s.b)).toBe(false);
    expect(s.a.hp).toBe(hp);
    knock(ctxOf(s.state), s.a, 0, 1, 3, 0.2, s.b);
    expect(s.a.forced).toBeNull();
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 1 }, { source: s.b });
    expect(hasStatus(s.a, "stun")).toBe(false);
    // Half a second of running: faster than a walk, by its multiplier.
    const x = s.a.x;
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(0.5);
    expect(s.a.x - x).toBeGreaterThan(0.5 * rules.movement.speed * melt.moveMultiplier * 0.85);
    expect(s.a.melt).not.toBeNull();
  });

  it("runs as far as its time and multiplier say, past a champion in her way", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 1.5, 4.5);
    s.press(0, "mobility", 20, 4.5);
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(melt.duration);
    const walked = s.a.x;
    expect(walked).toBeGreaterThan(melt.duration * rules.movement.speed * melt.moveMultiplier - 0.8);
    expect(walked).toBeLessThan(melt.duration * rules.movement.speed * melt.moveMultiplier + 0.1);
    expect(walked).toBeGreaterThan(s.b.x);
    expect(s.b.x).toBeCloseTo(1.5, 5);
  });

  it("can do nothing under the floor: a button pressed there does not start", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 12, -12);
    s.press(0, "mobility", 0, 4.5);
    s.run(TICK_DT * 2);
    s.press(0, "primary", 5, 4.5);
    const ev = s.run(0.3);
    expect(started(ev, s.a)).toEqual([]);
    expect(s.a.melt).not.toBeNull();
  });

  it("rises: hurts and roots who stands near, and sets off her candle on them", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -4.5, 4.5);
    light(s);
    s.press(0, "mobility", 0, 4.5);
    const ev = s.run(melt.duration + 0.1);
    expect(s.a.melt).toBeNull();
    expect(of(ev, "rise")[0]).toMatchObject({ unit: s.a.id, radius: melt.radius });
    expect(statusTime(s.b, "root")).toBeGreaterThan(melt.onRise.status![0]!.duration - 0.2);
    expect(of(ev, "doomBurst")[0]).toMatchObject({ unit: s.b.id, snuffed: true });
    // The rise's own blow and the candle's burst.
    expect(melt.onRise.damage).toBeGreaterThan(0);
    expect(damageTo(ev, s.b)).toBeCloseTo(melt.onRise.damage + burst);
    expect(hasStatus(s.b, "doom")).toBe(false);
  });

  it("leaves a candle burning on whoever is out of the rise's reach", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, 4.5);
    light(s);
    s.press(0, "mobility", 0, 4.5);
    const ev = s.run(melt.duration + 0.1);
    expect(of(ev, "rise")).toHaveLength(1);
    expect(of(ev, "doomBurst")).toEqual([]);
    expect(hasStatus(s.b, "doom")).toBe(true);
    expect(hasStatus(s.b, "root")).toBe(false);
  });

  it("its button again rises at once, but not in the first moment, and the invulnerability goes with it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 12, -12);
    s.press(0, "mobility", 0, 4.5);
    s.run(TICK_DT * 2);
    s.press(0, "mobility", 0, 4.5);
    s.run(TICK_DT * 2);
    expect(s.a.melt).not.toBeNull();
    // Read as a second press of her Space: there, and not open yet.
    expect(secondPressOf(s.a)).toMatchObject({ slot: "mobility", window: melt.duration, open: false });
    // (The early press may be held and played as soon as it is taken: one rise either way.)
    const ev = s.run(melt.recastAfter!);
    s.press(0, "mobility", 0, 4.5);
    ev.push(...s.run(TICK_DT * 2));
    expect(s.a.melt).toBeNull();
    expect(of(ev, "rise")).toHaveLength(1);
    expect(hasStatus(s.a, "invulnerable")).toBe(false);
  });

  it("the time she can still rise sooner is read as a second press of her Space, open after its first moment", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 12, -12);
    s.press(0, "mobility", 0, 4.5);
    s.run(TICK_DT * 2);
    expect(secondPressOf(s.a)?.open).toBe(false);
    s.run(melt.recastAfter!);
    const again = secondPressOf(s.a)!;
    expect(again.open).toBe(true);
    expect(again.left).toBeCloseTo(melt.duration - melt.recastAfter! - TICK_DT * 2, 1);
  });

  it("rises at the lit votive nearest her cursor when one is within reach, and where she is when none is", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, 0, -12);
    const lit = setVotives(s, 3, 4.5);
    const target = lit.reduce((best, c) => (Math.hypot(c.x - 6, c.z - 7) < Math.hypot(best.x - 6, best.z - 7) ? c : best));
    s.press(0, "mobility", 6, 7);
    s.inputs[0]!.aim = { x: 6, z: 7 };
    const ev = s.run(melt.duration + 0.1);
    expect(of(ev, "rise")[0]).toMatchObject({ atCompanion: true });
    expect(Math.hypot(s.a.x - target.x, s.a.z - target.z)).toBeLessThan(s.a.radius + target.radius + 0.1);

    const far = scene();
    place(far.a, -4, 4.5);
    place(far.b, 0, -12);
    setVotives(far, 3, 4.5);
    place(far.a, -14, 4.5);
    far.press(0, "mobility", 0, 0);
    expect(of(far.run(melt.duration + 0.1), "rise")[0]).toMatchObject({ atCompanion: false });
  });

  it("is a way out: a root holds it back, as it does any mobility", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 12, -12);
    applyStatus(ctxOf(s.state), s.a, { id: "root", duration: 2 }, { source: s.b });
    s.press(0, "mobility", 0, 4.5);
    s.run(TICK_DT * 2);
    expect(s.a.melt).toBeNull();
  });

  it("is played by her bot: a match against a diver sees it", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "wick", controller: "bot" }, { champion: "grakk", controller: "bot" }] });
    const me = state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 0)!;
    let used = false;
    for (let t = 0; t < 90 / TICK_DT && state.phase !== "matchEnd" && !used; t++) {
      used = step(state, [null, null]).some((e) => e.t === "abilityFire" && e.unit === me.id && e.abilityId === melt.id);
    }
    expect(used).toBe(true);
  }, 30_000);
});

describe("Wax Seal: whoever strikes it gets a candle", () => {
  /** Tenebra raises her seal and stands in it. */
  const raiseSeal = (s: Scene) => {
    s.press(0, "q", 0, 0);
    s.run(TICK_DT * 2);
    expect(hasStatus(s.a, "counter")).toBe(true);
  };

  it("holds her in place for its time", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 12, -12);
    raiseSeal(s);
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(seal.duration - 0.1);
    expect(s.a.x).toBeCloseTo(-6, 1);
    expect(hasStatus(s.a, "counter")).toBe(true);
    s.run(0.3);
    expect(hasStatus(s.a, "counter")).toBe(false);
  });

  it("blocks the next direct hit, and lights her candle on the attacker, however far away it stood", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, 4.5);
    raiseSeal(s);
    const hp = s.a.hp;
    const ctx = ctxOf(s.state);
    expect(hurt(ctx, s.a, 20, s.b, { from: s.b })).toBe(false);
    expect(s.a.hp).toBe(hp);
    expect(of(ctx.events, "counter")[0]).toMatchObject({ unit: s.a.id, attacker: s.b.id });
    expect(statusOf(s.b, "doom")).toMatchObject({ amount: burst, source: s.a.id });
    expect(statusOf(s.b, "doom")!.fed ?? 0).toBe(0);
    // Spent: the next blow lands. Nothing of hers is empowered.
    expect(hasStatus(s.a, "counter")).toBe(false);
    expect(hasStatus(s.a, "empowered")).toBe(false);
  });

  it("fills a candle already burning on the attacker: every feed left at once, and its clock runs on", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    light(s);
    applyOnHit(ctxOf(s.state), s.b, drip.onHit, s.a, s.b.x - 1, s.b.z);
    s.run(1);
    const left = statusOf(s.b, "doom")!.time;
    raiseSeal(s);
    const ctx = ctxOf(s.state);
    hurt(ctx, s.a, 10, s.b, { from: s.b });
    const lit = statusOf(s.b, "doom")!;
    expect(lit.fed).toBe(feed.times);
    expect(lit.amount).toBe(burst + feed.times * feed.damage);
    expect(lit.time).toBeLessThanOrEqual(left);
    expect(of(ctx.events, "doomFed").map((e) => e.fed)).toEqual([feed.times]);
  });

  it("a ground strike comes from below it: no candle", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    raiseSeal(s);
    const ctx = ctxOf(s.state);
    expect(hurt(ctx, s.a, 10, s.b, { from: s.b, ground: true })).toBe(true);
    expect(hasStatus(s.b, "doom")).toBe(false);
  });
});

describe("Jinx: a trap for the next button", () => {
  it("the next ability the jinxed champion starts does not happen: the button waits, the champion is silenced, and the jinx is spent", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "e", 0, 4.5);
    const hit = s.until(() => hasStatus(s.b, "jinx"));
    expect(damageTo(hit, s.b)).toBeCloseTo(jinx.onHit.damage);
    s.press(1, "secondary", -6, 4.5);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "fizzle")).toEqual([{ t: "fizzle", unit: s.b.id, slot: "secondary", abilityId: "pyra.fireball" }]);
    expect(started(ev, s.b)).toEqual([]);
    expect(fired(ev, s.b)).toEqual([]);
    expect(hasStatus(s.b, "jinx")).toBe(false);
    expect(s.b.cooldowns.secondary).toBeCloseTo(hex.fizzle!.cooldown, 1);
    expect(statusTime(s.b, "silence")).toBeCloseTo(hex.fizzle!.silence, 1);
    // Nothing else is lost with it: the next press, once the silence and the wait are over, starts as ever.
    s.run(hex.fizzle!.cooldown + 0.1);
    s.press(1, "secondary", -6, 4.5);
    expect(started(s.run(TICK_DT * 2), s.b)).toEqual(["pyra.fireball"]);
  });

  it("a button whose own cooldown is longer keeps it", () => {
    const s = scene("pyra");
    curse(s);
    s.b.cooldowns.q = 0;
    s.press(1, "q", 0, 0);
    s.run(TICK_DT * 2);
    expect(s.b.cooldowns.q).toBeCloseTo(hex.fizzle!.cooldown, 1);
    // (A press that cannot start anyway, here a button on cooldown, is not a start: it spends no jinx.)
    const t = scene("pyra");
    curse(t);
    t.b.cooldowns.secondary = 7;
    t.press(1, "secondary", 0, 0);
    expect(of(t.run(TICK_DT * 2), "fizzle")).toEqual([]);
    expect(hasStatus(t.b, "jinx")).toBe(true);
    expect(t.b.cooldowns.secondary).toBeGreaterThan(6.9);
  });

  it("leaves the basic attack alone", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    curse(s);
    s.press(1, "primary", -6, 4.5);
    const ev = s.run(TICK_DT * 2);
    expect(started(ev, s.b)).toEqual(["pyra.fireBolt"]);
    expect(of(ev, "fizzle")).toEqual([]);
    expect(hasStatus(s.b, "jinx")).toBe(true);
  });

  it("does not touch a wind-up that is already running", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.press(1, "secondary", -6, 9);
    s.run(0.2);
    expect(s.b.cast?.slot).toBe("secondary");
    curse(s);
    const ev = s.run(0.6);
    expect(fired(ev, s.b)).toEqual(["pyra.fireball"]);
    expect(of(ev, "fizzle")).toEqual([]);
  });

  it("runs out and nothing happens to whoever pressed nothing", () => {
    const s = scene("pyra");
    curse(s);
    const ev = s.run(hex.duration + 0.1);
    expect(of(ev, "fizzle")).toEqual([]);
    expect(hasStatus(s.b, "jinx")).toBe(false);
    expect(hasStatus(s.b, "silence")).toBe(false);
    s.press(1, "secondary", 0, 0);
    expect(started(s.run(TICK_DT * 2), s.b)).toEqual(["pyra.fireball"]);
  });

  it("a companion command is lost too, and costs nothing", () => {
    const s = scene("pyra");
    curse(s);
    const energy = s.b.energy;
    s.press(1, "companion", 0, 0);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "fizzle").map((e) => e.slot)).toEqual(["companion"]);
    expect(of(ev, "companionSummon")).toEqual([]);
    expect(s.b.energy).toBe(energy);
    expect(s.b.cooldowns.companion).toBeCloseTo(hex.fizzle!.cooldown, 1);
  });

  it("leaves her candle burning on its bearer: it is the rise and the votives that set it off", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    light(s);
    s.press(0, "e", 0, 4.5);
    const ev = s.until(() => hasStatus(s.b, "jinx"), 1);
    expect(of(ev, "doomBurst")).toEqual([]);
    expect(hasStatus(s.b, "doom")).toBe(true);
    expect(damageTo(ev, s.b)).toBeCloseTo(jinx.onHit.damage);
  });

  it("a silence, whoever put it on, leaves the basic attack free and spends no jinx: a press it blocks is no start", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    curse(s);
    applyStatus(ctxOf(s.state), s.b, { id: "silence", duration: 1 }, { source: s.a });
    s.press(1, "secondary", -6, 4.5);
    const blocked = s.run(TICK_DT * 2);
    expect(started(blocked, s.b)).toEqual([]);
    expect(of(blocked, "fizzle")).toEqual([]);
    expect(hasStatus(s.b, "jinx")).toBe(true);
    s.press(1, "primary", -6, 4.5);
    const shot = s.run(TICK_DT * 2);
    expect(started(shot, s.b)).toEqual(["pyra.fireBolt"]);
    expect(of(shot, "fizzle")).toEqual([]);
    expect(hasStatus(s.b, "jinx")).toBe(true);
  });

  it("the silence it ends in leaves the basic attack free", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    curse(s);
    s.press(1, "secondary", -6, 4.5);
    s.run(TICK_DT * 2);
    expect(statusTime(s.b, "silence")).toBeCloseTo(hex.fizzle!.silence, 1);
    s.run(0.3);
    s.press(1, "primary", -6, 4.5);
    expect(started(s.run(TICK_DT * 2), s.b)).toEqual(["pyra.fireBolt"]);
    expect(hasStatus(s.b, "silence")).toBe(true);
  });
});

describe("Votives: a ring of flames not to be stepped on", () => {
  it("sets its candles in a ring round the point, the first toward her, unlit for a moment and then lit", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, -12);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", 0, 0);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "candleSet")).toHaveLength(ring.count);
    const v = votivesOf(s);
    expect(v).toHaveLength(ring.count);
    for (const c of v) {
      expect(c.dead).toBe(false);
      expect(Math.hypot(c.x, c.z)).toBeCloseTo(ring.spread, 1);
      expect(c.armLeft).toBeGreaterThan(0);
      expect(c.hp).toBe(votive.hp);
    }
    // The first toward her.
    expect(Math.atan2(v[0]!.x, v[0]!.z)).toBeCloseTo(Math.atan2(-6, 4.5), 1);
    expect(s.a.energy).toBe(rules.energy.max - wick.abilities.companion!.energyCost!);
    s.run(ring.armTime);
    for (const c of v) expect(c.armLeft).toBe(0);
    // They go out after their time.
    const out = s.run(ring.duration);
    expect(of(out, "companionLeave").map((e) => e.unit).sort()).toEqual(v.map((c) => c.id).sort());
  });

  it("set again, the ring before goes out and stands anew", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, -12);
    const first = setVotives(s, 2, 4.5).map((c) => ({ x: c.x, z: c.z }));
    const again = setVotives(s, -2, 9);
    expect(again).toHaveLength(ring.count);
    for (const [k, c] of again.entries()) expect(Math.hypot(c.x - first[k]!.x, c.z - first[k]!.z)).toBeGreaterThan(1);
  });

  it("whoever steps on a lit one snuffs it: slowed, her candle on them bursts, and it is gone", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, -12);
    const v = setVotives(s, 2, 4.5);
    light(s);
    s.a.hp = s.a.maxHp - 40;
    s.a.healCap = s.a.maxHp;
    const flame = v[1]!;
    place(s.b, flame.x + 0.5, flame.z);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "candleSnuff")).toEqual([{ t: "candleSnuff", unit: flame.id, target: s.b.id, x: flame.x, z: flame.z }]);
    expect(hasStatus(s.b, "slow")).toBe(true);
    expect(of(ev, "doomBurst")[0]).toMatchObject({ unit: s.b.id, snuffed: true });
    expect(damageTo(ev, s.b)).toBeCloseTo(burst);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id).map((e) => e.amount)).toEqual([burst * drain]);
    expect(flame.dead).toBe(true);
    // The others stand.
    expect(v.filter((c) => !c.dead)).toHaveLength(ring.count - 1);
  });

  it("an unlit one is stepped on for nothing; nor does a leap over a lit one snuff it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, -12);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", 2, 4.5);
    s.run(TICK_DT * 2);
    const flame = votivesOf(s)[1]!;
    place(s.b, flame.x, flame.z);
    expect(of(s.run(ring.armTime / 2), "candleSnuff")).toEqual([]);
    place(s.b, flame.x + 4, flame.z);
    s.run(ring.armTime);
    // Grakk leaps over it, from one side to the other.
    place(s.b, flame.x - 3, flame.z);
    s.press(1, "mobility", flame.x + 3, flame.z);
    const ev = s.run(0.4);
    expect(of(ev, "castStart").some((e) => e.unit === s.b.id) || of(ev, "abilityFire").some((e) => e.unit === s.b.id)).toBe(true);
    expect(of(ev, "candleSnuff")).toEqual([]);
  });

  it("whoever stands in the middle is safe, and must step on one to leave", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    const v = setVotives(s, 2, 4.5);
    expect(of(s.run(1), "candleSnuff")).toEqual([]);
    // Walks out between two of them: a flame catches.
    const [p, q] = [v[1]!, v[2]!];
    const mx = (p.x + q.x) / 2;
    const mz = (p.z + q.z) / 2;
    s.inputs[1]!.move = { x: (mx - 2) / ring.spread, z: (mz - 4.5) / ring.spread };
    const ev = s.until((e) => of(e, "candleSnuff").length > 0, 2);
    expect(of(ev, "candleSnuff")[0]!.target).toBe(s.b.id);
  });

  it("a candle is wax: the enemy breaks it with a blow, and it gives nobody energy for it nor her any wait", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 6, 4.5);
    const v = setVotives(s, 2, 4.5);
    const flame = v[0]!;
    const energy = s.b.energy;
    hurt(ctxOf(s.state), flame, 11, s.b);
    expect(flame.dead).toBe(true);
    expect(flame.respawn).toBe(0);
    expect(s.b.energy - energy).toBeLessThan(rules.companion.killEnergy);
    // Her press again sets the whole ring anew.
    expect(setVotives(s, 0, 0)).toHaveLength(ring.count);
  });

  it("a Hex Candle shot into a lit one is stamped on every enemy in its light, and ends there", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    const v = setVotives(s, 2, 4.5);
    const flame = v[0]!;
    // One enemy in the middle of the ring, the other outside it: both out of the flames' reach, in the light of the one toward her.
    place(s.b, 2, 4.5);
    place(s.b2!, flame.x, flame.z - 2.3);
    s.press(0, "secondary", flame.x, flame.z);
    const ev = s.run(candle.castTime! + 0.5);
    expect(of(ev, "companionInteract").map((e) => [e.kind, e.unit])).toEqual([["stamp", flame.id]]);
    expect(statusOf(s.b, "doom")).toMatchObject({ amount: burst, source: s.a.id });
    expect(statusOf(s.b2!, "doom")).toMatchObject({ amount: burst, source: s.a.id });
    expect(flame.dead).toBe(false);
  });

  it("with nobody in its light, her Hex Candle flies on through it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    // The shot passes the one toward her and the one beyond the middle, with nobody in the light of either.
    place(s.b, 5.2, 4.5);
    const v = setVotives(s, -1, 4.5);
    for (const c of v) expect(Math.hypot(s.b.x - c.x, s.b.z - c.z)).toBeGreaterThan(ring.light);
    s.press(0, "secondary", 5.2, 4.5);
    const ev = s.run(candle.castTime! + 0.8);
    expect(of(ev, "companionInteract")).toEqual([]);
    expect(hasStatus(s.b, "doom")).toBe(true);
  });

  it("is gone with Tenebra", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    const v = setVotives(s, 2, 4.5);
    hurt(ctxOf(s.state), s.a, 1000, s.b, { exact: true });
    s.run(TICK_DT * 2);
    for (const c of v) expect(c.dead).toBe(true);
  });
});

describe("Effigy: what is done to the wax is done to the victim", () => {
  // Tenebra at (-6, 4.5) raises it toward +x: it stands at (-3.5, 4.5), and takes whoever is within its link.
  const near = -3.5 + effigy.link - 1;
  const far = -3.5 + effigy.link + 1;

  it("rises in front of her toward the aim, and takes the nearest enemy her side sees within its link", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    place(s.b2!, -3.5, 4.5 + effigy.link - 0.5);
    expect(effigyVictim(s.state, s.a, effigy, { x: 4, z: 4.5 })?.id).toBe(s.b.id);
    // Aimed the other way, it would rise where neither is in reach; aimed up, it would stand nearer the other one.
    expect(effigyVictim(s.state, s.a, effigy, { x: -12, z: 4.5 })).toBeNull();
    expect(effigyVictim(s.state, s.a, effigy, { x: -6, z: 12 })?.id).toBe(s.b2!.id);
    const doll = raise(s, 4, 4.5);
    expect(isEffigy(doll)).toBe(true);
    expect(doll.target).toBe(s.b.id);
    expect(doll.hp).toBe(effigy.hp);
    expect(doll.x).toBeCloseTo(-6 + effigy.distance, 1);
    expect(doll.z).toBeCloseTo(4.5, 1);
    expect(s.a.energy).toBe(0);
    // Solid, like a companion lying as cover.
    expect(hitsSolid(s.state, doll.x, doll.z, 0.2)).toBe(true);
  });

  it("does not start with nobody in reach of where it would rise: the press is refused and the bar is kept", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, far, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6, 4.5);
    const ev = s.run(effigy.castTime! + 0.2);
    expect(started(ev, s.a)).toEqual([]);
    expect(of(ev, "pressDenied").map((e) => e.reason)).toEqual(["blocked"]);
    expect(s.a.energy).toBe(rules.energy.max);
    expect(s.doll.dead).toBe(true);
    // Nor with the only enemy in reach behind a wall that hides it (the concrete wall at x = 8).
    const hidden = scene();
    place(hidden.a, 4, 0.5);
    place(hidden.b, 10.5, 0.5);
    hidden.run(rules.vision.revealTime + 0.1);
    expect(effigyVictim(hidden.state, hidden.a, effigy, { x: 10.5, z: 0.5 })).toBeNull();
  });

  it("her side's hit on it lands on the victim: three quarters of the damage, and its statuses", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    const hp = s.b.hp;
    s.press(0, "primary", doll.x, doll.z);
    const ev = s.run(0.8);
    expect(damageTo(ev, s.b)).toBeCloseTo(drip.onHit.damage * effigy.share);
    expect(s.b.hp).toBeCloseTo(hp - drip.onHit.damage * effigy.share);
    // The wax itself is untouched, and takes no status.
    expect(doll.hp).toBe(effigy.hp);
    expect(doll.status).toEqual({});
    // Her candle through it: lit over the victim, wherever it stands.
    s.press(0, "secondary", doll.x, doll.z);
    s.run(1);
    expect(statusOf(s.b, "doom")).toMatchObject({ amount: burst, source: s.a.id });
  });

  it("lets its victim go further than its link, and takes it again when it walks back in", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    expect(doll.target).toBe(s.b.id);
    place(s.b, far, 4.5);
    let ev = s.run(TICK_DT * 2);
    expect(of(ev, "effigy").map((e) => [e.phase, e.victim])).toEqual([["link", -1]]);
    expect(doll.target).toBe(-1);
    // Let go, it carries nothing: her drip flies through the wax, and nobody is hurt by it.
    const hp = s.b.hp;
    place(s.b, far, 4.5 + 3);
    s.press(0, "primary", doll.x, doll.z);
    ev = s.run(1);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id || e.target === doll.id)).toEqual([]);
    expect(of(ev, "projectileEnd").some((e) => e.reason === "hit" && Math.abs(e.x - doll.x) < 1)).toBe(false);
    expect(s.b.hp).toBe(hp);
    // Back in: taken again, for the time the effigy has left.
    place(s.b, near, 4.5);
    ev = s.run(TICK_DT * 2);
    expect(of(ev, "effigy").map((e) => [e.phase, e.victim])).toEqual([["link", s.b.id]]);
    s.press(0, "primary", doll.x, doll.z);
    expect(damageTo(s.run(0.8), s.b)).toBeCloseTo(drip.onHit.damage * effigy.share);
  });

  it("stands for the nearest enemy in its link: one who comes nearer takes the victim's place", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    expect(doll.target).toBe(s.b.id);
    place(s.b2!, -3.5, 4.5 + 2);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "effigy").map((e) => [e.phase, e.victim])).toEqual([["link", s.b2!.id]]);
    const hp = s.b.hp;
    const hp2 = s.b2!.hp;
    applyOnHit(ctxOf(s.state), doll, { damage: 8 }, s.a, doll.x - 1, doll.z);
    expect(s.b.hp).toBe(hp);
    expect(s.b2!.hp).toBeCloseTo(hp2 - 8 * effigy.share);
    // The new victim dead, it goes back to the one that is left.
    hurt(ctxOf(s.state), s.b2!, 1000, s.a, { exact: true });
    expect(of(s.run(TICK_DT * 2), "effigy").map((e) => [e.phase, e.victim])).toEqual([["link", s.b.id]]);
    expect(doll.dead).toBe(false);
  });

  it("holds on to a victim who goes under a veil within its link, but lets go of one lost in the fog", () => {
    const veiled = scene("gochu");
    place(veiled.a, -6, 4.5);
    place(veiled.b, near, 4.5);
    const doll = raise(veiled);
    veiled.press(1, "q", near + 3, 4.5);
    veiled.run(0.1);
    expect(hasStatus(veiled.b, "veil")).toBe(true);
    // (Out of her side's sight: further than the veil shows him from her and from the wax.)
    expect(visibleTo(veiled.state, 0, veiled.b)).toBe(false);
    expect(doll.target).toBe(veiled.b.id);
    const hp = veiled.b.hp;
    applyOnHit(ctxOf(veiled.state), doll, { damage: 8 }, veiled.a, doll.x - 1, doll.z);
    expect(veiled.b.hp).toBeCloseTo(hp - 8 * effigy.share);

    // Behind the concrete wall at x = 8, within its link but seen by nobody of hers: let go.
    const fog = scene();
    place(fog.a, 4, 0.5);
    place(fog.b, 6, 0.5);
    const wax = raise(fog, 6, 0.5);
    expect(wax.target).toBe(fog.b.id);
    place(fog.b, 10.5, 0.5);
    expect(Math.hypot(fog.b.x - wax.x, fog.b.z - wax.z)).toBeLessThan(effigy.link);
    fog.run(rules.vision.revealTime + 0.1);
    expect(visibleTo(fog.state, 0, fog.b)).toBe(false);
    expect(wax.target).toBe(-1);
  });

  it("a shove on it is the same shove on the victim where it stands: into the wall behind the victim it is a slam", () => {
    const s = scene();
    place(s.a, -2, 1.5);
    place(s.b, 5.5, 1.5);
    const doll = raise(s);
    expect(doll.target).toBe(s.b.id);
    const at = { x: doll.x, z: doll.z };
    const shove: OnHit = { damage: 8, knockback: { distance: 3.5, duration: 0.25 } };
    const ctx = ctxOf(s.state);
    expect(applyOnHit(ctx, doll, shove, s.a, doll.x - 1, doll.z)).toBe(true);
    expect(damageTo(ctx.events, s.b)).toBeCloseTo(shove.damage * effigy.share);
    expect(s.b.forced).not.toBeNull();
    const ev = s.run(0.4);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(hasStatus(s.b, "stun")).toBe(true);
    // The wax did not move.
    expect(doll.forced).toBeNull();
    expect({ x: doll.x, z: doll.z }).toEqual(at);
  });

  it("her ally's hits go through it as well", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    place(s.ally!, -6, 7);
    const doll = raise(s);
    s.press(2, "primary", doll.x, doll.z);
    const ev = s.run(1);
    expect(damageTo(ev, s.b)).toBeCloseTo(11 * effigy.share);
    expect(doll.hp).toBe(effigy.hp);
  });

  it("the victim's side breaks it by hitting it, and the victim feels nothing of that", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    const hp = { a: s.a.hp, b: s.b.hp };
    s.press(1, "primary", doll.x, doll.z);
    let ev = s.run(1);
    expect(doll.hp).toBeCloseTo(effigy.hp - 11);
    expect(damageTo(ev, doll)).toBeCloseTo(11);
    // A shove or a stun of theirs does nothing to wax: only the damage counts.
    const ctx = ctxOf(s.state);
    applyOnHit(ctx, doll, { damage: 5, knockback: { distance: 4, duration: 0.2 }, status: [{ id: "stun", duration: 1 }] }, s.b, doll.x + 1, doll.z);
    expect(doll.forced).toBeNull();
    expect(doll.status).toEqual({});
    expect(doll.hp).toBeCloseTo(effigy.hp - 16);
    hurt(ctx, doll, 50, s.b);
    expect(doll.dead).toBe(true);
    expect(of(ctx.events, "effigy").map((e) => e.phase)).toEqual(["break"]);
    expect(s.a.hp).toBe(hp.a);
    expect(s.b.hp).toBe(hp.b);
    // Broken, it carries nothing any more: her drip flies through where it stood.
    s.press(0, "primary", doll.x, doll.z);
    ev = s.run(0.8);
    expect(of(ev, "projectileEnd").some((e) => e.reason === "hit" && Math.abs(e.x - doll.x) < 1)).toBe(false);
  });

  it("is something to be slammed into: her side's throw into it hurts the victim only by the slam, the enemy's breaks wax", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    place(s.b, doll.x - 2.2, doll.z);
    knock(ctxOf(s.state), s.b, 1, 0, 3, 0.2, s.a);
    let ev = s.run(0.3);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBeCloseTo(rules.slam.damage);
    expect(doll.hp).toBe(effigy.hp);
    // Thrown into it by his own side (here: by himself), the body breaks wax as it would a crate.
    s.run(1);
    place(s.b, doll.x - 2.2, doll.z);
    knock(ctxOf(s.state), s.b, 1, 0, 3, 0.2, s.b);
    ev = s.run(0.3);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(doll.hp).toBe(effigy.hp - rules.impact.structureDamage);
  });

  it("burns down after its time, and ends when Tenebra dies; the victim's death only leaves it standing for nobody", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    expect(of(s.run(effigy.duration - 0.3), "effigy")).toEqual([]);
    expect(of(s.run(0.3), "effigy").map((e) => e.phase)).toEqual(["end"]);
    expect(doll.dead).toBe(true);

    const t = scene("grakk", "pyra");
    place(t.a, -6, 4.5);
    place(t.b, near, 4.5);
    const wax = raise(t);
    hurt(ctxOf(t.state), t.b, 1000, t.a, { exact: true });
    expect(of(t.run(TICK_DT * 2), "effigy").map((e) => [e.phase, e.victim])).toEqual([["link", -1]]);
    expect(wax.dead).toBe(false);
    hurt(ctxOf(t.state), t.a, 1000, t.b2!, { exact: true });
    expect(of(t.run(TICK_DT * 2), "effigy").map((e) => e.phase)).toEqual(["end"]);
    expect(wax.dead).toBe(true);
  });

  it("is no companion of hers: her Votives are still hers to set, and a broken effigy costs her nothing", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    expect(companionOf(s.state, s.a)).toBe(s.pet);
    expect(votivesOf(s)).not.toContain(doll);
    const energy = s.b.energy;
    hurt(ctxOf(s.state), doll, 50, s.b);
    // No kill energy, no wait.
    expect(s.b.energy).toBe(energy);
    expect(doll.respawn).toBe(0);
    expect(setVotives(s, 0, 9)).toHaveLength(ring.count);
  });
});

describe("Tenebra in a match", () => {
  it("continues identically from a JSON copy while her hexes are running", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    setVotives(s, 0, 9);
    raise(s);
    light(s);
    curse(s);
    s.press(0, "mobility", 0, 0);
    s.run(0.2);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const inputs = s.inputs.map(() => emptyInput());
    for (let i = 0; i < 300; i++) {
      step(s.state, inputs);
      step(copy, inputs);
    }
    expect(copy).toEqual(s.state);
  });

  it("a jinxed bot that sees it keeps to its basic attack until the jinx is off", () => {
    const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [{ champion: "wick", controller: "human" }, { champion: "pyra", controller: "bot", difficulty: "hard" }] });
    const inputs = [emptyInput(), null];
    for (let i = 0; i < (rules.countdown + 0.1) / TICK_DT; i++) step(state, inputs);
    const a = championOfTeam(state, 0);
    const b = championOfTeam(state, 1);
    place(a, 0, 4.5);
    place(b, 0, -1);
    b.energy = rules.energy.max;
    const ai = state.bots[b.slot]!;
    setStatus(b, "jinx", { time: 4, source: a.id, fizzle: hex.fizzle! });
    // It notices on the first tick; here the roll is set, so the test does not hang on the seed.
    step(state, inputs);
    expect(ai.jinxSeen).toBe(true);
    ai.jinxHold = true;
    const ev: SimEvent[] = [];
    for (let i = 0; i < 3.5 / TICK_DT; i++) ev.push(...step(state, inputs));
    expect(of(ev, "fizzle")).toEqual([]);
    expect(hasStatus(b, "jinx")).toBe(true);
    expect(fired(ev, b).every((id) => id === "pyra.fireBolt")).toBe(true);
    expect(fired(ev, b).length).toBeGreaterThan(0);
    // One that does not see it walks into it.
    setStatus(b, "jinx", { time: 6, source: a.id, fizzle: hex.fizzle! });
    ai.jinxHold = false;
    const next: SimEvent[] = [];
    for (let i = 0; i < 6 / TICK_DT && !of(next, "fizzle").length; i++) next.push(...step(state, inputs));
    expect(of(next, "fizzle")).toHaveLength(1);
    // Off, the bot has forgotten it.
    for (let i = 0; i < 10; i++) step(state, inputs);
    expect(ai.jinxSeen).toBe(false);
  });

  it("Tenebra's bot plays her kit in whole matches: the candle, the drip that feeds it, the jinx, the votives, the melt", () => {
    const seen = new Set<string>();
    let fed = 0;
    let bursts = 0;
    for (const foe of ["grakk", "pyra", "cairn"]) {
      const state = createMatch({ testGround: true, seed: 11, mode: "duel", players: [{ champion: "wick", controller: "bot" }, { champion: foe, controller: "bot" }] });
      const me = championOfTeam(state, 0);
      for (let t = 0; t < 75 / TICK_DT && state.phase !== "matchEnd"; t++) {
        for (const e of step(state, [null, null])) {
          if (e.t === "abilityFire" && e.unit === me.id) seen.add(e.abilityId);
          if (e.t === "doomFed" && e.source === me.id) fed++;
          if (e.t === "doomBurst" && e.source === me.id) bursts++;
        }
      }
    }
    for (const id of [drip.id, candle.id, jinx.id, melt.id, wick.abilities.companion!.id]) expect(seen.has(id), id).toBe(true);
    expect(fed).toBeGreaterThan(0);
    expect(bursts).toBeGreaterThan(0);
  }, 60_000);
});
