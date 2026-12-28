// Out of reach: in the air of a jump, all the way (ADR 0067), or in immaterial frames (ADR 0047: part of a blink's
// wind-up, of a dash that only gets away), a champion is not there to be hit. A shot flies through it, a blast and a
// ground strike miss it, nothing hurts it (a doom going off included), and no debuff, control or shove takes hold.
import { describe, expect, it } from "vitest";
import { flightTime, getChampion, parseRich, cairn, gochu, grakk, pyra, rules, wick, feint, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, hasStatus, immaterialPhase, isImmaterial, statusTime, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { applyOnHit, hittables, hurt, knock } from "./combat.ts";
import { isJumping } from "./state.ts";
import { applyStatus, setStatus } from "./status.ts";

interface Scene {
  state: MatchState;
  /** Slot 0 (team 0), slot 1 (team 1), and in a 2v2 slot 2 (team 0) and slot 3 (team 1). */
  units: ChampionUnit[];
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number): void;
  /** Runs for `seconds`; `each` is done before every tick (to hold a champion in its frames). */
  run(seconds: number, each?: () => void): SimEvent[];
}

/** The champions in order (team 0, team 1, team 0, team 1), everyone human and standing still, the fight on. */
function scene(...champions: string[]): Scene {
  const players = champions.map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const tick = (): SimEvent[] => {
    const ev = step(state, inputs);
    for (const input of inputs) input.press = [];
    return ev;
  };
  const s: Scene = {
    state,
    units: champions.map((_, i) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === i)!),
    inputs,
    press(who, slot, x, z) {
      inputs[who]!.press = [slot];
      inputs[who]!.aim = { x, z };
    },
    run(seconds, each) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        each?.();
        out.push(...tick());
      }
      return out;
    },
  };
  s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  expect(championOfTeam(state, 0)).toBe(s.units[0]);
  return s;
}

const place = (u: ChampionUnit, x: number, z: number) => {
  u.x = x;
  u.z = z;
  u.mvx = u.mvz = 0;
};
const ctxOf = (state: MatchState): Ctx & { events: SimEvent[] } => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((sum, e) => sum + e.amount, 0);

const leap = grakk.abilities.mobility!;
const blink = pyra.abilities.mobility!;
const scuttle = gochu.abilities.mobility!;
if (leap.kind !== "leap" || blink.kind !== "blink" || !blink.immaterial || scuttle.kind !== "scurry" || !scuttle.immaterial) {
  throw new Error("these tests are written for Grakk's Leap, Pyra's Blink and Gochu's Side Scuttle, the last two with frames");
}

/** Holds Gochu in the middle of a Side Scuttle on the spot: in its frames, going nowhere, leaving no trail. */
function midScuttle(u: ChampionUnit): void {
  u.scurry = { slot: "mobility", vx: 0, vz: 0, time: 1, total: 2, dropped: 99 };
}

/** Holds a champion in the air in the middle of a leap of its own Space (standing over one point), `t` seconds into it. */
function midLeap(u: ChampionUnit, t = 1, duration = 2): void {
  u.leap = { slot: "mobility", x0: u.x, z0: u.z, x1: u.x, z1: u.z, t, duration };
}

