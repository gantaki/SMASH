// Chanchu, the toad swallower (docs/champions/chanchu.md): a mouth that holds one thing at a time (a shot, a crate, an ally, his
// Tadpole), a tongue that fills it, a stance that swallows what comes at him, a rider whose bubble takes its host's
// damage, and a Big Gulp that takes everybody in front of him inside. Everything about "inside" is in mouth.ts.
import { describe, expect, it } from "vitest";
import { arena, grakk, gulp, rules, tadpole, type AbilitySlot, type ObstacleDef, type ProjectileAbility } from "@smash/content";
import {
  TICK_DT,
  abilityBlocked,
  buildObstacles,
  centerHold,
  championOfTeam,
  companionOf,
  createMatch,
  emptyInput,
  hasStatus,
  kitAbility,
  riderOf,
  statusOf,
  statusStrength,
  step,
  visibleTo,
  watchers,
  type ChampionUnit,
  type CompanionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { hittables, hurt } from "./combat.ts";
import { applyStatus } from "./status.ts";

interface Scene {
  state: MatchState;
  /** Chanchu (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  /** Chanchu's ally (team 0), in a 2v2; undefined in a duel. */
  ally?: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
  ctx(): Ctx;
}

/**
 * Chanchu (slot 0) against `foe`, with `ally` beside him in a 2v2 when given; everyone human and standing still, on a
 * bare floor (`obstacles` puts things on it). Chanchu stands at (0, 4.5) and looks along +x.
 */
function scene(foe = "grakk", ally?: string, obstacles: readonly ObstacleDef[] = []): Scene {
  const players = [
    { champion: "gulp", controller: "human" as const },
    { champion: foe, controller: "human" as const },
    ...(ally
      ? [
          { champion: ally, controller: "human" as const },
          { champion: "cairn", controller: "human" as const },
        ]
      : []),
  ];
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const a = championOfTeam(state, 0);
  const s: Scene = {
    state,
    a,
    b: state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 1)!,
    ally: ally ? state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 2) : undefined,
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
    ctx: () => ({ state, events: [], rng: createRng(1), dt: TICK_DT }),
  };
  s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  state.obstacles = buildObstacles(obstacles, () => state.nextId++);
  state.orb.nextAt = 1e9;
  place(a, 0, 4.5);
  a.face = Math.PI / 2;
  inputs[0]!.aim = { x: 6, z: 4.5 };
  place(s.b, 6, 4.5);
  s.b.face = -Math.PI / 2;
  inputs[1]!.aim = { x: 0, z: 4.5 };
  if (s.ally) {
    place(s.ally, 3, 6.5);
    const far = state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!;
    place(far, -14, -8);
  }
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const healOf = (ev: SimEvent[], u: { id: number }) => of(ev, "heal").filter((e) => e.unit === u.id).reduce((sum, e) => sum + e.amount, 0);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((sum, e) => sum + e.amount, 0);

const mouth = gulp.mouth!;
const spitball = gulp.abilities.primary!;
const tongue = gulp.abilities.secondary!;
const flop = gulp.abilities.mobility!;
const openWide = gulp.abilities.q!;
const hitchhiker = flop.ex!;
const bog = gulp.abilities.e!;
const bigGulp = gulp.abilities.ultimate!;
const ride = tadpole.command;
if (spitball.kind !== "projectile" || tongue.kind !== "projectile" || !tongue.tongue || flop.kind !== "leap" || openWide.kind !== "maw" || hitchhiker.kind !== "leap" || !hitchhiker.hitch || bog.kind !== "groundAoe" || bigGulp.kind !== "gulp" || ride.kind !== "ride") {
  throw new Error("Chanchu's kit changed shape: these tests are written for a shot, a tongue, a leap and its EX, a maw, a delayed circle, a gulp and a rider");
}
const spit = mouth.spit;
const tug = tongue.onHit.knockback!;
/** From the press of the Tongue to the moment it has reached something `far` meters away, and a little more. */
const lick = (far: number) => tongue.castTime! + far / tongue.speed + 0.1;

/** Puts a crate at (3, 4.5) into his mouth with the Tongue. */
function swallowCrate(s: Scene): void {
  s.press(0, "secondary", 3, 4.5);
  s.run(lick(3));
  expect(s.a.mouth?.content.kind).toBe("crate");
}

/** Sends the Tadpole to the champion at (x, z) and waits until it rides. */
function sendTadpole(s: Scene, x: number, z: number): void {
  s.a.energy = rules.energy.max;
  s.press(0, "companion", x, z);
  s.run(1.2);
  expect(s.pet.dead).toBe(false);
  expect(s.pet.mode).toBe("ride");
}

describe("Spitball and Belly Flop: data on kinds that were there", () => {
  it("the Spitball hits for its damage and a short fading slow: spit sticks", () => {
    const s = scene();
    const sticky = spitball.onHit.status![0]!;
    expect(sticky).toMatchObject({ id: "slow", amount: 0.4, duration: 0.3, fading: true });
    s.press(0, "primary", s.b.x, s.b.z);
    const ev = s.run(spitball.castTime! + 6 / spitball.speed + 0.05);
    expect(damageTo(ev, s.b)).toBe(spitball.onHit.damage);
    expect(statusOf(s.b, "slow")).toMatchObject({ fading: true, amount: sticky.amount, total: sticky.duration });
    expect(statusStrength(s.b, "slow")).toBeLessThan(sticky.amount!);
    s.run(sticky.duration);
    expect(hasStatus(s.b, "slow")).toBe(false);
  });

  it("the Spitball is a wide one: it catches who stands a body and more off its line, and a wall he stands against", () => {
    const shoot = (off: number, obstacles?: Parameters<typeof buildObstacles>[0]) => {
      const s = scene("grakk", undefined, obstacles);
      place(s.b, 6, 4.5 + off);
      s.press(0, "primary", 6, 4.5);
      const ev = s.run(spitball.castTime! + spitball.range / spitball.speed + 0.1);
      return { reason: of(ev, "projectileEnd")[0]!.reason, damage: damageTo(ev, s.b) };
    };
    // Off the line, a body (0.7 m) and the shot's own breadth away: just inside, just outside.
    const edge = grakk.stats.radius + spitball.radius;
    expect(shoot(edge - 0.1)).toEqual({ reason: "hit", damage: spitball.onHit.damage });
    expect(shoot(edge + 0.1)).toEqual({ reason: "expired", damage: 0 });
    // Along a wall whose face is nearer than its breadth it goes nowhere; a step off it, it flies past.
    const wall = (gap: number) => [{ kind: "concrete" as const, x: 3, z: 4.5 + gap + 0.5, halfWidth: 4, halfDepth: 0.5, rotDeg: 0 }];
    expect(shoot(0, wall(spitball.radius - 0.02)).reason).toBe("blocked");
    expect(shoot(0, wall(spitball.radius + 0.02))).toEqual({ reason: "hit", damage: spitball.onHit.damage });
  });

  it("the Belly Flop throws everyone under it straight away from where he lands: into something solid it is a slam", () => {
    const s = scene("grakk", undefined, [{ kind: "stone", x: 9.5, z: 4.5, radius: 1 }]);
    // He comes down a step short of the enemy, who stands 1.8 m in front of the pillar's face.
    s.press(0, "mobility", 5, 4.5);
    const ev = s.run(flop.duration + 0.5);
    expect(of(ev, "leapLand")).toHaveLength(1);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBe(flop.landing.onHit.damage + rules.slam.damage);
  });
});

