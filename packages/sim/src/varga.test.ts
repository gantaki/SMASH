// Varga, the blood priestess (docs/champions/varga.md): charges drawn by her hits, a vein they feed a friend
// through, a lunge into a foe, a friend or her bat, a pact that turns blows back, a wound her side drinks from, a rite.
import { describe, expect, it } from "vitest";
import { bat, rules, varga, type AbilitySlot } from "@smash/content";
import { TICK_DT, companionOf, createMatch, emptyInput, hasStatus, possessExit, secondPressOf, step, visibleTo, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { hurt, knock, raiseWall } from "./combat.ts";
import { applyStatus, removeStatus, statusOf } from "./status.ts";

const { primary: orb, secondary: vein, mobility: lunge, q: pact, e: wound, ultimate: rite } = varga.abilities;
const hunt = bat.command;
const blood = varga.blood!;
if (orb?.kind !== "projectile" || vein?.kind !== "vein" || lunge?.kind !== "possess" || !lunge.intoCompanion || lunge.ex?.kind !== "possess" || !lunge.ex.enemy.puppet || pact?.kind !== "buff" || wound?.kind !== "projectile" || rite?.kind !== "groundAoe" || !rite.spheres || hunt.kind !== "bat")
  throw new Error("Varga's kit changed shape");
const into = lunge.intoCompanion;
const spheres = rite.spheres;
const puppeteer = lunge.ex;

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
  it("comes with each hit, up to four, is not lost by a miss, and runs out together", () => {
    const s = scene();
    for (let i = 1; i <= blood.max + 1; i++) {
      s.press(0, "primary", 0, 4.5);
      s.run(0.8);
      expect(s.a.blood.charges).toBe(Math.min(i, blood.max));
    }
    s.press(0, "primary", -7, 9);
    s.run(1);
    expect(s.a.blood.charges).toBe(blood.max);
    s.run(blood.lasts);
    expect(s.a.blood.charges).toBe(0);
  });

  it("each orb that lands heals her a little", () => {
    const s = scene();
    hurt(ctxOf(s.state), s.a, 30, s.b);
    s.press(0, "primary", 0, 4.5);
    expect(healOf(s.run(0.8), s.a)).toBe(orb.onHit.healsCaster);
    s.press(0, "primary", -7, 9);
    expect(healOf(s.run(0.8), s.a)).toBe(0);
  });

  it("makes a Vein free when full, and is paid for in health for each charge short", () => {
    for (const charges of [0, 1, blood.max]) {
      const s = scene();
      hurt(ctxOf(s.state), s.ally, 30, s.b);
      place(s.ally, -3, 4.5);
      s.a.blood = { charges, time: 5 };
      const before = s.a.hp;
      s.press(0, "secondary", -3, 4.5);
      const ev = s.run(0.5);
      expect(healOf(ev, s.ally)).toBe(vein.heal);
      expect(before - s.a.hp).toBe((blood.max - charges) * blood.price);
      expect(s.a.blood.charges).toBe(0);
      expect(damageTo(ev, s.a)).toBe(0);
    }
  });

  it("never takes the last of her, and the heal cap follows what she pays", () => {
    const s = scene();
    s.a.hp = 6;
    s.a.healCap = 46;
    place(s.ally, -3, 4.5);
    s.press(0, "secondary", -3, 4.5);
    s.run(0.5);
    expect(s.a.dead).toBe(false);
    expect(s.a.hp).toBe(1);
    expect(s.a.healCap).toBe(1 + rules.healCap.margin);
  });
});

