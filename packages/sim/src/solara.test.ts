import { describe, expect, it } from "vitest";
import { rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, champions, companionOf, createMatch, emptyInput, step, statusOf, type SimEvent } from "./index.ts";
import { hurt } from "./combat.ts";
import { createRng } from "./rng.ts";

function scene() {
  const players = ["solara", "pyra", "grakk", "cairn"].map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const s = inputs[0]!;
  function run(seconds: number) {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      events.push(...step(state, inputs));
      s.press = [];
      s.ex = [];
    }
    return events;
  }
  run(rules.countdown + 0.1);
  const units = champions(state);
  const a = units[0]!,
    foe = units[1]!,
    ally = units[2]!;
  const pet = companionOf(state, a)!;
  [
    [0, 5],
    [0, 1],
    [0, -2],
    [-12, -8],
  ].forEach(([x, z], i) => Object.assign(units[i]!, { x, z }));
  a.energy = 100;
  const ctx = { state, events: [] as SimEvent[], dt: TICK_DT, rng: createRng(5) };
  function cast(slot: AbilitySlot, t: { x: number; z: number }, seconds: number, ex = false) {
    s.press = [slot];
    s.ex = ex ? [slot] : [];
    s.aim = { x: t.x, z: t.z };
    return run(seconds);
  }
  return { a, foe, ally, pet, ctx, s, run, cast };
}

