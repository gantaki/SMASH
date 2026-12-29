// Scripted scenarios: each gameplay rule gets a small deterministic situation (CLAUDE.md rule 5).
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { arena, boulder, testGround, pyra, grakk, hound, hush, moon, cairn, rules, lune, feint, gochu, kimchiJar, hoglet, owl, quill, training, wisp, dummy, type Ability, type AbilitySlot } from "@smash/content";
import {
  spotlightOpacity, TICK_DT,
  buildObstacles,
  championOfSlot,
  championOfTeam,
  companionOf,
  companionPushOf,
  createMatch,
  createRng,
  currentSlow,
  hasStatus,
  setStatus,
  statusOf,
  statusTime,
  emptyInput,
  floorTiles,
  veiledFrom,
  runBotMatch,
  step,
  tileAt,
  trainingCommand,
  visibleTo,
  type ChampionUnit,
  type MatchMode,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { spawnProjectile } from "./projectiles.ts";
import { wallBehind } from "./bot.ts";
import { applyOnHit, hurt, knock, pull } from "./combat.ts";
import { obstaclePenetration } from "./geometry.ts";
import { stopSuddenDeath } from "./hazards.ts";
import { arenaShape, wallDistance } from "./floor.ts";
import type { Ctx } from "./context.ts";
import { powerReady, applyStatus, statusSpeedFactor } from "./status.ts";
import { isImmaterial } from "./immaterial.ts";
import { lendHarpoon } from "./testHarpoon.ts";
import { flight, drift, gravityWell, grakkCounter, lend, novaRepulse } from "./testKinds.ts";
import { BOT_MATCH_TIMEOUT_MS } from "./testLimits.ts";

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
    testGround: true,
    seed: 7,
    mode: opts.mode ?? "duel",
    players: [
      { champion: champA, controller: opts.controllers?.[0] ?? "human" },
      { champion: champB, controller: opts.mode === "training" && !opts.controllers ? "dummy" : (opts.controllers?.[1] ?? "human") },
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
// What a plain Cleave deals: the tests that take one read it here, not a number of their own.
const CLEAVE_DAMAGE = (grakk.abilities.primary as { onHit: { damage: number } }).onHit.damage;
/** A context for calling sim functions directly; what they emit is collected in `events`. */
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

describe("determinism", () => {
  it("replays a bot match identically from the same seed", () => {
    const a = runBotMatch({ seed: 99, champions: ["pyra", "grakk"] });
    const b = runBotMatch({ seed: 99, champions: ["pyra", "grakk"] });
    expect(a).toEqual(b);
    expect(a.winner).not.toBe(-1);
  }, BOT_MATCH_TIMEOUT_MS);

  it("continues identically from a JSON copy of the state (snapshot / rollback ready)", () => {
    const mk = () =>
      createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "pyra", controller: "bot" }, { champion: "grakk", controller: "bot" }] });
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
    expect(s.a.vx).toBeCloseTo(rules.movement.speed, 3);
    s.inputs[0].move = { x: 0, z: 0 };
    s.run(rules.movement.decelTime + 2 * TICK_DT);
    expect(s.a.vx).toBe(0);
  });

  it("answers a key at once, as Battlerite does: full speed in two ticks, stopped well before a fifth of a second", () => {
    const s = scene();
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 0 };
    s.run(2 * TICK_DT);
    expect(s.a.mvx).toBeCloseTo(rules.movement.speed, 6);
    s.inputs[0].move = { x: 0, z: 0 };
    s.run(0.15);
    expect(s.a.mvx).toBe(0);
  });

  it("moves at the same speed in every direction, diagonals included", () => {
    const s = scene();
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 1 };
    s.run(0.5);
    expect(Math.hypot(s.a.vx, s.a.vz)).toBeCloseTo(rules.movement.speed, 3);
  });

  it("slows down while winding up and cannot move while stunned", () => {
    const s = scene();
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 0 };
    s.press(0, "secondary", 0, -10);
    s.run(0.3);
    expect(s.a.cast?.slot).toBe("secondary");
    expect(s.a.vx).toBeCloseTo(rules.movement.speed * pyra.abilities.secondary!.castMoveMultiplier!, 3);
    setStatus(s.a, "stun", { time: 1 });
    s.run(0.1);
    expect(s.a.vx).toBe(0);
  });
});

describe("cast priority and the input window (ADR 0066)", () => {
  it.each([
    ["pyra", "primary", "secondary"],
    ["pyra", "secondary", "e"],
    ["pyra", "secondary", "ultimate"],
    ["latch", "secondary", "q"],
    ["grakk", "secondary", "mobility"],
    ["grakk", "e", "q"],
  ] as const)("%s can switch from %s to %s on the very next tick", (hero, from, to) => {
    const s = scene(hero);
    s.a.energy = rules.energy.max;
    s.press(0, from, 0, 8);
    s.run(TICK_DT);
    s.press(0, to, 0, 8);
    const ev = s.run(TICK_DT);
    expect(of(ev, "castCancel")).toMatchObject([{ slot: from, reason: "replaced" }]);
    expect([...of(ev, "castStart"), ...of(ev, "abilityFire")].map((e) => e.slot)).toEqual([to]);
    expect(s.a.cooldowns[from]).toBe(0);
    expect(s.a.cancelLock).toBe(0);
    expect(s.a.buffer).toEqual([]);
  });

  it("a held charge can be dropped for a leap even after the minimum wind-up", () => {
    const s = scene("borza");
    s.inputs[0].held = ["secondary"];
    s.press(0, "secondary", 0, 8);
    s.run(0.45);
    expect(s.a.cast?.charge).toBeDefined();
    s.press(0, "mobility", 0, 8);
    const ev = s.run(1);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["mobility"]);
    expect(s.a.cooldowns.secondary).toBe(0);
  });

  it.each(["primary", "secondary", "e"] as const)("even after the lock, %s cannot replace X", (slot) => {
    const s = scene("quill");
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 8);
    s.run(0.4);
    s.press(0, slot, 0, 8);
    const ev = s.run(1.5);
    expect(of(ev, "castCancel")).toHaveLength(0);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["ultimate"]);
  });

  it.each(["q", "mobility"] as const)("X accepts only a new %s at or after its commit time", (slot) => {
    const s = scene("quill");
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 8);
    s.run(rules.ultimateCommit - TICK_DT);
    s.press(0, slot, 0, 8);
    s.run(TICK_DT);
    expect(s.a.cast?.slot).toBe("ultimate");
    expect(s.a.buffer).toEqual([]);
    s.press(0, slot, 0, 8);
    const ev = s.run(TICK_DT);
    expect(of(ev, "castCancel")).toMatchObject([{ slot: "ultimate", reason: "replaced" }]);
    expect(s.a.energy).toBe(rules.energy.max);
    expect(s.a.cooldowns.ultimate).toBe(0);
  });

  it("an early defensive press during a short X waits for release and recovery", () => {
    const s = scene();
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 8);
    s.run(TICK_DT);
    s.press(0, "q", 0, 8);
    const ev = s.run(0.6);
    expect(of(ev, "castCancel")).toHaveLength(0);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["ultimate", "q"]);
  });

  it("leaving a paid channel spends the energy and ends the channel exactly once", () => {
    const s = scene("grakk");
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 8);
    s.run(rules.ultimateCommit - TICK_DT);
    s.press(0, "mobility", 0, 8);
    s.run(TICK_DT);
    expect(s.a.channel?.slot).toBe("ultimate");
    s.press(0, "mobility", 0, 8);
    const ev = s.run(0.3);
    expect(of(ev, "channelEnd")).toEqual([{ t: "channelEnd", unit: s.a.id }]);
    expect(s.a.leap?.slot).toBe("mobility");
    expect(s.a.energy).toBe(0);
  });

  it("a volley can lose only its remaining shots after the lock", () => {
    const s = scene("tally");
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 8);
    s.run(0.5);
    expect(s.a.burst?.left).toBe(3);
    s.press(0, "mobility", 0, 8);
    s.run(0.3);
    expect(of(s.events, "burstShot")).toHaveLength(1);
    s.press(0, "mobility", 0, 8);
    const ev = s.run(1.2);
    expect(of(ev, "burstShot")).toHaveLength(0);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["mobility"]);
    expect(s.a.energy).toBe(0);
  });

  it("a failed defense cannot cost the shot, including a denied EX and a Jinx fizzle", () => {
    const s = scene();
    s.press(0, "secondary", 0, 8);
    s.run(TICK_DT);
    s.inputs[0].ex = ["mobility"];
    s.press(0, "mobility", 0, 8);
    expect(of(s.run(TICK_DT), "pressDenied")[0]?.reason).toBe("energy");
    s.a.cooldowns.q = 1;
    s.press(0, "q", 0, 8);
    expect(of(s.run(TICK_DT), "pressDenied")[0]?.reason).toBe("cooldown");
    s.inputs[0].ex = [];
    setStatus(s.a, "jinx", { time: 2 });
    s.press(0, "mobility", 0, 8);
    expect(of(s.run(TICK_DT), "fizzle")).toHaveLength(1);
    expect(of(s.run(1), "abilityFire").map((e) => e.slot)).toEqual(["secondary"]);
    expect(of(s.events, "castCancel")).toHaveLength(0);
  });

  it("an affordable EX replaces a lower tier and only pays at release", () => {
    const s = scene();
    s.a.energy = rules.energy.exCost;
    s.press(0, "secondary", 0, 8);
    s.run(TICK_DT);
    s.inputs[0].ex = ["mobility"];
    s.press(0, "mobility", 0, 8);
    s.run(TICK_DT);
    expect(s.a.energy).toBe(rules.energy.exCost);
    expect(of(s.run(0.4), "abilityFire")).toMatchObject([{ abilityId: "pyra.blink.ex" }]);
    expect(s.a.energy).toBe(0);
  });

  it("a companion command leaves the next queued action in place without refreshing it", () => {
    const s = scene("pyra", "grakk", { companions: true });
    s.a.energy = rules.energy.max;
    s.press(0, "secondary", 0, 8);
    s.run(0.6);
    s.press(0, "primary", 0, 8);
    s.run(TICK_DT);
    const deadline = s.a.buffer[0]!.until;
    s.press(0, "companion", 0, 8);
    expect(of(s.run(TICK_DT), "abilityFire")).toMatchObject([{ slot: "companion" }]);
    expect(s.a.buffer).toMatchObject([{ slot: "primary", until: deadline }]);
    expect(of(s.run(1), "abilityFire").map((e) => e.slot)).toEqual(["secondary", "primary"]);
  });

  it("equal tiers preserve the current cast and queue only one follow-up", () => {
    const s = scene();
    s.press(0, "mobility", 0, 8);
    s.run(TICK_DT);
    s.inputs[0].press = ["primary", "secondary", "q"];
    const ev = s.run(TICK_DT);
    expect(of(ev, "castCancel")).toHaveLength(0);
    expect(s.a.buffer).toMatchObject([{ slot: "q" }]);
    expect(of(s.run(1.5), "abilityFire").map((e) => e.slot)).toEqual(["mobility", "q"]);
  });

  it("a targetless Effigy cannot replace a shot", () => {
    const s = scene("wick");
    place(s.a, -8, 4);
    place(s.b, 8, 4);
    s.a.energy = rules.energy.max;
    s.press(0, "secondary", 8, 4);
    s.run(TICK_DT);
    s.press(0, "ultimate", -8, 4);
    const ev = s.run(1);
    expect(of(ev, "pressDenied")).toMatchObject([{ slot: "ultimate", reason: "blocked" }]);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["secondary"]);
  });

  it("a fresh higher tier clears a queued click and C still cancels independently", () => {
    const s = scene();
    s.press(0, "secondary", 0, 8);
    s.run(0.6);
    s.press(0, "primary", 0, 8);
    s.run(TICK_DT);
    expect(s.a.buffer).toMatchObject([{ slot: "primary" }]);
    s.press(0, "mobility", 0, 8);
    s.run(TICK_DT);
    expect(s.a.buffer).toHaveLength(0);
    s.inputs[0].cancel = true;
    expect(of(s.run(TICK_DT), "castCancel")).toMatchObject([{ slot: "mobility", reason: "cancelled" }]);
    s.inputs[0].cancel = false;
    expect(s.a.cancelLock).toBeGreaterThan(0);
    expect(of(s.run(1), "abilityFire")).toHaveLength(0);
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

  it.each([0, TICK_DT])("queues LMB at the wind-up boundary but drops an earlier tap (extra %s s)", (extra) => {
    const s = scene();
    const heavy = pyra.abilities.secondary!;
    s.press(0, "secondary", 0, 10);
    s.run(heavy.castTime! - rules.pressGrace - extra);
    s.press(0, "primary", 0, 10);
    const ev = s.run(1.3);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(extra ? ["secondary"] : ["secondary", "primary"]);
    expect(of(ev, "pressDenied")).toHaveLength(0);
    expect(of(ev, "castCancel")).toHaveLength(0);
  });

  it("chooses one cast per tick by priority and allows an independent companion command", () => {
    const s = scene("lune", "grakk", { companions: true });
    place(s.a, 0, -4);
    place(s.b, 10, 10);
    s.a.energy = rules.energy.max;
    s.inputs[0].aim = { x: 0, z: 6 };
    s.inputs[0].press = ["primary", "companion", "secondary"];
    const first = s.run(TICK_DT);
    // The command does not wait for the wind-up: it goes in the same tick.
    expect(of(first, "castStart").map((e) => e.slot)).toEqual(["secondary"]);
    expect(of(first, "abilityFire").map((e) => e.slot)).toEqual(["companion"]);
    expect(of(first, "castCancel")).toHaveLength(0);
    expect(of(s.run(2), "abilityFire").map((e) => e.slot)).toEqual(["secondary"]);
  });

  it("a refused press of one tick does not hold back the next one", () => {
    const s = scene("lune", "grakk");
    place(s.a, 0, -4);
    place(s.b, 10, 10);
    // More cooldown than the grace (rules.pressGrace): refused at once.
    s.a.cooldowns.secondary = rules.pressGrace + TICK_DT;
    s.inputs[0].aim = { x: 0, z: 6 };
    s.inputs[0].press = ["secondary", "primary"];
    const ev = s.run(TICK_DT);
    expect(of(ev, "castStart").map((e) => e.slot)).toEqual(["primary"]);
    expect(of(ev, "pressDenied").map((e) => e.slot)).toEqual(["secondary"]);
    // Dropped, not kept: ready again during the volley, it still does not go.
    expect(of(s.run(2), "abilityFire").map((e) => e.slot)).toEqual(["primary"]);
  });

  it("after an ability fires, no other starts for a moment (rules.afterCast); walking is free, and a press waits it out", () => {
    const s = scene("pyra", "grakk");
    place(s.a, 0, 4);
    place(s.b, 10, -10);
    const fireball = pyra.abilities.secondary!;
    const blink = pyra.abilities.mobility!;
    expect(fireball.recovery).toBeUndefined();
    s.press(0, "secondary", 0, 10);
    s.run(fireball.castTime! + TICK_DT);
    expect(s.a.recovery).toBeGreaterThan(rules.afterCast.other - 2 * TICK_DT);
    // Walking meanwhile is as fast as ever.
    s.inputs[0].move = { x: 1, z: 0 };
    s.press(0, "mobility", 5, 10);
    const first = s.run(rules.afterCast.other / 2);
    expect(of(first, "castStart")).toHaveLength(0);
    expect(of(first, "pressDenied")).toHaveLength(0);
    expect(Math.hypot(s.a.vx, s.a.vz)).toBeCloseTo(rules.movement.speed, 1);
    s.inputs[0].move = { x: 0, z: 0 };
    const rest = s.run(rules.afterCast.other / 2 + blink.castTime! + 0.1);
    expect(of(rest, "castStart").map((e) => e.slot)).toEqual(["mobility"]);
  });

  it("the moment after a basic attack is shorter than its cooldown: it does not slow the attack down", () => {
    const s = scene("pyra", "grakk");
    place(s.a, 0, 4);
    place(s.b, 10, -10);
    const bolt = pyra.abilities.primary!;
    s.inputs[0].aim = { x: 0, z: 10 };
    s.inputs[0].holdPrimary = true;
    const ev = s.run((bolt.castTime! + bolt.cooldown) * 4 + TICK_DT * 4);
    expect(of(ev, "abilityFire").filter((e) => e.slot === "primary")).toHaveLength(4);
    expect(rules.afterCast.basicRanged).toBeLessThanOrEqual(bolt.cooldown);
  });

  it("drops a press one tick outside the cooldown window and reports the time left", () => {
    const s = scene();
    const wait = rules.pressGrace + TICK_DT;
    s.a.cooldowns.mobility = wait;
    const before = { x: s.a.x, z: s.a.z };
    s.press(0, "mobility", 5, 10);
    const ev = s.run(TICK_DT);
    const denied = of(ev, "pressDenied");
    expect(denied).toHaveLength(1);
    expect(denied[0]).toMatchObject({ unit: s.a.id, slot: "mobility", reason: "cooldown" });
    expect(denied[0]!.time).toBeCloseTo(wait, 3);
    s.run(wait + pyra.abilities.mobility!.castTime! + 0.1);
    expect(Math.hypot(s.a.x - before.x, s.a.z - before.z)).toBeLessThan(0.01);
  });

  it("a queued button coming off cooldown cannot interrupt retroactively", () => {
    const s = scene();
    place(s.a, 0, 4);
    const fireball = pyra.abilities.secondary!;
    s.press(0, "secondary", 0, 10);
    s.run(fireball.castTime! - 0.2);
    expect(s.a.cast?.slot).toBe("secondary");
    s.a.cooldowns.mobility = 0.15;
    s.press(0, "mobility", 5, 10);
    const ev = s.run(fireball.castTime! + (fireball.recovery ?? rules.afterCast.other) + pyra.abilities.mobility!.castTime! + 0.2);
    expect(of(ev, "pressDenied")).toHaveLength(0);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["secondary", "mobility"]);
  });

  it("a button pressed again during its own wind-up is dropped without a word, not refused for the cooldown it is about to start", () => {
    const s = scene();
    place(s.a, 0, 4);
    s.press(0, "secondary", 0, 10);
    s.run(TICK_DT);
    expect(s.a.cast?.slot).toBe("secondary");
    s.press(0, "secondary", 0, 10);
    const ev = s.run(pyra.abilities.secondary!.castTime! + 0.3);
    expect(of(ev, "abilityFire").filter((e) => e.slot === "secondary")).toHaveLength(1);
    expect(of(ev, "pressDenied")).toHaveLength(0);
  });

  it("a click of LMB on cooldown is not refused: the hold it starts fires it once it can", () => {
    const s = scene();
    place(s.a, 0, 4);
    s.a.cooldowns.primary = 0.1;
    s.inputs[0].holdPrimary = true;
    s.press(0, "primary", 0, 10);
    const ev = s.run(0.2 + (pyra.abilities.primary!.castTime ?? 0));
    s.inputs[0].holdPrimary = false;
    expect(of(ev, "pressDenied")).toHaveLength(0);
    expect(of(ev, "castStart").some((e) => e.slot === "primary")).toBe(true);
  });

  it("a press made early in the countdown cannot open the fight", () => {
    const state = createMatch({ testGround: true, seed: 7, mode: "duel", players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }] });
    step(state, [{ ...emptyInput(), press: ["mobility"] }, emptyInput()]);
    expect(championOfSlot(state, 0).buffer).toHaveLength(0);
    while (state.phase === "countdown") step(state, [emptyInput(), emptyInput()]);
    expect(championOfSlot(state, 0).cast).toBeNull();
  });

  it("a press in the countdown goes on the first tick of the fight", () => {
    const state = createMatch({ testGround: true, seed: 7, mode: "duel", players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }] });
    while (state.phaseTime > TICK_DT * 3 || state.phase !== "countdown") step(state, [emptyInput(), emptyInput()]);
    const press = { ...emptyInput(), press: ["mobility" as const], aim: { x: 0, z: 0 } };
    const events = [...step(state, [press, emptyInput()])];
    for (let i = 0; i < 10; i++) events.push(...step(state, [emptyInput(), emptyInput()]));
    expect(state.phase).toBe("fight");
    expect(of(events, "castStart").some((e) => e.slot === "mobility")).toBe(true);
    expect(of(events, "pressDenied")).toHaveLength(0);
  });

  it("keeps a press that meets the last few ticks of a cooldown (rules.pressGrace) and fires it when the button is ready", () => {
    const s = scene();
    s.a.cooldowns.mobility = rules.pressGrace;
    const before = { x: s.a.x, z: s.a.z };
    s.press(0, "mobility", 5, 10);
    const ev = s.run(rules.pressGrace + pyra.abilities.mobility!.castTime! + 2 * TICK_DT);
    expect(of(ev, "pressDenied")).toHaveLength(0);
    expect(Math.hypot(s.a.x - before.x, s.a.z - before.z)).toBeGreaterThan(3);
    expect(rules.pressGrace).toBe(0.25);
  });

  it("says why a press is refused: a short bar, a stun", () => {
    const s = scene();
    s.a.energy = 0;
    s.press(0, "ultimate", 0, 0);
    expect(of(s.run(TICK_DT), "pressDenied")[0]).toMatchObject({ slot: "ultimate", reason: "energy", time: 0 });
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.4 }, { source: s.b });
    s.press(0, "secondary", s.b.x, s.b.z);
    expect(of(s.run(TICK_DT), "pressDenied")[0]).toMatchObject({ slot: "secondary", reason: "blocked" });
    // Dropped, not waiting for the stun to end.
    expect(of(s.run(0.6), "castStart").some((e) => e.unit === s.a.id)).toBe(false);
  });
});

