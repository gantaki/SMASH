// Borza, the huntress (docs/champions/borza.md): a run of bolts that marks the quarry (PREY), a crossbow drawn by holding
// its key (its full draw shoves and goes through) and its Net Bolt, a bound that leaves caltrops, a cloak held up to a
// blow, a jaw trap, a Hound sent and whistled on, and a pack run in from the arena wall.
import { describe, expect, it } from "vitest";
import { borza, hound, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, castChargeShare, chargedReach, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, statusOf, step, trapVisibleTo, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { secondPressOf } from "./secondPress.ts";

interface Scene {
  state: MatchState;
  /** Borza (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, opts?: { ex?: boolean; hold?: boolean }): void;
  run(seconds: number): SimEvent[];
}

/** Borza (slot 0) against `foe`, both human and standing still. */
function scene(foe = "pyra"): Scene {
  const players = [
    { champion: "borza", controller: "human" as const },
    { champion: foe, controller: "human" as const },
  ];
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const a = championOfTeam(state, 0);
  const s: Scene = {
    state,
    a,
    b: championOfTeam(state, 1),
    pet: companionOf(state, a)!,
    inputs,
    press(who, slot, x, z, opts = {}) {
      inputs[who]!.press = [slot];
      inputs[who]!.aim = { x, z };
      inputs[who]!.ex = opts.ex ? [slot] : [];
      inputs[who]!.held = opts.hold ? [slot] : [];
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

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

const bolt = borza.abilities.primary!;
const windlass = borza.abilities.secondary!;
const netBolt = windlass.ex!;
const bound = borza.abilities.mobility!;
const cloak = borza.abilities.q!;
const snare = borza.abilities.e!;
const pack = borza.abilities.ultimate!;
if (bolt.kind !== "projectile" || !bolt.streak) throw new Error("expected the Bolt's run");
if (windlass.kind !== "projectile" || !windlass.charge) throw new Error("expected a drawn Windlass");
if (netBolt.kind !== "projectile") throw new Error("expected the Net Bolt");
if (bound.kind !== "leap" || !bound.takeoffZone) throw new Error("expected a Bound with caltrops");
if (cloak.kind !== "counter" || !cloak.answered) throw new Error("expected the Cloak Toss");
if (snare.kind !== "trap") throw new Error("expected the Snare");
if (pack.kind !== "pack") throw new Error("expected the Pack");

/** Fires the Bolt at the enemy and waits for it to land. */
function shoot(s: Scene): SimEvent[] {
  s.a.cooldowns.primary = 0;
  s.a.recovery = 0;
  s.press(0, "primary", s.b.x, s.b.z);
  return s.run((bolt.castTime ?? 0) + 0.45);
}

describe("Borza: Bolt and PREY", () => {
  it("the second bolt in a row on one enemy marks it [prey], and every hit after keeps it on", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, 0, 0);
    shoot(s);
    expect(hasStatus(s.b, "prey")).toBe(false);
    const ev = shoot(s);
    expect(hasStatus(s.b, "prey")).toBe(true);
    expect(of(ev, "streak")).toHaveLength(1);
    // Kept up: the mark is put on again with each hit, so it outlasts its own 3 s; the run is told once.
    s.run(2);
    let later: SimEvent[] = [];
    for (let i = 0; i < 3; i++) later = later.concat(shoot(s), s.run(0.5));
    expect(hasStatus(s.b, "prey")).toBe(true);
    expect(of(later, "streak")).toHaveLength(0);
  });

  it("a gap longer than the run's window starts it again", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, 0, 0);
    shoot(s);
    s.run(bolt.streak!.within + 0.3);
    shoot(s);
    expect(hasStatus(s.b, "prey")).toBe(false);
    shoot(s);
    expect(hasStatus(s.b, "prey")).toBe(true);
  });

  it("[prey] makes every hit on it deal more, from anybody", () => {
    const hit = (marked: boolean) => {
      const s = scene();
      place(s.a, 0, 6);
      place(s.b, 0, 0);
      if (marked) s.b.status.prey = { time: 3, amount: 0.15, source: s.a.id, tick: 0, slot: null } as never;
      const ev = shoot(s);
      return of(ev, "damage").find((e) => e.target === s.b.id)!.amount;
    };
    expect(hit(true)).toBeCloseTo(hit(false) * 1.15, 5);
  });

  it("the Hound's bites count toward the run", () => {
    const s = scene();
    place(s.a, 0, 5.5);
    place(s.b, 0, 0);
    shoot(s);
    // The Hound bites once: the second hit in a row.
    Object.assign(s.pet, { dead: false, respawn: 0, mode: "engage", modeTime: 5, target: s.b.id, attackTimer: 0 });
    place(s.pet, 0, 0.9);
    s.run(0.2);
    expect(hasStatus(s.b, "prey")).toBe(true);
  });
});

describe("Borza: Windlass", () => {
  const fire = (hold: boolean) => {
    const s = scene();
    // (The test ground's wood barriers stand at z = ±6.5: the lane between them is clear.)
    place(s.a, 0, 5.5);
    place(s.b, 0, -2.5);
    s.press(0, "secondary", 0, 0, { hold });
    const ev = s.run(windlass.charge!.time + 1);
    s.inputs[0]!.held = [];
    return { s, ev, hit: of(ev, "damage").find((e) => e.target === s.b.id) };
  };

  it("a tap is the shortest draw: its least damage, and no shove", () => {
    const { s, hit } = fire(false);
    expect(hit?.amount).toBeCloseTo(windlass.charge!.damage.min, 0);
    expect(s.b.z).toBeCloseTo(-2.5, 1);
  });

  it("drawn in full it hits hardest and shoves", () => {
    const { s, hit } = fire(true);
    expect(hit?.amount).toBe(windlass.charge!.full.damage);
    expect(s.b.z).toBeLessThan(-4);
  });

  it("flies as far as its wind-up shows: the reach grows with the draw, and the shot keeps the reach shown at the release", () => {
    const s = scene();
    place(s.a, 0, 5.5);
    place(s.b, 6, 5.5);
    s.press(0, "secondary", 0, -10, { hold: true });
    s.run(0.15);
    const early = chargedReach(windlass, castChargeShare(s.state, s.a))!;
    s.run(0.35);
    const shown = chargedReach(windlass, castChargeShare(s.state, s.a))!;
    expect(shown).toBeGreaterThan(early);
    expect(shown).toBeGreaterThan(windlass.charge!.range.min);
    expect(shown).toBeLessThan(windlass.range);
    s.inputs[0]!.held = [];
    s.run(TICK_DT * 2);
    const bolt = s.state.projectiles.find((p) => p.abilityId === windlass.id);
    expect(bolt?.range).toBeCloseTo(shown, 0);
  });

  it("a tap reaches no further than its shortest range", () => {
    const s = scene();
    place(s.a, -6, 3.5);
    place(s.b, -6 + windlass.charge!.range.min + 2, 3.5);
    s.press(0, "secondary", s.b.x, s.b.z);
    const ev = s.run(1.2);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id)).toHaveLength(0);
  });
});

