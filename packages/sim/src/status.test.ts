// The status system (status.ts, content statuses.ts): stacking, immunities, what each status blocks, periodic
// statuses, and the data-only "buff" ability kind. Each rule gets a small deterministic situation (CLAUDE.md rule 5).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STATUSES, STATUS_IDS, gochu, grakk, pyra, quill, rules, type Ability } from "@smash/content";
import {
  TICK_DT,
  canReceive,
  championOfSlot,
  championOfTeam,
  createMatch,
  createRng,
  emptyInput,
  hasStatus,
  setStatus,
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
import { addBarbs, applyStatus, barbStacks } from "./status.ts";
import type { Ctx } from "./context.ts";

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
  const state = createMatch({ seed: 3, mode: "duel", players: champs.map((champion) => ({ champion, controller: "human" as const })) });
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

  it("replace: a new burn replaces the old one, with its own damage and source", () => {
    const s = scene();
    const ctx = s.ctx();
    applyStatus(ctx, s.b, { id: "burn", duration: 3, amount: 5 }, { source: s.a });
    applyStatus(ctx, s.b, { id: "burn", duration: 1, amount: 2 });
    expect(statusOf(s.b, "burn")).toMatchObject({ time: 1, amount: 2, source: -1 });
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
    const s = scene(["grakk", "pyra"]);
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
  it("haste speeds a champion up, and stacks with a slow by multiplying", () => {
    const s = scene();
    setStatus(s.a, "haste", { time: 5, amount: 0.3 });
    s.inputs[0]!.move = { x: 1, z: 0 };
    s.run(0.3);
    expect(s.a.vx).toBeCloseTo(pyra.stats.moveSpeed * 1.3, 3);
    setStatus(s.a, "slow", { time: 5, amount: 0.5 });
    s.run(0.3);
    expect(s.a.vx).toBeCloseTo(pyra.stats.moveSpeed * 1.3 * 0.5, 3);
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
      const state = createMatch({ seed: 4, mode: "duel", players: [{ champion: "gochu", controller: "bot" }, { champion: "grakk", controller: "human" }] });
      for (let i = 0; i < Math.round((rules.countdown + TICK_DT) / TICK_DT); i++) step(state, [null, emptyInput()]);
      const bot = championOfSlot(state, 0);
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
