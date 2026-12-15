// Efua, the spirit sorceress (docs/champions/efua.md): a Spirit that hangs where it is sent or sits on a fighter (a
// weakened enemy, a steadied friend), a shell that keeps it on, a charge that leaves from the Spirit and shoves along
// its flight, a blink, a fear burst that goes off round the hanging Spirit too, a delayed circle that roots, and a
// circle round her that weakens and silences the enemies in it and steadies her side.
import { describe, expect, it } from "vitest";
import { efua, pyra, rules, spirit, type AbilitySlot } from "@smash/content";
import { TICK_DT, companionOf, createMatch, emptyInput, hasStatus, isImmaterial, isReady, spiritHost, spiritOn, statusOf, step, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { hurt } from "./combat.ts";
import { createRng } from "./rng.ts";
import { applyStatus } from "./status.ts";

interface Scene {
  state: MatchState;
  /** The champions by player slot: even slots are team 0 (Efua is slot 0), odd ones team 1. */
  c: ChampionUnit[];
  /** Efua and her Spirit. */
  a: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** Efua (slot 0) and the others, all human and standing still, the fight on. */
function scene(...others: string[]): Scene {
  const players = ["efua", ...(others.length ? others : ["pyra"])].map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const c = players.map((_, slot) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!);
  const s: Scene = {
    state,
    c,
    a: c[0]!,
    pet: companionOf(state, c[0]!)!,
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
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });

const cowrie = efua.abilities.primary!;
const rush = efua.abilities.secondary!;
const shroud = efua.abilities.mobility!;
const dread = efua.abilities.q!;
const terror = dread.ex!;
const circle = efua.abilities.e!;
const masquerade = efua.abilities.ultimate!;
const cmd = spirit.command;
if (cowrie.kind !== "projectile") throw new Error("expected the Cowrie");
if (rush.kind !== "projectile" || !rush.companionCharge || !rush.onHit.knockback) throw new Error("expected the Spirit Rush");
if (shroud.kind !== "blink") throw new Error("expected the Shroud");
if (dread.kind !== "nova" || !dread.companionBurst) throw new Error("expected Dread");
if (terror.kind !== "nova" || !terror.companionBurst) throw new Error("expected Terror");
if (circle.kind !== "groundAoe") throw new Error("expected the Mask Circle");
if (masquerade.kind !== "buff" || !masquerade.blast) throw new Error("expected Masquerade");
if (cmd.kind !== "spirit") throw new Error("expected the Spirit");

const fearOf = dread.onHit.status!.find((x) => x.id === "fear")!.duration;
const terrorOf = terror.onHit.status!.find((x) => x.id === "fear")!.duration;
const weakenOf = cmd.enemy.status.find((x) => x.id === "weaken")!.amount!;
const hasteOf = cmd.ally.status.find((x) => x.id === "haste")!.amount!;

/** Efua sends the Spirit to (x, z) and it gets there: hanging or sitting when this returns. */
function send(s: Scene, x: number, z: number): SimEvent[] {
  s.a.energy = rules.energy.max;
  s.press(0, "companion", x, z);
  const ev = s.run(1.2);
  expect(s.pet.dead).toBe(false);
  expect(["hang", "sit"]).toContain(s.pet.mode);
  return ev;
}

describe("Efua: Spirit", () => {
  it("hangs where it is sent with nobody within its reach, and is gone 6 s after it came to hang", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 5, 3);
    const ev = send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    expect(s.pet.x).toBeCloseTo(0, 5);
    expect(s.pet.z).toBeCloseTo(3, 5);
    expect(of(ev, "companionSpirit").map((e) => e.host)).toEqual([-1]);
    // 1.2 s have gone since the press, less its flight of 5 m and a bit.
    s.run(cmd.duration - 1.2);
    expect(s.pet.dead).toBe(false);
    const end = s.run(1.2);
    expect(s.pet.dead).toBe(true);
    expect(of(end, "companionLeave")).toHaveLength(1);
    // Not killed: nothing is owed for it.
    expect(s.pet.respawn).toBe(0);
  });

  it("sits on the fighter it lands on: the one nearest the point within 1.2 m of it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, cmd.sit.radius - 0.1, 3);
    const ev = send(s, 0, 3);
    expect(s.pet.mode).toBe("sit");
    expect(spiritHost(s.state, s.pet)).toBe(b);
    expect(spiritOn(s.state, b)).toBe(s.pet);
    expect(of(ev, "companionSpirit").map((e) => e.host)).toEqual([b.id]);
    // It goes where its host goes.
    place(b, 3, -3);
    s.run(TICK_DT * 2);
    expect(Math.hypot(s.pet.x - b.x, s.pet.z - b.z)).toBeCloseTo(cmd.sit.behind, 5);
  });

  it("hangs when the nearest fighter is further than 1.2 m from the point", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, cmd.sit.radius + 0.1, 3);
    send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    expect(hasStatus(b, "weaken")).toBe(false);
  });

  it("hanging, sits on the first fighter to touch it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 5, 3);
    send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    const left = s.pet.modeTime;
    // The enemy walks into it.
    place(b, spirit.radius + b.radius - 0.05, 3);
    s.run(TICK_DT * 2);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    // The same clock runs on: sitting does not start it over.
    expect(s.pet.modeTime).toBeLessThan(left);
    expect(s.pet.modeTime).toBeGreaterThan(left - 0.1);
  });

  it("sits on her when she is the one it lands on", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 5, 3);
    send(s, -5, 3);
    expect(spiritHost(s.state, s.pet)).toBe(a);
    expect(hasStatus(a, "unstoppable")).toBe(true);
    expect(statusOf(a, "haste")?.amount).toBe(hasteOf);
  });

  it("on an enemy: weakens it for as long as it sits, and no longer", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    send(s, 0, 3);
    expect(statusOf(b, "weaken")?.amount).toBe(weakenOf);
    s.run(3);
    expect(statusOf(b, "weaken")?.amount).toBe(weakenOf);
    // Its blows land lighter meanwhile.
    const bolt = pyra.abilities.primary;
    if (bolt?.kind !== "projectile") throw new Error("expected Fire Bolt");
    const hp = a.hp;
    s.press(1, "primary", a.x, a.z);
    s.run(0.8);
    expect(hp - a.hp).toBeCloseTo(bolt.onHit.damage * (1 - weakenOf), 5);
    // Its time up (6 s from when it sat), the weakness goes with it.
    s.run(cmd.duration - 3.8 + 0.5);
    expect(s.pet.dead).toBe(true);
    expect(hasStatus(b, "weaken")).toBe(false);
  });

  it("on an ally: control is thrown off at once, with [unstoppable] 1.5 s, and a haste while it sits", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, , ally] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(ally, 0, 3);
    place(s.c[1]!, 5, -3);
    place(s.c[3]!, 6, -3);
    const ctx = ctxOf(s.state);
    applyStatus(ctx, ally, { id: "stun", duration: 3 }, { source: s.c[1]! });
    applyStatus(ctx, ally, { id: "root", duration: 3 }, { source: s.c[1]! });
    applyStatus(ctx, ally, { id: "burn", duration: 3, amount: 2 }, { source: s.c[1]! });
    send(s, 0, 3);
    expect(spiritHost(s.state, s.pet)).toBe(ally);
    expect(hasStatus(ally, "stun")).toBe(false);
    expect(hasStatus(ally, "root")).toBe(false);
    // Control only: a debuff stays.
    expect(hasStatus(ally, "burn")).toBe(true);
    expect(hasStatus(ally, "unstoppable")).toBe(true);
    expect(statusOf(ally, "haste")?.amount).toBe(hasteOf);
    expect(hasStatus(ally, "weaken")).toBe(false);
    // The steadiness is a moment's; the haste lasts while it sits.
    s.run(cmd.ally.landed[0]!.duration + 0.1);
    expect(hasStatus(ally, "unstoppable")).toBe(false);
    expect(statusOf(ally, "haste")?.amount).toBe(hasteOf);
  });

  it("can be struck while it sits, from behind its host; killed, the ride is over and its command waits", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, , b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -6, 3);
    place(s.c[2]!, -6, 4.5);
    place(b, 2, 3);
    // The host looks away from its ally: the Spirit is on its back, between them.
    s.inputs[1]!.aim = { x: 9, z: 3 };
    place(b2, -3, 3);
    send(s, 2, 3);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    expect(s.pet.x).toBeLessThan(b.x);
    const hp = b.hp;
    // Its ally shoots the Spirit off it: the shot meets the Spirit, not the host.
    for (let i = 0; i < 3 && !s.pet.dead; i++) {
      s.press(3, "primary", b.x, b.z);
      s.run(0.9);
    }
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBeGreaterThan(0);
    expect(b.hp).toBe(hp);
    s.run(0.5);
    expect(hasStatus(b, "weaken")).toBe(false);
  });

  it("is not struck by its host's own shots: they leave from in front of it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    s.inputs[1]!.aim = { x: -5, z: 3 };
    send(s, 0, 3);
    const hp = a.hp;
    s.press(1, "primary", a.x, a.z);
    s.run(0.8);
    expect(a.hp).toBeLessThan(hp);
    expect(s.pet.hp).toBe(spirit.hp);
  });

  it("hangs where its host was when the host dies; gone when she dies", () => {
    // (Two a side: the round goes on when one falls.)
    const s = scene("pyra", "grakk", "pyra");
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(s.c[2]!, -6, -3);
    place(s.c[3]!, 6, -3);
    place(b, 0, 3);
    send(s, 0, 3);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    hurt(ctxOf(s.state), b, b.hp + 1, a, { exact: true });
    expect(b.dead).toBe(true);
    s.run(TICK_DT * 2);
    expect(s.pet.dead).toBe(false);
    expect(s.pet.mode).toBe("hang");
    hurt(ctxOf(s.state), a, a.hp + 1, null, { exact: true, dot: true });
    s.run(TICK_DT * 2);
    expect(s.pet.dead).toBe(true);
  });
});

