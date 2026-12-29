// The control skills on E (ADR 0021) and the companion links that came with them: one scripted scenario each.
import { describe, expect, it } from "vitest";
import { cairn, gochu, grakk, pyra, quill, standard, tally, wisp, type AbilitySlot } from "@smash/content";
import { TICK_DT, createRng, offGround, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, immaterialPhase, setStatus, shoveOutcome, statusOf, statusTime, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { rules } from "@smash/content";
import { applyOnHit, hurt } from "./combat.ts";
import { spawnZone } from "./projectiles.ts";
import { applyStatus } from "./status.ts";
import { startRound } from "./state.ts";
import { eyespots, lend } from "./testKinds.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  inputs: [PlayerInput, PlayerInput];
  run(seconds: number): SimEvent[];
  press(who: 0 | 1, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
}

/** Two human-controlled champions, the countdown skipped, the companions away unless asked for. */
function scene(a: string, b: string, companions = false): Scene {
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: a, controller: "human" }, { champion: b, controller: "human" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const s: Scene = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    inputs,
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        inputs[0].press = [];
        inputs[1].press = [];
        inputs[0].ex = [];
        inputs[1].ex = [];
      }
      return out;
    },
    press(who, slot, x, z, ex = false) {
      inputs[who].press = [slot];
      inputs[who].ex = ex ? [slot] : [];
      inputs[who].aim = { x, z };
    },
  };
  s.run(rules.countdown + TICK_DT);
  if (!companions) {
    for (const u of state.units) {
      if (u.kind === "companion") {
        u.dead = true;
        u.respawn = 1e9;
      }
    }
  }
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

// An open lane at x = -10 on the classic arena, clear of crates and walls from z = -6 to z = 10.

describe("Pyra's Firewall", () => {
  const wall = pyra.abilities.e!;
  if (wall.kind !== "firewall") throw new Error("expected a firewall");

  it("burns and slows an enemy standing in it", () => {
    const s = scene("pyra", "grakk");
    // Within the wall's reach of the enemy.
    place(s.a, -10, 3 + wall.maxRange - 0.5);
    place(s.b, -10, 3);
    s.press(0, "e", -10, 3);
    s.run(wall.castTime! + 0.6);
    expect(s.state.firewalls).toHaveLength(1);
    expect(hasStatus(s.b, "burn")).toBe(true);
    expect(hasStatus(s.b, "slow")).toBe(true);
    // It burns down.
    s.run(wall.duration);
    expect(s.state.firewalls).toHaveLength(0);
  });

  it.each([
    ["primary", 10, undefined, 2],
    ["secondary", 18, 4, 6],
  ] as const)("Firewall changes the burn but keeps the direct damage on %s", (slot, damage, plain, kindled) => {
    for (const throughWall of [false, true]) {
      const s = scene("pyra", "grakk");
      place(s.a, -10, 8);
      place(s.b, -10, -1);
      if (throughWall) {
        s.press(0, "e", -10, 3);
        s.run(wall.castTime! + 2 * TICK_DT);
      }
      s.press(0, slot, -10, -1);
      const hits = of(s.run(1.3), "damage").filter((e) => e.target === s.b.id && !e.dot);
      expect(hits.map((e) => e.amount)).toEqual([damage]);
      expect(statusOf(s.b, "burn")?.amount).toBe(throughWall ? kindled : plain);
    }
  });

  it("kindles her Fireball: a wider hitbox, and a harder burn", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -10, 8);
    place(s.b, -10, -3);
    s.press(0, "e", -10, 3);
    s.run(wall.castTime! + 2 * TICK_DT);
    s.press(0, "secondary", -10, -3);
    const ev = s.run(2);
    expect(of(ev, "kindle").length).toBeGreaterThanOrEqual(1);
    const ball = pyra.abilities.secondary!;
    if (ball.kind !== "projectile") throw new Error("expected a projectile");
    expect(statusOf(s.b, "burn")?.amount).toBe(ball.kindled!.onHit.status![0]!.amount);
  });

  it("kindles only a shot that crosses it: standing on it and shooting away does nothing", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -10, 3);
    place(s.b, -10, 9);
    // The wall goes up under her, across her aim at -z; she then shoots the other way.
    s.press(0, "e", -10, -1);
    s.run(wall.castTime! + 2 * TICK_DT);
    place(s.a, -10, s.state.firewalls[0]!.z);
    s.press(0, "primary", -10, 9);
    const ev = s.run(1.4);
    expect(of(ev, "kindle")).toHaveLength(0);
    expect(hasStatus(s.b, "burn")).toBe(false);
  });

  it("burns on its own clock beside a zone the enemy stands in", () => {
    const s = scene("pyra", "gochu");
    place(s.a, -10, 3 + wall.maxRange - 0.5);
    place(s.b, -10, 3);
    s.press(0, "e", -10, 3);
    s.run(wall.castTime! + 2 * TICK_DT);
    // A zone of no damage under the enemy (a spill of brine would be one): the firewall's slow still lands.
    s.state.zones.push({ id: 999, owner: s.a.id, team: s.a.team, x: -10, z: 3, radius: 2, time: 3, duration: 3, tickInterval: 0.5, onTick: { damage: 0 }, color: "#ffffff", abilityId: "test", sink: null, inside: [], sunk: [] });
    s.run(0.6);
    expect(hasStatus(s.b, "slow")).toBe(true);
  });

  it("kindles her Fire Bolt: a small burn on top", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -10, 8);
    place(s.b, -10, -3);
    s.press(0, "e", -10, 3);
    s.run(wall.castTime! + 2 * TICK_DT);
    s.press(0, "primary", -10, -3);
    s.run(1.4);
    expect(hasStatus(s.b, "burn")).toBe(true);
    // Without the wall the bolt does not burn.
    const o = scene("pyra", "grakk");
    place(o.a, -10, 8);
    place(o.b, -10, -3);
    o.press(0, "primary", -10, -3);
    o.run(1.4);
    expect(hasStatus(o.b, "burn")).toBe(false);
  });

  it("charges the Wisp that touches it: it shoots faster and harder for the rest of its time out", () => {
    const s = scene("pyra", "grakk", true);
    const pet = companionOf(s.state, s.a)!;
    place(s.a, -10, 8);
    place(s.b, -10, -6);
    s.a.energy = rules.energy.max;
    // The Wisp sent through the stripe.
    s.press(0, "e", -10, 3);
    s.run(wall.castTime! + 2 * TICK_DT);
    s.press(0, "companion", -10, 0);
    const ev = s.run(1.5);
    expect(of(ev, "companionCharged")).toHaveLength(1);
    expect(pet.charged).toBe(true);
    const shots = s.run(3);
    const fired = of(shots, "projectileSpawn").filter((e) => e.owner === pet.id).length;
    // A spark every 0.7 s instead of 0.8: at least four in three seconds.
    expect(fired).toBeGreaterThanOrEqual(Math.floor(3 / wisp.charged!.interval));
  });
});

