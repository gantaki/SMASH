import { describe, expect, it } from "vitest";
import { rules, type AbilitySlot } from "@smash/content";
import {
  TICK_DT, championOfSlot, companionOf, createMatch, emptyInput, hasStatus, liesAsCover, secondPressOf, setStatus, statusStrength, statusTime, step,
  type SimEvent,
} from "./index.ts";

function duel(opponent = "pyra") {
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [
    { champion: "nagi", controller: "human" }, { champion: opponent, controller: "human" },
  ] });
  const a = championOfSlot(state, 0), b = championOfSlot(state, 1);
  const inputs = [emptyInput(), emptyInput()];
  function press(slot: AbilitySlot, point: { x: number; z: number } = b, ex = false, player = 0) {
    const input = inputs[player]!;
    input.aim = { x: point.x, z: point.z };
    input.press = [slot];
    input.ex = ex ? [slot] : [];
  }
  function run(seconds: number) {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      events.push(...step(state, inputs));
      for (const input of inputs) {
        input.press = [];
        input.ex = [];
      }
    }
    return events;
  }
  run(rules.countdown + 0.1);
  a.x = -4;
  b.x = 1;
  a.z = b.z = 4.5;
  a.energy = rules.energy.max;
  return { state, a, b, press, run, input: inputs[0]!, opponentInput: inputs[1]!, shuttle: companionOf(state, a)! };
}

type Duel = ReturnType<typeof duel>;
function pin({ a, state }: Duel, x: number, z = 4.5) {
  const p = { x, z, left: 4, id: state.nextId++ };
  a.sewing!.pins.push(p);
  return p;
}

describe("Needlework", () => {
  it("pins two metres behind a hit and discards the oldest of five", () => {
    const { a, b, press, run } = duel();
    press("primary");
    run(0.7);
    expect(b.maxHp - b.hp).toBe(9);
    const first = a.sewing!.pins[0]!;
    expect(first.x).toBeCloseTo(b.x + 2);
    for (let i = 0; i < 4; i++) { press("primary"); run(0.7); }
    expect(a.sewing!.pins).toHaveLength(4);
    expect(a.sewing!.pins).not.toContain(first);
    run(4.1);
    expect(a.sewing!.pins).toEqual([]);
  });

  it("a miss plants at range, nudging an earlier needle only once", () => {
    const d = duel();
    d.b.z += 4;
    const p = pin(d, 0);
    d.press("primary", { x: 6, z: 4.5 });
    d.run(0.8);
    expect(p.x).toBeCloseTo(2);
    expect(d.a.sewing!.pins).toHaveLength(2);
    expect(d.a.sewing!.pins[1]!.x).toBeGreaterThanOrEqual(6);
  });

  it("regular recall needs a pin, one hit does not weaken", () => {
    const d = duel();
    d.press("secondary");
    d.run(0.7);
    expect(d.a.cooldowns.secondary).toBe(0);
    expect(d.a.buffer).toHaveLength(0);
    pin(d, 3);
    d.press("secondary", d.a);
    d.run(0.5);
    expect(d.b.hp).toBe(d.b.maxHp);
    d.run(0.25);
    expect(d.b.maxHp - d.b.hp).toBe(7);
    expect(hasStatus(d.b, "weaken")).toBe(false);
    expect(d.a.sewing!.pins).toHaveLength(0);
  });

  it("does not charge the cooldown when the last needle expires during the wind-up", () => {
    const d = duel();
    pin(d, 3).left = 0.1;
    d.press("secondary");
    d.run(0.5);
    expect(d.a.cooldowns.secondary).toBe(0);
    expect(d.a.sewing!.recalls).toBeUndefined();
  });

  it("launches in planting order, withholds weak until the second distinct needle lands", () => {
    const d = duel();
    for (let i = 0; i < 3; i++) pin(d, -3);
    d.press("secondary", d.b);
    d.run(0.55);
    const flights = d.a.sewing!.recalls![0]!.flights;
    expect(flights[0]!.age).toBeCloseTo(0); // 0.3 s cast + 0.25 s lift
    expect(flights[0]!.age - flights[1]!.age).toBeCloseTo(0.1);
    expect(d.b.hp).toBe(d.b.maxHp);
    d.run(0.18);
    expect(d.b.maxHp - d.b.hp).toBe(7);
    expect(hasStatus(d.b, "weaken")).toBe(false);
    d.run(0.1);
    expect(d.b.maxHp - d.b.hp).toBe(14);
    expect(hasStatus(d.b, "weaken")).toBe(true);
    const left = statusTime(d.b, "weaken");
    d.run(0.3);
    expect(d.b.maxHp - d.b.hp).toBe(21);
    expect(left - statusTime(d.b, "weaken")).toBeCloseTo(0.3);
  });

  it("gives a target halfway along an eight-metre flight more than 0.6 s to dodge", () => {
    const d = duel();
    pin(d, -3);
    d.press("secondary", { x: 5, z: 4.5 });
    d.run(0.6);
    expect(d.b.hp).toBe(d.b.maxHp);
    d.run(0.05);
    expect(d.b.maxHp - d.b.hp).toBe(7);
  });

  it("clips each flight from its own origin and only hits bodies as it passes through", () => {
    const d = duel();
    pin(d, -10);
    pin(d, -6);
    d.press("secondary", { x: 6, z: 4.5 });
    d.run(0.5);
    const flights = d.a.sewing!.recalls![0]!.flights;
    expect(flights.map(f => f.to.x)).toEqual([-2, 2]);
    d.run(0.2);
    expect(d.b.hp).toBe(d.b.maxHp);
    d.run(0.3);
    expect(d.b.maxHp - d.b.hp).toBe(7);
    expect(hasStatus(d.b, "weaken")).toBe(false);
  });

  for (const n of [0, 4]) it("Cross Stitch adds two temporary pins to " + n, () => {
    const d = duel();
    for (let i = 0; i < n; i++) pin(d, 3, i);
    d.press("secondary", d.b, true);
    d.run(0.55);
    expect(d.a.sewing!.recalls![0]!.flights[0]!.age).toBeCloseTo(0);
    d.run(0.95);
    expect(d.b.maxHp - d.b.hp).toBe(7 * (n + 2));
    expect(statusStrength(d.b, "weaken")).toBeCloseTo(0.35);
    expect(d.a.sewing!.pins).toHaveLength(0);
  });
});