describe("Hitchhiker (Belly Flop's EX)", () => {
  const hitch = hitchhiker.kind === "leap" ? hitchhiker.hitch! : undefined!;
  /** Chanchu with his ally a step behind him and the enemy far off; he leaps 8 m along +x with the EX. */
  const dive = (allyAt: { x: number; z: number } = { x: -1, z: 4.5 }) => {
    const s = scene("grakk", "pyra");
    place(s.b, 6, -10);
    place(s.ally!, allyAt.x, allyAt.z);
    s.a.energy = rules.energy.exCost;
    s.press(0, "mobility", 20, 4.5, true);
    return s;
  };

  it("takes the allies within 2 m along in his mouth, 8 m, and sets them down beside him; he and they land with a shield of 20", () => {
    const s = dive();
    const ev = s.run(TICK_DT * 3);
    expect(s.a.leap).not.toBeNull();
    expect(s.a.energy).toBeLessThan(1);
    expect(s.ally!.inside).toBe(s.a.id);
    expect(s.a.leap!.riders).toEqual([s.ally!.id]);
    expect(of(ev, "swallow")).toMatchObject([{ unit: s.a.id, what: "ally", target: s.ally!.id }]);
    // Carried with him, out of reach.
    s.run(hitchhiker.duration / 2);
    expect(s.ally!.x).toBe(s.a.x);
    expect(hittables(s.ctx(), s.b.team)).not.toContain(s.ally);
    const landed = s.run(hitchhiker.duration / 2 + 0.1);
    expect(of(landed, "leapLand").filter((e) => e.unit === s.a.id)).toHaveLength(1);
    expect(s.a.x).toBeCloseTo(hitchhiker.maxRange, 1);
    expect(hitchhiker.maxRange).toBe(flop.maxRange + 1);
    expect(s.ally!.inside).toBe(-1);
    expect(Math.hypot(s.ally!.x - s.a.x, s.ally!.z - s.a.z)).toBeLessThan(s.a.radius + s.ally!.radius + 0.3);
    for (const u of [s.a, s.ally!]) expect(statusStrength(u, "shield")).toBe(hitch.status[0]!.amount);
  });

  it("leaves an ally further than 2 m where it stands, and still shields him", () => {
    const s = dive({ x: -3.5, z: 4.5 });
    s.run(hitchhiker.duration + 0.15);
    expect(s.ally!.inside).toBe(-1);
    expect(s.ally!.x).toBe(-3.5);
    expect(statusStrength(s.a, "shield")).toBe(hitch.status[0]!.amount);
    expect(hasStatus(s.ally!, "shield")).toBe(false);
  });

  it("with his mouth full it takes nobody along; the plain Belly Flop never does, and gives no shield", () => {
    const s = scene("grakk", "pyra", [{ kind: "crate", x: 3, z: 4.5, radius: 0.75, hp: 40 }]);
    place(s.b, 6, -10);
    place(s.ally!, -1, 4.5);
    swallowCrate(s);
    s.run(rules.afterCast.other);
    s.a.energy = rules.energy.exCost;
    s.press(0, "mobility", 20, 4.5, true);
    s.run(TICK_DT * 3);
    expect(s.a.leap).not.toBeNull();
    expect(s.ally!.inside).toBe(-1);

    const plain = scene("grakk", "pyra");
    place(plain.b, 6, -10);
    place(plain.ally!, -1, 4.5);
    plain.press(0, "mobility", 20, 4.5);
    plain.run(TICK_DT * 3);
    expect(plain.ally!.inside).toBe(-1);
    plain.run(flop.duration + 0.1);
    expect(plain.a.x).toBeCloseTo(flop.maxRange, 1);
    expect(hasStatus(plain.a, "shield")).toBe(false);
  });

  it("gives its shield only to its own landing: a jump pad's throw afterwards gives none", () => {
    const s = dive();
    s.run(hitchhiker.duration + 0.15);
    expect(statusStrength(s.a, "shield")).toBe(hitch.status[0]!.amount);
    s.run(2.1);
    expect(hasStatus(s.a, "shield")).toBe(false);
    // Thrown as a pad throws (slot "mobility", no blow) while the EX is still the slot's version in play.
    expect(s.a.ex).toContain("mobility");
    s.a.leap = { slot: "mobility", x0: s.a.x, z0: s.a.z, x1: s.a.x - 4, z1: s.a.z, t: 0, duration: 0.4, pad: true };
    s.run(0.5);
    expect(s.a.leap).toBeNull();
    expect(hasStatus(s.a, "shield")).toBe(false);
  });

  it("cut short in the air, it lets its riders out where it is", () => {
    const s = dive();
    s.run(TICK_DT * 3);
    expect(s.ally!.inside).toBe(s.a.id);
    s.a.leap = null;
    s.run(TICK_DT * 2);
    expect(s.ally!.inside).toBe(-1);
    expect(hasStatus(s.ally!, "shield")).toBe(false);
  });
});