describe("in the air (ADR 0067)", () => {
  /** Whether each tick in the air (`up`) is out of reach, and whether there were any. */
  const outOfReach = (s: Scene, u: ChampionUnit, up: () => boolean, seconds: number): number => {
    const ctx = ctxOf(s.state);
    const foe = s.units.find((x) => x.team !== u.team)!;
    let air = 0;
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      s.run(TICK_DT);
      if (!up()) continue;
      air++;
      expect(immaterialPhase(u), `tick ${air} in the air`).toBe("air");
      expect(hittables(ctx, foe.team)).not.toContain(u);
      for (const opts of [{}, { shot: true }, { ground: true }, { dot: true }]) expect(hurt(ctx, u, 5, foe, opts)).toBe(false);
    }
    return air * TICK_DT;
  };

  it.each(["grakk", "gulp", "latch", "trill", "borza", "solara", "tally"])("%s: out of reach from the take-off to the landing", (id) => {
    const s = scene(id, "pyra");
    const [u, foe] = s.units;
    place(u!, 0, 0);
    place(foe!, 10, 10);
    s.press(0, "mobility", 0, 6);
    const air = outOfReach(s, u!, () => !!u!.leap, 1.2);
    expect(Math.abs(air - flightTime(getChampion(id).abilities.mobility!))).toBeLessThanOrEqual(2 * TICK_DT);
    expect(isImmaterial(u!), "down again").toBe(false);
  });

  it("goes through: a jump or a vanishing is neither called off nor switched for another button, so it is no free dodge", () => {
    // Krom, still on the floor, may stop; in the air he may not, with C or with Q.
    const early = scene("cairn", "pyra");
    early.press(0, "secondary", 0, 6);
    early.run(0.1);
    early.inputs[0]!.cancel = true;
    early.run(TICK_DT);
    expect(early.units[0]!.cast).toBeNull();
    for (const how of ["cancel", "q"] as const) {
      const s = scene("cairn", "pyra");
      const [k, p] = s.units;
      place(k!, 0, 0);
      place(p!, 10, 10);
      s.press(0, "secondary", 0, 6);
      s.run(0.3);
      if (how === "cancel") s.inputs[0]!.cancel = true;
      else s.press(0, "q", 0, 6);
      s.run(TICK_DT);
      s.inputs[0]!.cancel = false;
      expect(k!.cast?.slot, how).toBe("secondary");
      s.run(0.6);
      expect(k!.cooldowns.secondary, `${how}: paid for`).toBeGreaterThan(0);
    }
    const s = scene("pyra", "cairn");
    s.press(0, "mobility", 0, 6);
    s.run(0.1);
    expect(isImmaterial(s.units[0]!)).toBe(true);
    s.inputs[0]!.cancel = true;
    s.run(TICK_DT);
    expect(s.units[0]!.cast?.slot).toBe("mobility");
  });

  it("covers a jump that is not an ability's: a counter's vault, a jump pad, an ally's throw", () => {
    const s = scene("latch", "pyra");
    const [a, p] = s.units;
    place(a!, 0, 0);
    place(p!, 0, -4);
    s.press(0, "q", 0, 6);
    s.run(0.15);
    hurt(ctxOf(s.state), a!, 5, p!);
    expect(outOfReach(s, a!, () => !!a!.leap, 0.7)).toBeGreaterThan(0.4);
    for (const jumpPad of [true, false]) {
      const t = scene("cairn", "pyra");
      const [k, foe] = t.units;
      place(foe!, 10, 10);
      k!.leap = { slot: "mobility", x0: 0, z0: 0, x1: 0, z1: 6, t: 0, duration: 0.8, pad: true, ...(jumpPad ? { jumpPad } : {}) };
      expect(outOfReach(t, k!, () => !!k!.leap, 1)).toBeGreaterThan(0.7);
    }
  });

  it("is not a champion an enemy throws, nor one up on a perch: shots still hit those", () => {
    const s = scene("latch", "pyra");
    const [a, p] = s.units;
    place(a!, 0, 0);
    knock(ctxOf(s.state), a!, 1, 0, 4, 0.25, p!);
    expect(a!.forced).not.toBeNull();
    expect(isImmaterial(a!)).toBe(false);
    a!.forced = null;
    setStatus(a!, "perch", { time: 1 });
    expect(hurt(ctxOf(s.state), a!, 5, p!, { ground: true })).toBe(false);
    expect(hurt(ctxOf(s.state), a!, 5, p!, { shot: true })).toBe(true);
  });

  it("burns on after the landing, not during the flight", () => {
    const s = scene("cairn", "pyra");
    const [k, p] = s.units;
    place(k!, 0, 0);
    place(p!, 10, 10);
    applyStatus(ctxOf(s.state), k!, { id: "burn", amount: 6, duration: 3 }, { source: p! });
    s.press(0, "secondary", 0, 6);
    let air = 0;
    let after = 0;
    for (let i = 0; i < 90; i++) {
      const hp = k!.hp;
      const up = isJumping(k!);
      s.run(TICK_DT);
      if (up && isJumping(k!)) air += hp - k!.hp;
      else if (i > 50) after += hp - k!.hp;
    }
    expect(air).toBe(0);
    expect(after).toBeGreaterThan(0);
  });

  it("is another thing than immune: a shot is spent on an immune champion and flies past one in the air", () => {
    for (const immune of [true, false]) {
      const s = scene("pyra", "grakk", "tally", "cairn");
      const [p, g, ally, c] = s.units;
      place(ally!, -12, -9);
      place(p!, 0, -6);
      place(g!, 0, 0);
      place(c!, 0, 3);
      if (immune) applyStatus(ctxOf(s.state), g!, { id: "invulnerable", duration: 3 }, { source: g! });
      else midLeap(g!, 1, 5);
      s.press(0, "primary", 0, 6);
      const ev = s.run(1);
      expect(damageTo(ev, g!)).toBe(0);
      expect(damageTo(ev, c!) > 0, `immune: ${immune}`).toBe(!immune);
    }
  });
});