describe("Krom's Fault Line", () => {
  const line = cairn.abilities.secondary!;
  if (line.kind !== "faultLine") throw new Error("expected a fault line");
  // Open ground at x = -4 from z = 13 down to z = 3.

  it("leaves the ground only after takeoff, and nothing reaches him from there until he lands", () => {
    const s = scene("cairn", "pyra");
    const ctx = { state: s.state, events: [], rng: createRng(1), dt: TICK_DT };
    place(s.a, -4, 13);
    place(s.b, -4, 9);
    s.press(0, "secondary", -4, 3);
    s.run(0.1);
    expect(offGround(s.a)).toBe(false);
    expect(hurt(ctx, s.a, 4, s.b, { ground: true })).toBe(true);
    s.run(0.12);
    expect(offGround(s.a)).toBe(true);
    expect(hurt(ctx, s.a, 4, s.b, { ground: true })).toBe(false);
    expect(applyOnHit(ctx, s.a, { damage: 0, status: [{ id: "stun", duration: 1 }] }, s.b, -4, 13, { ground: true })).toBe(false);
    const hp = s.a.hp;
    s.press(1, "primary", -4, 13);
    s.run(0.5);
    expect(offGround(s.a)).toBe(true);
    expect(immaterialPhase(s.a)).toBe("air");
    expect(s.a.hp, "the shot flew by").toBe(hp);
    expect(hurt(ctx, s.a, 4, s.b), "a blow").toBe(false);
    expect(hurt(ctx, s.a, 4, s.b, { dot: true }), "a burn's tick").toBe(false);
    expect(applyStatus(ctx, s.a, { id: "stun", duration: 1 }, { source: s.b })).toBe(false);
    const ev = s.run(0.11);
    expect(of(ev, "faultLine")).toHaveLength(1);
    expect(offGround(s.a)).toBe(false);
    expect(hurt(ctx, s.a, 4, s.b, { ground: true })).toBe(true);
  });

  it("clears a ground zone until landing, then takes its next tick", () => {
    const s = scene("cairn", "gochu");
    const scuttle = gochu.abilities.mobility!;
    if (scuttle.kind !== "scurry" || !scuttle.trail) throw new Error("expected a trail");
    place(s.a, -4, 13);
    place(s.b, 5, 8);
    s.press(0, "secondary", -4, 3);
    s.run(0.21);
    spawnZone({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b.id, s.b.team, s.a.x, s.a.z, scuttle.trail.zone, scuttle.id);
    s.run(0.55);
    expect(hasStatus(s.a, "burn")).toBe(false);
    s.run(0.6);
    expect(hasStatus(s.a, "burn")).toBe(true);
  });

  it("throws an enemy out to the side it stands on, then opens a furrow nobody walks across", () => {
    for (const side of [1, -1]) {
      const s = scene("cairn", "grakk");
      place(s.a, -4, 13);
      place(s.b, -4 + side * 0.6, 8);
      s.press(0, "secondary", -4, 3);
      const ev = s.run(line.castTime! + 0.5);
      expect(of(ev, "faultLine")).toHaveLength(1);
      expect(hasStatus(s.b, "stun")).toBe(true);
      expect(of(ev, "slam")).toHaveLength(0);
      // Out to its own side, about the shove's distance.
      expect((s.b.x + 4) * side).toBeGreaterThan(line.hitHalfWidth);
      expect(s.b.hp).toBe(s.b.maxHp - line.onHit.damage);
      const furrow = s.state.obstacles.find((o) => o.kind === "furrow");
      expect(furrow?.alive).toBe(true);
      // Walking at it, it stays on its side.
      s.inputs[1].move = { x: -side, z: 0 };
      s.run(1.2);
      expect((s.b.x + 4) * side).toBeGreaterThan(0);
      s.inputs[1].move = { x: 0, z: 0 };
      // Gone after its time.
      s.run(line.furrow.duration);
      expect(s.state.obstacles.some((o) => o.kind === "furrow")).toBe(false);
    }
  });

  it("reaches its whole range: an enemy past the old 8 m is hit, and the furrow runs the length of the line", () => {
    const s = scene("cairn", "grakk");
    place(s.a, -4, 13);
    place(s.b, -3.4, 13 - 9.3);
    s.press(0, "secondary", -4, 3);
    s.run(line.castTime! + 0.5);
    expect(s.b.hp).toBe(s.b.maxHp - line.onHit.damage);
    const furrow = s.state.obstacles.find((o) => o.kind === "furrow");
    expect(furrow).toBeDefined();
    expect(furrow!.halfWidth * 2).toBeCloseTo(line.range, 0);
  });

  it("leaves no furrow, open or not yet, into the next round", () => {
    const s = scene("cairn", "grakk");
    place(s.a, -4, 13);
    s.press(0, "secondary", -4, 3);
    s.run(line.castTime! + 0.1);
    expect(s.state.obstacles.some((o) => o.kind === "furrow")).toBe(true);
    startRound(s.state);
    expect(s.state.obstacles.some((o) => o.kind === "furrow")).toBe(false);
  });

  it("lets shots fly over the furrow", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4, 13);
    place(s.b, -9, 13);
    s.press(0, "secondary", -4, 3);
    s.run(line.castTime! + 0.5);
    expect(s.state.obstacles.some((o) => o.kind === "furrow" && o.alive)).toBe(true);
    // Pyra on one side shoots Krom on the other across it.
    place(s.b, -7, 8);
    place(s.a, -1, 8);
    s.press(1, "primary", -1, 8);
    s.run(0.9);
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
  });

  it("is solid to a shove: a body thrown into the furrow is slammed", () => {
    const s = scene("cairn", "grakk");
    place(s.a, -4, 13);
    place(s.b, -8, 8);
    s.press(0, "secondary", -4, 3);
    s.run(line.castTime! + 0.5);
    place(s.b, -6, 8);
    s.b.forced = { vx: 15, vz: 0, time: 0.2, total: 0.2, kind: "knock", source: s.a.id, slamStun: rules.slam.stun, slamDamage: 0 };
    const ev = s.run(0.3);
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(1);
    expect(s.b.x).toBeLessThan(-4);
  });
});