describe("Tongue", () => {
  it("drags the first enemy on its way toward him: its damage, and 4 m back along the tongue", () => {
    const s = scene();
    s.press(0, "secondary", s.b.x, s.b.z);
    const ev = s.run(lick(6) + tug.duration + 0.1);
    expect(damageTo(ev, s.b)).toBe(tongue.onHit.damage);
    expect(s.b.x).toBeCloseTo(6 - tug.distance, 1);
    expect(s.b.z).toBeCloseTo(4.5, 3);
    expect(s.a.mouth).toBeNull();
  });

  it("never drags an enemy past him: one right in front of him is stopped against him", () => {
    const s = scene();
    place(s.b, 2, 4.5);
    s.press(0, "secondary", s.b.x, s.b.z);
    s.run(lick(2) + tug.duration + 0.1);
    expect(s.b.x).toBeGreaterThanOrEqual(s.a.radius + s.b.radius - 0.05);
  });

  it("goes no further than the aim point: an enemy behind it is not touched", () => {
    const s = scene();
    s.press(0, "secondary", 3, 4.5);
    const ev = s.run(lick(6) + 0.3);
    expect(damageTo(ev, s.b)).toBe(0);
    expect(of(ev, "projectileEnd").map((e) => e.reason)).toEqual(["expired"]);
  });

  it("swallows a crate it reaches: the crate is off the floor, held for the mouth's time, then dropped in front of him", () => {
    const s = scene("grakk", undefined, [{ kind: "crate", x: 3, z: 4.5, radius: 0.75, hp: 40 }]);
    const crate = s.state.obstacles[0]!;
    s.press(0, "secondary", 5, 4.5);
    const ev = s.run(lick(3));
    expect(of(ev, "swallow")).toMatchObject([{ unit: s.a.id, what: "crate" }]);
    expect(s.a.mouth?.content).toEqual({ kind: "crate", obstacle: crate.id });
    expect(crate.alive).toBe(false);
    // The tongue stopped there: nothing flew on to the enemy.
    expect(damageTo(ev, s.b)).toBe(0);
    const later = s.run(mouth.hold);
    expect(of(later, "spit")).toMatchObject([{ what: "crate", how: "drop" }]);
    expect(s.a.mouth).toBeNull();
    expect(crate.alive).toBe(true);
    expect(crate.hp).toBe(40);
    expect(Math.hypot(crate.x - s.a.x, crate.z - s.a.z)).toBeCloseTo(s.a.radius + crate.radius + 0.1, 1);
    expect(Math.hypot(crate.vx, crate.vz)).toBe(0);
  });

  it("a swallowed crate is spat along the aim, fast enough to hurt who it hits (the crate rule)", () => {
    const s = scene("grakk", undefined, [{ kind: "crate", x: 3, z: 4.5, radius: 0.75, hp: 40 }]);
    const crate = s.state.obstacles[0]!;
    swallowCrate(s);
    expect(kitAbility(s.a, "primary")).toBe(spit);
    s.press(0, "primary", s.b.x, s.b.z);
    const wind = s.run(spit.castTime! - 0.05);
    expect(of(wind, "castStart")).toMatchObject([{ abilityId: spit.id }]);
    expect(crate.alive).toBe(false);
    const ev = s.run(1);
    expect(crate.alive).toBe(true);
    expect(of(ev, "spit")).toMatchObject([{ what: "crate", how: "spit" }]);
    expect(of(ev, "crateHit")).toMatchObject([{ id: crate.id, target: s.b.id }]);
    expect(damageTo(ev, s.b)).toBe(rules.obstacles.crateHit.damage);
    // His own crate: the hit is his.
    expect(of(ev, "damage").find((e) => e.target === s.b.id)?.source).toBe(s.a.id);
    expect(kitAbility(s.a, "primary")).toBe(spitball);
  });

  /** The orb at (3, 4.5) with `hp` health, and the Tongue sent at it. */
  const lickOrb = (hp: number) => {
    const s = scene();
    const orb = s.state.orb;
    Object.assign(orb, { alive: true, hp, vx: 0, vz: 0 });
    place(orb, 3, 4.5);
    hurt(s.ctx(), s.a, 30, s.b);
    s.press(0, "secondary", 5, 4.5);
    return { s, orb, ev: s.run(lick(3)) };
  };

  it("swallows the orb: its damage and his heal as off an enemy, no drag; held for the mouth's time, then dropped in front of him", () => {
    const { s, orb, ev } = lickOrb(40);
    expect(of(ev, "swallow")).toMatchObject([{ unit: s.a.id, what: "orb", target: -1 }]);
    expect(of(ev, "orbShove")).toHaveLength(0);
    expect(healOf(ev, s.a)).toBe(tongue.onHit.healsCaster);
    expect(s.a.mouth?.content).toEqual({ kind: "orb" });
    expect(orb.alive).toBe(false);
    expect(orb.hp).toBe(40 - tongue.onHit.damage);
    expect(damageTo(ev, s.b)).toBe(0);
    // In his mouth it is not dead: due back at the centre, it stays where it is.
    orb.nextAt = 0;
    const held = s.run(mouth.hold - 0.3);
    expect(of(held, "orbSpawn")).toHaveLength(0);
    expect(orb.alive).toBe(false);
    const later = s.run(0.4);
    expect(of(later, "spit")).toMatchObject([{ what: "orb", how: "drop" }]);
    expect(s.a.mouth).toBeNull();
    expect(orb.alive).toBe(true);
    expect(orb.hp).toBe(40 - tongue.onHit.damage);
    expect(Math.hypot(orb.x - s.a.x, orb.z - s.a.z)).toBeCloseTo(s.a.radius + orb.radius + 0.1, 1);
    expect(Math.hypot(orb.vx, orb.vz)).toBe(0);
  });

  it("the orb is spat along the aim and rams the enemy in its way, as his", () => {
    const { s, orb } = lickOrb(40);
    s.press(0, "primary", s.b.x, s.b.z);
    const x = s.b.x;
    const ev = s.run(spit.castTime! + 1);
    expect(of(ev, "spit")).toMatchObject([{ what: "orb", how: "spit" }]);
    expect(orb.alive).toBe(true);
    expect(of(ev, "orbHit")).toMatchObject([{ target: s.b.id }]);
    expect(damageTo(ev, s.b)).toBe(rules.orbPush.hit.damage);
    expect(of(ev, "damage").find((e) => e.target === s.b.id)?.source).toBe(s.a.id);
    expect(s.b.x).toBeGreaterThan(x + 2);
  });

  it("with nobody in its way the orb rolls about as far as a spitball flies", () => {
    const { s, orb } = lickOrb(40);
    place(s.b, -14, -8);
    s.press(0, "primary", 6, 4.5);
    const from = s.a.x + s.a.radius + orb.radius;
    s.run(spit.castTime! + 2.5);
    expect(Math.hypot(orb.vx, orb.vz)).toBe(0);
    expect(Math.abs(orb.x - from - spitball.range)).toBeLessThan(1);
  });

  it("an orb the Tongue breaks is broken, not swallowed: the reward is his", () => {
    const { s, orb, ev } = lickOrb(tongue.onHit.damage);
    expect(of(ev, "orbBreak")).toMatchObject([{ by: s.a.id }]);
    expect(of(ev, "swallow")).toHaveLength(0);
    expect(orb.alive).toBe(false);
    expect(s.a.mouth).toBeNull();
  });

  it("if he dies with the orb in his mouth, it is back on the field", () => {
    const { s, orb } = lickOrb(40);
    hurt(s.ctx(), s.a, 1000, s.b);
    expect(s.a.dead).toBe(true);
    expect(orb.alive).toBe(true);
    expect(s.a.mouth).toBeNull();
  });

  it("with a full mouth the Tongue and Open Wide cannot be used, and the basic attack is Spit Out", () => {
    const s = scene("grakk", undefined, [{ kind: "crate", x: 3, z: 4.5, radius: 0.75, hp: 40 }]);
    swallowCrate(s);
    s.a.cooldowns.secondary = 0;
    expect(abilityBlocked(s.a, "secondary", tongue)).toBe(true);
    expect(abilityBlocked(s.a, "q", openWide)).toBe(true);
    expect(abilityBlocked(s.a, "mobility", flop)).toBe(false);
    for (const slot of ["secondary", "q"] as const) {
      s.press(0, slot, s.b.x, s.b.z);
      const ev = s.run(0.1);
      expect(of(ev, "castStart")).toHaveLength(0);
      expect(of(ev, "abilityFire")).toHaveLength(0);
      expect(of(ev, "pressDenied")).toMatchObject([{ slot, reason: "blocked" }]);
    }
    expect(s.a.maw).toBeNull();
    // He leaps with it: the crate lands with him.
    s.press(0, "mobility", 0, 9);
    s.run(flop.duration + 0.1);
    expect(s.a.z).toBeGreaterThan(8);
    expect(s.a.mouth?.content.kind).toBe("crate");
  });

  it("swallows the allied champion at its tip: off the field, carried with him, and nothing reaches it", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    place(s.b, 4, 8);
    s.press(0, "secondary", 4.5, 4.5);
    const ev = s.run(lick(4.5));
    expect(of(ev, "swallow")).toMatchObject([{ unit: s.a.id, what: "ally", target: ally.id }]);
    expect(ally.inside).toBe(s.a.id);
    expect(s.a.mouth?.content).toEqual({ kind: "ally", unit: ally.id });
    expect(s.a.mouth?.time).toBeLessThanOrEqual(mouth.allyHold);
    // Not a target for anything, and no blow lands on it.
    expect(hittables(s.ctx(), s.b.team)).not.toContain(ally);
    expect(hurt(s.ctx(), ally, 20, s.b)).toBe(false);
    expect(ally.hp).toBe(ally.maxHp);
    expect(visibleTo(s.state, s.a.team, ally)).toBe(true);
    // It goes where he goes.
    s.inputs[0]!.move = { x: -1, z: 0 };
    s.run(0.5);
    s.inputs[0]!.move = { x: 0, z: 0 };
    expect(s.a.x).toBeLessThan(-2);
    expect(ally.x).toBeCloseTo(s.a.x, 1);
    // It can press nothing in there.
    s.press(2, "primary", s.b.x, s.b.z);
    expect(of(s.run(0.1), "castStart")).toHaveLength(0);
  });

  it("the ally it swallows is healed at once", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    place(s.b, 4, 9);
    hurt(s.ctx(), ally, 30, s.b);
    s.press(0, "secondary", 4, 4.5);
    const ev = s.run(lick(4));
    expect(ally.inside).toBe(s.a.id);
    expect(healOf(ev, ally)).toBe(tongue.tongue!.allyHeal);
  });

  it("an ally not near the aim point is left alone, however close the tongue passes", () => {
    const s = scene("grakk", "pyra");
    place(s.ally!, 2, 4.5);
    place(s.b, 4, 9);
    s.press(0, "secondary", 2 + tongue.tongue!.allyRadius + 0.6, 4.5);
    s.run(lick(4) + 0.2);
    expect(s.ally!.inside).toBe(-1);
    expect(s.a.mouth).toBeNull();
  });

  it("the ally gets out early with its own mobility key, standing in front of him", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    place(s.b, 4, 9);
    s.press(0, "secondary", 4, 4.5);
    s.run(lick(4));
    expect(ally.inside).toBe(s.a.id);
    s.press(2, "mobility", 9, 9);
    const ev = s.run(0.1);
    expect(of(ev, "spit")).toMatchObject([{ what: "ally", how: "out" }]);
    expect(ally.inside).toBe(-1);
    expect(s.a.mouth).toBeNull();
    expect(Math.hypot(ally.x - s.a.x, ally.z - s.a.z)).toBeCloseTo(s.a.radius + ally.radius + 0.1, 1);
    // It cost the ally nothing: its own mobility is still ready.
    expect(ally.cooldowns.mobility).toBe(0);
  });

  it("an ally is held 1.5 s at most, then steps out in front of him", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    place(s.b, 4, 9);
    s.press(0, "secondary", 4, 4.5);
    s.run(lick(4));
    s.run(mouth.allyHold - 0.3);
    expect(ally.inside).toBe(s.a.id);
    const ev = s.run(0.4);
    expect(of(ev, "spit")).toMatchObject([{ what: "ally", how: "drop" }]);
    expect(ally.inside).toBe(-1);
    expect(ally.x).toBeGreaterThan(s.a.x + 1);
  });

  it("a swallowed ally is spat 5 m along the aim, lands on its feet without a blow, and gets a shield", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    // An enemy stands where the ally will come down: a landing without a blow does not touch it.
    place(s.b, 0, 9.5);
    s.press(0, "secondary", 4, 4.5);
    s.run(lick(4));
    s.press(0, "primary", 0, 12);
    const ev = s.run(spit.castTime! + spit.ally.duration + 0.1);
    expect(of(ev, "spit")).toMatchObject([{ what: "ally", how: "spit" }]);
    expect(ally.inside).toBe(-1);
    expect(ally.leap).toBeNull();
    expect(Math.hypot(ally.x - s.a.x, ally.z - s.a.z)).toBeGreaterThan(spit.ally.distance - 1.5);
    expect(statusStrength(ally, "shield")).toBe(spit.ally.status[0]!.amount);
    expect(damageTo(ev, s.b)).toBe(0);
    expect(of(ev, "leapLand")).toHaveLength(0);
  });

  it("if he dies with an ally in his mouth, the ally is out", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    s.press(0, "secondary", 4, 4.5);
    s.run(lick(4));
    expect(ally.inside).toBe(s.a.id);
    hurt(s.ctx(), s.a, 999, s.b);
    expect(s.a.dead).toBe(true);
    expect(ally.inside).toBe(-1);
    expect(s.a.mouth).toBeNull();
  });
});