describe("Solara", () => {
  it("heals off a champion but not the orb", () => {
    for (const orb of [false, true]) {
      const { a, foe, ctx, cast } = scene();
      a.hp -= 15;
      if (!orb) foe.z = 2.5;
      if (orb) Object.assign(ctx.state.orb, { alive: true, hp: 100, maxHp: 100, x: 0, z: 3 });
      cast("primary", foe, 0.65);
      expect(a.hp).toBe(orb ? 175 : 178);
      expect(foe.hp).toBe(foe.maxHp - (orb ? 0 : 12));
      if (orb) expect(ctx.state.orb.hp).toBe(88);
    }
  });
  it("sweeps two champions in front in one beat without launching a shot", () => {
    const { a, foe, ally, ctx, cast, run } = scene();
    const other = champions(ctx.state)[3]!;
    a.hp -= 15;
    Object.assign(foe, { x: -1.4, z: 3.1 });
    Object.assign(other, { x: 1.4, z: 3.1 });
    const events = cast("primary", { x: 0, z: 1 }, 0.2);
    expect(foe.hp).toBe(foe.maxHp);
    events.push(...run(0.3));
    expect(events.some((e) => e.t === "projectileSpawn")).toBe(false);
    expect(events.filter((e) => e.t === "meleeHit")).toHaveLength(2);
    expect(foe.hp).toBe(foe.maxHp - 12);
    expect(other.hp).toBe(other.maxHp - 12);
    expect(a.hp).toBe(181);
    expect(ally.hp).toBe(ally.maxHp);
  });

  it("misses a distant enemy and a nearby enemy behind her", () => {
    const { a, foe, ctx, cast } = scene();
    const other = champions(ctx.state)[3]!;
    Object.assign(other, { x: 0, z: 7 });
    a.hp -= 15;
    const events = cast("primary", foe, 0.65);
    expect(events.some((e) => e.t === "projectileSpawn" || e.t === "meleeHit")).toBe(false);
    expect(foe.hp).toBe(foe.maxHp);
    expect(other.hp).toBe(other.maxHp);
    expect(a.hp).toBe(175);
  });

  it("passes through an enemy to heal the first ally, paying on release only", () => {
    for (const charged of [false, true]) {
      const { a, foe, ally, cast, s, run } = scene();
      ally.hp -= 35;
      if (charged) s.held = ["secondary"];
      cast("secondary", ally, 0.5);
      expect(a.hp).toBe(190);
      run(0.7);
      expect(ally.hp).toBe(ally.maxHp - (charged ? 5 : 21));
      expect(a.hp).toBe(charged ? 180 : 190);
      expect(foe.hp).toBe(foe.maxHp);
    }
  });
  it("can aim at her feet, and spends health even on a miss", () => {
    const { a, s, cast, run } = scene();
    a.hp -= 30;
    cast("secondary", a, 0.35);
    expect(a.hp).toBe(174);
    run(4.2);
    s.held = ["secondary"];
    cast("secondary", { x: 9, z: 5 }, 1.2);
    expect(a.hp).toBe(164);
  });
  it("uses the standing disc first, spills onto its owner, and breaks the bond on separation", () => {
    const { a, ally, foe, ctx, pet, cast, run } = scene();
    cast("companion", { x: 2, z: 5 }, 0.35);
    expect(pet.mode).toBe("stand");
    pet.hp = 5;
    cast("q", ally, 0.1);
    hurt(ctx, ally, 40, foe);
    expect(ally.hp).toBe(ally.maxHp - 20);
    expect(pet.dead).toBe(true);
    expect(a.hp).toBe(183);
    ally.x = 11;
    run(0.1);
    expect(ally.cover).toBeUndefined();
  });
  it("redirects only affordable damage, never the last health point", () => {
    const { a, ally, foe, ctx, cast } = scene();
    a.hp = 4;
    cast("q", ally, 0.1);
    hurt(ctx, ally, 40, foe);
    expect(a.hp).toBe(1);
    expect(ally.hp).toBe(ally.maxHp - 35);
  });
  it("shields herself and blinds only when the marker bursts", () => {
    const { a, foe, cast, run } = scene();
    cast("q", a, 0.3);
    expect(statusOf(a, "shield")?.amount).toBe(24);
    cast("e", foe, 0.45);
    expect(statusOf(foe, "blind")).toBeUndefined();
    run(0.3);
    expect(statusOf(foe, "blind")?.amount).toBe(2.5);
    expect(foe.hp).toBe(foe.maxHp - 10);
  });
  it.each([false, true])("heals on landing and adds protection only on EX (%s)", (ex) => {
    const { a, foe, ally, cast } = scene();
    a.hp -= 20;
    ally.x = 2;
    ally.z = 1;
    cast("mobility", { x: 0, z: 2 }, 0.8, ex);
    expect(foe.hp).toBe(foe.maxHp - 8);
    expect(a.hp).toBe(176);
    expect(statusOf(ally, "shield")?.amount).toBe(ex ? 16 : undefined);
    expect(a.cooldowns.mobility).toBeGreaterThan(6);
    if (ex) expect(foe.z).toBeLessThan(0);
  });
  it("expands from the release point, healing each ally once and never refunding the caster", () => {
    const { a, foe, ally, ctx, cast, run } = scene();
    hurt(ctx, ally, 60, foe);
    ally.x = -4;
    ally.z = 1; // Off the shove line so the enemy cannot push the ally past the wave.
    cast("ultimate", foe, 0.76);
    expect(a.hp).toBe(160);
    expect(statusOf(a, "shield")?.amount).toBe(25);
    expect(foe.hp).toBe(foe.maxHp);
    a.x = 8;
    run(0.65);
    expect(foe.hp).toBe(foe.maxHp - 22);
    expect(ally.hp).toBe(ally.maxHp - 60 + rules.healCap.margin);
    expect(a.dawn).toBeUndefined();
  });
  it("can release Dawn at one health inside the disc, spending only the disc", () => {
    const { a, pet, foe, cast } = scene();
    cast("companion", { x: 2, z: 5 }, 0.35);
    a.hp = 1;
    a.energy = 100;
    cast("ultimate", foe, 0.72);
    expect(a.hp).toBe(1);
    expect(pet.hp).toBe(5);
    expect(a.dawn).toBeDefined();
  });
  it("keeps the energy if the disc is destroyed during the wind-up", () => {
    const { a, pet, ctx, foe, cast, run } = scene();
    cast("companion", { x: 2, z: 5 }, 0.35);
    a.hp = 25;
    a.energy = 100;
    cast("ultimate", foe, 0.32);
    expect(a.cast).toBeTruthy();
    hurt(ctx, pet, 50, foe);
    run(0.45);
    expect(pet.respawn).toBeGreaterThan(0);
    expect(a.dawn).toBeUndefined();
    expect(a.energy).toBe(100);
    expect(a.hp).toBe(25);
  });
  it("uses the small heal if fully charging would spend the last health point", () => {
    const { a, s, ally, cast } = scene();
    a.hp = 10;
    ally.hp -= 35;
    s.held = ["secondary"];
    cast("secondary", ally, 1.3);
    expect(a.hp).toBe(10);
    expect(ally.hp).toBe(ally.maxHp - 21);
  });
});
