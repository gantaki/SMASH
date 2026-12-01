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

  it("has four buttons: the cue on LMB, a signature on RMB, a move on Space, the ultimate on R for the bar", () => {
    for (const c of [cue, rail]) {
      expect(Object.keys(c.abilities).sort()).toEqual(["mobility", "primary", "secondary", "ultimate"]);
      expect(c.abilities.primary!.kind).toBe("cueStrike");
      expect(c.abilities.ultimate!.energyCost).toBe(rules.energy.max);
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

});

describe("the cue", () => {
  /** Charges the cue of player `who` at (x, z) for `seconds`, then lets go; returns the events of the strike. */
  const strikeFor = (s: Scene, who: 0 | 1, x: number, z: number, seconds: number): SimEvent[] => {
    const input = s.inputs[who];
    input.aim = { x, z };
    input.holdPrimary = true;
    input.press = ["primary"];
    s.run(TICK_DT);
    input.press = [];
    s.run(Math.max(0, seconds - TICK_DT));
    input.holdPrimary = false;
    return s.run(TICK_DT * 2);
  };
  const strikeOf = (events: SimEvent[]) => of(events, "cueStrike")[0];

  it("charges while held and strikes when let go: a tap is short and soft, a full charge long and hard", () => {
    const a = cue.abilities.primary!;
    if (a.kind !== "cueStrike") throw new Error("Cue's LMB is the cue");
    // Off the spot in the middle, where Rail would have footing.
    const tap = scene();
    place(tap.a, 5, 6);
    place(tap.b, 5, 6 - a.reach.min + 0.5);
    const soft = strikeOf(strikeFor(tap, 0, 5, 0, TICK_DT));
    expect(soft?.level).toBe(0);
    expect(shoveSpeed(tap.b)).toBeCloseTo(a.knockback.min / rail.stats.weight / a.knockback.duration, 3);
    const full = scene();
    place(full.a, 5, 9);
    // Beyond a tap's reach, within a full charge's.
    place(full.b, 5, 9 - a.reach.max + 0.5);
    const hard = strikeOf(strikeFor(full, 0, 5, 0, a.charge.full + 0.1));
    expect(hard?.level).toBe(1);
    expect(hard?.lines[0]!.hit).toBe(true);
    expect(shoveSpeed(full.b)).toBeCloseTo(a.knockback.max / rail.stats.weight / a.knockback.duration, 3);
  });

  it("slows its holder while charging, and sends a ball as hard as it was charged", () => {
    const a = cue.abilities.primary!;
    if (a.kind !== "cueStrike") throw new Error("Cue's LMB is the cue");
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, -9, -8);
    const b = ball(s, 0, 3);
    s.inputs[0].aim = { x: 0, z: 0 };
    s.inputs[0].holdPrimary = true;
    s.inputs[0].press = ["primary"];
    s.run(TICK_DT);
    s.inputs[0].press = [];
    expect(s.a.charge).not.toBeNull();
    s.run(a.charge.full);
    s.inputs[0].holdPrimary = false;
    s.run(TICK_DT * 2);
    expect(Math.abs(b.vz)).toBeGreaterThan(a.ballSpeed.max * 0.9);
    expect(b.pusher).toBe(s.a.id);
  });

  it("Rail's fan strikes three lines, each its own first target", () => {
    const s = scene();
    place(s.b, 0, 6);
    place(s.a, -9, -8);
    const mid = ball(s, 0, 3.5);
    const left = ball(s, -1.2, 3.6);
    const events = strikeFor(s, 1, 0, 0, TICK_DT);
    const hit = strikeOf(events);
    expect(hit?.lines).toHaveLength(3);
    expect(mid.vz).toBeLessThan(0);
    expect(left.vz).toBeLessThan(0);
  });

  it("is dropped by starting another ability, and by a stun", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, -9, -8);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].press = ["primary"];
    s.run(TICK_DT);
    s.inputs[0].press = [];
    s.inputs[0].press = ["mobility"];
    const events = s.run(TICK_DT);
    s.inputs[0].press = [];
    expect(of(events, "chargeCancel")).toHaveLength(1);
    expect(s.a.roll).not.toBeNull();
    s.inputs[0].holdPrimary = false;
    s.run(1.5);
    s.inputs[0].holdPrimary = true;
    s.a.cooldowns.primary = 0;
    s.inputs[0].press = ["primary"];
    s.run(TICK_DT);
    s.inputs[0].press = [];
    expect(s.a.charge).not.toBeNull();
    stun(s.ctx, s.a, 0.5, s.b);
    s.run(TICK_DT);
    expect(s.a.charge).toBeNull();
  });
});

describe("momentum and directional influence", () => {
  it("a shove bends a roll on its way instead of stopping it", () => {
    const s = scene();
    // Along the south side, clear of the bumpers.
    place(s.a, -6, 9);
    place(s.b, 9, -8);
    s.inputs[0].aim = { x: 6, z: 9 };
    s.inputs[0].press = ["mobility"];
    s.run(TICK_DT);
    s.inputs[0].press = [];
    s.run(0.35);
    expect(s.a.roll?.phase).toBe("go");
    const speed = Math.hypot(s.a.roll!.vx, s.a.roll!.vz);
    knock(s.ctx, s.a, 0, -1, 3, 0.2, s.b);
    expect(s.a.forced).toBeNull();
    expect(s.a.roll).not.toBeNull();
    expect(s.a.roll!.vz).toBeLessThan(0);
    expect(Math.hypot(s.a.roll!.vx, s.a.roll!.vz)).toBeCloseTo(speed, 6);
  });

  it("a champion thrown bends its flight the way it holds, up to the limit", () => {
    const fly = (hold: { x: number; z: number }) => {
      const s = scene();
      place(s.b, 0, 6);
      place(s.a, -9, -8);
      s.inputs[1].move = hold;
      knock(s.ctx, s.b, 1, 0, 6, 0.3, s.a);
      s.run(0.35);
      return { x: s.b.x, z: s.b.z };
    };
    const straight = fly({ x: 0, z: 0 });
    const bent = fly({ x: 0, z: -1 });
    expect(straight.z).toBeCloseTo(6, 3);
    expect(bent.z).toBeLessThan(6 - 0.3);
    // No more than the limit off the line it was thrown along.
    const angle = Math.atan2(6 - bent.z, bent.x);
    expect(angle).toBeLessThanOrEqual((rules.carom.di.maxDeg * Math.PI) / 180 + 1e-6);
  });
});

describe("Rail", () => {
  it("Spring Rail throws a body back without a slam, and turns a shot back as his", () => {
    const s = scene();
    // The wall across the south half, with room in front of it for a bounce on the table's doubled bumpers.
    place(s.b, 0, 8);
    place(s.a, -9, -8);
    s.press(1, "secondary", 0, 5, true);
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
    expect(fired.has("cue.cue") || fired.has("rail.fanStrike")).toBe(true);
    expect(fired.size).toBeGreaterThan(3);
  });
});