describe("Open Wide", () => {
  it("swallows an enemy shot that comes into his open mouth, and spits it back along the aim as it shuts: his, with its whole range", () => {
    const s = scene("pyra");
    s.press(1, "primary", s.a.x, s.a.z);
    s.run(0.3);
    s.press(0, "q", s.b.x, s.b.z);
    const ev = s.run(0.5);
    expect(damageTo(ev, s.a)).toBe(0);
    expect(of(ev, "swallow")).toMatchObject([{ unit: s.a.id, what: "shots" }]);
    expect(of(ev, "projectileEnd").map((e) => e.reason)).toContain("swallowed");
    expect(s.a.mouth?.content.kind).toBe("shots");
    // It stays open for the rest of its time: nothing is spat yet.
    expect(s.a.maw).not.toBeNull();
    expect(s.state.projectiles.filter((p) => p.owner === s.a.id)).toHaveLength(0);
    const caught = s.a.mouth?.content.kind === "shots" ? s.a.mouth.content.shots[0]! : null;
    s.inputs[1]!.move = { x: 0, z: 0 };
    const shut = s.run(openWide.duration - 0.5 + 0.05);
    expect(s.a.maw).toBeNull();
    expect(s.a.mouth).toBeNull();
    expect(of(shut, "spit")).toMatchObject([{ unit: s.a.id, what: "shots", how: "spit" }]);
    const back = s.state.projectiles.filter((p) => p.owner === s.a.id);
    expect(back).toHaveLength(1);
    // Its whole range again, from his lips: no further along it than it has flown since.
    expect(back[0]!.range).toBe(caught!.range);
    expect(back[0]!.dist).toBeCloseTo(back[0]!.age * back[0]!.speed, 1);
    const hit = of(s.run(1), "damage").find((e) => e.target === s.b.id);
    expect(hit).toBeDefined();
    // What it carried, credited to him.
    expect(hit!.source).toBe(s.a.id);
    expect(hit!.amount).toBeGreaterThan(0);
  });

  it("swallows the whole of a volley, and spits it back at once as a fan as it shuts", () => {
    // Hystrix's Quill Spray sends five shots together.
    const s = scene("quill");
    place(s.b, 4, 4.5);
    s.press(1, "primary", s.a.x, s.a.z);
    s.run(0.1);
    s.press(0, "q", s.b.x, s.b.z);
    const ev = s.run(openWide.duration - TICK_DT * 2);
    expect(damageTo(ev, s.a)).toBe(0);
    expect(s.a.mouth?.content.kind === "shots" && s.a.mouth.content.shots.length).toBe(5);
    expect(s.a.maw).not.toBeNull();
    // Counted the tick after they leave.
    const back = s.run(TICK_DT * 4);
    expect(s.a.maw).toBeNull();
    const flying = s.state.projectiles.filter((p) => p.owner === s.a.id);
    expect(flying).toHaveLength(5);
    expect(of(back, "projectileSpawn").filter((e) => e.owner === s.a.id)).toHaveLength(5);
    // A fan: each a few degrees from the next, all his.
    const headings = flying.map((p) => Math.atan2(p.vx, p.vz)).sort((x, y) => x - y);
    for (let k = 1; k < headings.length; k++) expect(((headings[k]! - headings[k - 1]!) * 180) / Math.PI).toBeCloseTo(spit.spreadDeg, 3);
    expect(flying.every((p) => p.team === s.a.team && p.credit === s.a.id)).toBe(true);
  });

  it("shut early by a stun, it loses what it swallowed", () => {
    const s = scene("pyra");
    s.press(1, "primary", s.a.x, s.a.z);
    s.run(0.3);
    s.press(0, "q", s.b.x, s.b.z);
    s.run(0.5);
    expect(s.a.mouth?.content.kind).toBe("shots");
    applyStatus(s.ctx(), s.a, { id: "stun", duration: 0.5 }, { source: s.b });
    const ev = s.run(TICK_DT * 2);
    expect(s.a.maw).toBeNull();
    expect(s.a.mouth).toBeNull();
    expect(of(ev, "spit")).toMatchObject([{ what: "shots", how: "drop" }]);
    expect(s.state.projectiles.filter((p) => p.owner === s.a.id)).toHaveLength(0);
  });

  it("swallows a melee blow from in front: nothing lands, and the attacker is rooted", () => {
    const s = scene("grakk");
    place(s.b, 1.9, 4.5);
    const cleave = s.b;
    s.press(1, "primary", s.a.x, s.a.z);
    s.run(0.1);
    s.press(0, "q", s.b.x, s.b.z);
    const ev = s.run(0.5);
    expect(of(ev, "mawBlock")).toEqual([{ t: "mawBlock", unit: s.a.id, attacker: cleave.id }]);
    expect(damageTo(ev, s.a)).toBe(0);
    expect(hasStatus(s.b, "root")).toBe(true);
    expect(statusOf(s.b, "root")!.total).toBe(openWide.punish[0]!.duration);
    expect(s.a.mouth).toBeNull();
  });

  it("stops nothing from behind, and no ground strike", () => {
    const s = scene("grakk");
    place(s.b, 1.9, 4.5);
    // His mouth is open away from the enemy.
    s.inputs[0]!.aim = { x: -6, z: 4.5 };
    s.a.face = -Math.PI / 2;
    s.press(0, "q", -6, 4.5);
    s.run(0.1);
    expect(s.a.maw).not.toBeNull();
    const ctx = s.ctx();
    expect(hurt(ctx, s.a, 10, s.b, { from: { x: s.b.x, z: s.b.z } })).toBe(true);
    expect(hasStatus(s.b, "root")).toBe(false);
    // From in front, but from below.
    s.a.face = Math.PI / 2;
    expect(hurt(ctx, s.a, 10, s.b, { from: { x: s.b.x, z: s.b.z }, ground: true })).toBe(true);
    expect(s.a.hp).toBe(s.a.maxHp - 20);
    // ...and the same blow from in front, not from below, is swallowed.
    expect(hurt(ctx, s.a, 10, s.b, { from: { x: s.b.x, z: s.b.z } })).toBe(false);
    expect(s.a.hp).toBe(s.a.maxHp - 20);
  });

  it("a shot from behind is not swallowed", () => {
    const s = scene("pyra");
    s.press(1, "primary", s.a.x, s.a.z);
    s.run(0.3);
    s.inputs[0]!.aim = { x: -6, z: 4.5 };
    s.a.face = -Math.PI / 2;
    s.press(0, "q", -6, 4.5);
    const ev = s.run(0.6);
    expect(damageTo(ev, s.a)).toBeGreaterThan(0);
    expect(s.a.mouth).toBeNull();
  });

  it("he cannot attack while it is open, and walks slower", () => {
    const s = scene("grakk");
    s.press(0, "q", s.b.x, s.b.z);
    s.run(0.1);
    s.press(0, "primary", s.b.x, s.b.z);
    s.inputs[0]!.move = { x: 0, z: 1 };
    const ev = s.run(0.5);
    expect(of(ev, "castStart")).toHaveLength(0);
    expect(Math.hypot(s.a.vx, s.a.vz)).toBeCloseTo(rules.movement.speed * openWide.moveMultiplier, 1);
    s.inputs[0]!.move = { x: 0, z: 0 };
    s.run(openWide.duration);
    expect(s.a.maw).toBeNull();
  });
});

