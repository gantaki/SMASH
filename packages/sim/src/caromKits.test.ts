// Cue and Rail, the Carom table's mannequins (ADR 0019): the roster, and each mechanic their kits brought to the sim.
import { describe, expect, it } from "vitest";
import { arenas, cue, fitChampion, playableChampions, rail, rosterFor, rules, type AbilitySlot } from "@smash/content";
import {
  TICK_DT,
  championOfTeam,
  createMatch,
  createRng,
  emptyInput,
  shoveGrowth,
  step,
  type ChampionUnit,
  type MatchState,
  type Obstacle,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { hurt, knock } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { stun } from "./combat.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  inputs: [PlayerInput, PlayerInput];
  ctx: Ctx;
  run(seconds: number): SimEvent[];
  /** Presses `slot` for player `who`, aimed at (x, z), and lets one tick go by. */
  press(who: 0 | 1, slot: AbilitySlot, x: number, z: number, ex?: boolean): SimEvent[];
}

/** Cue (team 0) against Rail (team 1) on the Carom table, both human, past the countdown, the balls off the table. */
function scene(): Scene {
  const state = createMatch({
    seed: 2,
    mode: "duel",
    arena: "carom",
    players: [
      { champion: "cue", controller: "human" },
      { champion: "rail", controller: "human" },
    ],
  });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    inputs,
    ctx: { state, events: [], rng: createRng(1), dt: TICK_DT },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) out.push(...step(state, inputs));
      return out;
    },
    press(who, slot, x, z, ex = false) {
      const input = inputs[who];
      input.aim = { x, z };
      input.press = [slot];
      input.ex = ex ? [slot] : [];
      const out = step(state, inputs);
      input.press = [];
      input.ex = [];
      return out;
    },
  };
  s.run(rules.countdown + TICK_DT);
  for (const o of state.obstacles) if (o.kind === "ball") o.alive = false;
  for (const u of [s.a, s.b]) u.energy = rules.energy.max;
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};

/** A ball of the table brought back at (x, z), at rest. */
function ball(s: Scene, x: number, z: number, weight: "light" | "heavy" = "light"): Obstacle {
  const o = s.state.obstacles.find((q) => q.kind === "ball" && q.ball === weight && !q.alive)!;
  Object.assign(o, { alive: true, x, z, vx: 0, vz: 0, back: -1, pusher: -1, pusherTeam: -1 });
  return o;
}

const shoveSpeed = (u: ChampionUnit) => Math.hypot(u.forced?.vx ?? 0, u.forced?.vz ?? 0);

describe("the Carom table's roster", () => {
  it("is Cue and Rail, and they are on no other arena", () => {
    expect(rosterFor("carom").map((c) => c.id)).toEqual(["cue", "rail"]);
    for (const id of ["classic", "forge", "frost"] as const) {
      expect(rosterFor(id).some((c) => c.ruleset)).toBe(false);
      expect(rosterFor(id)).toEqual(playableChampions);
    }
    expect(arenas.carom.ruleset).toBe(cue.ruleset);
    expect(rail.ruleset).toBe("carom");
  });

  it("puts whoever picked another champion on one the arena has", () => {
    expect(fitChampion("pyra", "carom")).toBe("cue");
    expect(fitChampion("pyra", "carom", 1)).toBe("rail");
    expect(fitChampion("rail", "carom")).toBe("rail");
    expect(fitChampion("cue", "classic")).toBe(playableChampions[0]!.id);
  });

  it("fills all six slots; the ultimate costs the bar, the E button a quarter and a cooldown", () => {
    for (const c of [cue, rail]) {
      for (const slot of ["primary", "secondary", "mobility", "q", "companion", "ultimate"] as const) expect(c.abilities[slot], `${c.id} ${slot}`).toBeDefined();
      expect(c.abilities.ultimate!.energyCost).toBe(rules.energy.max);
      expect(c.abilities.companion!.energyCost).toBe(rules.energy.commandCost);
      expect(c.abilities.companion!.cooldown).toBeGreaterThan(0);
    }
  });
});