describe("a shot at the arena wall", () => {
  it("ends where it meets the wall, not where its last step took it past", () => {
    const s = scene("pyra", "grakk");
    s.state.obstacles = [];
    place(s.a, 0, 10);
    place(s.b, 10, -10);
    s.press(0, "primary", 0, 30);
    const ev = s.run(2);
    const end = of(ev, "projectileEnd").find((e) => e.reason === "blocked");
    expect(end).toBeDefined();
    expect(wallDistance(arenaShape(s.state), end!.x, end!.z).distance).toBeCloseTo(rules.projectile.wallMargin, 6);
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

  it("cuts a volley short, but keeps the moment after its first shot: no other ability in the same instant", () => {
    const s = scene("lune", "grakk");
    place(s.a, 0, 4);
    place(s.b, 10, -10);
    const shard = lune.abilities.primary!;
    s.press(0, "primary", 0, 10);
    s.run(shard.castTime! + TICK_DT);
    expect(s.a.burst).not.toBeNull();
    s.inputs[0].cancel = true;
    s.press(0, "mobility", 5, 10);
    const ev = s.run(TICK_DT);
    s.inputs[0].cancel = false;
    expect(s.a.burst).toBeNull();
    expect(of(ev, "castStart")).toHaveLength(0);
    expect(s.a.recovery).toBeGreaterThan(0);
    expect(s.a.recovery).toBeLessThanOrEqual(rules.afterCast.basicRanged);
    // Kept, it goes once the moment is over.
    const rest = s.run(rules.afterCast.basicRanged + (lune.abilities.mobility!.castTime ?? 0) + 0.1);
    expect([...of(rest, "castStart"), ...of(rest, "abilityFire")].map((e) => e.slot)).toContain("mobility");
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
    expect(s.b.cast?.slot).toBe("secondary");
    const ctx = ctxOf(s.state);
    applyStatus(ctx, s.b, { id: "stun", duration: 0.5 }, { source: s.a });
    expect(of(ctx.events, "castCancel").map((e) => e.reason)).toEqual(["interrupted"]);
    expect(s.b.cast).toBeNull();
  });

  it("goes on with a wind-up under a weak shove and lets it off once the shove is over", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 5, 10);
    place(s.b, 5, 8);
    s.press(1, "secondary", 5, 10);
    s.run(0.1);
    expect(s.b.cast?.slot).toBe("secondary");
    // Its wind-up runs out in the middle of the shove: it waits for the shove to end.
    s.b.cast!.time = 0.05;
    const ctx = ctxOf(s.state);
    knock(ctx, s.b, -1, 0, rules.impact.minShove - 0.5, 0.3, s.a);
    expect(s.b.forced?.weak).toBe(true);
    expect(of(ctx.events, "castCancel")).toHaveLength(0);
    const during = s.run(0.15);
    expect(s.b.cast?.slot).toBe("secondary");
    expect(of(during, "abilityFire").filter((e) => e.unit === s.b.id)).toHaveLength(0);
    const after = s.run(0.3);
    expect(s.b.forced).toBeNull();
    expect(of(after, "castCancel")).toHaveLength(0);
    expect(of(after, "abilityFire").filter((e) => e.unit === s.b.id).map((e) => e.slot)).toEqual(["secondary"]);
  });

  it("is interrupted by a strong shove", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 5, 10);
    place(s.b, 5, 8);
    s.press(1, "secondary", 5, 10);
    s.run(0.1);
    const ctx = ctxOf(s.state);
    knock(ctx, s.b, -1, 0, rules.impact.minShove, 0.3, s.a);
    expect(of(ctx.events, "castCancel").map((e) => e.reason)).toEqual(["interrupted"]);
    expect(s.b.cast).toBeNull();
  });

  it("keeps a volley going under a weak shove; a strong one cuts it short", () => {
    const s = scene("lune", "grakk");
    place(s.a, 0, 4);
    place(s.b, 10, -10);
    const shard = lune.abilities.primary!;
    if (shard.kind !== "projectile" || !shard.burst) throw new Error("unexpected Moonshard");
    s.press(0, "primary", 0, 10);
    s.run(shard.castTime! + TICK_DT);
    const left = s.a.burst!.left;
    knock(ctxOf(s.state), s.a, 1, 0, rules.impact.minShove - 0.5, 0.3, s.b);
    s.run(shard.burst.interval + TICK_DT);
    expect(s.a.burst?.left).toBeLessThan(left);
    knock(ctxOf(s.state), s.a, 1, 0, rules.impact.minShove, 0.3, s.b);
    s.run(TICK_DT);
    expect(s.a.burst).toBeNull();
  });

  describe("a channel under forced movement", () => {
    const vigil = hush.abilities.ultimate!;
    if (vigil.kind !== "channel" || vigil.unstoppable) throw new Error("unexpected Vigil: these tests need a channel that can be stopped");
    const channelling = () => {
      const s = scene("hush", "grakk");
      place(s.a, 0, 0);
      place(s.b, 0, 3);
      s.a.energy = 100;
      s.press(0, "ultimate", 0, 3);
      s.run((vigil.castTime ?? 0) + 0.2);
      expect(s.a.channel?.slot).toBe("ultimate");
      return s;
    };

    it("is ended by a strong shove, with no finale", () => {
      const s = channelling();
      const ctx = ctxOf(s.state);
      knock(ctx, s.a, -1, 0, rules.impact.minShove, 0.3, s.b);
      expect(s.a.channel).toBeNull();
      expect(of(ctx.events, "channelEnd").map((e) => e.unit)).toEqual([s.a.id]);
      s.run(vigil.duration);
      expect(hasStatus(s.b, "sleep")).toBe(false);
    });

    it("goes on under a weak shove", () => {
      const s = channelling();
      const ctx = ctxOf(s.state);
      knock(ctx, s.a, -1, 0, rules.impact.minShove - 0.5, 0.3, s.b);
      expect(of(ctx.events, "channelEnd")).toHaveLength(0);
      s.run(0.4);
      expect(s.a.channel?.slot).toBe("ultimate");
    });

    it("is ended by a pull", () => {
      const s = channelling();
      const ctx = ctxOf(s.state);
      pull(ctx, s.a, s.b.x, s.b.z, 1, 0.3, s.b.id);
      expect(s.a.channel).toBeNull();
      expect(of(ctx.events, "channelEnd").map((e) => e.unit)).toEqual([s.a.id]);
    });

    it("is not moved or ended when it cannot be stopped (Whirlwind)", () => {
      const s = scene("grakk", "pyra");
      place(s.a, 0, 0);
      s.a.energy = 100;
      s.press(0, "ultimate", 0, 0);
      s.run(0.3);
      expect(s.a.channel).not.toBeNull();
      const ctx = ctxOf(s.state);
      knock(ctx, s.a, -1, 0, rules.impact.minShove + 1, 0.3, s.b);
      expect(s.a.forced).toBeNull();
      expect(s.a.channel).not.toBeNull();
    });
  });
});

describe("slows", () => {
  it("a fading snare starts at full strength and wears off linearly", () => {
    const s = scene("grakk", "pyra");
    // The Axe Throw's (a basic attack carries no slow of its own).
    const axe = grakk.abilities.secondary!;
    const snare = axe.kind === "projectile" ? axe.onHit.status?.find((st) => st.id === "slow") : undefined;
    if (!snare || axe.kind !== "projectile") throw new Error("expected a shot with a slow");
    const { amount = 0, duration } = snare;
    place(s.a, 0, 15);
    place(s.b, 0, 13);
    s.press(0, "secondary", 0, 0);
    // Wound up, and flown until it reaches her (1.5 m from his edge to hers).
    for (let t = 0; t < axe.castTime! + 1 && !statusOf(s.b, "slow"); t += TICK_DT) s.run(TICK_DT);
    expect(statusOf(s.b, "slow")?.fading).toBe(true);
    expect(currentSlow(s.b)).toBeCloseTo(amount, 1);
    s.run(duration / 2);
    expect(currentSlow(s.b)).toBeCloseTo(amount / 2, 1);
    s.inputs[1].move = { x: 1, z: 0 };
    s.run(duration / 2 + 0.2);
    expect(currentSlow(s.b)).toBe(0);
    expect(s.b.vx).toBeCloseTo(rules.movement.speed, 3);
  });

  it("a lighter snare does not replace a heavier slow", () => {
    const s = scene("grakk", "pyra");
    place(s.a, 5, 14);
    place(s.b, 5, 12);
    const axe = grakk.abilities.secondary!;
    if (axe.kind !== "projectile") throw new Error("expected a projectile");
    const axeSlow = axe.onHit.status!.find((st) => st.id === "slow")!.amount!;
    // Heavier than the Axe Throw's slow.
    const heavier = Math.min(0.95, axeSlow + 0.1);
    setStatus(s.b, "slow", { time: 1.5, amount: heavier });
    s.press(0, "secondary", 5, 0);
    s.run((axe.castTime ?? 0) + 2 / axe.speed + 0.05);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
    expect(statusOf(s.b, "slow")?.fading).toBe(false);
    expect(currentSlow(s.b)).toBe(heavier);
  });
});

