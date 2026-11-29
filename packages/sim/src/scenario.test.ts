// Scripted scenarios: each gameplay rule gets a small deterministic situation (CLAUDE.md rule 5).
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { arena, boulder, pyra, grakk, hound, moon, cairn, rules, lune, gochu, kimchiJar, hoglet, owl, quill, training, wisp, type Ability, type AbilitySlot, type Champion } from "@smash/content";
import {
  TICK_DT,
  championOfSlot,
  championOfTeam,
  companionOf,
  companionPushOf,
  createMatch,
  currentSlow,
  hasStatus,
  setStatus,
  statusOf,
  statusTime,
  polylineDistance,
  emptyInput,
  floorTiles,
  veiledFrom,
  rimSegmentAt,
  runBotMatch,
  solidAt,
  step,
  tileAt,
  trainingCommand,
  trapVisibleTo,
  visibleTo,
  wallBehind,
  type ChampionUnit,
  type MatchMode,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { lendHarpoon } from "./testHarpoon.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  events: SimEvent[];
  inputs: [PlayerInput, PlayerInput];
  /** Advances `seconds`, keeping the current inputs (presses are sent once). */
  run(seconds: number): SimEvent[];
  press(team: 0 | 1, slot: AbilitySlot, aimX: number, aimZ: number): void;
}

/** Two human-controlled champions, countdown skipped, companions parked far away unless asked for. */
function scene(
  champA = "pyra",
  champB = "grakk",
  opts: { mode?: MatchMode; companions?: boolean; controllers?: ["human" | "bot", "human" | "bot"] } = {},
): Scene {
  const state = createMatch({
    seed: 7,
    mode: opts.mode ?? "duel",
    players: [
      { champion: champA, controller: opts.controllers?.[0] ?? "human" },
      { champion: champB, controller: opts.mode === "training" ? "dummy" : (opts.controllers?.[1] ?? "human") },
    ],
  });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const events: SimEvent[] = [];
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    events,
    inputs,
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        inputs[0].press = [];
        inputs[1].press = [];
      }
      events.push(...out);
      return out;
    },
    press(team, slot, aimX, aimZ) {
      inputs[team].press = [slot];
      inputs[team].aim = { x: aimX, z: aimZ };
    },
  };
  s.inputs[0].aim = { x: s.b.x, z: s.b.z };
  s.inputs[1].aim = { x: s.a.x, z: s.a.z };
  if (state.phase === "countdown") s.run(rules.countdown + TICK_DT);
  expect(state.phase).toBe("fight");
  if (!opts.companions) {
    for (const u of state.units) {
      if (u.kind === "companion") {
        u.dead = true;
        u.respawn = 1e9;
      }
    }
  }
  return s;
}

/** Puts a companion on the field as if it had just been summoned (tests then set what it is doing). */
const out = <T extends { dead: boolean; respawn: number }>(c: T): T => {
  c.dead = false;
  c.respawn = 0;
  return c;
};

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

describe("determinism", () => {
  it("replays a bot match identically from the same seed", () => {
    const a = runBotMatch({ seed: 99, champions: ["pyra", "grakk"] });
    const b = runBotMatch({ seed: 99, champions: ["pyra", "grakk"] });
    expect(a).toEqual(b);
    expect(a.winner).not.toBe(-1);
  });

  it("continues identically from a JSON copy of the state (snapshot / rollback ready)", () => {
    const mk = () =>
      createMatch({ seed: 5, mode: "duel", players: [{ champion: "pyra", controller: "bot" }, { champion: "grakk", controller: "bot" }] });
    const live = mk();
    for (let i = 0; i < 900; i++) step(live, [null, null]);
    const copy = JSON.parse(JSON.stringify(live)) as MatchState;
    for (let i = 0; i < 900; i++) {
      step(live, [null, null]);
      step(copy, [null, null]);
    }
    expect(copy).toEqual(live);
  });
});

describe("movement", () => {
  it("reaches top speed within the acceleration time and stops within the deceleration time", () => {
    const s = scene();
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 0 };
    s.run(rules.movement.accelTime + 2 * TICK_DT);
    expect(s.a.vx).toBeCloseTo(pyra.stats.moveSpeed, 3);
    s.inputs[0].move = { x: 0, z: 0 };
    s.run(rules.movement.decelTime + 2 * TICK_DT);
    expect(s.a.vx).toBe(0);
  });

  it("moves at the same speed in every direction, diagonals included", () => {
    const s = scene();
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 1 };
    s.run(0.5);
    expect(Math.hypot(s.a.vx, s.a.vz)).toBeCloseTo(pyra.stats.moveSpeed, 3);
  });

  it("slows down while winding up and cannot move while stunned", () => {
    const s = scene();
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 0 };
    s.press(0, "secondary", 0, -10);
    s.run(0.3);
    expect(s.a.cast?.slot).toBe("secondary");
    expect(s.a.vx).toBeCloseTo(pyra.stats.moveSpeed * pyra.abilities.secondary!.castMoveMultiplier!, 3);
    setStatus(s.a, "stun", { time: 1 });
    s.run(0.1);
    expect(s.a.vx).toBe(0);
  });
});

describe("casting", () => {
  it("fires after the wind-up, and starts the cooldown only then", () => {
    const s = scene();
    const bolt = pyra.abilities.primary!;
    s.press(0, "primary", s.b.x, s.b.z);
    s.run(bolt.castTime! - 2 * TICK_DT);
    expect(s.state.projectiles).toHaveLength(0);
    expect(s.a.cooldowns.primary).toBe(0);
    s.run(4 * TICK_DT);
    expect(s.state.projectiles).toHaveLength(1);
    expect(s.a.cooldowns.primary).toBeGreaterThan(0);
  });

  it("is interrupted by a stun without spending the cooldown or the energy", () => {
    const s = scene();
    s.a.energy = 100;
    s.press(0, "ultimate", 0, 0);
    s.run(0.1);
    expect(s.a.cast?.slot).toBe("ultimate");
    setStatus(s.a, "stun", { time: 0.5 });
    s.a.cast = null;
    s.run(1);
    expect(s.state.grounds).toHaveLength(0);
    expect(s.a.energy).toBeGreaterThanOrEqual(100);
  });

  it("keeps a press made during a long wind-up until the wind-up is over", () => {
    const s = scene("pyra", "grakk");
    const bolt = pyra.abilities.primary!;
    const heavy = pyra.abilities.secondary!;
    expect((heavy.castTime ?? 0) + (heavy.recovery ?? 0)).toBeGreaterThan(rules.inputBuffer);
    s.press(0, "secondary", 0, 10);
    s.run(TICK_DT);
    expect(s.a.cast?.slot).toBe("secondary");
    s.press(0, "primary", 0, 10);
    const ev = s.run((heavy.castTime ?? 0) + (heavy.recovery ?? 0) + (bolt.castTime ?? 0) + 0.1);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["secondary", "primary"]);
  });

  it("uses every press of one tick, in order (two buttons in one frame)", () => {
    const s = scene("lune", "grakk", { companions: true });
    place(s.a, 0, -4);
    place(s.b, 10, 10);
    s.a.energy = rules.energy.max;
    s.inputs[0].aim = { x: 0, z: 6 };
    s.inputs[0].press = ["primary", "companion", "secondary"];
    const first = s.run(TICK_DT);
    // The command does not wait for the wind-up: it goes in the same tick.
    expect(of(first, "castStart").map((e) => e.slot)).toEqual(["primary"]);
    expect(of(first, "abilityFire").map((e) => e.slot)).toEqual(["companion"]);
    // Ebb waits for the volley.
    const rest = s.run(2);
    expect(of(rest, "abilityFire").map((e) => e.slot)).toEqual(["primary", "secondary"]);
  });

  it("a press of one tick that cannot start yet does not hold back the next one, and goes once it can", () => {
    const s = scene("lune", "grakk");
    place(s.a, 0, -4);
    place(s.b, 10, 10);
    // Ready again before the volley is out.
    s.a.cooldowns.secondary = 0.1;
    s.inputs[0].aim = { x: 0, z: 6 };
    s.inputs[0].press = ["secondary", "primary"];
    const ev = s.run(TICK_DT);
    expect(of(ev, "castStart").map((e) => e.slot)).toEqual(["primary"]);
    expect(of(s.run(2), "abilityFire").map((e) => e.slot)).toEqual(["primary", "secondary"]);
  });

  it("buffers a press made slightly too early", () => {
    const s = scene();
    s.a.cooldowns.mobility = rules.inputBuffer - 0.05;
    const before = { x: s.a.x, z: s.a.z };
    s.press(0, "mobility", 5, 10);
    s.run(rules.inputBuffer);
    expect(Math.hypot(s.a.x - before.x, s.a.z - before.z)).toBeGreaterThan(3);
  });
});

describe("cancelling a cast", () => {
  it("aborts the wind-up for free, then cannot cancel again for a moment", () => {
    const s = scene();
    s.press(0, "secondary", 0, -10);
    s.run(0.2);
    expect(s.a.cast?.slot).toBe("secondary");
    s.inputs[0].cancel = true;
    const ev = s.run(TICK_DT);
    s.inputs[0].cancel = false;
    expect(of(ev, "castCancel")[0]?.reason).toBe("cancelled");
    expect(s.a.cast).toBeNull();
    s.run(1);
    expect(s.state.projectiles).toHaveLength(0);
    expect(s.a.cooldowns.secondary).toBe(0);

    // The cancel itself is on cooldown: a second wind-up started right away cannot be cancelled.
    s.a.cancelLock = rules.cancelCast.cooldown;
    s.press(0, "secondary", 0, -10);
    s.run(0.1);
    s.inputs[0].cancel = true;
    s.run(TICK_DT);
    s.inputs[0].cancel = false;
    expect(s.a.cast?.slot).toBe("secondary");
  });

  it("stops a channel but does not refund it", () => {
    const s = scene("grakk", "pyra");
    s.a.energy = 100;
    s.press(0, "ultimate", 0, 0);
    s.run(0.3);
    expect(s.a.channel).not.toBeNull();
    s.inputs[0].cancel = true;
    s.run(TICK_DT);
    expect(s.a.channel).toBeNull();
    expect(s.a.energy).toBeLessThan(5);
  });

  it("reports stuns as interruptions, not cancels", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 5, 10);
    place(s.b, 5, 8);
    s.press(1, "secondary", 5, 10);
    s.run(0.1);
    s.press(0, "e", 5, 8);
    const ev = s.run(0.5);
    expect(of(ev, "castCancel").map((e) => e.reason)).toEqual(["interrupted"]);
  });
});

describe("slows", () => {
  it("a fading snare starts at full strength and wears off linearly", () => {
    const s = scene("grakk", "pyra");
    const cleave = grakk.abilities.primary!;
    const snare = cleave.kind === "cone" ? cleave.onHit.status?.find((st) => st.id === "slow") : undefined;
    if (!snare) throw new Error("expected a cone with a slow");
    const { amount = 0, duration } = snare;
    place(s.a, 0, 15);
    place(s.b, 0, 13);
    s.press(0, "primary", 0, 0);
    s.run(cleave.castTime! + TICK_DT);
    expect(statusOf(s.b, "slow")?.fading).toBe(true);
    expect(currentSlow(s.b)).toBeCloseTo(amount, 1);
    s.run(duration / 2);
    expect(currentSlow(s.b)).toBeCloseTo(amount / 2, 1);
    s.inputs[1].move = { x: 1, z: 0 };
    s.run(duration / 2 + 0.2);
    expect(currentSlow(s.b)).toBe(0);
    expect(s.b.vx).toBeCloseTo(pyra.stats.moveSpeed, 3);
  });

  it("a light snare does not replace a heavier slow", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 5, 14);
    place(s.b, 5, 12);
    setStatus(s.b, "slow", { time: 1.5, amount: 0.5 });
    s.press(0, "primary", 5, 0);
    s.run(0.4);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
    expect(statusOf(s.b, "slow")?.fading).toBe(false);
    expect(currentSlow(s.b)).toBe(0.5);
  });
});

describe("projectiles", () => {
  it("fly at the ability's speed and hit for its damage", () => {
    const s = scene();
    place(s.a, 5.1, 6);
    place(s.b, 5.1, -4);
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("expected projectile");
    s.press(0, "primary", 5.1, -4);
    const ev = s.run(bolt.castTime! + 10 / bolt.speed + 0.1);
    const hit = of(ev, "damage").filter((e) => e.target === s.b.id);
    expect(hit).toHaveLength(1);
    expect(hit[0]!.amount).toBe(bolt.onHit.damage);
    expect(s.a.energy).toBeGreaterThan(bolt.onHit.damage * rules.energy.perDamage);
  });

  it("are stopped by stone pillars", () => {
    const s = scene();
    place(s.a, 7.5, 12);
    place(s.b, 7.5, 3);
    s.press(0, "primary", 7.5, 3);
    const ev = s.run(1.5);
    expect(of(ev, "projectileEnd").map((e) => e.reason)).toEqual(["blocked"]);
    expect(s.b.hp).toBe(s.b.maxHp);
  });

  it("break wood walls, which stay broken until the next round", () => {
    const s = scene();
    place(s.a, 0, 10.5);
    place(s.b, 13, -5);
    const wall = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 0, z: wall.z };
    s.run(5);
    expect(wall.alive).toBe(false);
    // Nothing is rebuilt during a round (wood used to come back after 20 s).
    s.inputs[0].holdPrimary = false;
    s.run(25);
    expect(wall.alive).toBe(false);
    s.b.hp = 1;
    place(s.b, 0, 3);
    s.press(0, "primary", 0, 3);
    s.run(1 + rules.roundEndDelay + 0.2);
    expect(s.state.round).toBe(2);
    expect(wall.alive).toBe(true);
    expect(wall.hp).toBe(wall.maxHp);
  });

  it("split into three when Pyra's Fireball passes through her Wisp", () => {
    const s = scene("pyra", "grakk", { companions: true });
    place(s.a, -10, 14);
    place(s.b, 10, -14);
    const wisp = out(companionOf(s.state, s.a)!);
    wisp.mode = "sentry";
    wisp.modeTime = 99;
    wisp.tx = -10;
    wisp.tz = 10;
    place(wisp, -10, 10);
    s.press(0, "secondary", -10, 0);
    const ev = s.run(1.2);
    expect(of(ev, "companionInteract")[0]?.kind).toBe("split");
    // The Fireball itself plus the three shards.
    expect(of(ev, "projectileSpawn").filter((e) => e.owner === s.a.id)).toHaveLength(4);
  });

  it("pull Grakk to his Hound when a hook (the Harpoon) hits it", () => {
    onTestFinished(lendHarpoon());
    const s = scene("grakk", "pyra", { companions: true });
    place(s.a, 0, 14);
    place(s.b, 14, -10);
    const hound = out(companionOf(s.state, s.a)!);
    hound.mode = "cover";
    hound.modeTime = 99;
    place(hound, 0, 8);
    s.press(0, "secondary", 0, 8);
    s.run(1.2);
    expect(Math.hypot(s.a.x - hound.x, s.a.z - hound.z)).toBeLessThan(2.2);
  });

  it("Grakk's Axe Throw hits for its damage and a fading slow, and pulls nothing", () => {
    const axe = grakk.abilities.secondary!;
    if (axe.kind !== "projectile") throw new Error("expected a projectile");
    const slow = axe.onHit.status?.find((st) => st.id === "slow");
    expect(slow?.fading).toBe(true);
    expect(axe.hook).toBeFalsy();
    expect(axe.onHit.pull).toBeUndefined();
    const s = scene("grakk", "pyra");
    place(s.a, 0, 14);
    place(s.b, 0, 7);
    s.press(0, "secondary", 0, 7);
    const ev = s.run(axe.castTime! + 7 / axe.speed + 0.1);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id).map((e) => e.amount)).toEqual([axe.onHit.damage]);
    expect(statusOf(s.b, "slow")?.fading).toBe(true);
    expect(currentSlow(s.b)).toBeGreaterThan(slow!.amount! * 0.8);
    // Not dragged in: a hook would have left her 1.5 m from Grakk.
    expect(s.a.z - s.b.z).toBeGreaterThan(5);
  });

  it("Grakk's Axe Throw through his own Hound flies on: it does not pull him to it", () => {
    const s = scene("grakk", "pyra", { companions: true });
    place(s.a, 0, 14);
    place(s.b, 14, -10);
    const hound = out(companionOf(s.state, s.a)!);
    hound.mode = "cover";
    hound.modeTime = 99;
    place(hound, 0, 8);
    s.press(0, "secondary", 0, 8);
    s.run(1.2);
    expect(Math.hypot(s.a.x, s.a.z - 14)).toBeLessThan(0.5);
  });
});

describe("energy and weight", () => {
  it("a companion command needs a quarter of the energy bar, spends it and starts its cooldown", () => {
    const s = scene("pyra", "grakk", { companions: true });
    place(s.a, 0, 10);
    place(s.b, 0, -10);
    const fired = (ev: SimEvent[]) => of(ev, "abilityFire").filter((e) => e.unit === s.a.id && e.slot === "companion");

    s.a.energy = rules.energy.commandCost - 5;
    s.press(0, "companion", 0, 4);
    expect(fired(s.run(0.1))).toHaveLength(0);
    expect(s.a.cooldowns.companion).toBe(0);

    s.a.energy = rules.energy.commandCost + 5;
    s.press(0, "companion", 0, 4);
    expect(fired(s.run(0.1))).toHaveLength(1);
    expect(s.a.energy).toBeGreaterThanOrEqual(5);
    expect(s.a.energy).toBeLessThan(6);
    expect(s.a.cooldowns.companion).toBeGreaterThan(0);

    // Enough energy again, but the cooldown still holds the command back.
    s.a.energy = rules.energy.max;
    s.press(0, "companion", 0, 4);
    expect(fired(s.run(0.1))).toHaveLength(0);
    expect(s.a.energy).toBe(rules.energy.max);
  });

  it("the same shove moves a heavy champion less than a light one", () => {
    const bash = grakk.abilities.e!;
    if (bash.kind !== "cone" || !bash.onHit.knockback) throw new Error("expected a knockback cone");
    const distance = bash.onHit.knockback.distance;
    // Out in the open: nothing to slam into.
    const shove = (target: "pyra" | "grakk") => {
      const s = scene("grakk", target);
      place(s.a, 2, 10);
      place(s.b, 2, 12);
      s.press(0, "e", 2, 12);
      const ev = s.run(1);
      expect(of(ev, "slam")).toHaveLength(0);
      return s.b.z - 12;
    };
    const light = shove("pyra");
    const heavy = shove("grakk");
    expect(pyra.stats.weight).toBeLessThan(grakk.stats.weight);
    expect(Math.abs(light - distance / pyra.stats.weight)).toBeLessThan(0.15);
    expect(Math.abs(heavy - distance / grakk.stats.weight)).toBeLessThan(0.15);
    expect(heavy).toBeLessThan(light);
  });
});

