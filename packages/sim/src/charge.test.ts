// Held to go further (ChargeSpec): how long the key is held sets how far Krom's Ram goes and how far his Boulder
// rolls; the wind-up still runs its full length, and a full hold goes on its own.
import { describe, expect, it } from "vitest";
import { boulder, cairn, rules } from "@smash/content";
import { botInput } from "./bot.ts";
import { TICK_DT, championOfTeam, companionOf, createMatch, createRng, emptyInput, step, type PlayerInput, type SimEvent } from "./index.ts";

const ram = cairn.abilities.mobility!;
if (ram.kind !== "dash" || !ram.charge) throw new Error("expected a charged Ram");
const roll = boulder.command;
if (roll.kind !== "roll" || !roll.charge) throw new Error("expected a charged Boulder");
const ramCharge = ram.charge.time;
const rollCharge = roll.charge.time;

/** Krom alone in an open lane of the classic arena (x = -10, clear from z = -6 to 8), facing -z. */
function lane(opts: { companions?: boolean } = {}) {
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "cairn", controller: "human" }, { champion: "pyra", controller: "human" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const events: SimEvent[] = [];
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      events.push(...step(state, inputs));
      inputs[0].press = [];
    }
  };
  run(rules.countdown + TICK_DT);
  const me = championOfTeam(state, 0);
  const foe = championOfTeam(state, 1);
  foe.x = 14;
  foe.z = 14;
  me.x = -10;
  me.z = 9;
  for (const u of state.units) {
    if (u.kind === "companion" && !opts.companions) {
      u.dead = true;
      u.respawn = 1e9;
    }
  }
  events.length = 0;
  return { state, inputs, events, run, me, foe };
}

/** Presses Space aimed down the lane, holds it `hold` seconds (Infinity: never lets go), and returns how far he went and when. */
function charge(hold: number) {
  const s = lane();
  s.inputs[0] = { ...emptyInput(), press: ["mobility"], aim: { x: -10, z: -6 }, held: ["mobility"] };
  let firedAt = -1;
  let start = s.me.z;
  for (let t = 0; t < 2.5; t += TICK_DT) {
    if (t >= hold) s.inputs[0].held = [];
    const before = s.events.length;
    s.run(TICK_DT);
    // Where he stands once the first tick has settled him (the wind-up keeps him there).
    if (t === 0) start = s.me.z;
    if (firedAt < 0 && s.events.slice(before).some((e) => e.t === "abilityFire")) firedAt = t;
  }
  return { distance: start - s.me.z, firedAt };
}

