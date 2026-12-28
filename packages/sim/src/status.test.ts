// The status system (status.ts, content statuses.ts): stacking, immunities, what each status blocks, periodic
// statuses, and the data-only "buff" ability kind. Each rule gets a small deterministic situation (CLAUDE.md rule 5).
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { STATUSES, STATUS_IDS, gochu, grakk, lune, pyra, quill, rules, type Ability } from "@smash/content";
import {
  TICK_DT,
  abilityBlocked,
  abilityBlocker,
  canReceive,
  championOfSlot,
  championOfTeam,
  createMatch,
  createRng,
  emptyInput,
  hasStatus,
  isSuppressed,
  pointVisibleTo,
  setStatus,
  statFactor,
  statusOf,
  statusStrength,
  statusTime,
  step,
  veiledFrom,
  visibleTo,
  type ChampionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";
import { applyOnHit, heal, hurt } from "./combat.ts";
import { addBarbs, addStacks, applyStatus, barbStacks, cleanse, prolongStatus, stacksOf } from "./status.ts";
import type { Ctx } from "./context.ts";
import { flight, lend } from "./testKinds.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  inputs: PlayerInput[];
  run(seconds: number): SimEvent[];
  press(slot: number, key: PlayerInput["press"][number], aimX: number, aimZ: number): void;
  /** A context for calling sim functions directly, collecting their events. */
  ctx(): Ctx & { events: SimEvent[] };
}

function scene(champs: string[] = ["pyra", "grakk"]): Scene {
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: champs.map((champion) => ({ champion, controller: "human" as const })) });
  const inputs = champs.map(() => emptyInput());
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    inputs,
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        for (const inp of inputs) inp.press = [];
      }
      return out;
    },
    press(slot, key, aimX, aimZ) {
      inputs[slot]!.press = [key];
      inputs[slot]!.aim = { x: aimX, z: aimZ };
    },
    ctx: () => ({ state, dt: TICK_DT, events: [], rng: createRng(0) }),
  };
  s.run(rules.countdown + TICK_DT);
  for (const u of state.units) if (u.kind === "companion") Object.assign(u, { dead: true, respawn: 1e9 });
  // A clear line between them: x = 4 passes beside the wooden barrier and the crates.
  place(s.a, 4, 14);
  place(s.b, 4, 6);
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

describe("status data", () => {
  it("walks every status in a fixed order and knows each one", () => {
    expect(new Set(STATUS_IDS).size).toBe(STATUS_IDS.length);
    for (const id of STATUS_IDS) expect(STATUSES[id]).toBeDefined();
  });
});

describe("stacking", () => {
  it("longest: a shorter stun does not cut a longer one short", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "stun", duration: 1 });
    applyStatus(ctx, s.b, { id: "stun", duration: 0.2 });
    expect(statusTime(s.b, "stun")).toBe(1);
    applyStatus(ctx, s.b, { id: "stun", duration: 1.5 });
    expect(statusTime(s.b, "stun")).toBe(1.5);
  });

  it("strongest: a weaker haste does not replace a stronger one; an equal flat one keeps the longer", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.a, { id: "haste", duration: 1, amount: 0.4 });
    applyStatus(ctx, s.a, { id: "haste", duration: 3, amount: 0.2 });
    expect(statusStrength(s.a, "haste")).toBe(0.4);
    expect(statusTime(s.a, "haste")).toBe(1);
    applyStatus(ctx, s.a, { id: "haste", duration: 2, amount: 0.4 });
    expect(statusTime(s.a, "haste")).toBe(2);
  });

  it("a weaker strongest-status changes nothing and says so", () => {
    const s = scene();
    const ctx = s.ctx();
    expect(applyStatus(ctx, s.b, { id: "slow", duration: 1, amount: 0.45 })).toBe(true);
    expect(applyStatus(ctx, s.b, { id: "slow", duration: 3, amount: 0.25 })).toBe(false);
    expect(of(ctx.events, "status")).toHaveLength(1);
  });

  it("a stance only goes on with the slot of its ability", () => {
    const s = scene(["gochu", "pyra"]);
    expect(applyStatus(s.ctx(), s.a, { id: "veil", duration: 2 })).toBe(false);
    expect(applyStatus(s.ctx(), s.a, { id: "veil", duration: 2 }, { slot: "q" })).toBe(true);
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(true);
  });

  it("a shield: a smaller one never takes the place of what is left of a bigger one, and takes over once it is the bigger", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "shield", duration: 3, amount: 40 });
    expect(applyStatus(ctx, s.b, { id: "shield", duration: 5, amount: 10 })).toBe(false);
    expect(statusOf(s.b, "shield")).toMatchObject({ time: 3, amount: 40 });
    hurt(ctx, s.b, 35, s.a);
    expect(applyStatus(ctx, s.b, { id: "shield", duration: 1, amount: 10 })).toBe(true);
    expect(statusOf(s.b, "shield")).toMatchObject({ time: 1, amount: 10 });
  });

  it("replace: a new count of stacks replaces the old one entirely", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "light", duration: 3, amount: 4 });
    applyStatus(ctx, s.b, { id: "light", duration: 1, amount: 1 });
    expect(statusOf(s.b, "light")).toMatchObject({ time: 1, amount: 1 });
  });

  it("most: a lighter burn never puts a heavier one out; one with more left to deal takes over, with its own credit", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "burn", duration: 3, amount: 5 }, { source: s.a });
    // 3/s for 2 s is 6 left to deal against 15: nothing changes, and the call says so.
    expect(applyStatus(ctx, s.b, { id: "burn", duration: 2, amount: 3 })).toBe(false);
    expect(statusOf(s.b, "burn")).toMatchObject({ time: 3, amount: 5, source: s.a.id });
    // Late in the heavy burn the light one has more left: it takes over.
    statusOf(s.b, "burn")!.time = 0.4;
    expect(applyStatus(ctx, s.b, { id: "burn", duration: 2, amount: 3 })).toBe(true);
    expect(statusOf(s.b, "burn")).toMatchObject({ time: 2, amount: 3, source: -1 });
    // A heavier one always does.
    expect(applyStatus(ctx, s.b, { id: "burn", duration: 3, amount: 5 }, { source: s.a })).toBe(true);
    expect(statusOf(s.b, "burn")).toMatchObject({ time: 3, amount: 5, source: s.a.id });
  });

  it("most: putting a burn on again and again never holds its tick back", () => {
    const s = scene();
    let dealt = 0;
    // Every 0.4 s, sooner than the burn's own 0.5 s tick: it used to start its clock over each time and deal nothing.
    for (let i = 0; i < 10; i++) {
      applyStatus(s.ctx(), s.b, { id: "burn", duration: 3, amount: 4 }, { source: s.a });
      for (const e of of(s.run(0.4), "damage")) if (e.target === s.b.id) dealt += e.amount;
    }
    // 4 s at 4 a second, in ticks of 2.
    expect(dealt).toBeGreaterThanOrEqual(14);
    expect(dealt).toBeLessThanOrEqual(16);
  });

  it("most: a regen put on again keeps healing on its clock", () => {
    const s = scene();
    s.a.hp = s.a.maxHp - 50;
    for (let i = 0; i < 5; i++) {
      applyStatus(s.ctx(), s.a, { id: "regen", duration: 2, amount: 6 });
      s.run(0.3);
    }
    expect(s.a.hp).toBeGreaterThanOrEqual(s.a.maxHp - 50 + 6);
  });

  it("runs out and comes off with a statusEnd event", () => {
    const s = scene();
    applyStatus(s.ctx(), s.b, { id: "root", duration: 0.3 });
    const ev = s.run(0.4);
    expect(hasStatus(s.b, "root")).toBe(false);
    expect(s.b.status.root).toBeUndefined();
    expect(of(ev, "statusEnd")).toContainEqual({ t: "statusEnd", unit: s.b.id, status: "root", reason: "expired" });
  });
});

