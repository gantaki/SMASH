// Muran, the glassblower (docs/champions/muran.md): a dome that enemy shots end on and everything else passes, shards
// that gain by flying through it, a flask that is drunk or broken, a shield that shatters, a breath that empties the
// dome, and a Glasshouse nothing breaks.
import { describe, expect, it } from "vitest";
import { cloche, muran, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, companionOf, createMatch, emptyInput, hasStatus, step, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { hurt, knock } from "./combat.ts";
import { statusOf } from "./status.ts";

const { primary: shard, secondary: flask, mobility: glint, q: temper, e: exhale, ultimate: house } = muran.abilities;
const dome = cloche.command;
if (shard?.kind !== "projectile" || !shard.throughGlass || flask?.kind !== "flask" || glint?.kind !== "blink" || !glint.intoGlass || temper?.kind !== "buff" || exhale?.kind !== "cone" || house?.kind !== "glasshouse" || dome.kind !== "dome")
  throw new Error("Muran's kit changed shape");
const shatter = temper.status[0]!.shatter!;

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  ally: ChampionUnit;
  pet: CompanionUnit;
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

// The test ground: the line z = 4.5 is clear from x = -9 to x = 6.
function scene(foe = "pyra"): Scene {
  const players = ["muran", foe, "grakk", "cairn"].map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs: PlayerInput[] = players.map(() => emptyInput());
  const at = (slot: number) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!;
  const s: Scene = {
    state,
    a: at(0),
    b: at(1),
    ally: at(2),
    pet: companionOf(state, at(0))!,
    press(who, slot, x, z, ex = false) {
      inputs[who]!.press = [slot];
      inputs[who]!.aim = { x, z };
      inputs[who]!.ex = ex ? [slot] : [];
    },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        for (const input of inputs) {
          input.press = [];
          input.ex = [];
        }
      }
      return out;
    },
  };
  s.run(rules.countdown + 0.1);
  place(s.a, -7, 4.5);
  place(s.b, 3, 4.5);
  place(s.ally, -12, -6);
  place(at(3), 12, -8);
  return s;
}
const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(ev: SimEvent[], t: T) => ev.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((n, e) => n + e.amount, 0);
const healOf = (ev: SimEvent[], u: { id: number }) => of(ev, "heal").filter((e) => e.unit === u.id).reduce((n, e) => n + e.amount, 0);
/** Puts the dome up over (x, z), standing. */
function raise(s: Scene, x: number, z: number): void {
  s.a.energy = rules.energy.max;
  s.press(0, "companion", x, z);
  s.run(0.8);
  expect(s.pet.mode).toBe("dome");
}

describe("Cloche", () => {
  it("stops an enemy shot from outside at the glass, which takes its damage", () => {
    const s = scene();
    raise(s, -7, 4.5);
    s.press(1, "primary", -7, 4.5);
    const ev = s.run(1);
    expect(of(ev, "glassHit")).toHaveLength(1);
    expect(of(ev, "glassHit")[0]!.x).toBeCloseTo(s.pet.x + dome.radius, 1);
    expect(damageTo(ev, s.a)).toBe(0);
    expect(damageTo(ev, s.pet)).toBeGreaterThan(0);
    expect(hasStatus(s.a, "burn")).toBe(false);
  });

  it("does not stop an enemy who is under it", () => {
    const s = scene();
    raise(s, -7, 4.5);
    place(s.b, -4.5, 4.5);
    s.press(1, "primary", -7, 6.2);
    place(s.a, -7, 6.2);
    const ev = s.run(0.8);
    expect(of(ev, "glassHit")).toHaveLength(0);
    expect(damageTo(ev, s.a)).toBeGreaterThan(0);
  });

  it("stops a shooter who stands against the glass, muzzle inside", () => {
    const s = scene();
    raise(s, -7, 4.5);
    place(s.b, s.pet.x + dome.radius + 0.2, 4.5);
    s.press(1, "primary", -7, 4.5);
    const ev = s.run(0.8);
    expect(of(ev, "glassHit")).toHaveLength(1);
    expect(damageTo(ev, s.a)).toBe(0);
  });

  it("lets its own side's shots out and in", () => {
    const s = scene();
    place(s.ally, -7, 4.5);
    place(s.a, -7, 6.5);
    raise(s, -7, 5);
    s.press(0, "primary", 3, 4.5);
    const ev = s.run(1);
    expect(of(ev, "glassHit")).toHaveLength(0);
    expect(damageTo(ev, s.b)).toBeGreaterThan(0);
  });

  it("breaks when the shots have taken its health, and is gone with its time", () => {
    const s = scene();
    raise(s, -7, 4.5);
    s.pet.hp = 5;
    s.press(1, "primary", -7, 4.5);
    const ev = s.run(1);
    expect(s.pet.dead).toBe(true);
    expect(damageTo(ev, s.a)).toBe(0);
    const t = scene();
    raise(t, -7, 4.5);
    t.run(dome.duration);
    expect(t.pet.dead).toBe(true);
  });

  it("is not shoved by anybody", () => {
    const s = scene();
    raise(s, -7, 4.5);
    const { x, z } = s.pet;
    knock(ctxOf(s.state), s.pet, 1, 0, 4, 0.3, s.b);
    s.run(0.5);
    expect([s.pet.x, s.pet.z]).toEqual([x, z]);
  });

  it("lets a ground strike and a walking enemy through", () => {
    const s = scene("grakk");
    raise(s, -7, 4.5);
    place(s.b, -5.3, 4.5);
    s.press(1, "primary", -7, 4.5);
    expect(damageTo(s.run(0.8), s.a)).toBeGreaterThan(0);
  });
});

