// Efua, the spirit sorceress (docs/champions/efua.md): a Spirit that hangs where it is sent or sits on a fighter (a
// weakened enemy, a quickened friend), a shell that keeps it on, a charge that leaves from the Spirit and shoves along
// its flight, a blink, a fear burst that goes off round the hanging Spirit too, a delayed circle that slows, and a
// wave out of her that hurts, slows and silences the less the further it has run.
import { describe, expect, it } from "vitest";
import { efua, pyra, rules, spirit, type AbilitySlot } from "@smash/content";
import { TICK_DT, companionOf, createMatch, emptyInput, hasStatus, isImmaterial, isReady, secondPressOf, spiritHost, spiritOn, statusOf, step, visibleTo, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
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
if (masquerade.kind !== "nova" || !masquerade.wave?.falloff) throw new Error("expected Masquerade");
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
  it("hangs where it is sent with nobody within its reach, and is gone 5 s after it came to hang", () => {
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

  it("sits on the fighter it lands on: the one nearest the point within its reach", () => {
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

  it("hangs when no enemy is within 3 m of the point and no friend within 1.5 m", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(b, cmd.sit.reach + 0.1, 3);
    place(a, 0, 3 + cmd.sit.radius + 0.1);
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
    // The enemy walks into it.
    place(b, spirit.radius + b.radius - 0.05, 3);
    s.run(TICK_DT * 2);
    expect(spiritHost(s.state, s.pet)).toBe(b);
  });

  it("sits on her when she is the one it lands on", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 5, 3);
    send(s, -5, 3);
    expect(spiritHost(s.state, s.pet)).toBe(a);
    expect(statusOf(a, "haste")?.amount).toBe(hasteOf);
  });

  it("on an enemy: weakens it for as long as it sits, and no longer", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    send(s, 0, 3);
    expect(statusOf(b, "weaken")?.amount).toBe(weakenOf);
    // Its blows land lighter meanwhile.
    const bolt = pyra.abilities.primary;
    if (bolt?.kind !== "projectile") throw new Error("expected Fire Bolt");
    const hp = a.hp;
    s.press(1, "primary", a.x, a.z);
    s.run(0.8);
    expect(hp - a.hp).toBeCloseTo(bolt.onHit.damage * (1 - weakenOf), 5);
    // Its time up, the weakness goes with it.
    s.run(cmd.sit.duration);
    expect(s.pet.dead).toBe(true);
    expect(hasStatus(b, "weaken")).toBe(false);
  });

  it("worn, it fills the bar by 5 a second for as long as it sits, hers and an ally's", () => {
    const surge = cmd.ally.status.find((x) => x.id === "surge")!.amount!;
    for (const who of [0, 2]) {
      const s = scene("pyra", "grakk", "pyra");
      place(s.a, -5, 3);
      place(s.c[1]!, 9, -8);
      place(s.c[3]!, 9, 8);
      // Off the dais, which gives energy of its own.
      place(s.c[2]!, -9, -5);
      const host = s.c[who]!;
      s.a.energy = rules.energy.max;
      s.press(0, "companion", host.x, host.z);
      for (let i = 0; i < 120 && (s.pet.dead || s.pet.mode !== "sit"); i++) s.run(TICK_DT);
      expect(spiritHost(s.state, s.pet)).toBe(host);
      host.energy = 0;
      s.run(cmd.sit.duration);
      s.run(1);
      expect(s.pet.dead).toBe(true);
      expect(host.energy).toBeGreaterThanOrEqual(surge * cmd.sit.duration - 1e-6);
      expect(host.energy).toBeLessThan(surge * (cmd.sit.duration + 0.5));
      expect(hasStatus(host, "surge")).toBe(false);
    }
  });

  it("on an ally: control is thrown off at once, and a haste for as long as it sits; nothing steadies them", () => {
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
    expect(hasStatus(ally, "unstoppable")).toBe(false);
    expect(statusOf(ally, "haste")?.amount).toBe(hasteOf);
    expect(hasStatus(ally, "weaken")).toBe(false);
    // Thrown off once, not held off: the next stun lands.
    applyStatus(ctx, ally, { id: "stun", duration: 0.1 }, { source: s.c[1]! });
    expect(hasStatus(ally, "stun")).toBe(true);
    s.run(s.pet.modeTime - 0.1);
    expect(statusOf(ally, "haste")?.amount).toBe(hasteOf);
    s.run(0.6);
    expect(s.pet.dead).toBe(true);
    expect(hasStatus(ally, "haste")).toBe(false);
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
    for (let i = 0; i < 4 && !s.pet.dead; i++) {
      s.pet.modeTime = cmd.sit.duration;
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
  it("R again while sitting on an enemy yanks them toward the cursor (or away from Efua if aimed on them) and leaves", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    expect(secondPressOf(a)?.slot).toBe("companion");
    const hp = b.hp;
    // Aim past the host in -z: yanks toward -z after cmd.yank.windup, then leaves so RMB cannot immediately re-attach.
    s.press(0, "companion", 0, -6);
    const wind = s.run(cmd.yank.windup - TICK_DT * 2);
    expect(of(wind, "companionWhistle")).toHaveLength(1);
    expect(s.pet.mode).toBe("yank");
    expect(secondPressOf(a)).toBeNull();
    const afterYank = s.run(0.4);
    expect(hp - b.hp).toBe(cmd.yank.onHit.damage);
    expect(b.x).toBeCloseTo(0, 1);
    expect(b.z).toBeCloseTo(3 - cmd.yank.onHit.knockback!.distance, 1);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(0);
    expect(of(afterYank, "companionLeave")).toHaveLength(1);
    expect(spiritHost(s.state, s.pet)).toBeUndefined();

    // Aimed directly on the host (< 0.7 m): yanks straight away from Efua (+x), slams into a wall, and leaves.
    a.cooldowns.companion = 0;
    place(a, 1, 2);
    place(b, 6, 2);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    s.press(0, "companion", b.x, b.z);
    const slamEv = s.run(cmd.yank.windup + 0.45);
    expect(of(slamEv, "status").some((e) => e.unit === b.id && e.status === "stun")).toBe(true);
    expect(s.pet.dead).toBe(true);
    expect(of(slamEv, "companionLeave")).toHaveLength(1);
  });

  it("R yank misses and leaves when the enemy host turns immaterial before the wind-up finishes", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 1, 3);
    send(s, 1, 3);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    const hp = b.hp;
    s.press(0, "companion", 1, -6);
    s.run(cmd.yank.windup - 0.12);
    s.press(1, "mobility", 6, 3);
    const ev = s.run(0.18);
    expect(b.hp).toBe(hp);
    expect(s.pet.dead).toBe(true);
    expect(of(ev, "companionLeave")).toHaveLength(1);
  });
});