describe("Efua: Cowrie", () => {
  it("a hit on the enemy the Spirit sits on keeps it out half a second longer", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    send(s, 0, 3);
    const before = s.pet.modeTime;
    const hp = b.hp;
    s.press(0, "primary", b.x, b.z);
    s.run(0.6);
    expect(hp - b.hp).toBe(cowrie.onHit.damage);
    expect(s.pet.modeTime).toBeCloseTo(before - 0.6 + cmd.feed.seconds, 5);
  });

  it("never keeps it out more than 10 s in all", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    send(s, 0, 3);
    // Nearly at its cap already: a hit can add only what is left of the 10 s.
    s.pet.out = cmd.feed.cap - 0.7;
    s.pet.modeTime = 0.65;
    s.press(0, "primary", b.x, b.z);
    s.run(0.6);
    expect(s.pet.dead).toBe(false);
    expect(s.pet.out + s.pet.modeTime).toBeCloseTo(cmd.feed.cap, 5);
    s.run(0.2);
    expect(s.pet.dead).toBe(true);
  });

  it("adds nothing off another enemy", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(ally, -6, -3);
    place(b, 0, 3);
    place(b2, -6, -2);
    send(s, 0, 3);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    const before = s.pet.modeTime;
    const hp = b2.hp;
    s.press(0, "primary", b2.x, b2.z);
    s.run(0.6);
    expect(b2.hp).toBeLessThan(hp);
    expect(s.pet.modeTime).toBeCloseTo(before - 0.6, 5);
  });

  it("adds nothing while the Spirit hangs", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    send(s, -2, -3);
    expect(s.pet.mode).toBe("hang");
    const before = s.pet.modeTime;
    const hp = b.hp;
    s.press(0, "primary", b.x, b.z);
    s.run(0.6);
    expect(b.hp).toBeLessThan(hp);
    expect(s.pet.modeTime).toBeCloseTo(before - 0.6, 5);
  });
});