describe("projectiles", () => {
  it("fly at the ability's speed and hit for its damage", () => {
    const s = scene();
    // Clear of the crate at x = 4 (its edge at 4.75) by more than the bolt's hitbox.
    place(s.a, 5.3, 6);
    place(s.b, 5.3, -4);
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("expected projectile");
    s.press(0, "primary", 5.3, -4);
    const ev = s.run(bolt.castTime! + 10 / bolt.speed + 0.1);
    const hit = of(ev, "damage").filter((e) => e.target === s.b.id);
    expect(hit).toHaveLength(1);
    expect(hit[0]!.amount).toBe(bolt.onHit.damage);
    expect(s.a.energy).toBeCloseTo(rules.energy.start + bolt.onHit.damage * rules.energy.perDamage);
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

  it("are stopped by a wood barrier until they have shot it down", () => {
    const s = scene();
    place(s.a, 0, 10.5);
    place(s.b, 0, 3);
    const wall = s.state.obstacles.find((o) => o.kind === "wood" && o.z > 0)!;
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 0, z: 3 };
    s.run(1.2);
    // It is cover while it stands, and every bolt takes its damage off it.
    expect(wall.alive).toBe(true);
    expect(wall.hp).toBeLessThan(wall.maxHp);
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("Pyra's basic attack is a projectile");
    expect((wall.maxHp - wall.hp) % bolt.onHit.damage).toBe(0);
    expect(s.b.hp).toBe(s.b.maxHp);
    const ev = s.run(5);
    expect(of(ev, "obstacleBreak").map((e) => e.id)).toEqual([wall.id]);
    expect(wall.alive).toBe(false);
    // With the barrier gone the bolts reach who stood behind it.
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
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

describe("energy and shoves", () => {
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

  it("a round starts with an empty bar: the companion cannot be summoned until energy is earned", () => {
    expect(rules.energy.start).toBe(0);
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }] });
    const me = championOfTeam(state, 0);
    expect(me.energy).toBe(0);
    const input = emptyInput();
    input.aim = { x: 0, z: 4 };
    // Through the countdown (nothing is gained while it runs), then the command on the first tick of the fight: refused.
    while (state.phase === "countdown") step(state, [input, emptyInput()]);
    expect(me.energy).toBe(0);
    input.press = ["companion"];
    expect(of(step(state, [input, emptyInput()]), "companionSummon")).toHaveLength(0);
    // The next round starts empty again, whatever was left.
    me.energy = 80;
    const foe = championOfTeam(state, 1);
    foe.hp = 1;
    foe.x = me.x;
    foe.z = me.z - 3;
    input.press = ["primary"];
    input.aim = { x: foe.x, z: foe.z };
    for (let i = 0; i < Math.round((2 + rules.roundEndDelay) / TICK_DT) && state.round === 1; i++) {
      step(state, [input, emptyInput()]);
      input.press = [];
    }
    expect(state.round).toBe(2);
    expect(me.energy).toBe(0);
  });

  it("the same shove moves every champion the distance on the ability: there is no weight", () => {
    // Jana's Pincer: a plain shove shot.
    const pincer = feint.abilities.secondary!;
    if (pincer.kind !== "projectile" || !pincer.onHit.knockback) throw new Error("expected a shove shot");
    const distance = pincer.onHit.knockback.distance;
    // Out in the open: nothing to slam into.
    const shove = (target: "pyra" | "grakk" | "cairn") => {
      const s = scene("feint", target);
      place(s.a, 5, 7);
      place(s.b, 5, 10);
      s.press(0, "secondary", 5, 10);
      const ev = s.run(1);
      expect(of(ev, "slam")).toHaveLength(0);
      return s.b.z - 10;
    };
    for (const target of ["pyra", "grakk", "cairn"] as const) expect(Math.abs(shove(target) - distance), target).toBeLessThan(0.15);
  });
});

describe("damage events", () => {
  it("say where a projectile hit came from: a point behind it on its path", () => {
    const s = scene();
    place(s.a, 5.3, 6);
    place(s.b, 5.3, -4);
    s.press(0, "primary", 5.3, -4);
    const hit = of(s.run(1.2), "damage").find((e) => e.target === s.b.id)!;
    expect(hit.source).toBe(s.a.id);
    expect(hit.fromX).toBeCloseTo(5.3);
    // The bolt flew toward -z, so its origin is on the +z side of the target.
    expect(hit.fromZ!).toBeGreaterThan(hit.z);
  });

  it("report a companion's bite from the companion, while its owner gets the credit", () => {
    const s = scene("borza", "pyra", { companions: true });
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
    expect(s.b.hp).toBe(s.b.maxHp - CLEAVE_DAMAGE);
    s.run(0.5);
    s.press(0, "primary", 0, 20);
    s.inputs[0].aim = { x: 0, z: 20 };
    s.run(0.5);
    expect(s.b.hp).toBe(s.b.maxHp - CLEAVE_DAMAGE);
  });

  it("a shove into the arena wall is a slam: a stun and extra damage, the stun right after the slam", () => {
    const pincer = feint.abilities.secondary!;
    if (pincer.kind !== "projectile") throw new Error("expected a projectile");
    const s = scene("feint", "pyra");
    const edge = arena.radius - arena.wallMargin;
    place(s.a, 0, edge - 4);
    place(s.b, 0, edge - 0.5);
    s.press(0, "secondary", 0, edge);
    const ev = s.run(0.8);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - pincer.onHit.damage - rules.slam.damage);
    // The slam comes right before the stun it causes: the client keys the wall-stun sound on that order.
    const at = ev.findIndex((e) => e.t === "slam");
    expect(ev[at + 1]).toMatchObject({ t: "status", unit: s.b.id, status: "stun", duration: rules.slam.stun });
  });

  it("a slam is the rule's, whoever causes it: Krom's Ram too", () => {
    const ram = cairn.abilities.mobility!;
    if (ram.kind !== "dash") throw new Error("expected a charge");
    const s = scene("cairn", "pyra");
    const edge = arena.radius - arena.wallMargin;
    place(s.a, 0, edge - 4);
    place(s.b, 0, edge - 2);
    s.press(0, "mobility", 0, edge);
    const ev = s.run(1);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - ram.onHit.damage - rules.slam.damage);
    expect(of(ev, "status").find((e) => e.unit === s.b.id && e.status === "stun")?.duration).toBe(rules.slam.stun);
  });

  it("Counter (shelved) negates the hit and stuns the attacker, and empowers nothing", () => {
    onTestFinished(lend("grakk", "q", grakkCounter));
    const s = scene("grakk", "pyra");
    place(s.a, 5, 10);
    place(s.b, 5, 4);
    s.press(0, "q", 5, 4);
    s.press(1, "primary", 5, 10);
    const ev = s.run(0.9);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(0);
    expect(statusTime(s.a, "empowered")).toBe(0);
  });

  it("Meteor explodes after its delay and stuns", () => {
    const s = scene();
    place(s.a, 0, 8);
    place(s.b, 0, 0.5);
    const meteor = pyra.abilities.ultimate!;
    if (meteor.kind !== "groundAoe") throw new Error("expected groundAoe");
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0.5);
    s.run(meteor.castTime! + meteor.delay - 0.1);
    expect(s.b.hp).toBe(s.b.maxHp);
    s.run(0.2);
    expect(s.b.hp).toBe(s.b.maxHp - meteor.onHit.damage);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(0);
    expect(s.a.energy).toBeLessThan(rules.energy.max);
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
  it("ends the round when a champion dies and the match at the wins it takes (rules.roundsToWin)", () => {
    const s = scene();
    expect(rules.roundsToWin).toBe(3);
    for (let round = 1; round <= rules.roundsToWin; round++) {
      expect(s.state.phase).toBe("fight");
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

  it("closes the zone completely; the void follows it at its gap and stops with it", () => {
    const s = scene();
    // At the very centre: once the zone has closed, even that is not safe.
    place(s.a, 0, 0);
    place(s.b, -1, 0);
    s.state.roundTime = cfg.startAt;
    s.run(0.1);
    expect(s.state.suddenDeath.voidRadius).toBeCloseTo(s.state.suddenDeath.zoneRadius + cfg.void.gap, 6);
    // Long enough for any arena's reach to close.
    s.state.suddenDeath.startedAt -= 1000;
    s.run(0.1);
    expect(s.state.suddenDeath.zoneRadius).toBe(0);
    expect(s.state.suddenDeath.voidRadius).toBe(cfg.void.gap);
    // Nowhere is safe now: even the centre takes the zone's damage, not the void's.
    const hp = s.a.hp;
    s.run(cfg.zone.tickInterval * 2 + 0.05);
    const hits = of(s.events, "damage").filter((e) => e.target === s.a.id && e.source === -1);
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits.every((e) => e.amount === cfg.zone.damage)).toBe(true);
    expect(s.a.hp).toBeLessThan(hp);
  });

  it("deals the void's damage a tick beyond its edge", () => {
    const s = scene();
    place(s.b, 0, 0);
    s.state.roundTime = cfg.startAt;
    s.run(0.05);
    s.state.suddenDeath.startedAt -= 1000;
    s.run(0.05);
    place(s.a, cfg.void.gap + 1.5, 0);
    s.a.zoneTick = 0;
    const ev = s.run(cfg.zone.tickInterval * 2 + 0.1);
    const hits = of(ev, "damage").filter((e) => e.target === s.a.id && e.source === -1);
    expect(hits).toHaveLength(3);
    expect(hits.every((e) => e.amount === cfg.void.damage)).toBe(true);
  });

  it("puts out what the void has passed all of, without breaking it, and gives it back next round", () => {
    const s = scene();
    place(s.a, 0, 0);
    place(s.b, 0.5, 0);
    const far = s.state.obstacles.filter((o) => o.alive);
    expect(far.length).toBeGreaterThan(0);
    s.state.roundTime = cfg.startAt;
    s.run(0.05);
    // The void at the centre's gap: every obstacle further out than that is gone, the rest stands.
    s.state.suddenDeath.startedAt -= 1000;
    const ev = s.run(0.05);
    const reach = (o: (typeof far)[number]) => (o.shape === "circle" ? o.radius : Math.hypot(o.halfWidth, o.halfDepth));
    const gone = far.filter((o) => Math.hypot(o.x, o.z) - reach(o) > cfg.void.gap);
    expect(gone.length).toBeGreaterThan(0);
    for (const o of gone) expect(o.alive, o.kind).toBe(false);
    expect(of(ev, "obstacleVoid").map((e) => e.id).sort()).toEqual(
      far.filter((o) => !o.alive).map((o) => o.id).sort(),
    );
    // Put out, not broken: no debris, its health untouched, and nothing blocks where it stood.
    expect(of(ev, "obstacleBreak")).toHaveLength(0);
    const o = gone[0]!;
    expect(o.hp).toBe(o.maxHp);
    expect(obstaclePenetration(o, o.x, o.z, 0.5)).toBeNull();
    // Turning sudden death off (the training range's switch) brings it back, as a new round does.
    stopSuddenDeath(s.state);
    for (const q of far) expect(q.alive, q.kind).toBe(true);
  });

  it("is the zone alone: no rifts open on an arena that has none", () => {
    const s = scene();
    place(s.a, 0, 2);
    place(s.b, 0, -2);
    s.state.roundTime = cfg.startAt;
    const ev = s.run(12);
    expect(s.state.suddenDeath.active).toBe(true);
    expect(s.state.rifts).toHaveLength(0);
    expect(of(ev, "riftWarn")).toHaveLength(0);
    // Inside the zone nothing hurts.
    expect(s.a.hp).toBe(s.a.maxHp);
  });
});

describe("rifts", () => {
  const cfg = rules.rifts;
  /** A rift laid under champion A, about to warn. */
  const withRift = () => {
    const s = scene();
    place(s.a, 0, 3);
    place(s.b, 0, -3);
    s.state.rifts.push({ id: 900, points: [{ x: -3, z: 3 }, { x: 3, z: 3 }], phase: "dormant", time: 0.1, total: 0.1 });
    return { s, rift: s.state.rifts[0]! };
  };

  it("runs its cycle for the whole round: dormant, a warning, an eruption, dormant again", () => {
    const { s, rift } = withRift();
    const ev = s.run(0.2);
    expect(of(ev, "riftWarn")).toHaveLength(1);
    expect(rift.phase).toBe("warn");
    s.run(cfg.cycle.warn);
    expect(rift.phase).toBe("erupt");
    s.run(cfg.cycle.erupt);
    expect(rift.phase).toBe("dormant");
    // Keep both alive, and it comes round again and again.
    const later: SimEvent[] = [];
    for (let i = 0; i < 3; i++) {
      s.a.hp = s.a.maxHp;
      later.push(...s.run(cfg.cycle.dormant + cfg.cycle.warn + cfg.cycle.erupt));
    }
    expect(of(later, "riftErupt")).toHaveLength(3);
  });

  it("only hurts while erupting, and only who stands over the crack", () => {
    const { s, rift } = withRift();
    s.run(0.1 + cfg.cycle.warn - 0.1);
    expect(rift.phase).toBe("warn");
    expect(s.a.hp).toBe(s.a.maxHp);
    const ev = s.run(0.2 + cfg.cycle.erupt);
    expect(of(ev, "riftErupt")).toHaveLength(1);
    expect(s.a.hp).toBeLessThanOrEqual(s.a.maxHp - cfg.damage * 2);
    // Nobody is credited, and the one 6 m away is untouched.
    expect(of(ev, "damage").filter((e) => e.target === s.a.id).every((e) => e.source === -1)).toBe(true);
    expect(s.b.hp).toBe(s.b.maxHp);
    const hp = s.a.hp;
    s.run(cfg.cycle.dormant - 0.2);
    expect(rift.phase).toBe("dormant");
    expect(s.a.hp).toBe(hp);
  });

  it("burns what walks and passes under what flies: a Hound on the crack is hurt, a Wisp over it is not", () => {
    const hurtOver = (champ: string): boolean => {
      const s = scene(champ, "lune", { companions: true });
      place(s.a, 0, 12);
      place(s.b, 0, -12);
      const pet = out(companionOf(s.state, s.a)!);
      Object.assign(pet, { mode: "cover", modeTime: 99 });
      place(pet, 10, 3);
      s.state.rifts.push({ id: 902, points: [{ x: 8, z: 3 }, { x: 12, z: 3 }], phase: "erupt", time: cfg.cycle.erupt, total: cfg.cycle.erupt });
      s.run(cfg.cycle.erupt - 0.1);
      return pet.hp < pet.maxHp;
    };
    expect(hurtOver("grakk")).toBe(true);
    expect(hurtOver("pyra")).toBe(false);
  });

  it("a slam beside an erupting rift holds the body in the fire", () => {
    // Hystrix nails Pyra to the concrete wall at x = 8 with a Long Quill; a rift runs along the wall's face.
    const s = scene("quill", "pyra");
    place(s.a, 4.4, 2);
    place(s.b, 6.3, 2);
    const erupting = 0.4 + 0.3 + cfg.cycle.erupt;
    s.state.rifts.push({ id: 901, points: [{ x: 6.7, z: -0.5 }, { x: 6.7, z: 4.5 }], phase: "erupt", time: erupting, total: erupting });
    s.press(0, "secondary", 6.3, 2);
    const ev = s.run(erupting);
    expect(of(ev, "slam")).toHaveLength(1);
    const burned = of(ev, "damage").filter((e) => e.target === s.b.id && e.source === -1);
    expect(burned.length).toBeGreaterThanOrEqual(2);
  });
});

describe("the arena stands", () => {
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
  });

  it("stone and concrete take no damage: a concrete wall and the wall around the arena stand whatever hits them", () => {
    const s = scene("pyra", "grakk");
    const concrete = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(s.b, -12, -12);
    s.a.energy = rules.energy.max;
    // A Meteor on the concrete wall, then bolts into it for a while.
    place(s.a, concrete.x, 8);
    s.press(0, "ultimate", concrete.x, concrete.z);
    const blast = s.run(2.5);
    expect(of(blast, "groundBurst")).toHaveLength(1);
    place(s.a, concrete.x + 4.5, 1);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: concrete.x, z: concrete.z };
    const shots = s.run(4);
    expect(of(shots, "projectileEnd").every((e) => e.reason === "blocked")).toBe(true);
    for (const ev of [blast, shots]) {
      // (A crate near the blast is another matter: crates break.)
      expect(of(ev, "obstacleHit").filter((e) => e.kind !== "crate")).toHaveLength(0);
      expect(of(ev, "obstacleBreak").filter((e) => e.kind !== "crate")).toHaveLength(0);
    }
    expect(concrete.alive).toBe(true);
    // A shot at the arena wall just stops there.
    s.inputs[0].holdPrimary = false;
    // The last bolt of the hold: its wind-up, then its cooldown.
    s.run(1);
    // Close enough to the arena wall for a bolt to reach it.
    place(s.a, 0, arena.radius - 4);
    s.press(0, "primary", 0, 30);
    const out = of(s.run(1), "projectileEnd")[0]!;
    expect(out.reason).toBe("blocked");
    expect(Math.hypot(out.x, out.z)).toBeLessThanOrEqual(arena.radius);
  });

  it("the wall around the arena is solid all the way round: every shove into it is a slam, and nobody leaves", () => {
    const edge = arena.radius - arena.wallMargin;
    for (const angle of [0, 1.3, 2.9, 4.4]) {
      const at = (r: number) => ({ x: Math.sin(angle) * r, z: Math.cos(angle) * r });
      const s = scene("feint", "pyra");
      place(s.a, at(edge - 4.5).x, at(edge - 4.5).z);
      place(s.b, at(edge - 0.5).x, at(edge - 0.5).z);
      // Twice against the same stretch of wall: it does not give way.
      for (let i = 0; i < 2; i++) {
        s.a.cooldowns.secondary = 0;
        delete s.b.status.stun;
        s.press(0, "secondary", at(edge).x, at(edge).z);
        const ev = s.run(0.9);
        expect(of(ev, "slam"), `angle ${angle}`).toHaveLength(1);
        expect(Math.hypot(s.b.x, s.b.z)).toBeLessThanOrEqual(edge + 1e-6);
        expect(s.b.dead).toBe(false);
      }
    }
  });
});

describe("Pyra's Fire Bolt keeps a burn going (OnHit.prolongs)", () => {
  const bolt = pyra.abilities.primary!;
  if (bolt.kind !== "projectile" || !bolt.onHit.prolongs) throw new Error("expected a bolt that keeps a burn going");
  const keep = bolt.onHit.prolongs;
  const flight = (d: number) => bolt.castTime! + d / bolt.speed + 0.05;
  const burning = (s: Scene, time: number) => {
    applyStatus(ctxOf(s.state), s.b, { id: "burn", duration: 3, amount: 4 }, { source: s.a });
    s.run(3 - time);
  };

  it("a bolt into a foe that burns: the burn runs its seconds longer", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -4.5, 10);
    place(s.b, -4.5, 6);
    burning(s, 1.5);
    const before = statusOf(s.b, "burn")!.time;
    s.press(0, "primary", -4.5, 6);
    const t = flight(4);
    s.run(t);
    expect(statusOf(s.b, "burn")!.time).toBeCloseTo(before - t + keep.seconds, 1);
  });

  it("never past the length it was put on for, and lights nothing on a foe that does not burn", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -4.5, 10);
    place(s.b, -4.5, 6);
    burning(s, 2.9);
    s.press(0, "primary", -4.5, 6);
    s.run(flight(4));
    expect(statusOf(s.b, "burn")!.time).toBeLessThanOrEqual(3);
    s.run(3.5);
    expect(hasStatus(s.b, "burn")).toBe(false);
    s.press(0, "primary", -4.5, 6);
    s.run(flight(4));
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
    expect(hasStatus(s.b, "burn")).toBe(false);
  });
});

describe("Grakk's Cleave brings the axe back sooner (OnHit.cutsCooldown)", () => {
  const cleave = grakk.abilities.primary!;
  if (cleave.kind !== "cone" || !cleave.onHit.cutsCooldown) throw new Error("expected a chop that cuts a cooldown");
  const cut = cleave.onHit.cutsCooldown;

  it("a chop that lands takes its seconds off the Axe Throw; one that misses does not", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 12 - cleave.range + 0.5);
    s.a.cooldowns[cut.slot] = 5;
    s.press(0, "primary", s.b.x, s.b.z);
    const t = cleave.castTime! + 0.05;
    s.run(t);
    expect(s.b.hp).toBe(s.b.maxHp - cleave.onHit.damage);
    expect(s.a.cooldowns[cut.slot]).toBeCloseTo(5 - t - cut.seconds, 2);
    // At the air: only time passes.
    s.run(0.5);
    const before = s.a.cooldowns[cut.slot];
    s.press(0, "primary", -4.5, 20);
    s.run(t);
    expect(s.a.cooldowns[cut.slot]).toBeCloseTo(before - t, 2);
  });

  it("once a chop, however many it hits", () => {
    // Grakk (slot 0) and his ally against two, both in front of him.
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: ["grakk", "pyra", "cairn", "lune"].map((champion) => ({ champion, controller: "human" as const })) });
    const inputs = [0, 1, 2, 3].map(() => emptyInput());
    for (let i = 0; i < Math.round((rules.countdown + TICK_DT) / TICK_DT); i++) step(state, inputs);
    const [g, p, , l] = [0, 1, 2, 3].map((slot) => championOfSlot(state, slot)!) as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(g, -4.5, 12);
    place(p, -5, 12 - cleave.range + 0.6);
    place(l, -4, 12 - cleave.range + 0.6);
    g.cooldowns[cut.slot] = 5;
    inputs[0]!.press = ["primary"];
    inputs[0]!.aim = { x: -4.5, z: 9 };
    const t = cleave.castTime! + 0.05;
    for (let i = 0; i < Math.round(t / TICK_DT); i++) {
      step(state, inputs);
      inputs[0]!.press = [];
    }
    expect(p.hp).toBeLessThan(p.maxHp);
    expect(l.hp).toBeLessThan(l.maxHp);
    expect(g.cooldowns[cut.slot]).toBeCloseTo(5 - t - cut.seconds, 2);
  });
});