describe("Efua: Cowrie", () => {
  it("a hit on the enemy the Spirit sits on keeps it out half a second longer and cuts Spirit Rush's cooldown", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 0, 3);
    send(s, 0, 3);
    a.cooldowns.secondary = 4;
    const before = s.pet.modeTime;
    const hp = b.hp;
    s.press(0, "primary", b.x, b.z);
    s.run(0.6);
    expect(hp - b.hp).toBe(cowrie.onHit.damage);
    expect(s.pet.modeTime).toBeCloseTo(before - 0.6 + cmd.feed.seconds, 5);
    expect(a.cooldowns.secondary).toBeCloseTo(4 - 0.6 - cmd.feed.cutCooldown!.seconds, 5);
  });

  it("sitting has a time of its own, 3 s from when it sits, however long it hung, and R again is open for all of it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 6, -6);
    send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    s.run(s.pet.modeTime - 0.2);
    expect(s.pet.mode).toBe("hang");
    // Taken up at its last moment by her, it sits its whole time.
    place(a, 0, 3);
    s.run(TICK_DT);
    expect(spiritHost(s.state, s.pet)).toBe(a);
    expect(s.pet.modeTime).toBeCloseTo(cmd.sit.duration, 1);
    s.run(cmd.sit.duration - 0.1);
    expect(spiritHost(s.state, s.pet)).toBe(a);
    s.run(0.2);
    expect(s.pet.dead).toBe(true);
    // Sent straight onto an enemy, the same.
    a.cooldowns.companion = 0;
    a.energy = rules.energy.max;
    place(a, -5, 3);
    place(b, 1, 3);
    s.press(0, "companion", b.x, b.z);
    for (let i = 0; i < 120 && (s.pet.dead || s.pet.mode !== "sit"); i++) s.run(TICK_DT);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    expect(s.pet.modeTime).toBeCloseTo(cmd.sit.duration, 1);
    // R again is open for all of it.
    s.run(cmd.sit.duration - 0.1);
    expect(secondPressOf(a)?.slot).toBe("companion");
  });

  it("on her own back, any hit keeps it out longer, the orb and a companion too, and cuts no cooldown", () => {
    const s = scene("solara");
    s.state.obstacles = [];
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    const hit = (what: string, at: () => { x: number; z: number }) => {
      place(a, at().x - 5, at().z);
      a.cooldowns.primary = a.cooldowns.companion = 0;
      if (s.pet.dead) send(s, a.x, a.z);
      expect(spiritHost(s.state, s.pet), what).toBe(a);
      a.cooldowns.secondary = 4;
      const before = s.pet.modeTime;
      s.press(0, "primary", at().x, at().z);
      const ev = s.run(0.7);
      expect(of(ev, "damage").some((e) => e.source === a.id), what).toBe(true);
      expect(s.pet.modeTime, what).toBeCloseTo(before - 0.7 + cmd.feed.seconds, 5);
      expect(a.cooldowns.secondary, what).toBeCloseTo(4 - 0.7, 5);
    };
    place(b, 6, 6);
    hit("an enemy", () => b);
    b.energy = rules.energy.max;
    s.press(1, "companion", 2, 4);
    s.run(1);
    const disc = companionOf(s.state, b)!;
    expect(disc.mode).toBe("stand");
    place(b, 9, 8);
    hit("a companion", () => disc);
    place(b, 9, -8);
    Object.assign(s.state.orb, { alive: true, x: 0, z: 0, vx: 0, vz: 0, hp: 200, maxHp: 200, nextAt: 1e9 });
    hit("the orb", () => s.state.orb);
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

  it("is a strong shove (2.5 m): into a wall it slams, and the Spirit sits on whom it slammed", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 4);
    place(b, 5, -5);
    send(s, 2, 2);
    // A concrete wall stands at x = 8.
    expect(rush.onHit.knockback!.distance).toBeGreaterThanOrEqual(rules.impact.minShove);
    place(b, 5.5, 2);
    s.press(0, "secondary", b.x, b.z);
    const ev = s.run(rush.castTime! + 0.6);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([b.id]);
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

  it("with the Spirit on somebody, friend or foe, is a plain shot from her hand: the Spirit stays, its host is not shoved, others are", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    const shoot = (at: ChampionUnit) => {
      a.cooldowns.secondary = 0;
      const [x, hp] = [at.x, at.hp];
      s.press(0, "secondary", at.x, at.z);
      const ev = s.run(rush.castTime! + 0.6);
      expect(of(ev, "projectileSpawn")).toHaveLength(1);
      expect(hp - at.hp).toBe(rush.onHit.damage);
      return at.x - x;
    };
    place(a, -6, 3);
    place(ally, -6, -3);
    place(b, 1, 3);
    place(b2, 9, -9);
    send(s, ally.x, ally.z);
    expect(spiritHost(s.state, s.pet)).toBe(ally);
    expect(shoot(b)).toBeCloseTo(rush.onHit.knockback!.distance, 1);
    expect(spiritHost(s.state, s.pet)).toBe(ally);
    s.run(cmd.sit.duration);
    expect(s.pet.dead).toBe(true);
    // On an enemy: that one is hurt and stays put, another is thrown.
    a.cooldowns.companion = 0;
    place(b, 1, 3);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    expect(shoot(b)).toBeCloseTo(0, 2);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    s.pet.modeTime = cmd.sit.duration;
    place(b, 5, -5);
    place(b2, 0, 3);
    expect(shoot(b2)).toBeCloseTo(rush.onHit.knockback!.distance, 1);
    expect(spiritHost(s.state, s.pet)).toBe(b);
  });

  it("striking nobody, it hangs where its flight ends, for the time it had left", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, 0, 4);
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
  it("blinks 7.5 m to the cursor, immaterial as she fades out, no quicker after it, and slows on departure without hitting a distant Spirit host", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, -3.5, 3);
    s.press(0, "mobility", 5, 3);
    s.run(shroud.castTime! - TICK_DT * 2);
    expect(isImmaterial(a)).toBe(true);
    s.run(TICK_DT * 4);
    expect(a.x).toBeCloseTo(-5 + shroud.maxRange, 3);
    expect(isImmaterial(a), "still coming back").toBe(true);
    s.run(shroud.immaterial!.after!);
    expect(isImmaterial(a)).toBe(false);
    expect(hasStatus(a, "haste")).toBe(false);
    expect(hasStatus(b, "slow")).toBe(true);
    expect(hasStatus(b, "blind")).toBe(false);
    // Wait out departure slow, then check a distant Spirit host is unaffected by Shroud.
    s.run(1.5);
    a.cooldowns.mobility = 0;
    place(b, 6, -3);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    s.press(0, "mobility", -6, 3);
    s.run(shroud.castTime! + TICK_DT * 3);
    expect(hasStatus(b, "blind")).toBe(false);
    expect(hasStatus(b, "slow")).toBe(false);
  });
});

