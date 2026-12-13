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
    expect(statusOf(hero, "shield")?.amount).toBe(16);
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

  it("deploys the Core, attracts discs, then recalls it on the second press", () => {
    const { core, run, state } = arena();
    run(.6, "companion", -3, 8);
    expect(onField(core)).toBe(true);
    run(1.5, "secondary");
    expect(state.projectiles[0]?.disc?.address).toEqual({ x: core.x, z: core.z });
    run(.1, "companion");
    expect(onField(core)).toBe(false);
  });

  it("Plating shields him for 3 s and throws the enemies at his side back a little, magnetised", () => {
    const { hero, foe, run } = arena();
    foe.x = -2.6;
    run(.1, "q");
    expect(statusOf(hero, "shield")?.amount).toBe(12);
    expect(hasStatus(foe, "magnet")).toBe(true);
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
    foe.x = -2.6;
    run(.1, "q");
    run(.4);
    const hp = foe.hp;
    // Thrown away from the enemy: the way out misses it, the way back is drawn to it.
    run(.82, "primary", -4, 15);
    expect(hp - foe.hp).toBe(0);
    run(.1);
    const disc = state.projectiles[0]!.disc!;
    expect(disc.address).toEqual({ x: foe.x, z: foe.z });
    expect(disc.magnet).toBe(true);
    phases.length = 0;
    run(.6);
    expect(hp - foe.hp).toBe(6);
    expect(state.projectiles).toHaveLength(0);
    expect(phases).not.toContain("catch");
    expect(statusOf(hero, "shield")?.amount).toBe(12);
  });

  it("draws the disc to the magnetised enemy before his Core", () => {
    const { foe, run, state } = arena();
    run(.6, "companion", -3, 8);
    foe.x = -2.6;
    run(.1, "q");
    run(.4);
    run(.92, "primary", -4, 15);
    expect(state.projectiles[0]?.disc?.address).toEqual({ x: foe.x, z: foe.z });
  });

  it("Disassemble magnetises the enemies where he left, not those far from it", () => {
    const near = arena();
    near.foe.x = -2.6;
    near.run(.6, "mobility", -4, 10);
    expect(near.hero.z).toBeGreaterThan(8);
    expect(hasStatus(near.foe, "magnet")).toBe(true);
    const far = arena();
    far.run(.6, "mobility", -4, 10);
    expect(far.hero.z).toBeGreaterThan(8);
    expect(hasStatus(far.foe, "magnet")).toBe(false);
  });

  it("Flux Gate is a wider field that magnetises enemies and shields him as he walks through", () => {
    const { hero, foe, run, state } = arena();
    run(.68, "e", 1, 4.5, true);
    expect(hero.energy).toBe(rules.energy.max - rules.energy.exCost);
    expect(state.firewalls[0]?.halfLength).toBe(3.5);
    expect(hasStatus(foe, "ground")).toBe(true);
    expect(hasStatus(foe, "magnet")).toBe(true);
    expect(statusOf(foe, "shield")).toBeUndefined();
    expect(hasStatus(hero, "shield")).toBe(false);
    hero.x = 1;
    hero.z = 2;
    run(.05);
    expect(statusOf(hero, "shield")?.amount).toBe(10);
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

  it("grounds only on first contact with the same field", () => {
    const { foe, run, state } = arena();
    run(.68, "e", 1);
    expect(hasStatus(foe, "ground")).toBe(true);
    expect(hasStatus(foe, "slow")).toBe(true);
    run(1.6);
    expect(state.firewalls).toHaveLength(1);
    expect(hasStatus(foe, "ground")).toBe(false);
  });

  it("sends five harmless discs out and pays the full root hit just once", () => {
    const { foe, run, state } = arena(), hp = foe.hp;
    foe.x = -2.4;
    run(1.7, "ultimate");
    expect(state.projectiles).toHaveLength(5);
    expect(foe.hp).toBe(hp);
    run(.58);
    expect(hp - foe.hp).toBe(30 + 4 * 8);
    expect(hasStatus(foe, "root")).toBe(true);
  });
});
