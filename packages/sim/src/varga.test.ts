// Varga, the blood priestess (docs/champions/varga.md): charges drawn by her sickle, blood thrown and drawn back, a lunge
// into a foe, a friend or her bat, a pact that turns blows back, a wound her side drinks from, a bat, a wave out and back.
import { describe, expect, it } from "vitest";
import { bat, rules, varga, type AbilitySlot } from "@smash/content";
import { TICK_DT, companionOf, createMatch, emptyInput, hasStatus, possessExit, secondPressOf, step, visibleTo, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { hurt, knock } from "./combat.ts";
import { applyStatus, statusOf } from "./status.ts";

const { primary: sickle, secondary: siphon, mobility: lunge, q: pact, e: wound, ultimate: tide } = varga.abilities;
const hunt = bat.command;
const blood = varga.blood!;
if (sickle?.kind !== "cone" || siphon?.kind !== "projectile" || !siphon.siphon || !siphon.allyHeal || siphon.ex?.kind !== "projectile" || !siphon.ex.siphon || lunge?.kind !== "possess" || pact?.kind !== "buff" || wound?.kind !== "projectile" || tide?.kind !== "tide" || hunt.kind !== "bat")
  throw new Error("Varga's kit changed shape");
const back = siphon.siphon;
const rite = siphon.ex;

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  ally: ChampionUnit;
  other: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}