describe("immunities", () => {
  it("unstoppable ignores control (stun, slow, knockback) but not damage or a burn", () => {
    const s = scene();
    const ctx = s.ctx();
    setStatus(s.b, "unstoppable", { time: 2 });
    expect(applyStatus(ctx, s.b, { id: "stun", duration: 1 })).toBe(false);
    expect(applyStatus(ctx, s.b, { id: "slow", duration: 1, amount: 0.5 })).toBe(false);
    expect(applyStatus(ctx, s.b, { id: "burn", duration: 1, amount: 4 })).toBe(true);
    // Lune's Ebb (a shove shot): the damage lands, the shove does not.
    place(s.a, 4, 9);
    s.a.champion = "lune";
    s.press(0, "secondary", s.b.x, s.b.z);
    const ev = s.run(0.8);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(s.b.forced).toBeNull();
    expect(s.b.z).toBe(6);
    expect(ev.some((e) => e.t === "slam")).toBe(false);
  });

  it("invulnerable takes no damage, no control and no debuffs", () => {
    const s = scene();
    const ctx = s.ctx();
    setStatus(s.b, "invulnerable", { time: 2 });
    for (const id of ["stun", "silence", "burn", "revealed"] as const) expect(canReceive(s.b, id), id).toBe(false);
    expect(canReceive(s.b, "haste")).toBe(true);
    expect(applyStatus(ctx, s.b, { id: "burn", duration: 1, amount: 4 })).toBe(false);
    s.press(0, "primary", s.b.x, s.b.z);
    s.run(1.2);
    expect(s.b.hp).toBe(s.b.maxHp);
  });

  it("a companion can be stunned or slowed but does not burn", () => {
    const s = scene();
    const pet = s.state.units.find((u) => u.kind === "companion")!;
    pet.dead = false;
    expect(canReceive(pet, "stun")).toBe(true);
    expect(canReceive(pet, "slow")).toBe(true);
    expect(canReceive(pet, "burn")).toBe(false);
  });

  it("death clears every status", () => {
    const s = scene();
    setStatus(s.b, "slow", { time: 3, amount: 0.3 });
    setStatus(s.b, "burn", { time: 3, amount: 50, tick: 0 });
    s.b.hp = 1;
    s.run(0.1);
    expect(s.b.dead).toBe(true);
    expect(s.b.status).toEqual({});
  });
});

describe("what statuses block", () => {
  it("silence: no abilities, but walking and the basic attack still work; it interrupts a wind-up", () => {
    const s = scene();
    s.press(0, "secondary", s.b.x, s.b.z);
    s.run(0.1);
    expect(s.a.cast?.slot).toBe("secondary");
    const ev: SimEvent[] = [];
    applyStatus({ state: s.state, dt: TICK_DT, events: ev, rng: createRng(0) }, s.a, { id: "silence", duration: 1 });
    expect(s.a.cast).toBeNull();
    expect(of(ev, "castCancel")).toHaveLength(1);
    s.press(0, "q", 0, 0);
    s.run(0.1);
    expect(s.a.cooldowns.q).toBe(0);
    s.press(0, "primary", s.b.x, s.b.z);
    s.run(0.05);
    expect(s.a.cast?.slot).toBe("primary");
    s.run(0.5);
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(0.3);
    expect(s.a.vx).toBeGreaterThan(0);
  });

  it("disarm: no basic attack, the other abilities still work", () => {
    const s = scene();
    setStatus(s.a, "disarm", { time: 2 });
    s.press(0, "primary", s.b.x, s.b.z);
    s.run(0.05);
    expect(s.a.cast).toBeNull();
    s.press(0, "secondary", s.b.x, s.b.z);
    s.run(0.05);
    expect(s.a.cast?.slot).toBe("secondary");
  });

  it("disarm loses a basic attack being wound up; silence lets it through", () => {
    const s = scene();
    s.press(0, "primary", s.b.x, s.b.z);
    s.run(0.05);
    expect(s.a.cast?.slot).toBe("primary");
    applyStatus(s.ctx(), s.a, { id: "silence", duration: 1 });
    expect(s.a.cast?.slot).toBe("primary");
    applyStatus(s.ctx(), s.a, { id: "disarm", duration: 1 });
    expect(s.a.cast).toBeNull();
    s.run(0.6);
    expect(s.state.projectiles).toHaveLength(0);
  });

  it("silence ends a channel that can be stopped, not one that cannot", () => {
    const s = scene(["grakk", "pyra"]);
    const kit = grakk.abilities as { ultimate?: Ability };
    const whirl = kit.ultimate!;
    if (whirl.kind !== "channel") throw new Error("expected a channel");
    try {
      s.a.energy = rules.energy.max;
      s.press(0, "ultimate", s.b.x, s.b.z);
      s.run(0.1);
      expect(s.a.channel).not.toBeNull();
      expect(applyStatus(s.ctx(), s.a, { id: "silence", duration: 1 })).toBe(false);
      expect(s.a.channel).not.toBeNull();
      kit.ultimate = { ...whirl, unstoppable: false };
      const ev: SimEvent[] = [];
      applyStatus({ state: s.state, dt: TICK_DT, events: ev, rng: createRng(0) }, s.a, { id: "silence", duration: 1 });
      expect(s.a.channel).toBeNull();
      expect(of(ev, "channelEnd")).toHaveLength(1);
    } finally {
      kit.ultimate = whirl;
    }
  });

  it("a disarmed companion does not bite", () => {
    const s = scene(["borza", "pyra"]);
    const pet = s.state.units.find((u) => u.kind === "companion" && u.team === 0)!;
    if (pet.kind !== "companion") throw new Error("expected a companion");
    Object.assign(pet, { dead: false, respawn: 0, mode: "engage", modeTime: 5, target: s.b.id, attackTimer: 0 });
    place(pet, s.b.x, s.b.z + 0.9);
    setStatus(pet, "disarm", { time: 3 });
    s.run(1.5);
    expect(s.b.hp).toBe(s.b.maxHp);
    delete pet.status.disarm;
    s.run(0.5);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
  });

  it("root blocks walking and mobility; stun blocks turning as well", () => {
    const s = scene();
    setStatus(s.a, "root", { time: 1 });
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.press(0, "mobility", 9, 14);
    s.run(0.2);
    expect(s.a.x).toBe(4);
    delete s.a.status.root;
    setStatus(s.a, "stun", { time: 1 });
    const face = s.a.face;
    s.inputs[0]!.aim = { x: 12, z: 14 };
    s.run(0.2);
    expect(s.a.face).toBe(face);
  });
});