describe("Borza: Net Bolt", () => {
  it("nets the enemy: nothing it can do until enough damage cuts it free", () => {
    const net = netBolt.onHit.status!.find((st) => st.id === "net")!;
    const s = scene();
    place(s.a, 0, 5.5);
    place(s.b, 0, 0);
    s.a.energy = rules.energy.max;
    s.press(0, "secondary", 0, 0, { ex: true });
    s.run((netBolt.castTime ?? 0) + 0.5);
    expect(hasStatus(s.b, "net")).toBe(true);
    // Walking is held.
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.run(0.4);
    expect(s.b.x).toBeCloseTo(0, 1);
    // Cut free by enough damage.
    for (let i = 0; i < 4 && hasStatus(s.b, "net"); i++) shoot(s);
    expect(hasStatus(s.b, "net")).toBe(false);
    expect(s.b.maxHp - s.b.hp).toBeGreaterThanOrEqual(net.amount! - 1e-6);
  });
});

describe("Borza: Bound", () => {
  it("leaves caltrops where she takes off: an enemy there is slowed and hurt", () => {
    const s = scene();
    place(s.a, 0, 4);
    place(s.b, 0, 5);
    s.press(0, "mobility", 0, -3);
    s.run(1);
    expect(s.a.z).toBeLessThan(-1);
    expect(hasStatus(s.b, "slow")).toBe(true);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
  });
});