describe("Bog", () => {
  it("opens half a second after the cast, and grounds and slows enemies for as long as they stand in it: no blink out", () => {
    const s = scene("pyra");
    s.press(0, "e", s.b.x, s.b.z);
    const before = s.run(bog.castTime! + bog.delay - 0.1);
    expect(hasStatus(s.b, "ground")).toBe(false);
    expect(damageTo(before, s.b)).toBe(0);
    const ev = s.run(0.3);
    expect(hasStatus(s.b, "ground")).toBe(true);
    expect(statusStrength(s.b, "slow")).toBe(0.3);
    expect(damageTo(ev, s.b)).toBe(0);
    // Her blink is a mobility: refused.
    s.press(1, "mobility", 6, 12);
    const tried = s.run(0.2);
    expect(of(tried, "blink")).toHaveLength(0);
    expect(of(tried, "pressDenied")).toMatchObject([{ unit: s.b.id, slot: "mobility", reason: "blocked" }]);
    // Still in it two seconds later; out of it, it is over within a second.
    s.run(2);
    expect(hasStatus(s.b, "ground")).toBe(true);
    place(s.b, 6, 12);
    s.run(1);
    expect(hasStatus(s.b, "ground")).toBe(false);
    s.press(1, "mobility", 6, 6);
    expect(of(s.run(0.5), "blink")).toHaveLength(1);
  });

  const sink = bog.leaveZone!.sink!;
  const sunk = sink.status.find((st) => st.id === "root")!;

  it("sucks in: one who stays in it a second on end sinks, [root] for 0.8 s, once a bog", () => {
    const s = scene("pyra");
    s.press(0, "e", s.b.x, s.b.z);
    s.run(bog.castTime! + bog.delay + TICK_DT);
    expect(hasStatus(s.b, "root")).toBe(false);
    const ev = s.run(sink.after);
    const roots = of(ev, "status").filter((e) => e.unit === s.b.id && e.status === "root");
    expect(roots).toHaveLength(1);
    expect(roots[0]!.duration).toBe(sunk.duration);
    // Out of the root and still in the bog: it does not sink them twice.
    const after = s.run(bog.leaveZone!.duration - sink.after - 0.2);
    expect(of(after, "status").filter((e) => e.unit === s.b.id && e.status === "root")).toHaveLength(0);
  });

  it("stepping out starts the count over: in and out, nobody sinks", () => {
    const s = scene("pyra");
    const x = s.b.x;
    const z = s.b.z;
    s.press(0, "e", x, z);
    s.run(bog.castTime! + bog.delay + TICK_DT);
    let ev = s.run(sink.after - 0.3);
    place(s.b, x + bog.radius + 2, z);
    ev = ev.concat(s.run(0.2));
    place(s.b, x, z);
    ev = ev.concat(s.run(sink.after - 0.3));
    expect(of(ev, "status").filter((e) => e.unit === s.b.id && e.status === "root")).toHaveLength(0);
    expect(of(s.run(0.4), "status").filter((e) => e.unit === s.b.id && e.status === "root")).toHaveLength(1);
  });
});

describe("the Tadpole", () => {
  it("goes to the allied champion nearest the cursor (himself when alone) and rides it for its time", () => {
    const s = scene();
    sendTadpole(s, s.a.x, s.a.z);
    expect(s.pet.inside).toBe(s.a.id);
    expect(riderOf(s.state, s.a)).toBe(s.pet);
    // It is not a target of its own while it rides.
    expect(hittables(s.ctx(), s.b.team)).not.toContain(s.pet);
    s.run(ride.duration);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(0);
    expect(riderOf(s.state, s.a)).toBeUndefined();
  });

  it("half of what is left of its bubble when its time is up heals the host, uncapped; burst, it heals nobody", () => {
    const s = scene();
    place(s.b, 6, -10);
    expect(ride.leftoverHeal).toBe(0.5);
    hurt(s.ctx(), s.a, 40, s.b);
    sendTadpole(s, s.a.x, s.a.z);
    // A few blows the bubble takes for him: half of what is left (40 - 25) comes back.
    hurt(s.ctx(), s.a, 25, s.b);
    expect(s.pet.hp).toBe(tadpole.hp - 25);
    const hp = s.a.hp;
    const ev = s.run(ride.duration);
    expect(riderOf(s.state, s.a)).toBeUndefined();
    expect(healOf(ev, s.a)).toBeCloseTo((tadpole.hp - 25) * ride.leftoverHeal!, 6);
    expect(s.a.hp).toBeCloseTo(hp + (tadpole.hp - 25) * ride.leftoverHeal!, 6);
    // Untouched, half of all its health.
    s.pet.respawn = 0;
    s.a.cooldowns.companion = 0;
    hurt(s.ctx(), s.a, 40, s.b);
    s.a.healCap = s.a.maxHp;
    sendTadpole(s, s.a.x, s.a.z);
    expect(healOf(s.run(ride.duration), s.a)).toBeCloseTo(tadpole.hp * ride.leftoverHeal!, 6);
    // Burst by a blow, it is gone with nothing to give.
    s.a.cooldowns.companion = 0;
    sendTadpole(s, s.a.x, s.a.z);
    hurt(s.ctx(), s.a, tadpole.hp + 5, s.b);
    expect(riderOf(s.state, s.a)).toBeUndefined();
    expect(healOf(s.run(ride.duration), s.a)).toBe(0);
  });

  it("in a 2v2 it rides the ally the cursor is on, and follows it", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 7);
    sendTadpole(s, ally.x, ally.z);
    expect(s.pet.inside).toBe(ally.id);
    place(ally, 2, 9);
    s.run(0.1);
    expect(s.pet.x).toBe(ally.x);
    expect(s.pet.z).toBe(ally.z);
  });

  it("its bubble takes the damage in its host's place, and bursts when its health is gone: then the usual 15 s", () => {
    const s = scene();
    sendTadpole(s, s.a.x, s.a.z);
    const ctx = s.ctx();
    expect(hurt(ctx, s.a, 20, s.b)).toBe(true);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.pet.hp).toBe(tadpole.hp - 20);
    const energy = s.b.energy;
    expect(hurt(ctx, s.a, 20, s.b)).toBe(true);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.inside).toBe(-1);
    expect(s.pet.respawn).toBe(rules.companion.respawn);
    expect(s.b.energy).toBeGreaterThanOrEqual(energy + rules.companion.killEnergy);
    // The next blow is his own to take.
    hurt(ctx, s.a, 20, s.b);
    expect(s.a.hp).toBe(s.a.maxHp - 20);
  });

  it("a hit on a bubbled host still lands what it carries: the Axe Throw's slow goes on, its damage on the bubble", () => {
    const s = scene("grakk");
    sendTadpole(s, s.a.x, s.a.z);
    const axe = grakk.abilities.secondary as ProjectileAbility;
    s.press(1, "secondary", s.a.x, s.a.z);
    s.run(axe.castTime! + 6 / axe.speed + 0.1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.pet.hp).toBe(tadpole.hp - axe.onHit.damage);
    expect(hasStatus(s.a, "slow")).toBe(true);
  });

  it("the Tongue aimed at his own feet takes it off him into his mouth; dropped, it rides him for the time it had left", () => {
    const s = scene();
    sendTadpole(s, s.a.x, s.a.z);
    const left = s.pet.modeTime;
    s.pet.hp = 30;
    s.press(0, "secondary", s.a.x + 0.5, s.a.z);
    const ev = s.run(tongue.castTime! + 0.1);
    expect(of(ev, "swallow")).toMatchObject([{ what: "companion", target: s.pet.id }]);
    expect(s.a.mouth?.content.kind).toBe("companion");
    expect(s.pet.dead).toBe(true);
    expect(s.state.projectiles).toHaveLength(0);
    // With it in his mouth it cannot be commanded.
    s.a.energy = rules.energy.max;
    s.a.cooldowns.companion = 0;
    s.press(0, "companion", s.a.x, s.a.z);
    expect(of(s.run(0.1), "companionCommand")).toHaveLength(0);
    s.run(mouth.hold);
    expect(s.a.mouth).toBeNull();
    expect(s.pet.dead).toBe(false);
    expect(s.pet.inside).toBe(s.a.id);
    expect(s.pet.hp).toBe(30);
    expect(s.pet.modeTime).toBeGreaterThan(left - tongue.castTime! - 0.4);
    expect(s.pet.modeTime).toBeLessThanOrEqual(left);
  });

  it("the Tongue takes it off an ally it rides", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    place(s.b, 4, 10);
    sendTadpole(s, ally.x, ally.z);
    s.press(0, "secondary", 4, 4.5);
    s.run(lick(4));
    expect(s.a.mouth?.content.kind).toBe("companion");
    expect(ally.inside).toBe(-1);
    expect(riderOf(s.state, ally)).toBeUndefined();
  });

  /** The Tadpole in his mouth, with `hp` health left. */
  const mouthful = (s: Scene, hp = tadpole.hp) => {
    sendTadpole(s, s.a.x, s.a.z);
    s.pet.hp = hp;
    s.press(0, "secondary", s.a.x, s.a.z);
    s.run(tongue.castTime! + 0.1);
    expect(s.a.mouth?.content).toMatchObject({ kind: "companion", hp });
  };

  it("spat at an enemy champion, its bubble closes on them: they can do nothing for 1.8 s, and the Tadpole is spent without the penalty of a death", () => {
    const s = scene();
    mouthful(s);
    s.press(0, "primary", s.b.x, s.b.z);
    const ev = s.run(spit.castTime! + 6 / spit.companion.speed + 0.1);
    expect(of(ev, "spit")).toMatchObject([{ what: "companion", how: "spit" }]);
    expect(damageTo(ev, s.b)).toBe(0);
    const bubble = statusOf(s.b, "bubble")!;
    expect(bubble.amount).toBe(ride.bubble.maxShield);
    expect(bubble.total).toBe(ride.bubble.duration);
    expect(bubble.source).toBe(s.a.id);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(0);
    // Held: no walking, no attack.
    s.inputs[1]!.move = { x: 0, z: 1 };
    s.press(1, "primary", s.a.x, s.a.z);
    const held = s.run(1);
    expect(s.b.z).toBe(4.5);
    expect(of(held, "castStart").filter((e) => e.unit === s.b.id)).toHaveLength(0);
    s.run(ride.bubble.duration - 1);
    expect(hasStatus(s.b, "bubble")).toBe(false);
  });

  it("the bubble takes the damage first, and breaks early when its shield is beaten off", () => {
    const s = scene();
    mouthful(s, 12);
    s.press(0, "primary", s.b.x, s.b.z);
    s.run(spit.castTime! + 6 / spit.companion.speed + 0.1);
    // A shield of what the Tadpole had left.
    expect(statusOf(s.b, "bubble")!.amount).toBe(12);
    const ctx = s.ctx();
    hurt(ctx, s.b, 8, s.a);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(hasStatus(s.b, "bubble")).toBe(true);
    hurt(ctx, s.b, 8, s.a);
    expect(s.b.hp).toBe(s.b.maxHp - 4);
    expect(hasStatus(s.b, "bubble")).toBe(false);
    expect(of(ctx.events, "statusEnd")).toContainEqual({ t: "statusEnd", unit: s.b.id, status: "bubble", reason: "broken" });
  });

  it("spat at an ally, it rides that ally for the time it had left", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 5, 4.5);
    place(s.b, 0, 12);
    mouthful(s, 20);
    const left = s.a.mouth!.content.kind === "companion" ? s.a.mouth!.content.left : 0;
    s.press(0, "primary", ally.x, ally.z);
    const ev = s.run(spit.castTime! + 5 / spit.companion.speed + 0.1);
    expect(of(ev, "companionRide")).toMatchObject([{ unit: s.pet.id, host: ally.id }]);
    expect(s.pet.dead).toBe(false);
    expect(s.pet.inside).toBe(ally.id);
    expect(s.pet.hp).toBe(20);
    expect(s.pet.modeTime).toBeLessThanOrEqual(left);
    expect(s.pet.modeTime).toBeGreaterThan(left - 0.2);
  });
});