describe("Threads", () => {
  it("a plain blink plants both ends and never trips an enemy in between", () => {
    const d = duel();
    d.press("mobility", { x: 12, z: 4.5 });
    d.run(0.4);
    expect(d.a.x).toBeCloseTo(3);
    expect(d.a.sewing!.pins.map(p => p.x).sort((a, b) => a - b)).toEqual([-4, 3]);
    expect(d.a.sewing!.trip).toBeUndefined();
    expect(d.b.hp).toBe(d.b.maxHp);
  });

  it("cannot extend a blink beyond seven metres even by aiming directly at a pin", () => {
    const d = duel();
    const far = pin(d, 3.8);
    d.press("mobility", far);
    d.run(0.4);
    expect(d.a.x).toBeCloseTo(3);
    expect(d.a.sewing!.trip).toBeUndefined();
    expect(d.a.sewing!.pins).toHaveLength(3);
    expect(d.b.hp).toBe(d.b.maxHp);
  });

  it("keeps the targeted pin at capacity and trips only once", () => {
    const d = duel();
    const p = pin(d, 3);
    for (const x of [-2, -1, 0]) pin(d, x, 8);
    d.press("mobility", p);
    d.run(0.4);
    expect(d.a.x).toBeCloseTo(3);
    expect(d.a.sewing!.pins).toHaveLength(4);
    expect(d.a.sewing!.pins).toContain(p);
    expect(d.a.sewing!.pins.some(pin => pin.x === -4)).toBe(true);
    expect(d.b.maxHp - d.b.hp).toBe(6);
    expect(statusStrength(d.b, "slow")).toBeCloseTo(0.5);
    expect(d.a.sewing!.trip).toBeUndefined();
  });

  it("follows both live pins up to eight metres and breaks when stretched farther", () => {
    const d = duel();
    d.b.z = 9;
    const dest = pin(d, 2);
    d.press("mobility", dest);
    d.run(0.4);
    dest.x = 4;
    d.run(TICK_DT);
    expect(d.a.sewing!.trip).toBeDefined();
    dest.x += 0.1;
    d.run(TICK_DT);
    expect(d.a.sewing!.trip).toBeUndefined();
  });

  it("recalling the pins removes the trip thread", () => {
    const d = duel();
    d.b.z = 9;
    d.press("mobility", pin(d, 2));
    d.run(0.4);
    expect(d.a.sewing!.trip).toBeDefined();
    d.press("secondary", d.b);
    d.run(0.4);
    expect(d.a.sewing!.trip).toBeUndefined();
  });

  it("a missed counter gives no haste", () => {
    const d = duel();
    d.press("q");
    d.run(0.2);
    expect(hasStatus(d.a, "counter")).toBe(true);
    expect(hasStatus(d.a, "haste")).toBe(false);
    d.run(0.8);
    expect(hasStatus(d.a, "counter")).toBe(false);
    expect(hasStatus(d.a, "haste")).toBe(false);
    expect(d.a.sewing!.knot).toBeUndefined();
  });

  it("a successful counter lets Zari outrun a pursuing Grakk and snap the knot without blinking", () => {
    const d = duel("grakk");
    d.a.x = 7;
    d.b.x = 8.5;
    d.press("q");
    d.press("primary", d.a, false, 1);
    d.run(0.35);
    expect(d.a.hp).toBe(d.a.maxHp);
    expect(statusStrength(d.a, "haste")).toBeCloseTo(0.4);
    expect(statusTime(d.a, "haste")).toBeCloseTo(0.95, 1);
    expect(d.a.sewing!.knot?.target).toBe(d.b.id);
    expect(d.b.hp).toBe(d.b.maxHp);
    d.input.move.x = d.opponentInput.move.x = -1;
    d.run(0.85);
    expect(d.a.sewing!.knot).toBeUndefined();
    expect(hasStatus(d.b, "silence")).toBe(true);
    expect(d.b.maxHp - d.b.hp).toBe(8);
    expect(d.a.sewing!.pins).toHaveLength(1);
    expect(d.a.cooldowns.mobility).toBe(0);
    d.run(0.2);
    expect(hasStatus(d.a, "haste")).toBe(false);
  });

  for (const snap of [false, true]) it("a counter ties the attacker until expiry or a blink away, snap=" + snap, () => {
    const d = duel();
    d.press("q");
    d.press("primary", d.a, false, 1);
    d.run(0.7);
    expect(d.a.hp).toBe(d.a.maxHp);
    expect(d.a.sewing!.knot?.target).toBe(d.b.id);
    if (snap) d.press("mobility", { x: -8, z: 4.5 });
    d.run(snap ? 0.4 : 2.2);
    expect(d.a.sewing!.knot).toBeUndefined();
    expect(hasStatus(d.b, "silence")).toBe(snap);
    expect(d.b.maxHp - d.b.hp).toBe(snap ? 8 : 0);
    expect(d.a.sewing!.pins).toHaveLength(snap ? 3 : 0);
    if (snap) expect(d.a.sewing!.pins.some(p => p.x === d.b.x && p.z === d.b.z)).toBe(true);
  });

  it("bends around two needles, moves with the caster, and resolves only once on second press", () => {
    const d = duel();
    const pins = [pin(d, 2), pin(d, 0), pin(d, -1)];
    d.press("e", { x: 4, z: 4.5 });
    d.run(0.4);
    expect(secondPressOf(d.a)?.slot).toBe("e");
    expect(d.a.sewing!.seam?.bends).toEqual(pins.slice(0, 2).map(p => p.id));
    d.a.z += 3;
    d.press("e");
    d.run(0.1);
    expect(d.b.maxHp - d.b.hp).toBe(8);
    expect(statusTime(d.b, "silence")).toBeCloseTo(0.6, 1);
    expect(secondPressOf(d.a)).toBeNull();
    d.run(2);
    expect(d.b.maxHp - d.b.hp).toBe(8);
  });

  it("keeps weaken on an unstoppable enemy", () => {
    const d = duel();
    setStatus(d.b, "weaken", { time: 3, amount: 0.35 });
    setStatus(d.b, "unstoppable", { time: 3 });
    d.press("e", { x: 5, z: 4.5 });
    d.run(1.9);
    expect(hasStatus(d.b, "weaken")).toBe(true);
    expect(hasStatus(d.b, "silence")).toBe(false);
    expect(d.b.x).toBeCloseTo(1);
  });

  it("on timeout spends weaken to pull toward the anchor and silence for longer", () => {
    const d = duel();
    d.press("secondary", d.b, true);
    d.run(0.8);
    d.press("e", { x: 5, z: 4.5 });
    d.run(1.8);
    expect(statusTime(d.b, "silence")).toBeGreaterThan(1);
    expect(hasStatus(d.b, "weaken")).toBe(false);
    d.run(0.4);
    expect(d.b.x).toBeCloseTo(4, 1);
  });
});

