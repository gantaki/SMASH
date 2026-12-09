// Gochu's Kimchi Jar (the `jar` command, ADR 0059): thrown to stand as cover, a place to hide in (in by Side Scuttle,
// out by Space again into Broth Steam), broken into brine by anybody, and thrown over him by Pinch Toss.

import { describe, expect, it } from "vitest";
import { gochu, kimchiJar, rules, type AbilitySlot } from "@smash/content";
import { applyOnHit } from "./combat.ts";
import { scurryIntoJar } from "./jar.ts";
import type { Ctx } from "./context.ts";
import { TICK_DT, championOfTeam, companionOf, createMatch, createRng, emptyInput, hasStatus, secondPressOf, statusTime, step, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { hittables, hurt } from "./combat.ts";

/** The kit's piece in `a`, of the kind these tests are written for. */
function shaped<K extends string, T extends { kind: string }>(a: T | undefined, kind: K): Extract<T, { kind: K }> {
  if (a?.kind !== kind) throw new Error(`A kit changed shape: these tests are written for a ${kind}`);
  return a as Extract<T, { kind: K }>;
}
const cmd = shaped(kimchiJar.command, "jar");
const scuttle = shaped(gochu.abilities.mobility, "scurry");
const toss = shaped(gochu.abilities.e, "cone");
const tteok = shaped(gochu.abilities.secondary, "projectile");
const steam = shaped(gochu.abilities.q, "veil");

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  jar: CompanionUnit;
  inputs: [PlayerInput, PlayerInput];
  run(seconds: number): SimEvent[];
  press(slot: AbilitySlot, x: number, z: number): void;
  ctx(): Ctx;
}