describe("Gochu's Pinch Toss", () => {
  it("lands the enemy the same distance behind him, whoever it is", () => {
    const toss = gochu.abilities.e!;
    if (toss.kind !== "cone" || toss.onHit.knockback?.over === undefined) throw new Error("expected a throw");
    for (const foe of ["cairn", "lune"]) {
      const s = scene("gochu", foe);
      place(s.a, -10, 2);
      place(s.b, -10, 0.4);
      s.press(0, "e", -10, 0.4);
      s.run(toss.castTime! + 0.6);
      expect(s.a.z).toBeCloseTo(2, 1);
      expect(s.b.z - s.a.z).toBeCloseTo(toss.onHit.knockback.over, 1);
    }
  });

  it("throws the enemy over him, behind him", () => {
    const s = scene("gochu", "grakk");
    place(s.a, -10, 2);
    place(s.b, -10, 0.4);
    s.press(0, "e", -10, 0.4);
    const ev = s.run(gochu.abilities.e!.castTime! + 0.6);
    expect(of(ev, "meleeHit").filter((e) => e.target === s.b.id)).toHaveLength(1);
    // He faced -z: the enemy lands on his +z side.
    expect(s.b.z).toBeGreaterThan(s.a.z + 1);
  });

  it("its hit names the Pinch Toss in the damage event (a voice line is chosen by it)", () => {
    const s = scene("gochu", "grakk");
    place(s.a, -10, 2);
    place(s.b, -10, 0.4);
    s.press(0, "e", -10, 0.4);
    const ev = s.run(gochu.abilities.e!.castTime! + 0.6);
    const hits = ev.filter((e) => e.t === "damage" && e.target === s.b.id && e.source === s.a.id);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]).toMatchObject({ abilityId: "gochu.pinchToss" });
  });
});