describe("movement statuses", () => {
  it("haste speeds a champion up, and holds off any slow while it lasts", () => {
    const s = scene();
    setStatus(s.a, "haste", { time: 5, amount: 0.3 });
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(0.3);
    expect(s.a.vx).toBeCloseTo(rules.movement.speed * 1.3, 3);
    // However strong: a slow under a haste does nothing, and nothing reads it as on.
    setStatus(s.a, "slow", { time: 5, amount: 0.9 });
    s.run(0.3);
    expect(s.a.vx).toBeCloseTo(rules.movement.speed * 1.3, 3);
    expect(hasStatus(s.a, "slow")).toBe(false);
    expect(statusStrength(s.a, "slow")).toBe(0);
    expect(isSuppressed(s.a, "slow")).toBe(true);
  });

  it("a slow held off by a haste runs its clock, and takes hold for what it has left when the haste ends", () => {
    const s = scene();
    const ctx = s.ctx();
    setStatus(s.a, "haste", { time: 1, amount: 0.3 });
    // Put on under the haste: it takes (its event says so), but holds nobody yet.
    expect(applyStatus(ctx, s.a, { id: "slow", duration: 3, amount: 0.5 })).toBe(true);
    expect(ctx.events.some((e) => e.t === "status" && e.status === "slow")).toBe(true);
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(0.5);
    expect(s.a.vx).toBeCloseTo(rules.movement.speed * 1.3, 3);
    expect(s.a.status.slow!.time).toBeCloseTo(2.5, 6);
    s.run(0.6);
    // The haste is over: the slow has the two seconds or so it had left, at its full strength.
    expect(hasStatus(s.a, "haste")).toBe(false);
    expect(isSuppressed(s.a, "slow")).toBe(false);
    expect(statusStrength(s.a, "slow")).toBe(0.5);
    expect(statusTime(s.a, "slow")).toBeCloseTo(1.9, 6);
    expect(statFactor(s.a, "moveSpeed")).toBe(0.5);
  });

  it("a slow whose time runs out under the haste never takes hold; a fading one comes back as weak as its clock says", () => {
    const s = scene();
    const ctx = s.ctx();
    setStatus(s.a, "haste", { time: 1, amount: 0.3 });
    applyStatus(ctx, s.a, { id: "slow", duration: 0.5, amount: 0.6 });
    s.run(1.2);
    expect(s.a.status.slow).toBeUndefined();
    expect(statFactor(s.a, "moveSpeed")).toBe(1);
    setStatus(s.a, "haste", { time: 1, amount: 0.3 });
    applyStatus(ctx, s.a, { id: "slow", duration: 4, amount: 0.8, fading: true });
    s.run(1.05);
    // Three of its four seconds left: three quarters of its strength.
    expect(hasStatus(s.a, "haste")).toBe(false);
    expect(statusStrength(s.a, "slow")).toBeCloseTo(0.8 * (statusTime(s.a, "slow") / 4), 9);
    expect(statusStrength(s.a, "slow")).toBeCloseTo(0.6, 1);
  });

  it("a slow put on under the haste still meets the one it holds off: the stronger stays", () => {
    const s = scene();
    const ctx = s.ctx();
    setStatus(s.a, "haste", { time: 1, amount: 0.3 });
    applyStatus(ctx, s.a, { id: "slow", duration: 3, amount: 0.6 });
    expect(applyStatus(ctx, s.a, { id: "slow", duration: 5, amount: 0.2 })).toBe(false);
    expect(s.a.status.slow!.amount).toBe(0.6);
    // A hit that runs it longer finds it too, as the one that put it on did.
    s.a.status.slow!.time = 2;
    expect(prolongStatus(s.a, "slow", 0.5)).toBe(true);
    expect(s.a.status.slow!.time).toBeCloseTo(2.5, 9);
    // A cleanse still takes it off: held off is still on.
    cleanse(ctx, s.a);
    expect(s.a.status.slow).toBeUndefined();
  });
});