/** Gochu against Grakk on the test ground, the countdown skipped, Grakk's hound away. */
function scene(sparringBot = false): Scene {
  const state = createMatch({ testGround: true, seed: 7, mode: "duel", players: [{ champion: "gochu", controller: "human" }, { champion: sparringBot ? "pyra" : "grakk", controller: sparringBot ? "bot" : "human" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const run = (seconds: number): SimEvent[] => {
    const out: SimEvent[] = [];
    for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
      out.push(...step(state, inputs));
      inputs[0].press = [];
      inputs[1].press = [];
    }
    return out;
  };
  run(rules.countdown + TICK_DT);
  const a = championOfTeam(state, 0);
  const b = championOfTeam(state, 1);
  for (const u of state.units) {
    if (u.kind === "companion" && u.owner === b.id) {
      u.dead = true;
      u.respawn = 1e9;
    }
  }
  return {
    state,
    a,
    b,
    jar: companionOf(state, a)!,
    inputs,
    run,
    press(slot, x, z) {
      inputs[0].press = [slot];
      inputs[0].aim = { x, z };
    },
    ctx: () => ({ state, events: [], rng: createRng(1), dt: TICK_DT }),
  };
}

const place = (u: { x: number; z: number }, x: number, z: number): void => {
  u.x = x;
  u.z = z;
};
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

/** The jar standing as cover at (x, z) with its full time, as if it had just landed there. */
function stand(s: Scene, x: number, z: number): CompanionUnit {
  const j = s.jar;
  j.dead = false;
  j.respawn = 0;
  j.hp = j.maxHp;
  j.mode = "cover";
  j.modeTime = cmd.coverTime;
  place(j, x, z);
  j.tx = x;
  j.tz = z;
  return j;
}

/** Gochu scuttles into the jar standing at (4, 8) from (4, 12). */
function hide(s: Scene): void {
  stand(s, 4, 8);
  place(s.a, 4, 12);
  place(s.b, -10, -12);
  s.press("mobility", 4, 8);
  s.run(scuttle.duration);
  expect(s.a.inside).toBe(s.jar.id);
}

describe("the Kimchi Jar", () => {
  it("a bot attacks a visible occupied jar when its owner is the last enemy", () => {
    const s = scene(true);
    hide(s);
    place(s.b, 0, 8);
    const before = s.jar.hp;
    expect(of(s.run(2), "damage").some((e) => e.target === s.jar.id && e.source === s.b.id)).toBe(true);
    expect(s.jar.hp).toBeLessThan(before);
  });
  it("is thrown to the point and stands there as cover, with its health, for its time; then it is gone, spilling nothing", () => {
    const s = scene();
    place(s.a, 4, 12);
    place(s.b, -10, -12);
    s.a.energy = rules.energy.max;
    s.press("companion", 4, 7);
    s.run(6 / kimchiJar.commandSpeed + 0.4);
    expect(s.jar.mode).toBe("cover");
    expect(Math.hypot(s.jar.x - 4, s.jar.z - 7)).toBeLessThan(0.3);
    expect(s.jar.hp).toBe(kimchiJar.hp);
    const ev = s.run(cmd.coverTime);
    expect(s.jar.dead).toBe(true);
    expect(s.jar.respawn).toBe(0);
    expect(of(ev, "companionSpill")).toHaveLength(0);
    expect(s.state.zones).toHaveLength(0);
  });

  it("Side Scuttle into it hides Gochu: no damage, no control, health on the hide's clock", () => {
    const s = scene();
    s.a.hp = s.a.maxHp - 40;
    s.a.healCap = s.a.maxHp;
    hide(s);
    expect(s.a.scurry).toBeNull();
    // Off the field: nothing can pick him, nothing lands.
    expect(hittables(s.ctx(), s.b.team)).not.toContain(s.a);
    const hp = s.a.hp;
    applyOnHit(s.ctx(), s.a, { damage: 30, status: [{ id: "stun", duration: 1 }] }, s.b, s.b.x, s.b.z);
    expect(s.a.hp).toBe(hp);
    expect(hasStatus(s.a, "stun")).toBe(false);
    const ev = s.run(cmd.hide.interval * 2 + TICK_DT);
    expect(of(ev, "heal").filter((e) => e.unit === s.a.id).map((e) => e.amount)).toEqual([cmd.hide.heal, cmd.hide.heal]);
    // He is where the jar is.
    expect(Math.hypot(s.a.x - s.jar.x, s.a.z - s.jar.z)).toBeLessThan(1e-9);
  });

  it("only a slide toward it goes in: one beside it heading away goes where it was sent", () => {
    const s = scene();
    stand(s, 4, 8);
    place(s.a, 4, 8 + s.a.radius + s.jar.radius + 0.05);
    const slide = { slot: "mobility" as const, time: 0.1, total: scuttle.duration, dropped: 0 };
    // Within reach of the jar, but sliding away from it (a slowed slide can be there for a tick).
    s.a.scurry = { ...slide, vx: 0, vz: 10 };
    expect(scurryIntoJar(s.ctx(), s.a, "mobility")).toBe(false);
    expect(s.a.inside).toBe(-1);
    // The same spot, sliding at it: in.
    s.a.scurry = { ...slide, vx: 0, vz: -10 };
    expect(scurryIntoJar(s.ctx(), s.a, "mobility")).toBe(true);
    expect(s.a.inside).toBe(s.jar.id);
  });

  it("Space again lets him out, no sooner than its shortest stay: into Broth Steam whatever its cooldown, the jar gone", () => {
    const s = scene();
    hide(s);
    // Too soon: the press is refused, and the button's ring says it is not open yet.
    expect(secondPressOf(s.a)).toMatchObject({ slot: "mobility", open: false });
    s.press("mobility", 4, 4);
    s.run(TICK_DT * 2);
    expect(s.a.inside).toBe(s.jar.id);
    // Nothing else is pressed from inside.
    s.press("primary", 4, 4);
    s.run(TICK_DT * 2);
    expect(s.a.inside).toBe(s.jar.id);
    s.run(cmd.hide.minTime);
    expect(secondPressOf(s.a)).toMatchObject({ slot: "mobility", open: true });
    s.a.cooldowns.q = 5;
    s.press("mobility", 4, 4);
    const ev = s.run(TICK_DT * 2);
    expect(s.a.inside).toBe(-1);
    expect(s.a.hide).toBeNull();
    expect(s.jar.dead).toBe(true);
    expect(s.jar.respawn).toBe(0);
    expect(of(ev, "jarOut")).toMatchObject([{ how: "out" }]);
    expect(of(ev, "companionSpill")).toHaveLength(0);
    expect(hasStatus(s.a, "veil")).toBe(true);
    expect(hasStatus(s.a, "empowered")).toBe(true);
    expect(statusTime(s.a, "empowered")).toBeGreaterThan(steam.empowerDuration - 0.1);
    // Q's own cooldown is left as it was.
    expect(s.a.cooldowns.q).toBeGreaterThan(4.9);
    expect(Math.hypot(s.a.x - 4, s.a.z - 8)).toBeLessThan(0.5);
  });

  it("its time running out lets him out the same way", () => {
    const s = scene();
    hide(s);
    s.jar.modeTime = 0.1;
    const ev = s.run(0.2);
    expect(s.a.inside).toBe(-1);
    expect(of(ev, "jarOut")).toMatchObject([{ how: "time" }]);
    expect(hasStatus(s.a, "veil")).toBe(true);
  });

  it("broken by the enemy, it leaves brine where it stood, and whoever hid in it comes out stunned", () => {
    const s = scene();
    hide(s);
    const ctx = s.ctx();
    applyOnHit(ctx, s.jar, { damage: kimchiJar.hp + 10 }, s.b, s.b.x, s.b.z);
    expect(s.jar.dead).toBe(true);
    expect(s.a.inside).toBe(-1);
    expect(of(ctx.events, "jarOut")).toMatchObject([{ how: "broken" }]);
    expect(statusTime(s.a, "stun")).toBeCloseTo(cmd.hide.brokenStun, 5);
    expect(s.state.zones.filter((z) => z.abilityId === gochu.abilities.companion!.id)).toMatchObject([{ x: 4, z: 8, radius: cmd.spill.radius, duration: cmd.spill.duration, team: s.a.team }]);

    // Broken by nobody's blow (the arena), it spills and lets him out, but no enemy earned the stun.
    const r = scene();
    hide(r);
    const rctx = r.ctx();
    hurt(rctx, r.jar, kimchiJar.hp + 10, null);
    expect(r.a.inside).toBe(-1);
    expect(of(rctx.events, "jarOut")).toMatchObject([{ how: "spilled" }]);
    expect(hasStatus(r.a, "stun")).toBe(false);

    // Empty, it spills all the same.
    const t = scene();
    stand(t, 4, 8);
    applyOnHit(t.ctx(), t.jar, { damage: kimchiJar.hp + 10 }, t.b, t.b.x, t.b.z);
    expect(t.state.zones).toHaveLength(1);
  });

  it("his Tteokbokki through it breaks it into brine, and flies on", () => {
    const s = scene();
    stand(s, 4, 9);
    place(s.a, 4, 13);
    place(s.b, 4, 4);
    s.press("secondary", 4, 4);
    const ev = s.run(tteok.castTime! + 9 / tteok.speed + 0.1);
    expect(of(ev, "companionSpill")).toHaveLength(1);
    expect(s.jar.dead).toBe(true);
    expect(of(ev, "damage").some((e) => e.target === s.b.id && !e.dot)).toBe(true);
  });

  it("Pinch Toss throws it over him: the first enemy it meets is stunned and it breaks there, a thin trail behind it", () => {
    const s = scene();
    place(s.a, 4, 10);
    stand(s, 4, 11.3);
    place(s.b, 4, 6);
    s.press("e", 4, 14);
    const ev = s.run((toss.castTime ?? 0) + 6 / cmd.toss.speed + 0.1);
    expect(of(ev, "companionToss")).toHaveLength(1);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(0);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id && !e.dot).map((e) => e.amount)).toEqual([cmd.toss.onHit.damage]);
    expect(cmd.toss.onHit.damage).toBe(12);
    expect(s.jar.dead).toBe(true);
    const zones = s.state.zones;
    const trail = zones.filter((z) => z.radius === cmd.toss.trail.zone.radius);
    expect(trail.length).toBeGreaterThanOrEqual(3);
    expect(cmd.toss.trail.zone.radius).toBeLessThan(scuttle.trail!.zone.radius);
    expect(trail.every((z) => z.abilityId === toss.id)).toBe(true);
    expect(zones.filter((z) => z.radius === cmd.spill.radius)).toHaveLength(1);
  });

  it("thrown into a wall it breaks; flown its whole way it stands again for the time it had left", () => {
    const s = scene();
    // The concrete wall of the test ground at x = -8.
    place(s.a, -5, 2.5);
    stand(s, -3.9, 2.5);
    place(s.b, 10, -12);
    s.press("e", -2, 2.5);
    s.run((toss.castTime ?? 0) + 7 / cmd.toss.speed + 0.1);
    expect(s.jar.dead).toBe(true);
    expect(s.state.zones.filter((z) => z.radius === cmd.spill.radius)).toHaveLength(1);

    const t = scene();
    place(t.a, 4, 12);
    stand(t, 4, 13);
    place(t.b, -10, -12);
    t.press("e", 4, 15);
    t.run((toss.castTime ?? 0) + cmd.toss.distance / cmd.toss.speed + 0.1);
    expect(t.jar.dead).toBe(false);
    expect(t.jar.mode).toBe("cover");
    expect(Math.hypot(t.jar.x - 4, t.jar.z - (13 - cmd.toss.distance))).toBeLessThan(0.3);
    expect(t.jar.modeTime).toBeLessThan(cmd.coverTime);
    expect(t.jar.modeTime).toBeGreaterThan(cmd.coverTime - 1);
  });
});