describe("damage events", () => {
  it("say where a projectile hit came from: a point behind it on its path", () => {
    const s = scene();
    place(s.a, 5.1, 6);
    place(s.b, 5.1, -4);
    s.press(0, "primary", 5.1, -4);
    const hit = of(s.run(1.2), "damage").find((e) => e.target === s.b.id)!;
    expect(hit.source).toBe(s.a.id);
    expect(hit.fromX).toBeCloseTo(5.1);
    // The bolt flew toward -z, so its origin is on the +z side of the target.
    expect(hit.fromZ!).toBeGreaterThan(hit.z);
  });

  it("report a companion's bite from the companion, while its owner gets the credit", () => {
    const s = scene("grakk", "pyra", { companions: true });
    // Owner to the left of the victim, hound on its right (within the hound's leash).
    place(s.a, -2, -4);
    place(s.b, 6, -4);
    const hound = out(companionOf(s.state, s.a)!);
    Object.assign(hound, { x: 7.2, z: -4, mode: "engage", modeTime: 5, target: s.b.id, attackTimer: 0 });
    const bite = of(s.run(0.3), "damage").find((e) => e.target === s.b.id)!;
    expect(bite.source).toBe(s.a.id);
    expect(Math.hypot(bite.fromX! - hound.x, bite.fromZ! - hound.z)).toBeLessThan(0.5);
    // The hit came from the far side of the victim, not from the owner's side.
    expect(bite.fromX!).toBeGreaterThan(bite.x);
    expect(s.a.x).toBeLessThan(bite.x);
  });

  it("carry no origin for damage without a direction", () => {
    const s = scene();
    setStatus(s.b, "burn", { time: 1, amount: 4, tick: 0, source: s.a.id });
    const tick = of(s.run(0.2), "damage").find((e) => e.target === s.b.id)!;
    expect(tick.dot).toBe(true);
    expect(tick.fromX).toBeUndefined();
    expect(tick.fromZ).toBeUndefined();
  });
});

describe("melee and control", () => {
  it("Cleave is a narrow chop: it hits straight ahead at full reach, not 45° off the aim", () => {
    const cleave = grakk.abilities.primary!;
    if (cleave.kind !== "cone") throw new Error("expected a cone");
    const hits = (angle: number, dist: number) => {
      const s = scene("grakk", "pyra");
      place(s.a, -5, 10);
      place(s.b, -5 + Math.sin(angle) * dist, 10 + Math.cos(angle) * dist);
      s.press(0, "primary", -5, 20);
      s.run(cleave.castTime! + 0.1);
      return s.b.hp < s.b.maxHp;
    };
    expect(hits(0, cleave.range)).toBe(true);
    expect(hits(Math.PI / 4, 2)).toBe(false);
  });

  it("Cleave hits what is in front of Grakk, not behind him", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 0, 14);
    place(s.b, 0, 12);
    s.press(0, "primary", 0, 0);
    s.run(0.5);
    expect(s.b.hp).toBe(s.b.maxHp - 14);
    s.run(0.5);
    s.press(0, "primary", 0, 20);
    s.inputs[0].aim = { x: 0, z: 20 };
    s.run(0.5);
    expect(s.b.hp).toBe(s.b.maxHp - 14);
  });

  it("Shield Bash into the arena wall is a slam: longer stun and extra damage", () => {
    const s = scene("grakk", "pyra");
    const edge = arena.radius - arena.wallMargin;
    place(s.a, 0, edge - 2.4);
    place(s.b, 0, edge - 0.5);
    s.press(0, "e", 0, edge);
    const ev = s.run(0.6);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - 10 - (rules.slam.damage + 10));
    expect(statusTime(s.b, "stun")).toBeGreaterThan(0.6);
    // The slam comes right before the stun it causes: the client keys the wall-stun sound on that order.
    const at = ev.findIndex((e) => e.t === "slam");
    expect(ev[at + 1]).toMatchObject({ t: "status", unit: s.b.id, status: "stun" });
  });

  it("Counter negates the hit, stuns the attacker and empowers the next Cleave", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 5, 10);
    place(s.b, 5, 4);
    s.press(0, "q", 5, 4);
    s.press(1, "primary", 5, 10);
    const ev = s.run(0.9);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(0);
    expect(statusTime(s.a, "empowered")).toBeGreaterThan(0);
  });

  it("Ring of Fire explodes after its delay and stuns", () => {
    const s = scene();
    place(s.a, 0, 8);
    place(s.b, 0, 0.5);
    const ring = pyra.abilities.e!;
    if (ring.kind !== "groundAoe") throw new Error("expected groundAoe");
    s.press(0, "e", 0, 0.5);
    s.run(ring.castTime! + ring.delay - 0.1);
    expect(s.b.hp).toBe(s.b.maxHp);
    s.run(0.2);
    expect(s.b.hp).toBe(s.b.maxHp - ring.onHit.damage);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(0);
  });

  it("a rooted champion cannot use mobility but can still attack", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 0, 14);
    place(s.b, 0, 12);
    setStatus(s.a, "root", { time: 1 });
    s.press(0, "mobility", 0, 0);
    s.run(0.2);
    expect(s.a.leap).toBeNull();
    s.press(0, "primary", 0, 0);
    s.run(0.5);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
  });

  it("Whirlwind makes Grakk unstoppable", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 0, 10);
    place(s.b, 0, 8);
    s.a.energy = 100;
    s.press(0, "ultimate", 0, 8);
    s.run(0.1);
    s.press(1, "q", 0, 10);
    s.run(0.2);
    expect(s.a.forced).toBeNull();
    expect(s.a.channel).not.toBeNull();
  });
});

describe("rounds", () => {
  it("ends the round when a champion dies and the match at two wins", () => {
    const s = scene();
    for (let round = 1; round <= 2; round++) {
      s.b.hp = 1;
      setStatus(s.b, "burn", { time: 1, amount: 10, tick: 0 });
      const ev = s.run(0.2);
      expect(of(ev, "roundEnd")[0]?.winner).toBe(0);
      s.run(rules.roundEndDelay + rules.countdown + 0.1);
    }
    expect(s.state.phase).toBe("matchEnd");
    expect(s.state.winner).toBe(0);
  });

  it("replays the round without scoring when both champions die in the same tick", () => {
    const s = scene();
    for (const u of [s.a, s.b]) {
      u.hp = 1;
      setStatus(u, "burn", { time: 1, amount: 10, tick: 0 });
    }
    const ev = s.run(0.2);
    expect(of(ev, "roundEnd")[0]?.winner).toBe(-1);
    expect(s.state.score).toEqual([0, 0]);
    s.run(rules.roundEndDelay + 0.1);
    expect(s.state.phase).toBe("countdown");
  });

  it("spawns the orb and rewards the last hitter", () => {
    const s = scene();
    s.state.roundTime = arena.orb.spawnAt;
    s.run(0.1);
    expect(s.state.orb.alive).toBe(true);
    s.a.hp = 100;
    s.state.orb.hp = 1;
    place(s.a, 4, 4);
    place(s.b, 15, -10);
    s.press(0, "primary", 0, 0);
    const ev = s.run(1);
    expect(of(ev, "orbBreak")[0]?.by).toBe(s.a.id);
    expect(s.a.hp).toBe(100 + arena.orb.reward.heal);
    expect(s.state.orb.alive).toBe(false);
  });
});

describe("sudden death", () => {
  const cfg = arena.suddenDeath;

  it("starts at the configured time, shrinks the zone and hurts outside it", () => {
    const s = scene();
    place(s.a, 0, arena.radius - arena.wallMargin);
    s.state.roundTime = cfg.startAt - 0.05;
    const ev = s.run(0.2);
    expect(of(ev, "suddenDeath")).toHaveLength(1);
    s.run(10);
    expect(s.state.suddenDeath.zoneRadius).toBeCloseTo(arena.radius - 10.15 * cfg.zone.shrinkSpeed, 1);
    const zoneHits = of(s.events, "damage").filter((e) => e.target === s.a.id && e.source === -1);
    expect(zoneHits.length).toBeGreaterThanOrEqual(10);
  });

  it("opens rifts in point-symmetric pairs", () => {
    const s = scene();
    s.state.roundTime = cfg.startAt;
    s.run(cfg.rifts.firstAfter + cfg.rifts.interval + 0.2);
    expect(s.state.rifts).toHaveLength(4);
    const [r0, r1] = s.state.rifts;
    r0!.points.forEach((p, i) => {
      expect(r1!.points[i]!.x).toBeCloseTo(-p.x);
      expect(r1!.points[i]!.z).toBeCloseTo(-p.z);
    });
  });

  it("keeps the centre free of rifts and never has more than the allowed number open", () => {
    const s = scene();
    place(s.a, 0, 2);
    place(s.b, 0, -2);
    s.state.roundTime = cfg.startAt;
    let most = 0;
    for (let i = 0; i < 80; i++) {
      // Keep both champions alive so the round (and the rifts) keep going.
      s.a.hp = s.a.maxHp;
      s.b.hp = s.b.maxHp;
      s.run(1);
      const open = s.state.rifts.filter((r) => !r.closing && r.phase !== "closing");
      most = Math.max(most, open.length);
      for (const r of s.state.rifts) expect(polylineDistance(r.points, 0, 0)).toBeGreaterThanOrEqual(cfg.rifts.centerClear - 1e-9);
    }
    expect(most).toBe(cfg.rifts.maxActivePairs * 2);
    // Old rifts really go away: far fewer exist than were ever opened.
    expect(s.state.suddenDeath.pairsSpawned).toBeGreaterThan(cfg.rifts.maxActivePairs * 3);
    expect(s.state.rifts.length).toBeLessThanOrEqual((cfg.rifts.maxActivePairs + 1) * 2);
  });

  it("a rift only hurts while erupting, and only who stands over the crack", () => {
    const s = scene();
    s.state.roundTime = cfg.startAt;
    place(s.a, 0, 3);
    place(s.b, 0, -3);
    s.run(cfg.rifts.firstAfter + 0.1);
    const rift = s.state.rifts[0]!;
    // Lay the crack under champion A; B stands 6 m away from it.
    rift.points = [
      { x: -3, z: 3 },
      { x: 3, z: 3 },
    ];
    s.state.rifts.length = 1;
    expect(rift.phase).toBe("warn");
    s.run(rift.time - 0.1);
    expect(s.a.hp).toBe(s.a.maxHp);
    const ev = s.run(0.2 + cfg.rifts.cycle.erupt);
    expect(of(ev, "riftErupt")).toHaveLength(1);
    expect(s.a.hp).toBeLessThanOrEqual(s.a.maxHp - cfg.rifts.damage * 2);
    expect(s.b.hp).toBe(s.b.maxHp);
    const hp = s.a.hp;
    s.run(cfg.rifts.cycle.dormant - 0.2);
    expect(rift.phase).toBe("dormant");
    expect(s.a.hp).toBe(hp);
  });
});

describe("destructible arena", () => {
  /** Knocks a tile out at once (no crumbling): a hole. */
  const hole = (s: Scene, x: number, z: number) => {
    s.state.floor.hp[tileAt(x, z)] = 0;
  };
  const intact = (s: Scene) => s.state.floor.hp.every((hp) => hp === arena.floor.hp);
  const ring = pyra.abilities.e!;
  if (ring.kind !== "groundAoe") throw new Error("expected groundAoe");

  it("lays the floor out in rings: every point of the arena is on exactly one tile, point-symmetrically", () => {
    const f = arena.floor;
    expect(f.tilesPerRing % 2).toBe(0);
    expect(floorTiles).toHaveLength(1 + (f.tilesPerRing * f.rings * (f.rings + 1)) / 2);
    floorTiles.forEach((t, i) => {
      expect(tileAt(t.x, t.z)).toBe(i);
      const mirror = floorTiles[tileAt(-t.x, -t.z)]!;
      expect(mirror.x).toBeCloseTo(-t.x, 9);
      expect(mirror.z).toBeCloseTo(-t.z, 9);
    });
    expect(tileAt(0, arena.radius + 0.01)).toBe(-1);
    expect(tileAt(arena.radius - 0.01, 0)).toBeGreaterThan(0);
    // Two tiles of the outer ring under every section of the arena wall.
    const outer = floorTiles.filter((t) => t.ring === f.rings);
    expect(outer).toHaveLength(arena.rim.segments * 2);
    const perSection = new Map<number, number>();
    for (const t of outer) perSection.set(rimSegmentAt(t.x, t.z), (perSection.get(rimSegmentAt(t.x, t.z)) ?? 0) + 1);
    expect([...perSection.values()].every((n) => n === 2)).toBe(true);
  });

  it("a ground blast cracks the floor; a second one breaks it, the tiles hang for a moment, then drop with whoever stands on them", () => {
    const s = scene();
    // Outside the orb's dais (which never breaks).
    place(s.a, 0, 12);
    place(s.b, 0, 7);
    const under = tileAt(0, 7);
    s.press(0, "e", 0, 7);
    const first = s.run(ring.castTime! + ring.delay + 0.1);
    expect(of(first, "floorCrack")[0]!.tiles).toContain(under);
    expect(s.state.floor.hp[under]).toBe(arena.floor.hp - ring.floorDamage);
    expect(of(first, "floorCrumble")).toHaveLength(0);

    s.a.cooldowns.e = 0;
    delete s.b.status.stun;
    s.press(0, "e", 0, 7);
    const second = s.run(ring.castTime! + ring.delay + 0.1);
    expect(of(second, "floorCrumble")[0]!.tiles).toContain(under);
    expect(s.state.floor.hp[under]).toBe(0);
    // Broken, but still there: this is the telegraph.
    expect(solidAt(s.state, 0, 7)).toBe(true);
    expect(s.b.dead).toBe(false);

    const drop = s.run(arena.floor.crumbleTime);
    expect(of(drop, "floorDrop")[0]!.tiles).toContain(under);
    expect(solidAt(s.state, 0, 7)).toBe(false);
    expect(of(drop, "fall").map((e) => e.unit)).toEqual([s.b.id]);
    expect(s.b.dead).toBe(true);
    expect(of(drop, "roundEnd")[0]!.winner).toBe(0);
  });

  it("there is time to walk off a crumbling tile", () => {
    const s = scene();
    place(s.a, 0, 12);
    place(s.b, 0, 4);
    hole(s, 0, 4);
    s.state.floor.crumbling.push({ tile: tileAt(0, 4), time: arena.floor.crumbleTime });
    s.inputs[1].move = { x: 1, z: 0 };
    const ev = s.run(arena.floor.crumbleTime + 0.2);
    expect(of(ev, "floorDrop")).toHaveLength(1);
    expect(s.b.dead).toBe(false);
  });

  it("only what strikes the ground hurts the floor: projectiles, melee, novas and channels do not", () => {
    const cases: [string, string, AbilitySlot][] = [
      ["pyra", "grakk", "primary"],
      ["pyra", "grakk", "secondary"],
      ["pyra", "grakk", "q"],
      ["grakk", "pyra", "primary"],
      ["grakk", "pyra", "e"],
      ["grakk", "pyra", "ultimate"],
    ];
    for (const [caster, target, slot] of cases) {
      const s = scene(caster, target);
      place(s.a, -5, 3);
      place(s.b, -5, 1);
      s.a.energy = rules.energy.max;
      s.press(0, slot, -5, 1);
      const ev = s.run(3);
      expect(of(ev, "abilityFire"), `${caster} ${slot}`).toHaveLength(1);
      expect(s.b.hp, `${caster} ${slot}`).toBeLessThan(s.b.maxHp);
      expect(intact(s), `${caster} ${slot}`).toBe(true);
    }
  });

  it("a leap landing strikes the ground: the third one on the same spot goes through", () => {
    const s = scene("grakk", "pyra");
    const leap = grakk.abilities.mobility!;
    if (leap.kind !== "leap") throw new Error("expected leap");
    place(s.b, 10, -10);
    const broke: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      place(s.a, 0, 13);
      s.a.cooldowns.mobility = 0;
      s.press(0, "mobility", 0, 8);
      broke.push(of(s.run(leap.duration + 0.1), "floorCrumble").length > 0);
    }
    expect(broke).toEqual([false, false, true]);
  });

  it("a projectile hits the arena wall, breaks its section, and the next one flies out through the gap", () => {
    const s = scene();
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("expected projectile");
    // Straight at the middle of a section, from 6 m away.
    const section = 2;
    const a = (section * Math.PI * 2) / arena.rim.segments;
    const at = (r: number) => ({ x: Math.sin(a) * r, z: Math.cos(a) * r });
    place(s.a, at(12).x, at(12).z);
    place(s.b, -10, -10);
    expect(rimSegmentAt(at(18).x, at(18).z)).toBe(section);
    s.state.rim[section] = bolt.onHit.damage + 1;
    s.press(0, "primary", at(30).x, at(30).z);
    const hit = s.run(0.8);
    expect(of(hit, "rimHit")[0]!.segment).toBe(section);
    expect(of(hit, "projectileEnd")[0]!.reason).toBe("blocked");
    expect(s.state.rim[section]).toBe(1);

    s.press(0, "primary", at(30).x, at(30).z);
    const broke = s.run(0.8);
    expect(of(broke, "rimBreak")[0]).toMatchObject({ segment: section, fell: false });
    expect(s.state.rim[section]).toBe(0);

    s.press(0, "primary", at(30).x, at(30).z);
    const through = of(s.run(1.2), "projectileEnd")[0]!;
    expect(through.reason).toBe("expired");
    expect(Math.hypot(through.x, through.z)).toBeGreaterThan(arena.radius);
    expect(intact(s)).toBe(true);
  });

  it("a slam damages the wall section; with the section gone the same shove is a ring-out, credited to the pusher", () => {
    const edge = arena.radius - arena.wallMargin;
    const bash = (prepare: (s: Scene) => void) => {
      const s = scene("grakk", "pyra");
      place(s.a, 0.5, edge - 2.4);
      place(s.b, 0.5, edge - 0.5);
      prepare(s);
      s.press(0, "e", 0.5, edge);
      return { s, ev: s.run(0.6) };
    };
    const section = rimSegmentAt(0.5, edge);
    const wall = bash(() => {});
    expect(of(wall.ev, "slam")).toHaveLength(1);
    expect(wall.s.state.rim[section]).toBe(arena.rim.hp - rules.slam.structureDamage);
    expect(wall.s.b.dead).toBe(false);

    // A section that has taken one body gives way under the second.
    const second = bash((s) => {
      s.state.rim[section] = arena.rim.hp - rules.slam.structureDamage;
    });
    expect(of(second.ev, "slam")).toHaveLength(1);
    expect(of(second.ev, "rimBreak")[0]).toMatchObject({ segment: section });
    expect(second.s.state.rim[section]).toBe(0);

    const gap = bash((s) => {
      s.state.rim[section] = 0;
    });
    expect(of(gap.ev, "slam")).toHaveLength(0);
    expect(of(gap.ev, "fall")[0]).toMatchObject({ unit: gap.s.b.id, by: gap.s.a.id });
    expect(gap.s.b.dead).toBe(true);
    expect(of(gap.ev, "roundEnd")[0]!.winner).toBe(0);
  });

  it("a knockback across a hole ends in it; a shield does not help", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 4, 2);
    place(s.b, 4, 4);
    setStatus(s.b, "shield", { time: 5, amount: 100 });
    hole(s, 4, 6.3);
    s.press(0, "e", 4, 4);
    const ev = s.run(0.6);
    expect(of(ev, "fall")[0]).toMatchObject({ unit: s.b.id, by: s.a.id });
    expect(s.b.dead).toBe(true);

  });

  it("a pull flies over a hole: only a pull that ends in one is a fall", () => {
    onTestFinished(lendHarpoon());
    const h = scene("grakk", "pyra");
    place(h.a, -5, 1);
    place(h.b, -5, 9);
    hole(h, -5, 5);
    h.press(0, "secondary", -5, 9);
    const pulled = h.run(1.5);
    expect(of(pulled, "fall")).toHaveLength(0);
    expect(h.b.dead).toBe(false);
    expect(h.b.z).toBeLessThan(4);

    const into = scene("grakk", "pyra");
    place(into.a, -5, 1);
    place(into.b, -5, 9);
    expect(tileAt(-5, 2.5)).not.toBe(tileAt(-5, 1));
    hole(into, -5, 2.5);
    into.press(0, "secondary", -5, 9);
    const end = into.run(1.5);
    expect(of(end, "fall")[0]).toMatchObject({ unit: into.b.id, by: into.a.id });
  });

  it("a charge stopped over a hole by a stun is a fall credited to whoever stunned", () => {
    // Cairn rams over a hole into Grakk's Counter: the punish stuns him right above it.
    const s = scene("cairn", "grakk");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 7.4);
    hole(s, -4.5, 9);
    setStatus(s.b, "counter", { time: 1, slot: "q" });
    s.press(0, "mobility", -4.5, 6);
    const ev = s.run(0.8);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(of(ev, "fall")[0]).toMatchObject({ unit: s.a.id, by: s.b.id });
  });

  it("a scurry passes over a hole, and ending one on a hole is a fall", () => {
    const s = scene("gochu", "pyra");
    place(s.a, -5, 12);
    place(s.b, 10, -10);
    hole(s, -5, 9);
    s.press(0, "mobility", -5, 6);
    s.run(0.8);
    expect(s.a.dead).toBe(false);
    expect(s.a.z).toBeCloseTo(6, 1);

    const d = scene("gochu", "pyra");
    place(d.a, -5, 12);
    place(d.b, 10, -10);
    hole(d, -5, 6);
    d.press(0, "mobility", -5, 6);
    const ev = d.run(0.8);
    expect(of(ev, "fall")[0]).toMatchObject({ unit: d.a.id, by: -1 });
  });

  it("a leap carries over a hole, but coming down in one is a fall (and no landing blow)", () => {
    const over = scene("grakk", "pyra");
    place(over.a, 0, 12);
    place(over.b, 10, -10);
    hole(over, 0, 9);
    over.press(0, "mobility", 0, 5.5);
    const ev = over.run(1);
    expect(of(ev, "leapLand")).toHaveLength(1);
    expect(over.a.dead).toBe(false);

    const into = scene("grakk", "pyra");
    place(into.a, 0, 12);
    place(into.b, 0.5, 6);
    hole(into, 0, 7);
    into.press(0, "mobility", 0, 7);
    const down = into.run(1);
    expect(of(down, "leapLand")).toHaveLength(0);
    expect(of(down, "fall")[0]).toMatchObject({ unit: into.a.id, by: -1 });
    expect(into.b.hp).toBe(into.b.maxHp);
    expect(of(down, "roundEnd")[0]!.winner).toBe(1);
  });

  it("walking or blinking onto a hole is a fall too", () => {
    const s = scene();
    place(s.a, 0, 12);
    hole(s, 0, 10);
    s.inputs[0].move = { x: 0, z: -1 };
    expect(of(s.run(0.8), "fall")[0]!.unit).toBe(s.a.id);

    const b = scene();
    place(b.a, 0, 12);
    hole(b, 0, 7);
    b.press(0, "mobility", 0, 7);
    expect(of(b.run(0.2), "fall")[0]!.unit).toBe(b.a.id);
  });

  it("concrete can be broken, and concrete, wood and crates go down with the floor under them", () => {
    const s = scene();
    const pillar = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(s.a, pillar.x, pillar.z + 5.5);
    place(s.b, -10, -10);
    pillar.hp = 5;
    s.press(0, "primary", pillar.x, pillar.z);
    const ev = s.run(0.8);
    expect(of(ev, "obstacleBreak")[0]!.id).toBe(pillar.id);
    expect(pillar.alive).toBe(false);

    const other = s.state.obstacles.find((o) => o.kind === "concrete" && o.x < 0 && o.z === 0)!;
    const wood = s.state.obstacles.find((o) => o.kind === "wood")!;
    const crate = s.state.obstacles.find((o) => o.kind === "crate")!;
    for (const o of [other, wood, crate]) hole(s, o.x, o.z);
    const fell = of(s.run(0.1), "obstacleFall").map((e) => e.id);
    expect(fell.sort()).toEqual([other.id, wood.id, crate.id].sort());
    expect([other, wood, crate].every((o) => o.fallen && !o.alive)).toBe(true);
    expect(wood.alive).toBe(false);
  });

  it("a section of the arena wall goes with the floor it stands on", () => {
    const s = scene();
    place(s.a, 0, 5);
    place(s.b, 0, -5);
    const section = 4;
    const tiles = floorTiles.map((t, i) => ({ t, i })).filter(({ t }) => t.ring === arena.floor.rings && rimSegmentAt(t.x, t.z) === section);
    s.state.floor.hp[tiles[0]!.i] = 0;
    s.state.floor.crumbling.push({ tile: tiles[0]!.i, time: 0.05 });
    expect(of(s.run(0.2), "rimBreak")).toHaveLength(0);
    s.state.floor.hp[tiles[1]!.i] = 0;
    s.state.floor.crumbling.push({ tile: tiles[1]!.i, time: 0.05 });
    expect(of(s.run(0.2), "rimBreak")[0]).toMatchObject({ segment: section, fell: true });
    expect(s.state.rim[section]).toBe(0);
  });

  it("a flying companion does not care about holes; a walking one falls in when thrown, but will not walk in", () => {
    const e = scene("pyra", "grakk", { companions: true });
    const wisp = out(companionOf(e.state, e.a)!);
    const hound = out(companionOf(e.state, e.b)!);
    Object.assign(wisp, { mode: "sentry", modeTime: 99, tx: 3, tz: 12 });
    Object.assign(hound, { mode: "cover", modeTime: 99 });
    place(e.a, 0, 12);
    place(e.b, 0, -12);
    place(wisp, 3, 12);
    place(hound, 3, -12);
    hole(e, 3, 12);
    hole(e, 3, -12);
    const ev = e.run(0.1);
    expect(of(ev, "fall").map((f) => f.unit)).toEqual([hound.id]);
    expect(hound.dead).toBe(true);
    expect(wisp.dead).toBe(false);

    // A moat between Grakk and the point the Hound is sent to: it stops at the edge.
    const f = scene("grakk", "pyra", { companions: true });
    const dog = companionOf(f.state, f.a)!;
    place(f.a, 0, 12);
    place(f.b, -12, -8);
    floorTiles.forEach((t, i) => {
      if (t.ring === 6) f.state.floor.hp[i] = 0;
    });
    f.a.energy = rules.energy.max;
    f.press(0, "companion", 0, 5);
    const sent = f.run(3);
    expect(of(sent, "companionCommand")).toHaveLength(1);
    expect(of(sent, "fall")).toHaveLength(0);
    // It gave up at the edge and left, unharmed: it can be summoned again.
    expect(of(sent, "companionLeave")).toHaveLength(1);
    expect(dog.respawn).toBe(0);
  });

  it("a bot does not walk into a moat to reach its enemy", () => {
    const state = createMatch({
      seed: 3,
      mode: "duel",
      players: [
        { champion: "grakk", controller: "bot", difficulty: "hard" },
        { champion: "pyra", controller: "human" },
      ],
    });
    const bot = championOfTeam(state, 0);
    const still = emptyInput();
    still.aim = { x: 0, z: 0 };
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, still]);
    // Three rings gone: a moat about 4 m wide between the bot and the enemy in the middle.
    floorTiles.forEach((t, i) => {
      if (t.ring >= 3 && t.ring <= 5) state.floor.hp[i] = 0;
    });
    expect(solidAt(state, bot.x, bot.z)).toBe(true);
    const enemy = championOfTeam(state, 1);
    enemy.x = 0;
    enemy.z = 0;
    const falls: SimEvent[] = [];
    for (let i = 0; i < Math.round(12 / TICK_DT); i++) {
      // The target stands in the middle and does nothing; keep it alive so the round goes on.
      enemy.hp = enemy.maxHp;
      falls.push(...of(step(state, [null, still]), "fall"));
    }
    // (What it does do is drag or shove the enemy into the moat: those falls are the enemy's.)
    expect(falls.filter((e) => e.t === "fall" && e.unit === bot.id)).toHaveLength(0);
    expect(bot.dead).toBe(false);
  });

  it("is whole again when the next round starts", () => {
    const s = scene();
    hole(s, 0, 0);
    s.state.rim[3] = 0;
    const pillar = s.state.obstacles.find((o) => o.kind === "concrete")!;
    hole(s, pillar.x, pillar.z);
    s.run(0.1);
    expect(pillar.fallen).toBe(true);
    s.b.hp = 1;
    place(s.a, 0, 12);
    place(s.b, 0, 8);
    s.press(0, "primary", 0, 8);
    s.run(1 + rules.roundEndDelay + 0.2);
    expect(s.state.round).toBe(2);
    expect(intact(s)).toBe(true);
    expect(s.state.floor.crumbling).toHaveLength(0);
    expect(s.state.rim.every((hp) => hp === arena.rim.hp)).toBe(true);
    expect(pillar.alive && !pillar.fallen).toBe(true);
  });
});