describe("what a status's strength changes (StatusDef.modifies)", () => {
  it("statuses that change the same thing multiply, each at its strength right now", () => {
    const s = scene();
    expect(statFactor(s.a, "moveSpeed")).toBe(1);
    // (Not a slow and a haste: the haste holds the slow off, see "movement statuses".)
    setStatus(s.a, "slow", { time: 2, amount: 0.5 });
    setStatus(s.a, "frenzy", { time: 2, amount: 0.3 });
    expect(statFactor(s.a, "moveSpeed")).toBeCloseTo(0.5 * 1.3);
    setStatus(s.a, "guard", { time: 2, amount: 0.25 });
    expect(statFactor(s.a, "damageTaken")).toBe(0.75);
    expect(statFactor(s.a, "damageDealt")).toBe(1);
    // Every status that says it changes something has a strength to change it by.
    for (const id of STATUS_IDS) if (STATUSES[id].modifies) expect(STATUSES[id].amount, id).toBe("fraction");
  });

  it("tempo and lento: every cooldown of the champion runs faster or slower by the status's strength, and the two multiply", () => {
    const s = scene();
    const wait = (): number => {
      for (const slot of ["primary", "secondary", "companion"] as const) s.a.cooldowns[slot] = 10;
      s.run(1);
      // All of them at the same pace: the basic attack and the command too.
      expect(s.a.cooldowns.primary).toBeCloseTo(s.a.cooldowns.secondary, 9);
      expect(s.a.cooldowns.companion).toBeCloseTo(s.a.cooldowns.secondary, 9);
      return 10 - s.a.cooldowns.secondary;
    };
    expect(wait()).toBeCloseTo(1, 5);
    expect(applyStatus(s.ctx(), s.a, { id: "tempo", duration: 5, amount: 0.3 })).toBe(true);
    expect(statFactor(s.a, "cooldownRate")).toBeCloseTo(1.3);
    expect(wait()).toBeCloseTo(1.3, 5);
    expect(applyStatus(s.ctx(), s.a, { id: "lento", duration: 5, amount: 0.5 }, { source: s.b })).toBe(true);
    expect(statFactor(s.a, "cooldownRate")).toBeCloseTo(1.3 * 0.5);
    expect(wait()).toBeCloseTo(0.65, 5);
    // A cleanse takes the debuff off and leaves the buff.
    cleanse(s.ctx(), s.a);
    expect(hasStatus(s.a, "lento")).toBe(false);
    expect(hasStatus(s.a, "tempo")).toBe(true);
    // Both are seen: a tag of their own and motes on the model, since a status of a higher rank can take the tag.
    for (const id of ["tempo", "lento"] as const) {
      expect(STATUSES[id].label).toBe(id);
      expect(STATUSES[id].rank).toBeGreaterThan(0);
      expect(STATUSES[id].mote).toBeDefined();
      // A companion has no cooldowns to change.
      expect(STATUSES[id].companions).toBeFalsy();
    }
    // The debuff is kept off by an invulnerable unit, as any debuff; an unstoppable one takes it (it is not control).
    setStatus(s.b, "unstoppable", { time: 5 });
    expect(canReceive(s.b, "lento")).toBe(true);
    setStatus(s.b, "invulnerable", { time: 5 });
    expect(canReceive(s.b, "lento")).toBe(false);
  });

  it("weaken scales outgoing healing before the cap, and pays energy on actual health restored", () => {
    const s = scene(["trill", "nagi", "pyra", "grakk"]);
    const ctx = s.ctx();
    const ally = championOfSlot(s.state, 2);
    s.a.hp -= 50;
    ally.hp -= 20;
    s.a.energy = 0;
    applyStatus(ctx, s.a, { id: "weaken", duration: 3, amount: 0.4 }, { source: s.b });
    expect(heal(ctx, ally, 20, s.a)).toBe(12);
    expect(heal(ctx, ally, 20, s.a)).toBe(8);
    expect(heal(ctx, s.a, 10, s.a)).toBe(6);
    expect(s.a.energy).toBeCloseTo(26 * rules.energy.perHeal);
    expect(of(ctx.events, "heal").map((e) => e.amount)).toEqual([12, 8, 6]);
    expect(heal(ctx, s.a, 10, ally)).toBe(10);
    expect(heal(ctx, s.a, 10, null)).toBe(10);
    cleanse(ctx, s.a);
    expect(heal(ctx, s.a, 10, s.a)).toBe(10);
  });

  it("a regeneration tick checks its healer at that tick, including after weaken ends", () => {
    const s = scene(["hush", "nagi", "pyra", "grakk"]);
    const ally = championOfSlot(s.state, 2);
    ally.hp -= 50;
    applyStatus(s.ctx(), ally, { id: "regen", duration: 2, amount: 10 }, { source: s.a });
    applyStatus(s.ctx(), s.a, { id: "weaken", duration: 0.75, amount: 0.4 }, { source: s.b });
    expect(of(s.run(1.1), "heal").map((e) => e.amount)).toEqual([3, 5]);
  });

  it("weaken: its direct hits take less off; a burn it already left burns as it did", () => {
    const s = scene();
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("expected a projectile");
    applyStatus(s.ctx(), s.b, { id: "burn", duration: 2, amount: 4 }, { source: s.a });
    applyStatus(s.ctx(), s.a, { id: "weaken", duration: 3, amount: 0.4 });
    s.press(0, "primary", s.b.x, s.b.z);
    const hits = of(s.run(1.2), "damage").filter((e) => e.target === s.b.id);
    expect(hits.filter((e) => !e.dot).map((e) => e.amount)).toEqual([bolt.onHit.damage * 0.6]);
    expect(hits.filter((e) => e.dot).every((e) => e.amount === 2)).toBe(true);
    expect(hits.filter((e) => e.dot).length).toBeGreaterThanOrEqual(2);
  });
});