describe("Efua: Dread", () => {
  it("shields her and enemies within 3.5 m of her flee her, unhurt; one beyond it does not", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, 0, 3);
    place(ally, -6, -3);
    place(b, dread.radius - 0.5, 3);
    place(b2, 0, 3 - dread.radius - 1.2);
    const bHp = b.hp;
    const b2Hp = b2.hp;
    s.press(0, "q", 0, 0);
    const wind = s.run(dread.castTime! - TICK_DT * 2);
    expect(of(wind, "nova")).toHaveLength(0);
    const ev = s.run(TICK_DT * 4);
    expect(of(ev, "nova")).toHaveLength(1);
    expect(statusOf(a, "shield")?.amount).toBe(25);
    expect(bHp - b.hp).toBe(dread.onHit.damage);
    expect(b2.hp).toBe(b2Hp);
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
    // Too far from the Spirit for it to leap onto him, inside its burst; far from her.
    const at = 3 - cmd.sit.reach - 0.2;
    place(b, 0, at);
    s.press(0, "q", 0, 0);
    const ev = s.run(dread.castTime! + TICK_DT * 2);
    const novas = of(ev, "nova");
    expect(novas.map((e) => e.unit).sort()).toEqual([a.id, s.pet.id].sort());
    expect(novas.find((e) => e.unit === s.pet.id)?.radius).toBe(dread.companionBurst!.radius);
    expect(statusOf(b, "fear")?.from).toBe(s.pet.id);
    s.run(0.5);
    // Away from the Spirit is down the z axis; away from her would be up and to the right.
    expect(b.z).toBeLessThan(at - 1.5);
    expect(b.x).toBeCloseTo(0, 1);
  });

  it("an enemy in both bursts flees the nearer one", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, 0, -3.5);
    place(ally, -6, -3);
    place(b, 5, 5);
    place(b2, 6, 5);
    send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    // Both in both bursts, out of the Spirit's leap: one nearer the Spirit, one nearer her.
    place(b, 1, -0.04);
    place(b2, -1, -0.4);
    s.press(0, "q", 0, 0);
    s.run(dread.castTime! + TICK_DT * 2);
    expect(statusOf(b, "fear")?.from).toBe(s.pet.id);
    expect(statusOf(b2, "fear")?.from).toBeUndefined();
    s.run(0.4);
    // The one nearer the Spirit runs from it (down, toward her side); the other runs from her (up).
    expect(b.z).toBeLessThan(-0.04 - 1);
    expect(b2.z).toBeGreaterThan(-0.4 + 1);
  });

  it("goes off round the Spirit on an enemy too, however far: its host flees her, whoever stands by flees the Spirit", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -7, 3);
    place(ally, -7, -3);
    place(b, 1, 3);
    place(b2, 6, -5);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    place(b2, 1, 0.5);
    s.press(0, "q", 0, 0);
    const ev = s.run(dread.castTime! + TICK_DT * 2);
    expect(of(ev, "nova").map((e) => e.unit).sort()).toEqual([a.id, s.pet.id].sort());
    // Unhurt, both.
    expect(of(ev, "damage")).toHaveLength(0);
    expect(statusOf(b, "fear")?.total).toBeCloseTo(fearOf * (1 + cmd.enemy.fearLonger), 5);
    expect(statusOf(b, "fear")?.from).toBeUndefined();
    expect(statusOf(b2, "fear")?.total).toBeCloseTo(fearOf, 5);
    expect(statusOf(b2, "fear")?.from).toBe(s.pet.id);
    const x = b.x;
    s.run(0.5);
    expect(b.x).toBeGreaterThan(x + 1.5);
    expect(b2.z).toBeLessThan(0.5 - 1.5);
  });

  it("goes off round her alone while the Spirit sits on her: one burst, one fear", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, 0 - dread.radius - 1.2, 3);
    place(b, 0, 3);
    send(s, a.x, a.z);
    expect(spiritHost(s.state, s.pet)).toBe(a);
    s.press(0, "q", 0, 0);
    const ev = s.run(dread.castTime! + TICK_DT * 2);
    expect(of(ev, "nova").map((e) => e.unit)).toEqual([a.id]);
    expect(hasStatus(b, "fear")).toBe(false);
  });

  it("goes off round the ally the Spirit sits on, however far: enemies by them flee the ally", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -8, 3);
    place(ally, 1, 3);
    place(b, 9, -8);
    place(b2, 9, 8);
    send(s, ally.x, ally.z);
    expect(spiritHost(s.state, s.pet)).toBe(ally);
    place(b, 3, 3);
    s.press(0, "q", 0, 0);
    const ev = s.run(dread.castTime! + TICK_DT * 2);
    expect(of(ev, "nova").map((e) => e.unit).sort()).toEqual([a.id, s.pet.id].sort());
    expect(statusOf(b, "fear")?.from).toBe(s.pet.id);
    expect(statusOf(b, "fear")?.total).toBeCloseTo(fearOf, 5);
    expect(hasStatus(ally, "fear")).toBe(false);
    s.run(0.5);
    expect(b.x).toBeGreaterThan(3 + 1.5);
  });

  it("the enemy the Spirit sits on fears her 30% longer", () => {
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
    place(a, 0, -5);
    place(b, 5, 5);
    send(s, 0, 3);
    place(b, 0, 3 - cmd.sit.reach - 0.1);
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

  it("Terror: wider round her and round the Spirit, shield and damage, and a longer fear, for a quarter of the bar", () => {
    const s = scene("pyra", "grakk", "pyra");
    const [a, b, ally, b2] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(a, -6, -3);
    place(ally, -6, 4);
    place(b, 6, 5);
    place(b2, 6, 4);
    send(s, 1, 3);
    expect(s.pet.mode).toBe("hang");
    // Outside Dread's reach of both, inside Terror's.
    place(b, -6 + terror.radius - 0.2, -3);
    place(b2, 1, 3 - terror.companionBurst!.radius + 0.4);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(dread.radius + b.radius);
    expect(Math.hypot(b2.x - s.pet.x, b2.z - s.pet.z)).toBeGreaterThan(dread.companionBurst!.radius + b2.radius);
    const bHp = b.hp;
    a.energy = rules.energy.exCost;
    s.press(0, "q", 0, 0, true);
    const ev = s.run(terror.castTime! + TICK_DT * 2);
    expect(of(ev, "abilityFire").map((e) => e.abilityId)).toContain(terror.id);
    // Spent exCost, then earned hit energy from catching both enemies with 6 damage.
    expect(a.energy).toBeLessThan(rules.energy.exCost);
    expect(statusOf(a, "shield")?.amount).toBe(25);
    expect(bHp - b.hp).toBe(terror.onHit.damage);
    expect(statusOf(b, "fear")?.total).toBeCloseTo(terrorOf, 5);
    expect(statusOf(b2, "fear")?.total).toBeCloseTo(terrorOf, 5);
    expect(statusOf(b2, "fear")?.from).toBe(s.pet.id);
  });
});