describe("Shuttle", () => {
  function setup() {
    const d = duel();
    d.press("companion", { x: -1.5, z: 4.5 });
    d.run(0.6);
    expect(liesAsCover(d.shuttle)).toBe(true);
    return d;
  }

  it("splits a shot, returns real pins and does not trigger another weaken", () => {
    const d = setup();
    d.press("primary");
    d.run(0.7);
    expect(d.a.sewing!.pins).toHaveLength(2);
    const hp = d.b.hp;
    d.press("secondary", d.b, true);
    d.run(1.05);
    expect(d.a.sewing!.recalls?.[0]?.flights.filter(f => f.returning)).toHaveLength(2);
    const left = statusTime(d.b, "weaken");
    d.run(0.8);
    expect(left - statusTime(d.b, "weaken")).toBeCloseTo(0.8, 1);
    expect(hp - d.b.hp).toBe(4 * 7 + 2 * 4);
    expect(d.a.sewing!.pins).toHaveLength(2);
  });

  it("retraces only the clipped path, replanting at the original pin", () => {
    const d = setup();
    pin(d, -10);
    d.press("secondary", { x: 6, z: 4.5 });
    d.run(1);
    expect(d.a.sewing!.recalls![0]!.flights[0]).toMatchObject({ returning: true, from: { x: -2 }, to: { x: -10 } });
    d.run(0.7);
    expect(d.b.hp).toBe(d.b.maxHp);
    expect(d.a.sewing!.pins).toMatchObject([{ x: -10, z: 4.5 }]);
  });

  it("losing cover stops a pending return", () => {
    const d = setup();
    pin(d, 2);
    d.press("secondary");
    d.run(0.95);
    d.shuttle.dead = true;
    d.run(0.55);
    expect(d.a.sewing!.pins).toHaveLength(0);
    expect(d.b.maxHp - d.b.hp).toBe(7);
  });

  it("anchors the thread at the legal landing when cover displaces a blink to a pin", () => {
    const d = setup();
    const p = pin(d, d.shuttle.x - 0.8);
    d.press("mobility", p);
    d.run(0.4);
    expect(d.a.x).toBeCloseTo(d.shuttle.x - d.shuttle.radius - d.a.radius);
    expect(d.a.sewing!.trip?.to).toBe(p.id);
    expect(p.x).toBeCloseTo(d.a.x);
    expect(p.z).toBeCloseTo(d.a.z);
  });

  it("serves as an extra bend and a blink destination", () => {
    const d = setup();
    pin(d, 3);
    pin(d, 0);
    d.press("e", { x: 5, z: 4.5 });
    d.run(0.5);
    expect(d.a.sewing!.seam?.bends).toHaveLength(3);
    d.press("mobility", d.shuttle);
    d.run(0.4);
    expect(d.a.x).toBeCloseTo(d.shuttle.x - d.shuttle.radius - d.a.radius);
    expect(liesAsCover(d.shuttle)).toBe(true);
    expect(d.a.sewing!.trip).toBeUndefined();
    expect(d.a.sewing!.pins.some(p => p.x === d.a.x && p.z === d.a.z)).toBe(true);
  });

  it("does not extend the blink for a distant Shuttle", () => {
    const d = duel();
    d.b.z = 8;
    d.press("companion", { x: 5, z: 4.5 });
    d.run(0.7);
    expect(liesAsCover(d.shuttle)).toBe(true);
    d.press("mobility", d.shuttle);
    d.run(0.4);
    expect(d.a.x).toBeCloseTo(3);
    expect(d.a.sewing!.pins).toHaveLength(2);
    expect(d.a.sewing!.trip).toBeUndefined();
  });
});