describe("the statuses of ADR 0014", () => {
  it("ground: no mobility, but walking and casting go on", () => {
    const s = scene();
    setStatus(s.a, "ground", { time: 2 });
    s.press(0, "mobility", s.a.x + 5, s.a.z);
    s.run(0.4);
    expect(s.a.cooldowns.mobility).toBe(0);
    expect(s.a.x).toBe(4);
    s.press(0, "secondary", s.b.x, s.b.z);
    s.run(0.05);
    expect(s.a.cast?.slot).toBe("secondary");
    s.run(1);
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(0.3);
    expect(s.a.x).toBeGreaterThan(4.5);
  });

  it("a root and a ground keep a Flight down, as they do every other way out", () => {
    const back = lend("lune", "mobility", flight);
    onTestFinished(back);
    for (const id of ["root", "ground"] as const) {
      const s = scene(["lune", "grakk"]);
      setStatus(s.a, id, { time: 1 });
      expect(abilityBlocker(s.a, "mobility", flight)).toBe(id);
      s.press(0, "mobility", s.a.x, s.a.z);
      s.run(0.2);
      expect(hasStatus(s.a, "hover")).toBe(false);
      expect(s.a.cooldowns.mobility).toBe(0);
      // Once it is over she flies as ever.
      s.run(1);
      s.press(0, "mobility", s.a.x, s.a.z);
      s.run(0.1);
      expect(hasStatus(s.a, "hover")).toBe(true);
    }
  });

  it("a status put on in the air does not bring a Flight down: what has started finishes", () => {
    const back = lend("lune", "mobility", flight);
    onTestFinished(back);
    const s = scene(["lune", "grakk"]);
    s.press(0, "mobility", s.a.x, s.a.z);
    s.run(0.1);
    applyStatus(s.ctx(), s.a, { id: "ground", duration: 1 });
    expect(hasStatus(s.a, "hover")).toBe(true);
  });

  it("sleep: nothing can be done under it, and the first damage ends it; the hit that put it on does not", () => {
    const s = scene();
    const ctx = s.ctx();
    expect(applyOnHit(ctx, s.b, { damage: 5, status: [{ id: "sleep", duration: 2 }] }, s.a, s.a.x, s.a.z)).toBe(true);
    expect(hasStatus(s.b, "sleep")).toBe(true);
    s.press(1, "primary", s.a.x, s.a.z);
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.run(0.3);
    expect(s.b.cast).toBeNull();
    expect(s.b.x).toBe(4);
    const ev: SimEvent[] = [];
    applyOnHit({ ...s.ctx(), events: ev }, s.b, { damage: 1 }, s.a, s.a.x, s.a.z);
    expect(hasStatus(s.b, "sleep")).toBe(false);
    expect(of(ev, "statusEnd")).toContainEqual({ t: "statusEnd", unit: s.b.id, status: "sleep", reason: "broken" });
  });

  it("sleep: a burn's tick wakes too", () => {
    const s = scene();
    setStatus(s.b, "sleep", { time: 3 });
    setStatus(s.b, "burn", { time: 2, amount: 4 });
    s.run(0.6);
    expect(hasStatus(s.b, "sleep")).toBe(false);
  });

  it("fear: walks away from whoever caused it, facing where it goes, and can do nothing else", () => {
    const s = scene();
    s.press(1, "secondary", s.a.x, s.a.z);
    s.run(0.1);
    expect(s.b.cast).not.toBeNull();
    applyStatus(s.ctx(), s.b, { id: "fear", duration: 1 }, { source: s.a });
    expect(s.b.cast).toBeNull();
    // Its player pulls toward the enemy and aims at it: neither counts.
    s.inputs[1]!.move = { x: 0, z: 1 };
    s.inputs[1]!.aim = { x: s.a.x, z: s.a.z };
    s.press(1, "primary", s.a.x, s.a.z);
    s.run(0.6);
    expect(s.b.cast).toBeNull();
    expect(s.b.z).toBeLessThan(6 - 2);
    expect(Math.cos(s.b.face)).toBeLessThan(-0.9);
    // When it is over the champion is its player's again.
    s.run(0.6);
    const z = s.b.z;
    s.run(0.3);
    expect(s.b.z).toBeGreaterThan(z);
  });

  it("fear with nobody to run from stands still", () => {
    const s = scene();
    applyStatus(s.ctx(), s.b, { id: "fear", duration: 1 });
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.run(0.4);
    expect(s.b.x).toBe(4);
  });

  it("lure: walks toward whoever caused it, facing where it goes, can do nothing else, and stops when it gets there", () => {
    const s = scene();
    s.press(1, "secondary", s.a.x, s.a.z);
    s.run(0.1);
    expect(s.b.cast).not.toBeNull();
    applyStatus(s.ctx(), s.b, { id: "lure", duration: 2 }, { source: s.a });
    expect(s.b.cast).toBeNull();
    // Its player pulls away from the enemy and aims away: neither counts.
    s.inputs[1]!.move = { x: 0, z: -1 };
    s.inputs[1]!.aim = { x: 4, z: -10 };
    s.press(1, "primary", 4, -10);
    s.run(0.6);
    expect(s.b.cast).toBeNull();
    expect(s.b.z).toBeGreaterThan(6 + 2);
    expect(Math.cos(s.b.face)).toBeGreaterThan(0.9);
    // It does not walk through whoever it was lured to: bodies touching, it stands.
    s.run(1);
    expect(s.a.z - s.b.z).toBeGreaterThanOrEqual(s.a.radius + s.b.radius - 1e-6);
    // When it is over the champion is its player's again.
    s.run(0.5);
    const z = s.b.z;
    s.run(0.3);
    expect(s.b.z).toBeLessThan(z);
  });

  it("lure with nobody to walk to stands still, and is control: unstoppable keeps it off", () => {
    const s = scene();
    applyStatus(s.ctx(), s.b, { id: "lure", duration: 1 });
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.run(0.4);
    expect(s.b.x).toBe(4);
    setStatus(s.a, "unstoppable", { time: 2 });
    expect(canReceive(s.a, "lure")).toBe(false);
    expect(STATUSES.lure.rank).toBe(STATUSES.fear.rank);
  });

  it("doom: its damage lands when the time runs out, credited to whoever put it on; cleansed in time, it does nothing", () => {
    const s = scene();
    applyStatus(s.ctx(), s.b, { id: "doom", duration: 0.5, amount: 30 }, { source: s.a });
    expect(of(s.run(0.4), "damage")).toHaveLength(0);
    const hits = of(s.run(0.2), "damage").filter((e) => e.target === s.b.id);
    expect(hits.map((e) => [e.amount, e.source])).toEqual([[30, s.a.id]]);
    expect(hasStatus(s.b, "doom")).toBe(false);

    applyStatus(s.ctx(), s.b, { id: "doom", duration: 0.5, amount: 30 }, { source: s.a });
    cleanse(s.ctx(), s.b);
    expect(of(s.run(0.7), "damage")).toHaveLength(0);
  });

  it("doom: a heavier one takes over, a lighter one changes nothing", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "doom", duration: 2, amount: 30 });
    expect(applyStatus(ctx, s.b, { id: "doom", duration: 0.2, amount: 10 })).toBe(false);
    expect(applyStatus(ctx, s.b, { id: "doom", duration: 1, amount: 40 })).toBe(true);
    expect(statusOf(s.b, "doom")).toMatchObject({ time: 1, amount: 40 });
  });

  it("blind: its own eyes reach only so far; a companion's see as ever", () => {
    const s = scene();
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(true);
    applyStatus(s.ctx(), s.a, { id: "blind", duration: 2, amount: 4 });
    // 8 m apart with a clear line: out of reach.
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(false);
    expect(pointVisibleTo(s.state, s.a.team, { x: s.b.x, z: s.b.z })).toBe(false);
    expect(pointVisibleTo(s.state, s.a.team, { x: s.a.x, z: s.a.z - 3 })).toBe(true);
    place(s.b, 4, 11);
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(true);
    place(s.b, 4, 6);
    // The enemy still sees the blinded one.
    expect(visibleTo(s.state, s.b.team, s.a)).toBe(true);
    const pet = s.state.units.find((u) => u.kind === "companion" && u.team === s.a.team)!;
    Object.assign(pet, { dead: false, respawn: 0, x: 4, z: 9 });
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(true);
    s.run(2.1);
    Object.assign(pet, { dead: true });
    expect(visibleTo(s.state, s.a.team, s.b)).toBe(true);
  });

  it("unstoppable keeps the new control off, invulnerable the new debuffs too", () => {
    const s = scene();
    setStatus(s.b, "unstoppable", { time: 2 });
    for (const id of ["ground", "sleep", "fear"] as const) expect(canReceive(s.b, id), id).toBe(false);
    for (const id of ["blind", "weaken", "doom"] as const) expect(canReceive(s.b, id), id).toBe(true);
    setStatus(s.b, "invulnerable", { time: 2 });
    for (const id of ["blind", "weaken", "doom"] as const) expect(canReceive(s.b, id), id).toBe(false);
  });
});