describe("Big Gulp", () => {
  /** Chanchu at (0, 4.5) looking along +x, an enemy and an ally in the cone; he swallows them. */
  const gulped = (obstacles: readonly ObstacleDef[] = []) => {
    const s = scene("grakk", "pyra", obstacles);
    place(s.b, 2.5, 4.5);
    place(s.ally!, 2, 5.6);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6, 4.5);
    const ev = s.run(bigGulp.castTime! + 0.05);
    return { s, ev };
  };

  it("swallows every champion in the cone, friend and foe: he swells, nothing stops him, he walks slower and cannot attack", () => {
    const { s, ev } = gulped();
    expect(of(ev, "swallow")).toMatchObject([{ unit: s.a.id, what: "gulp" }]);
    expect(s.b.inside).toBe(s.a.id);
    expect(s.ally!.inside).toBe(s.a.id);
    expect(s.a.energy).toBeLessThan(1);
    expect(s.a.radius).toBeCloseTo(gulp.stats.radius * bigGulp.swell, 6);
    expect(hasStatus(s.a, "unstoppable")).toBe(true);
    // Nothing reaches those inside, and bots are given nobody to aim at. They are no eyes for their side either, and
    // are seen when he is.
    expect(watchers(s.state, s.b.team)).not.toContain(s.b);
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(true);
    expect(hittables(s.ctx(), s.a.team)).not.toContain(s.b);
    expect(hurt(s.ctx(), s.b, 30, s.a)).toBe(false);
    s.press(0, "primary", 6, 4.5);
    s.inputs[0]!.move = { x: 0, z: 1 };
    const tried = s.run(0.3);
    s.inputs[0]!.move = { x: 0, z: 0 };
    expect(of(tried, "castStart")).toHaveLength(0);
    expect(Math.hypot(s.a.vx, s.a.vz)).toBeCloseTo(rules.movement.speed * bigGulp.moveMultiplier, 1);
    // They go where he goes, and can press nothing.
    expect(s.b.x).toBe(s.a.x);
    expect(s.b.z).toBe(s.a.z);
    s.press(1, "mobility", 9, 9);
    s.run(0.1);
    expect(s.b.inside).toBe(s.a.id);
  });

  it("takes nobody outside the cone, nor an enemy no control stops", () => {
    const s = scene("grakk", "pyra");
    place(s.b, -2.5, 4.5);
    place(s.ally!, 0, 9.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6, 4.5);
    const ev = s.run(bigGulp.castTime! + 0.05);
    expect(of(ev, "swallow")).toHaveLength(0);
    expect(s.a.mouth).toBeNull();
    expect(s.a.radius).toBe(gulp.stats.radius);
  });

  it("hurts the enemies inside every half second and heals the allies", () => {
    const { s } = gulped();
    const ally = s.ally!;
    // Hurt a little before: a heal brings back only what the heal cap leaves room for.
    ally.hp = ally.maxHp - 30;
    const ev = s.run(1.6);
    expect(damageTo(ev, s.b)).toBe(bigGulp.enemyTick * 3);
    // The regen is put on with the first tick and heals on its own clock from then: two ticks of it by now.
    expect(ally.hp).toBe(ally.maxHp - 30 + bigGulp.allyTick[0]!.amount!);
    expect(damageTo(ev, ally)).toBe(0);
    // His, and it charges his bar.
    expect(of(ev, "damage").every((e) => e.source === s.a.id)).toBe(true);
    expect(s.a.energy).toBeGreaterThan(0);
  });

  /** Chanchu swallows only the things laid in his cone: the enemy stands far off, and he has no ally. */
  const gulpedThings = (obstacles: readonly ObstacleDef[]) => {
    const s = scene("grakk", undefined, obstacles);
    place(s.b, 6, -10);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6, 4.5);
    s.run(bigGulp.castTime! + 0.05);
    return s;
  };

  /** The way from him to (x, z), in degrees off his aim along +x. */
  const offAim = (s: Scene, x: number, z: number) => (Math.abs(Math.atan2(z - s.a.z, x - s.a.x)) * 180) / Math.PI;

  it("the same button again spits everyone out ahead, each its own way inside the cone: enemies thrown, allies landing with a shield", () => {
    const { s } = gulped();
    s.run(0.2);
    s.press(0, "ultimate", 6, 4.5);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "spit")).toMatchObject([{ unit: s.a.id, what: "gulp", how: "spit" }]);
    expect(damageTo(ev, s.b)).toBe(bigGulp.release.damage);
    expect(s.a.mouth).toBeNull();
    expect(s.a.radius).toBe(gulp.stats.radius);
    expect(hasStatus(s.a, "unstoppable")).toBe(false);
    expect(s.b.inside).toBe(-1);
    expect(s.b.forced).not.toBeNull();
    const ally = s.ally!;
    expect(ally.inside).toBe(-1);
    expect(statusStrength(ally, "shield")).toBe(bigGulp.allyRelease[0]!.amount);
    // The ally flies to a point of the cone, between half its length and its end, and lands without a blow.
    const leap = ally.leap!;
    expect(leap.pad).toBe(true);
    const far = Math.hypot(leap.x1 - s.a.x, leap.z1 - s.a.z);
    expect(far).toBeGreaterThanOrEqual(bigGulp.range * bigGulp.allyReach - 0.3);
    expect(far).toBeLessThanOrEqual(bigGulp.range + 0.3);
    expect(offAim(s, leap.x1, leap.z1)).toBeLessThanOrEqual(bigGulp.halfAngleDeg + 5);
    s.run(0.6);
    // The enemy went its own way inside the cone, the release's 5 m from his lips.
    expect(offAim(s, s.b.x, s.b.z)).toBeLessThanOrEqual(bigGulp.halfAngleDeg + 1);
    expect(Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z)).toBeCloseTo(s.a.radius + s.b.radius + bigGulp.release.knockback!.distance, 1);
  });

  it("thrown into something solid, an enemy is slammed", () => {
    // A wall across the whole cone: whichever way he comes out, he meets it.
    const { s } = gulped([{ kind: "stone", x: 5, z: 4.5, radius: 3.5 }]);
    s.run(0.2);
    s.press(0, "ultimate", 6, 4.5);
    const ev = s.run(0.6);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(damageTo(ev, s.b)).toBe(bigGulp.release.damage + rules.slam.damage);
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("when the time runs out they are let out the same way", () => {
    const { s } = gulped();
    const ev = s.run(bigGulp.hold + 0.6);
    expect(of(ev, "spit")).toMatchObject([{ how: "spit" }]);
    expect(damageTo(ev, s.b)).toBe(bigGulp.enemyTick * Math.round(bigGulp.hold / bigGulp.tickInterval) + bigGulp.release.damage);
    expect(offAim(s, s.b.x, s.b.z)).toBeLessThanOrEqual(bigGulp.halfAngleDeg + 1);
  });

  it("the way each comes out is at random, and the same for the same match", () => {
    const ways = () => {
      const { s } = gulped();
      s.run(bigGulp.hold + 0.6);
      return [s.b.x, s.b.z];
    };
    expect(ways()).toEqual(ways());
  });

  it("full, he can still leap, lay a bog and send the Tadpole, and nothing else", () => {
    const { s } = gulped();
    for (const slot of bigGulp.usable) expect(abilityBlocked(s.a, slot, kitAbility(s.a, slot)!), slot).toBe(false);
    for (const slot of ["primary", "secondary", "q"] as const) expect(abilityBlocked(s.a, slot, kitAbility(s.a, slot)!), slot).toBe(true);
    // A Belly Flop carries everyone inside along.
    s.run(rules.afterCast.other);
    s.press(0, "mobility", 0, 10);
    const ev = s.run(flop.duration + 0.1);
    expect(of(ev, "leapLand").filter((e) => e.unit === s.a.id)).toHaveLength(1);
    expect(s.a.z).toBeGreaterThan(9);
    expect(s.b.inside).toBe(s.a.id);
    expect(s.b.z).toBe(s.a.z);
    s.press(0, "e", 6, 10);
    expect(of(s.run(bog.castTime! + 0.05), "abilityFire").map((e) => e.abilityId)).toContain(bog.id);
    expect(s.a.mouth?.content.kind).toBe("gulp");
  });

  it("swallows the crates, barrels and the orb in the cone, and spits them out ahead: the crates flying", () => {
    const s = gulpedThings([
      { kind: "crate", x: 3, z: 3, radius: 0.75, hp: 40 },
      { kind: "crate", x: 3.5, z: 6, radius: 0.75, hp: rules.barrel.hp, explosive: true },
      { kind: "crate", x: -3, z: 4.5, radius: 0.75, hp: 40 },
    ]);
    expect(s.state.obstacles.map((o) => o.alive)).toEqual([false, false, true]);
    expect(s.a.mouth?.content.kind === "gulp" && s.a.mouth.content.obstacles).toEqual([s.state.obstacles[0]!.id, s.state.obstacles[1]!.id]);
    // Things alone are held the whole time too.
    s.run(0.5);
    expect(s.a.mouth?.content.kind).toBe("gulp");
    s.press(0, "ultimate", 6, 4.5);
    s.run(TICK_DT);
    const [crate, barrel] = s.state.obstacles;
    for (const o of [crate!, barrel!]) {
      expect(o.alive).toBe(true);
      expect(o.pusher).toBe(s.a.id);
      expect(Math.hypot(o.vx, o.vz)).toBeGreaterThan(bigGulp.crateSpeed * 0.8);
      expect((Math.abs(Math.atan2(o.vz, o.vx)) * 180) / Math.PI).toBeLessThanOrEqual(bigGulp.halfAngleDeg + 1e-6);
    }

    const t = scene("grakk");
    const orb = t.state.orb;
    orb.alive = true;
    orb.hp = orb.maxHp;
    place(orb, 2.5, 4.5);
    t.state.orb.nextAt = 0;
    t.a.energy = rules.energy.max;
    t.press(0, "ultimate", 6, 4.5);
    t.run(bigGulp.castTime! + 0.05);
    expect(orb.alive).toBe(false);
    expect(t.a.mouth?.content.kind === "gulp" && t.a.mouth.content.orb).toBe(true);
    // In his mouth, it is not dead: it does not come back at the centre meanwhile.
    t.run(0.5);
    expect(orb.alive).toBe(false);
    t.press(0, "ultimate", 6, 4.5);
    t.run(TICK_DT * 2);
    expect(orb.alive).toBe(true);
    expect(orb.hp).toBe(orb.maxHp);
    expect(offAim(t, orb.x, orb.z)).toBeLessThanOrEqual(bigGulp.halfAngleDeg + 5);
    expect(Math.hypot(orb.x - t.a.x, orb.z - t.a.z)).toBeGreaterThan(bigGulp.range * bigGulp.allyReach - 0.5);
  });

  it("a lit barrel burns on inside him: spat in time, it flies on lit; left too long, it blows up in his belly and everyone comes out", () => {
    const lit = () => {
      const { s } = gulped([{ kind: "crate", x: 2.5, z: 3, radius: 0.75, hp: rules.barrel.hp, explosive: true }]);
      const barrel = s.state.obstacles[0]!;
      expect(barrel.alive).toBe(false);
      barrel.lit = true;
      barrel.hp = 5;
      return { s, barrel };
    };
    const early = gulpedThings([{ kind: "crate", x: 2.5, z: 3, radius: 0.75, hp: rules.barrel.hp, explosive: true }]);
    const fuse = early.state.obstacles[0]!;
    fuse.lit = true;
    fuse.hp = 5;
    early.press(0, "ultimate", 6, 4.5);
    early.run(TICK_DT * 2);
    expect(fuse.alive).toBe(true);
    expect(fuse.lit).toBe(true);

    const { s, barrel } = lit();
    const hp = s.a.hp;
    const ev = s.run(5 / rules.barrel.burnRate + 0.1);
    expect(of(ev, "explosion").map((e) => e.id)).toEqual([barrel.id]);
    expect(of(ev, "spit")).toMatchObject([{ what: "gulp", how: "cough" }]);
    expect(s.a.mouth).toBeNull();
    expect(s.b.inside).toBe(-1);
    expect(s.ally!.inside).toBe(-1);
    expect(barrel.alive).toBe(false);
    // The blast is on him and on all of them, where he stands.
    expect(damageTo(ev, s.a)).toBe(rules.barrel.onHit.damage);
    expect(damageTo(ev, s.b)).toBeGreaterThanOrEqual(rules.barrel.onHit.damage);
    expect(s.a.hp).toBeLessThan(hp);
  });

  it("40 damage while he is full makes him cough everyone up where he stands, with no throw and no shield", () => {
    const { s } = gulped();
    const ctx = s.ctx();
    hurt(ctx, s.a, bigGulp.cough - 1, null);
    expect(s.b.inside).toBe(s.a.id);
    hurt(ctx, s.a, 1, null);
    expect(of(ctx.events, "spit")).toMatchObject([{ what: "gulp", how: "cough" }]);
    expect(s.a.mouth).toBeNull();
    expect(s.b.inside).toBe(-1);
    expect(s.ally!.inside).toBe(-1);
    expect(s.b.forced).toBeNull();
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(hasStatus(s.ally!, "shield")).toBe(false);
    expect(s.a.radius).toBe(gulp.stats.radius);
    expect(hasStatus(s.a, "unstoppable")).toBe(false);
    // Out beside him, not on top of him.
    s.run(0.1);
    expect(Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z)).toBeGreaterThan(1);
  });

  it("if he dies, everyone is out; an enemy that dies inside lies where he stands and is no longer held", () => {
    const { s } = gulped();
    hurt(s.ctx(), s.a, 999, null);
    expect(s.a.dead).toBe(true);
    expect(s.b.inside).toBe(-1);
    expect(s.ally!.inside).toBe(-1);

    const again = gulped().s;
    again.b.hp = 5;
    again.run(bigGulp.tickInterval + 0.1);
    expect(again.b.dead).toBe(true);
    expect(again.b.inside).toBe(-1);
    expect(again.a.mouth?.content.kind === "gulp" && again.a.mouth.content.units).toEqual([again.ally!.id]);
  });

  it("drops what his mouth held to make room, and a crate dropped in the cone goes in with the rest", () => {
    const s = scene("grakk", undefined, [{ kind: "crate", x: 3, z: 4.5, radius: 0.75, hp: 40 }]);
    place(s.b, 3, 9);
    swallowCrate(s);
    s.run(rules.afterCast.other);
    place(s.b, 2.5, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6, 4.5);
    const ev = s.run(bigGulp.castTime! + 0.05);
    expect(of(ev, "spit")).toMatchObject([{ what: "crate", how: "drop" }]);
    expect(s.a.mouth?.content.kind === "gulp" && s.a.mouth.content.obstacles).toEqual([s.state.obstacles[0]!.id]);
    expect(s.b.inside).toBe(s.a.id);
  });

  it("a swallowed champion does not hold the dais, takes no sudden death, and a round is not over while it is inside", () => {
    const s = scene("grakk");
    place(s.a, 0, 0);
    place(s.b, 2.5, 0);
    s.inputs[0]!.aim = { x: 6, z: 0 };
    s.run(0.05);
    expect(centerHold(s.state)).toMatchObject({ team: -1, contested: true });
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6, 0);
    s.run(bigGulp.castTime! + 0.05);
    expect(s.b.inside).toBe(s.a.id);
    expect(centerHold(s.state)).toMatchObject({ team: 0, contested: false });
    expect(s.state.phase).toBe("fight");
    // The zone closes over where he stands: he takes it, the one inside does not.
    s.state.suddenDeath = { active: true, startedAt: -1e6, zoneRadius: 0, voidRadius: arena.suddenDeath.void.gap };
    place(s.a, 14, 0);
    const hp = s.b.hp;
    const ev = s.run(0.4);
    expect(of(ev, "damage").some((e) => e.target === s.a.id && e.source === -1)).toBe(true);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id && e.source === -1)).toHaveLength(0);
    expect(s.b.hp).toBe(hp);
  });
});