describe("Efua: Spirit Rush", () => {
  it("leaves from the hanging Spirit: the first enemy on its way is shoved along its flight, and it sits on them", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 4);
    place(b, 5, 3);
    send(s, -3, -3);
    expect(s.pet.mode).toBe("hang");
    place(b, 0, -3);
    const hp = b.hp;
    s.press(0, "secondary", b.x, b.z);
    const wind = s.run(rush.castTime! - TICK_DT * 2);
    // Wound up standing still; nothing has left yet.
    expect(of(wind, "companionSpirit")).toHaveLength(0);
    const ev = s.run(0.8);
    expect(of(ev, "companionSpirit").some((e) => e.rush && e.rush.dx > 0.99)).toBe(true);
    // No shot left her hand.
    expect(of(ev, "projectileSpawn")).toHaveLength(0);
    expect(hp - b.hp).toBe(rush.onHit.damage);
    // Thrown the way the Spirit flew (+x), not away from her (she stands up and to the left of it).
    expect(b.x).toBeCloseTo(rush.onHit.knockback!.distance, 1);
    expect(b.z).toBeCloseTo(-3, 2);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    expect(statusOf(b, "weaken")?.amount).toBe(weakenOf);
  });

  it("is a strong shove: into a wall it slams", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 4);
    place(b, 5, -5);
    send(s, 2, 2);
    // A concrete wall stands at x = 8.
    place(b, 6, 2);
    s.press(0, "secondary", b.x, b.z);
    const ev = s.run(rush.castTime! + 0.6);
    expect(of(ev, "status").some((e) => e.unit === b.id && e.status === "stun")).toBe(true);
    expect(spiritHost(s.state, s.pet)).toBe(b);
  });

  it("with no Spirit out, the same shot leaves her hand: it shoves the same, and nothing sits", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    const hp = b.hp;
    s.press(0, "secondary", b.x, b.z);
    const ev = s.run(rush.castTime! + 0.8);
    expect(of(ev, "projectileSpawn")).toHaveLength(1);
    expect(hp - b.hp).toBe(rush.onHit.damage);
    expect(b.x).toBeCloseTo(rush.onHit.knockback!.distance, 1);
    expect(s.pet.dead).toBe(true);
    expect(hasStatus(b, "weaken")).toBe(false);
  });

  it("tears off the fighter it sits on: off an ally onto an enemy, and past the enemy it left", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -6, 4);
    place(ally, -3, -3);
    place(b, 1, -3);
    place(b2, 6, 5);
    send(s, -3, -3);
    expect(spiritHost(s.state, s.pet)).toBe(ally);
    s.press(0, "secondary", b.x, b.z);
    s.run(rush.castTime! + 0.6);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    // The ally's haste goes with it.
    s.run(0.5);
    expect(hasStatus(ally, "haste")).toBe(false);
    // Off that enemy again, at the other one: the one it leaves is not struck by it.
    s.a.cooldowns.secondary = 0;
    place(b, 1, -3);
    place(b2, 4.5, -3);
    const hp = b.hp;
    s.press(0, "secondary", b2.x, b2.z);
    s.run(rush.castTime! + 0.6);
    expect(b.hp).toBe(hp);
    expect(spiritHost(s.state, s.pet)).toBe(b2);
  });

  it("striking nobody, it hangs where its flight ends, for the time it had left", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 4);
    place(b, 5, 5);
    send(s, -4, -3);
    const left = s.pet.modeTime;
    s.press(0, "secondary", 0, -3);
    s.run(rush.castTime! + 0.6);
    expect(s.pet.mode).toBe("hang");
    expect(s.pet.x).toBeCloseTo(-4 + rush.range, 3);
    expect(s.pet.z).toBeCloseTo(-3, 3);
    expect(s.pet.modeTime).toBeCloseTo(left - rush.castTime! - 0.6, 5);
  });
});

