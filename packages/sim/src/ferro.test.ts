import { describe, expect, it } from "vitest";
import { rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, onField, statusOf, step } from "./index.ts";

function arena() {
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [
    { champion: "ferro", controller: "human" },
    { champion: "pyra", controller: "human" },
  ] });
  const hero = championOfTeam(state, 0), foe = championOfTeam(state, 1);
  const phases: string[] = [];
  const input = emptyInput();
  function run(seconds: number, slot?: AbilitySlot, x = 6, z = 4.5, ex = false) {
    input.aim = { x, z };
    input.press = slot ? [slot] : [];
    input.ex = slot && ex ? [slot] : [];
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      const events = step(state, [input, emptyInput()]);
      for (const e of events) if (e.t === "discPhase") phases.push(e.phase);
      input.press = [];
      input.ex = [];
    }
  }
  run(rules.countdown + .1);
  hero.x = -4;
  foe.x = 1;
  hero.z = foe.z = 4.5;
  hero.energy = rules.energy.max;
  return { state, hero, foe, run, phases, core: companionOf(state, hero)! };
}

describe("Ferro", () => {
  it.each([["primary", 10.5, .7], ["secondary", 13, 1.1]] as const)("flies the full %s range even with a close cursor", (slot, range, time) => {
    const { hero, state, run } = arena();
    run(time, slot, hero.x + .5);
    const p = state.projectiles[0]!;
    expect(p.disc?.phase).toBe("pause");
    expect(p.x - hero.x).toBeCloseTo(range);
  });

  it.each([0.1, 3.2, 7, 17])("converges both Crosscut discs at the cursor chosen at release, aim %s m", (distance) => {
    const { hero, state, run } = arena();
    run(.5, "secondary", hero.x + 12, hero.z, true);
    run(.25, undefined, hero.x + distance);
    run(.35, undefined, hero.x + 1);
    expect(state.projectiles).toHaveLength(2);
    for (const p of state.projectiles) {
      expect(p.disc?.phase).toBe("pause");
      expect(p.x - hero.x).toBeCloseTo(Math.min(13, Math.max(hero.radius, distance)));
      expect(p.z).toBeCloseTo(hero.z);
    }
  });

  it("blinks up to 8 m", () => {
    const { hero, run } = arena();
    const start = hero.x;
    run(.6, "mobility", 12);
    expect(hero.x - start).toBeCloseTo(8);
  });

  it("Crosscut splits around the centre line, meets 13 m ahead without applying Magnet", () => {
    const { hero, foe, state, run } = arena();
    const hp = foe.hp;
    foe.x = 9;
    run(.83, "secondary", 9, 4.5, true);
    expect(hero.cooldowns.secondary).toBeGreaterThan(6);
    expect(hero.energy).toBe(rules.energy.max - rules.energy.exCost);
    expect(state.projectiles).toHaveLength(2);
    const [a, b] = state.projectiles;
    expect(Math.abs(a!.z - b!.z)).toBeGreaterThan(3);
    expect(a!.z + b!.z).toBeCloseTo(9);
    run(.22);
    for (const p of state.projectiles) {
      expect(p.x).toBeCloseTo(9);
      expect(p.z).toBeCloseTo(4.5);
    }
    expect(hp - foe.hp).toBe(20);
    expect(hasStatus(foe, "magnet")).toBe(false);
    expect(hasStatus(foe, "stun")).toBe(false);
    run(.65);
    expect(hp - foe.hp).toBe(28);
    expect(state.projectiles.every(p => p.disc?.personal)).toBe(true);
    run(.3);
    expect(hasStatus(foe, "magnet")).toBe(false);
    expect(state.projectiles).toHaveLength(0);
  });

  it("a single arc deals damage without Magnet", () => {
    const { foe, run } = arena();
    foe.z = 2.8; // Inside the lower arc, clear of the wooden wall at z = 6.5.
    const hp = foe.hp;
    run(1.1, "secondary", 6, 4.5, true);
    expect(hp - foe.hp).toBe(10);
    expect(hasStatus(foe, "magnet")).toBe(false);
  });

  it("signals the warning, reversal and catch in order, without a warning on a basic disc", () => {
    const { run, phases } = arena();
    run(1.4, "primary");
    expect(phases).toEqual(["return", "catch"]);
    phases.length = 0;
    run(2.3, "secondary");
    expect(phases).toEqual(["lock", "return", "catch"]);
  });

  it("hits once per leg and a personal catch strengthens his plating", () => {
    const { hero, foe, state, run } = arena(), hp = foe.hp;
    run(.1, "q");
    run(.82, "primary");
    expect(hp - foe.hp).toBe(8);
    expect(state.projectiles[0]?.disc?.phase).toBe("pause");
    run(.58);
    expect(hp - foe.hp).toBe(14);
    expect(statusOf(hero, "shield")?.amount).toBe(15);
    expect(state.projectiles).toHaveLength(0);
  });

  it("locks the heavy return before the shove even if the caster steps aside", () => {
    const { hero, foe, run, state, phases } = arena(), hp = foe.hp;
    run(1.5, "secondary");
    const d = state.projectiles[0]!.disc!;
    expect(d.phase).toBe("locked");
    expect(hp - foe.hp).toBe(8);
    hero.z += 4;
    expect(d.address).toEqual({ x: -4, z: 4.5 });
    run(.75);
    expect(hp - foe.hp).toBe(20);
    expect(foe.x).toBeLessThan(-2);
    expect(phases).toEqual(["lock", "return"]);
  });

  it("slows enemies more near the Core, stops outside 4 m and clears on recall", () => {
    const { hero, foe, core, run } = arena();
    run(.5, "companion", 0, 4.5);
    expect(hasStatus(hero, "slow")).toBe(false);
    for (const [distance, amount] of [[1, .6], [2.5, .45], [4, .3]] as const) {
      foe.x = core.x + distance;
      foe.z = core.z;
      run(.3);
      expect(statusOf(foe, "slow")?.amount).toBeCloseTo(amount);
    }
    foe.x = core.x + 4.1;
    run(.3);
    expect(hasStatus(foe, "slow")).toBe(false);
    foe.x = core.x + 2;
    run(.3);
    expect(hasStatus(foe, "slow")).toBe(true);
    run(.3, "companion");
    expect(hasStatus(foe, "slow")).toBe(false);
    expect(hasStatus(hero, "shield")).toBe(false);
  });

  it.each([true, false])("converts every Core catch into a three-second shield (manual recall %s)", (manual) => {
    const { hero, core, run } = arena();
    run(.4, "companion", -2, 4.5);
    for (let i = 0; i < 4; i++) run(.95, "primary", 0, 4.5);
    run(.4);
    expect(core.caughtDiscs).toBe(4);
    expect(hasStatus(hero, "shield")).toBe(false);
    if (manual) run(.1, "companion");
    else run(1.3);
    expect(onField(core)).toBe(false);
    expect(statusOf(hero, "shield")).toMatchObject({ amount: 12, total: 3 });
    run(3);
    expect(hasStatus(hero, "shield")).toBe(false);
  });

  it("deploys the Core, attracts discs, then recalls it on the second press", () => {
    const { core, run, state } = arena();
    run(.6, "companion", -3, 8);
    expect(onField(core)).toBe(true);
    run(1.5, "secondary");
    expect(state.projectiles[0]?.disc?.address).toEqual({ x: core.x, z: core.z });
    run(.1, "companion");
    expect(onField(core)).toBe(false);
  });

  it("Plating shields him for 3 s and throws the enemies at his side back a little, without a magnet", () => {
    const { hero, foe, run } = arena();
    foe.x = -2.6;
    run(.1, "q");
    expect(statusOf(hero, "shield")?.amount).toBe(12);
    expect(hasStatus(foe, "magnet")).toBe(false);
    run(.4);
    // A weak shove: about its 1.5 m, and no slam.
    expect(foe.x).toBeGreaterThan(-1.4);
    expect(hasStatus(foe, "stun")).toBe(false);
    run(2.3);
    expect(hasStatus(hero, "shield")).toBe(true);
    run(.3);
    expect(hasStatus(hero, "shield")).toBe(false);
  });

  it("a magnetised enemy pulls his returning disc to it, and nobody catches it there", () => {
    const { hero, foe, run, state, phases } = arena();
    run(.1, "q");
    run(.68, "e", 1);
    expect(hasStatus(foe, "magnet")).toBe(true);
    const hp = foe.hp;
    // Thrown away from the enemy: the way out misses it, the way back is drawn to it.
    // (The press waits out the field's wind-up recovery.)
    run(.95, "primary", -4, 15);
    expect(hp - foe.hp).toBe(0);
    run(.15);
    const disc = state.projectiles[0]!.disc!;
    expect(disc.address).toEqual({ x: foe.x, z: foe.z });
    expect(disc.magnet).toBe(true);
    phases.length = 0;
    run(.5);
    expect(hp - foe.hp).toBe(6);
    expect(state.projectiles).toHaveLength(0);
    expect(phases).not.toContain("catch");
    expect(statusOf(hero, "shield")?.amount).toBe(12);
  });

  it("draws the disc to the magnetised enemy before his Core", () => {
    const { foe, run, state } = arena();
    run(.6, "companion", -3, 8);
    run(.68, "e", 1);
    run(1.02, "primary", -4, 15);
    expect(state.projectiles[0]?.disc?.address).toEqual({ x: foe.x, z: foe.z });
  });

  it("Disassemble magnetises the enemies where he left, not those far from it", () => {
    const near = arena();
    near.foe.x = near.hero.x + 2.95;
    near.run(.6, "mobility", -4, 10);
    expect(near.hero.z).toBeGreaterThan(8);
    expect(hasStatus(near.foe, "magnet")).toBe(true);
    const far = arena();
    far.run(.6, "mobility", -4, 10);
    expect(far.hero.z).toBeGreaterThan(8);
    expect(hasStatus(far.foe, "magnet")).toBe(false);
  });

  it.each([[-6, -8.5], [2, -.5]])("Remanence marks and repels a target at x=%s", (x, end) => {
    const { hero, foe, run } = arena();
    foe.x = x;
    const hp = foe.hp;
    run(.65, "mobility", 4, 4.5, true);
    expect(hero.x).toBeCloseTo(4);
    expect(hero.energy).toBe(rules.energy.max - rules.energy.exCost);
    expect(statusOf(foe, "magnet")?.total).toBe(2.5);
    expect(foe.x).toBeCloseTo(end, 1);
    expect(foe.hp).toBe(hp);
  });

  it.each([true, false])("Remanence can slam into concrete at either end (departure %s)", (departure) => {
    const { hero, foe, run } = arena();
    hero.z = foe.z = 1.8;
    hero.x = departure ? 4 : -4;
    foe.x = 6;
    const hp = foe.hp;
    run(.65, "mobility", departure ? -4 : 4, 1.8, true);
    expect(hasStatus(foe, "magnet")).toBe(true);
    expect(hasStatus(foe, "stun")).toBe(true);
    expect(hp - foe.hp).toBe(rules.slam.damage);
  });

  it("does not boost a disc through the plain Flux", () => {
    const { foe, run, state } = arena();
    foe.x = 4;
    run(.68, "e", 1);
    const hp = foe.hp;
    run(.6, "primary");
    expect(state.projectiles[0]?.boost ?? null).toBeNull();
    expect(hp - foe.hp).toBe(8);
  });

  it("the plain Flux shields nobody", () => {
    const { hero, run, state } = arena();
    run(.68, "e", 1);
    expect(state.firewalls[0]?.halfLength).toBe(3);
    hero.x = 1;
    hero.z = 2;
    run(.05);
    expect(hasStatus(hero, "shield")).toBe(false);
  });

  it("slows and magnetises only on first contact with the same field", () => {
    const { foe, run, state } = arena();
    run(.68, "e", 1);
    expect(hasStatus(foe, "slow")).toBe(true);
    expect(hasStatus(foe, "magnet")).toBe(true);
    expect(hasStatus(foe, "ground")).toBe(false);
    run(1.6);
    expect(state.firewalls).toHaveLength(1);
    expect(hasStatus(foe, "slow")).toBe(false);
  });

  it("sends five harmless discs out and pays the full root hit just once", () => {
    const { foe, run, state } = arena(), hp = foe.hp;
    foe.x = -2.4;
    run(1.7, "ultimate");
    expect(state.projectiles).toHaveLength(5);
    expect(foe.hp).toBe(hp);
    run(.58);
    expect(hp - foe.hp).toBe(28 + 4 * 6);
    expect(hasStatus(foe, "root")).toBe(true);
  });
});
