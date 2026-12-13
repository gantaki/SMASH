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
    expect(hp - foe.hp).toBe(6);
    expect(state.projectiles[0]?.disc?.phase).toBe("pause");
    run(.58);
    expect(hp - foe.hp).toBe(10);
    expect(statusOf(hero, "shield")?.amount).toBe(20);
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

  it("routes an unlocked disc to the EX departure point", () => {
    const { run, state, hero } = arena();
    run(.79, "secondary");
    run(.73, "mobility", -4, 9, true);
    expect(hero.z).toBeGreaterThan(8);
    expect(state.projectiles[0]?.disc?.address).toEqual({ x: -4, z: 4.5 });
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