describe("Cue", () => {
  it("Bank Shot bounces off a cushion and shoves harder for it", () => {
    // Straight at Rail.
    const direct = scene();
    // Both off the spot in the middle, where Rail would have footing.
    place(direct.a, 0, 5);
    place(direct.b, 0, -4);
    direct.press(0, "secondary", 0, -4);
    let events: SimEvent[] = [];
    for (let i = 0; i < 60 && !shoveSpeed(direct.b); i++) events.push(...direct.run(TICK_DT));
    expect(of(events, "projectileBounce")).toHaveLength(0);
    const kb = cue.abilities.secondary!.kind === "projectile" ? cue.abilities.secondary!.onHit.knockback! : null;
    expect(shoveSpeed(direct.b)).toBeCloseTo(kb!.distance / rail.stats.weight / kb!.duration, 3);
    // Off the east cushion and back at Rail: one bounce.
    const banked = scene();
    place(banked.a, 6, 4);
    place(banked.b, 6, -4);
    // Aimed at the cushion halfway between them.
    banked.press(0, "secondary", 12.5, 0);
    let hitSpeed = 0;
    let bounced = 0;
    for (let i = 0; i < 90 && !hitSpeed; i++) {
      events = banked.run(TICK_DT);
      bounced += of(events, "projectileBounce").length;
      hitSpeed = shoveSpeed(banked.b);
    }
    expect(bounced).toBe(1);
    expect(hitSpeed).toBeGreaterThan(0);
    // The knockback and one bounce's worth more, over the knockback's duration, against Rail's weight.
    const per = cue.abilities.secondary!.kind === "projectile" ? cue.abilities.secondary!.ricochet!.knockbackPerBounce : 0;
    expect(hitSpeed).toBeCloseTo((kb!.distance + per) / rail.stats.weight / kb!.duration, 3);
  });

  it("Roll bounces off the cushion and sends on a ball in its way", () => {
    const s = scene();
    // Down the middle of the table toward the north cushion, where there is no pocket.
    const b = ball(s, 0, -7);
    place(s.a, 0, -4);
    place(s.b, -9, 8);
    s.press(0, "mobility", 0, -20);
    let bounces = 0;
    let fastest = 0;
    for (let i = 0; i < 90 && s.a.roll; i++) {
      bounces += of(s.run(TICK_DT), "rollBounce").length;
      fastest = Math.max(fastest, Math.hypot(b.vx, b.vz));
    }
    expect(fastest).toBeGreaterThan(rules.carom.cueSpeed);
    expect(b.pusher).toBe(s.a.id);
    expect(bounces).toBe(1);
    // Back off the cushion: he ends short of the line a body stops on against it.
    expect(s.a.z).toBeGreaterThan(-12.5 + 0.75 + 0.5);
  });

  it("Cue Ball: one at a time, it rams only Rail's side whoever knocked it, and a pocket takes it for good", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, -6, -6);
    s.press(0, "companion", 0, 2);
    const mine = () => s.state.obstacles.filter((o) => o.ball === "cue");
    expect(mine()).toHaveLength(1);
    const first = mine()[0]!;
    // Rail knocks it toward Cue: it does not ram him.
    first.vx = 0;
    first.vz = 12;
    first.pusher = s.b.id;
    first.pusherTeam = s.b.team;
    const hp = s.a.hp;
    s.run(0.5);
    expect(s.a.hp).toBe(hp);
    expect(first.pusherTeam).toBe(s.a.team);
    // A second one replaces the first.
    s.a.cooldowns.companion = 0;
    s.press(0, "companion", 3, 2);
    expect(mine()).toHaveLength(1);
    expect(mine()[0]!.id).not.toBe(first.id);
    // Into a pocket: gone, no energy for anyone.
    const cb = mine()[0]!;
    const side = arenas.carom.pockets!.find((p) => p.z === 0 && p.x > 0)!;
    Object.assign(cb, { x: side.x - 3, z: 0, vx: 10, vz: 0 });
    const energy = s.a.energy;
    const events = s.run(1);
    expect(of(events, "potted")).toEqual([expect.objectContaining({ id: cb.id, by: -1 })]);
    expect(mine()).toHaveLength(0);
    expect(s.a.energy).toBe(energy);
  });

  it("Kick: a slam after it stuns for a full second", () => {
    const s = scene();
    // Toward the west cushion, clear of the side pocket in its middle.
    place(s.a, -9, 6);
    place(s.b, -10.5, 6);
    s.press(0, "q", -12, 6);
    const events = s.run(0.5);
    const stunned = of(events, "status").find((e) => e.unit === s.b.id && e.status === "stun");
    expect(stunned?.duration).toBe(1);
  });
});