describe("Efua: Mask Circle", () => {
  it("goes off 0.7 s after its wind-up: damage, slow and lento for whoever is still in it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 1, 3);
    const hp = b.hp;
    s.press(0, "e", b.x, b.z);
    const before = s.run(circle.castTime! + circle.delay - TICK_DT * 3);
    expect(of(before, "groundSpawn")).toHaveLength(1);
    expect(b.hp).toBe(hp);
    expect(hasStatus(b, "slow")).toBe(false);
    expect(hasStatus(b, "lento")).toBe(false);
    s.run(TICK_DT * 6);
    expect(hp - b.hp).toBe(circle.onHit.damage);
    expect(statusOf(b, "slow")?.amount).toBe(0.4);
    expect(statusOf(b, "slow")?.time).toBeGreaterThan(1.3);
    expect(statusOf(b, "lento")?.amount).toBe(0.4);
    expect(statusOf(b, "lento")?.time).toBeGreaterThan(2.3);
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
    expect(hasStatus(b, "slow")).toBe(false);
    expect(hasStatus(b, "lento")).toBe(false);
  });
});

describe("Efua: Masquerade", () => {
  const wave = masquerade.wave!;
  const { from, min } = wave.falloff!;
  const timeOf = (id: "slow" | "lento" | "silence") => masquerade.onHit.status!.find((x) => x.id === id)!.duration;

  it("runs out of her in 0.6 s: whole up close, its damage and times falling to 30% at the edge, nothing past it", () => {
    const s = scene("pyra", "grakk", "pyra", "grakk", "pyra");
    const [a, near, ally, mid, , out] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    const midAt = (from + masquerade.radius) / 2;
    place(a, 0, 3);
    place(near, from - 0.2, 3);
    place(mid, 0, 3 - midAt);
    place(ally, -3, 3);
    place(s.c[4]!, -4, 6);
    place(out, 0, 3 + masquerade.radius + 1.5);
    a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    expect(of(s.run(masquerade.castTime! - TICK_DT * 2), "nova")).toHaveLength(0);
    expect(near.hp).toBe(near.maxHp);
    const ev = [...s.run(TICK_DT * 3)];
    expect(a.energy).toBe(0);
    // It has only just left her: nobody at half its way yet.
    expect(mid.hp).toBe(mid.maxHp);
    ev.push(...s.run(wave.duration));
    const struck = (u: ChampionUnit) => ({
      damage: of(ev, "damage").filter((e) => e.target === u.id).map((e) => e.amount),
      times: Object.fromEntries(of(ev, "status").filter((e) => e.unit === u.id).map((e) => [e.status, e.duration])),
    });
    expect(struck(near)).toEqual({ damage: [masquerade.onHit.damage], times: { slow: timeOf("slow"), lento: timeOf("lento"), silence: timeOf("silence") } });
    const half = (1 + min) / 2;
    const m = struck(mid);
    expect(m.damage).toHaveLength(1);
    expect(m.damage[0]).toBeCloseTo(masquerade.onHit.damage * half, 4);
    for (const id of ["slow", "lento", "silence"] as const) expect(m.times[id]).toBeCloseTo(timeOf(id) * half, 4);
    // As strong as ever while it lasts; the slow is a fading one.
    expect(statusOf(mid, "lento")?.amount).toBe(masquerade.onHit.status!.find((x) => x.id === "lento")!.amount);
    expect(statusOf(mid, "slow")?.fading).toBe(true);
    expect(struck(out)).toEqual({ damage: [], times: {} });
    // Nothing for her side, herself included.
    for (const u of [a, ally]) {
      expect(struck(u)).toEqual({ damage: [], times: {} });
      expect(hasStatus(u, "unstoppable")).toBe(false);
      expect(hasStatus(u, "haste")).toBe(false);
    }
    // Three statuses on one enemy still count as one target.
    expect(s.state.stats.players.find((p) => p.unit === a.id)).toMatchObject({ ultimates: 1, ultimateTargets: 2 });
  });

  it("reaches the edge last, and stays where it was let go as she walks on", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    const far = masquerade.radius - 0.5;
    place(a, 0, 3);
    place(b, 0, 3 - far);
    a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    s.run(masquerade.castTime! + 0.05);
    place(a, 9, 3);
    expect(b.hp).toBe(b.maxHp);
    s.run(wave.duration * 0.6);
    expect(b.hp).toBe(b.maxHp);
    s.run(wave.duration * 0.4 + 0.05);
    expect(b.maxHp - b.hp).toBeCloseTo(masquerade.onHit.damage * (1 - (1 - min) * ((far - from) / (masquerade.radius - from))), 3);
  });

  it("wears down a crate at the edge less than one beside her", () => {
    const s = scene();
    place(s.a, 0, 3);
    place(s.c[1]!, 0, -9);
    const hp = 100;
    const make = (id: number, x: number) => ({ ...s.state.obstacles.find((o) => o.kind === "crate")!, id, x, z: 3, hp, maxHp: hp, alive: true, vx: 0, vz: 0 });
    s.state.obstacles = s.state.obstacles.some((o) => o.kind === "crate") ? [make(9001, 1.8), make(9002, -7)] : [];
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    s.run(masquerade.castTime! + wave.duration + 0.1);
    const [close, edge] = s.state.obstacles;
    expect(hp - close!.hp).toBeCloseTo(masquerade.onHit.damage, 3);
    expect(hp - edge!.hp).toBeGreaterThan(0);
    expect(hp - edge!.hp).toBeLessThan(masquerade.onHit.damage * 0.6);
  });
});