describe("Gochu's Pinch Toss on what is not a champion, and its EX", () => {
  const toss = gochu.abilities.e!;
  const slide = toss.ex!;
  if (toss.kind !== "cone" || toss.onHit.knockback?.over === undefined || slide.kind !== "dash" || slide.onHit.knockback?.over === undefined) {
    throw new Error("expected a throw and a slide that throws");
  }
  const ORB_HP = 100;
  const orbAt = (s: Scene, x: number, z: number) => Object.assign(s.state.orb, { alive: true, x, z, vx: 0, vz: 0, hp: ORB_HP, maxHp: ORB_HP, nextAt: 1e9 });

  it("throws the orb over him as it throws an enemy", () => {
    const s = scene("gochu", "grakk");
    place(s.a, -10, 2);
    place(s.b, 10, -12);
    orbAt(s, -10, 0.4);
    s.press(0, "e", -10, 0.4);
    s.run(toss.castTime! + 1.5);
    expect(s.state.orb.hp).toBeLessThan(ORB_HP);
    // He faced -z: it comes to rest on his +z side, about as far behind him as an enemy would land.
    expect(s.state.orb.z - s.a.z).toBeGreaterThan(toss.onHit.knockback!.over! - 0.5);
    expect(s.a.z).toBeCloseTo(2, 1);
  });

  it("throws an enemy's companion lying as cover over him, and he stays where he stood", () => {
    const s = scene("gochu", "haul", true);
    place(s.b, -10, -5);
    s.b.energy = 100;
    s.press(1, "companion", -10, 0.6);
    s.run(1.2);
    const anchor = companionOf(s.state, s.b)!;
    expect(anchor.mode).toBe("cover");
    place(s.b, 10, -12);
    place(s.a, anchor.x, anchor.z + 1.8);
    const z = s.a.z;
    s.press(0, "e", anchor.x, anchor.z);
    s.run(toss.castTime! + 0.6);
    expect(anchor.z - s.a.z).toBeCloseTo(toss.onHit.knockback!.over!, 1);
    expect(s.a.z).toBeCloseTo(z, 1);
  });

  it("Crab Slide: slides ahead, stops at the first enemy in his way and throws them over him, further than the toss", () => {
    const s = scene("gochu", "grakk");
    place(s.a, -10, 6);
    // Beyond the grab's reach, within the slide's.
    place(s.b, -10, 6 - toss.range - 1.5);
    s.a.energy = 100;
    s.press(0, "e", -10, 6 - slide.maxRange, true);
    const ev = s.run(slide.castTime! + slide.duration + 0.6);
    expect(of(ev, "dashHit").filter((e) => e.target === s.b.id)).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - slide.onHit.damage);
    // He slid up to them and stopped there; they land behind him, the slide's own throw.
    expect(s.a.z).toBeLessThan(6 - 1);
    expect(s.b.z - s.a.z).toBeCloseTo(slide.onHit.knockback!.over!, 1);
    expect(slide.onHit.knockback!.over! - toss.onHit.knockback!.over!).toBeCloseTo(1.5, 5);
  });

  it("Crab Slide with nobody in the way slides its whole length and throws nothing", () => {
    const s = scene("gochu", "grakk");
    place(s.a, -10, 6);
    place(s.b, 10, -12);
    s.a.energy = 100;
    s.press(0, "e", -10, 6 - slide.maxRange, true);
    s.run(slide.castTime! + slide.duration + 0.3);
    expect(s.a.z).toBeCloseTo(6 - slide.maxRange, 1);
    expect(s.b.hp).toBe(s.b.maxHp);
  });

  it("Crab Slide catches the orb in its way and throws it over him", () => {
    const s = scene("gochu", "grakk");
    // (Clear of the slanting wall at (-9.5, 9.5) the orb would bounce off.)
    place(s.a, -10, 2);
    place(s.b, 10, -12);
    orbAt(s, -10, -1);
    s.a.energy = 100;
    s.press(0, "e", -10, 2 - slide.maxRange, true);
    s.run(slide.castTime! + slide.duration + 1.5);
    expect(s.state.orb.hp).toBe(ORB_HP - slide.onHit.damage);
    expect(s.state.orb.z).toBeGreaterThan(s.a.z + slide.onHit.knockback!.over! - 0.5);
  });
});

describe("Gochu's Sear Claw", () => {
  const claw = gochu.abilities.primary!;
  if (claw.kind !== "cone" || !claw.combo?.castTime) throw new Error("expected a chain with a heavy last swing");

  it("two quick pinches and a heavy blow: the third lands the chain's damage after its own, longer wind-up", () => {
    const s = scene("gochu", "grakk");
    place(s.a, -10, 2);
    place(s.b, -10, 0.4);
    const taken: number[] = [];
    const winds: number[] = [];
    for (let i = 0; i < 3; i++) {
      s.press(0, "primary", -10, 0.4);
      s.run(TICK_DT);
      winds.push(s.a.cast?.total ?? 0);
      const hp = s.b.hp;
      s.run(1);
      taken.push(hp - s.b.hp);
    }
    // (Each a second apart: within the chain's window.)
    expect(taken).toEqual([claw.onHit.damage, claw.onHit.damage, claw.combo!.onHit.damage]);
    expect(winds[0]).toBeCloseTo(claw.castTime!, 5);
    expect(winds[1]).toBeCloseTo(claw.castTime!, 5);
    expect(winds[2]).toBeCloseTo(claw.combo!.castTime!, 5);
    // And it starts over.
    s.press(0, "primary", -10, 0.4);
    s.run(TICK_DT);
    expect(s.a.cast?.total).toBeCloseTo(claw.castTime!, 5);
  });
});

