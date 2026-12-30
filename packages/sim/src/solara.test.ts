import { describe, expect, it } from "vitest";
import { rules, solara, type Ability, type AbilitySlot, type LeapAbility, type ProjectileAbility } from "@smash/content";
import { TICK_DT, champions, companionOf, createMatch, emptyInput, isImmaterial, isReady, powerReady, step, statusOf, type SimEvent } from "./index.ts";
import { hurt } from "./combat.ts";
import { lyingWeapon } from "./projectiles.ts";
import { createRng } from "./rng.ts";
import { setStatus } from "./status.ts";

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
  it.each([false, true])("only a full hold expands the bloom, and neither costs health (%s)", full => {
    const { a, s, ally, cast, run } = scene();
    ally.hp -= 35;
    s.held = ["secondary"];
    const aim = { x: 3.3, z: -2 };
    cast("secondary", aim, 0.5);
    if (!full) s.held = [];
    const burst = run(0.5).find(e => e.t === "groundBurst");
    expect(burst?.radius).toBe(full ? 3.5 : 2.5);
    expect(ally.hp).toBe(ally.maxHp - (full ? 13 : 35));
    expect(a.hp).toBe(190);
  });
  it("heals her standing disc with the bloom, without a shield, and turns only a champion's excess into one", () => {
    const { a, s, pet, ally, cast, run } = scene();
    cast("companion", { x: 2, z: 5 }, 0.35);
    pet.hp = 5;
    ally.z = 2;
    ally.hp -= 21;
    s.held = ["secondary"];
    cast("secondary", a, 1);
    expect(pet.hp).toBe(27);
    expect(statusOf(pet, "shield")).toBeUndefined();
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
  it("links an ally for 2.5 seconds: every hit on them is 40% less, and nobody pays for it", () => {
    const { a, ally, foe, ctx, cast, run } = scene();
    cast("q", ally, 0.1);
    hurt(ctx, ally, 40, foe);
    expect(ally.hp).toBe(ally.maxHp - 24);
    expect(a.hp).toBe(a.maxHp);
    run(2.6);
    hurt(ctx, ally, 20, foe);
    expect(ally.hp).toBe(ally.maxHp - 44);
  });
  it("breaks the link on separation", () => {
    const { ally, cast, run } = scene();
    cast("q", ally, 0.1);
    expect(ally.cover).toBeDefined();
    ally.x = 11;
    run(0.1);
    expect(ally.cover).toBeUndefined();
  });

  describe("Second Sun: a disc that shares the hurt", () => {
    const disc = solara.companion!;

    it("takes half of what hurts her and an ally near it, off its own health, and nothing from beyond its reach", () => {
      const { a, ally, foe, ctx, pet, cast } = scene();
      cast("companion", { x: 2, z: 3 }, 0.5);
      expect(pet.mode).toBe("stand");
      Object.assign(ally, { x: 4, z: 1 });
      hurt(ctx, ally, 20, foe);
      hurt(ctx, a, 12, foe);
      expect([ally.maxHp - ally.hp, a.maxHp - a.hp, pet.maxHp - pet.hp]).toEqual([10, 6, 16]);
      ally.x = 7;
      hurt(ctx, ally, 20, foe);
      expect(ally.maxHp - ally.hp).toBe(30);
      expect(pet.maxHp - pet.hp).toBe(16);
      expect(ctx.events.filter((e) => e.t === "discShare")).toMatchObject([{ unit: pet.id, target: ally.id, amount: 10 }, { target: a.id, amount: 6 }]);
    });

    it("does not link an enemy, nor while it is on its way", () => {
      const { a, foe, ally, ctx, pet, cast, run } = scene();
      cast("companion", { x: 0, z: 1 }, TICK_DT);
      expect(pet.mode).toBe("go");
      hurt(ctx, a, 10, foe);
      expect(a.maxHp - a.hp).toBe(10);
      run(0.5);
      hurt(ctx, foe, 10, ally);
      expect(foe.maxHp - foe.hp).toBe(10);
      expect(pet.hp).toBe(pet.maxHp);
    });

    it("shares only what gets past a shield", () => {
      const { a, foe, ctx, pet, cast } = scene();
      cast("companion", { x: 2, z: 5 }, 0.5);
      setStatus(a, "shield", { time: 3, amount: 10 });
      hurt(ctx, a, 30, foe);
      expect(a.maxHp - a.hp).toBe(10);
      expect(pet.maxHp - pet.hp).toBe(10);
    });

    it("broken by its share, it leaves the rest on whoever was hit, pays whoever broke it, and adds no wait to its button", () => {
      const { a, ally, foe, ctx, pet, cast, run } = scene();
      cast("companion", { x: 2, z: 5 }, 0.5);
      pet.hp = 5;
      ally.x = 10;
      foe.energy = 0;
      hurt(ctx, a, 40, foe);
      expect(pet.dead).toBe(true);
      expect(a.maxHp - a.hp).toBe(35);
      expect(foe.energy).toBeGreaterThan(rules.companion.killEnergy);
      const wait = a.cooldowns.companion;
      expect(pet.respawn).toBe(0);
      expect(wait).toBeLessThanOrEqual(solara.abilities.companion!.cooldown);
      run(wait + 0.1);
      expect(cast("companion", { x: 2, z: 5 }, 0.5).some((e) => e.t === "companionStand")).toBe(true);
      expect(pet.hp).toBe(disc.hp);
    });

    it("struck down by an enemy, it is no different", () => {
      const { foe, ctx, pet, cast } = scene();
      cast("companion", { x: 2, z: 5 }, 0.5);
      hurt(ctx, pet, 50, foe);
      expect(pet.dead).toBe(true);
      expect(pet.respawn).toBe(0);
    });

    it("beside an ally's link both work: less first, then shared", () => {
      const { ally, foe, ctx, pet, cast } = scene();
      ally.z = 2;
      cast("companion", { x: 2, z: 4 }, 0.5);
      cast("q", ally, 0.1);
      hurt(ctx, ally, 20, foe);
      expect(ally.maxHp - ally.hp).toBeCloseTo(6);
      expect(pet.maxHp - pet.hp).toBeCloseTo(6);
    });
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

    it("her disc standing on the way is healed, and gives her nothing", () => {
      const { a, foe, ally, pet, cast } = scene();
      foe.x = 10;
      ally.x = -10;
      cast("companion", { x: 0, z: 2 }, 0.5);
      pet.hp = 10;
      a.hp -= 30;
      const ev = cast("mobility", { x: 0, z: -1 }, 0.5);
      expect(pet.hp).toBe(18);
      expect(a.hp).toBe(a.maxHp - 30);
      expect(a.cooldowns.mobility).toBeGreaterThan(0);
      expect(powerReady(a)).toBe(false);
      expect(ev.filter((e) => e.t === "passThrough")).toMatchObject([{ target: pet.id, who: "companion", again: false }]);
    });

    it("heals her once however many friends it goes through, and the orb arms the hammer as an enemy does", () => {
      const { a, foe, ally, ctx, cast } = scene();
      const second = champions(ctx.state)[3]!;
      foe.x = 10;
      Object.assign(second, { x: 0, z: 2.8, team: a.team });
      Object.assign(ally, { x: 0, z: 0.8 });
      a.hp -= 30;
      cast("mobility", { x: 0, z: -2 }, 0.5);
      expect(a.hp).toBe(a.maxHp - 22);
      expect(a.gaveBack?.map((g) => g.id).sort()).toEqual([ally.id, second.id].sort());
      a.weapon.power = null;
      Object.assign(a, { x: 0, z: 5 });
      Object.assign(ctx.state.orb, { alive: true, hp: 100, maxHp: 100, x: 0, z: 2.5 });
      Object.assign(ally, { x: 10, z: -4 });
      Object.assign(second, { x: 10, z: -6 });
      cast("mobility", { x: 0, z: 0 }, 0.5);
      expect(ctx.state.orb.hp).toBe(90);
      expect(powerReady(a)).toBe(true);
    });

    it("goes through the orb and an enemy's cover, and comes out clear of the orb when it ends in it", () => {
      const { a, foe, ally, ctx, cast, run } = scene();
      foe.x = ally.x = -10;
      const { orb } = ctx.state;
      Object.assign(orb, { alive: true, hp: 100, maxHp: 100, x: 0, z: 2, vx: 0, vz: 0 });
      cast("mobility", { x: 0, z: -1.5 }, 0.5);
      expect(a.z).toBeCloseTo(-1.5, 1);
      Object.assign(a, { x: 0, z: 5 });
      Object.assign(orb, { x: 0, z: 1, vx: 0, vz: 0 });
      a.cooldowns.mobility = 0;
      cast("mobility", { x: 0, z: 1.2 }, 0.5);
      run(0.1);
      expect(Math.hypot(a.x - orb.x, a.z - orb.z)).toBeGreaterThanOrEqual(a.radius + orb.radius - 0.02);
    });

    it("is out of reach from its first tick to its last", () => {
      const { a, foe, ctx, cast, run } = scene();
      foe.x = 10;
      cast("mobility", { x: 0, z: -2 }, TICK_DT);
      while (a.scurry) {
        expect(isImmaterial(a)).toBe(true);
        hurt(ctx, a, 40, foe);
        run(TICK_DT);
      }
      expect(a.hp).toBe(a.maxHp);
      expect(isImmaterial(a)).toBe(false);
    });

    it("EX, Sunfall: up out of reach, down with a blow that throws them from the landing, for half the bar", () => {
      const { a, foe, ally, cast, run } = scene();
      ally.x = -10;
      const ev = cast("mobility", { x: 0, z: 2 }, 0.5, true);
      expect(a.leap).toBeTruthy();
      expect(isImmaterial(a)).toBe(true);
      expect(a.energy).toBe(50);
      ev.push(...run(0.4));
      expect(a.z).toBeCloseTo(2, 0);
      expect(foe.hp).toBe(foe.maxHp - 20);
      run(0.4);
      expect(foe.z).toBeCloseTo(-2, 0);
      expect(powerReady(a)).toBe(false);
      a.cooldowns.mobility = 0;
      a.energy = 49;
      expect(isReady(a, "mobility", true)).toBe(false);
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

  describe("Comet (EX of Solar Bloom)", () => {
    const comet = solara.abilities.secondary!.ex as ProjectileAbility;
    const { lies } = comet.thrown!;
    const phases = (ev: SimEvent[]) => ev.filter((e) => e.t === "discPhase").map((e) => e.phase).filter((p) => p !== "lie");

    it("strikes on the way out, lies at the cursor, and comes back on its own, throwing them toward her", () => {
      const { a, foe, ally, ctx, cast, run } = scene();
      ally.x = -10;
      cast("secondary", { x: 0, z: -2 }, 0.75, true);
      expect(a.energy).toBe(75 + 12 * rules.energy.perDamage);
      expect(a.spent.secondary).toBe(1);
      expect(foe.hp).toBe(foe.maxHp - 12);
      expect(foe.z).toBeCloseTo(1);
      const lying = lyingWeapon(ctx.state, a)!;
      expect(lying.z).toBeCloseTo(-2, 1);
      expect(phases(run(lies - 0.4))).toEqual([]);
      // She has moved meanwhile: it goes to where she is.
      Object.assign(a, { x: 0, z: 7 });
      expect(phases(run(1))).toEqual(["return", "catch"]);
      expect(foe.hp).toBe(foe.maxHp - 26);
      expect(foe.z).toBeCloseTo(1 + comet.thrown!.onHit.knockback!.distance, 0);
      expect(ctx.state.projectiles).toHaveLength(0);
    });

    it("leaves her without a swing and a second throw until it is back; the Bloom's other charge is hers", () => {
      const { a, foe, ally, cast, run } = scene();
      foe.x = 10;
      a.hp -= 40;
      cast("secondary", { x: 0, z: -2 }, 0.8, true);
      expect(a.unarmed).toBe(true);
      const fired = [...cast("primary", { x: 0, z: 2 }, 0.5), ...cast("secondary", { x: 0, z: 0 }, 0.5, true)];
      expect(fired.filter((e) => e.t === "abilityFire")).toHaveLength(0);
      Object.assign(ally, { x: 1, z: 4 });
      const hp = a.hp;
      cast("secondary", a, 0.4);
      expect(a.hp).toBe(hp + 11);
      run(1.5);
      expect(a.unarmed).toBeUndefined();
      expect(cast("primary", { x: 0, z: 2 }, 0.5).some((e) => e.t === "abilityFire")).toBe(true);
    });

    it("a dash through it as it lies takes it up: a heal, the dash again, the hammer armed", () => {
      const { a, foe, ally, ctx, cast } = scene();
      foe.x = 10;
      ally.x = -10;
      a.hp -= 40;
      cast("secondary", { x: 0, z: 1 }, 0.8, true);
      const hp = a.hp;
      const ev = cast("mobility", { x: 0, z: -1 }, 0.5);
      expect(ev.filter((e) => e.t === "passThrough")).toMatchObject([{ who: "weapon", again: true }]);
      expect(a.hp).toBe(hp + 8);
      expect(a.cooldowns.mobility).toBe(0);
      expect(powerReady(a)).toBe(true);
      expect(a.unarmed).toBeUndefined();
      expect(ctx.state.projectiles).toHaveLength(0);
    });

    it("stays where it lies when she leaps (Sunfall), and flies back to where she came down", () => {
      const { a, foe, ctx, cast, run } = scene();
      foe.x = 10;
      cast("secondary", { x: 0, z: -2 }, 0.8, true);
      cast("mobility", { x: 4, z: 5 }, 0.4, true);
      expect(a.leap).toBeTruthy();
      expect(a.unarmed).toBe(true);
      expect(lyingWeapon(ctx.state, a)).toBeDefined();
      expect(phases(run(2.5))).toEqual(["return", "catch"]);
      expect(a.unarmed).toBeUndefined();
    });

    it("falls before a wall, and flies back through it", () => {
      const { a, foe, ally, ctx, cast, run } = scene();
      foe.x = -10;
      ally.x = -10;
      // The test ground's concrete wall stands at x = 8 for z in [-3, 3].
      Object.assign(a, { x: 3, z: 2 });
      cast("secondary", { x: 12, z: 2 }, 0.9, true);
      const lying = lyingWeapon(ctx.state, a)!;
      expect(lying.x).toBeLessThan(8);
      expect(lying.x).toBeGreaterThan(5);
      Object.assign(a, { x: 12, z: 2 });
      expect(phases(run(2.5))).toEqual(["return", "catch"]);
    });

    it("a raised shield stops it where it is, and it still comes back", () => {
      const { a, foe, ally, ctx, cast, run } = scene();
      foe.x = 10;
      Object.assign(ally, { x: 0, z: 0, team: 1, face: 0 });
      setStatus(ally, "block", { time: 3, slot: "q" });
      ally.aim = { x: 0, z: 5 };
      cast("secondary", { x: 0, z: -4 }, 0.7, true);
      expect(ally.hp).toBe(ally.maxHp);
      expect(lyingWeapon(ctx.state, a)!.z).toBeGreaterThan(0);
      run(2.5);
      expect(a.unarmed).toBeUndefined();
    });

    it("is in her hand again if she falls or it is swallowed", () => {
      for (const how of ["dead", "gone"] as const) {
        const { a, foe, ally, ctx, cast, run } = scene();
        foe.x = 10;
        cast("secondary", { x: 0, z: -2 }, 0.8, true);
        if (how === "dead") hurt(ctx, a, 999, ally.team === a.team ? foe : ally);
        else ctx.state.projectiles = [];
        run(0.1);
        expect(ctx.state.projectiles).toHaveLength(0);
        expect(a.unarmed).toBeUndefined();
      }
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
  it("Sunfall lands where the cursor is as its wind-up ends", () => {
    const { a, foe, s, cast, run } = scene();
    foe.x = 10;
    cast("mobility", { x: 0, z: 0 }, 0.1, true);
    s.aim = { x: -4, z: 5 };
    run(1);
    expect(a.x).toBeCloseTo(-4, 1);
    expect(a.z).toBeCloseTo(5, 1);
  });

  describe("Second Dawn: a flight to an ally", () => {
    const dawn = solara.abilities.ultimate as LeapAbility;
    const flight = dawn.castTime! + dawn.duration + 2 * TICK_DT;

    it("goes to the ally nearest the cursor, however far, and comes down beside them out of reach on the way", () => {
      const { a, foe, ally, ctx, cast, run } = scene();
      foe.x = 10;
      Object.assign(a, { x: 0, z: 13 });
      // (A wooden barrier of the test ground stands between them, against the ally's back: she comes down on their side of it.)
      Object.assign(ally, { x: 0, z: -7.6 });
      cast("ultimate", { x: 1, z: -4 }, dawn.castTime! + 0.1);
      expect(a.leap).toBeTruthy();
      expect(isImmaterial(a)).toBe(true);
      hurt(ctx, a, 40, foe);
      expect(a.hp).toBe(a.maxHp);
      const ev = run(dawn.duration);
      expect(ev.some((e) => e.t === "leapLand")).toBe(true);
      expect(Math.hypot(a.x - ally.x, a.z - ally.z)).toBeCloseTo(a.radius + ally.radius + 0.05, 1);
      expect(a.z).toBeLessThan(-6.5);
      expect(a.energy).toBeLessThan(20);
    });

    it("heals the ally whole beside her, less at the edge, and shields them both alike; her own health costs nothing", () => {
      const { a, foe, ally, ctx, cast } = scene();
      const far = champions(ctx.state)[3]!;
      far.team = a.team;
      foe.x = -11;
      for (const t of [ally, far]) t.hp -= 60;
      Object.assign(ally, { x: 0, z: 0 });
      // The landing is on her side of the ally, 1.45 m from its middle.
      Object.assign(far, { x: 6, z: 1.45 });
      cast("ultimate", ally, flight);
      expect(ally.hp).toBe(ally.maxHp - 45);
      expect(far.hp).toBeCloseTo(far.maxHp - 54, 1);
      for (const t of [a, ally, far]) expect(statusOf(t, "shield")?.amount).toBe(25);
      expect(a.hp).toBe(a.maxHp);
    });

    it("strikes enemies harder and throws them further the nearer they stand", () => {
      const { a, foe, ally, ctx, cast, run } = scene();
      const other = champions(ctx.state)[3]!;
      ally.dead = true;
      Object.assign(foe, { x: -1.4, z: 5 });
      Object.assign(other, { x: 0, z: -1 });
      cast("ultimate", a, flight);
      expect(foe.maxHp - foe.hp).toBe(25);
      expect(other.maxHp - other.hp).toBeCloseTo(10);
      run(0.5);
      expect(foe.x).toBeCloseTo(-6.4, 0);
      expect(other.z).toBeCloseTo(-3.5, 0);
    });

    it("goes up and down on the spot with the cursor on her, or with nobody left to go to", () => {
      for (const alone of [false, true]) {
        const { a, ally, foe, cast } = scene();
        foe.x = 10;
        if (alone) ally.dead = true;
        cast("ultimate", alone ? { x: 0, z: -6 } : { x: 0.5, z: 5.5 }, flight);
        expect(a.leap).toBeNull();
        expect([a.x, a.z]).toEqual([0, 5]);
        expect(statusOf(a, "shield")?.amount).toBe(25);
      }
    });

    it("an ally nearer the cursor than she is wins over her, though she is near it", () => {
      const { a, ally, foe, cast } = scene();
      foe.x = 10;
      Object.assign(ally, { x: 0, z: 2.5 });
      cast("ultimate", { x: 0, z: 3 }, dawn.castTime! + 0.1);
      expect(a.leap!.z1).toBeLessThan(5);
    });

    it("can be cast at one health", () => {
      const { a, cast } = scene();
      a.hp = 1;
      cast("ultimate", a, dawn.castTime! + 0.1);
      expect(a.leap).toBeTruthy();
      expect(a.hp).toBe(1);
    });

    it("leaves a thrown hammer where it lies", () => {
      const { a, foe, ctx, cast } = scene();
      foe.x = 10;
      cast("secondary", { x: 0, z: -2 }, 0.8, true);
      a.energy = 100;
      cast("ultimate", a, dawn.castTime! + 0.1);
      expect(a.leap).toBeTruthy();
      expect(lyingWeapon(ctx.state, a)).toBeDefined();
    });
  });
});