describe("Pyra's Flame Shield", () => {
  it("is instant, so it only makes room: a short shove", () => {
    const shield = pyra.abilities.q!;
    if (shield.kind !== "nova" || !shield.onHit.knockback) throw new Error("expected a nova with a knockback");
    expect(shield.castTime ?? 0).toBe(0);
    const s = scene("pyra", "grakk");
    place(s.a, -4.5, 10);
    place(s.b, -4.5, 8);
    s.press(0, "q", -4.5, 8);
    s.run(1);
    expect(8 - s.b.z).toBeCloseTo(shield.onHit.knockback.distance, 1);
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

  it("the Hound's pounce: its prey runs from the huntress, and the longer its run, the harder it lands", () => {
    const cmd = hound.command;
    if (cmd.kind !== "pounce" || !cmd.runUp) throw new Error("expected a pounce with a run-up");
    const pounce = (from: number) => {
      const s = scene("borza", "pyra", { companions: true });
      place(s.a, -4.5, from);
      place(s.b, -4.5, 2);
      s.a.energy = rules.energy.max;
      s.press(0, "companion", s.b.x, s.b.z);
      let hit: Extract<SimEvent, { t: "damage" }> | undefined;
      for (let i = 0; i < 40 && !hit; i++) hit = of(s.run(0.05), "damage").find((e) => e.target === s.b.id);
      return { s, hit: hit! };
    };
    const near = pounce(5);
    const far = pounce(14);
    expect(far.hit.amount).toBeGreaterThan(near.hit.amount);
    expect(far.hit.amount).toBe(14);
    // It runs from the huntress: a fear is her champion's, whoever lands it.
    expect(hasStatus(far.s.b, "fear")).toBe(true);
    expect(statusOf(far.s.b, "fear")?.source).toBe(far.s.a.id);
  });
});

describe("2v2", () => {
  const four = (controller: "human" | "bot" = "human") =>
    createMatch({
      testGround: true,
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
  }, BOT_MATCH_TIMEOUT_MS);
});

/** Seconds the Boulder takes to roll `d` meters on open ground, its last meters slowed (`settle`). */
function boulderRollTime(d: number): number {
  if (boulder.command.kind !== "roll") throw new Error("expected roll");
  const v = boulder.commandSpeed;
  const settle = boulder.command.settle;
  if (!settle) return d / v;
  const slow = Math.min(d, settle.distance);
  const floor = settle.distance * settle.minShare;
  const eased = slow > floor ? (settle.distance / v) * Math.log(slow / floor) : 0;
  return (d - slow) / v + eased + Math.min(slow, floor) / (v * settle.minShare);
}

describe("Krom", () => {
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

  it("charges the maul by itself: the charged blow lands its own hit on a wider circle, and the clock starts again", () => {
    const s = scene("cairn", "pyra");
    const charges = maul.charges!;
    place(s.a, -4.5, 12);
    // Beyond the plain circle, inside the wider one.
    place(s.b, -4.5, 12 - maul.distance - maul.empoweredRadius!);
    s.run(charges.every - 0.2);
    expect(powerReady(s.a)).toBe(false);
    s.run(0.3);
    expect(powerReady(s.a)).toBe(true);
    // Charged, the clock stands: it waits for the blow.
    s.run(3);
    expect(s.a.weapon.charge).toBe(0);
    s.press(0, "primary", -4.5, 9);
    const ev = s.run(maul.empoweredCastTime! + 0.1);
    expect(of(ev, "smash")[0]?.radius).toBe(maul.empoweredRadius);
    expect(of(ev, "smash")[0]?.empowered).toBe(true);
    expect(s.b.hp).toBe(s.b.maxHp - maul.empoweredEdgeDamage!);
    expect(hasStatus(s.b, "root")).toBe(true);
    expect(powerReady(s.a)).toBe(false);
    // The next one is plain, and does not reach that far.
    s.run(1);
    const hp = s.b.hp;
    s.press(0, "primary", -4.5, 9);
    s.run(maul.castTime! + 0.1);
    expect(s.b.hp).toBe(hp);
  });

  it("does not charge during its own wind-up: a blow started plain lands plain", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 12 - maul.distance);
    s.run(maul.charges!.every - 0.2);
    s.press(0, "primary", -4.5, 9);
    s.run(maul.castTime! + 0.05);
    expect(s.b.hp).toBe(s.b.maxHp - maul.onHit.damage);
    expect(hasStatus(s.b, "root")).toBe(false);
    // The clock stood through the wind-up, and goes on after it.
    expect(powerReady(s.a)).toBe(false);
    s.run(0.3);
    expect(powerReady(s.a)).toBe(true);
  });

  it("a blow pressed charged lands charged, even after waiting longer than the former timeout", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    // Beyond the plain circle, inside the charged one its telegraph shows.
    place(s.b, -4.5, 12 - maul.distance - maul.empoweredRadius!);
    s.run(maul.charges!.every + 0.1);
    expect(powerReady(s.a)).toBe(true);
    s.run(32);
    expect(s.a.status.empowered).toBeUndefined();
    s.press(0, "primary", -4.5, 9);
    const ev = s.run(maul.empoweredCastTime! + 0.1);
    expect(of(ev, "smash")[0]?.radius).toBe(maul.empoweredRadius);
    expect(s.b.hp).toBe(s.b.maxHp - maul.empoweredEdgeDamage!);
    expect(hasStatus(s.b, "root")).toBe(true);
    expect(powerReady(s.a)).toBe(false);
  });

  it("the charged blow winds up longer than the plain one, and lands at the end of its own wind-up", () => {
    expect(maul.empoweredCastTime!).toBeGreaterThan(maul.castTime!);
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 12 - maul.distance);
    s.run(maul.charges!.every + 0.1);
    s.press(0, "primary", -4.5, 9);
    // Still swinging when a plain blow would have landed.
    let ev = s.run(maul.castTime! + 0.05);
    expect(of(ev, "smash")).toHaveLength(0);
    expect(s.a.cast?.total).toBeCloseTo(maul.empoweredCastTime!);
    ev = s.run(maul.empoweredCastTime! - maul.castTime!);
    expect(of(ev, "smash")).toHaveLength(1);
    expect(of(ev, "smash")[0]?.empowered).toBe(true);
    expect(s.b.hp).toBe(s.b.maxHp - maul.empoweredOnHit!.damage);
    // The next, plain, is back to the short wind-up.
    s.run(1);
    s.press(0, "primary", -4.5, 9);
    ev = s.run(maul.castTime! + 0.05);
    expect(of(ev, "smash")).toHaveLength(1);
    expect(of(ev, "smash")[0]?.empowered).toBe(false);
  });

  it("charges Maul only when damage breaks Stoneskin, allowing excess damage through", () => {
    const s = scene("cairn", "pyra");
    s.press(0, "q", s.b.x, s.b.z);
    s.run(0.1);
    const ctx = ctxOf(s.state);
    expect(statusOf(s.a, "shield")?.amount).toBe(30);
    hurt(ctx, s.a, 29, s.b);
    expect(powerReady(s.a)).toBe(false);
    expect(s.a.hp).toBe(s.a.maxHp);
    hurt(ctx, s.a, 3, s.b);
    expect(s.a.hp).toBe(s.a.maxHp - 2);
    expect(powerReady(s.a)).toBe(true);
    expect(s.a.weapon.charge).toBe(0);
    expect(applyStatus(ctx, s.a, { id: "stun", duration: 0.5 }, { source: s.b })).toBe(false);
    s.run(1);
    expect(applyStatus(ctx, s.a, { id: "stun", duration: 0.5 }, { source: s.b })).toBe(true);
  });

  it("keeps POWER when interrupted and spends it on a released miss", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, 5, -10);
    s.run(maul.charges!.every + 0.1);
    s.press(0, "primary", -4.5, 9);
    s.run(0.2);
    expect(s.a.cast?.total).toBe(0.9);
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 }, { source: s.b });
    expect(of(s.run(1.1), "smash")).toHaveLength(0);
    expect(powerReady(s.a)).toBe(true);
    s.press(0, "primary", -4.5, 9);
    expect(of(s.run(1), "smash")[0]?.empowered).toBe(true);
    expect(powerReady(s.a)).toBe(false);
  });

  it("deals half of the damage difference halfway to the edge", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 12 - maul.distance - maul.empoweredRadius! / 2);
    s.a.weapon.power = "primary";
    s.press(0, "primary", -4.5, 9);
    s.run(1.2);
    expect(s.b.maxHp - s.b.hp).toBeCloseTo(19);
  });

  it.each([false, true])("concrete stops Maul, charged=%s", (power) => {
    const s = scene("cairn", "pyra");
    place(s.a, 6.5, 1.8);
    place(s.b, 9.5, 1.8);
    if (power) s.a.weapon.power = "primary";
    s.press(0, "primary", 10, 1.8);
    expect(of(s.run(1.2), "smash")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(hasStatus(s.b, "root")).toBe(false);
  });

  const wallA = cairn.abilities.e!;
  const ram = cairn.abilities.mobility!;
  const skin = cairn.abilities.q!;
  const colosseum = cairn.abilities.ultimate!;
  if (wallA.kind !== "wall" || ram.kind !== "dash" || skin.kind !== "brace" || colosseum.kind !== "ring") throw new Error("unexpected Krom kit");
  const walls = (s: Scene) => s.state.obstacles.filter((o) => o.kind === "wall");

  it("raises a wall across his aim that stops shots, keeps at most two, and lets them crumble in time", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 2);
    s.press(0, "e", -4.5, 8);
    s.run(wallA.castTime! + 0.1);
    expect(walls(s)).toHaveLength(1);
    const w = walls(s)[0]!;
    expect(w.z).toBeCloseTo(8);
    // Pyra's bolt at Krom is stopped by it.
    s.press(1, "primary", -4.5, 12);
    const shot = s.run(1);
    expect(of(shot, "projectileEnd")[0]!.reason).toBe("blocked");
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(w.hp).toBeLessThan(wallA.hp);

    for (const z of [6, 5]) {
      s.a.cooldowns.e = 0;
      s.press(0, "e", -4.5, z);
      s.run(wallA.castTime! + rules.afterCast.other + 0.1);
    }
    expect(walls(s)).toHaveLength(wallA.maxActive);
    expect(walls(s)).not.toContain(w);
    const gone = s.run(wallA.duration + 0.2);
    expect(of(gone, "wallExpire").length).toBeGreaterThan(0);
    expect(walls(s)).toHaveLength(0);
  });

  it("rams an enemy along: into a wall it is a slam", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 9.5);
    s.press(0, "e", -4.5, 6.5);
    s.run(wallA.castTime! + rules.afterCast.other + 0.1);
    s.press(0, "mobility", -4.5, 4);
    const ev = s.run(0.8);
    expect(of(ev, "dashHit")).toHaveLength(1);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - ram.onHit.damage - rules.slam.damage);
    expect(s.a.z).toBeGreaterThan(7);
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
    // Left alone, it goes off when the wind-up is over (Space held to its full charge: it reaches the enemy).
    s.press(0, "mobility", -4.5, 6);
    s.inputs[0].held = ["mobility"];
    const go = s.run(Math.max(ram.castTime!, ram.charge!.time) + 0.4);
    expect(of(go, "dashHit")).toHaveLength(1);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(0);
  });

  it("Stoneskin expires without a nova, shove or free POWER", () => {
    const s = scene("cairn", "grakk");
    place(s.a, -4.5, 8);
    place(s.b, -4.5, 6);
    s.press(0, "q", -4.5, 6);
    const ev = s.run(skin.duration + 0.1);
    expect(of(ev, "nova")).toHaveLength(0);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(s.b.z).toBeCloseTo(6);
    expect(hasStatus(s.a, "shield")).toBe(false);
    expect(powerReady(s.a)).toBe(false);
  });

  it("spends both wall charges and recovers one every nine seconds", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 12);
    for (const z of [10, 8, 6]) {
      s.press(0, "e", -4.5, z);
      s.run(.8);
    }
    expect(walls(s)).toHaveLength(2);
    expect(s.a.spent.e).toBe(2);
    s.run(7.2);
    expect(s.a.spent.e).toBe(1);
    s.run(9);
    expect(s.a.spent.e).toBe(0);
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
    s.run(1.2);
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
    expect(Math.hypot(companionOf(b.state, b.a)!.x, companionOf(b.state, b.a)!.z)).toBeLessThanOrEqual(arena.radius);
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
    const rolled = s.run(boulderRollTime(maul.companionPush!) + 0.1);
    expect(s.b.hp).toBe(s.b.maxHp - boulder.command.onHit.damage);
    expect(of(rolled, "companionAttack")).toHaveLength(1);
    expect(pet.z).toBeCloseTo(10 - maul.companionPush!, 1);
    // It lies again, for what was left of its time, not for a fresh one.
    expect(pet.mode).toBe("cover");
    expect(pet.modeTime).toBeLessThan(cover - maul.castTime! - boulderRollTime(maul.companionPush!) + 0.05);
    expect(pet.modeTime).toBeGreaterThan(cover - maul.castTime! - boulderRollTime(maul.companionPush!) - 0.2);
    const gone = s.run(pet.modeTime + 0.1);
    expect(of(gone, "companionLeave")).toHaveLength(1);

    // Knocked on with its last moments: it finishes the roll and is gone.
    const late = scene("cairn", "pyra", { companions: true });
    const pet2 = out(companionOf(late.state, late.a)!);
    place(late.a, -4.5, 12);
    place(late.b, -4.5, 6);
    Object.assign(pet2, { x: -4.5, z: 10, mode: "cover", modeTime: maul.castTime! + 0.1 });
    late.press(0, "primary", -4.5, 9);
    const end = late.run(maul.castTime! + boulderRollTime(maul.companionPush!) + 0.2);
    expect(of(end, "companionPush")).toHaveLength(1);
    expect(late.b.hp).toBe(late.b.maxHp - boulder.command.onHit.damage);
    expect(of(end, "companionLeave")).toHaveLength(1);
    expect(pet2.dead).toBe(true);
    // It left; it was not killed: it can be summoned again at once.
    expect(pet2.respawn).toBe(0);
  });

  it("the maul sends the Boulder at the cursor: the cursor moved to one side sends it that side, never the other", () => {
    const s = scene("cairn", "pyra", { companions: true });
    const pet = out(companionOf(s.state, s.a)!);
    place(s.a, -4.5, 12);
    place(s.b, 8, -8);
    // It lies a little left of him (-x), in the circle whichever way he aims below.
    Object.assign(pet, { x: -5.3, z: 10, mode: "cover", modeTime: 20 });
    const sent = (x: number, z: number) => {
      s.a.aim = { x, z };
      return companionPushOf(s.state, s.a, maul)!;
    };
    // The cursor straight past it: it goes at the cursor.
    const at = sent(-5.3, 2);
    expect(at.nx).toBeCloseTo(0, 5);
    expect(at.nz).toBeCloseTo(-1, 5);
    // The cursor moved to the right (+x): it goes to the right, further right the further the cursor goes. (Sent
    // straight away from him, it went left of his aim, more so as the cursor moved right.)
    const right = sent(-2, 2);
    const further = sent(1, 2);
    expect(right.nx).toBeGreaterThan(0);
    expect(further.nx).toBeGreaterThan(right.nx);
    // And it reaches the cursor: the line it rolls along runs through it.
    expect(Math.abs((1 - pet.x) * further.nz - (2 - pet.z) * further.nx)).toBeLessThan(1e-6);
    // The cursor short of it, on top of it or behind it: it never turns back toward him, and goes on smoothly.
    for (const [x, z] of [[-5.3, 10.5], [-5.3, 10], [-4.9, 11]] as const) expect(sent(x, z).nz).toBeLessThan(0);
    const before = sent(-4.5, 10 - maul.companionPush! / 2 + 0.01);
    const after = sent(-4.5, 10 - maul.companionPush! / 2 - 0.01);
    expect(Math.abs(before.nx - after.nx)).toBeLessThan(0.01);
    // The blow sends it the way the telegraph drew.
    s.a.aim = { x: 1, z: 2 };
    s.press(0, "primary", 1, 2);
    const ev = s.run(maul.castTime! + 0.05);
    const push = of(ev, "companionPush")[0]!;
    expect(push.dx).toBeCloseTo(further.nx, 5);
    expect(push.dz).toBeCloseTo(further.nz, 5);
  });

  it("the Boulder rolls to rest over its last meters instead of stopping dead, and stops where it would have", () => {
    if (boulder.command.kind !== "roll" || !boulder.command.settle) throw new Error("expected a settling roll");
    const settle = boulder.command.settle;
    const s = scene("cairn", "pyra", { companions: true });
    const pet = out(companionOf(s.state, s.a)!);
    place(s.a, -4.5, 12);
    place(s.b, 8, -8);
    Object.assign(pet, { x: -4.5, z: 10, mode: "cover", modeTime: 20 });
    s.press(0, "primary", -4.5, 2);
    s.run(maul.castTime! + TICK_DT);
    expect(pet.mode).toBe("roll");
    const speeds: { left: number; speed: number }[] = [];
    while (pet.mode === "roll") {
      s.run(TICK_DT);
      speeds.push({ left: pet.travel, speed: Math.hypot(pet.vx, pet.vz) });
    }
    const full = boulder.commandSpeed * s.state.tuning.moveSpeed;
    // At full speed until its last meters, then slower and slower, never below its floor.
    expect(speeds.find((p) => p.left > settle.distance + 1)!.speed).toBeCloseTo(full, 3);
    const last = speeds.filter((p) => p.left < settle.distance);
    expect(last.length).toBeGreaterThan(2);
    for (let i = 1; i < last.length; i++) expect(last[i]!.speed).toBeLessThanOrEqual(last[i - 1]!.speed + 1e-9);
    // (The very last tick covers only what was left: not a speed.)
    expect(Math.min(...speeds.slice(0, -1).map((p) => p.speed))).toBeGreaterThanOrEqual(full * settle.minShare - 1e-6);
    expect(speeds.at(-2)!.speed).toBeLessThan(full * 0.5);
    // Where it stops is the same: the whole roll, no more, no less.
    expect(pet.z).toBeCloseTo(10 - maul.companionPush!, 5);
    expect(pet.mode).toBe("cover");
  });

  it("a charged maul knocks the Boulder on from its wider circle, as its telegraph shows", () => {
    const s = scene("cairn", "pyra", { companions: true });
    const pet = out(companionOf(s.state, s.a)!);
    place(s.a, -4.5, 12);
    place(s.b, 8, -8);
    // Beyond the plain circle, inside the charged one.
    const z = 12 - maul.distance - maul.radius - pet.radius * rules.areaBodyFactor - 0.2;
    Object.assign(pet, { x: -4.5, z, mode: "cover", modeTime: 20 });
    // The plain blow does not reach it.
    s.press(0, "primary", -4.5, 9);
    expect(of(s.run(maul.castTime! + 0.05), "companionPush")).toHaveLength(0);
    expect(companionPushOf(s.state, s.a, maul)).toBeNull();
    s.run(maul.charges!.every + 0.1);
    expect(powerReady(s.a)).toBe(true);
    expect(companionPushOf(s.state, s.a, maul)?.unit).toBe(pet);
    s.press(0, "primary", -4.5, 9);
    const ev = s.run(maul.empoweredCastTime! + 0.05);
    expect(of(ev, "companionPush")).toHaveLength(1);
    expect(pet.mode).toBe("roll");
  });

  it("as a bot, knocks the Boulder on at an enemy beyond the maul's reach and does not call the blow off", () => {
    const s = scene("cairn", "pyra", { companions: true, controllers: ["bot", "human"] });
    const pet = out(companionOf(s.state, s.a)!);
    // Nothing else to spend: the maul is the only thing ready.
    for (const slot of ["secondary", "mobility", "q", "companion"] as const) s.a.cooldowns[slot] = 60;
    // Time after time: a wind-up the bot took for wasted would be called off most of the time.
    const rounds = 6;
    const ev: SimEvent[] = [];
    for (let i = 0; i < rounds; i++) {
      place(s.a, -4.5, 12);
      place(s.b, -4.5, 5);
      s.b.hp = s.b.maxHp;
      s.b.forced = null;
      s.a.cooldowns.primary = 0;
      // A blow it began at the end of the last round, at where the enemy was then, is not this round's.
      s.a.cast = null;
      Object.assign(pet, { dead: false, x: -4.5, z: 10, mode: "cover", modeTime: 3 });
      ev.push(...s.run(maul.castTime! + rules.afterCast.basicMelee + 0.1));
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
    s.inputs[0].held = ["mobility"];
    // Held long enough for the charge to reach it, then let go.
    s.run(ram.castTime! - 0.05);
    s.inputs[0].held = [];
    expect(companionPushOf(s.state, s.a, ram)?.unit).toBe(pet);
    const ev = s.run(0.05 + ram.duration + boulderRollTime(ram.companionPush!) + 0.1);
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
    away.inputs[0].held = ["mobility"];
    const run = away.run(Math.max(ram.castTime!, ram.charge!.time) + ram.duration + 0.1);
    expect(of(run, "companionPush")).toHaveLength(0);
    expect(pet2.mode).toBe("cover");
    expect(away.a.z).toBeLessThan(11 - ram.maxRange + 0.5);
  });

  it("raises a Colosseum: a ring of walls, and a slam inside it hits as hard as the ring's multiplier says", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4.5, 10);
    place(s.b, -4.5, 7.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4.5, 8);
    const ev = s.run(colosseum.castTime! + rules.afterCast.other + 0.1);
    expect(of(ev, "ringRaise")).toHaveLength(1);
    expect(s.state.obstacles.filter((o) => o.kind === "wall")).toHaveLength(colosseum.segments);
    expect(s.state.arenas).toHaveLength(1);
    place(s.a, -4.5, 9);
    place(s.b, -4.5, 6.5);
    // Krom's ring doubles nothing now (1); the multiplier itself is the ring kind's, so it is tested at 2.
    const multiplier = 2;
    s.state.arenas[0]!.slamMultiplier = multiplier;
    s.press(0, "mobility", -4.5, 3);
    const hit = s.run(0.8);
    expect(of(hit, "slam")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - ram.onHit.damage - 20 * multiplier);
    s.run(colosseum.duration);
    expect(s.state.obstacles.some((o) => o.kind === "wall")).toBe(false);
    expect(s.state.arenas).toHaveLength(0);

    // At the edge of the arena only the pieces inside it go up: the arena wall closes the ring.
    const e = scene("cairn", "pyra");
    place(e.a, 0.5, 12);
    place(e.b, -10, -10);
    e.a.energy = rules.energy.max;
    e.press(0, "ultimate", 0.5, 17);
    e.run(colosseum.castTime! + 0.2);
    const raised = e.state.obstacles.filter((o) => o.kind === "wall");
    expect(raised.length).toBeGreaterThan(0);
    expect(raised.length).toBeLessThan(colosseum.segments);
    expect(raised.every((o) => o.alive && Math.hypot(o.x, o.z) <= arena.radius)).toBe(true);
  });
});