describe("Pyra's Flame Shield", () => {
  it("is instant, so it only makes room: a short shove, weight and all", () => {
    const shield = pyra.abilities.q!;
    if (shield.kind !== "nova" || !shield.onHit.knockback) throw new Error("expected a nova with a knockback");
    expect(shield.castTime ?? 0).toBe(0);
    const s = scene("pyra", "grakk");
    place(s.a, -4.5, 10);
    place(s.b, -4.5, 8);
    s.press(0, "q", -4.5, 8);
    s.run(1);
    expect(8 - s.b.z).toBeCloseTo(shield.onHit.knockback.distance / grakk.stats.weight, 1);
    expect(8 - s.b.z).toBeLessThan(3);
  });
});

describe("crates", () => {
  it("take damage from what hits them, break, and stay broken", () => {
    const s = scene();
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.x > 3 && o.z === 0)!;
    place(s.a, crate.x, 6);
    place(s.b, -12, -12);
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("expected projectile");
    crate.hp = bolt.onHit.damage + 1;
    s.press(0, "primary", crate.x, 0);
    const first = s.run(0.8);
    expect(of(first, "obstacleHit")[0]).toMatchObject({ id: crate.id, kind: "crate" });
    expect(crate.alive).toBe(true);
    // Still pushed by the hit, as before.
    expect(crate.z).toBeLessThan(0);
    s.press(0, "primary", crate.x, crate.z);
    expect(of(s.run(0.8), "obstacleBreak")[0]).toMatchObject({ id: crate.id, kind: "crate" });
    s.run(25);
    expect(crate.alive).toBe(false);
  });
});

describe("companions are summoned", () => {
  it("is not on the field until commanded, appears beside its owner, does its job and leaves", () => {
    const s = scene("pyra", "grakk", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 2);
    expect(pet.dead).toBe(true);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -4.5, 7);
    const ev = s.run(0.1);
    expect(of(ev, "companionSummon")).toHaveLength(1);
    expect(pet.dead).toBe(false);
    expect(Math.hypot(pet.x - s.a.x, pet.z - s.a.z)).toBeLessThan(3);
    if (wisp.command.kind !== "sentry") throw new Error("expected sentry");
    const rest = s.run(wisp.command.duration + 2);
    expect(of(rest, "companionAttack").length).toBeGreaterThan(0);
    expect(of(rest, "companionLeave")).toHaveLength(1);
    expect(pet.dead).toBe(true);
    expect(pet.respawn).toBe(0);
  });

  it("a flying sentry sent onto a wall takes a spot beside it, from where it can see", () => {
    const s = scene("pyra", "grakk", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, 0, 12);
    place(s.b, 0, 9);
    s.a.energy = rules.energy.max;
    // The middle of the wood barrier in front of the spawn.
    const wall = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    s.press(0, "companion", wall.x, wall.z);
    const ev = s.run(2.5);
    expect(pet.mode).toBe("sentry");
    expect(Math.abs(pet.z - wall.z)).toBeGreaterThan(wall.halfDepth);
    expect(of(ev, "companionAttack").length).toBeGreaterThan(0);
  });

  it("cannot be summoned for a while after it is killed, and is away again when the next round starts", () => {
    const s = scene("grakk", "pyra", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 3);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -4.5, 8);
    s.run(0.1);
    // Hold it still in the line of fire.
    Object.assign(pet, { x: -4.5, z: 8, mode: "cover", modeTime: 99, hp: 1 });
    s.press(1, "primary", -4.5, 8);
    const ev = s.run(0.8);
    expect(of(ev, "companionDeath")).toHaveLength(1);
    expect(pet.respawn).toBeGreaterThan(rules.companion.respawn - 1);
    s.a.cooldowns.companion = 0;
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -4.5, 8);
    expect(of(s.run(0.2), "companionSummon")).toHaveLength(0);
    pet.respawn = 0.05;
    s.run(0.1);
    s.press(0, "companion", -4.5, 8);
    expect(of(s.run(0.2), "companionSummon")).toHaveLength(1);
    expect(hound.command.kind).toBe("pounce");
  });
});

describe("2v2", () => {
  const four = (controller: "human" | "bot" = "human") =>
    createMatch({
      seed: 11,
      mode: "duel",
      players: ["pyra", "grakk", "cairn", "lune"].map((champion) => ({ champion, controller })),
    });

  it("puts even slots on team 0 and odd ones on team 1, side by side at their spawn", () => {
    const state = four();
    const [a, b, c, d] = [0, 1, 2, 3].map((slot) => championOfSlot(state, slot));
    expect([a!.team, b!.team, c!.team, d!.team]).toEqual([0, 1, 0, 1]);
    expect(a!.z).toBe(arena.spawns[0].z);
    expect(c!.z).toBe(arena.spawns[0].z);
    expect(Math.abs(a!.x - c!.x)).toBeCloseTo(arena.spawnSpread);
    expect(a!.x + c!.x).toBeCloseTo(0);
    expect(b!.z).toBe(arena.spawns[1].z);
  });

  it("takes input by slot, and a round ends only when a whole team is down", () => {
    const state = four();
    const inputs = [0, 1, 2, 3].map(() => emptyInput());
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    const mate = championOfSlot(state, 2);
    const x0 = mate.x;
    inputs[2]!.move = { x: 1, z: 0 };
    for (let i = 0; i < 30; i++) step(state, inputs);
    expect(mate.x).toBeGreaterThan(x0 + 1);
    expect(championOfSlot(state, 0).x).toBeCloseTo(-arena.spawnSpread / 2);

    championOfSlot(state, 1).hp = 0.5;
    setStatus(championOfSlot(state, 1), "burn", { time: 1, amount: 10 });
    const ev: SimEvent[] = [];
    for (let i = 0; i < 60; i++) ev.push(...step(state, inputs));
    expect(championOfSlot(state, 1).dead).toBe(true);
    expect(of(ev, "roundEnd")).toHaveLength(0);
    championOfSlot(state, 3).hp = 0.5;
    setStatus(championOfSlot(state, 3), "burn", { time: 1, amount: 10 });
    for (let i = 0; i < 60; i++) ev.push(...step(state, inputs));
    expect(of(ev, "roundEnd")[0]!.winner).toBe(0);
  });

  it("bots finish a 2v2 match", () => {
    const r = runBotMatch({ seed: 21, champions: ["pyra", "grakk", "cairn", "lune"], difficulty: "hard" });
    expect(r.winner).not.toBe(-1);
    expect(Math.max(...r.score)).toBe(rules.roundsToWin);
  });
});