describe("which status forbids a button (abilityBlocker)", () => {
  it("names the status behind each forbidden slot, the one that reads first when there are several", () => {
    const s = scene();
    const kit = pyra.abilities;
    const blocker = (slot: "primary" | "secondary" | "mobility") => abilityBlocker(s.a, slot, kit[slot]!);
    expect(blocker("primary")).toBeNull();
    setStatus(s.a, "silence", { time: 2 });
    expect(blocker("primary")).toBeNull();
    expect(blocker("secondary")).toBe("silence");
    expect(blocker("mobility")).toBe("silence");
    s.a.status = {};
    setStatus(s.a, "ground", { time: 2 });
    expect(blocker("secondary")).toBeNull();
    expect(blocker("mobility")).toBe("ground");
    setStatus(s.a, "disarm", { time: 2 });
    expect(blocker("primary")).toBe("disarm");
    // A stun forbids everything and outranks the rest.
    setStatus(s.a, "stun", { time: 1 });
    for (const slot of ["primary", "secondary", "mobility"] as const) {
      expect(blocker(slot)).toBe("stun");
      expect(abilityBlocked(s.a, slot, kit[slot]!)).toBe(true);
    }
  });
});

describe("stacks (a status that counts)", () => {
  it("count up to the maximum for one champion, start the time afresh, and are replaced by another champion's", () => {
    const s = scene();
    const ctx = s.ctx();
    expect(addStacks(ctx, s.b, "light", 2, 3, 3, s.a)).toEqual({ owner: s.a.id, stacks: 2 });
    s.run(1);
    expect(addStacks(ctx, s.b, "light", 2, 3, 3, s.a)).toEqual({ owner: s.a.id, stacks: 3 });
    expect(statusTime(s.b, "light")).toBe(3);
    expect(stacksOf(s.b, "light", s.a.id)).toBe(3);
    expect(stacksOf(s.b, "light", s.b.id)).toBe(0);
    // Nobody to credit, or a unit that cannot take it: none are left.
    expect(addStacks(ctx, s.b, "light", 1, 3, 3, null)).toBeNull();
    setStatus(s.b, "invulnerable", { time: 1 });
    expect(addStacks(ctx, s.b, "light", 1, 3, 3, s.a)).toBeNull();
  });
});

describe("periodic statuses", () => {
  it("regen heals on its clock, never above the maximum, with heal events", () => {
    const s = scene();
    s.a.hp = s.a.maxHp - 10;
    setStatus(s.a, "regen", { time: 2, amount: 4 });
    const ev = s.run(1.01);
    expect(s.a.hp).toBe(s.a.maxHp - 6);
    expect(of(ev, "heal").map((e) => e.amount)).toEqual([2, 2]);
    s.run(5);
    expect(s.a.hp).toBeLessThanOrEqual(s.a.maxHp);
    expect(hasStatus(s.a, "regen")).toBe(false);
  });

  it("a burn deals its damage per second in ticks, credited to whoever put it on", () => {
    const s = scene();
    applyStatus(s.ctx(), s.b, { id: "burn", duration: 1.2, amount: 10 }, { source: s.a });
    const ev = s.run(1.3);
    const ticks = of(ev, "damage").filter((e) => e.target === s.b.id);
    expect(ticks.map((e) => e.amount)).toEqual([5, 5]);
    expect(ticks.every((e) => e.dot && e.source === s.a.id)).toBe(true);
  });
});

describe("revealed", () => {
  it("shows a unit through the fog and through a veil", () => {
    const s = scene(["gochu", "pyra"]);
    place(s.a, 0, 14);
    place(s.b, 0, -14);
    s.press(0, "q", 0, 0);
    s.run(0.05);
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(true);
    expect(visibleTo(s.state, s.b.team, s.a)).toBe(false);
    setStatus(s.a, "revealed", { time: 1 });
    expect(veiledFrom(s.state, s.b.team, s.a)).toBe(false);
    expect(visibleTo(s.state, s.b.team, s.a)).toBe(true);
  });
});

