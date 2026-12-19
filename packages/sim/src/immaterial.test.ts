// Immaterial frames (ADR 0047): for part of a way out (a leap's arc, a blink's wind-up, a dash that only gets away) a
// champion is not there to be hit. A shot flies through it, a blast and a ground strike miss it, nothing hurts it (a
// doom going off included), and no debuff, control or shove takes hold; the take-off and the landing can be hit.
import { describe, expect, it } from "vitest";
import { getChampion, parseRich, cairn, gochu, grakk, pyra, rules, tally, wick, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, hasStatus, immaterialPhase, isImmaterial, statusTime, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { applyOnHit, hittables, hurt, knock } from "./combat.ts";
import { applyStatus } from "./status.ts";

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
const kickback = tally.abilities.mobility!;
if (leap.kind !== "leap" || !leap.immaterial || blink.kind !== "blink" || !blink.immaterial || scuttle.kind !== "scurry" || !scuttle.immaterial || kickback.kind !== "recoil" || !kickback.immaterial) {
  throw new Error("these tests are written for Grakk's Leap, Pyra's Blink, Gochu's Side Scuttle and Tala's Kickback, each with frames");
}

/** Holds Gochu in the middle of a Side Scuttle on the spot: in its frames, going nowhere, leaving no trail. */
function midScuttle(u: ChampionUnit): void {
  u.scurry = { slot: "mobility", vx: 0, vz: 0, time: 1, total: 2, dropped: 99 };
}

/** Holds a champion in the air in the middle of a leap of its own Space (standing over one point), `t` seconds into it. */
function midLeap(u: ChampionUnit, t = 1, duration = 2): void {
  u.leap = { slot: "mobility", x0: u.x, z0: u.z, x1: u.x, z1: u.z, t, duration };
}

describe("immaterial frames (ADR 0047)", () => {
  it("cut a leap's arc: the take-off and the landing can be hit, the middle cannot", () => {
    const s = scene("grakk", "pyra");
    const [g] = s.units;
    place(g!, 0, 0);
    s.press(0, "mobility", 0, 8);
    const seen: { t: number; in: boolean }[] = [];
    for (let i = 0; i < Math.round((leap.duration + 0.2) / TICK_DT); i++) {
      s.run(TICK_DT);
      if (g!.leap) seen.push({ t: g!.leap.t, in: isImmaterial(g!) });
    }
    expect(seen.length).toBeGreaterThan(0);
    for (const f of seen) {
      const expected = f.t >= leap.immaterial!.skipStart - 1e-9 && leap.duration - f.t >= leap.immaterial!.skipEnd - 1e-9;
      expect(f.in, `${f.t.toFixed(3)} s into the leap`).toBe(expected);
    }
    expect(seen.some((f) => f.in)).toBe(true);
    expect(seen[0]!.in, "the take-off").toBe(false);
    // Down again: there to be hit.
    expect(g!.leap).toBeNull();
    expect(isImmaterial(g!)).toBe(false);
  });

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

  it("but not a doom that goes off as it lands", () => {
    const s = scene("wick", "grakk");
    const [w, g] = s.units;
    place(w!, 0, -4);
    place(g!, 0, 0);
    const candle = wick.abilities.secondary!;
    if (candle.kind !== "projectile") throw new Error("Hex Candle is a shot");
    const doom = candle.onHit.status!.find((st) => st.id === "doom")!;
    applyStatus(ctxOf(s.state), g!, { ...doom, duration: 0.1 }, { source: w! });
    // In the last moment of its arc: the landing.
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
    s.run(blink.castTime!);
    expect(p!.cast).toBeNull();
    expect(p!.z).toBeGreaterThan(5);
    expect(isImmaterial(p!), "arrived: there again").toBe(false);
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

  it("cut a dash that only gets away (Gochu's scuttle, Tala's jump back), in its middle", () => {
    for (const [champ, a] of [["gochu", scuttle], ["tally", kickback]] as const) {
      const s = scene(champ, "pyra");
      const [u, foe] = s.units;
      place(u!, 0, 0);
      place(foe!, 10, 10);
      s.press(0, "mobility", 0, 6);
      let framed = false;
      let first: boolean | null = null;
      for (let i = 0; i < 60; i++) {
        s.run(TICK_DT);
        // (Tala's is thrown through the air: a leap.)
        if (u!.scurry || u!.leap) {
          first ??= isImmaterial(u!);
          framed ||= immaterialPhase(u!) === "travel";
        }
      }
      expect(first, `${a.id}: the start of the slide`).toBe(false);
      expect(framed, `${a.id}: frames in its middle`).toBe(true);
    }
  });

  it("give none to a move whose body is the blow (Krom's charge), nor to a leap a jump pad throws", () => {
    const s = scene("cairn", "pyra");
    const [c] = s.units;
    place(c!, 0, 0);
    const ram = cairn.abilities.mobility!;
    if (ram.kind !== "dash") throw new Error("Ram is a charge");
    expect(ram.immaterial).toBeUndefined();
    c!.dash = { slot: "mobility", vx: 0, vz: 10, time: 0.2, total: 0.4, hit: false };
    expect(isImmaterial(c!)).toBe(false);
    c!.dash = null;
    const s2 = scene("grakk", "pyra");
    const [g] = s2.units;
    g!.leap = { slot: "mobility", x0: 0, z0: 0, x1: 0, z1: 0, t: 1, duration: 2, pad: true };
    expect(isImmaterial(g!)).toBe(false);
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