describe("Cairn", () => {
  const maul = cairn.abilities.primary!;
  if (maul.kind !== "smash") throw new Error("expected a ground smash");

  it("is a melee champion: the maul comes down on the ground in front of him and bats a crate away", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    // At the far edge of the circle.
    place(s.b, -4.5, 12 - maul.distance - maul.radius + 0.1);
    const crate = s.state.obstacles.find((o) => o.kind === "crate")!;
    // Inside the circle, off to the side, so that it flies clear of the enemy.
    crate.x = -3.4;
    crate.z = 10.6;
    s.press(0, "primary", -4.5, 9);
    const ev = s.run(maul.castTime! + 0.1);
    expect(of(ev, "smash")).toHaveLength(1);
    expect(of(ev, "meleeHit")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - maul.onHit.damage);
    // Batted away from him, not from the middle of the blow.
    expect(Math.hypot(crate.vx, crate.vz)).toBeGreaterThan(rules.obstacles.crateHitSpeed);
    expect(crate.vx).toBeGreaterThan(0);
    expect(crate.vz).toBeLessThan(0);
    expect(crate.hp).toBe(crate.maxHp - maul.onHit.damage);
    // Beside him, as close as in front: the blow lands ahead, not around.
    place(s.b, -4.5 + maul.distance + maul.radius - 0.9, 12);
    let hp = s.b.hp;
    s.a.cooldowns.primary = 0;
    s.press(0, "primary", -4.5, 9);
    s.run(maul.castTime! + 0.1);
    expect(s.b.hp).toBe(hp);
    // Out of reach: nothing.
    place(s.b, -4.5, 12 - maul.distance - maul.radius - 2);
    hp = s.b.hp;
    s.a.cooldowns.primary = 0;
    s.press(0, "primary", -4.5, 9);
    s.run(maul.castTime! + 0.1);
    expect(s.b.hp).toBe(hp);
  });

  it("strikes the ground with the maul: the tiles under the blow lose health, the one he stands on does not", () => {
    const s = scene("cairn", "pyra");
    place(s.b, 12, -12);
    // On the outer part of a tile, striking inward: the middle of his own tile is inside the circle.
    const own = tileAt(-4.5, 12);
    const tile = floorTiles[own]!;
    const r = Math.hypot(tile.x, tile.z);
    const ux = tile.x / r;
    const uz = tile.z / r;
    place(s.a, tile.x + ux * 0.6, tile.z + uz * 0.6);
    expect(tileAt(s.a.x, s.a.z)).toBe(own);
    const cx = s.a.x - ux * maul.distance;
    const cz = s.a.z - uz * maul.distance;
    expect(Math.hypot(tile.x - cx, tile.z - cz)).toBeLessThan(maul.radius);
    const struck = tileAt(cx, cz);
    expect(struck).not.toBe(own);
    s.press(0, "primary", s.a.x - ux * 5, s.a.z - uz * 5);
    const ev = s.run(maul.castTime! + 0.1);
    expect(of(ev, "floorCrack")).toHaveLength(1);
    expect(s.state.floor.hp[struck]).toBe(arena.floor.hp - maul.floorDamage);
    expect(s.state.floor.hp[own]).toBe(arena.floor.hp);
    // Blow after blow on the same spot opens it.
    for (let i = 1; i < Math.ceil(arena.floor.hp / maul.floorDamage); i++) {
      s.a.cooldowns.primary = 0;
      s.press(0, "primary", s.a.x - ux * 5, s.a.z - uz * 5);
      s.run(maul.castTime! + 0.1);
    }
    expect(s.state.floor.hp[struck]).toBe(0);
    expect(s.state.floor.hp[own]).toBe(arena.floor.hp);
    s.run(arena.floor.crumbleTime + 0.1);
    expect(solidAt(s.state, cx, cz)).toBe(false);
    expect(s.a.dead).toBe(false);
  });

  const wallA = cairn.abilities.secondary!;
  const ram = cairn.abilities.mobility!;
  const skin = cairn.abilities.q!;
  const shatter = cairn.abilities.e!;
  const colosseum = cairn.abilities.ultimate!;
  if (wallA.kind !== "wall" || ram.kind !== "dash" || skin.kind !== "brace" || shatter.kind !== "line" || colosseum.kind !== "ring") throw new Error("unexpected Cairn kit");
  const walls = (s: Scene) => s.state.obstacles.filter((o) => o.kind === "wall");

  it("raises a wall across his aim that stops shots, keeps at most two, and lets them crumble in time", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 2);
    s.press(0, "secondary", -4.5, 8);
    s.run(wallA.castTime! + 0.1);
    expect(walls(s)).toHaveLength(1);
    const w = walls(s)[0]!;
    expect(w.z).toBeCloseTo(8);
    // Pyra's bolt at Cairn is stopped by it.
    s.press(1, "primary", -4.5, 12);
    const shot = s.run(1);
    expect(of(shot, "projectileEnd")[0]!.reason).toBe("blocked");
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(w.hp).toBeLessThan(wallA.hp);

    for (const z of [6, 5]) {
      s.a.cooldowns.secondary = 0;
      s.press(0, "secondary", -4.5, z);
      s.run(wallA.castTime! + 0.1);
    }
    expect(walls(s)).toHaveLength(wallA.maxActive);
    expect(walls(s)).not.toContain(w);
    const gone = s.run(wallA.duration + 0.2);
    expect(of(gone, "wallExpire").length).toBeGreaterThan(0);
    expect(walls(s)).toHaveLength(0);
  });

  it("rams an enemy along: into a wall it is a slam; over a hole both pass, ending on one is a fall", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 9.5);
    s.press(0, "secondary", -4.5, 6.5);
    s.run(wallA.castTime! + 0.1);
    s.press(0, "mobility", -4.5, 4);
    const ev = s.run(0.8);
    expect(of(ev, "dashHit")).toHaveLength(1);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - ram.onHit.damage - (rules.slam.damage + ram.carry.slamDamage!));
    expect(s.a.z).toBeGreaterThan(7);

    const h = scene("cairn", "pyra");
    place(h.a, -4.5, 12);
    place(h.b, -4.5, 9.5);
    h.state.floor.hp[tileAt(-4.5, 5.2)] = 0;
    h.press(0, "mobility", -4.5, 6.6);
    const over = h.run(0.8);
    // Carried over the hole and set down beyond it.
    expect(of(over, "fall")).toHaveLength(0);
    expect(h.b.z).toBeLessThan(4.5);

    const e = scene("cairn", "pyra");
    place(e.a, -4.5, 12);
    place(e.b, -4.5, 9.5);
    e.state.floor.hp[tileAt(-4.5, 3.6)] = 0;
    e.press(0, "mobility", -4.5, 6.6);
    const fell = e.run(0.8);
    expect(of(fell, "fall")[0]).toMatchObject({ unit: e.b.id, by: e.a.id });
    expect(e.a.dead).toBe(false);
  });

  it("winds the Ram up like any other dangerous attack: a stun during the wind-up stops it for free", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 8);
    s.press(0, "mobility", -4.5, 6);
    const start = s.run(ram.castTime! - 0.05);
    expect(of(start, "castStart").map((e) => e.slot)).toEqual(["mobility"]);
    expect(s.a.dash).toBeNull();
    expect(s.a.z).toBeGreaterThan(11.5);
    setStatus(s.a, "stun", { time: 0.3 });
    s.a.cast = null;
    s.run(0.5);
    expect(s.a.cooldowns.mobility).toBe(0);
    expect(s.b.hp).toBe(s.b.maxHp);
    // Left alone, it goes off when the wind-up is over.
    s.press(0, "mobility", -4.5, 6);
    const go = s.run(ram.castTime! + 0.4);
    expect(of(go, "dashHit")).toHaveLength(1);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(0);
  });

  it("is untouchable while braced, then throws everyone around back", () => {
    const s = scene("cairn", "grakk");
    place(s.a, -4.5, 8);
    place(s.b, -4.5, 6);
    s.press(0, "q", -4.5, 6);
    s.run(0.05);
    s.press(1, "e", -4.5, 8);
    s.inputs[0].move = { x: 1, z: 0 };
    const during = s.run(skin.duration - 0.1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.a.x).toBe(-4.5);
    expect(of(during, "nova")).toHaveLength(0);
    const end = s.run(0.4);
    expect(of(end, "nova")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - skin.onHit.damage);
    expect(s.b.z).toBeLessThan(6 - 1.5);
  });

  it("holds his ground while braced: walking into him pushes the walker back, not him", () => {
    const s = scene("cairn", "grakk");
    place(s.a, -4.5, 8);
    place(s.b, -4.5, 5);
    s.press(0, "q", -4.5, 5);
    s.run(0.05);
    s.inputs[1].move = { x: 0, z: 1 };
    s.run(skin.duration - 0.2);
    expect(s.a.z).toBe(8);
    expect(s.b.z).toBeLessThanOrEqual(8 - s.a.radius - s.b.radius + 1e-6);
  });

  it("cracks the floor along a line, and bursts his own wall on it into shards", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 13);
    place(s.b, 10, -10);
    s.press(0, "e", -4.5, 0);
    const ev = s.run(shatter.castTime! + 0.1);
    expect(of(ev, "line")).toHaveLength(1);
    for (const z of [11, 9, 7]) expect(s.state.floor.hp[tileAt(-4.5, z)]).toBe(arena.floor.hp - shatter.floorDamage);
    expect(s.state.floor.hp[tileAt(-4.5, 13)]).toBe(arena.floor.hp);
    expect(s.state.floor.hp[tileAt(-4.5, 13 - shatter.range - 2)]).toBe(arena.floor.hp);
    expect(s.state.floor.hp[tileAt(-1, 9)]).toBe(arena.floor.hp);

    const w = scene("cairn", "pyra");
    place(w.a, -4.5, 13);
    place(w.b, -2.3, 10);
    w.press(0, "secondary", -4.5, 9);
    w.run(wallA.castTime! + 0.1);
    w.a.cooldowns.e = 0;
    w.press(0, "e", -4.5, 0);
    const burst = w.run(shatter.castTime! + 0.2);
    expect(of(burst, "wallShatter")).toHaveLength(1);
    expect(w.state.obstacles.some((o) => o.kind === "wall")).toBe(false);
    // Out of the line itself, but inside the burst.
    expect(w.b.hp).toBe(w.b.maxHp - shatter.shatter!.onHit.damage);
    // ...and thrown away from the wall.
    expect(Math.hypot(w.b.x + 2.3, w.b.z - 10)).toBeGreaterThan(2);
  });

  it("rolls his Boulder through an enemy, bounces it off a wall, and leaves it as cover for a while", () => {
    const s = scene("cairn", "pyra", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 7);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -4.5, 2);
    if (boulder.command.kind !== "roll") throw new Error("expected roll");
    // It curls up first, where it appeared: that is the telegraph.
    const curl = s.run(boulder.command.windup - 0.05);
    expect(of(curl, "companionSummon")).toHaveLength(1);
    expect(pet.mode).toBe("roll");
    expect(Math.hypot(pet.vx, pet.vz)).toBe(0);
    expect(s.b.hp).toBe(s.b.maxHp);
    const ev = s.run(1.2);
    expect(s.b.hp).toBe(s.b.maxHp - boulder.command.onHit.damage);
    expect(s.b.z).toBeLessThan(6);
    expect(pet.mode).toBe("cover");
    expect(pet.dead).toBe(false);
    const rest = s.run(boulder.command.coverTime + 0.2);
    expect(of(rest, "companionLeave")).toHaveLength(1);

    const b = scene("cairn", "pyra", { companions: true });
    place(b.a, 2, 15);
    place(b.b, -12, -12);
    b.a.energy = rules.energy.max;
    // Straight at the arena wall.
    b.press(0, "companion", 2, 30);
    const bounced = b.run(1.5);
    expect(of(bounced, "companionBounce").length).toBeGreaterThan(0);
    expect(of(bounced, "fall")).toHaveLength(0);
  });

  it("knocks his resting Boulder on with the maul: it rolls again, over the enemy, and its cover time keeps running", () => {
    if (boulder.command.kind !== "roll") throw new Error("expected roll");
    const s = scene("cairn", "pyra", { companions: true });
    const pet = out(companionOf(s.state, s.a)!);
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 6);
    const cover = 3;
    Object.assign(pet, { x: -4.5, z: 10, mode: "cover", modeTime: cover });
    s.press(0, "primary", -4.5, 9);
    // While he winds up, the path it will take can be read (the client draws it).
    s.run(maul.castTime! / 2);
    const preview = companionPushOf(s.state, s.a, maul)!;
    expect(preview.unit).toBe(pet);
    expect(preview.nz).toBeCloseTo(-1);
    expect(preview.distance).toBe(maul.companionPush);
    expect(pet.mode).toBe("cover");
    const ev = s.run(maul.castTime! / 2 + 0.05);
    expect(of(ev, "companionPush")).toHaveLength(1);
    expect(pet.mode).toBe("roll");
    // The maul itself did not reach the enemy; the Boulder does.
    expect(s.b.hp).toBe(s.b.maxHp);
    const rolled = s.run(maul.companionPush! / boulder.commandSpeed + 0.1);
    expect(s.b.hp).toBe(s.b.maxHp - boulder.command.onHit.damage);
    expect(of(rolled, "companionAttack")).toHaveLength(1);
    expect(pet.z).toBeCloseTo(10 - maul.companionPush!, 1);
    // It lies again, for what was left of its time, not for a fresh one.
    expect(pet.mode).toBe("cover");
    expect(pet.modeTime).toBeLessThan(cover - maul.castTime! - maul.companionPush! / boulder.commandSpeed + 0.05);
    expect(pet.modeTime).toBeGreaterThan(cover - 1.2);
    const gone = s.run(pet.modeTime + 0.1);
    expect(of(gone, "companionLeave")).toHaveLength(1);

    // Knocked on with its last moments: it finishes the roll and is gone.
    const late = scene("cairn", "pyra", { companions: true });
    const pet2 = out(companionOf(late.state, late.a)!);
    place(late.a, -4.5, 12);
    place(late.b, -4.5, 6);
    Object.assign(pet2, { x: -4.5, z: 10, mode: "cover", modeTime: maul.castTime! + 0.1 });
    late.press(0, "primary", -4.5, 9);
    const end = late.run(maul.castTime! + maul.companionPush! / boulder.commandSpeed + 0.2);
    expect(of(end, "companionPush")).toHaveLength(1);
    expect(late.b.hp).toBe(late.b.maxHp - boulder.command.onHit.damage);
    expect(of(end, "companionLeave")).toHaveLength(1);
    expect(pet2.dead).toBe(true);
    // It left; it was not killed: it can be summoned again at once.
    expect(pet2.respawn).toBe(0);
  });

  it("as a bot, knocks the Boulder on at an enemy beyond the maul's reach and does not call the blow off", () => {
    const s = scene("cairn", "pyra", { companions: true, controllers: ["bot", "human"] });
    const pet = out(companionOf(s.state, s.a)!);
    // Nothing else to spend: the maul is the only thing ready.
    for (const slot of ["secondary", "mobility", "q", "e", "companion"] as const) s.a.cooldowns[slot] = 60;
    // Time after time: a wind-up the bot took for wasted would be called off most of the time.
    const rounds = 6;
    const ev: SimEvent[] = [];
    for (let i = 0; i < rounds; i++) {
      place(s.a, -4.5, 12);
      place(s.b, -4.5, 5);
      s.b.hp = s.b.maxHp;
      s.b.forced = null;
      s.a.cooldowns.primary = 0;
      Object.assign(pet, { dead: false, x: -4.5, z: 10, mode: "cover", modeTime: 3 });
      ev.push(...s.run(maul.castTime! + 0.1));
      // Straight at the enemy: the bot stood still for the blow.
      expect(pet.rollZ).toBeLessThan(-0.99);
    }
    expect(of(ev, "castCancel")).toHaveLength(0);
    expect(of(ev, "companionPush")).toHaveLength(rounds);
  });

  it("rams his resting Boulder: it rolls along the charge and the charge ends there", () => {
    if (boulder.command.kind !== "roll") throw new Error("expected roll");
    const s = scene("cairn", "pyra", { companions: true });
    const pet = out(companionOf(s.state, s.a)!);
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 7);
    Object.assign(pet, { x: -4.5, z: 10.5, mode: "cover", modeTime: 3 });
    s.press(0, "mobility", -4.5, 13 - ram.maxRange);
    s.run(ram.castTime! - 0.05);
    expect(companionPushOf(s.state, s.a, ram)?.unit).toBe(pet);
    const ev = s.run(0.05 + ram.duration + ram.companionPush! / boulder.commandSpeed + 0.1);
    expect(of(ev, "companionPush")).toHaveLength(1);
    // He stopped at the Boulder instead of running the whole charge...
    expect(s.a.dash).toBeNull();
    expect(s.a.z).toBeGreaterThan(10.5 + pet.radius);
    // ...and the Boulder went on, further than off the maul, over the enemy.
    expect(of(ev, "dashHit")).toHaveLength(0);
    expect(s.b.hp).toBe(s.b.maxHp - boulder.command.onHit.damage);
    expect(pet.z).toBeCloseTo(10.5 - ram.companionPush!, 1);
    expect(pet.mode).toBe("cover");

    // Charging away from it leaves it where it lies.
    const away = scene("cairn", "pyra", { companions: true });
    const pet2 = out(companionOf(away.state, away.a)!);
    place(away.a, -4.5, 11);
    place(away.b, 12, -12);
    Object.assign(pet2, { x: -4.5, z: 11 + away.a.radius + pet2.radius + 0.05, mode: "cover", modeTime: 3 });
    away.press(0, "mobility", -4.5, 11 - ram.maxRange);
    const run = away.run(ram.castTime! + ram.duration + 0.1);
    expect(of(run, "companionPush")).toHaveLength(0);
    expect(pet2.mode).toBe("cover");
    expect(away.a.z).toBeLessThan(11 - ram.maxRange + 0.5);
  });

  it("raises a Colosseum: a ring of walls where a slam hits twice as hard", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 10);
    place(s.b, -4.5, 7.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4.5, 8);
    const ev = s.run(colosseum.castTime! + 0.1);
    expect(of(ev, "ringRaise")).toHaveLength(1);
    expect(s.state.obstacles.filter((o) => o.kind === "wall")).toHaveLength(colosseum.segments);
    expect(s.state.arenas).toHaveLength(1);
    place(s.a, -4.5, 9);
    place(s.b, -4.5, 6.5);
    s.press(0, "mobility", -4.5, 3);
    const hit = s.run(0.8);
    expect(of(hit, "slam")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - ram.onHit.damage - (rules.slam.damage + ram.carry.slamDamage!) * colosseum.slamMultiplier);
    s.run(colosseum.duration);
    expect(s.state.obstacles.some((o) => o.kind === "wall")).toBe(false);
    expect(s.state.arenas).toHaveLength(0);

    // At the edge of the arena only the pieces that have floor under them go up; none is raised just to fall.
    const e = scene("cairn", "pyra");
    place(e.a, 0.5, 12);
    place(e.b, -10, -10);
    e.a.energy = rules.energy.max;
    e.press(0, "ultimate", 0.5, 17);
    const edge = e.run(colosseum.castTime! + 0.2);
    const raised = e.state.obstacles.filter((o) => o.kind === "wall");
    expect(raised.length).toBeGreaterThan(0);
    expect(raised.length).toBeLessThan(colosseum.segments);
    expect(raised.every((o) => o.alive && solidAt(e.state, o.x, o.z))).toBe(true);
    expect(of(edge, "obstacleFall")).toHaveLength(0);
  });
});