const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
// The test ground: the line z = 4.5 is clear from x = -9 to x = 6.
function scene(foe = "pyra", friend = "grakk"): Scene {
  const players = ["varga", foe, friend, "cairn"].map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs: PlayerInput[] = players.map(() => emptyInput());
  const at = (slot: number) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!;
  const s: Scene = {
    state,
    a: at(0),
    b: at(1),
    ally: at(2),
    other: at(3),
    pet: companionOf(state, at(0))!,
    inputs,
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
  place(s.b, 0, 4.5);
  place(s.ally, -12, -6);
  place(s.other, 12, -8);
  return s;
}
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(ev: SimEvent[], t: T) => ev.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((n, e) => n + e.amount, 0);
const healOf = (ev: SimEvent[], u: { id: number }) => of(ev, "heal").filter((e) => e.unit === u.id).reduce((n, e) => n + e.amount, 0);

describe("blood", () => {
  it("comes with each cut, up to three, is not lost by a miss, and runs out together", () => {
    const s = scene();
    place(s.b, -5, 4.5);
    for (let i = 1; i <= 4; i++) {
      s.press(0, "primary", -5, 4.5);
      s.run(0.7);
      expect(s.a.blood.charges).toBe(Math.min(i, blood.max));
    }
    s.press(0, "primary", -7, 9);
    s.run(0.8);
    expect(s.a.blood.charges).toBe(blood.max);
    s.run(blood.lasts);
    expect(s.a.blood.charges).toBe(0);
  });

  it("makes Siphon free when full, and is paid for in health for each charge short", () => {
    for (const charges of [0, 1, 3]) {
      const s = scene();
      s.a.blood = { charges, time: 8 };
      const before = s.a.hp;
      s.press(0, "secondary", -7, 12);
      const ev = s.run(0.6);
      expect(before - s.a.hp).toBe((blood.max - charges) * blood.price);
      expect(s.a.blood.charges).toBe(0);
      expect(damageTo(ev, s.a)).toBe(0);
    }
  });

  it("never takes the last of her, and the heal cap follows what she pays", () => {
    const s = scene();
    s.a.hp = 6;
    s.a.healCap = 46;
    s.press(0, "secondary", -7, 12);
    s.run(0.6);
    expect(s.a.dead).toBe(false);
    expect(s.a.hp).toBe(1);
    expect(s.a.healCap).toBe(1 + rules.healCap.margin);
  });
});

describe("Siphon", () => {
  const hurtBoth = (s: Scene) => {
    for (const u of [s.a, s.ally]) hurt(ctxOf(s.state), u, 35, s.b);
    s.a.blood = { charges: blood.max, time: 8 };
  };
  it("heals a friend on its way out, and again with the enemy's blood on its way back to her", () => {
    const s = scene();
    place(s.ally, -4, 4.5);
    place(s.b, -1, 4.5);
    hurtBoth(s);
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(1.6);
    expect(damageTo(ev, s.b)).toBe(siphon.onHit.damage);
    expect(healOf(ev, s.ally)).toBe(siphon.allyHeal! + back.heal);
    expect(healOf(ev, s.a)).toBe(back.heal);
    expect(s.state.siphons).toHaveLength(0);
  });

  it("that meets no enemy brings nothing back", () => {
    const s = scene();
    place(s.ally, -4, 4.5);
    hurtBoth(s);
    place(s.b, 6, -8);
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(1.6);
    expect(healOf(ev, s.ally)).toBe(siphon.allyHeal);
    expect(healOf(ev, s.a)).toBe(0);
  });

  it("finds her where she has gone, and heals who stands on that way", () => {
    const s = scene();
    place(s.b, 0, 4.5);
    place(s.ally, -3, 7.5);
    hurtBoth(s);
    s.press(0, "secondary", 0, 4.5);
    while (!s.state.siphons.length) s.run(TICK_DT);
    place(s.a, -6, 10.5);
    const ev = s.run(1);
    expect(healOf(ev, s.ally)).toBe(back.heal);
    expect(healOf(ev, s.a)).toBe(back.heal);
  });

  it("is lost when she falls", () => {
    const s = scene();
    place(s.ally, -3.5, 4.5);
    hurtBoth(s);
    s.press(0, "secondary", 0, 4.5);
    while (!s.state.siphons.length) s.run(TICK_DT);
    const before = s.ally.hp;
    hurt(ctxOf(s.state), s.a, 999, s.b);
    s.run(1);
    expect(s.ally.hp).toBe(before);
    expect(s.state.siphons).toHaveLength(0);
  });

  it("as Blood Rite costs nothing, goes through enemies and brings back the blood of each", () => {
    const s = scene();
    place(s.b, -4, 4.5);
    place(s.other, -1.5, 4.5);
    hurt(ctxOf(s.state), s.a, 39, s.b);
    s.a.energy = rules.energy.exCost;
    s.a.blood = { charges: 1, time: 8 };
    const before = s.a.hp;
    s.press(0, "secondary", 0, 4.5, true);
    const ev = s.run(1.6);
    expect(damageTo(ev, s.b)).toBe(siphon.onHit.damage);
    expect(damageTo(ev, s.other)).toBe(siphon.onHit.damage);
    expect(s.a.hp).toBe(before + 2 * rite.siphon!.heal);
    expect(s.a.blood.charges).toBe(1);
  });
});

describe("Possession", () => {
  const go = (s: Scene, x: number, z = 4.5) => {
    s.press(0, "mobility", x, z);
    return s.run(lunge.castTime! + lunge.duration + 0.05);
  };

  it("goes into an enemy, holds them, and bursts out toward the cursor", () => {
    const s = scene();
    place(s.b, -3, 4.5);
    go(s, 0);
    expect(s.a.inside).toBe(s.b.id);
    expect(hasStatus(s.b, "stun")).toBe(true);
    expect(secondPressOf(s.a)?.slot).toBe("mobility");
    // Nothing reaches her in there, and she goes where they go.
    expect(hurt(ctxOf(s.state), s.a, 20, s.b)).toBe(false);
    s.inputs[0]!.aim = { x: 3, z: 4.5 };
    const ev = s.run(lunge.enemy.hold + lunge.out.duration + 0.1);
    expect(s.a.inside).toBe(-1);
    expect(damageTo(ev, s.b)).toBe(lunge.enemy.onHit.damage);
    expect(s.a.x).toBeCloseTo(-3 + lunge.out.distance, 0);
    expect(s.a.blood.charges).toBe(1);
    expect(hasStatus(s.b, "stun")).toBe(false);
  });

  it("lets her out of an enemy at once at her key: the hold ends there, and the arrow told where", () => {
    const s = scene();
    place(s.b, -3, 4.5);
    go(s, 0);
    expect(s.a.inside).toBe(s.b.id);
    s.inputs[0]!.aim = { x: -9, z: 4.5 };
    s.run(TICK_DT);
    const way = possessExit(s.state, s.a)!;
    expect(way.nx).toBeCloseTo(-1);
    expect(way.run).toBeCloseTo(lunge.out.distance, 1);
    expect(s.a.possess!.time).toBeGreaterThan(0.2);
    s.press(0, "mobility", -9, 4.5);
    const ev = s.run(2 * TICK_DT);
    expect(s.a.inside).toBe(-1);
    expect(damageTo(ev, s.b)).toBe(lunge.enemy.onHit.damage);
    expect(hasStatus(s.b, "stun")).toBe(false);
    s.run(lunge.out.duration + 0.05);
    expect(s.a.x).toBeCloseTo(way.x + way.nx * way.run, 1);
    expect(possessExit(s.state, s.a)).toBeUndefined();
  });

  it("leaves a longer stun of somebody else's on them", () => {
    const s = scene();
    place(s.b, -3, 4.5);
    go(s, 0);
    applyStatus(ctxOf(s.state), s.b, { id: "stun", duration: 2 }, { source: s.ally });
    s.press(0, "mobility", -9, 4.5);
    s.run(0.1);
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("rides in a friend, who is guarded and takes her along, until her key or the time lets her out", () => {
    const s = scene();
    place(s.ally, -4, 4.5);
    go(s, 0);
    expect(s.a.inside).toBe(s.ally.id);
    s.run(0.1);
    expect(statusOf(s.ally, "guard")?.amount).toBe(lunge.ally.status[0]!.amount);
    place(s.ally, 2, 4.5);
    s.run(0.05);
    expect(s.a.x).toBeCloseTo(2);
    expect(secondPressOf(s.a)?.slot).toBe("mobility");
    s.press(0, "primary", 5, 4.5);
    s.run(0.05);
    expect(s.a.inside).toBe(s.ally.id);
    s.press(0, "mobility", -4, 4.5);
    s.run(0.3);
    expect(s.a.inside).toBe(-1);
    expect(s.a.x).toBeCloseTo(2 - lunge.out.distance, 0);
    expect(damageTo(s.run(0.1), s.ally)).toBe(0);
    const t = scene();
    place(t.ally, -4, 4.5);
    go(t, 0);
    t.run(lunge.ally.time + 0.1);
    expect(t.a.inside).toBe(-1);
  });

  it("is a dash when it meets nobody, stopped by a wall and by a shove", () => {
    const s = scene();
    place(s.b, 6, -6);
    go(s, 5);
    expect(s.a.x).toBeCloseTo(-7 + lunge.range, 0);
    expect(s.a.possess).toBeNull();
    const t = scene();
    place(t.b, 6, -6);
    t.press(0, "mobility", 5, 4.5);
    t.run(lunge.castTime! + 0.1);
    expect(t.a.possess?.phase).toBe("lunge");
    knock(ctxOf(t.state), t.a, 0, 1, 2, 0.2, t.b);
    expect(t.a.possess).toBeNull();
  });

  it("only strikes an enemy who cannot be held, and the orb", () => {
    const s = scene();
    place(s.b, -3, 4.5);
    applyStatus(ctxOf(s.state), s.b, { id: "unstoppable", duration: 3 }, { source: s.b });
    const ev = go(s, 0);
    expect(s.a.inside).toBe(-1);
    expect(damageTo(ev, s.b)).toBe(lunge.enemy.onHit.damage);
  });

  it("lets her out where the host was when the host falls, and leaves no one inside", () => {
    const s = scene();
    place(s.b, -3, 4.5);
    go(s, 0);
    hurt(ctxOf(s.state), s.b, 999, s.ally);
    s.run(0.1);
    expect(s.b.dead).toBe(true);
    expect(s.a.inside).toBe(-1);
    expect(s.a.possess).toBeNull();
    expect(Math.hypot(s.a.x + 3, s.a.z - 4.5)).toBeLessThan(1.6);
  });

  it("survives its host being swallowed (Chanchu's Big Gulp): she is out, the host is in", () => {
    const s = scene("gulp", "pyra");
    place(s.ally, -4, 4.5);
    go(s, -4);
    expect(s.a.inside).toBe(s.ally.id);
    place(s.b, -1.5, 4.5);
    s.b.energy = rules.energy.max;
    s.press(1, "ultimate", -4, 4.5);
    s.run(0.7);
    expect(s.ally.inside).toBe(s.b.id);
    expect(s.a.inside).not.toBe(s.ally.id);
    expect(s.a.possess).toBeNull();
  });
});

describe("Blood Pact", () => {
  it("turns a third of a blow back on whoever dealt it, heals her by as much, and not for what ticks", () => {
    const s = scene();
    place(s.ally, -5, 4.5);
    hurt(ctxOf(s.state), s.a, 30, s.b);
    s.press(0, "q", -5, 4.5);
    s.run(0.1);
    expect(statusOf(s.ally, "pact")?.amount).toBe(0.33);
    const [ally, foe, her] = [s.ally.hp, s.b.hp, s.a.hp];
    hurt(ctxOf(s.state), s.ally, 30, s.b);
    expect(ally - s.ally.hp).toBeCloseTo(20.1);
    expect(foe - s.b.hp).toBeCloseTo(9.9);
    expect(s.a.hp - her).toBeCloseTo(9.9);
    hurt(ctxOf(s.state), s.ally, 10, s.b, { dot: true });
    expect(foe - s.b.hp).toBeCloseTo(9.9);
  });

  it("does not bounce between two of them", () => {
    const s = scene("varga");
    for (const u of [s.a, s.b]) applyStatus(ctxOf(s.state), u, { id: "pact", amount: 0.33, duration: 2 }, { source: u });
    const before = s.b.hp;
    hurt(ctxOf(s.state), s.a, 30, s.b);
    expect(before - s.b.hp).toBeCloseTo(9.9 * 0.67);
  });
});

describe("Open Wound", () => {
  it("tugs the enemy toward her, no further than up against her", () => {
    const tug = (x: number) => {
      const s = scene();
      place(s.b, x, 4.5);
      s.press(0, "e", x, 4.5);
      s.run(1.1);
      return s.b.x;
    };
    expect(tug(-0.5)).toBeCloseTo(-0.5 - wound.onHit.knockback!.distance, 0);
    expect(tug(-5)).toBeGreaterThan(-5.7);
  });

  it("heals whoever strikes it", () => {
    const s = scene();
    applyStatus(ctxOf(s.state), s.b, { id: "wound", amount: 0.25, duration: 3 }, { source: s.a });
    hurt(ctxOf(s.state), s.ally, 30, s.b);
    const before = s.ally.hp;
    hurt(ctxOf(s.state), s.b, 20, s.ally);
    expect(s.ally.hp - before).toBe(5);
    hurt(ctxOf(s.state), s.b, 20, s.ally, { dot: true });
    expect(s.ally.hp - before).toBe(5);
  });
});

describe("Bat", () => {
  const send = (s: Scene, x: number, z = 4.5) => {
    s.a.energy = rules.energy.max;
    s.press(0, "companion", x, z);
  };
  it("bites three times and brings the blood to whoever the cursor is on", () => {
    const s = scene();
    place(s.ally, -5, 7);
    hurt(ctxOf(s.state), s.ally, 35, s.b);
    send(s, 0);
    s.run(0.2);
    s.inputs[0]!.aim = { x: -5, z: 7 };
    const ev = s.run(4);
    expect(damageTo(ev, s.b)).toBe(hunt.bites * hunt.bite.damage);
    expect(healOf(ev, s.ally)).toBe(hunt.bites * hunt.heal);
    expect(s.pet.dead).toBe(true);
  });

  it("brings nothing when it is killed, and leaves when it finds nobody", () => {
    const s = scene();
    hurt(ctxOf(s.state), s.a, 35, s.b);
    send(s, 0);
    s.run(1.4);
    expect(s.pet.sips ?? 0).toBeGreaterThan(0);
    hurt(ctxOf(s.state), s.pet, 99, s.b);
    expect(healOf(s.run(3), s.a)).toBe(0);
    const t = scene();
    place(t.b, 6, -8);
    send(t, -2, 8);
    t.run(hunt.wait + 1.5);
    expect(t.pet.dead).toBe(true);
  });

  it("bites at once when her sickle strikes its prey", () => {
    const s = scene();
    place(s.b, -4.6, 4.5);
    send(s, -4.6);
    while (!(s.pet.sips ?? 0)) s.run(TICK_DT);
    s.pet.attackTimer = 0.6;
    s.press(0, "primary", -4.6, 4.5);
    s.run(sickle.castTime! + 0.05);
    expect(s.pet.sips).toBeGreaterThanOrEqual(2);
  });

  it("takes her in and flies on with her", () => {
    const s = scene();
    place(s.b, -1.5, 4.5);
    send(s, -1.5);
    s.run(0.9);
    place(s.b, 0, 4.5);
    s.press(0, "mobility", s.pet.x, s.pet.z);
    // The bat hangs just in front of its prey, on her side of it.
    s.run(lunge.castTime! + lunge.duration);
    expect([s.pet.id, s.b.id]).toContain(s.a.inside);
  });
});

describe("Red Tide", () => {
  it("strikes on the way out, pulls in and heals on the way back, more for each enemy struck", () => {
    const s = scene();
    place(s.b, -2, 4.5);
    place(s.ally, -8.5, 4.5);
    hurt(ctxOf(s.state), s.ally, 35, s.b);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 4.5);
    const ev = s.run(2);
    expect(damageTo(ev, s.b)).toBe(tide.onHit.damage);
    expect(-2 - s.b.x).toBeCloseTo(tide.ebb.onHit.knockback!.distance, 1);
    expect(healOf(ev, s.ally)).toBe(tide.ebb.heal + tide.ebb.perEnemy);
    expect(s.state.tides).toHaveLength(0);
  });
});

describe("snapshots", () => {
  it("carry her inside somebody and a bat at its prey: a match copied through JSON goes on the same", () => {
    const s = scene();
    place(s.b, -3, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -3, 4.5);
    s.run(0.5);
    s.press(0, "mobility", 0, 4.5);
    s.run(0.65);
    expect(s.a.inside).toBeGreaterThanOrEqual(0);
    expect(visibleTo(s.state, 1, s.a)).toBe(true);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const idle = s.state.config.players.map(() => emptyInput());
    for (let i = 0; i < 200; i++) {
      step(s.state, idle);
      step(copy, idle);
    }
    expect(JSON.stringify(copy)).toBe(JSON.stringify(s.state));
  });
});
