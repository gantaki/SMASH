// Jana, the magpie with a double (docs/champions/jana.md): a Double that repeats her shots and pops on any hit, a Pincer
// that shoves along each feather's own flight, a Switch that trades places, a Fake Out that turns a hit into a popped
// double, a Lure that walks the enemy to the Double, and a Hall of Mirrors. A double is a unit of the sim (a companion
// that passes for its champion); telling them apart is what the kit denies the other side, not the sim.
import { describe, expect, it } from "vitest";
import { double, feint, rules, type AbilitySlot } from "@smash/content";
import {
  TICK_DT,
  buildObstacles,
  centerHold,
  championOfTeam,
  companionOf,
  createMatch,
  daisRadius,
  doublesOf,
  emptyInput,
  hasStatus,
  isDouble,
  isImmaterial,
  resetCompanion,
  runBotMatch,
  seemsChampion,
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
import { applyOnHit, hittables, hurt } from "./combat.ts";
import { applyStatus, statusOf } from "./status.ts";

const kit = feint.abilities;
const cmd = double.command;
if (cmd.kind !== "double" || kit.mobility!.kind !== "switch" || kit.q!.kind !== "fakeOut" || kit.ultimate!.kind !== "mirrors" || kit.primary!.kind !== "projectile" || kit.secondary!.kind !== "projectile" || kit.e!.kind !== "projectile") {
  throw new Error("Jana's kit is not what this file tests");
}
const SWITCH = kit.mobility;
const FAKE = kit.q;
const HALL = kit.ultimate;
const FEATHER = kit.primary;
const PINCER = kit.secondary;
const LURE = kit.e;

interface Scene {
  state: MatchState;
  /** Jana (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  /** The Double: the companion her command sends. */
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

/**
 * Jana (slot 0) at (0, 6) against `foe` at (0, 0), both human and standing still, on a bare floor (no obstacles, no
 * orb) unless `bare` is false.
 */
const QUARTER = rules.energy.commandCost;

function scene(foe = "grakk", bare = true, seed = 5): Scene {
  const players = [
    { champion: "feint", controller: "human" as const },
    { champion: foe, controller: "human" as const },
  ];
  const state = createMatch({ testGround: true, seed, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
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
  state.orb.nextAt = 1e9;
  place(s.a, 0, 6);
  place(s.b, 0, 0);
  s.inputs[0]!.aim = { x: 0, z: 0 };
  s.inputs[1]!.aim = { x: 0, z: 6 };
  return s;
}

/** The Double as if it had been sent and had arrived: standing at (x, z), repeating her. */
function stand(s: Scene, x: number, z: number, time = cmd.kind === "double" ? cmd.duration : 0): CompanionUnit {
  resetCompanion(s.pet, s.a);
  Object.assign(s.pet, { x, z, tx: x, tz: z, mode: "double", modeTime: time, echo: cmd.kind === "double" ? cmd.damage : 0 });
  return s.pet;
}

describe("the Double (the `double` command)", () => {
  it("summoned, she splits in two: she and it step to either side of where she stood, then it stands for its time and is gone", () => {
    const s = scene();
    expect(s.pet.dead).toBe(true);
    // Six units behind her: the Double, and one for every other double the kit can have out at once.
    expect(s.state.units.filter((u) => u.kind === "companion" && u.owner === s.a.id)).toHaveLength(1 + cmd.spares);
    const split = cmd.split!;
    expect(split).toBeDefined();
    // She aims along +x: the two step apart along z.
    s.press(0, "companion", 30, 6);
    const summoned = s.run(TICK_DT);
    expect(s.pet.dead).toBe(false);
    expect(s.a.energy).toBe(QUARTER - kit.companion!.energyCost!);
    expect(isDouble(s.state, s.pet)).toBe(true);
    expect(seemsChampion(s.state, s.pet)).toBe(true);
    // It comes out of her, not beside her.
    expect(of(summoned, "companionSummon")[0]).toMatchObject({ x: 0, z: 6 });
    // On the way: mirror images of each other round where she stood, across her aim.
    s.run(split.time / 2);
    expect(Math.abs(s.a.z - 6)).toBeGreaterThan(0.2);
    expect(s.pet.z - 6).toBeCloseTo(-(s.a.z - 6), 1);
    expect(s.a.x).toBeCloseTo(0, 5);
    expect(s.pet.x).toBeCloseTo(0, 5);
    s.run(split.time / 2 + 0.1);
    // Each a step to its side, and no further.
    expect(Math.abs(s.a.z - 6)).toBeCloseTo(split.distance, 1);
    expect(s.pet.z - 6).toBeCloseTo(-(s.a.z - 6), 5);
    expect(s.pet.mode).toBe("double");
    expect(s.a.scurry).toBeNull();
    // Both faced her aim all along.
    expect(Math.sin(s.pet.face)).toBeGreaterThan(0.95);
    // It stands turned to her aim.
    s.inputs[0]!.aim = { x: -20, z: 6 };
    s.run(1);
    expect(Math.sin(s.pet.face)).toBeLessThan(-0.95);
    // Its step, then its time standing: about 1.3 s have gone by.
    s.run(split.time + cmd.duration - 1.3 - 0.2);
    expect(s.pet.dead).toBe(false);
    const gone = s.run(0.4);
    expect(s.pet.dead).toBe(true);
    expect(of(gone, "companionLeave")).toHaveLength(1);
    // Not killed: nothing to wait out but the command's own cooldown.
    expect(s.pet.respawn).toBe(0);
  });

  it("split: which side she takes is drawn by lot, so the step does not tell which one is real", () => {
    const sides = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const s = scene("grakk", true, seed);
      s.press(0, "companion", 30, 6);
      s.run(0.5);
      sides.add(Math.sign(s.a.z - 6));
      expect(Math.sign(s.pet.z - 6)).toBe(-Math.sign(s.a.z - 6));
    }
    expect([...sides].sort()).toEqual([-1, 1]);
  });

  it("split: both are immaterial through the step, its first and last moment aside", () => {
    const s = scene();
    const frames = kit.companion!.kind === "companionCommand" ? kit.companion!.immaterial! : null;
    expect(frames).not.toBeNull();
    s.press(0, "companion", 30, 6);
    s.run(TICK_DT);
    s.run(cmd.split!.time / 2 - TICK_DT);
    expect(isImmaterial(s.a)).toBe(true);
    expect(isImmaterial(s.pet)).toBe(true);
    // A shot or a blow meanwhile finds neither: nothing hurts either, nor stuns the copy.
    const ctx = ctxOf(s.state);
    expect(hittables(ctx, 1)).not.toContain(s.a);
    expect(hittables(ctx, 1)).not.toContain(s.pet);
    hurt(ctx, s.a, 10, s.b);
    hurt(ctx, s.pet, 10, s.b);
    applyStatus(ctx, s.pet, { id: "stun", duration: 2 }, { source: s.b });
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.pet.dead).toBe(false);
    expect(hasStatus(s.pet, "stun")).toBe(false);
    s.run(cmd.split!.time);
    // Standing apart: both can be hit again, and the copy pops on a touch.
    expect(isImmaterial(s.a)).toBe(false);
    expect(isImmaterial(s.pet)).toBe(false);
    hurt(ctxOf(s.state), s.pet, 1, s.b);
    expect(s.pet.dead).toBe(true);
  });

  it("split: both step the shorter of the two clear steps, so neither stops before the other", () => {
    const s = scene();
    // A stone a little way off one side: one step has 0.4 m of room, the other a full step.
    s.state.obstacles = buildObstacles([{ kind: "stone", x: 0, z: 6 + s.a.radius + 0.4 + 1, radius: 1 }], () => s.state.nextId++);
    s.press(0, "companion", 30, 6);
    s.run(0.5);
    const mine = Math.abs(s.a.z - 6);
    const its = Math.abs(s.pet.z - 6);
    expect(mine).toBeGreaterThan(0.2);
    expect(mine).toBeLessThan(cmd.split!.distance - 0.3);
    expect(its).toBeCloseTo(mine, 5);
    expect(s.pet.mode).toBe("double");
  });

  it("split: a press during her own wind-up waits it out, and one while she is rooted is refused", () => {
    const s = scene();
    s.press(0, "secondary", 0, 0);
    s.run(PINCER.castTime! - 0.2);
    expect(s.a.cast?.slot).toBe("secondary");
    s.press(0, "companion", 30, 6);
    s.run(TICK_DT);
    expect(s.pet.dead).toBe(true);
    // (The wind-up, then the moment after it.)
    s.run(0.2);
    expect(s.pet.dead).toBe(true);
    s.run(0.4);
    expect(s.pet.dead).toBe(false);
    expect(Math.abs(s.a.z - 6)).toBeGreaterThan(0.5);

    const r = scene();
    applyStatus(ctxOf(r.state), r.a, { id: "root", duration: 2 }, { source: r.b });
    r.press(0, "companion", 30, 6);
    const ev = r.run(TICK_DT);
    expect(r.pet.dead).toBe(true);
    expect(of(ev, "pressDenied")[0]).toMatchObject({ slot: "companion", reason: "blocked" });
  });

  it("repeats her Quick Feather from where it stands, at her cursor, at the same moment, for half the damage", () => {
    const s = scene();
    const d = stand(s, 5, 3);
    s.press(0, "primary", 0, 0);
    const events = s.run(1);
    const shots = of(events, "projectileSpawn").filter((e) => e.abilityId === FEATHER.id);
    expect(shots.map((e) => e.owner).sort()).toEqual([s.a.id, d.id].sort());
    // Fired from where each stands.
    const mine = shots.find((e) => e.owner === d.id)!;
    expect(Math.hypot(mine.x - d.x, mine.z - d.z)).toBeLessThan(1.2);
    const hits = of(events, "damage").filter((e) => e.target === s.b.id);
    expect(hits.map((e) => e.amount).sort()).toEqual([FEATHER.onHit.damage * cmd.damage, FEATHER.onHit.damage].sort());
    // Credited to her.
    expect(hits.every((e) => e.source === s.a.id)).toBe(true);
  });

  it("repeats nothing else: not her Lure, not her Switch, not her Fake Out", () => {
    const s = scene();
    const d = stand(s, 5, 3);
    s.press(0, "e", 0, 0);
    const events = s.run(1);
    expect(of(events, "projectileSpawn").map((e) => e.owner)).toEqual([s.a.id]);
    s.press(0, "q", 0, 0);
    expect(of(s.run(0.3), "projectileSpawn")).toHaveLength(0);
    expect(d.dead).toBe(false);
  });

  it("is popped by any hit, a zone's tick as much as a blow; a touch that deals nothing does not; nothing is earned by it", () => {
    const s = scene("pyra");
    // (Off the dais, which pays by itself.)
    place(s.b, 0, -14);
    const d = stand(s, 0, -9);
    const energy = s.b.energy;
    // Pyra's Fire Bolt at "her".
    s.press(1, "primary", 0, -9);
    const events = s.run(0.8);
    expect(d.dead).toBe(true);
    const pop = of(events, "doublePop");
    expect(pop).toHaveLength(1);
    expect(pop[0]).toMatchObject({ unit: d.id, by: s.b.id });
    // No damage number, no kill: no energy for the hit or for the pop, and no wait before the next Double.
    expect(of(events, "damage").filter((e) => e.target === d.id)).toHaveLength(0);
    expect(of(events, "companionDeath")).toHaveLength(0);
    expect(s.b.energy).toBe(energy);
    expect(d.respawn).toBe(0);

    stand(s, 0, -9);
    // A lullaby's kind of touch: no damage, no pop.
    expect(applyOnHit(ctxOf(s.state), d, { damage: 0 }, s.b, 0, 0)).toBe(true);
    expect(d.dead).toBe(false);
    // A burn's or a zone's tick: popped.
    hurt(ctxOf(s.state), d, 1, s.b, { dot: true });
    expect(d.dead).toBe(true);
  });

  it("leaves when she dies", () => {
    const s = scene();
    const d = stand(s, 5, 3);
    hurt(ctxOf(s.state), s.a, 1000, s.b);
    expect(s.a.dead).toBe(true);
    s.run(TICK_DT * 2);
    expect(d.dead).toBe(true);
  });
});

describe("Pincer", () => {
  it("shoves along its flight, and the Double's copy along its own: a Double behind the enemy throws them toward her", () => {
    const s = scene();
    // The Double behind the enemy and nearer to it: its feather arrives first, flying toward Jana.
    stand(s, 0, -4);
    s.press(0, "secondary", 0, 0);
    const events = s.run(1.5);
    const hits = of(events, "damage").filter((e) => e.target === s.b.id);
    expect(hits.map((e) => e.amount)).toEqual([PINCER.onHit.damage * cmd.damage, PINCER.onHit.damage]);
    // Thrown the Double's way (toward her), once: her own feather hits on the way and does not throw them back.
    expect(s.b.x).toBeCloseTo(0, 5);
    expect(s.b.z).toBeCloseTo(PINCER.onHit.knockback!.distance, 1);
  });

  it("shoves a target once a press: the first feather to arrive shoves, the other only hits", () => {
    const s = scene();
    // The Double beside her, a little further from the enemy: her feather arrives first.
    stand(s, 1.5, 6);
    s.press(0, "secondary", 0, 0);
    const events = s.run(1.5);
    const hits = of(events, "damage").filter((e) => e.target === s.b.id);
    expect(hits.map((e) => e.amount)).toEqual([PINCER.onHit.damage, PINCER.onHit.damage * cmd.damage]);
    expect(s.b.x).toBeCloseTo(0, 5);
    expect(s.b.z).toBeCloseTo(-PINCER.onHit.knockback!.distance, 1);
  });

  it("alone, shoves as any shove shot does", () => {
    const s = scene();
    s.press(0, "secondary", 0, 0);
    s.run(1.5);
    expect(s.b.z).toBeCloseTo(-PINCER.onHit.knockback!.distance, 1);
  });
});

describe("Switch", () => {
  it("with a Double out, she and it trade places at once", () => {
    const s = scene();
    const d = stand(s, 7, -2);
    s.press(0, "mobility", 0, 0);
    const events = s.run(SWITCH.castTime! + 0.05);
    expect([s.a.x, s.a.z]).toEqual([7, -2]);
    expect([d.x, d.z]).toEqual([0, 6]);
    expect(d.dead).toBe(false);
    expect(of(events, "swap")).toMatchObject([{ unit: s.a.id, other: d.id, x: 0, z: 6, toX: 7, toZ: -2 }]);
    // It was not a blink to the eye: no blink is announced.
    expect(of(events, "blink")).toHaveLength(0);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(SWITCH.cooldown - 0.2);
    // The Double goes on standing where she stood, for the time it had left.
    s.run(1);
    expect([d.x, d.z]).toEqual([0, 6]);
  });

  it("without one, blinks no further than its reach and leaves a still image that does not shoot, pops on a hit and fades", () => {
    const s = scene();
    s.press(0, "mobility", -20, 6);
    const events = s.run(SWITCH.castTime! + 0.05);
    expect(s.a.x).toBeCloseTo(-SWITCH.maxRange, 5);
    expect(s.a.z).toBeCloseTo(6, 5);
    const images = doublesOf(s.state, s.a);
    expect(images).toHaveLength(1);
    const image = images[0]!;
    expect(image.id).not.toBe(s.pet.id);
    expect([image.x, image.z, image.echo]).toEqual([0, 6, 0]);
    expect(of(events, "doublePlace")).toMatchObject([{ unit: image.id, x: 0, z: 6 }]);
    // It does not repeat her (her shot goes once the moment after the Switch is over: rules.afterCast).
    s.press(0, "primary", 0, 0);
    expect(of(s.run(rules.afterCast.other + 0.4), "projectileSpawn").map((e) => e.owner)).toEqual([s.a.id]);
    // It lasts its second and no longer.
    s.run(SWITCH.image - 0.6 - rules.afterCast.other);
    expect(image.dead).toBe(false);
    s.run(0.3);
    expect(image.dead).toBe(true);

    // The next one is hit before it fades: popped.
    s.a.cooldowns.mobility = 0;
    place(s.a, 0, 6);
    s.press(0, "mobility", -20, 6);
    s.run(SWITCH.castTime! + 0.05);
    const next = doublesOf(s.state, s.a)[0]!;
    hurt(ctxOf(s.state), next, 5, s.b);
    expect(next.dead).toBe(true);
  });

  it("is mobility: a root forbids it", () => {
    const s = scene();
    stand(s, 7, -2);
    s.a.status.root = { time: 2, total: 2, amount: 0, fading: false, source: -1, slot: null, tick: 0 };
    s.press(0, "mobility", 0, 0);
    s.run(0.4);
    expect([s.a.x, s.a.z]).toEqual([0, 6]);
  });
});

describe("Fake Out", () => {
  /** Every counter takes a tenth of a second to raise (rules.counter), then it is up. */
  const RAISE = (FAKE.castTime ?? 0) + TICK_DT;

  it("in the stance no button of hers works, R included; once it is over they all do", () => {
    const s = scene();
    s.a.energy = rules.energy.max;
    s.press(0, "q", 0, 0);
    s.run(RAISE);
    const idle = { ...s.a.cooldowns };
    for (const slot of ["primary", "secondary", "mobility", "e", "companion", "ultimate"] as const) {
      s.press(0, slot, 0, 0);
      const ev = s.run(TICK_DT * 2);
      expect(ev.filter((e) => (e.t === "castStart" || e.t === "abilityFire") && e.unit === s.a.id), slot).toHaveLength(0);
      expect(s.a.cooldowns[slot], slot).toBe(idle[slot]);
    }
    expect(s.a.fakeOut).not.toBeNull();
    expect(s.a.energy).toBe(rules.energy.max);
    s.run(FAKE.duration);
    expect(s.a.fakeOut).toBeNull();
    s.press(0, "primary", 0, 0);
    expect(of(s.run(0.1), "castStart")).toHaveLength(1);
  });

  it("with a Double out, the hit pops her: no damage, no status; she stands where the Double stood, and it is spent", () => {
    const s = scene();
    const d = stand(s, 7, -2);
    s.press(0, "q", 0, 0);
    s.run(RAISE);
    expect(s.a.fakeOut).not.toBeNull();
    const ctx = ctxOf(s.state);
    const landed = applyOnHit(ctx, s.a, { damage: 20, status: [{ id: "stun", duration: 1 }], knockback: { distance: 3, duration: 0.2 } }, s.b, s.b.x, s.b.z);
    expect(landed).toBe(false);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(hasStatus(s.a, "stun")).toBe(false);
    expect(s.a.forced).toBeNull();
    expect([s.a.x, s.a.z]).toEqual([7, -2]);
    expect(d.dead).toBe(true);
    expect(s.a.fakeOut).toBeNull();
    // The pop is where she was hit.
    expect(of(ctx.events, "doublePop")).toMatchObject([{ unit: d.id, x: 0, z: 6 }]);
    expect(of(ctx.events, "fakeOut")).toMatchObject([{ unit: s.a.id, attacker: s.b.id, double: d.id, x: 0, z: 6, toX: 7, toZ: -2 }]);
    // Once: the next hit lands.
    expect(hurt(ctxOf(s.state), s.a, 20, s.b)).toBe(true);
    expect(s.a.hp).toBe(s.a.maxHp - 20);
  });

  it("without one, he steps toward his aim under a veil, as Gochu's steam hides", () => {
    const s = scene();
    s.press(0, "q", 5, 6);
    s.run(RAISE);
    const ctx = ctxOf(s.state);
    expect(hurt(ctx, s.a, 20, s.b, { from: { x: 0, z: 0 } })).toBe(false);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.a.x).toBeCloseTo(FAKE.step, 5);
    expect(s.a.z).toBeCloseTo(6, 5);
    expect(statusOf(s.a, "veil")?.time).toBeCloseTo(FAKE.veil.duration, 5);
    expect(of(ctx.events, "fakeOut")).toMatchObject([{ unit: s.a.id, double: -1, x: 0, z: 6 }]);
    // Unseen from afar and from right beside her alike; and it runs out.
    expect(visibleTo(s.state, s.b.team, s.a)).toBe(false);
    place(s.b, s.a.x + 1, s.a.z);
    expect(visibleTo(s.state, s.b.team, s.a)).toBe(false);
    place(s.b, 0, 0);
    s.run(FAKE.veil.duration + 0.1);
    expect(hasStatus(s.a, "veil")).toBe(false);
    expect(visibleTo(s.state, s.b.team, s.a)).toBe(true);
  });

  it("turns only a direct hit: a ground strike, a burn or a slam lands, and the stance runs out by itself", () => {
    const s = scene();
    s.press(0, "q", 0, 0);
    s.run(RAISE);
    expect(hurt(ctxOf(s.state), s.a, 10, s.b, { ground: true })).toBe(true);
    expect(hurt(ctxOf(s.state), s.a, 5, s.b, { dot: true })).toBe(true);
    expect(s.a.hp).toBe(s.a.maxHp - 15);
    expect(s.a.fakeOut).not.toBeNull();
    // She stands still in it, as in every counter.
    s.inputs[0]!.move = { x: 1, z: 0 };
    const x = s.a.x;
    s.run(0.5);
    expect(s.a.x).toBeCloseTo(x, 5);
    s.inputs[0]!.move = { x: 0, z: 0 };
    s.run(FAKE.duration - 0.5);
    expect(s.a.fakeOut).toBeNull();
    expect(hurt(ctxOf(s.state), s.a, 10, s.b)).toBe(true);
  });

  it("Double Bluff: the one that pops leaves a cloud that blinds the enemies in it", () => {
    const s = scene();
    const cloud = FAKE.ex!.kind === "fakeOut" ? FAKE.ex!.cloud! : undefined;
    expect(cloud).toBeDefined();
    stand(s, 7, -2);
    // The attacker next to her, inside the cloud.
    place(s.b, 0, 6 - (cloud!.radius - 1));
    s.press(0, "q", 0, 0, true);
    s.run(RAISE);
    expect(s.a.energy).toBe(QUARTER - rules.energy.exCost);
    const ctx = ctxOf(s.state);
    expect(hurt(ctx, s.a, 20, s.b)).toBe(false);
    const blind = statusOf(s.b, "blind");
    expect(blind).toMatchObject({ amount: cloud!.status[0]!.amount, source: s.a.id });
    expect(blind!.time).toBeCloseTo(cloud!.status[0]!.duration, 5);
    expect(of(ctx.events, "puff")).toMatchObject([{ x: 0, z: 6, radius: cloud!.radius }]);
    // The plain stance leaves none.
    const t = scene();
    stand(t, 7, -2);
    place(t.b, 0, 4);
    t.press(0, "q", 0, 0);
    t.run(RAISE);
    hurt(ctxOf(t.state), t.a, 20, t.b);
    expect(hasStatus(t.b, "blind")).toBe(false);
  });
});

describe("Lure", () => {
  const lured = LURE.onHit.status!.find((x) => x.id === "lure")!;

  it("walks the enemy toward the Double, whatever its player wants, and it can do nothing else; then it is over", () => {
    const s = scene();
    const d = stand(s, 6, 0);
    s.press(0, "e", 0, 0);
    // Timed from the moment the feather lands, so the windows below do not depend on its flight.
    for (let i = 0; i < 120 && !hasStatus(s.b, "lure"); i++) s.run(TICK_DT);
    expect(statusOf(s.b, "lure")).toMatchObject({ source: s.a.id });
    // Its player pulls away, aims and presses: none of it counts.
    s.inputs[1]!.move = { x: -1, z: 0 };
    s.press(1, "primary", 0, 6);
    s.run(0.5);
    expect(s.b.cast).toBeNull();
    expect(s.b.x).toBeGreaterThan(2);
    expect(Math.abs(s.b.z)).toBeLessThan(0.2);
    expect(Math.sin(s.b.face)).toBeGreaterThan(0.9);
    // It stops when it gets to the Double (as a run stops: a step late), and does not walk on past it.
    s.run(0.5);
    expect(s.b.x).toBeGreaterThan(4);
    expect(s.b.x).toBeLessThan(d.x);
    expect(Math.hypot(s.b.vx, s.b.vz)).toBeLessThan(0.01);
    s.run(0.2);
    expect(hasStatus(s.b, "lure")).toBe(false);
    // Its player's again.
    const x = s.b.x;
    s.run(0.3);
    expect(s.b.x).toBeLessThan(x);
  });

  it("without a Double, walks them toward her", () => {
    const s = scene();
    s.press(0, "e", 0, 0);
    s.run(LURE.castTime! + 0.3);
    expect(hasStatus(s.b, "lure")).toBe(true);
    s.run(0.4);
    expect(s.b.z).toBeGreaterThan(1.5);
    expect(Math.abs(s.b.x)).toBeLessThan(0.2);
    // The whole of it is short hard control (the control budget's rule 1).
    expect(lured.duration).toBeLessThanOrEqual(1.2);
  });

  it("is control: an unstoppable enemy is not lured", () => {
    const s = scene();
    s.b.status.unstoppable = { time: 3, total: 3, amount: 0, fading: false, source: -1, slot: null, tick: 0 };
    s.press(0, "e", 0, 0);
    s.run(LURE.castTime! + 0.3);
    expect(hasStatus(s.b, "lure")).toBe(false);
  });
});

describe("Hall of Mirrors", () => {
  /** The ring's places round (0, 0), in its order. */
  const ring = Array.from({ length: HALL.count }, (_, k) => {
    const angle = (k * 2 * Math.PI) / HALL.count;
    return { x: Math.sin(angle) * HALL.radius, z: Math.cos(angle) * HALL.radius };
  });
  const near = (u: { x: number; z: number }, p: { x: number; z: number }) => Math.hypot(u.x - p.x, u.z - p.z) < 1e-6;

  /** The hall cast round (0, 0) from (0, 8), the cursor moved to the ring's place `k` while it winds up. */
  function hall(s: Scene, k: number): SimEvent[] {
    place(s.a, 0, 8);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    const events = s.run(HALL.castTime! / 2);
    s.inputs[0]!.aim = { ...ring[k]! };
    events.push(...s.run(HALL.castTime! / 2 + 0.05));
    return events;
  }

  it("stands five of her on a ring round the point of the press; she takes the place nearest her cursor", () => {
    const s = scene();
    place(s.b, 0, -14);
    const events = hall(s, 1);
    // (The whole bar; a moment on the dais since.)
    expect(s.a.energy).toBeLessThan(1);
    expect(near(s.a, ring[1]!)).toBe(true);
    const copies = doublesOf(s.state, s.a);
    expect(copies).toHaveLength(HALL.count - 1);
    for (const k of [0, 2, 3, 4]) expect(copies.some((c) => near(c, ring[k]!)), `place ${k}`).toBe(true);
    for (const c of copies) expect(c.echo).toBe(HALL.damage);
    const e = of(events, "mirrors");
    expect(e).toHaveLength(1);
    expect(e[0]!.units).toHaveLength(HALL.count);
    expect(e[0]!.units[1]).toBe(s.a.id);
    // They stand for its time and are gone.
    s.run(HALL.duration - 0.2);
    expect(doublesOf(s.state, s.a)).toHaveLength(HALL.count - 1);
    s.run(0.3);
    expect(doublesOf(s.state, s.a)).toHaveLength(0);
    expect(s.a.mirrors).toBe(0);
  });

  it("skips a place inside something solid", () => {
    const s = scene();
    place(s.b, 0, -14);
    s.state.obstacles = buildObstacles([{ kind: "stone", x: ring[3]!.x, z: ring[3]!.z, radius: 1 }], () => s.state.nextId++);
    const events = hall(s, 1);
    expect(doublesOf(s.state, s.a)).toHaveLength(HALL.count - 2);
    expect(doublesOf(s.state, s.a).some((c) => near(c, ring[3]!))).toBe(false);
    expect(of(events, "mirrors")[0]!.units).toHaveLength(HALL.count - 1);
    // Aimed at the place that is not there, she takes the nearest that is.
    const t = scene();
    place(t.b, 0, -14);
    t.state.obstacles = buildObstacles([{ kind: "stone", x: ring[3]!.x, z: ring[3]!.z, radius: 1 }], () => t.state.nextId++);
    hall(t, 3);
    expect(near(t.a, ring[2]!) || near(t.a, ring[4]!)).toBe(true);
  });

  it("its copies repeat her shots for a quarter of the damage, and each pops on a hit", () => {
    const s = scene();
    hall(s, 1);
    s.press(0, "primary", 0, 0);
    const events = s.run(1);
    expect(of(events, "projectileSpawn")).toHaveLength(HALL.count);
    const hits = of(events, "damage").filter((e) => e.target === s.b.id).map((e) => e.amount);
    expect(hits.sort()).toEqual([...Array(HALL.count - 1).fill(FEATHER.onHit.damage * HALL.damage), FEATHER.onHit.damage].sort());
    const copy = doublesOf(s.state, s.a)[0]!;
    hurt(ctxOf(s.state), copy, 3, s.b);
    expect(copy.dead).toBe(true);
    expect(doublesOf(s.state, s.a)).toHaveLength(HALL.count - 2);
  });

  it("while it stands, Switch is back after a second and trades with the copy nearest the cursor", () => {
    const s = scene();
    place(s.b, 0, -14);
    hall(s, 1);
    const copy = doublesOf(s.state, s.a).find((c) => near(c, ring[3]!))!;
    s.run(rules.afterCast.other);
    s.press(0, "mobility", ring[3]!.x, ring[3]!.z);
    s.run(SWITCH.castTime! + 0.05);
    expect(near(s.a, ring[3]!)).toBe(true);
    expect(near(copy, ring[1]!)).toBe(true);
    expect(s.a.cooldowns.mobility).toBeLessThanOrEqual(HALL.switchCooldown);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(HALL.switchCooldown - 0.2);
    // After the hall it is the long cooldown again.
    s.run(HALL.duration);
    stand(s, 0, 0);
    s.press(0, "mobility", 0, 0);
    s.run(SWITCH.castTime! + 0.05);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(SWITCH.cooldown - 0.2);
  });
});

describe("a double is not a champion for the rules", () => {
  it("does not hold or contest the dais", () => {
    const s = scene("grakk", false);
    const r = daisRadius(s.state);
    expect(r).toBeGreaterThan(0);
    // The Double alone on the dais, she and the enemy off it: nobody holds it.
    place(s.a, 0, r + 4);
    place(s.b, r + 4, 0);
    stand(s, 0, 0);
    expect(centerHold(s.state)).toMatchObject({ team: -1, contested: false, holders: [] });
    // The enemy steps on beside it: theirs, uncontested.
    place(s.b, 1.5, 0);
    expect(centerHold(s.state)).toMatchObject({ team: s.b.team, contested: false });
    const energy = s.a.energy;
    s.run(1);
    expect(s.a.energy).toBe(energy);
  });

  it("takes no shard and is not healed", () => {
    const s = scene("grakk", false);
    const shard = s.state.shards.find((x) => x.kind === "health")!;
    shard.alive = true;
    const d = stand(s, shard.x, shard.z);
    s.run(0.2);
    expect(shard.alive).toBe(true);
    expect(d.hp).toBe(d.maxHp);
    expect(hasStatus(d, "regen")).toBe(false);
  });
});

describe("what the other side is told about a double", () => {
  it("the fog hides it like any unit; in the open it is seen", () => {
    const s = scene("grakk", false);
    // A concrete wall stands at x = 8 along z: the enemy on one side, the Double on the other, she far away.
    place(s.a, -14, 0);
    place(s.b, 5, 0);
    const d = stand(s, 11, 0);
    expect(visibleTo(s.state, s.b.team, d)).toBe(false);
    place(d, 5, 5);
    expect(visibleTo(s.state, s.b.team, d)).toBe(true);
    // It is an eye of her side, like any companion: she sees what it sees.
    place(d, 5, 3);
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(true);
  });

  it("the state holds the truth (a companion, by its def), as it does for a unit in the fog: hiding it is the viewer's job", () => {
    const s = scene();
    const d = stand(s, 5, 3);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const sent = copy.units.find((u) => u.id === d.id)!;
    expect(sent).toMatchObject({ kind: "companion", def: double.id, owner: s.a.id, echo: cmd.damage });
    // Nothing in what happens says more than that: the events name units, never which is real.
    s.press(0, "primary", 0, 0);
    const events = s.run(0.5);
    for (const e of events) expect(JSON.stringify(e)).not.toMatch(/real|isDouble|decoy/);
  });
});

describe("what hunts champions is fooled by a double", () => {
  it("a Hound pounces on it as on a champion, and pops it", () => {
    const s = scene("borza");
    place(s.a, 0, 14);
    const d = stand(s, 0, 5);
    s.press(1, "companion", 0, 5);
    const events = s.run(1.5);
    expect(d.dead).toBe(true);
    expect(of(events, "doublePop")).toHaveLength(1);
  });

  it("a Ticker runs at it and goes off on it", () => {
    const s = scene("tally");
    place(s.a, 0, 14);
    const d = stand(s, 0, 5);
    s.press(1, "companion", 1.5, 5);
    const events = s.run(3);
    expect(of(events, "companionChase").some((e) => e.target === d.id)).toBe(true);
    expect(d.dead).toBe(true);
  });
});

describe("bots", () => {
  it("cannot tell which is real: one of those it sees is taken for her by lot, and drawn again when a double is gone", () => {
    const picks = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: "feint", controller: "human" }, { champion: "pyra", controller: "bot", difficulty: "hard" }] });
      const inputs = [emptyInput(), emptyInput()];
      for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
      state.obstacles = [];
      const a = championOfTeam(state, 0);
      const b = championOfTeam(state, 1);
      place(a, -3, 6);
      place(b, 0, -2);
      const d = companionOf(state, a)!;
      resetCompanion(d, a);
      Object.assign(d, { x: 3, z: 6, tx: 3, tz: 6, mode: "double", modeTime: 6, echo: 0.5 });
      step(state, inputs);
      const ai = state.bots[1]!;
      expect([a.id, d.id]).toContain(ai.doublePick);
      picks.add(ai.doublePick === a.id ? "her" : "double");
      // It aims at the one it took.
      const taken = ai.doublePick === a.id ? a : d;
      expect(Math.hypot(b.aim.x - taken.x, b.aim.z - taken.z)).toBeLessThan(3);
      const pick = ai.doublePick;
      for (let i = 0; i < 10; i++) step(state, inputs);
      if (!d.dead) expect(ai.doublePick).toBe(pick);
      // The double gone, there is nothing to choose between.
      d.dead = true;
      step(state, inputs);
      expect(ai.doublePick).toBe(-1);
    }
    expect([...picks].sort()).toEqual(["double", "her"]);
    // (Two dozen matches set up: seconds on a loaded runner.)
  }, 30_000);

  it("play her: a bot sends the Double, throws both feathers and the Lure, and a match runs to its end", () => {
    const fired = new Set<string>();
    let pops = 0;
    // Two matches: in one the bot may play only the EX of a button (seed 3: Fake Out only as EX).
    for (const seed of [3, 4]) {
      const result = runBotMatch({
        seed,
        champions: ["feint", "grakk"],
        maxSeconds: 150,
        onEvent: (e) => {
          if (e.t === "abilityFire" && e.abilityId.startsWith("feint.")) fired.add(e.abilityId);
          if (e.t === "doublePop") pops++;
        },
      });
      expect(result.ticks).toBeGreaterThan(0);
    }
    // (Not the Hall of Mirrors: whether a match fills her bar and then gives her the moment is the match's own course.
    // The bot's press of it has its own scene below.)
    for (const id of [FEATHER.id, PINCER.id, LURE.id, kit.companion!.id, SWITCH.id, FAKE.id]) expect(fired, id).toContain(id);
    expect(pops).toBeGreaterThan(0);
    // (A whole bot match: a few seconds on a loaded runner.)
  }, 30_000);

  it("with her bar full and an enemy in its reach, a bot raises the Hall of Mirrors round them and takes a place on the ring", () => {
    const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "feint", controller: "bot", difficulty: "hard" }, { champion: "grakk", controller: "human" }] });
    const inputs = [emptyInput(), emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    state.obstacles = [];
    const f = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(f, 0, 0);
    place(foe, 0, 6);
    let raised = false;
    for (let i = 0; i < Math.round(12 / TICK_DT) && !raised; i++) {
      // The bar is kept full (her EX spends it) and the enemy on its feet: only the press is looked at.
      f.energy = rules.energy.max;
      foe.hp = foe.maxHp;
      f.hp = f.maxHp;
      raised = step(state, inputs).some((e) => e.t === "abilityFire" && e.abilityId === HALL.id);
    }
    // (The enemy stands still, and a ranged bot then hangs back at the edge of her feathers' reach, a little past
    // the ring's own: it is raised from there all the same.)
    expect(raised).toBe(true);
    // Round the enemy, not round herself: they are inside the ring.
    const hall = doublesOf(state, f).filter((u) => !u.dead && u.mode === "double");
    expect(hall.length).toBeGreaterThan(0);
    for (const u of [f, ...hall]) expect(Math.hypot(u.x - foe.x, u.z - foe.z)).toBeLessThan(HALL.radius * 2);
  });
});