describe("Lune", () => {
  const ebb = lune.abilities.secondary!;
  const float = lune.abilities.mobility!;
  const well = lune.abilities.q!;
  const surge = lune.abilities.e!;
  const maelstrom = lune.abilities.ultimate!;
  if (ebb.kind !== "projectile" || float.kind !== "hover" || well.kind !== "gravityWell" || surge.kind !== "cone" || maelstrom.kind !== "groundAoe") throw new Error("unexpected Lune kit");
  // Shift left Lune's kit when Flight took its slot; the "swap" kind stays in the game, so it is tested on her here.
  const shift = {
    kind: "swap",
    id: "test.shift",
    name: "Shift",
    description: "",
    icon: "swap",
    cooldown: 7,
    castTime: 0.25,
    castMoveMultiplier: 0.7,
    maxRange: 8,
    pickRadius: 2.6,
    color: "#b9a4ff",
  } satisfies Ability;
  // Lift left Lune's kit when Ebb took her right click; the "lift" kind stays in the game and is tested on her here.
  const lift = {
    kind: "lift",
    id: "test.lift",
    name: "Lift",
    description: "",
    icon: "lift",
    cooldown: 5,
    castTime: 0.25,
    castMoveMultiplier: 0.7,
    range: 9,
    pickRadius: 2.5,
    holdTime: 2,
    throwSpeed: 17,
    color: "#b9a4ff",
  } satisfies Ability;
  const withLift = () => {
    const kit = lune.abilities as { secondary?: Ability };
    beforeAll(() => void (kit.secondary = lift));
    afterAll(() => void (kit.secondary = ebb));
  };
  const withShift = () => {
    const kit = lune.abilities as { mobility?: Ability };
    beforeAll(() => void (kit.mobility = shift));
    afterAll(() => void (kit.mobility = float));
  };
  const crateAt = (s: Scene, x: number, z: number) => {
    const c = s.state.obstacles.find((o) => o.kind === "crate")!;
    c.x = x;
    c.z = z;
    return c;
  };

  it("Ebb pressed early in a Moonshard volley with LMB held fires after the volley, before the next one", () => {
    const shard = lune.abilities.primary;
    if (shard?.kind !== "projectile" || !shard.burst) throw new Error("unexpected Moonshard");
    const s = scene("lune", "grakk");
    place(s.a, 0, -4);
    place(s.b, 10, 10);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 0, z: 6 };
    s.run(TICK_DT);
    expect(s.a.cast?.slot).toBe("primary");
    // The wind-up and the volley together outlast the input buffer: the press has to wait them out.
    const busy = (shard.castTime ?? 0) + (shard.burst.count - 1) * shard.burst.interval;
    expect(busy).toBeGreaterThan(rules.inputBuffer);
    s.press(0, "secondary", 0, 6);
    const ev = s.run(busy + (ebb.castTime ?? 0) + 0.1);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["primary", "secondary"]);
    s.inputs[0].holdPrimary = false;
  });

  describe("Lift (the kind, kept and tested on her)", () => {
    withLift();

    it("lifts a crate and throws it; without a crate under the cursor nothing happens and nothing is paid", () => {
      const s = scene("lune", "grakk");
      place(s.a, -4.5, 12);
      place(s.b, -4.5, 4);
      s.press(0, "secondary", -9, 9);
      expect(of(s.run(0.4), "lift")).toHaveLength(0);
      expect(s.a.cooldowns.secondary).toBe(0);

      const crate = crateAt(s, -9, 10);
      s.press(0, "secondary", -9, 10);
      const up = s.run(lift.castTime! + 0.1);
      expect(of(up, "lift")[0]!.obstacle).toBe(crate.id);
      expect(s.a.held?.id).toBe(crate.id);
      expect(crate.alive).toBe(false);
      expect(s.a.cooldowns.secondary).toBeGreaterThan(0);

      s.press(0, "secondary", -4.5, 4);
      const thrown = s.run(1);
      expect(of(thrown, "release")[0]).toMatchObject({ obstacle: crate.id, thrown: true });
      expect(of(thrown, "crateHit")[0]!.target).toBe(s.b.id);
      expect(s.b.hp).toBe(s.b.maxHp - rules.obstacles.crateHit.damage);
      expect(crate.alive).toBe(true);
    });

    it("puts the crate down if it is not thrown in time", () => {
      const s = scene("lune", "grakk");
      place(s.a, -4.5, 12);
      place(s.b, 10, -10);
      const crate = crateAt(s, -8, 11);
      s.press(0, "secondary", -8, 11);
      const ev = s.run(lift.castTime! + lift.holdTime + 0.2);
      expect(of(ev, "release")[0]).toMatchObject({ obstacle: crate.id, thrown: false });
      expect(s.a.held).toBeNull();
      expect(crate.alive).toBe(true);
      expect(Math.hypot(crate.x - s.a.x, crate.z - s.a.z)).toBeLessThan(2);
    });

    it("never passes a crate through the arena wall: held at the wall, it is put down beside her", () => {
      const s = scene("lune", "grakk");
      const edge = arena.radius - arena.wallMargin;
      place(s.a, 0.5, edge - 2);
      place(s.b, 10, -10);
      const crate = crateAt(s, 0.5, edge - 4);
      s.press(0, "secondary", 0.5, edge - 4);
      s.run(lift.castTime! + 0.1);
      expect(s.a.held?.id).toBe(crate.id);
      // Up against the wall, looking out over it.
      s.inputs[0].move = { x: 0, z: 1 };
      s.inputs[0].aim = { x: 0.5, z: 40 };
      const ev = s.run(lift.holdTime + 0.3);
      expect(of(ev, "release")).toHaveLength(1);
      expect(of(ev, "obstacleFall")).toHaveLength(0);
      expect(crate.alive).toBe(true);
      expect(Math.hypot(crate.x, crate.z)).toBeLessThan(arena.radius);
    });
  });

  it("Ebb shoves the enemy along its flight and sends a crate in its way on", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 4);
    s.press(0, "secondary", -4.5, 4);
    const ev = s.run(ebb.castTime! + 0.8);
    expect(of(ev, "projectileEnd").filter((e) => e.abilityId === ebb.id)[0]!.reason).toBe("hit");
    expect(s.b.hp).toBe(s.b.maxHp - ebb.onHit.damage);
    // Shoved away from her, by the distance over Grakk's weight.
    expect(s.b.z).toBeCloseTo(4 - ebb.onHit.knockback!.distance / grakk.stats.weight, 1);

    const c = scene("lune", "grakk");
    place(c.a, -4.5, 12);
    place(c.b, -4.5, 2);
    const crate = crateAt(c, -4.5, 8);
    c.press(0, "secondary", -4.5, 2);
    const hit = c.run(ebb.castTime! + 1.2);
    expect(of(hit, "projectileEnd").filter((e) => e.abilityId === ebb.id)[0]!.reason).toBe("blocked");
    expect(of(hit, "crateHit")[0]?.target).toBe(c.b.id);
    expect(c.b.hp).toBeLessThan(c.b.maxHp);
    expect(crate.z).toBeLessThan(8);
  });

  describe("Shift (the swap kind)", () => {
    withShift();
    it("trades places with an enemy or a crate in sight, and does not fire without a target", () => {
      const s = scene("lune", "grakk");
      place(s.a, -4.5, 12);
      place(s.b, -4.5, 6);
      s.press(0, "mobility", 0, 12);
      s.run(0.4);
      expect(s.a.cooldowns.mobility).toBe(0);
      s.press(0, "mobility", -4.5, 6);
      const ev = s.run(shift.castTime! + 0.1);
      expect(of(ev, "swap")[0]).toMatchObject({ unit: s.a.id, target: s.b.id });
      expect(s.a.z).toBeCloseTo(6, 0);
      expect(s.b.z).toBeCloseTo(12, 0);

      const c = scene("lune", "grakk");
      place(c.a, -4.5, 12);
      place(c.b, 10, -10);
      const crate = crateAt(c, -8, 7);
      c.press(0, "mobility", -8, 7);
      c.run(shift.castTime! + 0.1);
      expect(c.a.x).toBeCloseTo(-8);
      expect(crate.x).toBeCloseTo(-4.5);
    });

    it("cannot hand a floor that is about to drop to someone else: no Shift from a crumbling tile", () => {
      const s = scene("lune", "grakk");
      place(s.a, -4.5, 9);
      place(s.b, -4.5, 3);
      // Her own Maelstrom on herself: the middle of it crumbles under her.
      s.a.energy = rules.energy.max;
      s.press(0, "ultimate", -4.5, 9);
      s.run(maelstrom.castTime! + maelstrom.delay + 0.05);
      expect(s.state.floor.crumbling.some((c) => c.tile === tileAt(-4.5, 9))).toBe(true);
      s.press(0, "mobility", -4.5, 3);
      const ev = s.run(shift.castTime! + 0.2);
      expect(of(ev, "swap")).toHaveLength(0);
      expect(s.a.cooldowns.mobility).toBe(0);
      expect(s.b.z).toBeCloseTo(3);
      // From firm floor beside it the same Shift works.
      place(s.a, -4.5, 13);
      place(s.b, -4.5, 6);
      s.press(0, "mobility", -4.5, 6);
      expect(of(s.run(shift.castTime! + 0.2), "swap")).toHaveLength(1);
    });

    it("bot keeps Shift aimed at a far crate during wind-up instead of swapping with the melee enemy", () => {
      const state = createMatch({
        seed: 7,
        mode: "duel",
        players: [
          { champion: "lune", controller: "bot", difficulty: "hard" },
          { champion: "grakk", controller: "human" },
        ],
      });
      const bot = championOfTeam(state, 0);
      const enemy = championOfTeam(state, 1);
      const chase = emptyInput();
      for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, chase]);
      for (const u of state.units) {
        if (u.kind === "companion") {
          u.dead = true;
          u.respawn = 1e9;
        }
      }
      place(bot, -4.5, 6);
      place(enemy, -4.5, 4);
      const crate = state.obstacles.find((o) => o.kind === "crate")!;
      crate.x = -4.5;
      crate.z = 12;
      for (const slot of ["primary", "secondary", "q", "e", "companion"] as const) bot.cooldowns[slot] = 10;

      const ev: SimEvent[] = [];
      for (let i = 0; i < Math.round(4 / TICK_DT); i++) {
        chase.move = { x: bot.x - enemy.x, z: bot.z - enemy.z };
        chase.aim = { x: bot.x, z: bot.z };
        ev.push(...step(state, [null, chase]));
        if (of(ev, "swap").length > 0) break;
      }
      expect(of(ev, "swap")[0]).toMatchObject({ unit: bot.id, obstacle: crate.id, target: -1 });
      expect(of(ev, "castCancel").filter((e) => e.abilityId === shift.id)).toHaveLength(0);
    });
  });

  it("flies: cannot be shoved, passes over a hole, cannot cast, and comes down where the flight ends", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 8);
    place(s.b, -4.5, 6);
    s.press(0, "mobility", -4.5, 6);
    s.run(0.05);
    s.press(1, "e", -4.5, 8);
    s.run(0.5);
    expect(s.a.forced).toBeNull();
    expect(s.a.z).toBeCloseTo(8);
    // Damage still lands: it is not a shield.
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
    s.press(0, "primary", -4.5, 6);
    expect(of(s.run(0.2), "castStart").filter((e) => e.unit === s.a.id)).toHaveLength(0);

    const h = scene("lune", "grakk");
    place(h.a, -4.5, 8);
    place(h.b, 10, -10);
    h.press(0, "mobility", -4.5, 6);
    h.run(0.05);
    h.state.floor.hp[tileAt(-4.5, 8)] = 0;
    // Nor does an erupting rift under her burn her: she is off the ground, like someone mid-leap.
    h.state.suddenDeath = { active: true, startedAt: 0, zoneRadius: arena.radius, pairsSpawned: 0, nextRiftAt: 1e9 };
    h.state.rifts.push({ id: 900, pair: 0, closing: false, points: [{ x: -6, z: 8 }, { x: -3, z: 8 }], phase: "erupt", time: 5, total: 5, age: 1 });
    // (The same rift does burn someone standing on it.)
    place(h.b, -5.5, 8);
    h.state.floor.hp[tileAt(-5.5, 8)] = arena.floor.hp;
    const over = h.run(float.duration - 0.2);
    expect(of(over, "fall")).toHaveLength(0);
    expect(h.a.hp).toBe(h.a.maxHp);
    expect(h.b.hp).toBeLessThan(h.b.maxHp);
    expect(of(h.run(0.4), "fall")[0]!.unit).toBe(h.a.id);
  });

  it("flies over crates and wood barriers, but not over a concrete wall", () => {
    // Over the wood barrier in front of the spawn, from one side to the other.
    const s = scene("lune", "grakk");
    const wood = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    place(s.a, wood.x, wood.z + 2);
    place(s.b, 13, -5);
    s.inputs[0].move = { x: 0, z: -1 };
    s.run(0.6);
    // On foot the barrier stops her...
    expect(s.a.z).toBeGreaterThan(wood.z + wood.halfDepth);
    s.press(0, "mobility", wood.x, 0);
    s.run(float.duration - 0.2);
    // ...in flight it does not.
    expect(s.a.z).toBeLessThan(wood.z - wood.halfDepth - s.a.radius);

    // Straight at the concrete wall beside the middle: it is too tall.
    const c = scene("lune", "grakk");
    const wall = c.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(c.a, wall.x - 3, 0);
    place(c.b, -13, 5);
    c.inputs[0].move = { x: 1, z: 0 };
    c.press(0, "mobility", wall.x, 0);
    c.run(float.duration - 0.2);
    expect(c.a.x).toBeLessThan(wall.x - wall.halfDepth);
  });

  it("opens a gravity well in front of her that swallows enemy shots, not her own", () => {
    const s = scene("lune", "pyra");
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 3);
    s.press(0, "q", -4.5, 0);
    const open = of(s.run(0.05), "wellOpen")[0]!;
    expect(open.x).toBeCloseTo(-4.5);
    expect(open.z).toBeCloseTo(13 - well.distance);
    expect(s.state.wells).toHaveLength(1);
    // Pyra's bolt flies into the well and is gone.
    s.press(1, "primary", -4.5, 13);
    const ev = s.run(1);
    expect(of(ev, "projectileEnd").map((e) => e.reason)).toEqual(["swallowed"]);
    expect(s.a.hp).toBe(s.a.maxHp);
    // Her own shard goes through it.
    s.b.hp = s.b.maxHp;
    s.press(0, "primary", -4.5, 3);
    const mine = s.run(0.8);
    expect(of(mine, "projectileEnd").some((e) => e.reason === "hit")).toBe(true);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
    // Closed: the next bolt lands.
    s.run(well.duration);
    expect(s.state.wells).toHaveLength(0);
    s.press(1, "primary", -4.5, 13);
    s.run(1);
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
  });

  it("the well pulls the floor under it apart while it lasts: cracked, crumbling, then a hole; her own tile holds", () => {
    const s = scene("lune", "pyra");
    place(s.a, -4.5, 13);
    place(s.b, 10, -10);
    s.press(0, "q", -4.5, 0);
    s.run(well.floorTick + 0.1);
    const under = tileAt(-4.5, 13 - well.distance);
    expect(s.state.floor.hp[under]).toBe(arena.floor.hp - well.floorDamage);
    // Broken before the well closes...
    s.run(well.duration - well.floorTick - 0.2);
    expect(s.state.wells).toHaveLength(1);
    expect(s.state.floor.hp[under]).toBe(0);
    expect(s.state.floor.crumbling.some((c) => c.tile === under)).toBe(true);
    // ...and a hole once the tile has had its time to crumble.
    s.run(arena.floor.crumbleTime + 0.3);
    expect(solidAt(s.state, -4.5, 13 - well.distance)).toBe(false);
    expect(s.state.floor.hp[tileAt(-4.5, 13)]).toBe(arena.floor.hp);
    expect(s.a.dead).toBe(false);
  });

  it("Surge throws an enemy back and a crate about twice as far", () => {
    const s = scene("lune", "grakk");
    place(s.a, -1.5, 14.5);
    place(s.b, -0.7, 12.5);
    const crate = crateAt(s, -2.3, 12.5);
    s.press(0, "e", -1.5, 12.5);
    s.run(2);
    const shove = surge.onHit.knockback!.distance / grakk.stats.weight;
    expect(Math.hypot(s.b.x + 0.7, s.b.z - 12.5)).toBeCloseTo(shove, 0);
    expect(Math.hypot(crate.x + 2.3, crate.z - 12.5)).toBeGreaterThan(shove * 1.8);
  });

  it("sends the Moon to open a gravity well: enemies drift in, crates fly in and hit what is in their way", () => {
    const s = scene("lune", "grakk", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 3);
    const crate = crateAt(s, -4.5, 1.2);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -4.5, 6);
    if (moon.command.kind !== "well") throw new Error("expected well");
    const ev = s.run(1.2 + moon.command.duration);
    expect(of(ev, "companionWell")).toHaveLength(1);
    // Dragged toward the well against no resistance (the enemy stands still).
    expect(s.b.z).toBeGreaterThan(3.5);
    expect(of(ev, "crateHit").some((e) => e.id === crate.id && e.target === s.b.id)).toBe(true);
    expect(of(ev, "companionLeave")).toHaveLength(1);
    expect(pet.dead).toBe(true);
  });

  it("gets the credit for a fall she drags someone into, with the Maelstrom or the Moon", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 13);
    place(s.b, -4.5 + 3, 5);
    // A hole between the enemy and the middle of the whirl.
    s.state.floor.hp[tileAt(-4.5 + 1.4, 5)] = 0;
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4.5, 5);
    const ev = s.run(maelstrom.castTime! + maelstrom.delay);
    expect(of(ev, "fall")[0]).toMatchObject({ unit: s.b.id, by: s.a.id });
  });

  it("Maelstrom drags enemies to its middle, then the middle of the floor goes", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 13);
    place(s.b, -4.5 + 3, 5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4.5, 5);
    const ev = s.run(maelstrom.castTime! + maelstrom.delay + 0.1);
    expect(of(ev, "groundBurst")).toHaveLength(1);
    expect(Math.abs(s.b.x + 4.5)).toBeLessThan(1);
    expect(s.b.hp).toBe(s.b.maxHp - maelstrom.onHit.damage);
    expect(s.state.floor.hp[tileAt(-4.5, 5)]).toBe(0);
    // The rim of the whirl stays to stand on.
    expect(s.state.floor.hp[tileAt(-4.5 + maelstrom.radius - 0.3, 5)]).toBe(arena.floor.hp);
  });

  describe("Lift bot", () => {
    withLift();

    it("bot keeps Lift aimed at the crate during wind-up instead of snapping onto the enemy", () => {
      const state = createMatch({
        seed: 7,
        mode: "duel",
        players: [
          { champion: "lune", controller: "bot", difficulty: "hard" },
          { champion: "grakk", controller: "human" },
        ],
      });
      const bot = championOfTeam(state, 0);
      const enemy = championOfTeam(state, 1);
      const still = emptyInput();
      for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, still]);
      for (const u of state.units) {
        if (u.kind === "companion") {
          u.dead = true;
          u.respawn = 1e9;
        }
      }
      place(bot, -4.5, 6);
      place(enemy, -4.5, -4);
      const crate = state.obstacles.find((o) => o.kind === "crate")!;
      crate.x = -4.5;
      crate.z = 11;
      for (const slot of ["primary", "mobility", "q", "e", "companion"] as const) bot.cooldowns[slot] = 10;

      const ev: SimEvent[] = [];
      for (let i = 0; i < Math.round(4 / TICK_DT); i++) {
        still.aim = { x: bot.x, z: bot.z };
        ev.push(...step(state, [null, still]));
        if (of(ev, "lift").length > 0) break;
      }
      expect(of(ev, "lift")[0]).toMatchObject({ unit: bot.id, obstacle: crate.id });
      expect(of(ev, "castCancel").filter((e) => e.abilityId === lift.id)).toHaveLength(0);
    });
  });
});

describe("Lune: Moonshard volley and moon marks", () => {
  const shard = lune.abilities.primary!;
  const surge = lune.abilities.e!;
  if (shard.kind !== "projectile" || !shard.burst || !shard.onHit.mark || surge.kind !== "cone") throw new Error("unexpected Lune kit");
  const mark = shard.onHit.mark;
  const volleyTime = (shard.castTime ?? 0) + (shard.burst.count - 1) * shard.burst.interval;
  /** Lune at (-4.5, 12) facing Grakk 5 m away, in the open. */
  const duel = () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 7);
    s.inputs[0].aim = { x: -4.5, z: 7 };
    return s;
  };

  it("fires a volley of three shards from one press, each one a hit and a mark stack", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    const ev = s.run(volleyTime + 0.4);
    const spawns = of(ev, "projectileSpawn").filter((e) => e.abilityId === shard.id);
    expect(spawns).toHaveLength(shard.burst!.count);
    expect(of(ev, "burstShot")).toHaveLength(shard.burst!.count - 1);
    expect(s.b.hp).toBe(s.b.maxHp - shard.burst!.count * shard.onHit.damage);
    expect(statusOf(s.b, "mark")).toMatchObject({ source: s.a.id, amount: mark.maxStacks });
    // Stacks stop at the cap.
    s.run(shard.cooldown);
    s.press(0, "primary", -4.5, 7);
    s.run(volleyTime + 0.4);
    expect(statusOf(s.b, "mark")?.amount).toBe(mark.maxStacks);
  });

  it("cannot start anything else until the volley is out", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    s.run((shard.castTime ?? 0) + TICK_DT);
    expect(s.a.burst).not.toBeNull();
    s.press(0, "e", -4.5, 7);
    s.run(TICK_DT);
    expect(s.a.cast).toBeNull();
  });

  it("is cut short by the player's cancel", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    s.run((shard.castTime ?? 0) + TICK_DT);
    expect(s.a.burst).not.toBeNull();
    s.inputs[0].cancel = true;
    s.run(TICK_DT);
    s.inputs[0].cancel = false;
    const rest = s.run(0.5);
    expect(of(rest, "projectileSpawn")).toHaveLength(0);
    expect(s.a.burst).toBeNull();
  });

  it("is cut short by a stun", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    const first = s.run((shard.castTime ?? 0) + TICK_DT);
    expect(of(first, "projectileSpawn")).toHaveLength(1);
    setStatus(s.a, "stun", { time: 0.5 });
    const rest = s.run(0.5);
    expect(of(rest, "projectileSpawn")).toHaveLength(0);
    expect(s.a.burst).toBeNull();
  });

  it("Surge spends the marks for extra damage", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    s.run(volleyTime + 0.4);
    expect(statusOf(s.b, "mark")?.amount).toBe(3);
    place(s.b, -4.5, 10);
    s.inputs[0].aim = { x: -4.5, z: 10 };
    s.run(0.3);
    const before = s.b.hp;
    s.press(0, "e", -4.5, 10);
    const ev = s.run((surge.castTime ?? 0) + 0.05);
    const burst = of(ev, "markBurst");
    expect(burst).toHaveLength(1);
    expect(burst[0]!.amount).toBe(3 * mark.burstDamage);
    const hit = of(ev, "damage").find((e) => e.target === s.b.id)!;
    expect(hit.amount).toBe(surge.onHit.damage + 3 * mark.burstDamage);
    expect(before - s.b.hp).toBeGreaterThanOrEqual(surge.onHit.damage + 3 * mark.burstDamage);
    expect(statusOf(s.b, "mark")).toBeUndefined();
  });

  it("burns do not spend the marks, and the marks wear off", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    s.run(volleyTime + 0.4);
    setStatus(s.b, "burn", { time: 1, amount: 4, source: s.a.id });
    const ev = s.run(0.6);
    expect(of(ev, "markBurst")).toHaveLength(0);
    expect(statusOf(s.b, "mark")?.amount).toBe(3);
    s.run(mark.duration);
    expect(statusOf(s.b, "mark")).toBeUndefined();
  });

  it("another champion's blow does not spend them", () => {
    const s = scene("lune", "grakk", { mode: "duel" });
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 7);
    setStatus(s.b, "mark", { time: 3, amount: 3, source: s.b.id + 1000 });
    s.press(0, "primary", -4.5, 7);
    const ev = s.run((shard.castTime ?? 0) + 0.3);
    expect(of(ev, "markBurst")).toHaveLength(0);
    // Her shard replaced the stranger's mark with one of her own.
    expect(statusOf(s.b, "mark")?.source).toBe(s.a.id);
  });
});