describe("Efua: the link to the Spirit", () => {
  it("snaps past 15 m: the Spirit is gone, and what it gave its host goes with it", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, 0, -1);
    place(b, 0, 8);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    // Its back is what counts: just inside the link it holds.
    place(a, s.pet.x, s.pet.z - cmd.leash.range + 0.1);
    s.run(0.3);
    expect(s.pet.dead).toBe(false);
    place(a, s.pet.x, s.pet.z - cmd.leash.range - 0.1);
    const ev = s.run(TICK_DT * 2);
    expect(s.pet.dead).toBe(true);
    expect(of(ev, "companionLeave")).toMatchObject([{ unit: s.pet.id, snapped: true }]);
    s.run(0.5);
    expect(hasStatus(b, "weaken")).toBe(false);
  });

  it("snaps from a hanging Spirit too; one whose time is up leaves without snapping", () => {
    const s = scene();
    const a = s.a;
    place(a, -5, 3);
    place(s.c[1]!, 5, -5);
    send(s, 0, 3);
    expect(s.pet.mode).toBe("hang");
    expect(of(s.run(cmd.duration + 0.5), "companionLeave")[0]?.snapped).toBeUndefined();
    a.cooldowns.companion = 0;
    a.energy = 100;
    send(s, 0, 3);
    place(a, -cmd.leash.range - 0.5, 3);
    expect(of(s.run(TICK_DT * 2), "companionLeave")[0]?.snapped).toBe(true);
  });

  it("Spirit Rush ends where the link does, and the Spirit hangs there", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -7, 0);
    place(b, 5, 6);
    send(s, 1, -4);
    s.press(0, "secondary", 9, -4);
    s.run(rush.castTime! + 0.5);
    expect(s.pet.mode).toBe("hang");
    const far = Math.hypot(s.pet.x - a.x, s.pet.z - a.z);
    expect(far).toBeLessThanOrEqual(cmd.leash.range);
    expect(far).toBeGreaterThan(cmd.leash.range - rush.speed * TICK_DT - 0.01);
  });

  it("Shroud aimed at a Spirit that sits lands her beside its host, on her side; the Spirit stays on", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -6, 3);
    place(b, 4, 3);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    s.press(0, "mobility", s.pet.x, s.pet.z);
    const ev = s.run(shroud.castTime! + TICK_DT * 3);
    // 10 m away, past the blink's own 7.5 m.
    expect(of(ev, "blink")[0]?.swapped).toBeUndefined();
    expect(a.x).toBeCloseTo(b.x - a.radius - b.radius - 0.2, 1);
    expect(a.z).toBeCloseTo(3, 1);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    // Aimed elsewhere, it is a plain blink.
    s.run(0.3);
    a.cooldowns.mobility = 0;
    s.press(0, "mobility", -6, 3);
    s.run(shroud.castTime! + TICK_DT * 3);
    expect(a.x).toBeCloseTo(b.x - a.radius - b.radius - 0.2 - shroud.maxRange, 1);
  });

  it("Shroud with the Spirit on herself is a plain blink", () => {
    const s = scene();
    place(s.a, -4, 3);
    place(s.c[1]!, 5, -5);
    send(s, -4, 3);
    expect(spiritHost(s.state, s.pet)).toBe(s.a);
    s.press(0, "mobility", -2.5, 3);
    s.run(shroud.castTime! + TICK_DT * 3);
    expect(s.a.x).toBeCloseTo(-2.5, 1);
  });
});

