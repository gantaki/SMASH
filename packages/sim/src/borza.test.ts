// Borza, the huntress (docs/champions/borza.md): a run of bolts that marks the quarry (PREY), a crossbow drawn by holding
// its key (its full draw shoves and goes through) and its Barbed Bolt that bleeds, a bound that leaves caltrops, a chase
// that throws off a root and hastens her and the Hound, a jaw trap, a Hound sent and whistled on, and a circle where
// hounds burst up and chase each quarry.
import { describe, expect, it } from "vitest";
import { borza, hound, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, castChargeShare, chargedReach, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, statusOf, step, trapVisibleTo, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { secondPressOf } from "./secondPress.ts";
import { createRng } from "./rng.ts";
import { applyStatus } from "./status.ts";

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
const barbedBolt = windlass.ex!;
const bound = borza.abilities.mobility!;
const giveChase = borza.abilities.q!;
const snare = borza.abilities.e!;
const runToGround = borza.abilities.ultimate!;
if (bolt.kind !== "projectile" || !bolt.streak) throw new Error("expected the Bolt's run");
if (windlass.kind !== "projectile" || !windlass.charge) throw new Error("expected a drawn Windlass");
if (barbedBolt.kind !== "projectile") throw new Error("expected the Barbed Bolt");
if (bound.kind !== "leap" || !bound.takeoffZone) throw new Error("expected a Bound with caltrops");
if (giveChase.kind !== "buff" || !giveChase.longerNear) throw new Error("expected Give Chase");
if (snare.kind !== "trap") throw new Error("expected the Snare");
if (runToGround.kind !== "groundAoe") throw new Error("expected Run to Ground");

/** Fires the Bolt at the enemy and waits for it to land. */
function shoot(s: Scene): SimEvent[] {
  s.a.cooldowns.primary = 0;
  s.a.recovery = 0;
  s.press(0, "primary", s.b.x, s.b.z);
  return s.run((bolt.castTime ?? 0) + 0.45);
}

describe("Borza: Bolt and PREY", () => {
  it("the third bolt in a row on one enemy marks it [prey], and every third after renews it", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, 0, 0);
    shoot(s);
    shoot(s);
    expect(hasStatus(s.b, "prey")).toBe(false);
    const ev = shoot(s);
    expect(hasStatus(s.b, "prey")).toBe(true);
    expect(of(ev, "streak")).toHaveLength(1);
    // Kept up: the fourth and fifth only keep the run going, the sixth puts the mark on again before it runs out.
    let later: SimEvent[] = [];
    for (let i = 0; i < 2; i++) later = later.concat(shoot(s));
    expect(of(later, "streak")).toHaveLength(0);
    expect(hasStatus(s.b, "prey")).toBe(true);
    later = shoot(s);
    expect(of(later, "streak")).toHaveLength(1);
    expect(statusOf(s.b, "prey")?.time).toBeGreaterThan(2.5);
  });

  it("a gap longer than the run's window starts it again", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, 0, 0);
    shoot(s);
    shoot(s);
    s.run(bolt.streak!.within + 0.3);
    shoot(s);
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
    shoot(s);
    // The Hound bites once: the third hit in a row.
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
    const { s, hit, ev } = fire(false);
    expect(of(ev, "abilityFire")[0]?.fullDraw).toBeUndefined();
    expect(hit?.amount).toBeCloseTo(windlass.charge!.damage.min, 0);
    expect(s.b.z).toBeCloseTo(-2.5, 1);
  });

  it("drawn in full it hits hardest and shoves", () => {
    const { s, hit, ev } = fire(true);
    expect(of(ev, "abilityFire")[0]?.fullDraw).toBe(true);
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

describe("Borza: Barbed Bolt", () => {
  it("a fast bolt, not drawn, that leaves the enemy [bleed]ing", () => {
    const s = scene();
    place(s.a, 0, 5.5);
    place(s.b, 0, 0);
    s.a.energy = rules.energy.max;
    s.press(0, "secondary", 0, 0, { ex: true });
    s.run((barbedBolt.castTime ?? 0) + 2 * TICK_DT);
    // Not held: it flies its whole length at once, faster than the drawn bolt.
    const shot = s.state.projectiles.find((p) => p.abilityId === barbedBolt.id);
    expect(shot?.range).toBe(barbedBolt.range);
    expect(barbedBolt.speed).toBeGreaterThan(windlass.speed);
    s.run(0.3);
    expect(hasStatus(s.b, "bleed")).toBe(true);
    expect(hasStatus(s.b, "root")).toBe(false);
  });
});

describe("Borza: [bleed]", () => {
  /** What a 4-a-second bleed takes off the enemy over `seconds`, with `act` playing it meanwhile. */
  const bled = (seconds: number, act: (s: Scene) => void, foe = "pyra") => {
    const s = scene(foe);
    place(s.a, 0, 8);
    place(s.b, 0, 0);
    applyStatus({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, { id: "bleed", duration: 3, amount: 4 }, { source: s.a });
    act(s);
    const ev = s.run(seconds);
    return of(ev, "damage").filter((e) => e.target === s.b.id).reduce((n, e) => n + e.amount, 0);
  };

  it("signals the faster bleed only on damage ticks while walking", () => {
    const s = scene();
    place(s.b, 0, 0);
    applyStatus({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, { id: "bleed", duration: 3, amount: 4 }, { source: s.a });
    expect(of(s.run(0.6), "bleedStep")).toHaveLength(0);
    s.inputs[1]!.move = { x: 1, z: 0 };
    const run = s.run(0.7);
    const ticks = of(run, "damage").filter(e => e.dot && e.target === s.b.id);
    expect(ticks.length).toBeGreaterThan(1);
    expect(of(run, "bleedStep").map(e => e.unit)).toEqual(ticks.map(e => e.target));
  });

  it("ticks twice as often while its champion walks", () => {
    // (A tick on the 2 s mark lands with the last step: a little over 2 s takes it in.)
    const still = bled(2.1, () => {});
    const walking = bled(2.1, (s) => (s.inputs[1]!.move = { x: 1, z: 0 }));
    expect(still).toBeCloseTo(8, 0);
    expect(walking).toBeCloseTo(2 * still, 0);
  });

  it("a leap is not walking: it bleeds at its standing pace through the air", () => {
    const air = bled(0.5, (s) => s.press(1, "mobility", 6, 0), "borza");
    const still = bled(0.5, () => {}, "borza");
    expect(air).toBeCloseTo(still, 0);
  });

  it("a slide is not walking either, though it set off at a run (Gochu's Side Scuttle)", () => {
    const s = scene("gochu");
    place(s.a, 0, 8);
    place(s.b, 0, 0);
    s.inputs[1]!.move = { x: 0, z: -1 };
    s.run(0.3);
    expect(Math.hypot(s.b.mvx, s.b.mvz)).toBeGreaterThan(1);
    applyStatus({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, { id: "bleed", duration: 3, amount: 4 }, { source: s.a });
    s.inputs[1]!.move = { x: 0, z: 0 };
    s.press(1, "mobility", s.b.x, s.b.z - 6);
    let slid = 0;
    for (let i = 0; i < 30 && slid < 4; i++) {
      const before = statusOf(s.b, "bleed")!.tick;
      const sliding = !!s.b.scurry;
      s.run(TICK_DT);
      const after = statusOf(s.b, "bleed")!.tick;
      if (sliding && s.b.scurry && after < before) {
        // Its clock runs at the standing pace through the slide.
        expect(before - after).toBeCloseTo(TICK_DT, 5);
        slid++;
      }
    }
    expect(slid).toBeGreaterThan(0);
  });

  it("held by a root, it does not count as walking, whatever is pressed", () => {
    const rooted = bled(1.1, (s) => {
      applyStatus({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, { id: "root", duration: 2 });
      s.inputs[1]!.move = { x: 1, z: 0 };
    });
    expect(rooted).toBeCloseTo(4, 0);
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

describe("Borza: Give Chase", () => {
  const haste = (u: ChampionUnit | CompanionUnit) => statusOf(u, "haste")?.time ?? 0;

  it("throws off a root and a slow, and hastens her and her Hound", () => {
    const s = scene();
    place(s.a, 0, 4);
    place(s.b, 0, -8);
    s.a.status.root = { time: 2, total: 2, amount: 0, source: s.b.id, tick: 0, slot: null } as never;
    s.a.status.slow = { time: 2, total: 2, amount: 0.5, source: s.b.id, tick: 0, slot: null } as never;
    // The Hound out on the field, away from her.
    Object.assign(s.pet, { dead: false, respawn: 0 });
    place(s.pet, 6, -2);
    s.press(0, "q", 0, 0);
    s.run(TICK_DT * 2);
    expect(hasStatus(s.a, "root")).toBe(false);
    expect(hasStatus(s.a, "slow")).toBe(false);
    expect(haste(s.a)).toBeGreaterThan(1.3);
    expect(haste(s.a)).toBeLessThanOrEqual(1.5);
    expect(hasStatus(s.pet, "haste")).toBe(true);
  });

  it("runs longer with an enemy in [prey] near", () => {
    const s = scene();
    place(s.a, 0, 4);
    place(s.b, 0, -4);
    s.b.status.prey = { time: 3, amount: 0.15, source: s.a.id, tick: 0, slot: null } as never;
    s.press(0, "q", 0, 0);
    s.run(TICK_DT * 2);
    expect(haste(s.a)).toBeGreaterThan(2.3);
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
    expect(statusOf(s.b, "root")?.time).toBeGreaterThan(0.85);
    expect(hasStatus(s.b, "bleed")).toBe(true);
    expect(hasStatus(s.b, "prey")).toBe(false);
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

  it("is not sprung by a body in its immaterial frames, which runs on over it", () => {
    const s = scene("gochu");
    place(s.a, 0, 8);
    place(s.b, -3.5, 0);
    s.press(0, "e", 0, 0);
    s.run((snare.castTime ?? 0) + snare.armTime + 0.1);
    expect(s.state.traps).toHaveLength(1);
    // Gochu's Side Scuttle: immaterial in the middle of the way, right where the trap lies.
    s.press(1, "mobility", 3.5, 0);
    const ev = s.run(0.6);
    expect(of(ev, "trapEnd").filter((e) => e.sprung)).toHaveLength(0);
    expect(hasStatus(s.b, "root")).toBe(false);
    expect(s.state.traps).toHaveLength(1);
  });
});

describe("Borza: the Hound's whistle", () => {
  it("runs at 10 m/s on command, chases at 6.15 m/s and bites for 4 before the mark", () => {
    const s = scene();
    place(s.a, -6, 8);
    place(s.b, -6, 0);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -6, 0);
    const speed = () => {
      const { x, z } = s.pet;
      s.run(TICK_DT);
      return Math.hypot(s.pet.x - x, s.pet.z - z) / TICK_DT;
    };
    s.run(0.3);
    expect(s.pet.mode).toBe("go");
    expect(s.a.cooldowns.companion).toBeCloseTo(12 - 0.3, 1);
    expect(speed()).toBeCloseTo(10);
    const hits = of(s.run(0.8), "damage").filter((e) => e.target === s.b.id);
    expect(s.pet.mode).toBe("engage");
    expect(hits[0]?.amount).toBeCloseTo(4 + s.pet.run);
    place(s.b, s.pet.x, s.pet.z - 3);
    expect(speed()).toBeCloseTo(6.15);
    const bites = of(s.run(1.5), "damage").filter((e) => e.target === s.b.id);
    expect(bites[0]?.amount).toBe(4);
  });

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

  it("is not blown while she is stunned: the window waits", () => {
    const s = scene();
    place(s.a, 0, 8);
    place(s.b, 12, -12);
    s.a.energy = rules.energy.max;
    s.press(0, "companion", -6, 2);
    s.run(0.3);
    applyStatus({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.a, { id: "stun", duration: 0.3 });
    s.press(0, "companion", 6, 2);
    const ev = s.run(0.1);
    expect(of(ev, "companionWhistle")).toHaveLength(0);
    expect(s.pet.tx).not.toBeCloseTo(6, 0);
    expect(secondPressOf(s.a)?.slot).toBe("companion");
  });
});

describe("Borza: Run to Ground", () => {
  const hunt = () => {
    const s = scene();
    place(s.a, -6, 13);
    place(s.b, -6, 6);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", s.b.x, s.b.z);
    s.run(1.2);
    expect(statusOf(s.b, "maul")?.hound).toBeDefined();
    return s;
  };

  it("a runner on open ground can escape after fear without spending a movement ability", () => {
    const s = hunt();
    s.inputs[1]!.move = { x: 0, z: -1 };
    const hits = of(s.run(3), "damage").filter((e) => e.target === s.b.id);
    expect(hits).toHaveLength(3);
    expect(hasStatus(s.b, "maul")).toBe(false);
  });

  it("a blink leaves the hound behind, and catching up never pays out missed bites", () => {
    const s = hunt();
    s.run(1.4);
    expect(hasStatus(s.b, "fear")).toBe(false);
    s.press(1, "mobility", -6, -8);
    const missed = s.run(0.5);
    expect(s.b.z).toBeCloseTo(-8);
    expect(statusOf(s.b, "maul")!.hound!.z).toBeGreaterThan(s.b.z + 2);
    expect(of(missed, "damage")).toHaveLength(0);
    const caught = of(s.run(1.1), "damage").filter((e) => e.target === s.b.id);
    expect(caught).toHaveLength(2);
    expect(caught[0]?.amount).toBeCloseTo(4 * 1.15);
  });

  it("cannot follow a blink through the concrete wall or bite from the other side", () => {
    const s = scene();
    place(s.a, 3, 0);
    place(s.b, 6, 0);
    const maul = runToGround.onHit.status!.find((st) => st.id === "maul")!;
    applyStatus({ state: s.state, events: [], rng: createRng(1), dt: TICK_DT }, s.b, maul, { source: s.a });
    s.press(1, "mobility", 10, 0);
    const ev = s.run(1.5);
    expect(s.b.x).toBeGreaterThan(8);
    expect(statusOf(s.b, "maul")!.hound!.x).toBeLessThan(8);
    expect(of(ev, "damage")).toHaveLength(0);
  });

  it("after the delay, a marked enemy runs in fear and the hound keeps biting if it stays close", () => {
    const s = scene();
    place(s.a, 0, 6);
    place(s.b, 0, 0);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    s.run((runToGround.castTime ?? 0) + runToGround.delay * 0.5);
    // Not yet: the circle is still on the floor.
    expect(hasStatus(s.b, "fear")).toBe(false);
    s.run(runToGround.delay * 0.5 + 0.1);
    expect(hasStatus(s.b, "fear")).toBe(true);
    expect(hasStatus(s.b, "prey")).toBe(true);
    expect(hasStatus(s.b, "maul")).toBe(true);
    const hp = s.b.hp;
    const z = s.b.z;
    s.run(1.5);
    // It ran away from her (she stands at +z), bitten as it went.
    expect(s.b.z).toBeLessThan(z - 1);
    expect(hp - s.b.hp).toBeCloseTo(3 * 4 * 1.15);
    s.run(2);
    expect(hasStatus(s.b, "maul")).toBe(false);
    // About the whole bite, its [prey] counted.
    const maul = runToGround.onHit.status!.find((st) => st.id === "maul")!;
    expect(hp - s.b.hp).toBeGreaterThan(maul.amount! * maul.duration * 0.8);
    expect(hp - s.b.hp).toBeLessThanOrEqual(maul.amount! * maul.duration * 1.15 + 1e-6);
  });
});