describe("training mode", () => {
  it("has no countdown, a dummy that heals back, and no round end", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    expect(s.b.controller).toBe("dummy");
    s.b.hp = 5;
    s.b.lastHurtAt = s.state.roundTime;
    s.run(training.dummy.regenDelay + 0.2);
    expect(s.b.hp).toBe(s.b.maxHp);
    s.b.hp = 1;
    setStatus(s.b, "burn", { time: 1, amount: 10, tick: 0 });
    const ev = s.run(3);
    expect(of(ev, "death")).toHaveLength(1);
    expect(of(ev, "respawn")).toHaveLength(1);
    expect(s.state.phase).toBe("fight");
    expect(s.b.dead).toBe(false);
  });

  it("stands a fallen champion back up on floor that is still there, and the arena reset mends the floor", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    place(s.a, 0, 12);
    for (let i = 0; i < floorTiles.length; i++) if (Math.hypot(floorTiles[i]!.x, floorTiles[i]!.z - 12) < 3) s.state.floor.hp[i] = 0;
    const ev = s.run(training.respawn + 0.2);
    expect(of(ev, "fall")).toHaveLength(1);
    expect(of(ev, "respawn")).toHaveLength(1);
    expect(s.a.dead).toBe(false);
    expect(solidAt(s.state, s.a.x, s.a.z)).toBe(true);
    s.run(1);
    expect(s.a.dead).toBe(false);
    trainingCommand(s.state, { t: "resetArena" });
    expect(s.state.floor.hp.every((hp) => hp === arena.floor.hp)).toBe(true);
  });

  it("does not start sudden death on its own, but the range can toggle it", () => {
    const s = scene("grakk", "dummy", { mode: "training" });
    s.state.roundTime = arena.suddenDeath.startAt + 5;
    s.run(0.5);
    expect(s.state.suddenDeath.active).toBe(false);
    trainingCommand(s.state, { t: "toggleSuddenDeath" });
    s.run(arena.suddenDeath.rifts.firstAfter + 0.2);
    expect(s.state.rifts.length).toBe(2);
    trainingCommand(s.state, { t: "toggleSuddenDeath" });
    expect(s.state.rifts.length).toBe(0);
  });

  it("applies tuning multipliers and ignores commands in a real match", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    trainingCommand(s.state, { t: "setTuning", tuning: { moveSpeed: 0.5 } });
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 0 };
    s.run(0.5);
    expect(s.a.vx).toBeCloseTo(pyra.stats.moveSpeed * 0.5, 3);
    const duel = scene();
    trainingCommand(duel.state, { t: "fillEnergy" });
    expect(duel.a.energy).toBeLessThan(rules.energy.max);
  });
});

describe("Gochu", () => {
  const scuttle = gochu.abilities.mobility!;
  const steam = gochu.abilities.q!;
  const spicy = gochu.abilities.e!;
  const ramen = gochu.abilities.ultimate!;
  if (scuttle.kind !== "scurry" || steam.kind !== "veil" || spicy.kind !== "cone" || ramen.kind !== "groundAoe") {
    throw new Error("unexpected gochu kit");
  }

  it("Side Scuttle slips through an enemy and drops chili zones that damage, burn, and slow", () => {
    const s = scene("gochu", "grakk");
    // Open lane away from the wood wall at (0, 5) and pillar at (7.5, 7.5).
    place(s.a, 4, 10);
    place(s.b, 4, 7);
    s.press(0, "mobility", 4, 3.5);
    const ev = s.run(scuttle.duration + 0.05);
    expect(of(ev, "zoneSpawn").length).toBe(scuttle.trail!.count);
    // Slipped cleanly past Grakk to the far side instead of stopping in front of him.
    expect(s.a.z).toBeLessThan(s.b.z - 1);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
    expect(statusTime(s.b, "burn")).toBeGreaterThan(0);
    expect(statusTime(s.b, "slow")).toBeGreaterThan(0);

    // Airborne champions (mid-leap) ignore ground zones.
    s.b.hp = s.b.maxHp;
    delete s.b.status.burn;
    delete s.b.status.slow;
    s.b.leap = { slot: "mobility", x0: 4, z0: 7, x1: 4, z1: 12, t: 0.1, duration: 1 };
    s.run(scuttle.trail!.zone.tickInterval + 0.05);
    expect(s.b.hp).toBe(s.b.maxHp);
  });

  it("Side Scuttle stops at solid obstacles and does not clip through walls", () => {
    const s = scene("gochu", "grakk");
    // Wood wall sits at (0, 5).
    place(s.a, 0, 8);
    place(s.b, 12, -12);
    s.press(0, "mobility", 0, 2);
    s.run(scuttle.duration + 0.05);
    expect(s.a.z).toBeGreaterThan(5);
  });

  it("Broth Steam hides Gochu from enemies beyond the reveal range, speeds him up and empowers the next pinch", () => {
    const s = scene("gochu", "grakk");
    place(s.a, 4, 10);
    place(s.b, 4, 2);
    s.press(0, "q", 4, 2);
    const ev = s.run(0.05);
    expect(of(ev, "status").some((e) => e.status === "veil")).toBe(true);
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(true);
    // Its own side always sees it.
    expect(veiledFrom(s.state, s.a.team, s.a)).toBe(false);
    expect(statusTime(s.a, "empowered")).toBeGreaterThan(0);

    // Faster while veiled.
    s.inputs[0].move = { x: 0, z: -1 };
    s.run(0.4);
    expect(Math.abs(s.a.vz)).toBeCloseTo(gochu.stats.moveSpeed * steam.moveMultiplier, 1);
    s.inputs[0].move = { x: 0, z: 0 };

    // Close enough, the enemy makes it out.
    place(s.a, 4, 2 + steam.revealRange - 0.2);
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(false);
    place(s.a, 4, 2 + steam.revealRange + 0.5);
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(true);

    // The first pinch out of the steam is the ambush: empowered damage, and the veil is gone.
    place(s.a, 4, 3.8);
    const hpBefore = s.b.hp;
    s.press(0, "primary", 4, 2);
    const hit = s.run(0.35);
    expect(of(hit, "unveil")).toHaveLength(1);
    expect(statusTime(s.a, "veil")).toBe(0);
    expect(hpBefore - s.b.hp).toBeGreaterThanOrEqual(gochu.abilities.primary!.kind === "cone" ? gochu.abilities.primary!.empoweredOnHit!.damage : 0);
  });

  it("Broth Steam ends on a direct hit but not on a burn, and runs out on its own", () => {
    const s = scene("gochu", "pyra");
    place(s.a, 4, 8);
    place(s.b, 4, 2);
    s.press(0, "q", 4, 2);
    s.run(0.05);
    setStatus(s.a, "burn", { time: 1, amount: 4, tick: 0 });
    s.run(0.3);
    expect(statusTime(s.a, "veil")).toBeGreaterThan(0);
    // Pyra fires blind straight at him: the hit gives him away.
    s.press(1, "primary", 4, 8);
    const ev = s.run(0.8);
    expect(of(ev, "unveil")).toHaveLength(1);
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(false);

    const t = scene("gochu", "grakk");
    place(t.a, 4, 10);
    place(t.b, 4, 2);
    t.press(0, "q", 4, 2);
    t.run(steam.duration + 0.1);
    expect(statusTime(t.a, "veil")).toBe(0);
    expect(veiledFrom(t.state, t.b.team, t.a)).toBe(false);
  });

  it("Broth Steam ends when a flying crate hits Gochu, though that counts as damage over time", () => {
    const s = scene("gochu", "grakk");
    place(s.a, 4, 10);
    place(s.b, 12, -12);
    s.press(0, "q", 4, 2);
    s.run(0.05);
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.alive)!;
    place(crate, 1.5, 10);
    crate.vx = 9;
    crate.vz = 0;
    const ev = s.run(0.4);
    expect(of(ev, "unveil")).toHaveLength(1);
    expect(statusTime(s.a, "veil")).toBe(0);
    expect(statusTime(s.a, "empowered")).toBe(0);
  });

  it("the ambush goes with the veil: a hit or another ability throws it away, only Sear Claw spends it", () => {
    // Hit out of the steam: no ambush left.
    const s = scene("gochu", "pyra");
    place(s.a, 4, 8);
    place(s.b, 4, 2);
    s.press(0, "q", 4, 2);
    s.run(0.05);
    expect(statusTime(s.a, "empowered")).toBeGreaterThan(0);
    s.press(1, "primary", 4, 8);
    s.run(0.8);
    expect(statusTime(s.a, "veil")).toBe(0);
    expect(statusTime(s.a, "empowered")).toBe(0);

    // Another ability out of the steam: no ambush left either.
    const t = scene("gochu", "grakk");
    place(t.a, 4, 10);
    place(t.b, 12, -12);
    t.press(0, "q", 4, 2);
    t.run(0.05);
    t.press(0, "secondary", 4, 2);
    t.run(0.05);
    expect(statusTime(t.a, "veil")).toBe(0);
    expect(statusTime(t.a, "empowered")).toBe(0);
  });

  it("a bot chases a veiled enemy where it last saw it, not where it is", () => {
    const s = scene("grakk", "gochu", { controllers: ["bot", "human"] });
    place(s.a, -4, 2);
    place(s.b, -4, 9);
    s.run(0.2);
    s.press(1, "q", -4, 2);
    s.run(0.05);
    // Gochu slips far to the side while unseen.
    place(s.b, 6, 9);
    const ai = s.state.bots[0]!;
    s.run(0.3);
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(false);
    expect(ai.lastX).toBeCloseTo(-4, 0);
    expect(ai.lastZ).toBeCloseTo(9, 0);
  });

  it("Kimchi Jar rolls and knocks enemies back, then serves as cover for a Spicy Crab slam", () => {
    const s = scene("gochu", "grakk", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    // Open lane at x = -10 (clear of crates at (-3.5, 0) / (-12, 7) and pillars at (-7.5, ±7.5)).
    place(s.a, -10, 8);
    place(s.b, -10, 2);
    if (kimchiJar.command.kind !== "roll") throw new Error("expected roll");
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -10, 0);
    const rollEv = s.run(kimchiJar.command.windup + 1.1);
    expect(of(rollEv, "companionAttack").length).toBeGreaterThanOrEqual(1);
    expect(pet.mode).toBe("cover");

    // Place Gochu in front of Grakk with the Kimchi Jar right behind Grakk, then hit with Spicy Crab.
    place(pet, -10, -2.5);
    place(s.b, -10, -0.8);
    place(s.a, -10, 1.2);
    s.b.forced = null;
    delete s.b.status.stun;
    const hpBefore = s.b.hp;
    const petHpBefore = pet.hp;
    s.press(0, "e", -10, -3);
    const slamEv = s.run(0.45);
    expect(of(slamEv, "slam")).toHaveLength(1);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(0.8);
    expect(s.b.hp).toBeLessThan(hpBefore - spicy.onHit.damage);
    expect(pet.hp).toBe(petHpBefore - rules.slam.structureDamage);
  });

  it("Crab Ramen cracks the floor and leaves a simmering broth zone that damages, burns, and slows", () => {
    const s = scene("gochu", "grakk");
    place(s.a, 0, 12);
    place(s.b, 0, 7);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 7);
    const burst = s.run(ramen.castTime! + ramen.delay + 0.05);
    expect(of(burst, "groundBurst")).toHaveLength(1);
    expect(of(burst, "zoneSpawn")).toHaveLength(1);
    expect(s.state.floor.hp[tileAt(0, 7)]).toBe(arena.floor.hp - ramen.floorDamage);
    const hpAfterBurst = s.b.hp;
    s.run(1.2);
    expect(s.b.hp).toBeLessThan(hpAfterBurst);
    expect(statusTime(s.b, "slow")).toBeGreaterThan(0);
    expect(statusTime(s.b, "burn")).toBeGreaterThan(0);
  });

  it("continues deterministically from a JSON snapshot while zones are active", () => {
    const s = scene("gochu", "grakk");
    place(s.a, 0, 10);
    place(s.b, 0, 6);
    s.press(0, "mobility", 0, 4);
    s.run(0.35);
    expect(s.state.zones.length).toBeGreaterThan(0);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    for (let i = 0; i < 120; i++) {
      step(s.state, [emptyInput(), emptyInput()]);
      step(copy, [emptyInput(), emptyInput()]);
    }
    expect(copy).toEqual(s.state);
  });

  it("overlapping Side Scuttle zones do not stack damage and stop cleanly before obstacles", () => {
    const s = scene("gochu", "grakk");
    // Minimum-length scuttle (2.5 m) puts all 3 zones tightly overlapping.
    place(s.a, 4, 10);
    place(s.b, 4, 8.8);
    s.press(0, "mobility", 4, 7.5);
    const ev = s.run(scuttle.duration + 0.05);
    expect(of(ev, "zoneSpawn").length).toBe(3);
    const zoneHits = of(ev, "damage").filter((e) => e.target === s.b.id && e.dot);
    // At most 1 zone tick in < 0.5 s (no 3x overlap burst).
    expect(zoneHits.length).toBeLessThanOrEqual(1);
    expect(s.b.hp).toBeGreaterThanOrEqual(s.b.maxHp - scuttle.trail!.zone.onTick.damage);

    // Scurrying straight into the wood wall at (0, 5) does not drop a zone inside the wall.
    place(s.a, 0, 7);
    s.a.cooldowns.mobility = 0;
    const beforeZones = s.state.zones.length;
    s.press(0, "mobility", 0, 2);
    s.run(scuttle.duration + 0.05);
    const newZones = s.state.zones.slice(beforeZones);
    expect(newZones.every((z) => Math.abs(z.z - 5) > 0.35)).toBe(true);
  });

  it("HazardZones ignore flying companions, never spawn on holes, and vanish when floor drops", () => {
    const s = scene("gochu", "pyra", { companions: true });
    const wispPet = out(companionOf(s.state, s.b)!);
    wispPet.mode = "sentry";
    wispPet.modeTime = 99;
    place(wispPet, 4, 8);
    place(s.a, 4, 10);
    s.press(0, "mobility", 4, 6);
    s.run(0.8);
    expect(wispPet.hp).toBe(wispPet.maxHp);

    // Crab Ramen over a hole does not spawn a lingering zone; over intact floor vanishes if floor drops.
    s.a.energy = rules.energy.max;
    s.state.floor.hp[tileAt(-4, 4)] = 0;
    s.press(0, "ultimate", -4, 4);
    s.run(ramen.castTime! + ramen.delay + 0.1);
    expect(s.state.zones.some((z) => Math.hypot(z.x + 4, z.z - 4) < 0.5)).toBe(false);

    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 4, -4);
    s.run(ramen.castTime! + ramen.delay + 0.1);
    expect(s.state.zones.some((z) => Math.hypot(z.x - 4, z.z + 4) < 0.5)).toBe(true);
    s.state.floor.hp[tileAt(4, -4)] = 0;
    s.run(0.05);
    expect(s.state.zones.some((z) => Math.hypot(z.x - 4, z.z + 4) < 0.5)).toBe(false);
  });

  it("resting Kimchi Jar blocks champion movement and scurry, and wallBehind detects it", () => {
    const s = scene("gochu", "grakk", { companions: true });
    const pet = out(companionOf(s.state, s.a)!);
    pet.mode = "cover";
    pet.modeTime = 4;
    place(pet, -10, 0);
    place(s.b, -10, 1.5);
    place(s.a, -10, 3.5);
    expect(wallBehind(s.state, s.a, s.b, 3)).toBe(true);

    // Walking straight into the jar does not pass through its radius.
    s.inputs[1].move = { x: 0, z: -1 };
    s.run(0.5);
    expect(Math.hypot(s.b.x - pet.x, s.b.z - pet.z)).toBeGreaterThanOrEqual(s.b.radius + pet.radius - 0.05);

    // Scurrying toward the jar stops at the jar instead of passing through it.
    place(s.a, -10, 2.5);
    s.press(0, "mobility", -10, -2.5);
    s.run(scuttle.duration + 0.05);
    expect(s.a.z).toBeGreaterThan(pet.z);
  });
});

// The marksman kit Quill had before he became a bruiser. Its mechanics (a ricochet, a charged shot, a recoil, a reflect
// stance, a hidden trap, the Owl that sees through veils) have no champion right now; the kinds stay in the game and
// are tested on him here, as Lift and Shift are on Lune.
const marksmanKit: Champion["abilities"] = {
    primary: {
      kind: "projectile",
      id: "quill.quillShot",
      name: "Quill Shot",
      description: "",
      icon: "needle",
      cooldown: 0.36,
      castTime: 0.24,
      castMoveMultiplier: 0.6,
      speed: 21,
      range: 12,
      radius: 0.22,
      ricochet: 1,
      onHit: { damage: 11, status: [{ id: "slow", amount: 0.25, duration: 0.6, fading: true }] },
      visual: { core: "#f4f0dc", glow: "#e455c8", size: 0.14 },
      cratePush: 1.5,
      color: "#e455c8",
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "blade_hit" },
    },
    secondary: {
      kind: "chargeShot",
      id: "quill.longshot",
      name: "Longshot",
      description: "",
      icon: "longshot",
      cooldown: 5,
      castTime: 1.1,
      castMoveMultiplier: 0.45,
      minCharge: 0.22,
      speed: 24,
      radius: 0.3,
      range: { min: 9, max: 17 },
      damage: { min: 12, max: 24 },
      onHit: { damage: 12, status: [{ id: "slow", amount: 0.3, duration: 0.8, fading: true }] },
      fullOnHit: { damage: 30, knockback: { distance: 3, duration: 0.2, slamStun: 1.0, slamDamage: 10 } },
      visual: { core: "#f4f0dc", glow: "#e455c8", size: 0.22, heavy: true },
      cratePush: 8,
      color: "#e455c8",
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "heavy_hit" },
    },
    mobility: {
      kind: "recoil",
      id: "quill.recoil",
      name: "Recoil",
      description: "",
      icon: "recoil",
      cooldown: 7,
      recovery: 0.1,
      distance: 5.5,
      duration: 0.26,
      cone: { range: 4, halfAngleDeg: 35, onHit: { damage: 8, status: [{ id: "slow", amount: 0.4, duration: 1 }] } },
      color: "#e455c8",
      sfx: { fire: "leap" },
    },
    q: {
      kind: "reflect",
      id: "quill.quillCoat",
      name: "Quill Coat",
      description: "",
      icon: "spines",
      cooldown: 9.5,
      duration: 0.9,
      moveMultiplier: 0.7,
      color: "#f4f0dc",
      sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "trap",
      id: "quill.spikeTrap",
      name: "Spike Trap",
      description: "",
      icon: "trap",
      cooldown: 8,
      castTime: 0.25,
      castMoveMultiplier: 0.6,
      maxRange: 9,
      radius: 1,
      armTime: 0.8,
      duration: 20,
      revealRange: 3,
      maxActive: 2,
      onHit: { damage: 12, status: [{ id: "root", duration: 1.2 }] },
      color: "#e455c8",
      sfx: { cast: "windup_swing", fire: "aoe_mark", hit: "hook_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "quill.owl",
      name: "Owl",
      description: "",
      icon: "owl",
      cooldown: 6,
      energyCost: 25,
      color: "#c9b48a",
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "projectile",
      id: "quill.impaler",
      name: "Impaler",
      description: "",
      icon: "impaler",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.55,
      castMoveMultiplier: 0.3,
      speed: 26,
      range: 18,
      radius: 0.5,
      pierce: true,
      onHit: { damage: 32, knockback: { distance: 5, duration: 0.3, slamStun: 1.4, slamDamage: 15 } },
      visual: { core: "#f4f0dc", glow: "#e455c8", size: 0.4, heavy: true },
      cratePush: 12,
      color: "#e455c8",
      sfx: { cast: "ult_cast", fire: "hook_throw", hit: "heavy_hit" },
    },
  };