describe("abilities and statuses", () => {
  it("an ability's `self` statuses go on when it fires (Flame Shield)", () => {
    const s = scene();
    const shield = pyra.abilities.q!;
    const spec = shield.self?.find((st) => st.id === "shield");
    expect(spec).toBeDefined();
    s.press(0, "q", 0, 0);
    s.run((shield.castTime ?? 0) + TICK_DT);
    expect(statusStrength(s.a, "shield")).toBe(spec!.amount);
  });

  it("a shield absorbs, and breaks with a statusEnd event when used up", () => {
    const s = scene(["pyra", "pyra"]);
    setStatus(s.b, "shield", { time: 5, amount: 3 });
    s.press(0, "primary", s.b.x, s.b.z);
    const ev = s.run(1.2);
    const hit = of(ev, "damage").find((e) => e.target === s.b.id)!;
    expect(hit.absorbed).toBe(3);
    expect(of(ev, "statusEnd")).toContainEqual({ t: "statusEnd", unit: s.b.id, status: "shield", reason: "broken" });
  });

  describe("the buff kind (data only)", () => {
    const purge = {
      kind: "buff",
      id: "test.purge",
      name: "Purge",
      description: "",
      icon: "shield",
      cooldown: 8,
      radius: 4,
      cleanse: true,
      status: [
        { id: "haste", duration: 2, amount: 0.3 },
        { id: "unstoppable", duration: 1 },
      ],
      color: "#9dff9a",
    } satisfies Ability;
    const kit = gochu.abilities as { q?: Ability };
    const original = kit.q;
    beforeAll(() => void (kit.q = purge));
    afterAll(() => void (kit.q = original));

    it("cleanses control and debuffs, then puts its statuses on the caster and allies in range only", () => {
      const state = createMatch({
        testGround: true,
        seed: 4,
        mode: "duel",
        players: ["gochu", "grakk", "pyra", "grakk"].map((champion) => ({ champion, controller: "human" as const })),
      });
      const inputs = state.config.players.map(() => emptyInput());
      for (let i = 0; i < Math.round((rules.countdown + TICK_DT) / TICK_DT); i++) step(state, inputs);
      const caster = championOfSlot(state, 0);
      const mate = championOfSlot(state, 2);
      const enemy = championOfSlot(state, 1);
      place(caster, 0, 10);
      place(mate, 2, 10);
      place(enemy, 0, 6);
      setStatus(caster, "root", { time: 3 });
      setStatus(caster, "burn", { time: 3, amount: 2 });
      setStatus(caster, "shield", { time: 3, amount: 10 });
      inputs[0]!.press = ["q"];
      const ev = step(state, inputs);
      expect(of(ev, "buff")).toHaveLength(1);
      expect(hasStatus(caster, "root")).toBe(false);
      expect(hasStatus(caster, "burn")).toBe(false);
      // A cleanse takes only what hurts.
      expect(hasStatus(caster, "shield")).toBe(true);
      for (const u of [caster, mate]) {
        expect(statusStrength(u, "haste")).toBe(0.3);
        expect(hasStatus(u, "unstoppable")).toBe(true);
      }
      expect(hasStatus(enemy, "haste")).toBe(false);
    });

    it("a bot uses a cleanse to break a root", () => {
      const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [{ champion: "gochu", controller: "bot" }, { champion: "grakk", controller: "human" }] });
      for (let i = 0; i < Math.round((rules.countdown + TICK_DT) / TICK_DT); i++) step(state, [null, emptyInput()]);
      const bot = championOfSlot(state, 0);
      // With its enemy in sight (the spawns are further apart than an eye reaches).
      const foe = championOfSlot(state, 1);
      foe.z = bot.z - Math.sign(bot.z) * (rules.vision.range - 4);
      setStatus(bot, "root", { time: 3 });
      for (let i = 0; i < 30 && hasStatus(bot, "root"); i++) step(state, [null, emptyInput()]);
      expect(hasStatus(bot, "root")).toBe(false);
      expect(bot.cooldowns.q).toBeGreaterThan(0);
    });
  });
});

describe("snapshots", () => {
  it("continues identically from a JSON copy while statuses are running", () => {
    const s = scene(["grakk", "gochu"]);
    setStatus(s.a, "slow", { time: 2, amount: 0.4, fading: true });
    setStatus(s.b, "burn", { time: 2, amount: 4 });
    setStatus(s.b, "regen", { time: 2, amount: 3 });
    s.inputs[0]!.move = { x: 1, z: 0 };
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const inputs = s.inputs.map((i) => ({ ...i }));
    for (let i = 0; i < 120; i++) {
      step(s.state, s.inputs);
      step(copy, inputs);
    }
    expect(copy).toEqual(s.state);
    expect(grakk.id).toBe("grakk");
  });
});

describe("quills (OnHit.barbs)", () => {
  it("stack up to the thrower's maximum, belong to him, and are replaced by another thrower's", () => {
    const s = scene(["quill", "grakk"]);
    const max = quill.barbs!.maxStacks;
    const ctx = s.ctx();
    for (let i = 0; i < max + 3; i++) addBarbs(ctx, s.b, 1, s.a);
    expect(barbStacks(s.b, s.a.id)).toBe(max);
    expect(statusTime(s.b, "quills")).toBeCloseTo(quill.barbs!.duration);
    // Someone else's quills count for nothing to him, and his next hit starts over from one.
    setStatus(s.b, "quills", { time: 3, amount: 4, source: s.a.id + 1000 });
    expect(barbStacks(s.b, s.a.id)).toBe(0);
    addBarbs(ctx, s.b, 1, s.a);
    expect(barbStacks(s.b, s.a.id)).toBe(1);
  });

  it("a champion without quills of its own leaves none, and companions take none", () => {
    const s = scene(["grakk", "quill"]);
    addBarbs(s.ctx(), s.b, 1, s.a);
    expect(hasStatus(s.b, "quills")).toBe(false);
    expect(STATUSES.quills.companions).toBeFalsy();
  });
});

describe("bubble (a stun with a shield on the victim)", () => {
  it("holds like a stun, takes the damage first, and is over when its shield is beaten off", () => {
    const s = scene();
    const ctx = s.ctx();
    expect(applyStatus(ctx, s.b, { id: "bubble", duration: 1.8, amount: 20 }, { source: s.a })).toBe(true);
    expect(STATUSES.bubble.rank).toBe(STATUSES.stun.rank);
    for (const slot of ["primary", "secondary", "mobility"] as const) expect(abilityBlocked(s.b, slot, grakk.abilities[slot]!), slot).toBe(true);
    expect(abilityBlocker(s.b, "primary", grakk.abilities.primary!)).toBe("bubble");
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.run(0.3);
    expect(s.b.x).toBe(4);
    // The bubble takes the blow: the unit under it loses nothing until it is beaten off.
    hurt(ctx, s.b, 15, s.a);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(statusStrength(s.b, "bubble")).toBe(5);
    hurt(ctx, s.b, 15, s.a);
    expect(s.b.hp).toBe(s.b.maxHp - 10);
    expect(hasStatus(s.b, "bubble")).toBe(false);
    expect(of(ctx.events, "statusEnd")).toContainEqual({ t: "statusEnd", unit: s.b.id, status: "bubble", reason: "broken" });
    expect(of(ctx.events, "damage").map((e) => e.absorbed)).toEqual([15, 5]);
    s.run(0.2);
    expect(s.b.x).toBeGreaterThan(4);
  });

  it("is over when its time is up, and is control: nothing that no control stops takes it, nor a companion", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "bubble", duration: 1, amount: 20 }, { source: s.a });
    const ev = s.run(1.1);
    expect(of(ev, "statusEnd")).toContainEqual({ t: "statusEnd", unit: s.b.id, status: "bubble", reason: "expired" });
    setStatus(s.b, "unstoppable", { time: 5 });
    expect(canReceive(s.b, "bubble")).toBe(false);
    expect(STATUSES.bubble.companions).toBeFalsy();
    // A burn's tick is damage like any other: it wears the bubble down, not the unit in it.
    const t = scene();
    applyStatus(t.ctx(), t.b, { id: "bubble", duration: 3, amount: 20 }, { source: t.a });
    applyStatus(t.ctx(), t.b, { id: "burn", duration: 2, amount: 4 }, { source: t.a });
    t.run(1.1);
    expect(t.b.hp).toBe(t.b.maxHp);
    expect(statusStrength(t.b, "bubble")).toBe(16);
  });
});