describe("Efua: Shroud", () => {
  it("blinks 5 m to the cursor, immaterial as she fades out", () => {
    const s = scene();
    const [a] = s.c as [ChampionUnit];
    place(a, -5, 3);
    s.press(0, "mobility", 5, 3);
    s.run(shroud.castTime! - TICK_DT * 2);
    expect(isImmaterial(a)).toBe(true);
    s.run(TICK_DT * 4);
    expect(a.x).toBeCloseTo(-5 + shroud.maxRange, 3);
    expect(isImmaterial(a)).toBe(false);
  });
});

describe("Efua: Dread", () => {
  it("enemies within 3 m of her flee her; one beyond it does not", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, 0, 3);
    place(ally, -6, -3);
    place(b, dread.radius - 0.5, 3);
    place(b2, 0, 3 - dread.radius - 1.2);
    s.press(0, "q", 0, 0);
    const wind = s.run(dread.castTime! - TICK_DT * 2);
    expect(of(wind, "nova")).toHaveLength(0);
    const ev = s.run(TICK_DT * 4);
    expect(of(ev, "nova")).toHaveLength(1);
    expect(statusOf(b, "fear")?.time).toBeGreaterThan(fearOf - 0.1);
    expect(statusOf(b, "fear")?.from).toBeUndefined();
    expect(hasStatus(b2, "fear")).toBe(false);
    const x = b.x;
    s.run(0.5);
    expect(b.x).toBeGreaterThan(x + 1.5);
    expect(b.z).toBeCloseTo(3, 1);
    s.run(fearOf);
    expect(hasStatus(b, "fear")).toBe(false);
  });

  it("a second burst goes off round the hanging Spirit, and enemies there flee the Spirit, not her", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, -3);
    place(b, 5, 5);
    send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    // 2 m from the Spirit, far from her.
    place(b, 0, 1);
    s.press(0, "q", 0, 0);
    const ev = s.run(dread.castTime! + TICK_DT * 2);
    const novas = of(ev, "nova");
    expect(novas.map((e) => e.unit).sort()).toEqual([a.id, s.pet.id].sort());
    expect(novas.find((e) => e.unit === s.pet.id)?.radius).toBe(dread.companionBurst!.radius);
    expect(statusOf(b, "fear")?.from).toBe(s.pet.id);
    s.run(0.5);
    // Away from the Spirit is down the z axis; away from her would be up and to the right.
    expect(b.z).toBeLessThan(1 - 1.5);
    expect(b.x).toBeCloseTo(0, 1);
  });

  it("an enemy in both bursts flees the nearer one", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, 0, -1.5);
    place(ally, -6, -3);
    place(b, 5, 5);
    place(b2, 6, 5);
    send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    // Both within 3 m of her and within 3.5 m of the Spirit: one nearer the Spirit, one nearer her.
    place(b, 0.9, 1.4);
    place(b2, -0.9, 0.1);
    s.press(0, "q", 0, 0);
    s.run(dread.castTime! + TICK_DT * 2);
    expect(statusOf(b, "fear")?.from).toBe(s.pet.id);
    expect(statusOf(b2, "fear")?.from).toBeUndefined();
    s.run(0.4);
    // The one nearer the Spirit runs from it (down, toward her side); the other runs from her (up).
    expect(b.z).toBeLessThan(1.4 - 1);
    expect(b2.z).toBeGreaterThan(0.1 + 1);
  });

  it("goes off round her alone while the Spirit sits on somebody", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    // Out of her burst, and the Spirit is on the enemy itself.
    place(a, 0 - dread.radius - 1.2, 3);
    place(b, 0, 3);
    send(s, 0, 3);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    s.press(0, "q", 0, 0);
    const ev = s.run(dread.castTime! + TICK_DT * 2);
    expect(of(ev, "nova").map((e) => e.unit)).toEqual([a.id]);
    expect(hasStatus(b, "fear")).toBe(false);
  });

  it("the enemy the Spirit sits on fears her half as long again", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -2, 3);
    place(b, 0, 3);
    send(s, 0, 3);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    s.press(0, "q", 0, 0);
    s.run(dread.castTime! + TICK_DT * 2);
    const fear = statusOf(b, "fear");
    expect(fear?.total).toBeCloseTo(fearOf * (1 + cmd.enemy.fearLonger), 5);
    // It runs from her: the Spirit is on its back.
    expect(fear?.from).toBeUndefined();
  });

  it("a fear from the Spirit runs from her once the Spirit is gone", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, 0, -2.5);
    place(b, 5, 5);
    send(s, 0, 3);
    place(b, 0, 1);
    s.press(0, "q", 0, 0);
    s.run(dread.castTime! + TICK_DT * 2);
    expect(statusOf(b, "fear")?.from).toBe(s.pet.id);
    hurt(ctxOf(s.state), s.pet, spirit.hp, b, { exact: true });
    expect(s.pet.dead).toBe(true);
    const z = b.z;
    s.run(0.3);
    // Away from her now: up the z axis.
    expect(b.z).toBeGreaterThan(z + 0.5);
  });

  it("Terror: wider round her and round the Spirit, and a longer fear, for a quarter of the bar", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -6, -3);
    place(ally, -6, 4);
    place(b, 6, 5);
    place(b2, 6, 4);
    send(s, 1, 3);
    expect(s.pet.mode).toBe("hang");
    // Outside Dread's reach of both, inside Terror's.
    place(b, -6 + terror.radius - 0.4, -3);
    place(b2, 1, 3 - terror.companionBurst!.radius + 0.4);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(dread.radius + b.radius);
    expect(Math.hypot(b2.x - s.pet.x, b2.z - s.pet.z)).toBeGreaterThan(dread.companionBurst!.radius + b2.radius);
    a.energy = rules.energy.exCost;
    s.press(0, "q", 0, 0, true);
    const ev = s.run(terror.castTime! + TICK_DT * 2);
    expect(of(ev, "abilityFire").map((e) => e.abilityId)).toContain(terror.id);
    expect(a.energy).toBe(0);
    expect(statusOf(b, "fear")?.total).toBeCloseTo(terrorOf, 5);
    expect(statusOf(b2, "fear")?.total).toBeCloseTo(terrorOf, 5);
    expect(statusOf(b2, "fear")?.from).toBe(s.pet.id);
  });
});