describe("Kinds without a champion: ricochet, charged shot, recoil, reflect, trap (tested on Quill)", () => {
  const ab = marksmanKit;
  const kit = { abilities: quill.abilities, companion: quill.companion, bot: quill.bot };
  beforeAll(() => void Object.assign(quill, { abilities: marksmanKit, companion: owl, bot: { style: "ranged", keepRange: { min: 6, max: 10 } } }));
  afterAll(() => void Object.assign(quill, kit));
  const longshot = ab.secondary as Extract<Ability, { kind: "chargeShot" }>;
  const recoil = ab.mobility as Extract<Ability, { kind: "recoil" }>;
  const trap = ab.e as Extract<Ability, { kind: "trap" }>;
  const impaler = ab.ultimate as Extract<Ability, { kind: "projectile" }>;

  it("Quill Shot bounces once off a wall and hits what it was banked at", () => {
    const s = scene("quill", "grakk");
    // The concrete wall beside the middle has its face at x = 7.4: bank the shot off it.
    place(s.a, 3, -1.5);
    place(s.b, 3, 1.5);
    s.press(0, "primary", 7.4, 0);
    s.run(1);
    expect(of(s.events, "projectileBounce").length).toBe(1);
    expect(s.b.hp).toBe(s.b.maxHp - 11);
  });

  it("a ricochet is spent after one bounce: the next wall stops the shot", () => {
    const s = scene("quill", "grakk");
    place(s.a, 3, 2);
    place(s.b, -14, 2);
    // Straight into the wall: it comes straight back, past Quill, and stops at nothing on the way to its range.
    s.press(0, "primary", 8, 2);
    const ev = s.run(1.2);
    expect(of(ev, "projectileBounce").length).toBe(1);
    expect(of(ev, "projectileEnd")[0]?.reason).toBe("expired");
    expect(s.a.hp).toBe(s.a.maxHp);
  });

  it("Longshot let go early flies short and soft; held to the end it goes through and pins against a wall", () => {
    const s = scene("quill", "grakk");
    // A lane with nothing in the way (the wood barriers stand in front of the spawns, the crates beside the middle).
    place(s.a, -6, -4);
    place(s.b, -6, 10);
    s.press(0, "secondary", -6, 10);
    s.run(0.3);
    s.press(0, "secondary", -6, 10);
    s.run(TICK_DT);
    const short = s.state.projectiles[0]!;
    // 0.3 s of 1.1 s, past the shortest charge of 0.22 s: a little more than the shortest range.
    expect(short.range).toBeGreaterThan(longshot.range.min);
    expect(short.range).toBeLessThan(longshot.range.min + 1.5);
    expect(short.pierce).toBe(false);
    expect(short.onHit.knockback).toBeUndefined();
    s.run(1.5);
    // 14 m away: the short shot falls short of him.
    expect(s.b.hp).toBe(s.b.maxHp);

    s.a.cooldowns.secondary = 0;
    place(s.b, -6, 5);
    s.press(0, "secondary", -6, 5);
    s.run((longshot.castTime ?? 0) + TICK_DT);
    const full = s.state.projectiles[0]!;
    expect(full.pierce).toBe(true);
    expect(full.range).toBeCloseTo(longshot.range.max);
    s.run(0.6);
    expect(s.b.hp).toBe(s.b.maxHp - longshot.fullOnHit.damage);
    expect(s.b.z).toBeGreaterThan(5 + 2);
  });

  it("Longshot released before its shortest charge waits for it, then fires at once", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, -4);
    place(s.b, 10, 8);
    s.press(0, "secondary", 0, 8);
    s.run(0.05);
    s.press(0, "secondary", 0, 8);
    s.run(0.1);
    expect(s.state.projectiles.length).toBe(0);
    expect(s.a.cast).not.toBeNull();
    s.run(longshot.minCharge);
    expect(s.state.projectiles.length).toBe(1);
    expect(s.a.cast).toBeNull();
  });

  it("Longshot at its shortest charge is exactly range.min and damage.min", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 4);
    s.press(0, "secondary", -6, 4);
    s.run(TICK_DT);
    s.press(0, "secondary", -6, 4);
    s.run(longshot.minCharge + TICK_DT);
    const shot = s.state.projectiles[0]!;
    // Within a tick of the shortest charge.
    expect(shot.range).toBeGreaterThanOrEqual(longshot.range.min);
    expect(shot.range).toBeLessThan(longshot.range.min + 0.2);
    expect(shot.onHit.damage).toBe(longshot.damage.min);
  });

  it("Longshot let go early still fires at its shortest charge when the wind-up is slowed (no full charge by accident)", () => {
    const s = scene("quill", "grakk", { mode: "training" });
    trainingCommand(s.state, { t: "setTuning", tuning: { castTime: 2 } });
    place(s.a, -6, -4);
    place(s.b, -6, 4);
    s.press(0, "secondary", -6, 4);
    s.run(0.05);
    s.press(0, "secondary", -6, 4);
    // Longer than the input buffer, shorter than the slowed shortest charge (0.44 s).
    s.run(0.3);
    expect(s.state.projectiles.length).toBe(0);
    s.run(0.2);
    const shot = s.state.projectiles[0]!;
    expect(shot).toBeDefined();
    expect(shot.pierce).toBe(false);
    expect(shot.range).toBeLessThan(longshot.range.min + 1);
  });

  it("Recoil sprays in front and throws Quill back the other way", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, 2);
    place(s.b, 0, 4.5);
    s.press(0, "mobility", 0, 4.5);
    s.run(0.5);
    expect(s.b.hp).toBe(s.b.maxHp - recoil.cone.onHit.damage);
    expect(currentSlow(s.b)).toBeGreaterThan(0);
    expect(s.a.z).toBeCloseTo(2 - recoil.distance, 1);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(0);
  });

  it("Recoil skims over a hole but ending on one is a fall, and a root keeps Quill from recoiling", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, 2);
    place(s.b, 10, 10);
    setStatus(s.a, "root", { time: 1 });
    s.press(0, "mobility", 0, 4);
    s.run(0.1);
    expect(s.a.scurry).toBeNull();
    setStatus(s.a, "root", { time: 0 });
    // A hole on the way is skimmed over (like any ground dash): only where the slide ends counts.
    place(s.a, -6, 2);
    s.state.floor.hp[tileAt(-6, -1)] = 0;
    s.press(0, "mobility", -6, 4);
    s.run(0.5);
    expect(s.a.dead).toBe(false);
    expect(s.a.z).toBeCloseTo(2 - recoil.distance, 1);
    // From the same spot again, onto a hole where the slide ends.
    place(s.a, -6, 2);
    s.a.cooldowns.mobility = 0;
    s.state.floor.hp[tileAt(-6, 2 - recoil.distance)] = 0;
    s.press(0, "mobility", -6, 4);
    s.run(0.5);
    expect(s.a.dead).toBe(true);
    expect(of(s.events, "fall").some((e) => e.unit === s.a.id)).toBe(true);
  });

  it("Quill Coat turns a Fireball back at Pyra; it is Quill's shot now", () => {
    const s = scene("quill", "pyra");
    place(s.a, -6, 2);
    place(s.b, -6, 10);
    s.press(1, "secondary", -6, 2);
    // Bristle when the fireball is close.
    for (let i = 0; i < 120 && !s.state.projectiles.some((p) => Math.abs(p.z - s.a.z) < 3); i++) s.run(TICK_DT);
    expect(s.state.projectiles.length).toBe(1);
    s.press(0, "q", -6, 10);
    s.run(1.2);
    expect(of(s.events, "reflect").length).toBe(1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.b.hp).toBeLessThanOrEqual(s.b.maxHp - 20);
    expect(of(s.events, "damage").some((e) => e.target === s.b.id && e.source === s.a.id)).toBe(true);
  });

  it("Quill Coat does nothing against a melee swing", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, 0);
    place(s.b, 0, 2);
    s.press(0, "q", 0, 2);
    s.run(TICK_DT);
    expect(hasStatus(s.a, "reflect")).toBe(true);
    s.press(1, "primary", 0, 0);
    s.run(0.5);
    expect(s.a.hp).toBe(s.a.maxHp - 14);
  });

  it("Spike Trap is seen while it arms, then only up close; it roots the first enemy that walks onto it", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, -6);
    place(s.b, 0, 6);
    s.press(0, "e", 0, 0);
    s.run((trap.castTime ?? 0) + 0.1);
    const t = s.state.traps[0]!;
    expect(t).toBeDefined();
    expect(trapVisibleTo(s.state, 1, t)).toBe(true);
    s.run(trap.armTime);
    expect(trapVisibleTo(s.state, 1, t)).toBe(false);
    expect(trapVisibleTo(s.state, 0, t)).toBe(true);
    // Grakk walks toward it: he makes it out within 3 m, but too late.
    s.inputs[1].move = { x: 0, z: -1 };
    for (let i = 0; i < 120 && Math.hypot(s.b.x - t.x, s.b.z - t.z) > trap.revealRange - 0.1; i++) s.run(TICK_DT);
    expect(trapVisibleTo(s.state, 1, t)).toBe(true);
    s.run(1);
    expect(s.state.traps.length).toBe(0);
    expect(s.b.hp).toBe(s.b.maxHp - trap.onHit.damage);
    expect(of(s.events, "trapEnd").some((e) => e.sprung)).toBe(true);
    expect(of(s.events, "status").some((e) => e.unit === s.b.id && e.status === "root")).toBe(true);
  });

  it("Spike Trap: not on a hole, two at most, gone with its tile, and a leap passes over it", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, -6);
    place(s.b, 12, 6);
    s.state.floor.hp[tileAt(0, 0)] = 0;
    s.press(0, "e", 0, 0);
    s.run(0.5);
    expect(s.state.traps.length).toBe(0);
    expect(s.a.cooldowns.e).toBe(0);
    for (const x of [-3, 3, 5]) {
      s.a.cooldowns.e = 0;
      s.press(0, "e", x, -3);
      s.run(0.5);
    }
    expect(s.state.traps.map((t) => t.x)).toEqual([3, 5]);
    // The tile under one drops: the trap goes with it.
    const tile = tileAt(3, -3);
    s.state.floor.hp[tile] = 0;
    s.state.floor.crumbling.push({ tile, time: TICK_DT });
    s.run(0.1);
    expect(s.state.traps.map((t) => t.x)).toEqual([5]);
    // Grakk leaps right over the other one.
    place(s.b, 5, 1);
    s.press(1, "mobility", 5, -7);
    s.run(0.2);
    expect(s.b.leap).not.toBeNull();
    const leapedOver = s.state.traps.length;
    expect(leapedOver).toBe(1);
  });

  it("the Owl sees a veiled champion and a hidden trap from 6 m", () => {
    const s = scene("gochu", "quill", { companions: true });
    place(s.a, 0, 0);
    place(s.b, 0, 12);
    s.press(0, "q", 0, 12);
    s.run(0.1);
    expect(veiledFrom(s.state, 1, s.a)).toBe(true);
    const bird = out(companionOf(s.state, s.b)!);
    place(bird, owl.revealRange! - 0.5, 0);
    bird.mode = "sentry";
    bird.modeTime = 5;
    bird.tx = bird.x;
    bird.tz = bird.z;
    expect(veiledFrom(s.state, 1, s.a)).toBe(false);
    expect(visibleTo(s.state, 1, s.a)).toBe(true);
  });

  it("Impaler goes through a champion and the companion behind him, shoving both", () => {
    const s = scene("quill", "grakk", { companions: true });
    place(s.a, 0, -6);
    place(s.b, 0, 0);
    const dog = out(companionOf(s.state, s.b)!);
    place(dog, 0, 3);
    dog.mode = "sentry";
    dog.modeTime = 5;
    dog.tx = 0;
    dog.tz = 3;
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    s.run((impaler.castTime ?? 0) + 0.6);
    expect(of(s.events, "projectilePierce").length).toBe(2);
    expect(s.b.hp).toBeLessThanOrEqual(s.b.maxHp - impaler.onHit.damage);
    expect(dog.hp).toBeLessThan(hound.hp);
  });

  it("a bot charges Longshot and lets it go", () => {
    const s = scene("quill", "pyra", { controllers: ["bot", "human"] });
    place(s.a, 0, -5);
    place(s.b, 0, 6);
    let fired = false;
    for (let i = 0; i < 600 && !fired; i++) fired = of(s.run(TICK_DT), "abilityFire").some((e) => e.abilityId === longshot.id);
    expect(fired).toBe(true);
  });
});

describe("damage reduction (status `guard`)", () => {
  it("takes its share off every hit, a burn tick included, and says so in the damage event", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 2);
    setStatus(s.b, "guard", { time: 5, amount: 0.3 });
    s.press(0, "primary", -6, 2);
    const ev = s.run(1);
    const hit = of(ev, "damage").find((e) => e.target === s.b.id)!;
    expect(hit.amount).toBeCloseTo(11 * 0.7);
    expect(hit.reduced).toBeCloseTo(11 * 0.3);
    expect(s.b.hp).toBeCloseTo(s.b.maxHp - 11 * 0.7);
    // A burn has no side and no source to face: a guard cuts it all the same.
    const before = s.b.hp;
    setStatus(s.b, "burn", { time: 0.5, amount: 4, source: s.a.id });
    s.run(0.6);
    expect(s.b.hp).toBeCloseTo(before - 4 * 0.5 * 0.7);
  });

  it("does not stop a shove", () => {
    const s = scene("lune", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 0);
    setStatus(s.b, "guard", { time: 5, amount: 0.5 });
    s.press(0, "secondary", -6, 0);
    s.run(1);
    expect(s.b.z).toBeGreaterThan(2);
  });
});