describe("a charge held to go further (Krom's Ram)", () => {
  const span = ram.maxRange - ram.minRange;

  it("a tap goes its shortest, and only once the wind-up is over", () => {
    const tap = charge(TICK_DT);
    expect(tap.distance).toBeCloseTo(ram.minRange + span * (TICK_DT / ramCharge), 1);
    expect(tap.firedAt).toBeGreaterThanOrEqual(ram.castTime! - TICK_DT);
    expect(tap.firedAt).toBeLessThan(ram.castTime! + 2 * TICK_DT);
  });

  it("held part of the way, it goes that share of the way", () => {
    const half = charge(ramCharge / 2);
    expect(half.distance).toBeCloseTo(ram.minRange + span / 2, 0);
    expect(half.distance).toBeGreaterThan(charge(TICK_DT).distance + 1);
    expect(half.distance).toBeLessThan(ram.maxRange - 1);
  });

  it("held to the end, it goes its whole length on its own", () => {
    const full = charge(Infinity);
    expect(full.distance).toBeCloseTo(ram.maxRange, 1);
    expect(full.firedAt).toBeCloseTo(Math.max(ram.castTime!, ramCharge), 1);
  });

  it("waits past the 0.3 s wind-up and releases an eight-metre Ram at 0.4 s", () => {
    const s = lane();
    s.inputs[0] = { ...emptyInput(), press: ["mobility"], aim: { x: -10, z: -6 }, held: ["mobility"] };
    s.run(0.4 - TICK_DT);
    const start = s.me.z;
    expect(s.me.cast?.slot).toBe("mobility");
    expect(s.me.dash).toBeNull();
    s.run(TICK_DT);
    expect(s.me.dash).not.toBeNull();
    s.run(0.6);
    expect(start - s.me.z).toBeCloseTo(8, 1);
  });

  it("its hit names the Ram in the damage event (a voice line is chosen by it)", () => {
    const s = lane();
    s.foe.x = -10;
    s.foe.z = 5;
    s.inputs[0] = { ...emptyInput(), press: ["mobility"], aim: { x: -10, z: -6 }, held: ["mobility"] };
    s.run(2.5);
    const hits = s.events.filter((e) => e.t === "damage" && e.target === s.foe.id && e.source === s.me.id);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]).toMatchObject({ abilityId: ram.id });
  });

  it("let go, it does not grow again when the key comes back down", () => {
    const s = lane();
    s.inputs[0] = { ...emptyInput(), press: ["mobility"], aim: { x: -10, z: -6 }, held: ["mobility"] };
    s.run(TICK_DT);
    const start = s.me.z;
    s.run(0.2 - TICK_DT);
    s.inputs[0].held = [];
    s.run(0.1);
    s.inputs[0].held = ["mobility"];
    s.run(2);
    expect(start - s.me.z).toBeCloseTo(ram.minRange + span * (0.2 / ramCharge), 0);
  });

  it("a bot holds Space until the charge is as long as the move it aimed", () => {
    const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [{ champion: "cairn", controller: "bot" }, { champion: "pyra", controller: "human" }] });
    const b = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    state.phase = "fight";
    Object.assign(b, { x: -10, z: 9, aim: { x: -10, z: 4 } });
    Object.assign(foe, { x: -10, z: 4 });
    const ctx = { state, events: [], rng: createRng(1), dt: TICK_DT };
    b.cast = { slot: "mobility", time: ram.castTime!, total: ram.castTime!, charge: { held: 0, released: false } };
    expect(botInput(ctx, b).held).toContain("mobility");
    // Charged past the five meters it aims at: let go.
    b.cast.charge!.held = ramCharge;
    expect(botInput(ctx, b).held).not.toContain("mobility");
  });
});

describe("a roll held to go further (Krom's Boulder)", () => {
  /** Presses R aimed down the lane and holds it `hold` seconds: where the Boulder starts rolling, how far. */
  function rollFor(hold: number, aimAfter?: { x: number; z: number }) {
    const s = lane({ companions: true });
    s.me.energy = rules.energy.max;
    const pet = companionOf(s.state, s.me)!;
    s.inputs[0] = { ...emptyInput(), press: ["companion"], aim: { x: -10, z: -6 }, held: ["companion"] };
    let travel = -1;
    let dir = { x: 0, z: 0 };
    for (let t = 0; t < 2; t += TICK_DT) {
      if (t >= hold) s.inputs[0].held = [];
      if (aimAfter && t > 0.1) s.inputs[0].aim = aimAfter;
      s.run(TICK_DT);
      if (travel < 0 && pet.mode === "roll" && !pet.chargeHold && pet.modeTime <= 0) {
        travel = pet.travel;
        dir = { x: pet.rollX, z: pet.rollZ };
      }
    }
    return { travel, dir };
  }

  it("a tap rolls its shortest; a full hold its longest", () => {
    expect(rollFor(TICK_DT).travel).toBeLessThan(roll.minRange + 0.5);
    expect(rollFor(Infinity).travel).toBeGreaterThan(roll.maxRange - 0.5);
  });

  it("held part of the way, it rolls that share of the way", () => {
    expect(rollFor(rollCharge / 2).travel).toBeCloseTo(roll.minRange + (roll.maxRange - roll.minRange) / 2, 0);
  });

  it("it turns to the cursor while it curls up", () => {
    const { dir } = rollFor(Infinity, { x: 10, z: 9 });
    expect(dir.x).toBeGreaterThan(0.9);
  });
});