describe("Lune", () => {
  const ebb = lune.abilities.secondary!;
  const repulse = lune.abilities.q!;
  const ring = lune.abilities.e!;
  const collapse = lune.abilities.ultimate!;
  if (ebb.kind !== "projectile" || repulse.kind !== "groundAoe" || ring.kind !== "groundAoe" || collapse.kind !== "groundAoe") throw new Error("unexpected Lune kit");
  const crateAt = (s: Scene, x: number, z: number) => {
    const c = s.state.obstacles.find((o) => o.kind === "crate")!;
    c.x = x;
    c.z = z;
    return c;
  };

  it("Ebb replaces the Moonshard wind-up and held LMB cannot steal it back", () => {
    const s = scene("lune", "grakk");
    place(s.a, 0, -4);
    place(s.b, 10, 10);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 0, z: 6 };
    s.run(TICK_DT);
    expect(s.a.cast?.slot).toBe("primary");
    s.press(0, "secondary", 0, 6);
    const ev = s.run((ebb.castTime ?? 0) + 0.1);
    expect(of(ev, "castCancel")).toMatchObject([{ slot: "primary", reason: "replaced" }]);
    expect(of(ev, "abilityFire").map((e) => e.slot)).toEqual(["secondary"]);
    s.inputs[0].holdPrimary = false;
  });

  /** Ebb at a Grakk 8 m off with `stacks` of light on him, `source`'s (Lune's own by default). */
  const ebbAt = (stacks: number, source?: number) => {
    const s = scene("lune", "grakk");
    place(s.a, -6, 14);
    place(s.b, -6, 6);
    if (stacks > 0) setStatus(s.b, "light", { time: 2, amount: stacks, source: source ?? s.a.id });
    s.press(0, "secondary", -6, 6);
    const ev = s.run(ebb.castTime! + 0.8);
    expect(of(ev, "projectileEnd").filter((e) => e.abilityId === ebb.id)[0]!.reason).toBe("hit");
    return { s, ev };
  };

  it("Ebb deals full damage and throws an unlit champion 2.5 m", () => {
    const { s } = ebbAt(0);
    expect(s.b.hp).toBe(s.b.maxHp - ebb.onHit.damage);
    expect(6 - s.b.z).toBeCloseTo(2.5, 1);
  });

  it("Ebb on a body made light: each stack adds its meters, the damage stays, and the light stays on", () => {
    for (const stacks of [2, 3, 5]) {
      const { s } = ebbAt(stacks);
      expect(s.b.hp, `${stacks}`).toBe(s.b.maxHp - ebb.onHit.damage);
      expect(6 - s.b.z, `${stacks}`).toBeCloseTo(ebb.onHit.knockback!.distance + stacks * rules.displacement.lightPerStack, 1);
      expect(statusOf(s.b, "light")?.amount, `${stacks}`).toBe(stacks);
    }
  });

  it("Ebb slams into the arena wall with or without light", () => {
    for (const stacks of [0, 2, 3]) {
      const s = scene("lune", "grakk");
      const edge = arena.radius - arena.wallMargin;
      place(s.a, 0, edge - 8);
      place(s.b, 0, edge - 0.8);
      if (stacks) setStatus(s.b, "light", { time: 3, amount: stacks, source: s.a.id });
      s.press(0, "secondary", 0, edge);
      const ev = s.run(ebb.castTime! + 0.6);
      expect(of(ev, "slam").some((e) => e.unit === s.b.id), `${stacks}`).toBe(true);
      expect(hasStatus(s.b, "stun"), `${stacks}`).toBe(true);
    }
  });

  it("Ebb sends a crate in its way on", () => {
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

  // Drift is retired: its glide and the Moon's carry are tested on a lent spec.
  it("Drift glides, and nothing shoves her on the way", () => {
    onTestFinished(lend("lune", "mobility", drift));
    const s = scene("lune", "quill");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 9);
    s.press(0, "mobility", 1.5, 12);
    s.run(TICK_DT);
    // A Long Quill would throw her 3 m: during the glide it does not.
    knock(ctxOf(s.state), s.a, 0, 1, 3, 0.2, s.b);
    expect(s.a.forced).toBeNull();
    s.run(drift.duration + 0.1);
    expect(s.a.x).toBeGreaterThan(-4.5 + drift.minRange);
  });

  it("Drift through her Moon's pull carries her further", () => {
    onTestFinished(lend("lune", "mobility", drift));
    if (moon.command.kind !== "well") throw new Error("expected well");
    const glide = (withMoon: boolean) => {
      const s = scene("lune", "grakk", { companions: withMoon });
      place(s.a, -4.5, 13);
      place(s.b, 10, -10);
      if (withMoon) {
        const pet = companionOf(s.state, s.a)!;
        pet.dead = false;
        pet.respawn = 0;
        pet.mode = "well";
        pet.modeTime = 3;
        place(pet, -4.5, 10);
      }
      s.press(0, "mobility", -4.5, 13 - drift.maxRange);
      const ev = s.run(drift.duration + 0.5);
      return { z: s.a.z, carried: of(ev, "companionCarry").length };
    };
    const plain = glide(false);
    const carried = glide(true);
    expect(carried.carried).toBe(1);
    expect(plain.z - carried.z).toBeCloseTo(drift.companionCarry, 0);
  });

  it("Repulse bursts at a point after its delay: the side she lays it on says which way the enemy is thrown, and she gets no shield", () => {
    if (repulse.kind !== "groundAoe") return;
    const burst = (atZ: number) => {
      const s = scene("lune", "grakk");
      place(s.a, -4.5, 12);
      place(s.b, -4.5, 6);
      s.press(0, "q", -4.5, atZ);
      // Before it goes off nothing is touched.
      s.run((repulse.castTime ?? 0) + repulse.delay - 0.1);
      expect(s.b.hp).toBe(s.b.maxHp);
      s.run(0.1 + repulse.onHit.knockback!.duration + 0.1);
      expect(s.b.hp).toBe(s.b.maxHp - repulse.onHit.damage);
      expect(hasStatus(s.a, "shield")).toBe(false);
      return s.b.z;
    };
    // Laid between them, it throws him away from her; laid past him, it throws him to her.
    expect(burst(7)).toBeLessThan(6 - 1.5);
    expect(burst(5)).toBeGreaterThan(6 + 1.5);
    expect(repulse.onHit.knockback!.distance).toBeGreaterThanOrEqual(rules.impact.minShove);
  });

  // Her first Repulse, a nova that turned shots (testKinds.ts): the deflect stays in the game for a kit to come.
  it("a deflecting nova throws enemies back and turns their shots away for a moment: a turned shot is hers", () => {
    onTestFinished(lend("lune", "q", novaRepulse));
    const s = scene("lune", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 10);
    s.press(0, "q", -4.5, 10);
    s.run(0.3);
    expect(s.b.z).toBeLessThan(10 - 1.5);
    expect(s.b.hp).toBe(s.b.maxHp - novaRepulse.onHit.damage);

    // A bolt arriving while the deflect holds is turned away and misses.
    const d = scene("lune", "pyra");
    place(d.a, -4.5, 12);
    place(d.b, -4.5, 6);
    d.press(1, "primary", -4.5, 12);
    // Timed so the bolt is near when she presses.
    d.run(0.3 + 0.12);
    d.press(0, "q", -4.5, 6);
    const ev = d.run(0.8);
    expect(of(ev, "deflect").length).toBeGreaterThanOrEqual(1);
    expect(d.a.hp).toBe(d.a.maxHp);
    // Turned straight back, the bolt is hers now: it flies on into the one who fired it, credited to her.
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("expected Pyra's bolt");
    const back = of(ev, "damage").filter((e) => e.target === d.b.id);
    expect(back).toHaveLength(1);
    expect(back[0]!.source).toBe(d.a.id);
    expect(back[0]!.amount + back[0]!.absorbed).toBe(bolt.onHit.damage);
  });

  it("a shot the deflecting nova turns becomes hers: a crate it hits is damaged and sent on as hers", () => {
    onTestFinished(lend("lune", "q", novaRepulse));
    const s = scene("lune", "pyra");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 6);
    s.press(1, "primary", -4.5, 12);
    s.run(0.3 + 0.12);
    s.press(0, "q", -4.5, 6);
    // Until the bolt is turned...
    let turned = false;
    for (let t = 0; t < 1 && !turned; t += TICK_DT) turned = s.run(TICK_DT).some((e) => e.t === "deflect");
    expect(turned).toBe(true);
    const bolt = s.state.projectiles.find((p) => p.team === s.a.team)!;
    expect(bolt.credit).toBe(s.a.id);
    // ...then a crate in its way back.
    const [crate] = buildObstacles([{ kind: "crate", x: bolt.x, z: bolt.z - 1.5, radius: 0.75, hp: 40 }], () => s.state.nextId++);
    s.state.obstacles.push(crate!);
    s.run(0.3);
    expect(crate!.hp).toBeLessThan(40);
    expect(crate!.pusherTeam).toBe(s.a.team);
  });

  describe("Moonring", () => {
    const pool = ring.leaveZone!;
    if (!pool) throw new Error("expected Moonring to leave a pool");
    const light = pool.onTick.light!;
    if (!light) throw new Error("expected Moonring's pool to leave light");
    /** Lune at (-4.5, 12) lays it on Grakk at (-4.5, 6); the run ends just after it goes off. */
    const pooled = () => {
      const s = scene("lune", "grakk");
      place(s.a, -4.5, 12);
      place(s.b, -4.5, 6);
      s.press(0, "e", -4.5, 6);
      const ev = s.run(ring.castTime! + ring.delay + TICK_DT * 2);
      return { s, ev };
    };
    const hurtBy = (ev: SimEvent[], id: number) => of(ev, "damage").filter((e) => e.target === id);
    const stacks = (u: ChampionUnit) => statusOf(u, "light")?.amount ?? 0;

    it("goes off with the pool's first tick only: its damage and one stack of light, nothing of its own", () => {
      const { s, ev } = pooled();
      expect(s.state.zones.filter((z) => z.abilityId === ring.id)).toHaveLength(1);
      expect(hurtBy(ev, s.b.id)).toHaveLength(1);
      expect(s.b.hp).toBe(s.b.maxHp - pool.onTick.damage);
      expect(stacks(s.b)).toBe(1);
      expect(hasStatus(s.b, "slow")).toBe(false);
      expect(of(ev, "lighten").filter((e) => e.unit === s.b.id && e.source === s.a.id)).toHaveLength(1);
    });

    it("hurts whoever stands in it and adds a stack of light every tick, up to the cap, for as long as it lasts", () => {
      const { s } = pooled();
      // A second after it went off: two more ticks.
      const ev = s.run(2 * pool.tickInterval + 0.2);
      expect(hurtBy(ev, s.b.id)).toHaveLength(2);
      expect(s.b.hp).toBe(s.b.maxHp - 3 * pool.onTick.damage);
      expect(stacks(s.b)).toBe(3);
      expect(statusSpeedFactor(s.b)).toBeCloseTo(1);
      // Never past the cap however long one stays.
      s.run(pool.duration);
      expect(stacks(s.b)).toBe(light.maxStacks);
      // Gone when its time is up, and nothing more after it; the light fades on its own time.
      expect(s.state.zones.filter((z) => z.abilityId === ring.id)).toHaveLength(0);
      expect(hurtBy(s.run(light.duration + 0.2), s.b.id)).toHaveLength(0);
      expect(hasStatus(s.b, "light")).toBe(false);
    });

    it("lets go of one who walks out: no more stacks, and no wall holds them in", () => {
      const { s } = pooled();
      s.inputs[1].move = { x: 1, z: 0 };
      s.run((pool.radius + s.b.radius) / rules.movement.speed + 0.2);
      expect(s.b.x).toBeGreaterThan(-4.5 + pool.radius + s.b.radius);
      const hp = s.b.hp;
      const had = stacks(s.b);
      s.run(1);
      expect(s.b.hp).toBe(hp);
      expect(stacks(s.b)).toBe(had);
      s.inputs[1].move = { x: 0, z: 0 };
    });

    it("is no wall, but its light carries a shove across it further", () => {
      const { s } = pooled();
      s.run(pool.tickInterval + 0.1);
      expect(stacks(s.b)).toBe(2);
      knock(ctxOf(s.state), s.b, 0, -1, 3, 0.2, s.a);
      const ev = s.run(0.4);
      expect(of(ev, "slam")).toHaveLength(0);
      expect(hasStatus(s.b, "stun")).toBe(false);
      expect(6 - s.b.z).toBeCloseTo(3 + 2 * rules.displacement.lightPerStack, 1);
    });
  });

  it("light from her shards adds its meters to any shove, and adrift multiplies them, up to the cap", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 6);
    setStatus(s.b, "light", { time: 3, amount: 3, source: s.a.id });
    knock(ctxOf(s.state), s.b, 0, -1, 2, 0.2, s.a);
    s.run(0.3);
    expect(6 - s.b.z).toBeCloseTo(2 + 3 * rules.displacement.lightPerStack, 1);
    // With adrift on top, the lit distance multiplied, never past the cap.
    const c = scene("lune", "grakk");
    place(c.b, -4.5, 6);
    setStatus(c.b, "light", { time: 3, amount: 3, source: c.a.id });
    setStatus(c.b, "adrift", { time: 1, amount: 0.8 });
    knock(ctxOf(c.state), c.b, 0, -1, 1, 0.2, c.a);
    c.run(0.3);
    expect(6 - c.b.z).toBeCloseTo((1 + 3 * rules.displacement.lightPerStack) * rules.displacement.cap, 1);
  });

  it("Moonbeam disappears, tracks late aim within ten metres and locks actions through the return", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 12);
    place(s.b, 10, -10);
    s.press(0, "mobility", 0, 12);
    s.inputs[0].move = { x: 1, z: 0 };
    s.run(0.05);
    expect(spotlightOpacity(s.a)).toBeCloseTo(0.5);
    expect(isImmaterial(s.a)).toBe(false);
    s.run(0.05);
    expect(spotlightOpacity(s.a)).toBe(0);
    expect(isImmaterial(s.a)).toBe(true);
    expect(s.state.zones).toHaveLength(1);
    hurt(ctxOf(s.state), s.a, 10, s.b);
    expect(s.a.hp).toBe(s.a.maxHp);
    s.press(0, "primary", -4.5, -5);
    s.run(0.6 - TICK_DT);
    expect(s.a.z).toBeCloseTo(12);
    expect(s.a.x).toBeCloseTo(-4.5);
    s.run(TICK_DT);
    expect(s.a.z).toBeCloseTo(2);
    expect(s.a.cooldowns.mobility).toBeCloseTo(8.5);
    expect(s.state.zones).toHaveLength(2);
    s.press(0, "q", 0, 0);
    s.run(0.05);
    expect(s.a.cast).toBeNull();
    expect(spotlightOpacity(s.a)).toBeCloseTo(0.5);
    expect(isImmaterial(s.a)).toBe(true);
    s.run(0.05);
    expect(isImmaterial(s.a)).toBe(false);
    expect(spotlightOpacity(s.a)).toBe(1);
  });

  it("a stun during the fade prevents both the disappearance and the beams", () => {
    const s = scene("lune", "grakk");
    s.press(0, "mobility", 0, 0);
    s.run(0.05);
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 1 }, { source: s.b });
    s.run(1.5);
    expect(spotlightOpacity(s.a)).toBe(1);
    expect(of(s.events, "blink")).toHaveLength(0);
    expect(of(s.events, "zoneSpawn")).toHaveLength(0);
  });

  it("each beam gives two independent stacks without damage, even over a hazard", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 10.2);
    s.b.hazardTick = 2;
    s.press(0, "mobility", -4.5, 6);
    const stacks = () => statusOf(s.b, "light")?.amount;
    s.run(0.1);
    expect(stacks()).toBe(1);
    s.run(0.5 - TICK_DT);
    expect(stacks()).toBe(1);
    s.run(TICK_DT);
    expect(stacks()).toBe(2);
    s.run(0.2);
    place(s.b, -4.5, 8);
    s.run(TICK_DT);
    expect(stacks()).toBe(3);
    s.run(0.5);
    expect(stacks()).toBe(4);
    s.run(0.3);
    expect(stacks()).toBe(4);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(s.state.zones).toHaveLength(0);
  });

  it("flies: cannot be shoved, is not burned by a rift under her, and casts as ever", () => {
    onTestFinished(lend("lune", "mobility", flight));
    // Jana's Pincer would throw her 3 m.
    const s = scene("lune", "feint");
    place(s.a, -4.5, 8);
    place(s.b, -4.5, 6);
    s.press(0, "mobility", -4.5, 6);
    s.run(0.05);
    s.press(1, "secondary", -4.5, 8);
    s.run(0.8);
    expect(s.a.forced).toBeNull();
    expect(s.a.z).toBeCloseTo(8);
    // Damage still lands: it is not a shield.
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
    // Still in the air, she shoots (the owner's call): Flight does not shut her buttons.
    expect(hasStatus(s.a, "hover")).toBe(true);
    s.press(0, "primary", -4.5, 6);
    expect(of(s.run(0.2), "castStart").filter((e) => e.unit === s.a.id)).toHaveLength(1);
    expect(hasStatus(s.a, "hover")).toBe(true);

    const h = scene("lune", "grakk");
    place(h.a, -4.5, 8);
    place(h.b, 10, -10);
    h.press(0, "mobility", -4.5, 6);
    h.run(0.05);
    // An erupting rift under her does not burn her: she is off the ground, like someone mid-leap.
    h.state.rifts.push({ id: 900, points: [{ x: -6, z: 8 }, { x: -3, z: 8 }], phase: "erupt", time: 5, total: 5 });
    // (The same rift does burn someone standing on it.)
    place(h.b, -5.5, 8);
    h.run(flight.duration - 0.2);
    expect(h.a.hp).toBe(h.a.maxHp);
    expect(h.b.hp).toBeLessThan(h.b.maxHp);
  });

  it("lands at once on her cancel (C), and comes down off a crate she was over", () => {
    onTestFinished(lend("lune", "mobility", flight));
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 8);
    place(s.b, 10, -10);
    s.press(0, "mobility", -4.5, 6);
    s.run(0.3);
    expect(hasStatus(s.a, "hover")).toBe(true);
    // Over a crate when she lands.
    const [crate] = buildObstacles([{ kind: "crate", x: s.a.x, z: s.a.z, radius: 0.75, hp: 40 }], () => s.state.nextId++);
    s.state.obstacles.push(crate!);
    s.inputs[0].cancel = true;
    s.run(TICK_DT);
    s.inputs[0].cancel = false;
    expect(hasStatus(s.a, "hover")).toBe(false);
    // Grounded: she can cast again, and is not left standing inside the crate.
    expect(s.a.cooldowns.mobility).toBeGreaterThan(0);
    s.run(0.2);
    expect(Math.hypot(s.a.x - crate!.x, s.a.z - crate!.z)).toBeGreaterThanOrEqual(s.a.radius + crate!.radius - 0.05);
    s.press(0, "primary", -4.5, 6);
    expect(of(s.run(0.1), "castStart").filter((e) => e.unit === s.a.id)).toHaveLength(1);
  });

  it("flies over crates and wood barriers, but not over a concrete wall", () => {
    onTestFinished(lend("lune", "mobility", flight));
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
    s.run(flight.duration - 0.2);
    // ...in flight it does not.
    expect(s.a.z).toBeLessThan(wood.z - wood.halfDepth - s.a.radius);

    // Straight at the concrete wall beside the middle: it is too tall.
    const c = scene("lune", "grakk");
    const wall = c.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(c.a, wall.x - 3, 0);
    place(c.b, -13, 5);
    c.inputs[0].move = { x: 1, z: 0 };
    c.press(0, "mobility", wall.x, 0);
    c.run(flight.duration - 0.2);
    expect(c.a.x).toBeLessThan(wall.x - wall.halfDepth);
  });

  it("opens a gravity well in front of her that swallows enemy shots, not her own", () => {
    onTestFinished(lend("lune", "q", gravityWell));
    const s = scene("lune", "pyra");
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 3);
    s.press(0, "q", -4.5, 0);
    const open = of(s.run(0.05), "wellOpen")[0]!;
    expect(open.x).toBeCloseTo(-4.5);
    expect(open.z).toBeCloseTo(13 - gravityWell.distance);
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
    s.run(gravityWell.duration);
    expect(s.state.wells).toHaveLength(0);
    s.press(1, "primary", -4.5, 13);
    s.run(1);
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
  });

  it("sends the Moon to open a gravity well: enemies drift in, crates fly in and hit what is in their way", () => {
    const s = scene("lune", "grakk", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 3.8);
    const crate = crateAt(s, -4.5, 2.2);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -4.5, 6);
    if (moon.command.kind !== "well") throw new Error("expected well");
    const ev = s.run(1.2 + moon.command.duration);
    expect(of(ev, "companionWell")).toHaveLength(1);
    // Dragged toward the well against no resistance (the enemy stands still).
    expect(s.b.z).toBeGreaterThan(4.3);
    expect(of(ev, "crateHit").some((e) => e.id === crate.id && e.target === s.b.id)).toBe(true);
    expect(of(ev, "companionLeave")).toHaveLength(1);
    expect(pet.dead).toBe(true);
  });

  it("a crate in the Moon's pull strikes whoever stands at its middle once, not tick after tick", () => {
    if (moon.command.kind !== "well") throw new Error("expected well");
    const s = scene("lune", "grakk", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 6);
    const crate = crateAt(s, -4.5, 3);
    pet.dead = false;
    pet.respawn = 0;
    pet.mode = "well";
    pet.modeTime = moon.command.duration;
    pet.letGo = [];
    place(pet, -4.5, 6);
    const ev = s.run(moon.command.duration);
    expect(of(ev, "crateHit").filter((e) => e.id === crate.id && e.target === s.b.id)).toHaveLength(1);
  });

  it("her shots inside the Moon's pull curve toward it", () => {
    if (moon.command.kind !== "well" || !moon.command.bendDeg) throw new Error("expected a well that bends");
    const s = scene("lune", "grakk", { companions: true });
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -4.5, 13);
    place(s.b, 10, -10);
    pet.dead = false;
    pet.respawn = 0;
    pet.mode = "well";
    pet.modeTime = 3;
    place(pet, -1.5, 6);
    // Shot straight down the line x = -4.5: inside the pull it bends toward x = -1.5.
    s.press(0, "secondary", -4.5, 0);
    // Six and a half meters down its flight, whatever its speed: inside the pull, short of its range.
    s.run(ebb.castTime! + 6.5 / ebb.speed);
    const shot = s.state.projectiles.find((p) => p.abilityId === ebb.id)!;
    expect(shot.vx).toBeGreaterThan(0.5);
  });

  describe("Moonshards caught in the Moon's orbit", () => {
    const shard = lune.abilities.primary!;
    if (moon.command.kind !== "well" || !moon.command.orbit) throw new Error("expected a well that holds shots in orbit");
    if (shard.kind !== "projectile" || !shard.burst) throw new Error("unexpected Moonshard");
    const well = moon.command;
    const orbit = moon.command.orbit;
    const volley = (shard.castTime ?? 0) + (shard.burst.count - 1) * shard.burst.interval;
    /** Lune at (-4.5, 13), her Moon holding its well at (-4.5, 6) for `time` seconds. */
    const withMoon = (time: number) => {
      const s = scene("lune", "grakk", { companions: true });
      const pet = companionOf(s.state, s.a)!;
      place(s.a, -4.5, 13);
      place(s.b, 10, -10);
      pet.dead = false;
      pet.respawn = 0;
      pet.mode = "well";
      pet.modeTime = time;
      place(pet, -4.5, 6);
      return { s, pet };
    };
    const circling = (s: Scene) => s.state.projectiles.filter((p) => p.abilityId === shard.id && p.orbit);

    it("keeps enemy shots dangerous on entry and reserves the shard slots for Lune", () => {
      const { s, pet } = withMoon(2);
      const ctx = ctxOf(s.state);
      const edge = pet.z + well.radius;
      place(s.a, pet.x, edge - 0.5);
      const shot = spawnProjectile(ctx, s.b, shard, 0, -1, {
        offset: 0, from: { x: pet.x, z: edge + shard.speed * TICK_DT / 2 },
      });
      s.run(TICK_DT);
      expect(shot.orbit?.around).toBe(pet.id);
      expect(s.a.hp).toBe(s.a.maxHp - shard.onHit.damage);
      for (let i = 0; i < orbit.maxShots; i++) {
        spawnProjectile(ctx, s.b, shard, 0, 1, { offset: 0, from: pet });
      }
      const friendly = spawnProjectile(ctx, s.a, shard, 0, -1, { offset: 0, abilityId: shard.id });
      s.run(TICK_DT);
      expect(friendly.orbit?.around).toBe(pet.id);
    });

    it("an enemy shot hits Lune on the orbit and cannot fly off again after hitting", () => {
      const { s, pet } = withMoon(2);
      const shot = spawnProjectile(ctxOf(s.state), s.b, shard, 0, 1, {
        offset: 0, from: { x: pet.x + orbit.radius, z: pet.z },
      });
      s.run(0.4);
      expect(shot.orbit?.around).toBe(pet.id);
      // Stand opposite the shot and wait for it to circle around.
      place(s.a, 2 * pet.x - shot.x, 2 * pet.z - shot.z);
      s.run(0.5);
      expect(pet.mode).toBe("well");
      expect(s.a.hp).toBe(s.a.maxHp - shard.onHit.damage);
      expect(hasStatus(s.a, "light")).toBe(true);
      expect(s.state.projectiles).not.toContain(shot);
      s.run(1.5);
      expect(s.a.hp).toBe(s.a.maxHp - shard.onHit.damage);
    });

    it("traps incoming and outgoing enemy shots beyond the shard cap, then releases them still hostile", () => {
      const { s, pet } = withMoon(2);
      const ctx = ctxOf(s.state);
      const shots = Array.from({ length: orbit.maxShots + 1 }, (_, i) =>
        spawnProjectile(ctx, s.b, shard, 0, i ? 1 : -1, {
          offset: 0, from: { x: pet.x, z: pet.z + (i ? 2 : well.radius + 1) },
        }));
      s.run(0.5);
      const distances = shots.map(p => p.dist);
      s.run(1);
      for (const [i, p] of shots.entries()) {
        expect(s.state.projectiles).toContain(p);
        expect(p.orbit?.around).toBe(pet.id);
        expect(Math.hypot(p.x - pet.x, p.z - pet.z)).toBeCloseTo(orbit.radius, 1);
        expect(p.dist).toBe(distances[i]);
      }
      s.run(0.55);
      for (const [i, p] of shots.entries()) {
        expect(p.orbit).toBeUndefined();
        expect(p.team).toBe(s.b.team);
        expect(p.credit).toBe(s.b.id);
        expect(p.dist).toBeGreaterThan(distances[i]!);
      }
    });

    it("go round it at the orbit's radius, long past their range, and fly off when the well closes", () => {
      const { s, pet } = withMoon(3);
      s.press(0, "primary", -6, 0);
      // Well past the time a shard takes to fly its range straight.
      s.run(volley + 2 * (shard.range / shard.speed) + 0.5);
      const held = circling(s);
      expect(held).toHaveLength(shard.burst!.count);
      for (const p of held) {
        expect(Math.hypot(p.x - pet.x, p.z - pet.z)).toBeCloseTo(orbit.radius, 1);
        expect(p.dist).toBeLessThan(p.range);
      }
      // The well closes: let go, they fly out their range and are gone.
      const ev = s.run(3 + shard.range / shard.speed + 0.2);
      expect(circling(s)).toHaveLength(0);
      expect(s.state.projectiles.filter((p) => p.abilityId === shard.id)).toHaveLength(0);
      expect(of(ev, "projectileEnd").filter((e) => e.reason === "expired").length).toBeGreaterThan(0);
    });

    it("hold no more than the orbit's count; one she fires out of the pull from inside it goes out", () => {
      // Held open past its own time: three volleys take longer than a well lasts.
      const { s, pet } = withMoon(10);
      for (let i = 0; i < 3; i++) {
        s.press(0, "primary", -6, 0);
        s.run(shard.cooldown + volley + 0.1);
      }
      expect(circling(s)).toHaveLength(orbit.maxShots);
      // From beside the Moon, shooting away from it.
      place(s.a, -4.5, 8);
      s.press(0, "primary", -4.5, 20);
      s.run(volley + 0.05);
      const out = s.state.projectiles.filter((p) => p.abilityId === shard.id && !p.orbit);
      expect(out.length).toBeGreaterThan(0);
      for (const p of out) expect(p.z).toBeGreaterThan(pet.z + 2);
    });

    it("are slowed by an enemy dome as any shot is", () => {
      const { s, pet } = withMoon(10);
      s.press(0, "primary", -6, 0);
      s.run(volley + 0.6);
      const p = circling(s)[0]!;
      const arc = () => {
        const a0 = Math.atan2(p.x - pet.x, p.z - pet.z);
        s.run(TICK_DT);
        let d = Math.atan2(p.x - pet.x, p.z - pet.z) - a0;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        return Math.abs(d) * orbit.radius;
      };
      const free = arc();
      expect(free).toBeCloseTo(orbit.speed * TICK_DT, 2);
      s.state.domes.push({ id: s.state.nextId++, owner: s.b.id, team: s.b.team, x: pet.x, z: pet.z, radius: 5, time: 5, duration: 5, shotSpeed: 0.5, tickInterval: 1, tick: 1, status: [], abilityId: "test.dome" });
      expect(arc()).toBeCloseTo(free * 0.5, 2);
    });

    it("hit an enemy the pull holds at its middle", () => {
      const { s } = withMoon(well.duration);
      place(s.b, -4.5 + 0.8, 6);
      // Down the line x = -7.5: 3 m wide of the Moon, nowhere near the enemy, until the orbit takes it round.
      s.press(0, "primary", -7.5, 0);
      const ev = s.run(volley + 1.5);
      expect(of(ev, "projectileOrbit").length).toBeGreaterThan(0);
      expect(of(ev, "projectileEnd").filter((e) => e.reason === "hit").length).toBeGreaterThan(0);
      expect(s.b.hp).toBeLessThan(s.b.maxHp);
      expect(statusOf(s.b, "light")).toBeDefined();
    });
  });

  it("Collapse drags enemies to its middle, then throws them out from it", () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 13);
    place(s.b, -4.5 + 2.5, 5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4.5, 5);
    const ev = s.run(collapse.castTime! + collapse.delay + 0.05);
    expect(of(ev, "groundBurst")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - collapse.onHit.damage);
    s.run(0.3);
    // Out from the middle again, farther than it was dragged in from.
    expect(Math.hypot(s.b.x + 4.5, s.b.z - 5)).toBeGreaterThan(2);
  });
});