describe("Efua: Mask Circle", () => {
  it("goes off 0.9 s after its wind-up: damage and a root for whoever is still in it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 1, 3);
    const hp = b.hp;
    s.press(0, "e", b.x, b.z);
    const before = s.run(circle.castTime! + circle.delay - TICK_DT * 3);
    expect(of(before, "groundSpawn")).toHaveLength(1);
    expect(b.hp).toBe(hp);
    expect(hasStatus(b, "root")).toBe(false);
    s.run(TICK_DT * 6);
    expect(hp - b.hp).toBe(circle.onHit.damage);
    expect(statusOf(b, "root")?.time).toBeGreaterThan(0.85);
    expect(isReady(a, "e")).toBe(false);
  });

  it("misses whoever walked out of it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 1, 3);
    s.press(0, "e", b.x, b.z);
    s.run(circle.castTime! + 0.3);
    place(b, 1 + circle.radius + b.radius + 0.2, 3);
    s.run(circle.delay);
    expect(b.hp).toBe(b.maxHp);
    expect(hasStatus(b, "root")).toBe(false);
  });
});

describe("Efua: Masquerade", () => {
  it("after a second standing still: enemies within 6 m are weakened 4 s and silenced 2 s; her side is steadied and hastened", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, 0, 3);
    place(ally, -3, 3);
    place(b, 4, 3);
    place(b2, 0, 3 - masquerade.radius - 1.5);
    a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    const wind = s.run(masquerade.castTime! - TICK_DT * 2);
    expect(of(wind, "buff")).toHaveLength(0);
    expect(hasStatus(b, "weaken")).toBe(false);
    s.run(TICK_DT * 4);
    expect(a.energy).toBe(0);
    expect(statusOf(b, "weaken")?.amount).toBe(0.25);
    expect(statusOf(b, "weaken")?.total).toBe(4);
    expect(statusOf(b, "silence")?.total).toBe(2);
    expect(hasStatus(b2, "weaken")).toBe(false);
    expect(hasStatus(b2, "silence")).toBe(false);
    // Two debuffs on one enemy still count as one target. Allied buffs add no hits.
    expect(s.state.stats.players.find(p => p.unit === a.id)).toMatchObject({
      ultimates: 1, ultimateTargets: 1, ultimateDamage: 0,
    });
    for (const u of [a, ally]) {
      expect(statusOf(u, "unstoppable")?.total).toBe(2);
      expect(statusOf(u, "haste")?.amount).toBe(0.25);
      expect(statusOf(u, "haste")?.total).toBe(3);
    }
    // Silenced, not disarmed, and the weakness outlasts the silence.
    s.run(2.1);
    expect(hasStatus(b, "silence")).toBe(false);
    expect(hasStatus(b, "weaken")).toBe(true);
  });
});
