// The orb belongs to no side: what hurts, shoves or drags an enemy champion does it to the orb too (docs/MECHANICS.md
// "The orb"). The abilities that strike it head on are held by shoveRule.test.ts ("whatever hurts a champion hurts the
// orb"); these are the ones that reach it some other way: what the arena throws, what lies on the floor, what drags.
import { describe, expect, it } from "vitest";
import { ABILITY_SLOTS, playableChampions, rules, type Ability, type AbilitySlot, type ZoneSpec } from "@smash/content";
import { TICK_DT, buildObstacles, championOfTeam, companionOf, createMatch, createRng, emptyInput, step, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { damageObstacle, hurt as hurtUnit } from "./combat.ts";
import { stampCompanion } from "./companions.ts";
import { spawnZone } from "./projectiles.ts";
import type { Ctx } from "./context.ts";

const ORB_HP = 1e6;

/** A fight on the test ground: `champion` at (0, 6) facing -z, the dummy far off, companions parked, the floor bare, the orb at `orb`. */
function field(champion: string, orb: { x: number; z: number }) {
  const state = createMatch({ testGround: true, seed: 5, mode: "training", players: [{ champion, controller: "human" }, { champion: "dummy", controller: "dummy" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const events: SimEvent[] = [];
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      events.push(...step(state, inputs));
      inputs[0].press = [];
      inputs[0].ex = [];
    }
  };
  run(rules.countdown + TICK_DT);
  const me = championOfTeam(state, 0);
  Object.assign(championOfTeam(state, 1), { x: 14, z: -14 });
  Object.assign(me, { x: 0, z: 6, face: Math.PI, energy: rules.energy.max });
  for (const u of state.units) {
    if (u.kind !== "companion") continue;
    if (u.owner === me.id) Object.assign(u, { x: 1.5, z: 6 });
    else Object.assign(u, { dead: true, respawn: 1e9 });
  }
  state.obstacles = [];
  Object.assign(state.orb, { alive: true, x: orb.x, z: orb.z, vx: 0, vz: 0, hp: ORB_HP, maxHp: ORB_HP, nextAt: 1e9 });
  events.length = 0;
  const cast = (slot: AbilitySlot, aim: { x: number; z: number }, ex = false) => {
    inputs[0] = { ...emptyInput(), press: [slot], ex: ex ? [slot] : [], aim: { ...aim }, held: [slot] };
  };
  const ctx = (): Ctx => ({ state, events, rng: createRng(1), dt: TICK_DT });
  return { state, me, events, run, cast, ctx };
}

const hurt = (state: MatchState) => ORB_HP - state.orb.hp;

describe("the orb is struck as an enemy by what the arena throws", () => {
  it("a barrel's blast hurts and shoves it, credited to whoever set the barrel off", () => {
    const { state, me, events, run, ctx } = field("pyra", { x: 0, z: -2 });
    state.obstacles = buildObstacles([{ kind: "crate", x: 0, z: 0, radius: 0.75, hp: rules.barrel.hp, explosive: true }], () => state.nextId++);
    damageObstacle(ctx(), state.obstacles[0]!, rules.barrel.hp, { by: me });
    expect(hurt(state)).toBeCloseTo(rules.barrel.onHit.damage);
    expect(state.orb.lastHitter).toBe(me.id);
    run(0.5);
    // Thrown away from the barrel.
    expect(state.orb.z).toBeLessThan(-2.5);
    expect(events.some((e) => e.t === "orbShove")).toBe(true);
  });

  it("a crate sent flying bumps it: the bump's damage, no shove", () => {
    const { state, me, run } = field("cairn", { x: 0, z: -2 });
    state.obstacles = buildObstacles([{ kind: "crate", x: 0, z: 2, radius: 0.75, hp: 1e6 }], () => state.nextId++);
    // Fast: after the hit it would still be over the speed that hits, but it bumps once.
    Object.assign(state.obstacles[0]!, { vx: 0, vz: -24, pusher: me.id, pusherTeam: me.team });
    run(0.5);
    expect(hurt(state)).toBeCloseTo(rules.bump.damage);
    expect(state.orb.lastHitter).toBe(me.id);
  });
});

describe("a flying crate bumps a champion as it does the orb", () => {
  it("once, for the bump's damage and its fading slow, and does not throw it", () => {
    const { state, me, events, run } = field("cairn", { x: 20, z: 20 });
    const foe = championOfTeam(state, 1);
    Object.assign(foe, { x: 0, z: -2 });
    state.obstacles = buildObstacles([{ kind: "crate", x: 0, z: 2, radius: 0.75, hp: 1e6 }], () => state.nextId++);
    Object.assign(state.obstacles[0]!, { vx: 0, vz: -24, pusher: me.id, pusherTeam: me.team });
    const hp = foe.hp;
    let thrown = false;
    for (let i = 0; i < Math.round(0.4 / TICK_DT); i++) {
      run(TICK_DT);
      thrown ||= !!foe.forced;
    }
    expect(events.filter((e) => e.t === "crateHit")).toHaveLength(1);
    expect(hp - foe.hp).toBeCloseTo(rules.bump.damage);
    expect(foe.status.slow?.fading).toBe(true);
    expect(thrown).toBe(false);
  });
});

describe("what lies on the floor burns the orb, whichever side laid it", () => {
  const SPEC: ZoneSpec = { radius: 2, duration: 3, tickInterval: 0.5, onTick: { damage: 4 }, color: "#000" };
  for (const team of [0, 1] as const) {
    it(`a zone of team ${team} ticks on it`, () => {
      const { state, me, run, ctx } = field("pyra", { x: 0, z: 0 });
      spawnZone(ctx(), me.id, team, 0, 0, SPEC, "test.zone");
      run(1.2);
      // Once on entering, then every half second: three ticks in 1.2 s.
      expect(hurt(state)).toBeCloseTo(3 * SPEC.onTick.damage);
    });
  }

  it("a Firewall burns it: the burn it leaves ticks on after the orb is out of the fire", () => {
    const { state, me, run, cast } = field("pyra", { x: 0, z: 3 });
    cast("e", { x: 0, z: 3 });
    run(1);
    expect(state.orb.burn?.id).toBe("burn");
    expect(state.orb.burn?.source).toBe(me.id);
    const burnt = hurt(state);
    expect(burnt).toBeGreaterThan(0);
    // Out of the wall: the burn it carries keeps hurting it until its time is up, then stops.
    Object.assign(state.orb, { x: 8, z: -8 });
    run(1);
    expect(hurt(state)).toBeGreaterThan(burnt);
    run(2);
    expect(state.orb.burn).toBeNull();
    const done = hurt(state);
    run(1);
    expect(hurt(state)).toBe(done);
  });
});

describe("what drags enemies drags the orb", () => {
  it("Collapse pulls it in before it goes off", () => {
    const { state, events, run, cast } = field("lune", { x: 0, z: 2.5 });
    cast("ultimate", { x: 0, z: -0.5 });
    // Through the cast (0.3 s) and most of the delay (0.9 s): dragged toward the middle, not yet thrown out.
    run(1);
    expect(events.some((e) => e.t === "groundBurst")).toBe(false);
    expect(state.orb.z).toBeLessThan(2);
  });

  it("the Moon's well draws it in", () => {
    const { state, me, run, cast } = field("lune", { x: 0, z: -2 });
    cast("companion", { x: 0, z: 1.5 });
    run(2);
    const moon = companionOf(state, me)!;
    expect(moon.mode).toBe("well");
    expect(Math.hypot(state.orb.x - moon.x, state.orb.z - moon.z)).toBeLessThan(3);
  });
});

describe("what strikes enemies in an area strikes the orb in it", () => {
  it("a candle through the Votives' circle stamps it", () => {
    const { state, me, ctx } = field("wick", { x: 1, z: 0 });
    const votive = companionOf(state, me)!;
    // As if sent out: drawn round (0, 0).
    Object.assign(votive, { dead: false, respawn: 0, mode: "circle", modeTime: 3, x: 0, z: 0, tx: 0, tz: 0 });
    expect(stampCompanion(ctx(), me, { damage: 9 })).toBe(true);
    expect(hurt(state)).toBeCloseTo(9);
  });

  it("Fold Over strikes it beyond the crease and folds it over", () => {
    const { state, run, cast } = field("fold", { x: 0, z: 2 });
    cast("ultimate", { x: 0, z: 3.5 });
    run(2);
    expect(hurt(state)).toBeCloseTo(30);
    // Mirrored across the crease (z = 3.5): 1.5 m before it, 1.5 m past it.
    expect(state.orb.z).toBeCloseTo(5, 0);
  });
});

/**
 * What a button does once it has struck an enemy, besides the blow itself, it does once it has struck the orb, which is
 * everyone's enemy (docs/ARENAS.md): a jump on to the other side, a burst round where it landed, a cloud that gives to
 * whoever comes into it. Each such field of the data is a row here, played for every button (and EX) that has it; a
 * new follow-up off a hit adds its row (docs/ADDING_CONTENT.md).
 */
const FOLLOW_UPS: Record<string, { has: (a: Ability) => boolean; check: (champion: string, slot: AbilitySlot, ex: boolean) => void }> = {
  // Off the orb on to the most hurt friend within the jump: the caster himself here, the only friend on the field.
  jump: {
    has: (a) => a.kind === "projectile" && !!a.jump,
    check: (champion, slot, ex) => {
      const { state, me, events, run, cast, ctx } = field(champion, { x: 0, z: 2 });
      hurtUnit(ctx(), me, 30, null);
      const hp = me.hp;
      cast(slot, { x: 0, z: 2 }, ex);
      run(2);
      expect(events.some((e) => e.t === "shotJump" && e.from === -1 && e.to === me.id && e.ally)).toBe(true);
      expect(me.hp).toBeGreaterThan(hp);
      expect(hurt(state)).toBeGreaterThan(0);
    },
  },
  // A burst where it struck the orb: the enemy beside it is caught.
  splash: {
    has: (a) => a.kind === "projectile" && !!a.splash,
    check: (champion, slot, ex) => {
      const { state, events, run, cast } = field(champion, { x: 0, z: 2 });
      const foe = championOfTeam(state, 1);
      Object.assign(foe, { x: 1.4, z: 1.6 });
      cast(slot, { x: 0, z: 2 }, ex);
      run(2);
      expect(hurt(state)).toBeGreaterThan(0);
      expect(events.some((e) => e.t === "damage" && e.target === foe.id)).toBe(true);
    },
  },
  // A nail drives the orb into what stands within its reach behind it, and only then (as it does a champion).
  pin: {
    has: (a) => a.kind === "projectile" && !!a.onHit.pin,
    check: (champion, slot, ex) => {
      const open = field(champion, { x: 0, z: -2 });
      open.cast(slot, { x: 0, z: -2 }, ex);
      open.run(1.5);
      expect(hurt(open.state)).toBeGreaterThan(0);
      expect(open.events.some((e) => e.t === "orbShove")).toBe(false);
      const walled = field(champion, { x: 0, z: -2 });
      const a = playableChampions.find((c) => c.id === champion)!.abilities[slot]!;
      const reach = a.kind === "projectile" && a.onHit.pin ? a.onHit.pin.reach : 0;
      // A stone whose face is a step short of the nail's reach behind the orb.
      walled.state.obstacles = buildObstacles([{ kind: "stone", x: 0, z: -2 - walled.state.orb.radius - reach + 0.3 - 1, radius: 1 }], () => walled.state.nextId++);
      walled.cast(slot, { x: 0, z: -2 }, ex);
      walled.run(1.5);
      expect(walled.events.some((e) => e.t === "orbShove")).toBe(true);
    },
  },
  // A blow that heals its dealer off an enemy champion heals them off the orb.
  healsCaster: {
    has: (a) => a.kind === "projectile" && !!a.onHit.healsCaster,
    check: (champion, slot, ex) => {
      const { state, me, events, run, cast, ctx } = field(champion, { x: 0, z: 2 });
      hurtUnit(ctx(), me, 30, null);
      const hp = me.hp;
      cast(slot, { x: 0, z: 2 }, ex);
      run(1.5);
      expect(hurt(state)).toBeGreaterThan(0);
      expect(events.some((e) => e.t === "heal" && e.unit === me.id)).toBe(true);
      expect(me.hp).toBeGreaterThan(hp);
    },
  },
  // A blow that sends its dealer's hunter sends it at the orb: it pounces on it and bites it.
  sendsCompanion: {
    has: (a) => a.kind === "projectile" && !!a.onHit.sendsCompanion,
    check: (champion, slot, ex) => {
      const { state, me, events, run, cast } = field(champion, { x: 0, z: 0 });
      const hunter = companionOf(state, me)!;
      Object.assign(hunter, { dead: false, respawn: 0, sent: false, mode: "follow", x: 1.5, z: 6 });
      cast(slot, { x: 0, z: 0 }, ex);
      run(3);
      expect(events.some((e) => e.t === "companionSic" && e.target === -1)).toBe(true);
      expect(events.some((e) => e.t === "companionAttack" && e.unit === hunter.id && e.target === -1)).toBe(true);
    },
  },
  // A cloud the orb lies in, or is moved into, gives it what it gives an enemy (an orb takes only damage and burns).
  cloud: {
    has: (a) => a.kind === "groundAoe" && !!a.cloud,
    check: (champion, slot, ex) => {
      const { state, events, run, cast } = field(champion, { x: 0, z: -2 });
      cast(slot, { x: 0, z: 2 }, ex);
      run(1);
      expect(events.some((e) => e.t === "cloudTouch" && e.unit === -1)).toBe(false);
      Object.assign(state.orb, { x: 0, z: 2 });
      run(0.2);
      expect(events.filter((e) => e.t === "cloudTouch" && e.unit === -1)).toHaveLength(1);
      run(0.5);
      expect(events.filter((e) => e.t === "cloudTouch" && e.unit === -1)).toHaveLength(1);
    },
  },
};

describe("the hunter sent at the orb", () => {
  it("goes where its owner's next command sends it, not back to the orb", () => {
    const { state, me, run, cast } = field("grakk", { x: 0, z: 0 });
    const hound = companionOf(state, me)!;
    Object.assign(hound, { dead: false, respawn: 0, sent: false, mode: "follow", x: 1.5, z: 6 });
    cast("secondary", { x: 0, z: 0 });
    run(1.2);
    expect(hound.atOrb).toBe(true);
    cast("companion", { x: -6, z: 8 });
    run(0.3);
    expect(hound.atOrb).toBe(false);
    expect(hound.tx).toBeCloseTo(-6, 0);
    expect(hound.tz).toBeCloseTo(8, 0);
  });
});

describe("what a button does off an enemy it has struck, it does off the orb", () => {
  for (const [field, row] of Object.entries(FOLLOW_UPS)) {
    const found: string[] = [];
    for (const c of playableChampions) {
      for (const slot of ABILITY_SLOTS) {
        const base = c.abilities[slot];
        if (!base) continue;
        for (const [a, ex] of [[base, false], ...(base.ex ? [[base.ex, true] as const] : [])] as const) {
          if (!row.has(a)) continue;
          found.push(a.id);
          it(`${field}: ${a.id}`, () => row.check(c.id, slot, ex));
        }
      }
    }
    // A row no button uses any more is dead: drop it or give it a button.
    it(`${field}: some button has it`, () => expect(found.length).toBeGreaterThan(0));
  }
});