describe("Glass Shard", () => {
  it("gains damage and range once by flying out through his own glass", () => {
    const s = scene();
    raise(s, -7, 4.5);
    // Past its plain range, within the longer one.
    place(s.b, -7 + shard.range + 1.5, 4.5);
    s.press(0, "primary", 10, 4.5);
    const ev = s.run(1.2);
    expect(damageTo(ev, s.b)).toBe(shard.onHit.damage + shard.throughGlass!.damage);
    expect(of(ev, "shotBoost")).toHaveLength(1);
  });

  it("is a plain shot without glass", () => {
    const s = scene();
    s.press(0, "primary", 10, 4.5);
    expect(damageTo(s.run(1), s.b)).toBe(shard.onHit.damage);
  });
});

describe("Flask", () => {
  const throwAt = (s: Scene, x: number, z: number) => {
    s.press(0, "secondary", x, z);
    const ev = s.run(flask.castTime! + flask.land + 0.05);
    return ev;
  };
  it("is drunk by the first hurt ally to touch it, once", () => {
    const s = scene();
    place(s.ally, -2, 7);
    hurt(ctxOf(s.state), s.ally, 30, s.b);
    throwAt(s, -2, 4.5);
    expect(s.state.flasks).toHaveLength(1);
    place(s.ally, -2, 4.5);
    const ev = s.run(0.2);
    expect(healOf(ev, s.ally)).toBe(flask.heal);
    expect(s.state.flasks).toHaveLength(0);
  });

  it("is left lying by an ally with nothing to get back, and spilled by an enemy", () => {
    const s = scene();
    place(s.ally, -2, 4.5);
    throwAt(s, -2, 4.5);
    s.run(0.3);
    expect(s.state.flasks).toHaveLength(1);
    place(s.ally, -12, -6);
    place(s.b, -2, 4.5);
    const ev = s.run(0.1);
    expect(of(ev, "flaskEnd")[0]!.how).toBe("spilled");
    expect(healOf(ev, s.ally) + damageTo(ev, s.b)).toBe(0);
  });

  it("broken by his shard, heals his side and hurts enemies and the orb near it; the shard is spent", () => {
    const s = scene();
    place(s.ally, 0, 6.5);
    hurt(ctxOf(s.state), s.ally, 30, s.b);
    place(s.b, 2.2, 4.5);
    Object.assign(s.state.orb, { alive: true, x: 0, z: 2.5, hp: s.state.orb.maxHp });
    throwAt(s, 0, 4.5);
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(1);
    expect(of(ev, "flaskEnd")[0]!.how).toBe("broken");
    expect(healOf(ev, s.ally)).toBe(flask.burst.heal);
    expect(damageTo(ev, s.b)).toBe(flask.burst.onHit.damage);
    expect(s.state.orb.hp).toBe(s.state.orb.maxHp - flask.burst.onHit.damage);
  });

  it("is not broken by an enemy's shot, and the oldest goes past the limit", () => {
    const s = scene();
    throwAt(s, 0, 4.5);
    s.press(1, "primary", -7, 4.5);
    s.run(0.8);
    expect(s.state.flasks).toHaveLength(1);
    const first = s.state.flasks[0]!.id;
    for (const z of [6, 7.5]) {
      s.a.cooldowns.secondary = 0;
      throwAt(s, 0, z);
    }
    expect(s.state.flasks).toHaveLength(flask.maxActive);
    expect(s.state.flasks.some((f) => f.id === first)).toBe(false);
  });
});