describe("Grakk: Shield Bash and his Standard", () => {
  /** His Standard planted at (x, z), standing as cover for `time` seconds. */
  const plant = (s: ReturnType<typeof scene>, x: number, z: number, time = 5) => {
    const flag = companionOf(s.state, s.a)!;
    Object.assign(flag, { dead: false, respawn: 0, mode: "cover", modeTime: time, attackTimer: 0 });
    place(flag, x, z);
    return flag;
  };

  it("Shield Bash shoves without a stun on an enemy that is not slowed", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -10, 4);
    place(s.b, -10, 2);
    s.press(0, "e", -10, 2);
    s.run(grakk.abilities.e!.castTime! + 0.4);
    expect(s.b.z).toBeLessThan(0);
    expect(hasStatus(s.b, "stun")).toBe(false);
  });

  it("Shield Bash on an enemy under a [slow] stuns as it shoves", () => {
    const bash = grakk.abilities.e!;
    if (bash.kind !== "cone") throw new Error("Shield Bash is a cone");
    const stun = bash.onHit.status?.find((st) => st.id === "stun");
    expect(stun?.ifOn).toBe("slow");
    const s = scene("grakk", "pyra");
    place(s.a, -10, 4);
    place(s.b, -10, 2);
    setStatus(s.b, "slow", { time: 1, amount: 0.3 });
    s.press(0, "e", -10, 2);
    const ev = s.run(bash.castTime! + 2 * TICK_DT);
    expect(of(ev, "status").find((e) => e.unit === s.b.id && e.status === "stun")?.duration).toBe(stun!.duration);
    s.run(0.35);
    // The shove carries it all the same.
    expect(s.b.z).toBeLessThan(0);
  });

  it("the axe, then the shield: the throw's slow is what the Bash stuns", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -10, 8);
    place(s.b, -10, 1);
    s.press(0, "secondary", -10, 1);
    s.run(grakk.abilities.secondary!.castTime! + 0.3);
    expect(hasStatus(s.b, "slow")).toBe(true);
    place(s.a, -10, 3);
    s.press(0, "e", -10, 1);
    const ev = s.run(grakk.abilities.e!.castTime! + 2 * TICK_DT);
    expect(of(ev, "status").some((e) => e.unit === s.b.id && e.status === "stun")).toBe(true);
  });

  it("Shield Bash into a wall: the rule's slam, as every shove's", () => {
    // The classic arena's concrete wall at x = 8, its face at x = 7.4.
    const s = scene("grakk", "pyra");
    place(s.a, 4, 0);
    place(s.b, 5.8, 0);
    s.press(0, "e", 5.8, 0);
    const ev = s.run(grakk.abilities.e!.castTime! + 0.5);
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(1);
    const bash = grakk.abilities.e!;
    expect(s.b.hp).toBe(s.b.maxHp - (bash.kind === "cone" ? bash.onHit.damage : Number.NaN) - rules.slam.damage);
    expect(of(ev, "status").find((e) => e.unit === s.b.id && e.status === "stun")?.duration).toBe(rules.slam.stun);
  });

  it("the Standard holds a [guard] over him within its ring, and none beyond it", () => {
    const cmd = standard.command;
    if (cmd.kind !== "post" || !cmd.aura) throw new Error("expected a Standard with an aura");
    expect(cmd.coverTime).toBe(5);
    const s = scene("grakk", "pyra", true);
    place(s.a, -10, 4);
    place(s.b, 10, 10);
    plant(s, -10, 4 - (cmd.aura.radius - 1));
    s.run(0.2);
    expect(hasStatus(s.a, "guard")).toBe(true);
    place(s.a, -10, 4 + cmd.aura.radius + 2);
    s.run(1);
    expect(hasStatus(s.a, "guard")).toBe(false);
  });

  it("a Cleave within the Standard's ring brings the axe back sooner than one away from it", () => {
    const cleave = grakk.abilities.primary!;
    if (cleave.kind !== "cone" || !cleave.onHit.cutsCooldown?.byCompanion) throw new Error("expected a Cleave that reads the Standard");
    const cut = cleave.onHit.cutsCooldown;
    const after = (planted: boolean) => {
      const s = scene("grakk", "pyra", true);
      place(s.a, -10, 4);
      place(s.b, -10, 2);
      if (planted) plant(s, -12, 4);
      s.a.cooldowns.secondary = 4;
      s.press(0, "primary", -10, 2);
      s.run(cleave.castTime! + 2 * TICK_DT);
      return s.a.cooldowns.secondary;
    };
    const away = after(false);
    const near = after(true);
    expect(near).toBeCloseTo(away - (cut.byCompanion!.seconds - cut.seconds), 1);
  });

  it("the Standard is hard: a Shield Bash into it is a slam", () => {
    const s = scene("grakk", "pyra", true);
    place(s.a, -10, 4);
    place(s.b, -10, 2.2);
    plant(s, -10, 0.6);
    s.press(0, "e", -10, 2);
    const ev = s.run(grakk.abilities.e!.castTime! + 0.5);
    expect(of(ev, "slam").filter((e) => e.unit === s.b.id)).toHaveLength(1);
  });
});