describe("Borza: Cloak Toss", () => {
  it("a blow on it: its dealer is [blind], and she runs off hastened", () => {
    const s = scene("grakk");
    place(s.a, 0, 2);
    place(s.b, 0, 0.4);
    s.press(0, "q", 0, 0);
    s.run(0.15);
    s.press(1, "primary", 0, 2);
    s.run(0.5);
    expect(s.a.hp).toBe(s.a.maxHp);
    expect(hasStatus(s.b, "blind")).toBe(true);
    expect(hasStatus(s.a, "haste")).toBe(true);
  });
});

describe("Borza: Snare", () => {
  it("arms, hides from an enemy beyond its reveal range, and holds the first one to step on it", () => {
    const s = scene();
    place(s.a, 0, 8);
    place(s.b, 6, 0);
    s.press(0, "e", 0, 2);
    s.run((snare.castTime ?? 0) + TICK_DT);
    const trap = s.state.traps[0]!;
    expect(trapVisibleTo(s.state, s.b.team, trap)).toBe(true);
    s.run(snare.armTime + 0.1);
    expect(trapVisibleTo(s.state, s.b.team, trap)).toBe(false);
    // She walks onto it.
    place(s.b, 0, 2);
    const ev = s.run(0.1);
    expect(of(ev, "trapEnd").filter((e) => e.sprung)).toHaveLength(1);
    expect(statusOf(s.b, "root")?.time).toBeGreaterThan(1.1);
    expect(hasStatus(s.b, "prey")).toBe(true);
    expect(s.state.traps).toHaveLength(0);
  });

  it("two at most: a third takes the oldest away", () => {
    const s = scene();
    place(s.a, 0, 8);
    place(s.b, 12, -12);
    for (const x of [-4, 0, 4]) {
      s.a.cooldowns.e = 0;
      s.press(0, "e", x, 4);
      s.run((snare.castTime ?? 0) + 0.3);
    }
    expect(s.state.traps.map((t) => t.x)).toEqual([0, 4]);
  });
});

describe("Borza: the Hound's whistle", () => {
  it("R again while it is out sends it to a new point, and the window is a second press", () => {
    const cmd = hound.command;
    if (cmd.kind !== "pounce" || !cmd.whistle) throw new Error("expected a whistle");
    const s = scene();
    place(s.a, 0, 8);
    place(s.b, 12, -12);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -6, 2);
    s.run(0.3);
    expect(secondPressOf(s.a)?.slot).toBe("companion");
    const energy = s.a.energy;
    s.press(0, "companion", 6, 2);
    const ev = s.run(0.1);
    expect(of(ev, "companionWhistle")).toHaveLength(1);
    expect(s.pet.tx).toBeCloseTo(6, 0);
    expect(s.a.energy).toBe(energy);
    expect(secondPressOf(s.a)).toBeNull();
  });
});

describe("Borza: Pack", () => {
  it("three runners come in from the wall behind the enemy: they hit harder for their run, mark and draw it to her", () => {
    const s = scene();
    // Along a lane clear of the test ground's barriers.
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 2, 4.5);
    const lines = of(s.run(0.1), "packLines")[0]!;
    expect(lines.lines).toHaveLength(pack.count);
    // Every line starts at the wall, beyond the enemy.
    for (const l of lines.lines) expect(l.fx).toBeGreaterThan(2);
    const ev = s.run(4);
    const hits = of(ev, "damage").filter((e) => e.target === s.b.id && e.source === s.a.id);
    // One runner a target.
    expect(hits).toHaveLength(1);
    expect(hits[0]!.amount).toBeGreaterThan(pack.projectile.onHit.damage);
    expect(hits[0]!.amount).toBeLessThanOrEqual(pack.projectile.growth!.max * 1.15 + 1e-6);
    expect(of(ev, "status").some((e) => e.unit === s.b.id && e.status === "prey")).toBe(true);
    expect(of(ev, "status").some((e) => e.unit === s.b.id && e.status === "lure")).toBe(true);
  });

  it("X again turns the runners still running toward the cursor", () => {
    const s = scene();
    place(s.a, 0, 8);
    place(s.b, 12, -12);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, -2);
    s.run((pack.castTime ?? 0) + 0.2);
    expect(secondPressOf(s.a)?.slot).toBe("ultimate");
    s.press(0, "ultimate", 8, 0);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "packTurn")).toHaveLength(1);
    const runners = s.state.projectiles.filter((p) => p.abilityId === pack.id);
    expect(runners.length).toBeGreaterThan(0);
    for (const p of runners) expect((8 - p.x) * p.vx + (0 - p.z) * p.vz).toBeGreaterThan(0);
  });
});