describe("jinx (the next ability started is lost)", () => {
  const jinx = { id: "jinx", duration: 0.8, fizzle: { cooldown: 3, silence: 1.2 } } as const;

  it("is a debuff: unstoppable does not keep it off, invulnerable does, a cleanse takes it off, a companion cannot carry it", () => {
    const s = scene();
    const ctx = s.ctx();
    setStatus(s.b, "unstoppable", { time: 5 });
    expect(applyStatus(ctx, s.b, jinx, { source: s.a })).toBe(true);
    cleanse(ctx, s.b);
    expect(hasStatus(s.b, "jinx")).toBe(false);
    setStatus(s.b, "invulnerable", { time: 5 });
    expect(applyStatus(ctx, s.b, jinx, { source: s.a })).toBe(false);
    expect(STATUSES.jinx.companions).toBeFalsy();
    // It blocks nothing by itself: the trap is the bearer's own press.
    expect(Object.values(STATUSES.jinx.blocks).some(Boolean)).toBe(false);
  });

  it("fizzles the next ability its bearer starts (not a basic attack): the button waits, a silence follows, and it is spent", () => {
    const s = scene();
    applyStatus(s.ctx(), s.b, jinx, { source: s.a });
    // The basic attack starts as ever, and the jinx stays.
    s.press(1, "primary", 4, 14);
    expect(of(s.run(TICK_DT * 2), "fizzle")).toEqual([]);
    expect(hasStatus(s.b, "jinx")).toBe(true);
    s.run(0.5 + rules.afterCast.basicMelee);
    s.press(1, "secondary", 4, 14);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "fizzle").map((e) => [e.unit, e.slot])).toEqual([[s.b.id, "secondary"]]);
    expect(of(ev, "castStart").filter((e) => e.slot === "secondary")).toEqual([]);
    expect(hasStatus(s.b, "jinx")).toBe(false);
    expect(statusTime(s.b, "silence")).toBeCloseTo(jinx.fizzle.silence, 1);
    expect(s.b.cooldowns.secondary).toBeCloseTo(jinx.fizzle.cooldown, 1);
    expect(statusOf(s.b, "silence")!.source).toBe(s.a.id);
  });
});

describe("perch (ProjectileAbility.tether)", () => {
  it("is a stance of its line's slot: it stops walking and nothing else, and lifts its champion off the ground", async () => {
    const { latch } = await import("@smash/content");
    const { offGround } = await import("./index.ts");
    const { movable } = await import("./combat.ts");
    const { blocked } = await import("./status.ts");
    const s = scene(["latch", "grakk"]);
    const ctx = s.ctx();
    // Without the slot it belongs to it does not take, like any stance.
    expect(applyStatus(ctx, s.a, { id: "perch", duration: 1 })).toBe(false);
    expect(applyStatus(ctx, s.a, { id: "perch", duration: 1 }, { slot: "secondary" })).toBe(true);
    expect(blocked(s.a, "move")).toBe(true);
    for (const slot of ["primary", "mobility", "q", "e", "ultimate"] as const) expect(abilityBlocked(s.a, slot, latch.abilities[slot]!), slot).toBe(false);
    expect(offGround(s.a)).toBe(true);
    expect(movable(s.a)).toBe(false);
    // Not control and not a debuff: a cleanse leaves it on.
    cleanse(ctx, s.a);
    expect(hasStatus(s.a, "perch")).toBe(true);
    expect(STATUSES.perch.category).toBe("stance");
  });
});

describe("frog (a polymorph that a set amount of damage breaks)", () => {
  it("forbids every button but walking, is control (an unstoppable champion ignores it), and is not for companions", () => {
    const s = scene();
    expect(applyStatus(s.ctx(), s.b, { id: "frog", duration: 2, amount: 20 }, { source: s.a })).toBe(true);
    for (const slot of ["primary", "secondary", "mobility", "q", "e", "companion", "ultimate"] as const) {
      expect(abilityBlocked(s.b, slot, grakk.abilities[slot]!), slot).toBe(true);
      expect(abilityBlocker(s.b, slot, grakk.abilities[slot]!), slot).toBe("frog");
    }
    expect(STATUSES.frog.blocks.move).toBeFalsy();
    expect(STATUSES.frog.companions).toBeFalsy();
    const t = scene();
    setStatus(t.b, "unstoppable", { time: 1 });
    expect(canReceive(t.b, "frog")).toBe(false);
    expect(applyStatus(t.ctx(), t.b, { id: "frog", duration: 2, amount: 20 }, { source: t.a })).toBe(false);
  });

  it("counts down the damage its bearer takes, a shield's share and a burn's tick included, and ends when none is left", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "frog", duration: 60, amount: 20 }, { source: s.a });
    // A touch that deals nothing takes nothing off it.
    applyOnHit(ctx, s.b, { damage: 0 }, s.a, s.a.x, s.a.z);
    expect(statusOf(s.b, "frog")!.amount).toBe(20);
    // 6 into a shield of 4: the hit counts whole.
    setStatus(s.b, "shield", { time: 5, amount: 4 });
    applyOnHit(ctx, s.b, { damage: 6 }, s.a, s.a.x, s.a.z);
    expect(statusOf(s.b, "frog")!.amount).toBeCloseTo(14);
    // A burn's ticks count: 4 a second for a second and a half is three ticks of 2.
    setStatus(s.b, "burn", { time: 1.5, amount: 4, source: s.a.id });
    s.run(1.6);
    expect(statusOf(s.b, "frog")!.amount).toBeCloseTo(8);
    applyOnHit(ctx, s.b, { damage: 7.5 }, s.a, s.a.x, s.a.z);
    expect(hasStatus(s.b, "frog")).toBe(true);
    applyOnHit(ctx, s.b, { damage: 0.5 }, s.a, s.a.x, s.a.z);
    expect(hasStatus(s.b, "frog")).toBe(false);
    expect(of(ctx.events, "statusEnd").filter((e) => e.status === "frog").map((e) => e.reason)).toEqual(["broken"]);
  });

  it("put on again, it starts afresh: its time and the damage that breaks it", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "frog", duration: 2, amount: 20 }, { source: s.a });
    applyOnHit(ctx, s.b, { damage: 15 }, s.a, s.a.x, s.a.z);
    applyStatus(ctx, s.b, { id: "frog", duration: 2, amount: 20 }, { source: s.a });
    expect(statusOf(s.b, "frog")!.amount).toBe(20);
    expect(statusTime(s.b, "frog")).toBeCloseTo(2);
  });
});