describe("snapshots and bots", () => {
  it("continues identically from a JSON copy with a full mouth and a rider out", () => {
    const s = scene("grakk", "pyra", [{ kind: "crate", x: 3, z: 4.5, radius: 0.75, hp: 40 }]);
    sendTadpole(s, s.ally!.x, s.ally!.z);
    s.a.cooldowns.secondary = 0;
    swallowCrate(s);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const inputs = s.inputs.map(() => emptyInput());
    inputs[0] = { ...emptyInput(), press: ["primary"], aim: { x: 6, z: 4.5 } };
    for (let i = 0; i < 120; i++) {
      step(s.state, inputs);
      step(copy, inputs);
      inputs[0] = emptyInput();
    }
    expect(JSON.stringify(copy)).toBe(JSON.stringify(s.state));
  });

  it("a bot takes a badly hurt ally with an enemy on it out of the fight with its Tongue, and spits it out on the far side", () => {
    const s = scene("grakk", "pyra");
    const ally = s.ally!;
    place(ally, 4, 4.5);
    place(s.b, 5.5, 4.5);
    ally.hp = ally.maxHp * 0.2;
    s.a.controller = "bot";
    const ctx = s.ctx();
    let lick: PlayerInput | undefined;
    for (let i = 0; i < 400 && !lick; i++) {
      const input = botInput(ctx, s.a);
      if (input.press.includes("secondary")) lick = input;
    }
    expect(lick).toBeDefined();
    expect(Math.hypot(lick!.aim.x - ally.x, lick!.aim.z - ally.z)).toBeLessThan(0.01);
    // With the ally in its mouth: away from the enemy, by a leap while it is close, then Spit Out the same way.
    s.a.controller = "human";
    s.press(0, "secondary", ally.x, ally.z);
    s.run(lick ? tongue.castTime! + rules.afterCast.other + 0.15 : 0);
    expect(ally.inside).toBe(s.a.id);
    s.a.controller = "bot";
    const carry = botInput(s.ctx(), s.a);
    expect(carry.press).toEqual(["mobility"]);
    expect(carry.aim.x).toBeLessThan(s.a.x - 3);
    s.a.cooldowns.mobility = 5;
    const out = botInput(s.ctx(), s.a);
    expect(out.press).toEqual(["primary"]);
    expect(out.aim.x).toBeLessThan(s.a.x - 3);
  });

  it("a bot full of a Big Gulp turns to something solid in reach and lets them go into it once they have been hurt", () => {
    const s = scene("grakk", undefined, [{ kind: "stone", x: -5, z: 4.5, radius: 1 }]);
    place(s.b, 2.5, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6, 4.5);
    s.run(bigGulp.castTime! + 0.05);
    expect(s.b.inside).toBe(s.a.id);
    s.a.controller = "bot";
    const early = botInput(s.ctx(), s.a);
    // The pillar is behind him: he aims there, and holds them a while first.
    expect(early.aim.x).toBeLessThan(s.a.x - 1);
    expect(early.press).toEqual([]);
    const ev = s.run(bigGulp.hold);
    expect(of(ev, "spit")).toMatchObject([{ what: "gulp", how: "spit" }]);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    // Let go before the time ran out: two ticks of damage, not all four (the bot's shots afterwards are not counted).
    const inside = of(ev, "damage").filter((e) => e.target === s.b.id && e.dot);
    expect(inside.reduce((sum, e) => sum + e.amount, 0)).toBe(bigGulp.enemyTick * 2 + bigGulp.release.damage + rules.slam.damage);
  });

  it("a bot Chanchu plays a duel through: it swallows and spits, and the match is the same every time", () => {
    const play = () => {
      const state = createMatch({ testGround: true, seed: 12, mode: "duel", players: [{ champion: "gulp", controller: "bot", difficulty: "hard" }, { champion: "pyra", controller: "bot", difficulty: "hard" }] });
      const events: SimEvent[] = [];
      for (let i = 0; i < 60 * 30 && state.phase !== "matchEnd"; i++) events.push(...step(state, [null, null]));
      return { state, events };
    };
    const first = play();
    const gulpId = championOfTeam(first.state, 0).id;
    expect(of(first.events, "abilityFire").filter((e) => e.unit === gulpId).length).toBeGreaterThan(10);
    expect(of(first.events, "swallow").length).toBeGreaterThan(0);
    expect(of(first.events, "spit").length).toBeGreaterThan(0);
    expect(JSON.stringify(play().state)).toBe(JSON.stringify(first.state));
    // Two bot fights of half a minute: about a second alone, past the default 5 s on a loaded runner.
  }, 30_000);
});