describe("Lune: Moonshard volley and light", () => {
  const shard = lune.abilities.primary!;
  if (shard.kind !== "projectile" || !shard.burst || !shard.onHit.light) throw new Error("unexpected Lune kit");
  const light = shard.onHit.light;
  const volleyTime = (shard.castTime ?? 0) + (shard.burst.count - 1) * shard.burst.interval;
  /** Lune at (-4.5, 12) facing Grakk 5 m away, in the open. */
  const duel = () => {
    const s = scene("lune", "grakk");
    place(s.a, -4.5, 12);
    place(s.b, -4.5, 7);
    s.inputs[0].aim = { x: -4.5, z: 7 };
    return s;
  };

  it("fires a volley of shards from one press, each one a hit and a stack of light", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    const ev = s.run(volleyTime + 0.4);
    const spawns = of(ev, "projectileSpawn").filter((e) => e.abilityId === shard.id);
    expect(spawns).toHaveLength(shard.burst!.count);
    expect(of(ev, "burstShot")).toHaveLength(shard.burst!.count - 1);
    expect(s.b.hp).toBe(s.b.maxHp - shard.burst!.count * shard.onHit.damage);
    expect(statusOf(s.b, "light")).toMatchObject({ source: s.a.id, amount: Math.min(shard.burst!.count, light.maxStacks) });
    // Stacks stop at the cap (a second volley reaches it), and wear off.
    s.run(shard.cooldown);
    s.press(0, "primary", -4.5, 7);
    s.run(volleyTime + 0.4);
    expect(statusOf(s.b, "light")?.amount).toBe(Math.min(2 * shard.burst!.count, light.maxStacks));
    s.run(light.duration + 0.1);
    expect(statusOf(s.b, "light")).toBeUndefined();
  });

  it("cannot start anything else until the volley is out", () => {
    const s = duel();
    s.press(0, "primary", -4.5, 7);
    s.run((shard.castTime ?? 0) + TICK_DT);
    expect(s.a.burst).not.toBeNull();
    s.press(0, "secondary", -4.5, 7);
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

  it("Ebb throws a target farther with three stacks of light", () => {
    const ebb = lune.abilities.secondary!;
    if (ebb.kind !== "projectile") throw new Error("expected a projectile");
    const thrown = (lit: boolean) => {
      const s = duel();
      if (lit) setStatus(s.b, "light", { time: 3, amount: 3, source: s.a.id });
      s.press(0, "secondary", -4.5, 7);
      s.run((ebb.castTime ?? 0) + 0.7);
      return 7 - s.b.z;
    };
    expect(thrown(false)).toBeCloseTo(ebb.onHit.knockback!.distance, 1);
    expect(thrown(true)).toBeCloseTo(4, 1);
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

  it("the arena reset puts broken crates back", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    const crate = s.state.obstacles.find((o) => o.kind === "crate")!;
    crate.alive = false;
    crate.hp = 0;
    trainingCommand(s.state, { t: "resetArena" });
    expect(crate.alive).toBe(true);
    expect(crate.hp).toBe(crate.maxHp);
  });

  it("does not start sudden death on its own, but the range can toggle it", () => {
    const s = scene("grakk", "dummy", { mode: "training" });
    s.state.roundTime = arena.suddenDeath.startAt + 5;
    s.run(0.5);
    expect(s.state.suddenDeath.active).toBe(false);
    trainingCommand(s.state, { t: "toggleSuddenDeath" });
    s.run(0.2);
    expect(s.state.suddenDeath.active).toBe(true);
    trainingCommand(s.state, { t: "toggleSuddenDeath" });
    expect(s.state.suddenDeath.active).toBe(false);
  });

  it("a sparring bot fights back, plays by a match's rules under the range's switches, and can be struck down", () => {
    const s = scene("pyra", "grakk", { mode: "training", controllers: ["human", "bot"] });
    trainingCommand(s.state, { t: "toggleFreeCooldowns" });
    trainingCommand(s.state, { t: "toggleFreeEnergy" });
    place(s.a, 0, 4);
    place(s.b, 0, 0);
    s.a.energy = s.b.energy = 0;
    const ev = s.run(6);
    // It hurt the player: the range is for taking damage too.
    expect(of(ev, "damage").some((e) => e.target === s.a.id)).toBe(true);
    // The switches are the player's: its buttons and bar stay its own.
    expect(s.a.energy).toBe(rules.energy.max);
    expect(s.b.energy).toBeLessThan(rules.energy.max);
    // Only the dummy strafes, and the range's refills are the player's too.
    trainingCommand(s.state, { t: "toggleDummyMove" });
    expect(s.state.training.dummyMoves).toBe(false);
    s.b.energy = 0;
    trainingCommand(s.state, { t: "fillEnergy" });
    expect(s.b.energy).toBe(0);
    trainingCommand(s.state, { t: "killDummy" });
    expect(s.b.dead).toBe(true);
    s.run(training.respawn + 0.1);
    expect(s.b.dead).toBe(false);
  });

  it("the dummy shoots at the player within its reach once told to, and only then", () => {
    const shot = dummy.abilities.primary!;
    if (shot.kind !== "projectile") throw new Error("the dummy's shot is a projectile");
    const s = scene("pyra", "dummy", { mode: "training" });
    // A clear lane across the test ground, north of its crates.
    place(s.b, -6, 4);
    place(s.a, -6 + shot.range - 2, 4);
    const hitsOnPlayer = (ev: SimEvent[]) => of(ev, "damage").filter((e) => e.target === s.a.id && e.source === s.b.id);
    // Off by default: it only stands there.
    expect(hitsOnPlayer(s.run(3))).toHaveLength(0);
    trainingCommand(s.state, { t: "toggleDummyAttack" });
    expect(s.state.training.dummyAttacks).toBe(true);
    const hits = hitsOnPlayer(s.run(3));
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits.every((e) => e.amount + e.absorbed === shot.onHit.damage)).toBe(true);
    // Out of its reach it holds fire, and a reset of the range keeps the switch.
    place(s.a, -6 + shot.range + 3, 4);
    s.run(1);
    expect(of(s.run(3), "castStart").filter((e) => e.unit === s.b.id)).toHaveLength(0);
    trainingCommand(s.state, { t: "resetArena" });
    expect(s.state.training.dummyAttacks).toBe(true);
    trainingCommand(s.state, { t: "toggleDummyAttack" });
    expect(s.state.training.dummyAttacks).toBe(false);
  });

  it("only the dummy takes the order to shoot: a sparring bot fights back anyway", () => {
    const s = scene("pyra", "grakk", { mode: "training", controllers: ["human", "bot"] });
    trainingCommand(s.state, { t: "toggleDummyAttack" });
    expect(s.state.training.dummyAttacks).toBe(false);
  });

  it("an ally dummy stands on the player's side: the player's shots pass it, the dummy across leaves it alone", () => {
    const state = createMatch({
      testGround: true,
      seed: 7,
      mode: "training",
      players: [
        { champion: "pyra", controller: "human" },
        { champion: "dummy", controller: "dummy" },
        { champion: "dummy", controller: "dummy" },
      ],
    });
    const [me, foe, ally] = [0, 1, 2].map((slot) => championOfSlot(state, slot));
    expect(ally!.team).toBe(me!.team);
    expect(foe!.team).not.toBe(me!.team);
    expect([ally!.x, ally!.z]).toEqual([training.dummy.allySpawn.x, training.dummy.allySpawn.z]);
    expect([foe!.x, foe!.z]).toEqual([training.dummy.spawn.x, training.dummy.spawn.z]);
    const input = emptyInput();
    const run = (seconds: number) => {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, [input, null, null]));
        input.press = [];
      }
      return out;
    };
    // A clear lane north of the test ground's crates: the player, the ally in the way, the dummy across.
    place(me!, 6, 4);
    place(ally!, 1, 4);
    place(foe!, -4, 4);
    input.aim = { x: -4, z: 4 };
    input.press = ["primary"];
    const hits = of(run(1), "damage").filter((e) => e.source === me!.id);
    expect(hits.some((e) => e.target === foe!.id)).toBe(true);
    expect(hits.some((e) => e.target === ally!.id)).toBe(false);
    // Shooting on, the player out of the dummy's reach: nobody shoots, though the ally stands in it.
    trainingCommand(state, { t: "toggleDummyAttack" });
    place(me!, 13, 4);
    expect(of(run(3), "castStart")).toHaveLength(0);
    // It heals back up and stands up at its post, like the dummy across.
    ally!.hp = 1;
    ally!.lastHurtAt = state.roundTime;
    run(training.dummy.regenDelay + 0.2);
    expect(ally!.hp).toBe(ally!.maxHp);
    ally!.dead = true;
    ally!.deadTime = 0;
    run(training.respawn + 0.2);
    expect(ally!.dead).toBe(false);
    expect(Math.hypot(ally!.x - training.dummy.allySpawn.x, ally!.z - training.dummy.allySpawn.z)).toBeLessThan(0.5);
  });

  it("the range takes an ally dummy and nothing else as a third", () => {
    const two = [
      { champion: "pyra", controller: "human" as const },
      { champion: "dummy", controller: "dummy" as const },
    ];
    expect(() => createMatch({ testGround: true, seed: 1, mode: "training", players: [...two, { champion: "grakk", controller: "bot" }] })).toThrow();
    expect(() => createMatch({ testGround: true, seed: 1, mode: "training", players: [...two, two[1]!, two[1]!] })).toThrow();
    expect(() => createMatch({ testGround: true, seed: 1, mode: "duel", players: [...two, two[1]!] })).toThrow();
  });

  it("the strafing dummy walks at its own pace, slower than a champion runs", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    place(s.b, 0, 0);
    trainingCommand(s.state, { t: "toggleDummyMove" });
    s.run(0.5);
    expect(Math.abs(s.b.mvx)).toBeCloseTo(training.dummy.strafeSpeed, 3);
    expect(training.dummy.strafeSpeed).toBeLessThan(rules.movement.speed);
  });

  it("applies tuning multipliers and ignores commands in a real match", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    trainingCommand(s.state, { t: "setTuning", tuning: { moveSpeed: 0.5 } });
    place(s.a, 0, 14);
    s.inputs[0].move = { x: 1, z: 0 };
    s.run(0.5);
    expect(s.a.vx).toBeCloseTo(rules.movement.speed * 0.5, 3);
    const duel = scene();
    trainingCommand(duel.state, { t: "fillEnergy" });
    expect(duel.a.energy).toBeLessThan(rules.energy.max);
  });

  it("the range can make buttons and energy free: no cooldown but the basic attack's, a full bar, until switched off", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    trainingCommand(s.state, { t: "toggleFreeCooldowns" });
    trainingCommand(s.state, { t: "toggleFreeEnergy" });
    s.a.energy = 0;
    place(s.a, 0, 10);
    s.press(0, "secondary", 0, 2);
    s.run(1);
    // Fired, yet ready again, and the energy it would have cost or lacked is back.
    expect(of(s.events, "castStart").filter((e) => e.unit === s.a.id && e.slot === "secondary")).toHaveLength(1);
    expect(s.a.cooldowns.secondary).toBe(0);
    expect(s.a.energy).toBe(rules.energy.max);
    // The basic attack keeps its own cooldown.
    s.press(0, "primary", 0, 2);
    s.run(pyra.abilities.primary!.castTime! + 2 * TICK_DT);
    expect(s.a.cooldowns.primary).toBeGreaterThan(0);
    s.run(1);
    s.press(0, "ultimate", 0, 2);
    s.run(0.1);
    expect(s.a.energy).toBe(rules.energy.max);
    // It outlives an arena reset, and is off again when toggled.
    trainingCommand(s.state, { t: "resetArena" });
    expect(s.state.training.freeCooldowns).toBe(true);
    trainingCommand(s.state, { t: "toggleFreeCooldowns" });
    s.press(0, "secondary", 0, 2);
    s.run(1);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(0);
  });

  it("the enemy dummy walks the same strafe with and without an allied dummy", () => {
    const track = (ally: boolean) => {
      const state = createMatch({ testGround: true, seed: 2, mode: "training", players: [
        { champion: "pyra", controller: "human" }, { champion: "dummy", controller: "dummy" },
        ...(ally ? [{ champion: "dummy", controller: "dummy" as const }] : []),
      ] });
      trainingCommand(state, { t: "toggleDummyMove" });
      const foe = championOfSlot(state, 1);
      const positions: number[] = [];
      for (let tick = 0; tick < 180; tick++) {
        step(state, []);
        positions.push(foe.x);
      }
      return positions;
    };
    const alone = track(false);
    expect(Math.max(...alone) - Math.min(...alone)).toBeGreaterThan(3);
    expect(track(true)).toEqual(alone);
  });

  it("the range can strike the dummy down on the spot, whatever the damage tuning, and it comes back", () => {
    const s = scene("pyra", "dummy", { mode: "training" });
    // Neither the range's damage at 0% nor a weakened player keeps it standing, and the blow earns no energy.
    s.state.tuning.damage = 0;
    applyStatus(ctxOf(s.state), s.a, { id: "weaken", duration: 5, amount: 0.5 }, { source: s.b });
    s.a.energy = 10;
    applyStatus(ctxOf(s.state), s.b, { id: "shield", duration: 4, amount: 30 }, { source: s.b });
    const ev = trainingCommand(s.state, { t: "killDummy" });
    expect(s.b.dead).toBe(true);
    expect(s.a.energy).toBe(10);
    expect(of(ev, "death").map((e) => e.unit)).toEqual([s.b.id]);
    // One blow of just what it had, from the player, so the body is thrown away from them.
    expect(of(ev, "damage")).toHaveLength(1);
    expect(of(ev, "damage")[0]).toMatchObject({ source: s.a.id, fromX: s.a.x, fromZ: s.a.z, amount: s.b.maxHp });
    s.run(training.respawn + 0.1);
    expect(s.b.dead).toBe(false);
    // Outside the range it does nothing.
    const duel = scene();
    trainingCommand(duel.state, { t: "killDummy" });
    expect(duel.b.dead).toBe(false);
  });

  it("at 0% damage on the range a blow is still a blow: it takes no health but breaks a veil", () => {
    const ebb = lune.abilities.secondary!;
    const s = scene("lune", "pyra");
    s.state.tuning.damage = 0;
    place(s.a, 5, 7);
    place(s.b, 5, 10);
    applyStatus(ctxOf(s.state), s.b, { id: "veil", duration: 5 }, { source: s.b });
    s.press(0, "secondary", 5, 10);
    const ev = s.run(1);
    expect(ebb.kind === "projectile" && ebb.onHit.damage).toBeGreaterThan(0);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id).map((e) => e.amount)).toEqual([0]);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(hasStatus(s.b, "veil")).toBe(false);
  });

  it("the range's combat tuning scales damage and shoves", () => {
    const pincer = feint.abilities.secondary!;
    if (pincer.kind !== "projectile" || !pincer.onHit.knockback) throw new Error("expected a shove shot");
    const s = scene("feint", "pyra");
    Object.assign(s.state.tuning, { damage: 2, knockback: 1.5 });
    // Out in the open: nothing to slam into.
    place(s.a, 5, 7);
    place(s.b, 5, 10);
    s.press(0, "secondary", 5, 10);
    const ev = s.run(1);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(s.b.hp).toBeCloseTo(s.b.maxHp - pincer.onHit.damage * 2, 6);
    expect(Math.abs(s.b.z - 10 - (pincer.onHit.knockback.distance * 1.5))).toBeLessThan(0.15);
  });

  it("the range's slam stun tuning scales the stun of a slam", () => {
    const s = scene("feint", "pyra");
    s.state.tuning.slamStun = 0.5;
    const edge = arena.radius - arena.wallMargin;
    place(s.a, 0, edge - 4);
    place(s.b, 0, edge - 0.5);
    s.press(0, "secondary", 0, edge);
    const ev = s.run(0.8);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(of(ev, "status").find((e) => e.unit === s.b.id && e.status === "stun")?.duration).toBeCloseTo(rules.slam.stun * 0.5, 6);
  });

  it("the range's turn rate decides how fast a champion turns to the cursor", () => {
    const turned = (rate: number) => {
      const s = scene("pyra", "grakk");
      s.state.tuning.turnRate = rate;
      place(s.a, 0, 0);
      s.a.face = 0;
      s.inputs[0].aim = { x: 5, z: 0 };
      s.run(0.05);
      return s.a.face;
    };
    expect(turned(2)).toBeLessThan(turned(rules.movement.turnRate) * 0.5);
  });
});

