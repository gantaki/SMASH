// EX abilities (docs/GAME_DESIGN.md §4 "EX abilities"): a version of a button played with the modifier held, for a quarter of the bar.
import { describe, expect, it } from "vitest";
import { cairn, exBaseOf, gochu, grakk, lune, playableChampions, pyra, quill, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, hasStatus, shoveOutcome, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { knock } from "./combat.ts";
import { applyStatus, statusOf } from "./status.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  inputs: [PlayerInput, PlayerInput];
  /** Player `who` presses `slot` at (x, z) on the next tick; `ex`: with the EX modifier held. */
  press(who: 0 | 1, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** `champ` (team 0) against `foe` (team 1), both human and standing still, past the countdown. */
function scene(champ: string, foe = "pyra"): Scene {
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: champ, controller: "human" }, { champion: foe, controller: "human" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    inputs,
    press(who, slot, x, z, ex = false) {
      inputs[who].held = [];
      inputs[who].press = [slot];
      inputs[who].aim = { x, z };
      inputs[who].ex = ex ? [slot] : [];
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
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const fired = (ev: SimEvent[], unit: ChampionUnit) => of(ev, "abilityFire").filter((e) => e.unit === unit.id).map((e) => e.abilityId);
const cost = rules.energy.exCost;

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3]; the line z = 2 up to it is clear, and so is
// the line z = 4.5 from x = -6 to x = 6.
const axe = grakk.abilities.secondary!;
const felling = axe.ex!; // the Hooked Axe

describe("EX abilities: the rule", () => {
  it("plays the EX version with the modifier held: paid when it fires, on the button's own cooldown", () => {
    const s = scene("grakk");
    place(s.a, 3, 2);
    place(s.b, 3, -10);
    s.a.energy = cost + 5;
    s.press(0, "secondary", 6, 2, true);
    const start = s.run(TICK_DT);
    expect(of(start, "castStart")[0]?.abilityId).toBe(felling.id);
    expect(s.a.ex).toContain("secondary");
    // Nothing is paid for a wind-up.
    expect(s.a.energy).toBeGreaterThanOrEqual(cost + 5);
    const ev = s.run(felling.castTime! + TICK_DT);
    expect(fired(ev, s.a)).toEqual([felling.id]);
    expect(s.a.energy).toBeLessThan(cost);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(axe.cooldown - 0.5);

    // The base version next: the slot plays it again (once the moment after a cast is over: rules.afterCast).
    s.run(rules.afterCast.other);
    s.a.cooldowns.secondary = 0;
    s.press(0, "secondary", 6, 2);
    expect(fired(s.run(axe.castTime! + 2 * TICK_DT), s.a)).toEqual([axe.id]);
    expect(s.a.ex).not.toContain("secondary");
  });

  it("an EX that cannot be paid for does not start, and the base version is not played in its place", () => {
    const s = scene("grakk");
    place(s.a, 3, 2);
    place(s.b, 3, -10);
    s.a.energy = cost - 10;
    s.press(0, "secondary", 6, 2, true);
    const ev = s.run(0.6);
    expect(of(ev, "castStart")).toHaveLength(0);
    expect(fired(ev, s.a)).toEqual([]);
    expect(s.a.cooldowns.secondary).toBe(0);
  });

  it("a button without an EX version plays as ever with the modifier held", () => {
    const s = scene("grakk");
    place(s.a, 3, 2);
    place(s.b, 3, -10);
    s.a.energy = rules.energy.max;
    s.press(0, "primary", 6, 2, true);
    expect(fired(s.run(0.4), s.a)).toEqual([grakk.abilities.primary!.id]);
    expect(s.a.ex).toHaveLength(0);
    expect(s.a.energy).toBeGreaterThanOrEqual(rules.energy.max - 1e-9);
  });

  it("the energy a wind-up is about to take cannot be spent on a companion command meanwhile", () => {
    const s = scene("grakk");
    place(s.a, 3, 2);
    place(s.b, 3, -10);
    // Enough for one of the two, not for both.
    s.a.energy = cost + 5;
    s.press(0, "secondary", 6, 2, true);
    s.run(TICK_DT);
    s.press(0, "companion", 6, 2);
    const ev = s.run(felling.castTime! + TICK_DT);
    expect(fired(ev, s.a)).toEqual([felling.id]);
  });
});

describe("the EX abilities", () => {
  it("Grakk, Hooked Axe: the same damage and slow, and the target is dragged back toward him", () => {
    const s = scene("grakk");
    place(s.a, -2, 4.5);
    place(s.b, 4, 4.5);
    s.a.energy = cost;
    s.press(0, "secondary", 4, 4.5, true);
    s.run(1.2);
    const pull = felling.kind === "projectile" ? felling.onHit.knockback! : null;
    expect(pull?.toward).toBe(true);
    // Dragged toward him by the hook's distance, and no further than his reach.
    expect(s.b.x).toBeLessThan(4 - pull!.distance * 0.9);
    expect(s.b.x).toBeGreaterThan(s.a.x);
    expect(s.b.hp).toBeCloseTo(s.b.maxHp - (felling.kind === "projectile" ? felling.onHit.damage : 0));

    // The plain throw moves nobody.
    const o = scene("grakk");
    place(o.a, -2, 4.5);
    place(o.b, 4, 4.5);
    o.press(0, "secondary", 4, 4.5);
    o.run(1.2);
    expect(o.b.x).toBeCloseTo(4);
    expect(o.b.hp).toBeCloseTo(o.b.maxHp - (axe.kind === "projectile" ? axe.onHit.damage : 0));
  });

  it("Gochu, Pepper Ambush: the pinch out of the EX veil blinds; out of the plain veil it is the heavy pinch", () => {
    const veil = gochu.abilities.q!;
    const ambush = veil.ex!.kind === "veil" ? veil.ex!.ambush! : null;
    expect(ambush?.status?.some((x) => x.id === "blind")).toBe(true);
    const s = scene("gochu");
    place(s.a, 4.3, 2);
    place(s.b, 6, 2);
    s.a.energy = cost;
    s.press(0, "q", 6, 2, true);
    s.run(2 * TICK_DT);
    expect(hasStatus(s.a, "veil")).toBe(true);
    s.press(0, "primary", 6, 2);
    const ev = s.run(1);
    expect(of(ev, "meleeHit")[0]).toMatchObject({ target: s.b.id, empowered: true });
    expect(hasStatus(s.b, "blind")).toBe(true);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(s.b.hp).toBeCloseTo(s.b.maxHp - ambush!.damage);

    const o = scene("gochu");
    place(o.a, 4.3, 2);
    place(o.b, 6, 2);
    o.press(0, "q", 6, 2);
    o.run(2 * TICK_DT);
    o.press(0, "primary", 6, 2);
    o.run(1);
    expect(hasStatus(o.b, "blind")).toBe(false);
    const claw = gochu.abilities.primary!;
    expect(o.b.hp).toBeCloseTo(o.b.maxHp - (claw.kind === "cone" ? claw.empoweredOnHit!.damage : 0));
  });

  it("Pyra, Flash Fire: the Blink has a short wind-up, and its EX arrives in a blast that throws away from her", () => {
    const blink = pyra.abilities.mobility!;
    const s = scene("pyra");
    place(s.a, 0, 2);
    place(s.b, 6, 2);
    s.a.energy = cost;
    s.press(0, "mobility", 4.6, 2, true);
    // A beat to aim: she is still where she was.
    s.run(blink.castTime! - TICK_DT);
    expect(s.a.cast?.slot).toBe("mobility");
    expect(s.a.x).toBeCloseTo(0);
    const ev = s.run(1);
    expect(of(ev, "blink")).toHaveLength(1);
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(1);
    const arrival = blink.ex!.kind === "blink" ? blink.ex!.arrival! : null;
    expect(s.b.hp).toBeCloseTo(s.b.maxHp - arrival!.onHit.damage - rules.slam.damage);

    // The plain Blink hurts nobody.
    const o = scene("pyra");
    place(o.a, 0, 2);
    place(o.b, 6, 2);
    o.press(0, "mobility", 4.6, 2);
    const plain = o.run(1);
    expect(of(plain, "blink")).toHaveLength(1);
    expect(of(plain, "damage")).toHaveLength(0);
    expect(o.b.x).toBeCloseTo(6);
  });

  it("Krom, Landslide: half as far again, and a stun during the wind-up does not stop it", () => {
    const ram = cairn.abilities.mobility!;
    const far = ram.ex!;
    const s = scene("cairn");
    place(s.a, -6, 4.5);
    place(s.b, 0, -10);
    s.a.energy = cost;
    // Space held all along: the full charge.
    s.press(0, "mobility", 6, 4.5, true);
    s.inputs[0].held = ["mobility"];
    s.run(far.castTime! / 2);
    expect(s.a.cast?.slot).toBe("mobility");
    expect(applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 1 })).toBe(false);
    s.run(1.5);
    expect(s.a.x).toBeCloseTo(-6 + (far.kind === "dash" ? far.maxRange : 0), 1);

    // The plain Ram is stopped by it, and reaches six meters when it is not.
    const o = scene("cairn");
    place(o.a, -6, 4.5);
    place(o.b, 0, -10);
    o.press(0, "mobility", 6, 4.5);
    o.inputs[0].held = ["mobility"];
    o.run(ram.castTime! / 2);
    expect(applyStatus(ctxOf(o.state), o.a, { id: "stun", duration: 1 })).toBe(true);
    o.run(1);
    expect(o.a.x).toBeCloseTo(-6);
  });

  it("Krom, Landslide: from where the Ram falls short it catches the enemy and carries them into the wall", () => {
    // Two meters past what the Ram reaches, and she stands 1.4 m in front of the wall at x = 8.
    const ram = cairn.abilities.mobility!;
    const from = 6 - ((ram.kind === "dash" ? ram.maxRange : 0) + 2);
    expect(ram.ex!.kind === "dash" && ram.ex!.maxRange).toBeGreaterThan(6 - from);
    const s = scene("cairn");
    place(s.a, from, 2);
    place(s.b, 6, 2);
    s.a.energy = cost;
    s.press(0, "mobility", 7, 2, true);
    s.inputs[0].held = ["mobility"];
    const ev = s.run(2);
    expect(of(ev, "dashHit")).toHaveLength(1);
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(1);

    const o = scene("cairn");
    place(o.a, from, 2);
    place(o.b, 6, 2);
    o.press(0, "mobility", 7, 2);
    o.inputs[0].held = ["mobility"];
    const plain = o.run(2);
    expect(of(plain, "dashHit")).toHaveLength(0);
    expect(of(plain, "slam")).toHaveLength(0);
  });

  it("Lune, Undertow: leaves three stacks of light before it lands, so its nudge is a strong throw at the same damage", () => {
    const ex = lune.abilities.secondary!.ex!;
    if (ex.kind !== "projectile") throw new Error("expected a projectile");
    const per = rules.displacement.lightPerStack;
    const thrown = (stacks: number) => {
      const s = scene("lune", "grakk");
      place(s.a, -4, 2);
      place(s.b, 3, 2);
      if (stacks) applyStatus(ctxOf(s.state), s.b, { id: "light", duration: 2, amount: stacks }, { source: s.a });
      s.a.energy = cost;
      s.press(0, "secondary", 3, 2, true);
      s.run(1.2);
      return s;
    };
    const plain = thrown(0);
    expect(plain.b.hp).toBe(plain.b.maxHp - ex.onHit.damage);
    expect(statusOf(plain.b, "light")?.amount).toBe(3);
    expect(plain.b.x - 3).toBeCloseTo(ex.onHit.knockback!.distance + 3 * per, 1);
    expect(ex.onHit.knockback!.distance + 3 * per).toBeGreaterThanOrEqual(rules.impact.minShove);
    // On light already there, three on top, up to five.
    const lit = thrown(3);
    expect(statusOf(lit.b, "light")?.amount).toBe(5);
    expect(lit.b.x - 3).toBeCloseTo(ex.onHit.knockback!.distance + 5 * per, 1);
  });

  it("Lune, Undertow: an enemy a step from a wall is slammed into it, unlit", () => {
    // The concrete wall at x = 8; along z = 2, clear of the crate on the middle line.
    const s = scene("lune", "grakk");
    place(s.a, 0, 2);
    place(s.b, 5.75, 2);
    s.a.energy = cost;
    s.press(0, "secondary", 5.75, 2, true);
    const ev = s.run(1);
    expect(of(ev, "slam").some((e) => e.unit === s.b.id)).toBe(true);
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("Lune, Undertow: a wider wave than Ebb, landing where the Ebb misses", () => {
    const ebb = lune.abilities.secondary!;
    if (ebb.kind !== "projectile" || ebb.ex?.kind !== "projectile") throw new Error("expected projectiles");
    expect(ebb.ex.radius).toBeGreaterThan(ebb.radius);
    expect(ebb.ex.visual.size).toBeGreaterThan(ebb.visual.size);
    // Off the line by more than the Ebb reaches and less than the Undertow does.
    const off = (ebb.radius + ebb.ex.radius) / 2 + 0.7;
    const landed = (ex: boolean) => {
      const s = scene("lune", "grakk");
      // Along x = -6, clear of the crate at (-4, 0).
      place(s.a, -6, -2);
      place(s.b, -6 + off, 6);
      s.a.energy = cost;
      s.press(0, "secondary", -6, 10, ex);
      s.run(1.2);
      return s.b.hp < s.b.maxHp;
    };
    expect(landed(false)).toBe(false);
    expect(landed(true)).toBe(true);
  });

  it("Hystrix, Barbed Bristle: a shot into his back is answered with one Long Quill that reaches the shooter", () => {
    const stance = quill.abilities.q!;
    const answer = stance.ex!.kind === "bristle" ? stance.ex!.retaliate : null;
    expect(answer?.fan).toBeUndefined();
    const s = scene("quill", "pyra");
    place(s.a, -6, 2);
    // Further off than a short quill flies.
    place(s.b, -6, 11);
    s.a.energy = cost;
    // His back goes to the cursor: toward her.
    s.press(0, "q", -6, 11, true);
    s.run(stance.castTime! + 3 * TICK_DT);
    expect(hasStatus(s.a, "bristle")).toBe(true);
    s.press(1, "primary", -6, 2);
    const ev = s.run(1.2);
    expect(of(ev, "retaliate")).toHaveLength(1);
    expect(of(ev, "projectileSpawn").filter((e) => e.owner === s.a.id)).toHaveLength(1);
    expect(of(ev, "damage").some((e) => e.target === s.b.id && e.amount === answer!.projectile.onHit.damage)).toBe(true);
    // A nail, not a shove: with nothing behind her she stays where she stood.
    expect(s.b.z).toBeCloseTo(11, 1);
  });
});

describe("a tug (knockback.toward)", () => {
  it("tugs the orb and a crate back toward him, as it does a champion (Hooked Axe)", () => {
    const s = scene("grakk", "lune");
    place(s.a, 0, 2);
    place(s.b, 0, -10);
    const orb = s.state.orb;
    Object.assign(orb, { alive: true, hp: 40, x: 5, z: 2, vx: 0, vz: 0 });
    s.a.energy = cost;
    s.press(0, "secondary", 5, 2, true);
    s.run(1.2);
    expect(orb.alive).toBe(true);
    expect(orb.x).toBeLessThan(5);

    // The crate at (4, 0): the plain Axe Throw sends it on, the Hooked Axe brings it back.
    const pulled = scene("grakk", "lune");
    place(pulled.a, 0, 0);
    place(pulled.b, 0, -10);
    pulled.a.energy = cost;
    pulled.press(0, "secondary", 4, 0, true);
    pulled.run(1.2);
    const crate = (st: MatchState) => st.obstacles.find((o) => o.kind === "crate" && Math.abs(o.homeX - 4) < 1e-6 && Math.abs(o.homeZ) < 1e-6)!;
    expect(crate(pulled.state).x).toBeLessThan(4);
    const pushed = scene("grakk", "lune");
    place(pushed.a, 0, 0);
    place(pushed.b, 0, -10);
    pushed.press(0, "secondary", 4, 0);
    pushed.run(1.2);
    expect(crate(pushed.state).x).toBeGreaterThan(4);
  });

  it("ends against its source whatever light and the floor make of the distance", () => {
    const s = scene("lune", "grakk");
    place(s.a, 0, 2);
    place(s.b, 5, 2);
    // A shove of thirty meters with a meter to travel: a meter.
    knock(ctxOf(s.state), s.b, -1, 0, 30, 0.2, s.a, 0, 0, false, 1);
    s.run(0.4);
    expect(s.b.x).toBeCloseTo(4);
    expect(shoveOutcome(s.state, s.b, -1, 0, 30, false, 1).x).toBeCloseTo(3);
  });
});

describe("bots and EX abilities", () => {
  it("a bot's Blink goes where it was aimed when pressed: the wind-up does not turn it onto the enemy", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "pyra", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    for (let t = 0; t < (rules.countdown + 0.1) / TICK_DT; t++) step(state, [null, emptyInput()]);
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, 0, 2);
    place(foe, 4, 2);
    // Half way through the wind-up of a blink away from the enemy.
    bot.aim = { x: -6, z: 2 };
    bot.cast = { slot: "mobility", time: 0.1, total: 0.2 };
    const input = botInput({ state, events: [], rng: createRng(1), dt: TICK_DT }, bot);
    expect(input.aim).toEqual({ x: -6, z: 2 });
    expect(input.press).toEqual([]);
  });


  // One test a champion: each plays whole bot matches until its EX shows (up to 3 s alone for the slowest, several
  // times that on a loaded CI runner), so the roster growing never adds up past one test's time limit.
  it.each(playableChampions.map((c) => c.id))("%s's bot plays its EX version", (id) => {
    let seen = false;
    for (let seed = 1; seed <= 6 && !seen; seed++) {
      // Senba needs incoming shots while she has energy for Return to Sender. Include a volley attacker.
      for (const foe of ["pyra", "cairn", "quill"]) {
        const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: id, controller: "bot" }, { champion: foe, controller: "bot" }] });
        const me = championOfTeam(state, 0);
        for (let t = 0; t < 90 / TICK_DT && state.phase !== "matchEnd" && !seen; t++) {
          seen = step(state, [null, null]).some((e) => e.t === "abilityFire" && e.unit === me.id && !!exBaseOf(e.abilityId));
        }
        if (seen) break;
      }
    }
    expect(seen, id).toBe(true);
  }, 30_000);
});