describe("Grakk: the Standard's chain", () => {
  const cmd = standard.command;
  if (cmd.kind !== "post" || !cmd.chain) throw new Error("expected a Standard that chains");
  const chain = cmd.chain;
  /** Grakk at (-10, 6) throws the Standard to (-10, 0); Pyra stands `off` meters past where it lands. */
  const thrown = (off: number) => {
    const s = scene("grakk", "pyra", true);
    place(s.a, -10, 6);
    place(s.b, -10, -off);
    s.a.energy = 100;
    s.press(0, "companion", -10, 0);
    const flag = companionOf(s.state, s.a)!;
    for (let i = 0; i < 60 && flag.mode !== "cover"; i++) s.run(TICK_DT);
    expect(flag.mode).toBe("cover");
    return { s, flag };
  };

  it("ties the enemy it lands beside to itself, not to Grakk", () => {
    const { s, flag } = thrown(1.8);
    expect(statusOf(s.b, "tied")).toMatchObject({ amount: chain.status.amount, source: s.a.id, from: flag.id });
    // He walks far off: the chain is the Standard's, and holds.
    place(s.a, -10, 12);
    s.run(0.2);
    expect(hasStatus(s.b, "tied")).toBe(true);
    expect(hasStatus(s.b, "root")).toBe(false);
  });

  it("does not reach one who stands further off, or is in the air as it lands", () => {
    expect(hasStatus(thrown(chain.radius + 1.5).s.b, "tied")).toBe(false);
    const s = scene("grakk", "latch", true);
    place(s.a, -10, 6);
    place(s.b, -10, -1.5);
    s.a.energy = 100;
    s.press(0, "companion", -10, 0);
    s.run(0.15);
    s.press(1, "mobility", -10, -2.5);
    const flag = companionOf(s.state, s.a)!;
    for (let i = 0; i < 60 && flag.mode !== "cover"; i++) s.run(TICK_DT);
    expect(s.b.leap).not.toBeNull();
    expect(hasStatus(s.b, "tied")).toBe(false);
  });

  it("walking out past its end snaps it into a root", () => {
    const { s, flag } = thrown(1.8);
    s.inputs[1].move = { x: 0, z: -1 };
    const ev = s.run(0.6);
    expect(of(ev, "statusEnd").some((e) => e.unit === s.b.id && e.status === "tied" && e.reason === "snapped")).toBe(true);
    expect(hasStatus(s.b, "root")).toBe(true);
    expect(statusTime(s.b, "root")).toBeLessThanOrEqual(chain.status.snap!.duration);
    expect(Math.hypot(s.b.x - flag.x, s.b.z - flag.z)).toBeLessThan(chain.status.amount! + 0.5);
  });

  it("broken, the Standard lets go with no root", () => {
    const { s, flag } = thrown(1.8);
    flag.hp = 1;
    s.press(1, "primary", flag.x, flag.z);
    const ev = s.run(0.6);
    expect(flag.dead).toBe(true);
    expect(of(ev, "statusEnd").some((e) => e.unit === s.b.id && e.status === "tied" && e.reason === "broken")).toBe(true);
    expect(hasStatus(s.b, "root")).toBe(false);
  });
});

describe("Grakk: Leap to his Standard", () => {
  const leap = grakk.abilities.mobility!;
  if (leap.kind !== "leap" || !leap.toCompanion) throw new Error("expected a Leap to the Standard");
  const back = leap.toCompanion;
  /** Grakk at (-10, 8) leaps toward (-10, -1), 9 m off; his Standard, if planted, stands at (-10, -2). */
  const jump = (planted: boolean) => {
    const s = scene("grakk", "pyra", true);
    place(s.a, -10, 8);
    place(s.b, 10, 10);
    const flag = companionOf(s.state, s.a)!;
    if (planted) {
      flag.dead = false;
      flag.respawn = 0;
      flag.mode = "cover";
      flag.modeTime = 5;
      place(flag, -10, -2);
    }
    s.press(0, "mobility", -10, -1);
    s.run(leap.duration + 0.2);
    return { s, flag };
  };

  it("reaches his Standard beyond his own reach and lands beside it", () => {
    const { s, flag } = jump(true);
    expect(10).toBeLessThanOrEqual(back.reach);
    expect(Math.hypot(s.a.x - flag.x, s.a.z - flag.z)).toBeLessThan(s.a.radius + flag.radius + 0.3);
  });

  it("without it he leaps only his own reach", () => {
    const { s } = jump(false);
    expect(8 - s.a.z).toBeCloseTo(leap.maxRange, 1);
  });
});