describe("Rail", () => {
  it("Grip lifts the ball nearest the cursor, carries it over a pocket and throws it at the cursor", () => {
    const s = scene();
    const side = arenas.carom.pockets!.find((p) => p.z === 0 && p.x > 0)!;
    const b = ball(s, side.x - 2.2, 0);
    place(s.b, side.x - 7, 0);
    place(s.a, -9, 8);
    s.press(1, "secondary", b.x, b.z);
    const events = s.run(0.4);
    expect(of(events, "grip")).toHaveLength(1);
    expect(b.heldBy).toBe(s.b.id);
    // Carried right over the pocket's mouth: it floats, and does not drop.
    s.inputs[1].aim = { x: side.x, z: 0 };
    s.run(0.9);
    expect(b.alive).toBe(true);
    // Then thrown toward the cursor, back where it came from (the cursor moves).
    s.inputs[1].aim = { x: 0, z: 0 };
    const thrown = s.run(0.3);
    const thrownAt = of(thrown, "gripThrow");
    expect(thrownAt).toHaveLength(1);
    const grip = rail.abilities.secondary!;
    expect(thrownAt[0]!.vx).toBeCloseTo(-(grip.kind === "grip" ? grip.throwSpeed : 0), 0);
    expect(b.heldBy).toBe(-1);
    // Let go over the mouth, it drops in: a lifted ball floats only while it is held.
    expect(of(thrown, "potted")).toEqual([expect.objectContaining({ id: b.id, by: s.b.id })]);
  });

  it("Grip drops the ball when Rail is stunned, and lifts no body", () => {
    const s = scene();
    const b = ball(s, 3, 0);
    place(s.b, 0, 0);
    place(s.a, 3, 1.5);
    // Cue stands nearer the cursor than the ball: only the ball is taken.
    s.press(1, "secondary", 3, 1.2);
    s.run(0.4);
    expect(b.heldBy).toBe(s.b.id);
    stun(s.ctx, s.b, 0.5, s.a);
    const events = s.run(TICK_DT);
    expect(of(events, "gripDrop")).toHaveLength(1);
    expect(b.heldBy).toBe(-1);
    expect(s.a.forced).toBeNull();
  });

  it("Spring Rail throws a body back without a slam, and turns a shot back as his", () => {
    const s = scene();
    // The wall across the south half, with room in front of it for a bounce on the table's doubled bumpers.
    place(s.b, 0, 8);
    place(s.a, -9, -8);
    s.press(1, "q", 0, 5, true);
    s.run(0.3);
    const wall = s.state.obstacles.find((o) => o.kind === "wall" && o.springy);
    expect(wall).toBeDefined();
    // Cue is shoved into it (from just off the spot, where he would have footing): he bounces off.
    place(s.a, 0, 3.3);
    knock(s.ctx, s.a, 0, 1, 3, 0.2, s.b);
    let events = s.run(0.3);
    expect(of(events, "slam")).toHaveLength(0);
    expect(of(events, "bumper").some((e) => e.unit === s.a.id)).toBe(true);
    // Cue's Bank Shot into it comes back his way as Rail's.
    place(s.a, 0, -2);
    s.a.forced = null;
    s.a.cooldowns.secondary = 0;
    s.run(0.6);
    place(s.a, 0, -2);
    s.press(0, "secondary", 0, 8);
    events = s.run(0.5);
    expect(of(events, "projectileBounce").length).toBeGreaterThan(0);
    expect(shoveSpeed(s.a) > 0 || s.state.projectiles.some((p) => p.team === s.b.team)).toBe(true);
  });

  it("Bumper Post stands for its time, kicks off whoever touches it, then goes", () => {
    const s = scene();
    place(s.b, 0, 0);
    place(s.a, -9, 8);
    s.press(1, "companion", 0, -4);
    const post = s.state.obstacles.find((o) => o.kind === "bumper" && o.owner === s.b.id);
    expect(post).toBeDefined();
    const spec = rail.abilities.companion!;
    expect(spec.kind).toBe("bumper");
    s.run((spec.kind === "bumper" ? spec.duration : 0) + 0.1);
    expect(s.state.obstacles.includes(post!)).toBe(false);
  });

  it("Tilt carries everyone on the ground downhill, Rail included, and rolls the balls; then the table is level", () => {
    const s = scene();
    place(s.b, 0, 0);
    place(s.a, -4, 4);
    const b = ball(s, 4, -4);
    s.press(1, "ultimate", 0, -5);
    const events = s.run(0.6 + 0.1);
    expect(of(events, "tilt")).toHaveLength(1);
    const z0 = [s.a.z, s.b.z];
    s.run(1);
    expect(s.a.z).toBeLessThan(z0[0]! - 1.5);
    expect(s.b.z).toBeLessThan(z0[1]! - 1.5);
    expect(b.vz).toBeLessThan(0);
    const end = s.run(3);
    expect(of(end, "tiltEnd")).toHaveLength(1);
    expect(s.state.tilt).toBeNull();
  });
});