describe("Quill", () => {
  const ab = quill.abilities;
  const spray = ab.primary as Extract<Ability, { kind: "projectile" }>;
  const longQuill = ab.secondary as Extract<Ability, { kind: "projectile" }>;
  const tumble = ab.mobility as Extract<Ability, { kind: "roll" }>;
  const bristle = ab.q as Extract<Ability, { kind: "bristle" }>;
  const drop = ab.e as Extract<Ability, { kind: "leap" }>;
  const burst = ab.ultimate as Extract<Ability, { kind: "projectile" }>;
  const quillDamage = spray.onHit.damage;
  const barbs = quill.barbs!;
  /** Quill with his quills up toward (aimX, aimZ). */
  const bristled = (s: Scene, aimX: number, aimZ: number) => {
    s.press(0, "q", aimX, aimZ);
    s.run((bristle.castTime ?? 0) + TICK_DT);
    expect(hasStatus(s.a, "bristle")).toBe(true);
  };

  it("Quill Spray is a fan of five: all of them land point-blank, three at mid range, one from afar", () => {
    for (const [dist, quills] of [
      [2, 5],
      [4, 3],
      [6.5, 1],
    ] as const) {
      const s = scene("quill", "grakk");
      place(s.a, -6, -4);
      place(s.b, -6, -4 + dist);
      s.press(0, "primary", -6, -4 + dist);
      const ev = s.run(1);
      expect(of(ev, "projectileSpawn")).toHaveLength(spray.fan!.count);
      expect(s.b.hp, `${dist} m`).toBe(s.b.maxHp - quills * quillDamage);
      expect(currentSlow(s.b)).toBeGreaterThanOrEqual(0);
    }
  });

  it("Long Quill throws the enemy along its flight; into a wall it nails them there for a second", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 2);
    s.press(0, "secondary", -6, 2);
    s.run(1);
    expect(s.b.hp).toBe(s.b.maxHp - longQuill.onHit.damage);
    expect(s.b.z).toBeCloseTo(2 + longQuill.onHit.knockback!.distance / grakk.stats.weight, 1);
    expect(hasStatus(s.b, "stun")).toBe(false);

    // The concrete wall beside the middle has its face at x = 7.4.
    const w = scene("quill", "grakk");
    place(w.a, 1, 2);
    place(w.b, 5, 2);
    w.press(0, "secondary", 5, 2);
    const ev = w.run(0.9);
    expect(of(ev, "slam").some((e) => e.unit === w.b.id)).toBe(true);
    // The quill it left in him is driven in by the slam.
    expect(statusOf(w.b, "stun")?.total).toBeCloseTo(longQuill.onHit.knockback!.slamStun! + barbs.slamStun);
    expect(w.b.hp).toBe(w.b.maxHp - longQuill.onHit.damage - rules.slam.damage - barbs.slamDamage);
    expect(of(ev, "slam").find((e) => e.unit === w.b.id)?.stacks).toBe(1);
    expect(hasStatus(w.b, "quills")).toBe(false);
  });

  it("every hit leaves a quill in the enemy (a whole spray one), up to five, and they fall out in time", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, -2);
    s.press(0, "primary", -6, -2);
    s.run(0.6);
    expect(s.b.hp).toBe(s.b.maxHp - spray.fan!.count * quillDamage);
    expect(statusOf(s.b, "quills")).toMatchObject({ amount: 1, source: s.a.id });
    for (let i = 0; i < barbs.maxStacks + 2; i++) {
      s.press(0, "primary", -6, -2);
      s.run(0.6);
      place(s.b, -6, -2);
    }
    expect(statusOf(s.b, "quills")?.amount).toBe(barbs.maxStacks);
    s.run(barbs.duration + 0.1);
    expect(hasStatus(s.b, "quills")).toBe(false);
  });

  it("five quills driven in by a slam: more damage, a longer stun, a harder knock on the wall, and they are spent", () => {
    const hitWall = (stacks: number) => {
      const w = scene("quill", "grakk");
      place(w.a, 1, 2);
      place(w.b, 5, 2);
      if (stacks) setStatus(w.b, "quills", { time: barbs.duration, amount: stacks, source: w.a.id });
      const wall = w.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
      const hp0 = wall.hp;
      w.press(0, "secondary", 5, 2);
      w.run(0.9);
      return { hp: w.b.hp, max: w.b.maxHp, stun: statusOf(w.b, "stun")?.total ?? 0, wall: hp0 - wall.hp, left: hasStatus(w.b, "quills") };
    };
    const none = hitWall(0);
    // Four already in him, and the Long Quill leaves the fifth.
    const full = hitWall(barbs.maxStacks - 1);
    expect(none.max - none.hp).toBe(longQuill.onHit.damage + rules.slam.damage + barbs.slamDamage);
    expect(full.max - full.hp).toBe(longQuill.onHit.damage + rules.slam.damage + barbs.maxStacks * barbs.slamDamage);
    expect(full.stun).toBeCloseTo(longQuill.onHit.knockback!.slamStun! + barbs.maxStacks * barbs.slamStun);
    // The wall takes the Long Quill's own damage and the body's, harder with every quill.
    expect(full.wall - none.wall).toBeCloseTo(rules.slam.structureDamage * (barbs.maxStacks - 1) * barbs.structureFactor);
    expect(full.left).toBe(false);
  });

  it("only his own quills are driven in: another champion's are replaced by his", () => {
    const w = scene("quill", "grakk");
    place(w.a, 1, 2);
    place(w.b, 5, 2);
    setStatus(w.b, "quills", { time: barbs.duration, amount: 4, source: w.a.id + 1000 });
    w.press(0, "secondary", 5, 2);
    const ev = w.run(0.9);
    expect(of(ev, "slam").find((e) => e.unit === w.b.id)?.stacks).toBe(1);
  });

  it("Bristle: a shot into his back takes half and is answered with a volley; a shot into his belly takes all", () => {
    const s = scene("quill", "pyra");
    place(s.a, -6, 2);
    place(s.b, -6, 10);
    s.press(1, "primary", -6, 2);
    bristled(s, -6, 10);
    const ev = s.run(0.8);
    expect(s.a.hp).toBeCloseTo(s.a.maxHp - 11 * (1 - bristle.reduction));
    expect(of(ev, "damage").find((e) => e.target === s.a.id)!.reduced).toBeCloseTo(11 * bristle.reduction);
    expect(of(ev, "retaliate")).toHaveLength(1);
    expect(of(ev, "projectileSpawn").filter((e) => e.owner === s.a.id)).toHaveLength(bristle.retaliate.fan.count);

    // From the other side: the quills point away from her.
    const o = scene("quill", "pyra");
    place(o.a, -6, 2);
    place(o.b, -6, -4);
    o.inputs[1].aim = { x: -6, z: 2 };
    o.press(1, "primary", -6, 2);
    bristled(o, -6, 10);
    const open = o.run(0.8);
    expect(o.a.hp).toBe(o.a.maxHp - 11);
    expect(of(open, "retaliate")).toHaveLength(0);
  });

  it("Bristle: a melee swing into the quills is halved too, and the answer lands on the swinger", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, 0);
    place(s.b, -6, 2.2);
    s.press(0, "q", -6, 2.2);
    s.run(0.1);
    s.press(1, "primary", -6, 0);
    const ev = s.run(0.9);
    expect(s.a.hp).toBe(s.a.maxHp - 14 * (1 - bristle.reduction));
    expect(of(ev, "retaliate")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - bristle.retaliate.fan.count * bristle.retaliate.projectile.onHit.damage);
  });

  it("Bristle answers once per interval: three shards 0.08 s apart get two answers, a whole Whirlwind five at most", () => {
    const s = scene("quill", "lune");
    place(s.a, -6, 2);
    place(s.b, -6, 8);
    bristled(s, -6, 8);
    s.press(1, "primary", -6, 2);
    const ev = s.run(0.62);
    expect(of(ev, "damage").filter((e) => e.target === s.a.id)).toHaveLength(3);
    // The first shard is answered at once; the two that land during the pause share one answer when it is over.
    expect(of(ev, "retaliate")).toHaveLength(1);
    expect(of(s.run(bristle.retaliate.interval), "retaliate")).toHaveLength(1);
    expect(of(s.run(bristle.retaliate.interval * 2), "retaliate")).toHaveLength(0);

    const w = scene("quill", "grakk");
    place(w.a, -6, 0);
    place(w.b, -6, 2);
    w.b.energy = rules.energy.max;
    w.press(1, "ultimate", -6, 0);
    bristled(w, -6, 2);
    const spin = w.run(bristle.duration + 0.5);
    const answers = of(spin, "retaliate").length;
    expect(answers).toBeGreaterThanOrEqual(4);
    expect(answers).toBeLessThanOrEqual(Math.ceil(bristle.duration / bristle.retaliate.interval));
  });

  it("Bristle does not turn a ground strike: it comes from below", () => {
    const s = scene("quill", "pyra");
    place(s.a, -6, 2);
    place(s.b, -6, 9);
    s.press(1, "e", -6, 2);
    bristled(s, -6, 9);
    const ev = s.run(1.2);
    expect(of(ev, "groundBurst")).toHaveLength(1);
    expect(s.a.hp).toBe(s.a.maxHp - 18);
    expect(of(ev, "retaliate")).toHaveLength(0);
  });

  it("Bristle: he cannot attack, turns slowly, and can drop the stance with a cancel", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, 0);
    place(s.b, 10, 10);
    bristled(s, -6, 8);
    expect(s.a.cooldowns.q).toBeGreaterThan(0);
    s.press(0, "primary", -6, 8);
    expect(of(s.run(0.3), "castStart")).toHaveLength(0);
    // The cursor goes round to his other side: half a second later he has turned about 50 degrees, not 180.
    const face = s.a.face;
    s.inputs[0].aim = { x: -6, z: -8 };
    s.run(0.5);
    const turned = Math.abs(s.a.face - face) * (180 / Math.PI);
    expect(turned).toBeGreaterThan(bristle.turnRateDeg * 0.5 - 5);
    expect(turned).toBeLessThan(bristle.turnRateDeg * 0.5 + 5);
    s.inputs[0].cancel = true;
    s.run(TICK_DT);
    s.inputs[0].cancel = false;
    expect(hasStatus(s.a, "bristle")).toBe(false);
    s.press(0, "primary", -6, 8);
    expect(of(s.run(0.1), "castStart")).toHaveLength(1);
  });

  it("Tumble spins up on the spot, guarded and already paid for, then rolls into the enemy and throws them on", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, -1.5);
    s.press(0, "mobility", -6, -1.5);
    s.press(1, "primary", -6, -4);
    s.run(TICK_DT);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(0);
    expect(s.a.roll?.phase).toBe("spin");
    expect(statusOf(s.a, "guard")?.amount).toBe(tumble.guard);
    // Grakk's swing lands while he spins: half of it gets through. He has not moved.
    s.run(0.4);
    expect(s.a.hp).toBe(s.a.maxHp - 14 * (1 - tumble.guard));
    expect(s.a.z).toBeCloseTo(-4);
    const ev = s.run(tumble.windup + tumble.duration);
    expect(of(ev, "rollGo")).toHaveLength(1);
    expect(of(ev, "rollHit")[0]?.target).toBe(s.b.id);
    expect(s.b.hp).toBe(s.b.maxHp - tumble.onHit.damage);
    expect(s.b.z).toBeCloseTo(-1.5 + tumble.onHit.knockback!.distance / grakk.stats.weight, 0);
    // The roll ended on the hit, and the guard went with it.
    expect(s.a.roll).toBeNull();
    expect(hasStatus(s.a, "guard")).toBe(false);
    expect(s.a.z).toBeLessThan(-1.5);
  });

  it("Tumble into an enemy with a wall behind them is a slam", () => {
    const s = scene("quill", "grakk");
    place(s.a, 1, 2);
    place(s.b, 5.5, 2);
    s.press(0, "mobility", 5.5, 2);
    const ev = s.run(tumble.windup + tumble.duration + 0.3);
    expect(of(ev, "slam").some((e) => e.unit === s.b.id)).toBe(true);
    expect(statusOf(s.b, "stun")?.total).toBeCloseTo(tumble.onHit.knockback!.slamStun! + barbs.slamStun);
  });

  it("Tumble into his curled-up Hoglet sends it off ahead as a spiked ball, and the roll carries on behind it", () => {
    const s = scene("quill", "grakk", { companions: true });
    const launch = hoglet.command.kind === "post" ? hoglet.command.launch! : null!;
    place(s.a, -6, -8);
    place(s.b, -6, 3);
    const pet = out(companionOf(s.state, s.a)!);
    Object.assign(pet, { x: -6, z: -5.5, mode: "cover", modeTime: 4 });
    s.press(0, "mobility", -6, 0);
    const ev = s.run(tumble.windup + 0.3);
    expect(of(ev, "companionPush")).toHaveLength(1);
    // The ball outruns the roll and reaches Grakk; the roll is still going.
    s.run(0.25);
    expect(s.b.hp).toBe(s.b.maxHp - launch.onHit.damage);
    expect(statusOf(s.b, "quills")?.amount).toBe(1);
    expect(s.a.z).toBeGreaterThan(-8 + tumble.minRange - 0.5);
    s.run(1);
    // It lies again further on, for the cover time it had left.
    expect(pet.mode).toBe("cover");
    expect(pet.z).toBeGreaterThan(0);
  });

  it("Tumble covers its distance when nothing is in the way, and stops at a wall", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, 4);
    place(s.b, 10, 10);
    s.press(0, "mobility", -6, -10);
    s.run(tumble.windup + tumble.duration + 0.1);
    expect(s.a.z).toBeCloseTo(4 - tumble.maxRange, 1);
    expect(s.a.roll).toBeNull();
    // Into the concrete wall beside the middle (its face at x = 7.4).
    place(s.a, 3, 2);
    s.a.cooldowns.mobility = 0;
    s.press(0, "mobility", 12, 2);
    s.run(tumble.windup + tumble.duration + 0.1);
    expect(s.a.x).toBeCloseTo(7.4 - s.a.radius, 1);
  });

  it("Tumble: a stun during the spin ends it, and the cooldown stays paid", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, -1.8);
    s.press(0, "mobility", -6, -1.8);
    s.press(1, "e", -6, -4);
    s.run(0.4);
    expect(hasStatus(s.a, "stun")).toBe(true);
    expect(s.a.roll).toBeNull();
    expect(hasStatus(s.a, "guard")).toBe(false);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(tumble.cooldown - 1);
    // The bash landed on the guard: half of its damage.
    expect(s.a.hp).toBe(s.a.maxHp - 10 * (1 - tumble.guard));
  });

  it("Tumble passes over a hole, and ending on one is a fall", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, 4);
    place(s.b, 10, 10);
    s.state.floor.hp[tileAt(-6, 0)] = 0;
    s.press(0, "mobility", -6, -10);
    s.run(tumble.windup + tumble.duration + 0.1);
    expect(s.a.dead).toBe(false);
    place(s.a, -6, 4);
    s.a.cooldowns.mobility = 0;
    s.state.floor.hp[tileAt(-6, 4 - tumble.maxRange)] = 0;
    s.press(0, "mobility", -6, -10);
    s.run(tumble.windup + tumble.duration + 0.1);
    expect(s.a.dead).toBe(true);
    expect(of(s.events, "fall").some((e) => e.unit === s.a.id)).toBe(true);
  });

  it("Back Drop: a leap that comes down on the quills, throws everyone around away and cracks the floor", () => {
    const s = scene("quill", "grakk");
    // Within the Back Drop's reach of where he aims.
    place(s.a, -6, -drop.maxRange + 0.5);
    place(s.b, -6, 1);
    // He comes down a metre short of Grakk, who is thrown on, away from where he landed.
    s.press(0, "e", -6, 0);
    expect(s.run(TICK_DT * 2).some((e) => e.t === "abilityFire")).toBe(true);
    expect(s.a.leap).not.toBeNull();
    const ev = s.run(drop.duration + 0.4);
    expect(of(ev, "leapLand")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - drop.landing.onHit.damage);
    expect(s.b.z).toBeCloseTo(1 + drop.landing.onHit.knockback!.distance / grakk.stats.weight, 0);
    expect(statusOf(s.b, "quills")?.amount).toBe(1);
    expect(s.state.floor.hp[tileAt(-6, 0)]).toBe(arena.floor.hp - drop.landing.floorDamage);
    // It comes from above: no stance turns it.
    expect(of(ev, "damage").find((e) => e.target === s.b.id)?.reduced ?? 0).toBe(0);
  });

  it("the Hoglet runs to its post and curls up: cover with spikes, a slam into it hurts more", () => {
    const s = scene("quill", "grakk", { companions: true });
    place(s.a, -6, -6);
    place(s.b, 10, 10);
    s.a.energy = rules.energy.commandCost;
    s.press(0, "companion", -6, 2);
    const ev = s.run(1.2);
    const pet = companionOf(s.state, s.a)!;
    expect(of(ev, "companionCover")).toHaveLength(1);
    expect(pet.mode).toBe("cover");
    expect(Math.hypot(pet.x + 6, pet.z - 2)).toBeLessThan(rules.companion.arriveDistance + 0.1);
    // A Long Quill drives Grakk into it.
    place(s.b, -6, 0);
    s.press(0, "secondary", -6, 0);
    const hit = s.run(0.9);
    expect(of(hit, "slam").some((e) => e.unit === s.b.id)).toBe(true);
    expect(s.b.hp).toBe(s.b.maxHp - longQuill.onHit.damage - rules.slam.damage - rules.spikes.slamDamage - barbs.slamDamage);
    expect(wallBehind(s.state, s.a, { x: -6, z: 0 }, 2)).toBe(true);
    // Its time up, it leaves.
    s.run(hoglet.command.kind === "post" ? hoglet.command.coverTime : 0);
    expect(pet.dead).toBe(true);
  });

  it("Quillburst: a ring of sixteen quills after a long wind-up; someone at arm's length takes exactly one and is thrown", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, -2.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -6, -2.5);
    s.run((burst.castTime ?? 0) - 0.1);
    expect(s.state.projectiles).toHaveLength(0);
    const ev = s.run(0.6);
    expect(of(ev, "projectileSpawn")).toHaveLength(burst.fan!.count);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id)).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - burst.onHit.damage);
    expect(s.b.z).toBeCloseTo(-2.5 + burst.onHit.knockback!.distance / grakk.stats.weight, 0);
    expect(s.a.energy).toBeLessThan(rules.energy.max);
  });

  it("Quillburst nails the enemy to the arena wall: the quills that reach it do not open it", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, -14.6);
    place(s.b, 0, -16.2);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, -16.2);
    const ev = s.run((burst.castTime ?? 0) + 0.6);
    expect(of(ev, "slam").some((e) => e.unit === s.b.id)).toBe(true);
    expect(of(ev, "fall")).toHaveLength(0);
    expect(s.b.dead).toBe(false);
    expect(statusOf(s.b, "stun")?.total).toBeCloseTo(burst.onHit.knockback!.slamStun! + barbs.slamStun);
  });

  it("Quillburst with the Hoglet curled up: it fires a ring of its own from where it lies", () => {
    const s = scene("quill", "grakk", { companions: true });
    const echo = burst.companionEcho!;
    place(s.a, -6, -8);
    place(s.b, 4, 4);
    const pet = out(companionOf(s.state, s.a)!);
    Object.assign(pet, { x: 2, z: 4, mode: "cover", modeTime: 4 });
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 4, 4);
    const ev = s.run((burst.castTime ?? 0) + 0.4);
    const spawned = of(ev, "projectileSpawn");
    expect(spawned).toHaveLength(burst.fan!.count + echo.fan.count);
    expect(spawned.filter((e) => e.owner === pet.id)).toHaveLength(echo.fan.count);
    // Grakk, 2 m from the Hoglet and out of Quill's reach, takes one of its quills, credited to Quill.
    expect(s.b.hp).toBe(s.b.maxHp - echo.projectile.onHit.damage);
    expect(of(ev, "damage").find((e) => e.target === s.b.id)?.source).toBe(s.a.id);
  });

  it("a bot bristles, tumbles and posts its Hoglet", () => {
    const used = new Set<string>();
    for (const seed of [3, 4, 5]) {
      const state = createMatch({ seed, mode: "duel", players: [{ champion: "quill", controller: "bot", difficulty: "hard" }, { champion: "grakk", controller: "bot", difficulty: "hard" }] });
      for (let i = 0; i < 60 * 60 && state.phase !== "matchEnd"; i++) {
        for (const e of step(state, [emptyInput(), emptyInput()])) if (e.t === "abilityFire" && e.abilityId.startsWith("quill.")) used.add(e.abilityId);
      }
    }
    for (const a of Object.values(ab)) expect(used, a!.id).toContain(a!.id);
  });
});

describe("bots", () => {
  const ids = ["pyra", "grakk", "cairn", "lune", "gochu", "quill"] as const;
  for (const a of ids) {
    for (const b of ids) {
      it(`${a} vs ${b} finishes a match`, () => {
        const r = runBotMatch({ seed: 3, champions: [a, b], difficulty: "hard" });
        expect(r.winner).not.toBe(-1);
        expect(Math.max(...r.score)).toBe(rules.roundsToWin);
      });
    }
  }
});

describe("fog of war", () => {
  // The concrete wall beside the middle: along z at x = 8, from z = -3 to 3.
  const sideWall = (s: Scene) => s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;

  it("hides an enemy behind concrete, from both sides, until one of them steps out; wood hides nothing", () => {
    const s = scene();
    place(s.a, 4, 0);
    place(s.b, 12, 0);
    s.run(0.1);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
    // A team always sees its own.
    expect(visibleTo(s.state, 0, s.a)).toBe(true);
    place(s.b, 9, 6);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    expect(visibleTo(s.state, 1, s.a)).toBe(true);

    // Across the low wood barrier in front of the spawn.
    const wood = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    place(s.a, wood.x, wood.z + 3);
    place(s.b, wood.x, wood.z - 3);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
  });

  it("opens up when the wall is broken", () => {
    const s = scene();
    place(s.a, 4, 0);
    place(s.b, 12, 0);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    sideWall(s).alive = false;
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
  });

  it("is shared by the team: a companion on the field is a pair of eyes", () => {
    const s = scene("pyra", "grakk", { companions: true });
    place(s.a, 4, 0);
    place(s.b, 12, 0);
    const pet = companionOf(s.state, s.a)!;
    // Away (not summoned): it sees nothing.
    Object.assign(pet, { x: 12, z: 6 });
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    out(pet);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    // The enemy does not see Pyra through the wall, but it does see her companion.
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
    expect(visibleTo(s.state, 1, pet)).toBe(true);
  });

  it("a hit gives away both the one who dealt it and the one who took it, for a moment", () => {
    const s = scene();
    const ring = pyra.abilities.e!;
    if (ring.kind !== "groundAoe") throw new Error("expected a ground blast");
    place(s.a, 4, 0);
    place(s.b, 12, 0);
    // A blast dropped over the wall.
    s.press(0, "e", 12, 0);
    const ev = s.run(ring.castTime! + ring.delay + 0.1);
    expect(of(ev, "damage").some((e) => e.target === s.b.id)).toBe(true);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    expect(visibleTo(s.state, 1, s.a)).toBe(true);
    s.run(rules.vision.revealTime + 0.1);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
  });

  it("a wall raised by Cairn hides what is behind it while it stands", () => {
    const s = scene("cairn", "pyra");
    const wall = cairn.abilities.secondary!;
    if (wall.kind !== "wall") throw new Error("expected a wall");
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 7);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    s.press(0, "secondary", -4.5, 9);
    s.run(wall.castTime! + 0.1);
    expect(s.state.obstacles.some((o) => o.kind === "wall")).toBe(true);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
    s.run(wall.duration + 0.2);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
  });

  it("a team with nobody left standing sees everything", () => {
    const s = scene();
    place(s.a, 4, 0);
    place(s.b, 12, 0);
    s.a.dead = true;
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
  });

  it("a bot does not attack an enemy companion it cannot see either", () => {
    const state = createMatch({
      seed: 4,
      mode: "duel",
      players: [
        { champion: "grakk", controller: "bot", difficulty: "hard" },
        { champion: "pyra", controller: "human" },
      ],
    });
    const still = emptyInput();
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, still]);
    const bot = championOfTeam(state, 0);
    const enemy = championOfTeam(state, 1);
    const pet = out(companionOf(state, enemy)!);
    // The bot against the near face of the wall beside the middle, the companion right behind it, its owner further back.
    Object.assign(bot, { x: 6.5, z: 0 });
    Object.assign(enemy, { x: 12, z: 0 });
    Object.assign(pet, { x: 9.5, z: 0, mode: "sentry", modeTime: 5 });
    expect(visibleTo(state, 0, pet)).toBe(false);
    let blindCasts = 0;
    for (let i = 0; i < Math.round(1.5 / TICK_DT); i++) {
      Object.assign(pet, { x: 9.5, z: 0, dead: false, hp: pet.maxHp, modeTime: 5 });
      const hidden = !visibleTo(state, 0, pet) && !visibleTo(state, 0, enemy);
      const ev = step(state, [null, still]);
      if (hidden) blindCasts += of(ev, "castStart").filter((e) => e.unit === bot.id).length;
    }
    expect(blindCasts).toBe(0);
  });

  it("a bot does not shoot at an enemy it cannot see, and comes round the wall to find it", () => {
    const state = createMatch({
      seed: 4,
      mode: "duel",
      players: [
        { champion: "pyra", controller: "bot", difficulty: "hard" },
        { champion: "grakk", controller: "human" },
      ],
    });
    const still = emptyInput();
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, still]);
    const bot = championOfTeam(state, 0);
    const enemy = championOfTeam(state, 1);
    Object.assign(bot, { x: 4, z: 0 });
    Object.assign(enemy, { x: 12, z: 0 });
    still.aim = { x: 12, z: 5 };
    let blindCasts = 0;
    let found = -1;
    for (let i = 0; i < Math.round(8 / TICK_DT) && found < 0; i++) {
      const hidden = !visibleTo(state, 0, enemy);
      enemy.hp = enemy.maxHp;
      const ev = step(state, [null, still]);
      if (hidden) blindCasts += of(ev, "castStart").filter((e) => e.unit === bot.id).length;
      else found = i * TICK_DT;
    }
    expect(blindCasts).toBe(0);
    expect(found).toBeGreaterThan(0);
  });
});