describe("Embroidery", () => {
  it("samples the cursor through the wind-up, closes the last edge, then leaves four usable pins", () => {
    const d = duel();
    const points = [{ x: 1, z: 2 }, { x: 4, z: 2 }, { x: 4, z: 7 }, { x: 1, z: 7 }];
    d.press("ultimate", points[0]);
    for (const p of points) { d.input.aim = p; d.run(0.4); }
    d.run(0.15);
    expect(d.a.sewing!.pattern?.points).toEqual(points);
    expect(d.b.hp).toBe(d.b.maxHp);
    d.run(0.5);
    expect(d.b.maxHp - d.b.hp).toBe(24);
    expect(d.a.sewing!.pins).toMatchObject(points);
  });

  it("cancelling an unfinished drawing leaves no damage, pins or energy charge", () => {
    const d = duel();
    d.press("ultimate");
    d.run(0.9);
    expect(d.a.sewing!.draw).toHaveLength(2);
    d.input.cancel = true;
    d.run(TICK_DT);
    d.input.cancel = false;
    d.run(2);
    expect(d.a.sewing).toEqual({ pins: [] });
    expect(d.a.energy).toBe(rules.energy.max);
    expect(d.b.hp).toBe(d.b.maxHp);
  });

  it("caps overlapping lines at two hits", () => {
    const d = duel();
    d.press("ultimate");
    d.run(2.3);
    expect(d.b.maxHp - d.b.hp).toBe(48);
  });
});