describe("the spot in the middle", () => {
  it("gives footing: a champion on it is shoved a shorter way", () => {
    const s = scene();
    place(s.a, 0, 0);
    expect(shoveGrowth(s.state, s.a)).toBe(rules.carom.anchor);
    place(s.a, 0, (arenas.carom.orbDais ?? 0) + 1);
    expect(shoveGrowth(s.state, s.a)).toBe(1);
    hurt(s.ctx, s.a, s.a.maxHp, s.b, { dot: true, blow: true });
    place(s.a, 0, 0);
    expect(shoveGrowth(s.state, s.a)).toBeCloseTo((1 + rules.carom.knockbackGrowth) * rules.carom.anchor, 9);
  });

  it("charges energy for the one team on it", () => {
    const s = scene();
    s.a.energy = s.b.energy = 0;
    place(s.a, 0, 0);
    place(s.b, -9, 8);
    s.run(2);
    expect(s.a.energy).toBeGreaterThan(rules.energy.center.perSecond * 1.5);
    expect(s.b.energy).toBe(0);
  });
});

describe("bots on the table", () => {
  it("play Cue against Rail for a while with every ability in reach, and nothing breaks", () => {
    const state = createMatch({
      seed: 7,
      mode: "duel",
      arena: "carom",
      players: [
        { champion: "cue", controller: "bot", difficulty: "hard" },
        { champion: "rail", controller: "bot", difficulty: "hard" },
      ],
    });
    const fired = new Set<string>();
    for (let i = 0; i < Math.round(40 / TICK_DT) && state.phase !== "matchEnd"; i++) {
      for (const u of state.units) if (u.kind === "champion") u.energy = rules.energy.max;
      for (const e of step(state, [])) if (e.t === "abilityFire") fired.add(e.abilityId);
    }
    expect(fired.has("cue.jab") || fired.has("rail.forcePalm")).toBe(true);
    expect(fired.size).toBeGreaterThan(3);
  });
});