describe("Gochu", () => {
  const scuttle = gochu.abilities.mobility!;
  const steam = gochu.abilities.q!;
  const tteok = gochu.abilities.secondary!;
  const ramen = gochu.abilities.ultimate!;
  if (scuttle.kind !== "scurry" || steam.kind !== "veil" || tteok.kind !== "projectile" || ramen.kind !== "groundAoe") {
    throw new Error("unexpected gochu kit");
  }

  it("Side Scuttle slips through an enemy and drops chili zones that burn and slow without damage of their own", () => {
    const s = scene("gochu", "grakk");
    // Open lane away from the wood wall at (0, 5) and pillar at (7.5, 7.5).
    place(s.a, 4, 10);
    place(s.b, 4, 7);
    s.press(0, "mobility", 4, 3.5);
    const ev = s.run(scuttle.duration + 0.05);
    expect(of(ev, "zoneSpawn").length).toBe(scuttle.trail!.count);
    // Slipped cleanly past Grakk to the far side instead of stopping in front of him.
    expect(s.a.z).toBeLessThan(s.b.z - 1);
    expect(scuttle.trail!.zone.onTick.damage).toBe(0);
    expect(statusTime(s.b, "burn")).toBeGreaterThan(0);
    expect(statusTime(s.b, "slow")).toBeGreaterThan(0);

    // Airborne champions (mid-leap) ignore ground zones.
    delete s.b.status.burn;
    delete s.b.status.slow;
    s.b.leap = { slot: "mobility", x0: 4, z0: 7, x1: 4, z1: 12, t: 0.1, duration: 1 };
    s.run(scuttle.trail!.zone.tickInterval + 0.05);
    expect(statusTime(s.b, "burn")).toBe(0);
    expect(statusTime(s.b, "slow")).toBe(0);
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

  it("Broth Steam hides Gochu from enemies however close, speeds him up and empowers the next pinch", () => {
    const s = scene("gochu", "grakk");
    place(s.a, 4, 10);
    place(s.b, 4, 2);
    s.press(0, "q", 4, 2);
    const ev = s.run(0.05);
    expect(of(ev, "status").some((e) => e.status === "veil")).toBe(true);
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(true);
    // Its own side always sees it.
    expect(veiledFrom(s.state, s.a.team, s.a)).toBe(false);
    expect(powerReady(s.a)).toBe(true);

    // Faster while veiled.
    s.inputs[0].move = { x: 0, z: -1 };
    s.run(0.4);
    expect(Math.abs(s.a.vz)).toBeCloseTo(rules.movement.speed * steam.moveMultiplier, 1);
    s.inputs[0].move = { x: 0, z: 0 };

    // Even right beside him, the enemy does not make him out.
    place(s.a, 4, 2 + s.a.radius + s.b.radius + 0.1);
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
    expect(powerReady(s.a)).toBe(true);
  });

  it("only Sear Claw spends the ambush, even after a hit or another ability breaks the veil", () => {
    // Hit out of the steam: ambush kept.
    const s = scene("gochu", "pyra");
    place(s.a, 4, 8);
    place(s.b, 4, 2);
    s.press(0, "q", 4, 2);
    s.run(0.05);
    expect(powerReady(s.a)).toBe(true);
    s.press(1, "primary", 4, 8);
    s.run(0.8);
    expect(statusTime(s.a, "veil")).toBe(0);
    expect(powerReady(s.a)).toBe(true);

    // Another ability out of the steam: ambush kept.
    const t = scene("gochu", "grakk");
    place(t.a, 4, 10);
    place(t.b, 12, -12);
    t.press(0, "q", 4, 2);
    // (After the moment that follows any ability: rules.afterCast.)
    t.run(rules.afterCast.other + 0.05);
    t.press(0, "secondary", 4, 2);
    t.run(0.05);
    expect(statusTime(t.a, "veil")).toBe(0);
    expect(powerReady(t.a)).toBe(true);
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

  it("Spicy Tteokbokki burns from range", () => {
    const s = scene("gochu", "grakk");
    place(s.a, -10, 8);
    place(s.b, -10, 0);
    s.press(0, "secondary", -10, 0);
    const ev = s.run(tteok.castTime! + 8 / tteok.speed + 0.1);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id && !e.dot).map((e) => e.amount)).toEqual([tteok.onHit.damage]);
    expect(hasStatus(s.b, "burn")).toBe(true);
  });

  it("Crab Ramen leaves a simmering broth zone that damages, burns, and slows", () => {
    const s = scene("gochu", "grakk");
    place(s.a, 0, 12);
    place(s.b, 0, 7);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 7);
    const burst = s.run(ramen.castTime! + ramen.delay + 0.05);
    expect(of(burst, "groundBurst")).toHaveLength(1);
    expect(of(burst, "zoneSpawn")).toHaveLength(1);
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

  it("HazardZones ignore flying companions", () => {
    const s = scene("gochu", "pyra", { companions: true });
    const wispPet = out(companionOf(s.state, s.b)!);
    wispPet.mode = "sentry";
    wispPet.modeTime = 99;
    place(wispPet, 4, 8);
    place(s.a, 4, 10);
    s.press(0, "mobility", 4, 6);
    s.run(0.8);
    expect(wispPet.hp).toBe(wispPet.maxHp);
  });

  it("resting Kimchi Jar blocks champion movement, and wallBehind detects it", () => {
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

    // Grakk's own slide into it would stop at it as at a wall; Gochu's Side Scuttle goes in (jar.test.ts).
  });
});

describe("the Owl (a companion without a champion)", () => {
  // It was Hystrix's; its eye for what is hidden is kept, so it is lent to him here.
  const own = quill.companion;
  beforeAll(() => void Object.assign(quill, { companion: owl }));
  afterAll(() => void Object.assign(quill, { companion: own }));

  it("sees a veiled champion from 6 m", () => {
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
});

const fireBolt = pyra.abilities.primary;
if (fireBolt?.kind !== "projectile") throw new Error("expected Fire Bolt");
const boltDamage = fireBolt.onHit.damage;

describe("damage reduction (status `guard`)", () => {
  it("takes its share off every hit, a burn tick included, and says so in the damage event", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 2);
    setStatus(s.b, "guard", { time: 5, amount: 0.3 });
    s.press(0, "primary", -6, 2);
    const ev = s.run(1);
    const hit = of(ev, "damage").find((e) => e.target === s.b.id)!;
    expect(hit.amount).toBeCloseTo(boltDamage * 0.7);
    expect(hit.reduced).toBeCloseTo(boltDamage * 0.3);
    expect(s.b.hp).toBeCloseTo(s.b.maxHp - boltDamage * 0.7);
    // A burn has no side and no source to face: a guard cuts it all the same.
    const before = s.b.hp;
    setStatus(s.b, "burn", { time: 0.5, amount: 4, source: s.a.id });
    s.run(0.6);
    expect(s.b.hp).toBeCloseTo(before - 4 * 0.5 * 0.7);
  });

  it("does not stop a shove", () => {
    const s = scene("feint", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 0);
    setStatus(s.b, "guard", { time: 5, amount: 0.5 });
    s.press(0, "secondary", -6, 0);
    s.run(1);
    expect(s.b.z).toBeGreaterThan(2);
  });
});

describe("Hystrix", () => {
  const ab = quill.abilities;
  const spray = ab.primary as Extract<Ability, { kind: "projectile" }>;
  const longQuill = ab.secondary as Extract<Ability, { kind: "projectile" }>;
  const tumble = ab.mobility as Extract<Ability, { kind: "roll" }>;
  const bristle = ab.q as Extract<Ability, { kind: "bristle" }>;
  const burst = ab.ultimate as Extract<Ability, { kind: "projectile" }>;
  const quillDamage = spray.onHit.damage;
  const barbs = quill.barbs!;
  /** Hystrix with his quills up toward (aimX, aimZ). */
  const bristled = (s: Scene, aimX: number, aimZ: number) => {
    s.press(0, "q", aimX, aimZ);
    s.run((bristle.castTime ?? 0) + TICK_DT);
    expect(hasStatus(s.a, "bristle")).toBe(true);
  };

  it("limits a full spray to 15 damage, including retaliatory quills, and five driven quills to 10 more", () => {
    expect(spray.fan!.count * quillDamage).toBe(15);
    expect(bristle.retaliate.fan!.count * bristle.retaliate.projectile.onHit.damage).toBe(15);
    expect(barbs.maxStacks * barbs.slamDamage).toBe(10);
  });

  it("Quill Spray is a tight fan of five: all of them land up close, three out to its full reach", () => {
    for (const [dist, quills] of [
      [2, 5],
      [4, 5],
      [6.5, 3],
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

  it("Long Quill moves nobody in the open; with a wall within its reach behind them it nails them to it", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 2);
    s.press(0, "secondary", -6, 2);
    s.run(1);
    expect(s.b.hp).toBe(s.b.maxHp - longQuill.onHit.damage);
    expect(s.b.z).toBeCloseTo(2, 1);
    expect(hasStatus(s.b, "stun")).toBe(false);

    // The concrete wall at x = 8 just past its reach behind them: still nothing.
    const far = scene("quill", "grakk");
    const pin = longQuill.onHit.pin!;
    const face = 8 - 0.35;
    place(far.a, 0, 2);
    place(far.b, face - far.b.radius - pin.reach - 0.3, 2);
    far.press(0, "secondary", 8, 2);
    expect(of(far.run(0.9), "slam")).toHaveLength(0);
    expect(hasStatus(far.b, "stun")).toBe(false);

    // Within it (1.95 m from the wall's face).
    const w = scene("quill", "grakk");
    place(w.a, 1, 2);
    place(w.b, 5, 2);
    w.press(0, "secondary", 5, 2);
    const ev = w.run(0.9);
    expect(of(ev, "slam").some((e) => e.unit === w.b.id)).toBe(true);
    // The quill it left in him is driven in by the slam.
    expect(statusOf(w.b, "stun")?.total).toBeCloseTo(longQuill.onHit.pin!.stun + barbs.slamStun);
    // Driven to the wall's face.
    expect(w.b.x).toBeCloseTo(face - w.b.radius, 1);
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
      // Wait for the button before each spray.
      s.run(s.a.cooldowns.primary + TICK_DT);
      s.press(0, "primary", -6, -2);
      s.run(0.6);
      place(s.b, -6, -2);
    }
    expect(statusOf(s.b, "quills")?.amount).toBe(barbs.maxStacks);
    s.run(barbs.duration + 0.1);
    expect(hasStatus(s.b, "quills")).toBe(false);
  });

  it("five quills driven in by a slam: more damage, a longer stun, and they are spent", () => {
    const hitWall = (stacks: number) => {
      const w = scene("quill", "grakk");
      place(w.a, 1, 2);
      place(w.b, 5, 2);
      if (stacks) setStatus(w.b, "quills", { time: barbs.duration, amount: stacks, source: w.a.id });
      w.press(0, "secondary", 5, 2);
      w.run(0.9);
      return { hp: w.b.hp, max: w.b.maxHp, stun: statusOf(w.b, "stun")?.total ?? 0, left: hasStatus(w.b, "quills") };
    };
    const none = hitWall(0);
    // Four already in him, and the Long Quill leaves the fifth.
    const full = hitWall(barbs.maxStacks - 1);
    expect(none.max - none.hp).toBe(longQuill.onHit.damage + rules.slam.damage + barbs.slamDamage);
    expect(full.max - full.hp).toBe(longQuill.onHit.damage + rules.slam.damage + barbs.maxStacks * barbs.slamDamage);
    expect(full.stun).toBeCloseTo(longQuill.onHit.pin!.stun + barbs.maxStacks * barbs.slamStun);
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
    expect(s.a.hp).toBeCloseTo(s.a.maxHp - boltDamage * (1 - bristle.reduction));
    expect(of(ev, "damage").find((e) => e.target === s.a.id)!.reduced).toBeCloseTo(boltDamage * bristle.reduction);
    expect(of(ev, "retaliate")).toHaveLength(1);
    expect(of(ev, "projectileSpawn").filter((e) => e.owner === s.a.id)).toHaveLength(bristle.retaliate.fan!.count);

    // From the other side: the quills point away from her.
    const o = scene("quill", "pyra");
    place(o.a, -6, 2);
    place(o.b, -6, -4);
    o.inputs[1].aim = { x: -6, z: 2 };
    o.press(1, "primary", -6, 2);
    bristled(o, -6, 10);
    const open = o.run(0.8);
    expect(o.a.hp).toBe(o.a.maxHp - boltDamage);
    expect(of(open, "retaliate")).toHaveLength(0);
  });

  it("Barbed Bristle: a shot into his back loses nearly all of its damage and is answered with a Long Quill", () => {
    const barbed = bristle.ex!;
    if (barbed.kind !== "bristle") throw new Error("expected the EX stance");
    expect(barbed.reduction).toBeGreaterThan(bristle.reduction);
    const s = scene("quill", "pyra");
    place(s.a, -6, 2);
    place(s.b, -6, 10);
    s.a.energy = rules.energy.max;
    s.press(1, "primary", -6, 2);
    s.inputs[0].ex = ["q"];
    bristled(s, -6, 10);
    s.inputs[0].ex = [];
    const ev = s.run(0.8);
    expect(s.a.hp).toBeCloseTo(s.a.maxHp - boltDamage * (1 - barbed.reduction));
    expect(of(ev, "damage").find((e) => e.target === s.a.id)!.reduced).toBeCloseTo(boltDamage * barbed.reduction);
    expect(of(ev, "retaliate")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - barbed.retaliate.projectile.onHit.damage);
  });

  it("Bristle: a melee swing into the quills is halved too, and the answer lands on the swinger", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, 0);
    place(s.b, -6, 2.2);
    s.press(0, "q", -6, 2.2);
    s.run(0.1);
    s.press(1, "primary", -6, 0);
    const ev = s.run(0.9);
    expect(s.a.hp).toBe(s.a.maxHp - CLEAVE_DAMAGE * (1 - bristle.reduction));
    expect(of(ev, "retaliate")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - bristle.retaliate.fan!.count * bristle.retaliate.projectile.onHit.damage);
  });

  it("Bristle answers once per interval: a volley of shards closer than that gets fewer answers than hits, a whole Whirlwind five at most", () => {
    const volley = lune.abilities.primary!;
    if (volley.kind !== "projectile" || !volley.burst) throw new Error("expected Lune's volley");
    // Lune's shards come closer together than his answers: some land during a pause and share one answer.
    expect(volley.burst.interval).toBeLessThan(bristle.retaliate.interval);
    const s = scene("quill", "lune");
    place(s.a, -6, 2);
    place(s.b, -6, 8);
    bristled(s, -6, 8);
    s.press(1, "primary", -6, 2);
    // Tick by tick, to see when each answer comes.
    const ev: SimEvent[] = [];
    const answeredAt: number[] = [];
    const span = (volley.castTime ?? 0) + volley.burst.count * volley.burst.interval + 0.5 + bristle.retaliate.interval;
    for (let t = 0; t < span; t += TICK_DT) {
      const tick = s.run(TICK_DT);
      ev.push(...tick);
      if (tick.some((e) => e.t === "retaliate")) answeredAt.push(t);
    }
    expect(of(ev, "damage").filter((e) => e.target === s.a.id)).toHaveLength(volley.burst.count);
    expect(answeredAt.length).toBeGreaterThanOrEqual(2);
    expect(answeredAt.length).toBeLessThan(volley.burst.count);
    // Never two within one interval.
    for (let i = 1; i < answeredAt.length; i++) expect(answeredAt[i]! - answeredAt[i - 1]!).toBeGreaterThanOrEqual(bristle.retaliate.interval - TICK_DT);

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
    const meteor = pyra.abilities.ultimate!;
    if (meteor.kind !== "groundAoe") throw new Error("expected a ground blast");
    const s = scene("quill", "pyra");
    place(s.a, -6, 2);
    place(s.b, -6, 9);
    s.b.energy = rules.energy.max;
    s.press(1, "ultimate", -6, 2);
    // The stance goes up as the meteor is on its way, and is still up when it lands.
    s.run(meteor.castTime! + meteor.delay - (bristle.castTime ?? 0) - 0.4);
    bristled(s, -6, 9);
    const ev = s.run(0.6);
    expect(of(ev, "groundBurst")).toHaveLength(1);
    expect(s.a.hp).toBe(s.a.maxHp - meteor.onHit.damage);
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
    // Grakk's swing is already halfway through its wind-up when the spin starts.
    const cleave = grakk.abilities.primary!.castTime!;
    s.press(1, "primary", -6, -4);
    s.run(cleave - tumble.windup / 2);
    s.press(0, "mobility", -6, -1.5);
    s.run(TICK_DT);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(0);
    expect(s.a.roll?.phase).toBe("spin");
    expect(statusOf(s.a, "guard")?.amount).toBe(tumble.guard);
    // The swing lands while he spins: what the guard leaves of it gets through. He has not moved.
    s.run(tumble.windup / 2);
    expect(s.a.roll?.phase).toBe("spin");
    expect(s.a.hp).toBe(s.a.maxHp - CLEAVE_DAMAGE * (1 - tumble.guard));
    expect(s.a.z).toBeCloseTo(-4);
    const ev = s.run(tumble.windup + tumble.duration);
    expect(of(ev, "rollGo")).toHaveLength(1);
    expect(of(ev, "rollHit")[0]?.target).toBe(s.b.id);
    expect(s.b.hp).toBe(s.b.maxHp - tumble.onHit.damage);
    expect(s.b.z).toBeCloseTo(-1.5 + tumble.onHit.knockback!.distance, 0);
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
    // The rule's stun, and the quill the roll just stuck in, driven in.
    expect(statusOf(s.b, "stun")?.total).toBeCloseTo(rules.slam.stun + barbs.slamStun);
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
    // Into the concrete wall beside the middle.
    const wall = testGround.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0);
    if (wall?.kind !== "concrete") throw new Error("no concrete wall beside the middle");
    place(s.a, 3, 2);
    s.a.cooldowns.mobility = 0;
    s.press(0, "mobility", 12, 2);
    s.run(tumble.windup + tumble.duration + 0.1);
    expect(s.a.x).toBeCloseTo(wall.x - wall.halfDepth - s.a.radius, 1);
  });

  it("Tumble: a stun during the spin ends it, and the cooldown stays paid", () => {
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, -1.8);
    s.press(0, "mobility", -6, -1.8);
    s.run(0.2);
    expect(s.a.roll?.phase).toBe("spin");
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 }, { source: s.b });
    s.run(0.2);
    expect(hasStatus(s.a, "stun")).toBe(true);
    expect(s.a.roll).toBeNull();
    expect(hasStatus(s.a, "guard")).toBe(false);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(tumble.cooldown - 1);
  });

  it("Tumble: a hit during the spin lands on the guard", () => {
    const axe = grakk.abilities.secondary!;
    if (axe.kind !== "projectile") throw new Error("expected a projectile");
    const s = scene("quill", "grakk");
    place(s.a, -6, -4);
    place(s.b, -6, 0);
    s.press(1, "secondary", -6, -4);
    // The spin starts as the axe is about to fly: it is still up when the axe lands.
    s.run(axe.castTime! - 0.1);
    s.press(0, "mobility", -6, 4);
    const ev = s.run(0.1 + 4 / axe.speed + 0.1);
    const hit = of(ev, "damage").find((e) => e.target === s.a.id)!;
    expect(hit.amount).toBe(axe.onHit.damage * (1 - tumble.guard));
    expect(hit.reduced).toBe(axe.onHit.damage * tumble.guard);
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
    // Its spikes are its own (CompanionDef.cover.spikeDamage), independent of wall tuning.
    const spikes = hoglet.cover!.spikeDamage!;
    expect(spikes).toBe(10);
    expect(s.b.hp).toBe(s.b.maxHp - longQuill.onHit.damage - rules.slam.damage - spikes - barbs.slamDamage);
    expect(wallBehind(s.state, s.a, { ...s.b, x: -6, z: 0 }, 3)).toBe(true);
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
    expect(s.b.z).toBeCloseTo(-2.5 + burst.onHit.knockback!.distance, 0);
    expect(s.a.energy).toBeLessThan(rules.energy.max);
  });

  it("Quillburst into the arena wall is a slam that drives its quill in", () => {
    const s = scene("quill", "grakk");
    place(s.a, 0, -14.6);
    place(s.b, 0, -16.2);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, -16.2);
    const ev = s.run((burst.castTime ?? 0) + 0.6);
    expect(of(ev, "slam").some((e) => e.unit === s.b.id)).toBe(true);
    expect(s.b.dead).toBe(false);
    expect(statusOf(s.b, "stun")?.total).toBeCloseTo(rules.slam.stun + barbs.slamStun);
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
    // Grakk, 2 m from the Hoglet and out of Hystrix's reach, takes one of its quills, credited to Hystrix.
    expect(s.b.hp).toBe(s.b.maxHp - echo.projectile.onHit.damage);
    expect(of(ev, "damage").find((e) => e.target === s.b.id)?.source).toBe(s.a.id);
  });

  it("a bot bristles, tumbles and posts its Hoglet", () => {
    const used = new Set<string>();
    // Against another Hystrix: what a different kit does to it (Grakk's guard, less energy) is not what is asked here.
    for (const seed of [3, 4, 5]) {
      const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: "quill", controller: "bot", difficulty: "hard" }, { champion: "quill", controller: "bot", difficulty: "hard" }] });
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
      }, BOT_MATCH_TIMEOUT_MS);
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
    const ring = pyra.abilities.ultimate!;
    if (ring.kind !== "groundAoe") throw new Error("expected a ground blast");
    place(s.a, 4, 0);
    place(s.b, 12, 0);
    // A blast dropped over the wall.
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 12, 0);
    const ev = s.run(ring.castTime! + ring.delay + 0.1);
    expect(of(ev, "damage").some((e) => e.target === s.b.id)).toBe(true);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    expect(visibleTo(s.state, 1, s.a)).toBe(true);
    s.run(rules.vision.revealTime + 0.1);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    expect(visibleTo(s.state, 1, s.a)).toBe(false);
  });

  it("a wall raised by Krom hides what is behind it while it stands", () => {
    const s = scene("cairn", "pyra");
    const wall = cairn.abilities.e!;
    if (wall.kind !== "wall") throw new Error("expected a wall");
    place(s.a, -4.5, 13);
    place(s.b, -4.5, 7);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
    s.press(0, "e", -4.5, 9);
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
      testGround: true,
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
      testGround: true,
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
