import { describe, expect, it } from "vitest";
import { rules, solara, type Ability, type AbilitySlot } from "@smash/content";
import { TICK_DT, champions, companionOf, createMatch, emptyInput, isImmaterial, isReady, powerReady, step, statusOf, type SimEvent } from "./index.ts";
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
  it("does not heal off champions or the orb", () => {
    for (const orb of [false, true]) {
      const { a, foe, ctx, cast } = scene();
      a.hp -= 15;
      if (!orb) foe.z = 2.5;
      if (orb) Object.assign(ctx.state.orb, { alive: true, hp: 100, maxHp: 100, x: 0, z: 3 });
      cast("primary", foe, 0.65);
      expect(a.hp).toBe(175);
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
    expect(a.hp).toBe(175);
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

  it("blooms at the cursor, healing herself and allies once without hitting enemies", () => {
    const { a, ally, foe, cast, run } = scene();
    ally.z = 2;
    a.hp -= 20;
    ally.hp -= 17;
    const events = cast("secondary", { x: 0, z: 3 }, 0.2);
    expect(a.hp).toBe(170);
    events.push(...run(0.2));
    expect(events.find(e => e.t === "groundBurst")).toMatchObject({ radius: 2.5 });
    expect(events.some(e => e.t === "projectileSpawn")).toBe(false);
    expect(foe.hp).toBe(foe.maxHp);
    expect(a.hp).toBe(181);
    expect(ally.hp).toBe(ally.maxHp - 6);
    expect(a.cooldowns.secondary).toBeGreaterThan(4.7);
  });
  it.each([false, true])("only a full hold expands the bloom and charges its cost (%s)", full => {
    const { a, s, ally, cast, run } = scene();
    ally.hp -= 35;
    s.held = ["secondary"];
    const aim = { x: 3.3, z: -2 };
    cast("secondary", aim, 0.5);
    expect(a.hp).toBe(190);
    if (!full) s.held = [];
    const burst = run(0.5).find(e => e.t === "groundBurst");
    expect(burst?.radius).toBe(full ? 3.5 : 2.5);
    expect(ally.hp).toBe(ally.maxHp - (full ? 13 : 35));
    expect(a.hp).toBe(full ? 180 : 190);
  });
  it("pays from the disc and converts only excess healing into a temporary shield", () => {
    const { a, s, pet, ally, cast, run } = scene();
    cast("companion", { x: 2, z: 5 }, 0.35);
    ally.z = 2;
    ally.hp -= 21;
    s.held = ["secondary"];
    cast("secondary", a, 1);
    expect(pet.hp).toBe(25);
    expect(a.hp).toBe(190);
    expect(statusOf(a, "shield")?.amount).toBe(7);
    expect(statusOf(ally, "shield")?.amount).toBe(1);
    run(2);
    expect(statusOf(ally, "shield")).toBeUndefined();
  });
  it("preserves a stronger shield and clamps the bloom to its range", () => {
    const { a, cast, run } = scene();
    cast("q", a, 0.3);
    cast("secondary", a, 0.4);
    expect(statusOf(a, "shield")?.amount).toBe(18);
    run(5);
    const burst = cast("secondary", { x: 16, z: 5 }, 0.4).find(e => e.t === "groundBurst");
    expect(burst?.x).toBeCloseTo(9);
  });
  it("splits damage equally for 2.5 seconds and checks disc range on each hit", () => {
    const { a, ally, foe, ctx, pet, cast, run } = scene();
    cast("companion", { x: 3, z: 5 }, 0.35);
    cast("q", ally, 0.1);
    hurt(ctx, ally, 40, foe);
    expect(pet.hp).toBe(15);
    expect(a.hp).toBe(a.maxHp);
    a.x = -2;
    run(2.2);
    hurt(ctx, ally, 20, foe);
    expect(pet.hp).toBe(15);
    expect(a.hp).toBe(a.maxHp - 10);
    expect(ally.hp).toBe(ally.maxHp - 30);
    run(0.3);
    hurt(ctx, ally, 20, foe);
    expect(ally.hp).toBe(ally.maxHp - 50);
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
    expect(a.hp).toBe(175);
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
    expect(ally.hp).toBe(ally.maxHp - 37);
  });
  it("shields herself and blinds only when the marker bursts", () => {
    const { a, foe, cast, run } = scene();
    cast("q", a, 0.3);
    expect(statusOf(a, "shield")?.amount).toBe(18);
    cast("e", foe, 0.7);
    expect(statusOf(foe, "blind")).toBeUndefined();
    run(0.3);
    expect(statusOf(foe, "blind")?.amount).toBe(2.5);
    expect(foe.hp).toBe(foe.maxHp - 10);
  });
  describe("Sunrise: a dash through bodies", () => {
    const rise = solara.abilities.mobility as Extract<Ability, { kind: "scurry" }>;
    const through = rise.through!;

    it("strikes an enemy it goes through once, arms the hammer, and does not come back", () => {
      const { a, foe, ally, cast } = scene();
      ally.x = 10;
      const ev = cast("mobility", { x: 0, z: -1 }, 0.5);
      expect(foe.hp).toBe(foe.maxHp - through.onHit.damage);
      expect(a.z).toBeLessThan(foe.z);
      expect(powerReady(a)).toBe(true);
      expect(a.cooldowns.mobility).toBeGreaterThan(rise.cooldown - 0.6);
      expect(ev.filter((e) => e.t === "passThrough")).toMatchObject([{ target: foe.id, who: "foe", again: false }]);
    });

    it("through an ally heals both, comes back at once, and again off the same ally only after a while", () => {
      const { a, foe, ally, cast, run } = scene();
      foe.x = 10;
      Object.assign(ally, { x: 0, z: 2 });
      a.hp -= 30;
      ally.hp -= 30;
      cast("mobility", { x: 0, z: -1 }, 0.5);
      expect([a.hp, ally.hp]).toEqual([a.maxHp - 22, ally.maxHp - 22]);
      expect(a.cooldowns.mobility).toBe(0);
      expect(powerReady(a)).toBe(true);
      cast("mobility", { x: 0, z: 5 }, 0.5);
      expect([a.hp, ally.hp]).toEqual([a.maxHp - 14, ally.maxHp - 14]);
      expect(a.cooldowns.mobility).toBeGreaterThan(rise.cooldown - 0.6);
      run(rise.cooldown);
      ally.hp = ally.maxHp;
      cast("mobility", { x: 0, z: -1 }, 0.5);
      expect(a.cooldowns.mobility).toBe(0);
    });

    it("her disc standing on the way is an ally to it: in a duel it heals her and gives the dash back; the disc is not touched", () => {
      const { a, foe, ally, pet, cast } = scene();
      foe.x = 10;
      ally.x = -10;
      cast("companion", { x: 0, z: 2 }, 0.5);
      expect(pet.mode).toBe("stand");
      a.hp -= 30;
      const ev = cast("mobility", { x: 0, z: -1 }, 0.5);
      expect(a.hp).toBe(a.maxHp - 22);
      expect(pet.hp).toBe(pet.maxHp);
      expect(a.cooldowns.mobility).toBe(0);
      expect(ev.filter((e) => e.t === "passThrough")).toMatchObject([{ target: pet.id, who: "companion", again: true }]);
    });

    it("heals her once however many friends it goes through, and the orb arms the hammer as an enemy does", () => {
      const { a, foe, ally, pet, ctx, cast } = scene();
      foe.x = 10;
      cast("companion", { x: 0, z: 2.5 }, 0.5);
      Object.assign(ally, { x: 0, z: 0.8 });
      a.hp -= 30;
      cast("mobility", { x: 0, z: -2 }, 0.5);
      expect(a.hp).toBe(a.maxHp - 22);
      expect(a.gaveBack?.map((g) => g.id).sort()).toEqual([ally.id, pet.id].sort());
      a.weapon.power = null;
      Object.assign(a, { x: 0, z: 5 });
      Object.assign(ctx.state.orb, { alive: true, hp: 100, maxHp: 100, x: 0, z: 2.5 });
      Object.assign(ally, { x: 10, z: -4 });
      cast("mobility", { x: 0, z: 0 }, 0.5);
      expect(ctx.state.orb.hp).toBe(90);
      expect(powerReady(a)).toBe(true);
    });

    it("is out of reach between its ends", () => {
      const { a, foe, ctx, cast, run } = scene();
      foe.x = 10;
      cast("mobility", { x: 0, z: -2 }, 0.1);
      expect(isImmaterial(a)).toBe(true);
      hurt(ctx, a, 40, foe);
      expect(a.hp).toBe(a.maxHp);
      run(0.4);
      expect(isImmaterial(a)).toBe(false);
    });

    it("EX: further, slows whom it goes through, shields her and the friend on the way", () => {
      const { a, foe, ally, cast } = scene();
      Object.assign(ally, { x: 0, z: 3 });
      cast("mobility", { x: 0, z: -6 }, 0.7, true);
      expect(a.z).toBeCloseTo(-5, 0);
      expect(statusOf(foe, "slow")).toBeDefined();
      expect(statusOf(a, "shield")?.amount).toBe(14);
      expect(statusOf(ally, "shield")?.amount).toBe(14);
      expect(a.energy).toBeLessThan(100);
    });

    it("the armed hammer winds up longer, hits harder and stuns, once", () => {
      const { a, foe, cast, run } = scene();
      a.weapon.power = "mobility";
      foe.z = 2.8;
      cast("primary", foe, 0.45);
      expect(foe.hp).toBe(foe.maxHp);
      run(0.1);
      expect(foe.hp).toBe(foe.maxHp - 22);
      expect(statusOf(foe, "stun")).toBeDefined();
      expect(powerReady(a)).toBe(false);
      run(1);
      cast("primary", foe, 0.4);
      expect(foe.hp).toBe(foe.maxHp - 34);
    });
  });

  it("holds two Blooms, one coming back at a time", () => {
    const { a, cast, run } = scene();
    cast("secondary", a, 0.8);
    expect(isReady(a, "secondary")).toBe(true);
    cast("secondary", a, 0.8);
    expect(isReady(a, "secondary")).toBe(false);
    run(5);
    expect(isReady(a, "secondary")).toBe(true);
    expect(a.spent.secondary).toBe(1);
  });
  it("expands from the release point, healing each ally once and never refunding the caster", () => {
    const { a, foe, ally, ctx, cast, run } = scene();
    hurt(ctx, ally, 60, foe);
    ally.x = -4;
    ally.z = 1; // Off the shove line so the enemy cannot push the ally past the wave.
    cast("ultimate", foe, 0.7);
    expect(a.dawn).toBeUndefined();
    run(0.1);
    expect(a.hp).toBe(160);
    expect(statusOf(a, "shield")?.amount).toBe(23);
    expect(foe.hp).toBe(foe.maxHp);
    a.x = 8;
    run(0.38);
    expect(foe.hp).toBe(foe.maxHp - 30);
    expect(ally.hp).toBe(ally.maxHp - 60 + 32);
    expect(a.dawn).toBeUndefined();
  });
  it("can release Dawn at one health inside the disc, spending only the disc", () => {
    const { a, pet, foe, cast } = scene();
    cast("companion", { x: 2, z: 5 }, 0.35);
    a.hp = 1;
    a.energy = 100;
    cast("ultimate", foe, 0.8);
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
    expect(ally.hp).toBe(ally.maxHp - 24);
  });
});
