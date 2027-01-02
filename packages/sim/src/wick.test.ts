// Tenebra, the candle witch (docs/champions/tenebra.md): a drip that feeds her candle, a candle that burns out and heals her, a
// puddle that runs under the floor and roots where it rises, a seal that lights a candle on whoever strikes it, a jinx
// on the enemy's next button, a circle that must not be crossed, and an effigy through which her side strikes its victim.
import { describe, expect, it } from "vitest";
import { secondPressOf } from "./secondPress.ts";
import { pyra, rules, votive, wick, type AbilitySlot, type OnHit } from "@smash/content";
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
import { applyStatus, cleanse, setStatus } from "./status.ts";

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

/** Tenebra (slot 0) against `foe`, with `ally` beside her and Krom as the second enemy in a 2v2; everyone human and standing still. */
const QUARTER = rules.energy.commandCost;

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
  // A quarter of the bar in every hand: these tests are about the kit, not the opening (a round starts empty).
  for (const u of state.units) if (u.kind === "champion") u.energy = QUARTER;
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
if (drip.kind !== "projectile" || candle.kind !== "projectile" || shortWick.kind !== "projectile" || melt.kind !== "melt" || seal.kind !== "block" || jinx.kind !== "projectile" || effigy.kind !== "effigy" || command.kind !== "circle") {
  throw new Error("Tenebra's kit changed shape: these tests are written for three shots, a melt, a shield, an effigy and a circle");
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

/** Sends her Votives to (x, z) and waits until its circle has closed. */
function drawCircle(s: Scene, x: number, z: number): void {
  s.a.energy = rules.energy.max;
  s.press(0, "companion", x, z);
  s.until((ev) => of(ev, "companionCircle").length > 0);
  s.run(ring.closeTime + TICK_DT * 2);
  expect(s.pet.mode).toBe("circle");
  expect(s.pet.modeTime).toBeLessThan(ring.duration);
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
  it("leave room to walk out of the circle while it closes, and hold the jinx's silence to its budget", () => {
    // Whoever walks out at once is out before it closes.
    expect(ring.radius).toBeLessThan(ring.closeTime * rules.movement.speed);
    // A silence the enemy presses into: 2 s at most (the owner's call).
    expect(hex.fizzle!.silence).toBeLessThanOrEqual(2);
    // Her candle goes off on her rise and across her circle; the jinx leaves it be.
    expect(jinx.onHit.snuffsDoom).toBeFalsy();
    expect(melt.onRise.snuffsDoom).toBe(true);
    expect(ring.onCross.snuffsDoom).toBe(true);
    expect(shortDoom.duration).toBeLessThan(doom.duration);
    expect(shortDoom.amount).toBe(doom.amount);
    expect(shortDoom.drain).toBe(doom.drain);
    // Whoever lights it, it is the same candle: the seal's is the Hex Candle's, and fills it as the drips feed it.
    expect(seal.punish!.status).toEqual([doom]);
    expect(seal.punish!.fillsDoom).toEqual(feed);
    // Nothing reaches the puddle: it is no wisp to be hit on the way.
    expect(melt.invulnerable).not.toBe(false);
  });
});