describe("Vein", () => {
  const tie = (s: Scene, x = -4, z = 4.5, ex = false) => {
    for (const u of [s.a, s.ally]) hurt(ctxOf(s.state), u, 38, s.b);
    s.a.blood = { charges: blood.max, time: 5 };
    s.press(0, "secondary", x, z, ex);
    return s.run(vein.castTime! + 0.05);
  };

  it("feeds the friend it holds for each of her hits, and not for what burns", () => {
    const s = scene();
    place(s.ally, -4, 6.5);
    expect(healOf(tie(s, -4, 6.5), s.ally)).toBe(vein.heal);
    expect(s.a.vein?.to).toEqual([s.ally.id]);
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(0.8);
    expect(healOf(ev, s.ally)).toBe(vein.drip);
    expect(healOf(ev, s.a)).toBe(orb.onHit.healsCaster);
    const before = s.ally.hp;
    hurt(ctxOf(s.state), s.b, 5, s.a, { dot: true });
    expect(s.ally.hp).toBe(before);
    hurt(ctxOf(s.state), s.b, 5, s.ally);
    expect(s.ally.hp).toBe(before);
    s.run(vein.time);
    expect(s.a.vein).toBeNull();
  });

  it("takes hold of an enemy: strikes them, and hits on them, and on nobody else, heal her", () => {
    const s = scene();
    place(s.b, 0, 4.5);
    place(s.other, -4, 9);
    const ev = tie(s, 0);
    expect(damageTo(ev, s.b)).toBe(vein.enemy.onHit.damage);
    expect(healOf(ev, s.a)).toBe(0);
    expect(s.a.vein).toMatchObject({ to: [s.a.id], from: s.b.id });
    s.press(0, "primary", 0, 4.5);
    expect(healOf(s.run(0.8), s.a)).toBe(vein.enemy.drip + orb.onHit.healsCaster!);
    const before = s.a.hp;
    hurt(ctxOf(s.state), s.other, 5, s.a);
    expect(s.a.hp).toBe(before);
    place(s.b, -7 + vein.leash + 1, 4.5);
    s.run(0.05);
    expect(s.a.vein).toBeNull();
  });

  it("takes the first in line, friend or foe, and the orb as an enemy; a raised shield turns it", () => {
    const s = scene();
    place(s.ally, -2, 4.5);
    place(s.b, -4.5, 4.5);
    expect(healOf(tie(s, 0), s.ally)).toBe(0);
    expect(s.a.vein?.from).toBe(s.b.id);
    const t = scene();
    place(t.b, 8, -9);
    Object.assign(t.state.orb, { alive: true, x: -2, z: 4.5, vx: 0, vz: 0, hp: 900, maxHp: 900, nextAt: 1e9 });
    tie(t, -2);
    expect(t.state.orb.hp).toBe(900 - vein.enemy.onHit.damage);
    t.press(0, "primary", -2, 4.5);
    expect(healOf(t.run(0.8), t.a)).toBe(vein.enemy.drip + orb.onHit.healsCaster!);
    const u = scene();
    place(u.b, -2, 4.5);
    applyStatus(ctxOf(u.state), u.b, { id: "invulnerable", duration: 2 }, { source: u.b });
    expect(damageTo(tie(u, 0), u.b)).toBe(0);
    expect(u.a.vein).toBeNull();
  });

  it("thrown at nobody it holds nobody, and takes nothing of her", () => {
    const s = scene();
    place(s.b, 3.5, 4.5);
    const before = s.a.hp;
    s.a.blood = { charges: 1, time: 5 };
    s.press(0, "secondary", 0, 4.5);
    s.run(vein.castTime! + 0.05);
    expect(s.a.vein).toBeNull();
    expect(s.a.hp).toBe(before);
    expect(s.a.blood.charges).toBe(1);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(0);
  });

  it("breaks when the two are too far apart, and when the friend falls", () => {
    for (const end of ["far", "dead"] as const) {
      const s = scene();
      place(s.ally, -4, 4.5);
      tie(s);
      expect(s.a.vein).not.toBeNull();
      if (end === "far") place(s.ally, -7 + vein.leash + 1, 4.5);
      else hurt(ctxOf(s.state), s.ally, 999, s.b);
      s.run(0.05);
      expect(s.a.vein).toBeNull();
    }
  });

  it("feeds off the orb as off an enemy, and off the bat's bites", () => {
    const s = scene();
    place(s.ally, -5, 6.5);
    tie(s, -5, 6.5);
    place(s.b, 6, -8);
    Object.assign(s.state.orb, { alive: true, x: -2, z: 4.5, vx: 0, vz: 0, hp: 900, maxHp: 900, nextAt: 1e9 });
    s.press(0, "primary", -2, 4.5);
    expect(healOf(s.run(0.8), s.ally)).toBe(vein.drip);
    const t = scene();
    place(t.ally, -5, 6.5);
    t.a.energy = rules.energy.max;
    t.press(0, "companion", 0, 4.5);
    t.run(0.5);
    tie(t, -5, 6.5);
    const ev = t.run(0.6);
    expect(damageTo(ev, t.b)).toBe(hunt.bite.damage);
    expect(healOf(ev, t.ally)).toBe(vein.drip);
  });

  it("slows an enemy while it holds them, and no longer", () => {
    const s = scene();
    place(s.b, -2, 4.5);
    tie(s, 0);
    s.run(0.1);
    expect(statusOf(s.b, "slow")?.amount).toBe(vein.enemy.status![0]!.amount);
    place(s.b, -7 + vein.leash + 1, 4.5);
    s.run(0.4);
    expect(hasStatus(s.b, "slow")).toBe(false);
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

  it("is turned by what turns a blow: Backflip, Fake Out, Open Wide", () => {
    for (const ex of [false, true])
      for (const [foe, turned] of [["latch", "counter"], ["feint", "fakeOut"], ["gulp", null]] as const) {
        const s = scene(foe);
        place(s.b, -3, 4.5);
        s.a.energy = rules.energy.exCost;
        s.inputs[1]!.aim = { x: -7, z: 4.5 };
        s.run(0.3);
        s.press(0, "mobility", 0, 4.5, ex);
        s.run(lunge.castTime! - 0.05);
        s.press(1, "q", -7, 4.5);
        const ev = s.run(lunge.duration + 0.1);
        const label = `${foe}${ex ? " (Puppeteer)" : ""}`;
        expect(of(ev, "possessIn"), label).toHaveLength(0);
        expect(hasStatus(s.b, "stun") || hasStatus(s.b, "puppet"), label).toBe(false);
        if (turned) expect(ev.some((e) => e.t === turned), label).toBe(true);
        else expect(hasStatus(s.a, "root"), label).toBe(true);
      }
  });

  it("lets her out where the host was when the host falls, and leaves no one inside", () => {
    const s = scene();
    place(s.b, -3, 4.5);
    go(s, 0);
    hurt(ctxOf(s.state), s.b, 999, s.ally);
    // In the same tick: nobody is left inside the dead.
    expect(s.a.inside).toBe(-1);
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

describe("Puppeteer", () => {
  const into = (foe = "pyra", friend = "grakk") => {
    const s = scene(foe, friend);
    place(s.b, -3, 4.5);
    s.a.energy = rules.energy.exCost;
    s.press(0, "mobility", 0, 4.5, true);
    s.run(lunge.castTime! + lunge.duration);
    expect(s.a.inside).toBe(s.b.id);
    return s;
  };

  it("walks the enemy by her keys, at their own pace, and they can do nothing", () => {
    const s = into();
    expect(hasStatus(s.b, "stun")).toBe(false);
    const x = s.b.x;
    s.inputs[0]!.move = { x: -1, z: 0 };
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.press(1, "primary", -7, 4.5);
    const ev = s.run(0.6);
    expect(x - s.b.x).toBeGreaterThan(rules.movement.speed * 0.6 * 0.8);
    expect(x - s.b.x).toBeLessThan(rules.movement.speed * 0.6 * 1.05);
    expect(s.a.x).toBeCloseTo(s.b.x, 0);
    expect(of(ev, "castStart").filter((e) => e.unit === s.b.id)).toHaveLength(0);
    // (From its full pace it takes a moment to stop.)
    s.inputs[0]!.move = { x: 0, z: 0 };
    s.run(0.2);
    const at = s.b.x;
    s.run(0.1);
    expect(s.b.x).toBeCloseTo(at);
  });

  it("ends after its time or at her key, with no blow and no blood, and lets them go", () => {
    const s = into();
    const hp = s.b.hp;
    s.run(puppeteer.enemy.hold - 0.3);
    expect(s.a.inside).toBe(s.b.id);
    s.run(0.35);
    expect(s.a.inside).toBe(-1);
    expect(s.b.hp).toBe(hp);
    expect(s.a.blood.charges).toBe(0);
    const t = into();
    t.press(0, "mobility", -9, 4.5);
    t.run(0.05);
    expect(t.a.inside).toBe(-1);
    expect(hasStatus(t.b, "puppet")).toBe(false);
  });

  it("drops her when an ally of theirs frees them", () => {
    const s = into("pyra", "grakk");
    removeStatus(ctxOf(s.state), s.b, "puppet", "expired");
    s.run(0.05);
    expect(s.a.inside).toBe(-1);
  });

  it("keeps them in what is about to go off on the floor", () => {
    const s = scene();
    place(s.b, -5.3, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 4.5);
    s.run(rite.castTime! + 0.05);
    s.a.energy = rules.energy.exCost;
    s.press(0, "mobility", 0, 4.5, true);
    s.run(0.5);
    s.inputs[1]!.move = { x: 1, z: 0 };
    const ev = s.run(rite.delay);
    expect(damageTo(ev, s.b)).toBe(rite.onHit.damage);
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

  it("on herself turns the blow back and heals nobody", () => {
    const s = scene();
    hurt(ctxOf(s.state), s.a, 30, s.b);
    applyStatus(ctxOf(s.state), s.a, { id: "pact", amount: 0.33, duration: 2 }, { source: s.a });
    const [foe, her] = [s.b.hp, s.a.hp];
    hurt(ctxOf(s.state), s.a, 30, s.b);
    expect(foe - s.b.hp).toBeCloseTo(9.9);
    expect(her - s.a.hp).toBeCloseTo(20.1);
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
  it("heals whoever strikes it, and shoves less the further it flew", () => {
    const shove = (x: number) => {
      const s = scene();
      place(s.b, x, 4.5);
      s.press(0, "e", x, 4.5);
      s.run(1.1);
      return s.b.x - x;
    };
    expect(shove(-5.3)).toBeGreaterThan(3.5);
    expect(shove(1.5)).toBeLessThan(2);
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

  it("patrols round the point for its time, goes for whoever comes in, and is gone when nobody does", () => {
    const s = scene();
    place(s.b, 8, -9);
    send(s, -2, 8);
    s.run(1.2);
    const around: number[] = [];
    for (let i = 0; i < 10; i++) {
      s.run(0.2);
      expect(Math.hypot(s.pet.x + 2, s.pet.z - 8)).toBeLessThan(hunt.patrol.orbit + 0.5);
      around.push(Math.atan2(s.pet.x + 2, s.pet.z - 8));
    }
    expect(Math.max(...around) - Math.min(...around)).toBeGreaterThan(Math.PI);
    place(s.b, -2 + hunt.patrol.radius, 8);
    s.run(0.1);
    expect(s.pet.target).toBe(s.b.id);
    const t = scene();
    place(t.b, 8, -9);
    send(t, -2, 8);
    t.run(hunt.patrol.time + 0.3);
    expect(t.pet.dead).toBe(false);
    t.run(0.8);
    expect(t.pet.dead).toBe(true);
  });

  it("brings nothing when it is killed", () => {
    const s = scene();
    hurt(ctxOf(s.state), s.a, 35, s.b);
    send(s, 0);
    s.run(1.4);
    expect(s.pet.sips).toBeGreaterThan(0);
    hurt(ctxOf(s.state), s.pet, 99, s.b);
    expect(healOf(s.run(3), s.a)).toBe(0);
  });

  it("bites at once when her orb strikes its prey", () => {
    const s = scene();
    send(s, 0);
    while (!s.pet.sips) s.run(TICK_DT);
    s.pet.attackTimer = 0.6;
    s.press(0, "primary", 0, 4.5);
    s.run(0.35 + 0.3);
    expect(s.pet.sips).toBeGreaterThanOrEqual(2);
  });
});

describe("in her bat", () => {
  /** She is inside it, the enemy out of the way. */
  const riding = () => {
    const s = scene();
    place(s.b, 8, -9);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -3, 4.5);
    s.run(0.5);
    place(s.pet, -4, 4.5);
    s.press(0, "mobility", -4, 4.5);
    for (let i = 0; i < 60 && s.a.inside < 0; i++) s.run(TICK_DT);
    expect(s.a.inside).toBe(s.pet.id);
    return s;
  };

  const freeBatScene = () => {
    const s = scene();
    s.state.obstacles = [];
    Object.assign(s.state.orb, { alive: false, nextAt: 1e9 });
    place(s.b, 8, -9);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -1, 7.2);
    s.run(.5);
    expect(s.pet.dead).toBe(false);
    Object.assign(s.pet, { mode: "hunt", target: -1, tx: -1, tz: 7.2, modeTime: 5 });
    return s;
  };

  it("flies to an offset endpoint during wind-up and guarantees the clear physical meet", () => {
    const s = freeBatScene();
    place(s.pet, -1, 7.2); // 2.7 m from release endpoint, outside the ordinary body/touch radius.
    s.press(0, "mobility", -1, 4.5);
    s.run(.1);
    expect(s.pet.z).toBeLessThan(6.7);
    expect(s.a.inside).toBe(-1); // Not before the lunge.
    const ev = s.run(lunge.castTime! + lunge.duration - .1 + .03);
    expect(s.a.inside).toBe(s.pet.id);
    expect(of(ev, "possessIn")).toHaveLength(1);
    expect(s.pet.mode).toBe("ridden");
  });

  it("catches a late moving bat using the actual release endpoint, not the changing cursor", () => {
    const s = freeBatScene();
    place(s.pet, -1, 11);
    s.pet.tx = -1; s.pet.tz = 11;
    s.press(0, "mobility", -1, 4.5);
    s.run(.24);
    place(s.pet, -1, 7.2); // Moves into the call radius after the original press.
    s.run(.08);
    expect(s.a.possess?.phase).toBe("lunge");
    s.inputs[0]!.aim = { x: -9, z: -6 }; // A later cursor does not move the already released endpoint.
    s.run(.35);
    expect(s.a.inside).toBe(s.pet.id);
  });

  it("uses the clamped end of the cast when the cursor is farther than seven metres", () => {
    const s = freeBatScene();
    place(s.pet, 0, 7.2);
    s.press(0, "mobility", 12, 4.5);
    s.run(.65);
    expect(s.a.inside).toBe(s.pet.id);
  });

  it("does not capture a bat outside the call radius, or one killed during the cast", () => {
    const s = freeBatScene();
    place(s.pet, -1, 11); s.pet.tx = -1; s.pet.tz = 11;
    s.press(0, "mobility", -1, 4.5);
    s.run(.65);
    expect(s.a.inside).toBe(-1);
    expect(s.a.x).toBeCloseTo(-1);
    const t = freeBatScene();
    place(t.pet, -1, 7.2);
    t.press(0, "mobility", -1, 4.5);
    t.run(.10);
    hurt(ctxOf(t.state), t.pet, 999, t.b);
    t.run(.55);
    expect(t.a.inside).toBe(-1);
  });

  it("never flies through a blocking wall on either route, and honors an earlier enemy or ally", () => {
    const s = freeBatScene();
    place(s.pet, -1, 7.2);
    raiseWall(ctxOf(s.state), s.other, "cairn.wall", -4, 4.5, Math.PI/2, 1.4, .2, 100, 10);
    s.press(0, "mobility", -1, 4.5);
    s.run(.65);
    expect(s.a.inside).toBe(-1);
    expect(s.a.x).toBeLessThan(-4);
    // Hero's own line is clear, but the bat is on the other side of a wall. It stays at its prey.
    const t = freeBatScene();
    place(t.pet, -1, 7.2); place(t.b, -1, 7.8);
    t.pet.target = t.b.id; t.pet.attackTimer = 5;
    raiseWall(ctxOf(t.state), t.other, "cairn.wall", -1, 5.85, 0, 1.4, .2, 100, 10);
    t.press(0, "mobility", -1, 4.5);
    t.run(.65);
    expect(t.a.inside).toBe(-1);
    expect(t.a.x).toBeCloseTo(-1);
    expect(t.pet.z).toBeGreaterThan(5.85);
    for (const host of ["ally", "b"] as const) {
      const v = freeBatScene();
      place(v[host], -4, 4.5); place(v.pet, -1, 7.2);
      v.press(0, "mobility", -1, 4.5);
      v.run(.65);
      expect(v.a.inside).toBe(v[host].id);
    }
  });

  it("she steers it, fast, and it has more health", () => {
    const s = riding();
    expect(s.pet.hp).toBe(bat.hp + into.hp);
    place(s.pet, -4, 4.5);
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(0.5);
    expect(s.pet.x).toBeCloseTo(-4 + into.speed * 0.5, 0);
    expect(s.a.x).toBe(s.pet.x);
    expect(into.speed).toBeGreaterThan(rules.movement.speed);
  });

  it("winds up and fires the identical ranged Blood Orb from the bat, credited and healed to the hero", () => {
    const s = riding();
    s.state.obstacles = [];
    Object.assign(s.state.orb, {alive:false,nextAt:1e9});
    place(s.pet, -4, 4.5); place(s.b, 3, 4.5); // Much farther than the old bite.
    hurt(ctxOf(s.state), s.a, 20, s.b); // Invisible champion is unhurt; give room under heal cap for the test.
    s.a.hp -= 20;
    s.press(0, "primary", 3, 4.5);
    const wind = s.run(orb.castTime! - .05);
    expect(of(wind, "castStart")).toEqual([expect.objectContaining({unit:s.pet.id, abilityId:orb.id, slot:"primary"})]);
    expect(damageTo(wind, s.b)).toBe(0);
    expect(s.state.projectiles).toHaveLength(0);
    expect(s.pet.attackTimer).toBeGreaterThan(0);
    const release = s.run(.06);
    expect(of(release, "abilityFire")).toEqual([expect.objectContaining({unit:s.pet.id,abilityId:orb.id})]);
    expect(of(release, "projectileSpawn")).toEqual([expect.objectContaining({owner:s.pet.id,abilityId:orb.id})]);
    expect(s.state.projectiles).toHaveLength(1);
    expect(s.state.projectiles[0]).toMatchObject({owner:s.pet.id,credit:s.a.id,range:orb.range,radius:orb.radius,onHit:orb.onHit,abilityId:orb.id});
    expect(s.state.projectiles[0]!.vx).toBeCloseTo(orb.speed);
    expect(s.state.projectiles[0]!.vz).toBeCloseTo(0);
    const landed = s.run(.4);
    expect(damageTo(landed, s.b)).toBe(orb.onHit.damage);
    expect(s.a.blood.charges).toBe(1);
    expect(s.state.stats.players.find(x=>x.unit===s.a.id)).toMatchObject({basicCasts:1,basicHits:1});
    expect(healOf(landed,s.a)).toBe(orb.onHit.healsCaster);
    expect(s.pet.sips).toBe(0); // LMB no longer grants autonomous bite sips as a second heal.
  });

  it("moves at 70% of full flight only during wind-up, and held fire keeps the real cooldown", () => {
    const s = riding();
    s.state.obstacles = [];
    place(s.pet, -4, 4.5); place(s.b, 7, -9);
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.press(0, "primary", 3, 4.5);
    s.run(.2);
    expect(s.pet.x).toBeCloseTo(-4 + .2 * into.speed * into.castMoveMultiplier, 2);
    s.run(.16); // End of wind-up.
    expect(s.pet.attackTimer).toBe(0);
    const x = s.pet.x;
    s.run(.1);
    expect(s.pet.x - x).toBeCloseTo(into.speed * .1, 2);
    s.inputs[0]!.move = { x: 0, z: 0 };
    s.inputs[0]!.holdPrimary = true;
    const releases: number[] = [];
    for (let i=0;i<100;i++) {
      if (of(s.run(TICK_DT), "projectileSpawn").some(e=>e.owner===s.pet.id)) releases.push(i*TICK_DT);
    }
    expect(releases.length).toBeGreaterThanOrEqual(2);
    for(let i=1;i<releases.length;i++) expect(releases[i]! - releases[i-1]!).toBeGreaterThanOrEqual(orb.castTime!+orb.cooldown-TICK_DT);
  });

  it("a snapshot during the ridden wind-up replays one identical projectile release", () => {
    const s = riding();
    s.state.obstacles = [];
    place(s.pet,-4,4.5);place(s.b,3,4.5);
    s.press(0,"primary",3,4.5);
    s.run(.13);
    const copy=JSON.parse(JSON.stringify(s.state)) as MatchState;
    const inputs=s.inputs.map(input=>({...input,press:[],ex:[]}));
    const original:SimEvent[]=[],replayed:SimEvent[]=[];
    for(let i=0;i<45;i++){original.push(...step(s.state,inputs));replayed.push(...step(copy,inputs));}
    expect(of(original,"projectileSpawn").filter(e=>e.owner===s.pet.id)).toHaveLength(1);
    expect(replayed).toEqual(original);
    expect(copy).toEqual(s.state);
  });

  it("cannot use an old melee cone, and dismount, cancellation, stun or death interrupt the pending shot", () => {
    for (const end of ["exit","cancel","stun","death","expiry"] as const) {
      const s = riding();
      s.state.obstacles = [];
      place(s.pet, -4,4.5); place(s.b, -2.3,4.5);
      s.press(0,"primary",0,4.5);
      const wind = s.run(.12);
      expect(damageTo(wind,s.b)).toBe(0);
      expect(of(wind,"projectileSpawn")).toHaveLength(0);
      if(end==="exit") s.press(0,"mobility",-8,4.5);
      if(end==="cancel") s.inputs[0]!.cancel=true;
      if(end==="stun") applyStatus(ctxOf(s.state),s.pet,{id:"stun",duration:.8},{source:s.b});
      if(end==="death") hurt(ctxOf(s.state),s.pet,999,s.b);
      if(end==="expiry") s.a.possess!.time=.01;
      const after=s.run(.6);
      expect(of(after,"projectileSpawn"),end).toHaveLength(0);
      expect(damageTo(after,s.b),end).toBe(0);
      if(!s.pet.dead) expect(s.pet.attackTimer).toBeLessThanOrEqual(0);
    }
  });

  it("she is out toward the cursor at its end or at her key, and it carries home what it drank, frail again", () => {
    const s = riding();
    s.inputs[0]!.aim = { x: 3, z: 4.5 };
    place(s.pet, -4, 4.5);
    s.run(into.time + lunge.out.duration);
    expect(s.a.inside).toBe(-1);
    expect(s.a.x).toBeGreaterThan(-1);
    const t = riding();
    t.a.hp -= 35;
    place(t.pet, -4, 4.5);
    place(t.b, -2.3, 4.5);
    t.pet.sips = 1; // Blood already drunk while the companion hunted by itself.
    t.press(0, "mobility", -8, 4.5);
    const ev = t.run(1);
    expect(t.a.inside).toBe(-1);
    expect(t.pet.maxHp).toBe(bat.hp);
    expect(healOf(ev, t.a)).toBe(hunt.heal);
  });

  it("she is unhurt inside; stunned, it neither flies nor shoots; killed, she is out where it was", () => {
    const s = riding();
    place(s.pet, -4, 4.5);
    expect(hurt(ctxOf(s.state), s.a, 20, s.b)).toBe(false);
    applyStatus(ctxOf(s.state), s.pet, { id: "stun", duration: 0.5 }, { source: s.b });
    place(s.b, -2.3, 4.5);
    s.inputs[0]!.move = { x: -1, z: 0 };
    s.press(0, "primary", 0, 4.5);
    expect(damageTo(s.run(0.3), s.b)).toBe(0);
    expect(s.pet.x).toBeCloseTo(-4);
    hurt(ctxOf(s.state), s.pet, 999, s.b);
    expect(s.a.inside).toBe(-1);
    s.inputs[0]!.move = { x: 0, z: 0 };
    s.run(0.05);
    expect(s.a.inside).toBe(-1);
    expect(s.a.possess).toBeNull();
    expect(Math.hypot(s.a.x + 4, s.a.z - 4.5)).toBeLessThan(1);
  });

  it("what answers a ranged shot answers the bat: a pact turns its share on it, not on her", () => {
    const s = riding();
    place(s.pet, -4, 4.5);
    place(s.b, -2.3, 4.5);
    applyStatus(ctxOf(s.state), s.b, { id: "pact", amount: 0.33, duration: 2 }, { source: s.b });
    const hp = s.pet.hp;
    s.press(0, "primary", 0, 4.5);
    s.run(orb.castTime! + .12);
    expect(hp - s.pet.hp).toBeCloseTo(orb.onHit.damage * 0.33);
    expect(s.a.blood.charges).toBe(1);
  });

  it("it is shoved as a champion is, her inside; killed and called again, it is as frail as ever", () => {
    const s = riding();
    place(s.pet, -4, 4.5);
    knock(ctxOf(s.state), s.pet, 0, 1, 2, 0.2, s.b);
    s.run(0.3);
    expect(s.pet.z).toBeGreaterThan(5.5);
    expect(s.a.inside).toBe(s.pet.id);
    expect(s.a.z).toBeCloseTo(s.pet.z);
    hurt(ctxOf(s.state), s.pet, 999, s.b);
    s.run(0.1);
    for (const slot of ["companion", "mobility"] as const) s.a.cooldowns[slot] = 0;
    s.pet.respawn = 0;
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -3, 4.5);
    s.run(0.1);
    expect(s.pet.dead).toBe(false);
    expect([s.pet.hp, s.pet.maxHp]).toEqual([bat.hp, bat.hp]);
  });
});

describe("Blood Rite", () => {
  it("has the approved 10 m/s sphere speed",()=>expect(spheres.speed).toBe(10));
  const cast = (s: Scene) => {
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 4.5);
  };

  it("goes off a second after it is drawn, and its spheres heal her side near whoever it struck", () => {
    const s = scene();
    place(s.b, -4, 4.5);
    place(s.ally, -8.5, 4.5);
    for (const u of [s.a, s.ally]) hurt(ctxOf(s.state), u, 35, s.b);
    cast(s);
    expect(damageTo(s.run(rite.castTime! + rite.delay - 0.1), s.b)).toBe(0);
    const ev = s.run(1.5);
    expect(damageTo(ev, s.b)).toBe(rite.onHit.damage);
    expect(of(ev, "sphereHome")).toHaveLength(spheres.count);
    expect(healOf(ev, s.ally) + healOf(ev, s.a)).toBe(spheres.count * spheres.heal);
    expect(s.state.spheres).toHaveLength(0);
  });

  it("stays where it was drawn, and gives nothing to who is too far from the struck", () => {
    const s = scene();
    place(s.b, -4, 4.5);
    hurt(ctxOf(s.state), s.a, 35, s.b);
    cast(s);
    s.run(rite.castTime! + 0.1);
    place(s.a, -4, 4.5 + spheres.radius + 3);
    place(s.ally, 12, -8);
    const ev = s.run(2);
    expect(damageTo(ev, s.b)).toBe(rite.onHit.damage);
    expect(of(ev, "spheres")).toHaveLength(0);
  });

  it("only hurts the orb", () => {
    const s = scene();
    place(s.b, 8, -9);
    Object.assign(s.state.orb, { alive: true, x: -4, z: 4.5, vx: 0, vz: 0, hp: 900, maxHp: 900, nextAt: 1e9 });
    cast(s);
    const ev = s.run(2);
    expect(s.state.orb.hp).toBe(900 - rite.onHit.damage);
    expect(of(ev, "spheres")).toHaveLength(0);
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