describe("Glint", () => {
  it("gives half of its cooldown back under his dome, and nothing outside", () => {
    const s = scene();
    raise(s, -2, 4.5);
    s.press(0, "mobility", -2, 6);
    s.run(0.25);
    expect(s.a.cooldowns.mobility).toBeCloseTo(glint.cooldown * (1 - glint.intoGlass!.refund), 0);
    const t = scene();
    t.press(0, "mobility", -2, 6);
    t.run(0.25);
    expect(t.a.cooldowns.mobility).toBeCloseTo(glint.cooldown, 0);
  });
});

describe("Tempered Glass", () => {
  it("shatters round its bearer when damage breaks it, and not when its time runs out", () => {
    const s = scene();
    place(s.ally, 0, 4.5);
    place(s.b, 1.6, 4.5);
    s.press(0, "q", 0, 4.5);
    s.run(0.1);
    expect(statusOf(s.ally, "shield")?.amount).toBe(temper.status[0]!.amount);
    hurt(ctxOf(s.state), s.ally, 10, s.b);
    const before = s.b.hp;
    const ctx = ctxOf(s.state);
    hurt(ctx, s.ally, 20, s.b);
    expect(before - s.b.hp).toBe(shatter.onHit.damage);
    expect(of(ctx.events, "shatter")).toHaveLength(1);
    const t = scene();
    place(t.b, -5.5, 4.5);
    t.press(0, "q", -7, 4.5);
    expect(damageTo(t.run(temper.status[0]!.duration + 0.5), t.b)).toBe(0);
    expect(hasStatus(t.a, "shield")).toBe(false);
  });

  it("goes on every ally near him as Glassware", () => {
    const s = scene();
    place(s.ally, -4, 4.5);
    s.a.energy = rules.energy.exCost;
    s.press(0, "q", 0, 4.5, true);
    s.run(0.1);
    for (const u of [s.a, s.ally]) expect(statusOf(u, "shield")?.amount).toBe(temper.ex!.kind === "buff" ? temper.ex!.status[0]!.amount : -1);
  });
});

describe("Exhale", () => {
  it("throws whoever is under his dome out of its middle, when the cone reaches the glass", () => {
    const s = scene();
    raise(s, -1, 4.5);
    place(s.a, -7, 4.5);
    place(s.b, 0.5, 4.5);
    s.press(0, "e", -1, 4.5);
    const ev = s.run(0.9);
    expect(of(ev, "glassBlow")).toHaveLength(1);
    expect(damageTo(ev, s.b)).toBe(exhale.onHit.damage);
    expect(s.b.x).toBeCloseTo(0.5 + exhale.onHit.knockback!.distance, 1);
  });

  it("strikes once an enemy who is in the cone and under the dome, and leaves the dome alone facing away from it", () => {
    const s = scene();
    place(s.a, -3, 4.5);
    raise(s, -3, 4.5);
    place(s.b, -1, 4.5);
    s.press(0, "e", 3, 4.5);
    expect(damageTo(s.run(0.6), s.b)).toBe(exhale.onHit.damage);
    const t = scene();
    raise(t, -1, 4.5);
    place(t.a, -7, 4.5);
    place(t.b, 0, 4.5);
    t.press(0, "e", -12, 4.5);
    const ev = t.run(0.6);
    expect(of(ev, "glassBlow")).toHaveLength(0);
    expect(damageTo(ev, t.b)).toBe(0);
  });
});

describe("Glasshouse", () => {
  it("keeps enemy shots out, guards his side and bursts at its end, whether he lives or not", () => {
    const s = scene();
    place(s.b, 4, 4.5);
    place(s.ally, -4, 6);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4, 4.5);
    s.run(house.castTime! + 0.1);
    expect(s.state.glass).toHaveLength(1);
    expect(statusOf(s.ally, "guard")?.amount).toBe(house.status[0]!.amount);
    s.press(1, "primary", -7, 4.5);
    const ev = s.run(1);
    expect(of(ev, "glassHit")).toHaveLength(1);
    expect(damageTo(ev, s.a)).toBe(0);
    place(s.b, 2, 4.5);
    s.a.hp = 1;
    hurt(ctxOf(s.state), s.a, 50, null);
    const end = s.run(house.duration);
    expect(of(end, "glassBurst")).toHaveLength(1);
    expect(damageTo(end, s.b)).toBe(house.blast.onHit.damage);
    expect(s.state.glass).toHaveLength(0);
  });
});

describe("snapshots", () => {
  it("carry domes and flasks: a match copied through JSON goes on the same", () => {
    const s = scene();
    raise(s, -5, 4.5);
    s.press(0, "secondary", 0, 4.5);
    s.run(0.7);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const idle = s.state.config.players.map(() => emptyInput());
    for (let i = 0; i < 120; i++) {
      step(s.state, idle);
      step(copy, idle);
    }
    expect(JSON.stringify(copy)).toBe(JSON.stringify(s.state));
  });
});