describe("Hex Candle: a clock over the head", () => {
  it("warns once in the last 0.6 s of either candle, independently of its initial duration", () => {
    for (const spec of [doom, shortDoom]) {
      const s = scene();
      light(s, s.b, spec);
      expect(of(s.run(spec.duration - 0.65), "doomWarning")).toHaveLength(0);
      expect(of(s.run(0.1), "doomWarning")).toEqual([{ t: "doomWarning", unit: s.b.id, source: s.a.id }]);
      const rest = s.run(0.7);
      expect(of(rest, "doomWarning")).toHaveLength(0);
      expect(of(rest, "doomBurst")).toHaveLength(1);
    }
  });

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
    expect(of(ev, "doomBurst")[0]).toMatchObject({ unit: s.b.id, source: s.a.id, snuffed: false, fed: 0 });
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
    statusOf(s.b, "doom")!.fed = feed.times;
    s.a.hp = s.a.maxHp - 40;
    s.a.healCap = s.a.maxHp;
    const ev = s.run(doom.duration + 0.2);
    // The burst says how many times it was fed: the view throws that much more wax back to her.
    expect(of(ev, "doomBurst").map((e) => e.fed)).toEqual([feed.times]);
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
    expect(of(ev, "doomWarning")).toHaveLength(0);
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

  it("rises at her Votives when they are out within reach, and where she is when they are too far", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, 0, -12);
    drawCircle(s, 3, 4.5);
    s.press(0, "mobility", 0, 0);
    const ev = s.run(melt.duration + 0.1);
    expect(of(ev, "rise")[0]).toMatchObject({ atCompanion: true });
    expect(Math.hypot(s.a.x - 3, s.a.z - 4.5)).toBeLessThan(0.1);

    const far = scene();
    place(far.a, -4, 4.5);
    place(far.b, 0, -12);
    drawCircle(far, 3, 4.5);
    place(far.a, -12, 4.5);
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
  if (seal.kind !== "block") return;
  /** Tenebra at (-6, 4.5) sets her seal toward +x (where the other one stands) and holds it. */
  const raiseSeal = (s: Scene) => {
    place(s.a, -6, 4.5);
    s.a.face = Math.PI / 2;
    s.press(0, "q", 0, 4.5);
    s.run((seal.castTime ?? 0) + TICK_DT * 2);
    expect(hasStatus(s.a, "block")).toBe(true);
  };

  it("lets her walk behind it, slowly, for its time", () => {
    const s = scene();
    place(s.b, 12, -12);
    raiseSeal(s);
    s.inputs[0]!.move = { x: 0, z: 1 };
    s.run(seal.duration - 0.2);
    const walked = s.a.z - 4.5;
    expect(walked).toBeGreaterThan(0);
    expect(walked).toBeLessThan((seal.duration - 0.2) * rules.movement.speed * seal.moveMultiplier + 0.05);
    expect(hasStatus(s.a, "block")).toBe(true);
    s.run(0.4);
    expect(hasStatus(s.a, "block")).toBe(false);
  });

  it("stops a shot from in front and lights her candle on whoever fired it, however far it stood; it is not spent", () => {
    const s = scene();
    place(s.b, 8, 4.5);
    raiseSeal(s);
    const hp = s.a.hp;
    const ctx = ctxOf(s.state);
    expect(hurt(ctx, s.a, 20, s.b, { from: s.b, shot: true })).toBe(false);
    expect(s.a.hp).toBe(hp);
    expect(of(ctx.events, "shieldBlock")[0]).toMatchObject({ unit: s.a.id, attacker: s.b.id, blow: false });
    expect(statusOf(s.b, "doom")).toMatchObject({ amount: burst, source: s.a.id });
    expect(statusOf(s.b, "doom")!.fed ?? 0).toBe(0);
    // Still up: the next hit stops too, and fills the candle the first one lit.
    expect(hasStatus(s.a, "block")).toBe(true);
    expect(hurt(ctx, s.a, 20, s.b, { from: s.b, shot: true })).toBe(false);
    expect(statusOf(s.b, "doom")!.fed).toBe(feed.times);
  });

  it("fills a candle already burning on whoever strikes it: every feed left at once, and its clock runs on", () => {
    const s = scene();
    place(s.b, 0, 4.5);
    raiseSeal(s);
    light(s);
    applyOnHit(ctxOf(s.state), s.b, drip.onHit, s.a, s.b.x - 1, s.b.z);
    const left = statusOf(s.b, "doom")!.time;
    const ctx = ctxOf(s.state);
    hurt(ctx, s.a, 10, s.b, { from: s.b });
    const lit = statusOf(s.b, "doom")!;
    expect(lit.fed).toBe(feed.times);
    expect(lit.amount).toBe(burst + feed.times * feed.damage);
    expect(lit.time).toBeLessThanOrEqual(left);
    expect(of(ctx.events, "doomFed").map((e) => e.fed)).toEqual([feed.times]);
  });

  it("a hit from behind lands, and lights nothing", () => {
    const s = scene();
    place(s.b, -12, 4.5);
    raiseSeal(s);
    expect(hurt(ctxOf(s.state), s.a, 10, s.b, { from: s.b, shot: true })).toBe(true);
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
    expect(hasStatus(s.b, "doom")).toBe(false);
  });

  it("a ground strike comes from below it: no candle", () => {
    const s = scene();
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

  it("leaves her candle burning on its bearer: it is the rise and the circle that set it off", () => {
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

describe("Votives: a circle that must not be crossed", () => {
  it("stuns the enemy who walks out over its line, and breaks", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    drawCircle(s, 0, 4.5);
    expect(s.pet.ringed).toEqual([s.b.id]);
    s.inputs[1]!.move = { x: 1, z: 0 };
    const ev = s.until((e) => of(e, "circleBreak").length > 0, 1);
    // Where the line was, for the view to snap it there.
    expect(of(ev, "circleBreak")[0]).toMatchObject({ unit: s.pet.id, target: s.b.id, radius: ring.radius });
    expect(statusTime(s.b, "stun")).toBeCloseTo(ring.onCross.status![0]!.duration, 1);
    expect(s.b.x).toBeGreaterThan(ring.radius - 0.2);
    expect(s.b.x).toBeLessThan(ring.radius + 0.3);
    expect(s.pet.dead).toBe(true);
    // Broken, not killed: no wait before it can be sent again beyond its command's own.
    expect(s.pet.respawn).toBe(0);
    expect(damageTo(ev, s.b)).toBe(0);
  });

  it("stuns the enemy who walks in, the same", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 5, 4.5);
    drawCircle(s, 0, 4.5);
    expect(s.pet.ringed).toEqual([]);
    s.inputs[1]!.move = { x: -1, z: 0 };
    const ev = s.until((e) => of(e, "circleBreak").length > 0, 1);
    expect(of(ev, "circleBreak")[0]).toMatchObject({ target: s.b.id });
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("sets off her candle on whoever crosses it: the burst and its heal, now", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    drawCircle(s, 0, 4.5);
    light(s);
    s.a.hp = s.a.maxHp - 40;
    s.a.healCap = s.a.maxHp;
    s.inputs[1]!.move = { x: 1, z: 0 };
    const ev = s.until((e) => of(e, "circleBreak").length > 0, 1);
    expect(of(ev, "doomBurst")[0]).toMatchObject({ unit: s.b.id, snuffed: true });
    expect(damageTo(ev, s.b)).toBeCloseTo(burst);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id).map((e) => e.amount)).toEqual([burst * drain]);
    expect(hasStatus(s.b, "doom")).toBe(false);
    expect(hasStatus(s.b, "stun")).toBe(true);
    // It went off once: nothing is left to burn down.
    expect(of(s.run(doom.duration), "doomBurst")).toEqual([]);
  });

  it("a candle that is not hers stays lit across it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    drawCircle(s, 0, 4.5);
    setStatus(s.b, "doom", { time: 5, amount: 9, source: s.b.id });
    s.inputs[1]!.move = { x: 1, z: 0 };
    const ev = s.until((e) => of(e, "circleBreak").length > 0, 1);
    expect(of(ev, "doomBurst")).toEqual([]);
    expect(hasStatus(s.b, "doom")).toBe(true);
  });

  it("is free to leave while it closes", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", 0, 4.5);
    s.until((ev) => of(ev, "companionCircle").length > 0);
    s.inputs[1]!.move = { x: 1, z: 0 };
    const ev = s.run(ring.closeTime + 0.4);
    expect(of(ev, "circleBreak")).toEqual([]);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(s.b.x).toBeGreaterThan(ring.radius);
    expect(s.pet.dead).toBe(false);
    expect(s.pet.mode).toBe("circle");
  });

  it("a body thrown across its line counts", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    drawCircle(s, 0, 4.5);
    knock(ctxOf(s.state), s.b, 1, 0, 4, 0.2, s.a);
    const ev = s.run(0.3);
    expect(of(ev, "circleBreak")[0]).toMatchObject({ target: s.b.id });
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("a leap over its line does not: Grakk leaps in untouched, and is caught walking out", () => {
    const s = scene("grakk");
    place(s.a, -8, 4.5);
    place(s.b, 5, 4.5);
    drawCircle(s, 0, 4.5);
    s.press(1, "mobility", 0.5, 4.5);
    const ev = s.run(0.9);
    expect(of(ev, "leapLand").map((e) => e.unit)).toEqual([s.b.id]);
    expect(of(ev, "circleBreak")).toEqual([]);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(s.pet.dead).toBe(false);
    expect(s.pet.ringed).toEqual([s.b.id]);
    s.inputs[1]!.move = { x: 1, z: 0 };
    expect(of(s.until((e) => of(e, "circleBreak").length > 0, 1), "circleBreak")[0]).toMatchObject({ target: s.b.id });
  });

  it("a leap out of it is not a crossing either, nor is a blink", () => {
    const s = scene("grakk");
    place(s.a, -8, 4.5);
    place(s.b, 0.5, 4.5);
    drawCircle(s, 0, 4.5);
    s.press(1, "mobility", 6, 4.5);
    const ev = s.run(1);
    expect(of(ev, "leapLand")).toHaveLength(1);
    expect(of(ev, "circleBreak")).toEqual([]);
    expect(s.pet.ringed).toEqual([]);

    const t = scene("pyra");
    place(t.a, -8, 4.5);
    place(t.b, 0.5, 4.5);
    drawCircle(t, 0, 4.5);
    t.press(1, "mobility", 6, 4.5);
    const blink = t.run(0.6);
    expect(of(blink, "blink").map((e) => e.unit)).toEqual([t.b.id]);
    expect(of(blink, "circleBreak")).toEqual([]);
    expect(t.pet.ringed).toEqual([]);
  });

  it("is gone with the Votives: broken, or when its time is up", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    drawCircle(s, 0, 4.5);
    hurt(ctxOf(s.state), s.pet, s.pet.hp, s.b);
    expect(s.pet.dead).toBe(true);
    s.inputs[1]!.move = { x: 1, z: 0 };
    const ev = s.run(1);
    expect(of(ev, "circleBreak")).toEqual([]);
    expect(hasStatus(s.b, "stun")).toBe(false);

    const t = scene();
    place(t.a, -6, 4.5);
    place(t.b, 0, 4.5);
    drawCircle(t, 0, 4.5);
    const out = t.run(ring.duration + 0.1);
    expect(of(out, "companionLeave").map((e) => e.unit)).toEqual([t.pet.id]);
    expect(of(out, "circleBreak")).toEqual([]);
    expect(t.pet.dead).toBe(true);
  });

  it("blocks nothing: a shot of the enemy's flies through the circle, and a body walks through its line once it is broken", () => {
    const s = scene("pyra");
    place(s.a, -6, 9);
    place(s.b, 4.5, 4.5);
    drawCircle(s, 0, 4.5);
    // Past the Votives in the middle (it is a companion, and stops a shot like any), across the circle.
    s.press(1, "primary", -4.5, 2.5);
    const ev = s.run(1.2);
    expect(of(ev, "projectileEnd").map((e) => e.reason)).toEqual(["expired"]);
  });

  it("a Hex Candle shot at the Votives is stamped on whoever the circle holds", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, 1.6, 5.8);
    // The second enemy stands outside the circle.
    place(s.b2!, 3.5, 2);
    drawCircle(s, 0, 4.5);
    s.press(0, "secondary", s.pet.x, s.pet.z);
    const ev = s.until((e) => of(e, "companionInteract").length > 0, 1.5);
    expect(of(ev, "companionInteract")[0]).toMatchObject({ kind: "stamp", unit: s.pet.id });
    expect(statusOf(s.b, "doom")).toMatchObject({ amount: burst, source: s.a.id });
    expect(damageTo(ev, s.b)).toBeCloseTo(candle.onHit.damage);
    expect(hasStatus(s.b2!, "doom")).toBe(false);
    // The shot ended on the Votives, which are unharmed and still holds its circle.
    expect(s.state.projectiles).toEqual([]);
    expect(s.pet.hp).toBe(votive.hp);
    expect(s.pet.mode).toBe("circle");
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
    expect(s.state.stats.players[0]!.ultimateEnergy).toBe(rules.energy.max);
    // Solid, like a companion lying as cover.
    expect(hitsSolid(s.state, doll.x, doll.z, 0.2)).toBe(true);
  });

  it("refunds the ultimate in the table too when the target leaves during the wind-up", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", s.b.x, s.b.z);
    s.run(TICK_DT);
    expect(s.a.cast?.slot).toBe("ultimate");
    place(s.b, far, 4.5);
    s.run(effigy.castTime! + 0.1);
    expect(s.doll.dead).toBe(true);
    expect(s.a.energy).toBe(rules.energy.max);
    expect(s.state.stats.players[0]!.ultimateEnergy).toBe(0);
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

  const leaves = effigy.onLeave.status!.find((st) => st.id === "stun")!;
  const phases = (ev: SimEvent[]) => of(ev, "effigy").map((e) => [e.phase, e.victim]);

  it("keeps its victim on foot while it stands: [ground] is on for all of it, a cleanse does not rid them of it, and it goes with the wax", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    expect(hasStatus(s.b, "ground")).toBe(true);
    // No leap out.
    s.press(1, "mobility", near + 6, 4.5);
    expect(fired(s.run(0.2), s.b)).toEqual([]);
    cleanse(ctxOf(s.state), s.b);
    expect(hasStatus(s.b, "ground")).toBe(false);
    s.run(TICK_DT * 2);
    expect(hasStatus(s.b, "ground")).toBe(true);
    hurt(ctxOf(s.state), doll, effigy.hp, s.b);
    expect(doll.dead).toBe(true);
    expect(hasStatus(s.b, "ground")).toBe(false);
  });

  it("leaves a longer [ground] of somebody else's on when it goes", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    applyStatus(ctxOf(s.state), s.b, { id: "ground", duration: effigy.duration + 2 }, { source: s.a });
    hurt(ctxOf(s.state), doll, effigy.hp, s.b);
    expect(hasStatus(s.b, "ground")).toBe(true);
  });

  it("a victim who walks out of its link is hurt and stunned, and the effigy is gone", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    const hp = s.b.hp;
    s.inputs[1]!.move = { x: 1, z: 0 };
    const ev = s.until((e) => of(e, "effigy").length > 0, 1);
    expect(phases(ev)).toEqual([["snap", s.b.id]]);
    expect(Math.hypot(s.b.x - doll.x, s.b.z - doll.z)).toBeGreaterThan(effigy.link);
    expect(s.b.hp).toBeCloseTo(hp - effigy.onLeave.damage);
    expect(of(ev, "damage").find((e) => e.target === s.b.id)?.source).toBe(s.a.id);
    expect(statusOf(s.b, "stun")?.time).toBeCloseTo(leaves.duration, 1);
    expect(hasStatus(s.b, "ground")).toBe(false);
    expect(doll.dead).toBe(true);
    // Once: nothing more comes of it, and her drip flies through where it stood.
    s.inputs[1]!.move = { x: 0, z: 0 };
    s.press(0, "primary", doll.x, doll.z);
    const later = s.run(0.8);
    expect(phases(later)).toEqual([]);
    expect(of(later, "projectileEnd").some((e) => e.reason === "hit" && Math.abs(e.x - doll.x) < 1)).toBe(false);
  });

  it("shoved out through the wax, the victim has left it too", () => {
    const s = scene();
    place(s.a, -9, 4.5);
    place(s.b, -6.5 + effigy.link - 1, 4.5);
    const doll = raise(s);
    applyOnHit(ctxOf(s.state), doll, { damage: 0, knockback: { distance: 3, duration: 0.2 } }, s.a, doll.x - 1, doll.z);
    const ev = s.run(0.3);
    expect(phases(ev)).toEqual([["snap", s.b.id]]);
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("a victim in the air is asked where it lands", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    const leap = (x1: number) => {
      s.b.leap = { slot: "mobility", x0: s.b.x, z0: 4.5, x1, z1: 4.5, t: 0, duration: 0.4, pad: true };
    };
    // Out over the line and not down yet: nothing. Down outside: it has left.
    leap(far + 1);
    expect(phases(s.run(0.3))).toEqual([]);
    expect(doll.dead).toBe(false);
    expect(phases(s.run(0.3))).toEqual([["snap", s.b.id]]);
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("holds the one it took: an enemy who comes nearer is not taken, and may walk out freely", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    place(s.b2!, -3.5, 4.5 + 2);
    expect(phases(s.run(TICK_DT * 2))).toEqual([]);
    expect(doll.target).toBe(s.b.id);
    expect(hasStatus(s.b2!, "ground")).toBe(false);
    const hp2 = s.b2!.hp;
    applyOnHit(ctxOf(s.state), doll, { damage: 8 }, s.a, doll.x - 1, doll.z);
    place(s.b2!, -12, -9);
    expect(phases(s.run(TICK_DT * 2))).toEqual([]);
    expect(s.b2!.hp).toBe(hp2);
    expect(doll.dead).toBe(false);
  });

  it("holds a victim her side no longer sees, under a veil or behind a wall", () => {
    const veiled = scene("gochu");
    place(veiled.a, -6, 4.5);
    place(veiled.b, near, 4.5);
    const doll = raise(veiled);
    veiled.press(1, "q", near, 4.5);
    veiled.run(0.1);
    expect(hasStatus(veiled.b, "veil")).toBe(true);
    expect(doll.target).toBe(veiled.b.id);
    const hp = veiled.b.hp;
    applyOnHit(ctxOf(veiled.state), doll, { damage: 8 }, veiled.a, doll.x - 1, doll.z);
    expect(veiled.b.hp).toBeCloseTo(hp - 8 * effigy.share);

    // Behind the concrete wall at x = 8, within its link but seen by nobody of hers: held all the same.
    const fog = scene();
    place(fog.a, 4, 0.5);
    place(fog.b, 6, 0.5);
    const wax = raise(fog, 6, 0.5);
    place(fog.b, 10.5, 0.5);
    expect(Math.hypot(fog.b.x - wax.x, fog.b.z - wax.z)).toBeLessThan(effigy.link);
    fog.run(rules.vision.revealTime + 0.1);
    expect(visibleTo(fog.state, 0, fog.b)).toBe(false);
    expect(wax.dead).toBe(false);
    expect(wax.target).toBe(fog.b.id);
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

  const bolt = pyra.abilities.primary;
  if (bolt?.kind !== "projectile") throw new Error("expected Fire Bolt");

  it("her ally's hits go through it as well", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    place(s.ally!, -6, 7);
    const doll = raise(s);
    s.press(2, "primary", doll.x, doll.z);
    const ev = s.run(1);
    expect(damageTo(ev, s.b)).toBeCloseTo(bolt.onHit.damage * effigy.share);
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
    expect(doll.hp).toBeCloseTo(effigy.hp - bolt.onHit.damage);
    expect(damageTo(ev, doll)).toBeCloseTo(bolt.onHit.damage);
    // A shove or a stun of theirs does nothing to wax: only the damage counts.
    const ctx = ctxOf(s.state);
    applyOnHit(ctx, doll, { damage: 5, knockback: { distance: 4, duration: 0.2 }, status: [{ id: "stun", duration: 1 }] }, s.b, doll.x + 1, doll.z);
    expect(doll.forced).toBeNull();
    expect(doll.status).toEqual({});
    expect(doll.hp).toBeCloseTo(effigy.hp - bolt.onHit.damage - 5);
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

  it("burns down after its time, and ends with Tenebra's death or its victim's: whoever it held goes free, unharmed", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    expect(of(s.run(effigy.duration - 0.3), "effigy")).toEqual([]);
    const hp = s.b.hp;
    expect(of(s.run(0.3), "effigy").map((e) => e.phase)).toEqual(["end"]);
    expect(doll.dead).toBe(true);
    expect(s.b.hp).toBe(hp);
    expect(hasStatus(s.b, "ground")).toBe(false);
    expect(hasStatus(s.b, "stun")).toBe(false);

    const t = scene("grakk", "pyra");
    place(t.a, -6, 4.5);
    place(t.b, near, 4.5);
    const wax = raise(t);
    hurt(ctxOf(t.state), t.b, 1000, t.a, { exact: true });
    expect(of(t.run(TICK_DT * 2), "effigy").map((e) => [e.phase, e.victim])).toEqual([["end", t.b.id]]);
    expect(wax.dead).toBe(true);

    const u = scene("grakk", "pyra");
    place(u.a, -6, 4.5);
    place(u.b, near, 4.5);
    const last = raise(u);
    hurt(ctxOf(u.state), u.a, 1000, u.b2!, { exact: true });
    expect(of(u.run(TICK_DT * 2), "effigy").map((e) => e.phase)).toEqual(["end"]);
    expect(last.dead).toBe(true);
    expect(hasStatus(u.b, "ground")).toBe(false);
  });

  it("is no companion of hers: her Votives are still hers to send, and a broken effigy costs her nothing", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, near, 4.5);
    const doll = raise(s);
    expect(companionOf(s.state, s.a)).toBe(s.pet);
    const energy = s.b.energy;
    hurt(ctxOf(s.state), doll, 50, s.b);
    // No kill energy, no wait.
    expect(s.b.energy).toBe(energy);
    expect(doll.respawn).toBe(0);
    drawCircle(s, 0, 4.5);
    expect(s.pet.dead).toBe(false);
  });
});

describe("Tenebra in a match", () => {
  it("continues identically from a JSON copy while her hexes are running", () => {
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    drawCircle(s, 0, 4.5);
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

  it("Tenebra's bot plays her kit in whole matches: the candle, the drip that feeds it, the jinx, the circle, the melt", () => {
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