describe("Grakk: Shield Wall", () => {
  const wall = grakk.abilities.q!;
  if (wall.kind !== "block") throw new Error("expected Shield Wall");
  /** Grakk at (-10, 4) with his shield up toward -z, the other at `z` on the same lane. */
  const raised = (other: string, z: number, companions = false) => {
    const s = scene("grakk", other, companions);
    place(s.a, -10, 4);
    place(s.b, -10, z);
    s.a.face = Math.PI;
    s.press(0, "q", -10, -4);
    s.run((wall.castTime ?? 0) + 2 * TICK_DT);
    expect(hasStatus(s.a, "block")).toBe(true);
    return s;
  };

  /** Shield Wall's `stores`, and what is left on him once the stance has run out. */
  const stores = wall.stores;
  if (!stores) throw new Error("expected a Shield Wall that stores what it stops");

  it("stops a shot from in front whole", () => {
    const s = raised("pyra", -2);
    s.press(1, "primary", -10, 4);
    const ev = s.run(0.7);
    expect(of(ev, "shieldBlock").filter((e) => e.unit === s.a.id && !e.blow).length).toBeGreaterThanOrEqual(1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.state.projectiles.filter((p) => p.team === s.b.team)).toHaveLength(0);
  });

  it("stops a shot that passes through bodies: it ends on the shield", () => {
    const s = raised("tally", -2);
    const rifle = tally.abilities.secondary!;
    if (rifle.kind !== "projectile" || !rifle.pierce) throw new Error("expected Tala's Longshot to pierce");
    s.press(1, "secondary", -10, 4);
    const ev = s.run((rifle.castTime ?? 0) + 0.15);
    expect(s.a.hp).toBe(s.a.maxHp);
    const end = of(ev, "projectileEnd").find((e) => e.abilityId === rifle.id);
    expect(end).toBeDefined();
    expect(end!.z).toBeLessThan(4);
    expect(s.state.projectiles.filter((p) => p.team === s.b.team)).toHaveLength(0);
  });

  it("a shot from behind lands", () => {
    const s = raised("pyra", 8.5);
    s.press(1, "primary", -10, 4);
    const ev = s.run(0.7);
    expect(of(ev, "shieldBlock")).toHaveLength(0);
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
  });

  it("a blow on it, even a shove, is stopped whole, and its dealer is not stunned", () => {
    const s = raised("grakk", 2.5);
    s.press(1, "e", -10, 4);
    const ev = s.run(0.7);
    expect(of(ev, "shieldBlock").filter((e) => e.unit === s.a.id && e.blow)).toHaveLength(1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.a.z).toBeCloseTo(4, 1);
    expect(hasStatus(s.b, "stun")).toBe(false);
  });

  it("what it stopped comes back as a shield once it is down, not before", () => {
    const s = raised("grakk", 2.5);
    s.press(1, "e", -10, 4);
    s.run(0.6);
    expect(hasStatus(s.a, "block")).toBe(true);
    expect(hasStatus(s.a, "shield")).toBe(false);
    s.run(wall.duration - 0.5);
    expect(hasStatus(s.a, "block")).toBe(false);
    const bash = grakk.abilities.e!;
    if (bash.kind !== "cone") throw new Error("expected Shield Bash to be a cone");
    expect(statusOf(s.a, "shield")).toMatchObject({ amount: bash.onHit.damage * stores.share, total: stores.duration });
    s.run(stores.duration);
    expect(hasStatus(s.a, "shield")).toBe(false);
  });

  it("the more it stopped the bigger the shield, up to its cap; nothing stopped, no shield", () => {
    const left = (damage: number) => {
      const s = raised("pyra", -2);
      if (damage) statusOf(s.a, "block")!.stopped = damage;
      s.run(wall.duration + 0.05);
      return statusOf(s.a, "shield")?.amount ?? 0;
    };
    expect(left(0)).toBe(0);
    expect(left(20)).toBe(20 * stores.share);
    expect(left(40)).toBe(40 * stores.share);
    expect(left(1000)).toBe(stores.max);
  });

  it("lowered early by a cancel, it still leaves what it stored", () => {
    const s = raised("pyra", -2);
    statusOf(s.a, "block")!.stopped = 20;
    s.inputs[0].cancel = true;
    s.run(2 * TICK_DT);
    expect(hasStatus(s.a, "block")).toBe(false);
    expect(statusOf(s.a, "shield")?.amount).toBe(20 * stores.share);
  });

  it("a strike on the ground passes under it", () => {
    const s = raised("lune", -2);
    s.press(1, "q", -10, 4);
    s.run(0.8);
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
  });

  it("slows his walk, and drops when it runs out", () => {
    const s = raised("pyra", -8);
    const z = s.a.z;
    s.inputs[0].move = { x: 0, z: 1 };
    s.run(0.5);
    const walked = s.a.z - z;
    expect(walked).toBeGreaterThan(0);
    expect(walked).toBeLessThan(0.5 * rules.movement.speed * wall.moveMultiplier + 0.05);
    s.run(wall.duration);
    expect(hasStatus(s.a, "block")).toBe(false);
  });
});

