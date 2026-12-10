// The control skills on E (ADR 0021) and the companion links that came with them: one scripted scenario each.
import { describe, expect, it } from "vitest";
import { cairn, gochu, grakk, pyra, quill, tally, wisp, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, setStatus, shoveOutcome, statusOf, statusTime, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { rules } from "@smash/content";
import { startRound } from "./state.ts";
import { eyespots, lend } from "./testKinds.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  inputs: [PlayerInput, PlayerInput];
  run(seconds: number): SimEvent[];
  press(who: 0 | 1, slot: AbilitySlot, x: number, z: number): void;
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
      }
      return out;
    },
    press(who, slot, x, z) {
      inputs[who].press = [slot];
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
    s.state.zones.push({ id: 999, owner: s.a.id, team: s.a.team, x: -10, z: 3, radius: 2, time: 3, duration: 3, tickInterval: 0.5, onTick: { damage: 0 }, color: "#ffffff", abilityId: "test" });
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
  const line = cairn.abilities.e!;
  if (line.kind !== "faultLine") throw new Error("expected a fault line");
  // Open ground at x = -4 from z = 13 down to z = 3.

  it("throws an enemy out to the side it stands on, then opens a furrow nobody walks across", () => {
    for (const side of [1, -1]) {
      const s = scene("cairn", "grakk");
      place(s.a, -4, 13);
      place(s.b, -4 + side * 0.6, 8);
      s.press(0, "e", -4, 3);
      const ev = s.run(line.castTime! + 0.5);
      expect(of(ev, "faultLine")).toHaveLength(1);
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
    s.press(0, "e", -4, 3);
    s.run(line.castTime! + 0.5);
    expect(s.b.hp).toBe(s.b.maxHp - line.onHit.damage);
    const furrow = s.state.obstacles.find((o) => o.kind === "furrow");
    expect(furrow).toBeDefined();
    expect(furrow!.halfWidth * 2).toBeCloseTo(line.range, 0);
  });

  it("leaves no furrow, open or not yet, into the next round", () => {
    const s = scene("cairn", "grakk");
    place(s.a, -4, 13);
    s.press(0, "e", -4, 3);
    s.run(line.castTime! + 0.1);
    expect(s.state.obstacles.some((o) => o.kind === "furrow")).toBe(true);
    startRound(s.state);
    expect(s.state.obstacles.some((o) => o.kind === "furrow")).toBe(false);
  });

  it("lets shots fly over the furrow", () => {
    const s = scene("cairn", "pyra");
    place(s.a, -4, 13);
    place(s.b, -9, 13);
    s.press(0, "e", -4, 3);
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
    s.press(0, "e", -4, 3);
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

describe("Grakk: Shield Bash and the Hound's links", () => {
  it("Shield Bash shoves without a stun of its own", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -10, 4);
    place(s.b, -10, 2);
    s.press(0, "e", -10, 2);
    s.run(grakk.abilities.e!.castTime! + 0.4);
    expect(s.b.z).toBeLessThan(0);
    expect(hasStatus(s.b, "stun")).toBe(false);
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

  it("the Axe Throw points the Hound at whoever it hits, and it bites without a second pin", () => {
    const s = scene("grakk", "pyra", true);
    const dog = companionOf(s.state, s.a)!;
    place(s.a, -10, 8);
    place(s.b, -10, 0);
    // The Hound out somewhere else, having pinned this command already.
    dog.dead = false;
    dog.respawn = 0;
    dog.mode = "engage";
    dog.modeTime = 3;
    dog.target = s.b.id;
    dog.pinned = true;
    place(dog, -4, 8);
    s.press(0, "secondary", -10, 0);
    const ev = s.run(grakk.abilities.secondary!.castTime! + 0.6);
    expect(of(ev, "companionSic")).toHaveLength(1);
    expect(["go", "engage"]).toContain(dog.mode as string);
    const bite = s.run(1.5);
    expect(of(bite, "companionAttack").some((e) => e.target === s.b.id)).toBe(true);
    expect(hasStatus(s.b, "root")).toBe(false);
    expect(hasStatus(s.b, "revealed")).toBe(true);
  });

  it("sends the Hound once a command: a second axe does not keep it out", () => {
    const s = scene("grakk", "pyra", true);
    const dog = companionOf(s.state, s.a)!;
    place(s.a, -10, 8);
    place(s.b, -10, 0);
    dog.dead = false;
    dog.respawn = 0;
    dog.mode = "engage";
    dog.modeTime = 3;
    dog.target = s.b.id;
    place(dog, -4, 8);
    s.press(0, "secondary", -10, 0);
    const first = s.run(grakk.abilities.secondary!.castTime! + 0.6);
    expect(of(first, "companionSic")).toHaveLength(1);
    s.a.cooldowns.secondary = 0;
    s.press(0, "secondary", s.b.x, s.b.z);
    const second = s.run(grakk.abilities.secondary!.castTime! + 0.6);
    expect(of(second, "companionSic")).toHaveLength(0);
  });

  it("a Counter struck from beyond its punish range does not send the Hound", () => {
    const counter = grakk.abilities.q!;
    if (counter.kind !== "counter") throw new Error("expected a counter");
    const s = scene("grakk", "pyra", true);
    const dog = companionOf(s.state, s.a)!;
    place(s.a, -10, 6);
    place(s.b, -10, 6 - counter.punishRange - 2);
    dog.dead = false;
    dog.respawn = 0;
    dog.mode = "engage";
    dog.modeTime = 3;
    dog.target = s.b.id;
    place(dog, -4, 6);
    s.press(0, "q", s.b.x, s.b.z);
    s.run(2 * TICK_DT);
    s.press(1, "primary", -10, 6);
    const ev = s.run(0.9);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(of(ev, "companionSic")).toHaveLength(0);
  });

  it("a struck Counter sets the Hound on the attacker", () => {
    const s = scene("grakk", "pyra", true);
    const dog = companionOf(s.state, s.a)!;
    place(s.a, -10, 4);
    place(s.b, -10, -2);
    dog.dead = false;
    dog.respawn = 0;
    dog.mode = "engage";
    dog.modeTime = 3;
    dog.target = s.b.id;
    place(dog, -4, 4);
    s.press(0, "q", -10, -2);
    s.run(2 * TICK_DT);
    s.press(1, "primary", -10, 4);
    const ev = s.run(0.9);
    expect(of(ev, "counter")).toHaveLength(1);
    expect(of(ev, "companionSic").filter((e) => e.target === s.b.id)).toHaveLength(1);
  });
});

describe("Tala's Wire Net, Phalena's Eyespots, Hystrix's Quill Rain", () => {
  it("Wire Net roots the first enemy it hits for a second", () => {
    const s = scene("tally", "grakk");
    place(s.a, -10, 6);
    place(s.b, -10, 0);
    s.press(0, "e", -10, 0);
    s.run(tally.abilities.e!.castTime! + 0.3);
    expect(statusTime(s.b, "root")).toBeGreaterThan(0.5);
    expect(statusTime(s.b, "root")).toBeLessThanOrEqual(1);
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