describe("immaterial frames (ADR 0047)", () => {
  it("let a shot fly through: it goes on to hit whoever stands behind", () => {
    const s = scene("pyra", "grakk", "tally", "cairn");
    const [p, g, ally, c] = s.units;
    place(ally!, -12, -9);
    place(p!, 0, -6);
    place(g!, 0, 0);
    place(c!, 0, 3);
    midLeap(g!, 1, 5);
    s.press(0, "primary", 0, 6);
    const ev = s.run(1);
    expect(damageTo(ev, g!), "nothing reaches the leaper").toBe(0);
    expect(damageTo(ev, c!), "the shot went on to the one behind").toBeGreaterThan(0);
  });

  it("are missed by a blast and a ground strike, and by what can be hit at all", () => {
    const s = scene("pyra", "grakk");
    const [p, g] = s.units;
    place(p!, 0, -4);
    place(g!, 0, 0);
    midLeap(g!);
    const ctx = ctxOf(s.state);
    expect(hittables(ctx, p!.team)).not.toContain(g);
    // A ground strike right under it: nothing.
    s.state.grounds.push({ id: s.state.nextId++, owner: p!.id, team: p!.team, x: g!.x, z: g!.z, radius: 3, delay: 0, t: 0, onHit: { damage: 20, status: [{ id: "stun", duration: 1 }] }, drag: 0, cratePush: 0, falling: false, leaveZone: null, allies: null, cloud: 0, abilityId: "test.strike" });
    const ev = s.run(TICK_DT * 2);
    expect(damageTo(ev, g!)).toBe(0);
    expect(hasStatus(g!, "stun")).toBe(false);
  });

  it("take nothing from what reaches a champion by other ways: no damage, no debuff, no control, no shove", () => {
    const s = scene("pyra", "grakk");
    const [p, g] = s.units;
    place(g!, 0, 0);
    midLeap(g!);
    const ctx = ctxOf(s.state);
    const hp = g!.hp;
    expect(hurt(ctx, g!, 30, p!, { dot: true })).toBe(false);
    expect(applyOnHit(ctx, g!, { damage: 12, status: [{ id: "slow", amount: 0.4, duration: 1 }] }, p!, p!.x, p!.z)).toBe(false);
    expect(applyStatus(ctx, g!, { id: "stun", duration: 1 }, { source: p! })).toBe(false);
    expect(applyStatus(ctx, g!, { id: "burn", duration: 2 }, { source: p! })).toBe(false);
    knock(ctx, g!, 1, 0, 4, 0.25, p!);
    expect(g!.forced).toBeNull();
    expect(g!.hp).toBe(hp);
  });

  it("still let its own side's help land", () => {
    const s = scene("grakk", "pyra");
    const [g] = s.units;
    midLeap(g!);
    expect(applyStatus(ctxOf(s.state), g!, { id: "haste", amount: 0.25, duration: 1.5 }, { source: g! })).toBe(true);
  });

  it("outlive a doom: it goes out over a leaper's head, harmless, and nothing throws it", () => {
    const s = scene("wick", "grakk");
    const [w, g] = s.units;
    place(w!, 0, -4);
    place(g!, 0, 0);
    const candle = wick.abilities.secondary!;
    if (candle.kind !== "projectile") throw new Error("Hex Candle is a shot");
    const doom = candle.onHit.status!.find((st) => st.id === "doom")!;
    expect(applyStatus(ctxOf(s.state), g!, { ...doom, duration: 0.1 }, { source: w! })).toBe(true);
    midLeap(g!);
    const hp = g!.hp;
    const ev = s.run(0.3);
    expect(statusTime(g!, "doom")).toBe(0);
    expect(g!.hp).toBe(hp);
    const burst = of(ev, "doomBurst").filter((e) => e.unit === g!.id);
    expect(burst).toHaveLength(1);
    expect(burst[0]!.outlived).toBe(true);
  });

  it("but not a doom that goes off once it has landed", () => {
    const s = scene("wick", "grakk");
    const [w, g] = s.units;
    place(w!, 0, -4);
    place(g!, 0, 0);
    const candle = wick.abilities.secondary!;
    if (candle.kind !== "projectile") throw new Error("Hex Candle is a shot");
    const doom = candle.onHit.status!.find((st) => st.id === "doom")!;
    applyStatus(ctxOf(s.state), g!, { ...doom, duration: 0.1 }, { source: w! });
    midLeap(g!, 1.98, 2);
    const ev = s.run(0.3);
    expect(damageTo(ev, g!)).toBeGreaterThan(0);
    expect(of(ev, "doomBurst").find((e) => e.unit === g!.id)?.outlived).toBeFalsy();
  });

  it("cut a blink's wind-up: it fades out after the first moment, and a stun then does not stop it", () => {
    const s = scene("pyra", "cairn");
    const [p, c] = s.units;
    place(p!, 0, 0);
    place(c!, 6, 6);
    s.press(0, "mobility", 0, 7);
    s.run(TICK_DT);
    expect(p!.cast?.slot).toBe("mobility");
    expect(isImmaterial(p!), "the first moment of the wind-up").toBe(false);
    s.run(blink.immaterial!.skipStart + TICK_DT);
    expect(p!.cast?.slot).toBe("mobility");
    expect(immaterialPhase(p!)).toBe("windup");
    expect(applyStatus(ctxOf(s.state), p!, { id: "stun", duration: 1 }, { source: c! })).toBe(false);
    s.run(blink.castTime! - blink.immaterial!.skipStart);
    expect(p!.cast).toBeNull();
    expect(p!.z).toBeGreaterThan(5);
    expect(immaterialPhase(p!), "arrived: still coming back").toBe("after");
    s.run(blink.immaterial!.after!);
    expect(isImmaterial(p!), "there again").toBe(false);
  });

  it("can be stopped in a blink's first moment, before it fades", () => {
    const s = scene("pyra", "cairn");
    const [p, c] = s.units;
    place(p!, 0, 0);
    s.press(0, "mobility", 0, 7);
    s.run(TICK_DT);
    expect(applyStatus(ctxOf(s.state), p!, { id: "stun", duration: 1 }, { source: c! })).toBe(true);
    s.run(blink.castTime! + 0.1);
    expect(p!.z).toBeLessThan(1);
  });

  it("cut a dash that only gets away (Gochu's scuttle), in its middle", () => {
    const s = scene("gochu", "pyra");
    const [u, foe] = s.units;
    place(u!, 0, 0);
    place(foe!, 10, 10);
    s.press(0, "mobility", 0, 6);
    let framed = false;
    let first: boolean | null = null;
    for (let i = 0; i < 60; i++) {
      s.run(TICK_DT);
      if (!u!.scurry) continue;
      first ??= isImmaterial(u!);
      framed ||= immaterialPhase(u!) === "travel";
    }
    expect(first, "the start of the slide").toBe(false);
    expect(framed, "frames in its middle").toBe(true);
  });

  it("give none to a move whose body is the blow (Krom's charge)", () => {
    const s = scene("cairn", "pyra");
    const [c] = s.units;
    place(c!, 0, 0);
    const ram = cairn.abilities.mobility!;
    if (ram.kind !== "dash") throw new Error("Ram is a charge");
    expect(ram.immaterial).toBeUndefined();
    c!.dash = { slot: "mobility", vx: 0, vz: 10, time: 0.2, total: 0.4, hit: false };
    expect(isImmaterial(c!)).toBe(false);
  });

  it("hide Jana for the end of her Hall of Mirrors' wind-up, and not once she is one of the copies", () => {
    const s = scene("feint", "pyra");
    const [j, foe] = s.units;
    const hall = feint.abilities.ultimate!;
    if (hall.kind !== "mirrors" || !hall.immaterial) throw new Error("Hall of Mirrors has frames");
    place(j!, 0, 0);
    place(foe!, 10, 10);
    j!.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 5);
    s.run(0.2);
    expect(j!.cast?.slot).toBe("ultimate");
    expect(isImmaterial(j!), "the start can be interrupted").toBe(false);
    s.run(0.2);
    expect(immaterialPhase(j!)).toBe("windup");
    s.run(0.15);
    expect(j!.mirrors).toBeGreaterThan(0);
    expect(isImmaterial(j!), "nothing tells her from a copy").toBe(false);
  });

  it("hold through a slide carried on by the companion's well: its start is behind it", () => {
    const s = scene("gochu", "pyra");
    const [g] = s.units;
    // Carried on with more time left than the slide had (ScurryAbility.companionCarry).
    g!.scurry = { slot: "mobility", vx: 0, vz: 0, time: 0.3, total: scuttle.duration, dropped: 99, carried: true };
    expect(immaterialPhase(g!)).toBe("travel");
    g!.scurry.time = scuttle.immaterial!.skipEnd / 2;
    expect(isImmaterial(g!), "its last moment").toBe(false);
  });

  it("are rolled through by a companion's roll and not pounced on by a hound: neither is spent on it", () => {
    // Krom's Boulder rolls at a Gochu held in his frames: it reaches him and goes on, and he is not marked as rolled over.
    const s = scene("cairn", "gochu");
    const [c, g] = s.units;
    place(c!, 0, -4);
    place(g!, 0, 0);
    c!.energy = rules.energy.max;
    s.press(0, "companion", 0, 6);
    const ev = s.run(1.5, () => midScuttle(g!));
    expect(damageTo(ev, g!)).toBe(0);
    expect(of(ev, "companionAttack").filter((e) => e.target === g!.id)).toEqual([]);
    const boulder = s.state.units.find((u) => u.kind === "companion" && u.owner === c!.id)!;
    expect(boulder.kind === "companion" && boulder.rolledOver.includes(g!.id)).toBe(false);
    // Grakk's Hound pounces at him: it finds nobody to pin.
    const s2 = scene("grakk", "gochu");
    const [k, g2] = s2.units;
    place(k!, 0, -4);
    place(g2!, 0, 0);
    k!.energy = rules.energy.max;
    s2.press(0, "companion", 0, 0);
    const ev2 = s2.run(1, () => midScuttle(g2!));
    expect(of(ev2, "companionAttack").filter((e) => e.target === g2!.id)).toEqual([]);
    expect(damageTo(ev2, g2!)).toBe(0);
  });

  it("let a sliding crate pass through, as one that strikes is slowed", () => {
    for (const framed of [true, false]) {
      const s = scene("gochu", "pyra");
      const [g, p] = s.units;
      place(g!, -12, -9);
      const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.alive)!;
      place(p!, crate.x + 2, crate.z);
      crate.vx = rules.obstacles.crateHitSpeed * 3;
      crate.vz = 0;
      crate.pusher = g!.id;
      crate.pusherTeam = g!.team;
      // Pyra held fading out over her Blink's wind-up (a slide would end against the crate itself).
      const ev = s.run(0.2, () => {
        if (framed) p!.cast = { slot: "mobility", time: 0.1, total: 0.2 };
      });
      expect(of(ev, "crateHit").some((e) => e.target === p!.id), `framed: ${framed}`).toBe(!framed);
    }
  });
});

// Measure actual protected ticks, including a blink's reappearance. The first time
// in each of these descriptions is not necessarily the protection duration.
it.each(["ferro", "lune"])("%s: the stated Immaterial window matches the fight", (id) => {
  const s = scene(id, "cairn");
  const u = s.units[0]!;
  place(u, 0, 0);
  place(s.units[1]!, 6, 6);
  const a = getChampion(id).abilities.mobility!;
  const times = parseRich(a.description).flatMap(v => v.kind === "value" && v.tone === "time" ? [v.number!] : []);
  const quoted = times[id === "ferro" ? 0 : 1]!;
  s.press(0, "mobility", 0, 7);
  let ticks = 0;
  s.run(1.2, () => { if (isImmaterial(u)) ticks++; });
  expect(Math.abs(ticks * TICK_DT - quoted)).toBeLessThanOrEqual(TICK_DT + 1e-9);
  expect(isImmaterial(u)).toBe(false);
});