describe("Tala's Lasso, Phalena's Eyespots, Hystrix's Quill Rain", () => {
  const lasso = tally.abilities.e!;
  if (lasso.kind !== "projectile") throw new Error("expected Tala's Lasso to be a shot");
  const tie = lasso.onHit.status!.find((x) => x.id === "tied")!;
  /** Tala at (-10, 6) ropes Grakk 6 m off at (-10, 0). */
  const roped = () => {
    const s = scene("tally", "grakk");
    place(s.a, -10, 6);
    place(s.b, -10, 0);
    s.press(0, "e", -10, 0);
    s.run(lasso.castTime! + 0.3);
    expect(statusOf(s.b, "tied")).toMatchObject({ amount: tie.amount, source: s.a.id });
    return s;
  };

  it("Lasso ties the first enemy it hits to her: inside the wire's reach it holds nothing", () => {
    const s = roped();
    expect(s.b.hp).toBe(s.b.maxHp - lasso.onHit.damage);
    s.inputs[1].move = { x: 0, z: 1 };
    s.run(0.4);
    s.inputs[1].move = { x: 0, z: 0 };
    expect(s.b.z).toBeGreaterThan(1.5);
    expect(hasStatus(s.b, "root")).toBe(false);
    expect(hasStatus(s.b, "tied")).toBe(true);
  });

  it("walking out past the wire's end snaps it into a root, where it snapped", () => {
    const s = roped();
    s.inputs[1].move = { x: 0, z: -1 };
    const ev = s.run(0.8);
    expect(of(ev, "statusEnd").some((e) => e.unit === s.b.id && e.status === "tied" && e.reason === "snapped")).toBe(true);
    expect(hasStatus(s.b, "tied")).toBe(false);
    expect(statusTime(s.b, "root")).toBeGreaterThan(0);
    expect(statusTime(s.b, "root")).toBeLessThanOrEqual(tie.snap!.duration);
    // Held where the wire ran out: 8 m from her, give or take a step.
    expect(Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z)).toBeLessThan(tie.amount! + 0.5);
  });

  it("snaps however the two come apart: her own way off counts as well", () => {
    const s = roped();
    place(s.a, -10, 9.5);
    s.run(2 * TICK_DT);
    expect(hasStatus(s.b, "tied")).toBe(false);
    expect(hasStatus(s.b, "root")).toBe(true);
  });

  it("ends with nothing when she leaves the field", () => {
    const s = roped();
    s.a.dead = true;
    const ev = s.run(2 * TICK_DT);
    expect(hasStatus(s.b, "tied")).toBe(false);
    expect(hasStatus(s.b, "root")).toBe(false);
    expect(of(ev, "statusEnd").some((e) => e.unit === s.b.id && e.status === "tied" && e.reason === "broken")).toBe(true);
  });

  it("Eyespots (shelved) puts the enemy in fear of her", () => {
    const back = lend("hush", "e", eyespots);
    try {
      const s = scene("hush", "grakk");
      place(s.a, -10, 6);
      place(s.b, -10, 0);
      s.press(0, "e", -10, 0);
      s.run(eyespots.castTime + 0.4);
      expect(hasStatus(s.b, "fear")).toBe(true);
      // It walks away from her.
      const z = s.b.z;
      s.run(0.5);
      expect(s.b.z).toBeLessThan(z);
    } finally {
      back();
    }
  });

  it("Quill Rain comes down after its delay: damage, a root and a quill", () => {
    const rain = quill.abilities.e!;
    if (rain.kind !== "groundAoe") throw new Error("expected a ground strike");
    const s = scene("quill", "grakk");
    place(s.a, -10, 6);
    place(s.b, -10, 1);
    s.press(0, "e", -10, 1);
    s.run(rain.castTime! + rain.delay / 2);
    expect(s.b.hp).toBe(s.b.maxHp);
    s.run(rain.delay / 2 + 0.1);
    expect(s.b.hp).toBe(s.b.maxHp - rain.onHit.damage);
    expect(hasStatus(s.b, "root")).toBe(true);
    expect(statusOf(s.b, "quills")?.amount).toBe(1);
  });
});

describe("the shove forecast (preview.ts) and Lune's light", () => {
  it("forecasts a light body carried as far as knock() carries it", () => {
    const s = scene("lune", "grakk");
    place(s.b, -4, 8);
    const plain = shoveOutcome(s.state, s.b, 1, 0, 2);
    setStatus(s.b, "light", { time: 3, amount: 3, source: s.a.id });
    const lit = shoveOutcome(s.state, s.b, 1, 0, 2);
    expect(lit.x - plain.x).toBeGreaterThan(0.5);
  });
});