describe("Efua: Spirit synergies", () => {
  it("Shroud aimed at a hanging Spirit swaps places with it and leaves the Spirit in the slow puff", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, -3.5, 3);
    // Hanging Spirit 9.5 m away (past Shroud's 7.5 m maxRange, inside the link's 15 m).
    send(s, 4.5, 3);
    expect(s.pet.mode).toBe("hang");
    s.press(0, "mobility", 4.5, 3);
    const ev = s.run(shroud.castTime! + TICK_DT * 3);
    const blink = of(ev, "blink")[0];
    expect(blink?.swapped).toBe(true);
    expect(a.x).toBeCloseTo(4.5, 2);
    expect(a.z).toBeCloseTo(3, 2);
    // The Spirit is where she left from, and leaps from there onto the enemy she got away from.
    expect(spiritHost(s.state, s.pet)).toBe(b);
    expect(hasStatus(b, "slow")).toBe(true);
  });

  it("Spirit reveals a veiled enemy within 5 m", () => {
    const s = scene("gochu");
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -8, 3);
    place(b, 4, 3);
    // Veil puts Gochu out of sight until the Spirit arrives within revealRange (5 m).
    s.press(1, "q", 4, 3);
    s.run(TICK_DT * 2);
    expect(visibleTo(s.state, 0, b)).toBe(false);
    // Send Spirit 3 m from Gochu (outside sit radius 1.5 m, inside revealRange 5 m).
    send(s, 1, 3);
    expect(s.pet.mode).toBe("hang");
    expect(visibleTo(s.state, 0, b)).toBe(true);
  });

  it("Mask Circle hitting the enemy carrying her Spirit cuts Shroud & Dread cooldowns by 1.5 s and grants +10 energy", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 1, 3);
    send(s, b.x, b.z);
    expect(spiritHost(s.state, s.pet)).toBe(b);
    a.cooldowns.mobility = 5;
    a.cooldowns.q = 5;
    a.energy = 20;
    s.press(0, "e", b.x, b.z);
    const ev = s.run(circle.castTime! + circle.delay + TICK_DT * 3);
    const burst = of(ev, "groundBurst")[0];
    expect(burst?.resonant).toBe(true);
    // Both Shroud and Dread had elapsed ~0.95 s during cast+delay PLUS 1.5 s refund.
    expect(a.cooldowns.mobility).toBeCloseTo(5 - (circle.castTime! + circle.delay + TICK_DT * 3) - 1.5, 1);
    expect(a.cooldowns.q).toBeCloseTo(5 - (circle.castTime! + circle.delay + TICK_DT * 3) - 1.5, 1);
    // Base hit energy + 10 bonus energy (exceeds 25).
    expect(a.energy).toBeGreaterThanOrEqual(30);
  });

  it("Spirit Rush winds up faster (0.35 s) while the Spirit sits on Efua herself", () => {
    const s = scene();
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -5, 3);
    place(b, 2, 3);
    send(s, a.x, a.z);
    expect(spiritHost(s.state, s.pet)).toBe(a);
    s.press(0, "secondary", b.x, b.z);
    s.run(TICK_DT);
    expect(a.cast?.total).toBeCloseTo(rush.selfSpiritCastTime!, 5);
    s.run(rush.selfSpiritCastTime!);
    expect(a.cast).toBeNull();
    expect(s.pet.mode).toBe("sit");
    expect(s.state.projectiles.some((p) => p.abilityId === rush.id)).toBe(true);
  });
});
