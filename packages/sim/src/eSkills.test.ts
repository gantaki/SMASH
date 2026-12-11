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
  it("Shield Bash shoves without a stun on an enemy the Hound has not scented", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -10, 4);
    place(s.b, -10, 2);
    s.press(0, "e", -10, 2);
    s.run(grakk.abilities.e!.castTime! + 0.4);
    expect(s.b.z).toBeLessThan(0);
    expect(hasStatus(s.b, "stun")).toBe(false);
  });

  it("Shield Bash on the Hound's quarry ([revealed]) stuns as it shoves", () => {
    const bash = grakk.abilities.e!;
    if (bash.kind !== "cone") throw new Error("Shield Bash is a cone");
    const stun = bash.onHit.status?.find((st) => st.id === "stun");
    expect(stun?.ifOn).toBe("revealed");
    const s = scene("grakk", "pyra");
    place(s.a, -10, 4);
    place(s.b, -10, 2);
    setStatus(s.b, "revealed", { time: 3 });
    s.press(0, "e", -10, 2);
    const ev = s.run(bash.castTime! + 2 * TICK_DT);
    expect(of(ev, "status").find((e) => e.unit === s.b.id && e.status === "stun")?.duration).toBe(stun!.duration);
    s.run(0.35);
    // The shove carries it all the same.
    expect(s.b.z).toBeLessThan(0);
  });

  it("the hunt in one go: the Hound's pounce, the Leap to its quarry, the Bash that stuns", () => {
    const s = scene("grakk", "pyra", true);
    const dog = companionOf(s.state, s.a)!;
    dog.dead = false;
    dog.respawn = 0;
    place(s.a, -10, 9);
    place(dog, -10, 8);
    place(s.b, -10, -1);
    s.a.energy = 100;
    s.press(0, "companion", -10, -1);
    s.run(1.2);
    expect(hasStatus(s.b, "revealed")).toBe(true);
    s.press(0, "mobility", -10, 0);
    s.run(grakk.abilities.mobility!.kind === "leap" ? grakk.abilities.mobility!.duration + 0.15 : 0);
    expect(Math.hypot(s.a.x - s.b.x, s.a.z - s.b.z)).toBeLessThan(2);
    s.press(0, "e", s.b.x, s.b.z);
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

});

describe("Grakk: Leap to the Hound's quarry", () => {
  const leap = grakk.abilities.mobility!;
  if (leap.kind !== "leap" || !leap.quarry || !leap.landing) throw new Error("expected a Leap with a quarry");
  const quarry = leap.quarry;
  const landing = leap.landing;
  /** Grakk at (-10, 8) leaps at Pyra 10 m off at (-10, -2), aiming a metre short of her. */
  const jump = (scented: boolean) => {
    const s = scene("grakk", "pyra");
    place(s.a, -10, 8);
    place(s.b, -10, -2);
    if (scented) setStatus(s.b, quarry.status, { time: 3 });
    s.press(0, "mobility", -10, -1);
    s.run(leap.duration + 0.2);
    return s;
  };

  it("reaches a [revealed] enemy beyond his own reach and lands beside them", () => {
    const s = jump(true);
    const d = Math.hypot(s.a.x - s.b.x, s.a.z - s.b.z);
    expect(d).toBeLessThan(s.a.radius + s.b.radius + 0.3);
    expect(s.b.hp).toBe(s.b.maxHp - landing.onHit.damage);
    // The landing is a blow and nothing held.
    expect(hasStatus(s.b, "slow")).toBe(false);
  });

  it("without the scent he leaps only his own reach", () => {
    const s = jump(false);
    expect(8 - s.a.z).toBeCloseTo(leap.maxRange, 1);
    expect(s.a.z - s.b.z).toBeGreaterThan(1.5);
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

  it("stops a shot from in front whole, and its dealer is not punished", () => {
    const s = raised("pyra", -2);
    s.press(1, "primary", -10, 4);
    const ev = s.run(0.7);
    expect(of(ev, "shieldBlock").filter((e) => e.unit === s.a.id && !e.blow).length).toBeGreaterThanOrEqual(1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(hasStatus(s.b, "stun")).toBe(false);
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

  it("a blow on it, even a shove, is stopped whole: its dealer is stunned and the Hound goes for them", () => {
    const s = raised("grakk", 2.5, true);
    // The Hound out, by his side.
    const dog = companionOf(s.state, s.a)!;
    dog.dead = false;
    dog.respawn = 0;
    dog.mode = "engage";
    dog.modeTime = 3;
    dog.target = s.b.id;
    place(dog, -4, 4);
    s.press(1, "e", -10, 4);
    const ev = s.run(0.7);
    expect(of(ev, "shieldBlock").filter((e) => e.unit === s.a.id && e.blow)).toHaveLength(1);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(s.a.z).toBeCloseTo(4, 1);
    expect(hasStatus(s.b, "stun")).toBe(true);
    expect(of(ev, "companionSic").filter((e) => e.target === s.b.id)).toHaveLength(1);
  });

  it("a strike on the ground passes under it", () => {
    const s = raised("lune", -2);
    s.press(1, "q", -10, 4);
    s.run(0.8);
    expect(s.a.hp).toBeLessThan(s.a.maxHp);
  });

  it("holds him to a slow walk, and drops when it runs out", () => {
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
