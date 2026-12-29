// Trill, the cricket fiddler (docs/champions/trill.md): a quick tempo support. Notes that put time on the enemy's
// cooldowns and take it off a friend's, a heal on charges that has to be landed, a leap that hastens (and its EX that
// shoves as it takes off), a shield the cursor puts on a friend, a shot that slows legs and buttons, a Fork that hums
// and pulses, and a wave that stops the enemy's cooldowns. His first kit (a Note through friends, the Encore, a round
// Allegro and Presto, the Fermata dome, the Da Capo undo) is on the shelf (testKinds.ts) and tested here, lent to him.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pyra, rules, trill, tuningFork, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, effigyOf, createMatch, emptyInput, hasStatus, statusOf, step, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { hurt, restore } from "./combat.ts";
import { ringCompanion } from "./companions.ts";
import { applyStatus } from "./status.ts";
import { tonesOf } from "./melody.ts";
import { DA_CAPO_WORTH, daCapo, encoreShot as encore, fermata, lend, passNote, roundAllegro } from "./testKinds.ts";

interface Scene {
  state: MatchState;
  /** Trill (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  /** Trill's ally (team 0), in a 2v2; undefined in a duel. */
  ally?: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** Trill (slot 0) against `foe`, with `ally` beside him in a 2v2 when given; everyone human and standing still. */
function scene(foe = "grakk", ally?: string): Scene {
  const players = [
    { champion: "trill", controller: "human" as const },
    { champion: foe, controller: "human" as const },
    ...(ally
      ? [
          { champion: ally, controller: "human" as const },
          { champion: "cairn", controller: "human" as const },
        ]
      : []),
  ];
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players });
  const inputs = players.map(() => emptyInput());
  const a = championOfTeam(state, 0);
  const s: Scene = {
    state,
    a,
    b: state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 1)!,
    ally: ally ? state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 2) : undefined,
    pet: companionOf(state, a)!,
    inputs,
    press(who, slot, x, z, ex = false) {
      inputs[who]!.press = [slot];
      inputs[who]!.aim = { x, z };
      inputs[who]!.ex = ex ? [slot] : [];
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
  // In a 2v2 the second enemy is put far away, out of everything.
  if (ally) {
    const far = state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!;
    place(far, -12, -8);
  }
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((sum, e) => sum + e.amount, 0);

const note = trill.abilities.primary!;
const aria = trill.abilities.secondary!;
const arpeggio = aria.ex!;
const flutter = trill.abilities.mobility!;
const sforzando = flutter.ex!;
const allegro = trill.abilities.q!;
const tacet = trill.abilities.e!;
const ritardando = trill.abilities.ultimate!;
const presto = roundAllegro.ex!;
const fork = tuningFork.command;
if (note.kind !== "projectile" || !note.melody || aria.kind !== "projectile" || !aria.jump || !aria.chord || arpeggio.kind !== "projectile" || !arpeggio.jump?.chain || flutter.kind !== "leap" || sforzando.kind !== "leap" || allegro.kind !== "buff" || tacet.kind !== "projectile" || ritardando.kind !== "projectile" || presto.kind !== "buff" || fork.kind !== "fork") {
  throw new Error("Trill's kit changed shape: these tests are written for a shot, a chord that jumps, a leap, a buff, a shot, a wave and a fork");
}
const tempo = fork.aura.status.find((st) => st.id === "tempo")!;
const lento = fermata.status.find((st) => st.id === "lento")!;
const shove = fork.pulse.onHit.knockback!;

/** For the describe it is called in: Trill plays `spec` (a shelved ability, testKinds.ts) on `slot`. */
function shelved(slot: AbilitySlot, spec: Parameters<typeof lend>[2]): void {
  let back = () => {};
  beforeAll(() => {
    back = lend("trill", slot, spec);
  });
  afterAll(() => back());
}

/** The enemy Grakk plants his Standard at (x, z), stepping up to it for the time that takes: an enemy's companion that stands still. */
function plantStandard(s: Scene, x: number, z: number): CompanionUnit {
  const stood = { x: s.b.x, z: s.b.z };
  place(s.b, x, z + 2);
  s.b.energy = rules.energy.max;
  s.press(1, "companion", x, z);
  s.run(1);
  place(s.b, stood.x, stood.z);
  const standard = companionOf(s.state, s.b)!;
  expect(Math.hypot(standard.x - x, standard.z - z)).toBeLessThan(0.3);
  expect(standard.dead).toBe(false);
  return standard;
}

/** Throws the Fork to (x, z) and waits until it stands there. */
function standFork(s: Scene, x: number, z: number): void {
  s.a.energy = rules.energy.max;
  s.press(0, "companion", x, z);
  s.run(0.8);
  expect(s.pet.dead).toBe(false);
  expect(s.pet.mode).toBe("stand");
  expect(Math.hypot(s.pet.x - x, s.pet.z - z)).toBeLessThan(0.3);
}

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3] (its face at x = 7.65); the line z = 4.5 from
// x = -11 to x = 6 is clear.

describe("Note: time on the enemy's cooldowns, time off a friend's", () => {
  it("an enemy it hits waits longer for what is running; what is ready stays ready", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 0, 4.5);
    Object.assign(s.b.cooldowns, { q: 5, companion: 8 });
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(1);
    expect(damageTo(ev, s.b)).toBe(11);
    expect(s.b.cooldowns.q).toBeCloseTo(5 - 1 + note.onHit.delaysCooldowns!, 5);
    // The command is not one of the buttons it reaches; a ready button is not put back on a cooldown.
    expect(s.b.cooldowns.companion).toBeCloseTo(8 - 1, 5);
    expect(s.b.cooldowns.mobility).toBe(0);
  });

  it("stops on an ally and takes time off their running cooldowns; the enemy behind is not hit", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -8, 4.5);
    place(s.ally!, -5, 4.5);
    place(s.b, 0, 4.5);
    Object.assign(s.ally!.cooldowns, { secondary: 5, q: 3, companion: 8 });
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(1);
    expect(of(ev, "throughAlly").map((e) => e.unit)).toEqual([s.ally!.id]);
    expect(s.ally!.cooldowns.secondary).toBeCloseTo(5 - 1 - note.allyCooldown!, 5);
    expect(s.ally!.cooldowns.q).toBeCloseTo(3 - 1 - note.allyCooldown!, 5);
    expect(s.ally!.cooldowns.companion).toBeCloseTo(8 - 1, 5);
    expect(damageTo(ev, s.ally!)).toBe(0);
    expect(damageTo(ev, s.b)).toBe(0);
    expect(s.state.projectiles).toHaveLength(0);
  });
});

describe("a Note that flies on through friends (shelved)", () => {
  shelved("primary", passNote);

  it("through an ally, takes half a second off each of their running cooldowns, once a note, and flies on to the enemy", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -8, 4.5);
    place(s.ally!, -5, 4.5);
    place(s.b, 0, 4.5);
    Object.assign(s.ally!.cooldowns, { secondary: 5, q: 3, companion: 8 });
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(1);
    expect(of(ev, "throughAlly").map((e) => e.unit)).toEqual([s.ally!.id]);
    // A second of waiting, and the note's half second on the cooldown buttons only.
    expect(s.ally!.cooldowns.secondary).toBeCloseTo(5 - 1 - passNote.allyCooldown, 5);
    expect(s.ally!.cooldowns.q).toBeCloseTo(3 - 1 - passNote.allyCooldown, 5);
    expect(s.ally!.cooldowns.companion).toBeCloseTo(8 - 1, 5);
    expect(s.ally!.cooldowns.mobility).toBe(0);
    expect(damageTo(ev, s.ally!)).toBe(0);
    expect(damageTo(ev, s.b)).toBe(passNote.onHit.damage);
  });
});

describe("the Fork rung by a Note", () => {
  it("rings his standing Fork and flies on: the pulse hurts and throws back the enemy near the Fork, and the note still hits", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 6, -10);
    standFork(s, -3, 4.5);
    place(s.b, -1, 4.5);
    s.press(0, "primary", -1, 4.5);
    const ev = s.run(1.2);
    expect(of(ev, "companionPulse")).toHaveLength(1);
    expect(damageTo(ev, s.b)).toBe(fork.pulse.onHit.damage + note.onHit.damage);
    // Thrown straight away from the Fork.
    expect(s.b.x).toBeCloseTo(-1 + shove.distance, 1);
    expect(s.b.z).toBeCloseTo(4.5, 1);
    expect(s.pet.dead).toBe(false);
  });

  it("the pulse reaches nobody beyond its radius, and a Fork still in the air is not rung", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, -3 + fork.pulse.radius + 1.5, 4.5);
    standFork(s, -3, 4.5);
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(note.castTime! + 0.3);
    expect(of(ev, "companionPulse")).toHaveLength(1);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id && e.amount === fork.pulse.onHit.damage)).toHaveLength(0);
    // Still in the air on its way somewhere (thrown again), it is not rung, whatever its pause says.
    s.run(fork.pulse.cooldown);
    s.pet.mode = "go";
    const ctx = ctxOf(s.state);
    expect(ringCompanion(ctx, s.a)).toBe(false);
    s.pet.mode = "stand";
    expect(ringCompanion(ctx, s.a)).toBe(true);
    expect(ringCompanion(ctx, s.a)).toBe(false);
  });

  it("the Fork pulses at most once per its cooldown, however many notes pass through it", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 6, -10);
    standFork(s, -3, 4.5);
    const ev: SimEvent[] = [];
    // Three notes about as fast as she plays them (a note takes its wind-up and its cooldown): one pulse.
    const beat = note.castTime! + note.cooldown + 0.05;
    for (let k = 0; k < 3; k++) {
      s.press(0, "primary", 0, 4.5);
      ev.push(...s.run(beat));
    }
    expect(of(ev, "companionPulse")).toHaveLength(1);
    // The next one, after the pause: a second pulse.
    s.press(0, "primary", 0, 4.5);
    ev.push(...s.run(beat));
    expect(of(ev, "companionPulse")).toHaveLength(2);
    expect(fork.pulse.cooldown).toBe(1.5);
  });

  it("the pulse is a shove like any other: into a wall it is a slam", () => {
    const s = scene();
    place(s.a, 1, 2);
    place(s.b, 6, -10);
    standFork(s, 5, 2);
    // A step in front of the concrete wall at x = 8.
    place(s.b, 6.7, 2);
    s.press(0, "primary", 6.7, 2);
    const ev = s.run(0.8);
    expect(of(ev, "companionPulse")).toHaveLength(1);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(hasStatus(s.b, "stun") || of(ev, "statusEnd").some((e) => e.unit === s.b.id && e.status === "stun")).toBe(true);
    expect(damageTo(ev, s.b)).toBeGreaterThanOrEqual(fork.pulse.onHit.damage + rules.slam.damage);
  });
});

describe("the Fork: a hum that speeds his side's cooldowns", () => {
  it("stands for its time, puts tempo on Trill and his ally inside its hum and on nobody outside, and leaves", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -6 + fork.aura.radius + 3, 4.5);
    place(s.b, -4, 4.5);
    standFork(s, -5, 4.5);
    s.run(0.2);
    expect(statusOf(s.a, "tempo")?.amount).toBe(tempo.amount);
    expect(hasStatus(s.ally!, "tempo")).toBe(false);
    // The enemy standing right beside it gets nothing.
    expect(hasStatus(s.b, "tempo")).toBe(false);
    place(s.ally!, -4, 5.5);
    s.run(0.6);
    expect(hasStatus(s.ally!, "tempo")).toBe(true);
    // Out of the hum, it is over within the status's own length.
    place(s.ally!, -6 + fork.aura.radius + 3, 4.5);
    s.run(tempo.duration + 0.05);
    expect(hasStatus(s.ally!, "tempo")).toBe(false);
    s.run(fork.duration);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(0);
    s.run(tempo.duration + 0.05);
    expect(hasStatus(s.a, "tempo")).toBe(false);
  });

  it("under tempo a cooldown runs that much faster", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    standFork(s, -5, 4.5);
    s.run(0.1);
    s.a.cooldowns.e = 5;
    s.run(1);
    expect(s.a.cooldowns.e).toBeCloseTo(5 - (1 + tempo.amount!), 5);
  });

  it("can be shot down, and then cannot be thrown for a while", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    standFork(s, -3, 4.5);
    hurt(ctxOf(s.state), s.pet, tuningFork.hp, s.b);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(rules.companion.respawn);
  });
});

describe("Encore: a shot allies catch, and enemies take (shelved)", () => {
  shelved("secondary", encore);

  /** Pyra, Trill's ally at (-3, 4.5), uses her Flame Shield and then blinks a step: mobility is the button she used last. */
  function allyUsesTwo(s: Scene): void {
    place(s.a, -8, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, 6, -10);
    s.press(2, "q", -3, 6);
    s.run(0.2);
    s.press(2, "mobility", -2, 4.5);
    s.run(0.6);
    expect(s.ally!.recent).toEqual(["mobility", "q"]);
    expect(s.ally!.cooldowns.mobility).toBeGreaterThan(0);
    expect(s.ally!.cooldowns.q).toBeGreaterThan(0);
  }

  it("gives the ally it reaches the button they used last, and nothing else", () => {
    const s = scene("grakk", "pyra");
    allyUsesTwo(s);
    s.press(0, "secondary", s.ally!.x, s.ally!.z);
    const ev = s.run(1);
    expect(of(ev, "encore")).toMatchObject([{ unit: s.ally!.id, by: s.a.id, slot: "mobility" }]);
    expect(s.ally!.cooldowns.mobility).toBe(0);
    expect(s.ally!.cooldowns.q).toBeGreaterThan(pyra.abilities.q!.cooldown - 3);
    // His own button is on its whole cooldown: there was something to give back.
    expect(s.a.cooldowns.secondary).toBeGreaterThan(encore.cooldown - 1.1);
    expect(of(ev, "damage")).toEqual([]);
  });

  it("the button that came back by itself is passed over: the latest one still on cooldown is given back", () => {
    const s = scene("grakk", "pyra");
    allyUsesTwo(s);
    s.ally!.cooldowns.mobility = 0;
    s.press(0, "secondary", s.ally!.x, s.ally!.z);
    const ev = s.run(1);
    expect(of(ev, "encore")).toMatchObject([{ unit: s.ally!.id, slot: "q" }]);
    expect(s.ally!.cooldowns.q).toBe(0);
  });

  it("with nothing to give back, his Encore is on its short cooldown instead", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -8, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, 6, -10);
    // The basic attack and the command do not count: they are never given back.
    Object.assign(s.ally!.cooldowns, { primary: 0.3, companion: 9 });
    s.press(0, "secondary", -3, 4.5);
    const ev = s.run(0.7);
    expect(of(ev, "encore")).toMatchObject([{ unit: s.ally!.id, slot: null }]);
    expect(s.a.cooldowns.secondary).toBeLessThanOrEqual(encore.emptyCooldown);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(encore.emptyCooldown - 0.5);
    expect(s.ally!.cooldowns.companion).toBeGreaterThan(8);
  });

  it("an enemy in its way takes the blow: damage, the slow, and its button goes on the shorter cooldown; the ally behind gets nothing", () => {
    const s = scene("grakk", "pyra");
    allyUsesTwo(s);
    place(s.b, -5.5, 4.5);
    const hp = s.b.hp;
    s.press(0, "secondary", s.ally!.x, s.ally!.z);
    const ev = s.run(1);
    expect(of(ev, "encore")).toEqual([]);
    expect(hp - s.b.hp).toBe(encore.onEnemy!.onHit.damage);
    expect(hasStatus(s.b, "slow")).toBe(true);
    expect(s.ally!.cooldowns.mobility).toBeGreaterThan(0);
    expect(s.a.cooldowns.secondary).toBeLessThanOrEqual(encore.onEnemy!.cooldown);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(encore.onEnemy!.cooldown - 1.1);
  });

  it("thrown at nobody, it gives nothing back and the button is on its whole cooldown", () => {
    const s = scene("grakk", "pyra");
    allyUsesTwo(s);
    s.press(0, "secondary", -8, 12);
    const ev = s.run(1.2);
    expect(of(ev, "encore")).toEqual([]);
    expect(s.ally!.cooldowns.mobility).toBeGreaterThan(0);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(encore.cooldown - 1.3);
  });

  it("caught by his own Fork, it gives back his own last button, never the Encore itself, and ends there", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -8, 4.5);
    // His ally stands further along the same line, waiting on a button: the Fork is in the way and takes the shot.
    place(s.ally!, -1, 4.5);
    place(s.b, 6, -10);
    s.ally!.recent = ["q"];
    s.ally!.cooldowns.q = 8;
    s.press(0, "e", -8, 10);
    s.run(0.5);
    s.press(0, "q", -8, 10);
    s.run(0.1);
    expect(s.a.recent).toEqual(["q", "e"]);
    standFork(s, -5, 4.5);
    s.press(0, "secondary", -1, 4.5);
    const ev = s.run(1);
    expect(of(ev, "encore")).toMatchObject([{ unit: s.a.id, by: s.a.id, slot: "q" }]);
    expect(s.a.cooldowns.q).toBe(0);
    expect(s.a.cooldowns.e).toBeGreaterThan(0);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(encore.emptyCooldown);
    expect(s.a.recent[0]).toBe("secondary");
    // The ally behind the Fork got nothing.
    expect(s.ally!.cooldowns.q).toBeGreaterThan(4);
  });

  it("through the Fork with nothing of his on cooldown but the Encore: the short cooldown", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 6, -10);
    standFork(s, -5, 4.5);
    s.press(0, "secondary", -5, 4.5);
    const ev = s.run(0.7);
    expect(of(ev, "encore")).toMatchObject([{ unit: s.a.id, slot: null }]);
    expect(s.a.cooldowns.secondary).toBeLessThanOrEqual(encore.emptyCooldown);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(0);
  });
});

describe("a tune: notes that land in a row, and the chord that plays them", () => {
  const { tones, within } = note.melody!;
  /** A note takes its wind-up and its cooldown. */
  const beat = note.castTime! + note.cooldown + 0.05;
  const lane = (foe = "grakk", ally?: string) => {
    const s = scene(foe, ally);
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    if (s.ally) place(s.ally, 4, -9);
    return s;
  };
  /** `n` notes at (x, z), one after another. */
  const play = (s: Scene, n: number, x = 0, z = 4.5): SimEvent[] => {
    const ev: SimEvent[] = [];
    for (let k = 0; k < n; k++) {
      s.press(0, "primary", x, z);
      ev.push(...s.run(beat));
    }
    return ev;
  };

  it("every hit in a row is a tone, up to the most that count; the tune goes on past them", () => {
    const s = lane();
    expect(tonesOf(s.a)).toBe(0);
    const ev = play(s, tones + 2);
    expect(of(ev, "tone").map((e) => e.hits)).toEqual([1, 2, 3, 4, 5]);
    expect(of(ev, "tone").every((e) => e.unit === s.a.id && e.target === s.b.id)).toBe(true);
    expect(tonesOf(s.a)).toBe(tones);
  });

  it("an ally, the orb and an enemy's companion are hits too", () => {
    const s = lane("grakk", "pyra");
    place(s.ally!, -3, 4.5);
    expect(of(play(s, 1), "tone").map((e) => e.target)).toEqual([s.ally!.id]);
    place(s.ally!, 4, -9);
    place(s.b, 6, -10);
    place(s.b, -2, -1);
    const standard = plantStandard(s, -2, 4.5);
    place(s.b, 6, -10);
    s.a.melody.time = within;
    expect(of(play(s, 1, -2), "tone").map((e) => e.target)).toEqual([standard.id]);
    standard.dead = true;
    Object.assign(s.state.orb, { alive: true, x: 0, z: 4.5, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    expect(of(play(s, 1), "tone")).toMatchObject([{ target: -1, hits: 3 }]);
  });

  it("a note that lands on nobody ends it: past the enemy, and on a raised shield", () => {
    const s = lane();
    play(s, 2);
    const miss = [...play(s, 1, -6, 11), ...s.run(0.3)];
    expect(of(miss, "melodyEnd")).toMatchObject([{ unit: s.a.id, tones: 2 }]);
    expect(tonesOf(s.a)).toBe(0);
    play(s, 1);
    expect(tonesOf(s.a)).toBe(1);
    s.press(1, "q", s.a.x, s.a.z);
    s.run(0.15);
    expect(of(play(s, 1), "tone")).toHaveLength(0);
    expect(tonesOf(s.a)).toBe(0);
  });

  it("a note that rings the Fork and hits nobody is neither a tone nor a miss", () => {
    const s = lane();
    s.a.melody = { hits: 2, time: within };
    place(s.b, 6, -10);
    standFork(s, -3, 4.5);
    s.a.melody.time = within;
    const ev = play(s, 1);
    expect(of(ev, "companionPulse")).toHaveLength(1);
    expect(of(ev, "tone")).toHaveLength(0);
    expect(tonesOf(s.a)).toBe(2);
  });

  it("too long without a hit ends it, though not through the wind-up of the chord", () => {
    const s = lane();
    play(s, 2);
    s.a.melody.time = 0.1;
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(aria.castTime! + 0.05);
    expect(of(ev, "chord")).toMatchObject([{ unit: s.a.id, tones: 2 }]);
    play(s, 1);
    expect(of(s.run(within + 0.1), "melodyEnd")).toHaveLength(1);
  });

  it("Aria plays the tones held, harder and healing more for each, and spends them", () => {
    for (const held of [0, 1, tones, tones + 4]) {
      const s = lane("grakk", "pyra");
      place(s.ally!, 1, 2.5);
      hurt(ctxOf(s.state), s.ally!, 38, s.b);
      const hp = s.ally!.hp;
      s.a.melody = { hits: held, time: within };
      s.press(0, "secondary", 0, 4.5);
      const ev = s.run(1);
      const n = Math.min(held, tones);
      expect(damageTo(ev, s.b)).toBe(aria.onHit.damage + aria.chord!.damage * n);
      expect(s.ally!.hp).toBe(hp + aria.allyHeal! + aria.chord!.heal * n);
      expect(s.a.melody.hits).toBe(0);
    }
    // The full chord is on the budget of an RMB that carries a status (GAME_DESIGN §5 "RMB is the heavy hit").
    const full = aria.onHit.damage + aria.chord!.damage * tones;
    expect(full).toBeGreaterThanOrEqual(18);
    expect(full).toBeLessThanOrEqual(24);
  });
});

describe("Arpeggio (EX): an Aria that jumps on, weaker each time", () => {
  const { hits, damageLoss, healLoss, time } = arpeggio.jump!.chain!;
  const dmg = arpeggio.onHit.damage;
  const heals = arpeggio.allyHeal!;
  const cast = (s: Scene, x = 0, z = 4.5): SimEvent[] => {
    s.a.energy = rules.energy.exCost;
    s.press(0, "secondary", x, z, true);
    return s.run(arpeggio.castTime! + 8 / arpeggio.speed + time * hits + 0.1);
  };

  it("enemy, friend, enemy: each landing a jump's time after the last and that much weaker", () => {
    const s = scene("grakk", "pyra");
    const other = s.state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!;
    place(s.a, -7, 4.5);
    place(s.b, 0, 4.5);
    place(s.ally!, 2, 1.5);
    place(other, 2, -2.5);
    hurt(ctxOf(s.state), s.ally!, 38, s.b);
    const hp = s.ally!.hp;
    const ev = cast(s);
    expect(of(ev, "chainHit").map((e) => [e.target, e.hit, e.ally])).toEqual([[s.b.id, 1, false], [s.ally!.id, 2, true], [other.id, 3, false]]);
    expect(damageTo(ev, s.b)).toBe(dmg);
    expect(s.ally!.hp).toBe(hp + heals - healLoss);
    expect(damageTo(ev, other)).toBe(dmg - 2 * damageLoss);
    expect(statusOf(s.ally!, "tempo")).toBeTruthy();
    expect(statusOf(other, "lento")).toBeTruthy();
    expect(s.a.energy).toBeLessThan(rules.energy.exCost);
    expect(s.state.projectiles).toHaveLength(0);
  });

  it("alone with an enemy it goes to him and back to them, landing one after another", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, 0, 4.5);
    hurt(ctxOf(s.state), s.a, 38, s.b);
    const hp = s.a.hp;
    s.a.energy = rules.energy.exCost;
    s.press(0, "secondary", 0, 4.5, true);
    const at: number[] = [];
    const all: SimEvent[] = [];
    for (let i = 0; i < 1.4 / TICK_DT; i++) {
      const ev = s.run(TICK_DT);
      if (of(ev, "chainHit").length) at.push(i);
      all.push(...ev);
    }
    expect(of(all, "chainHit").map((e) => e.target)).toEqual([s.b.id, s.a.id, s.b.id]);
    expect(damageTo(all, s.b)).toBe(dmg + dmg - 2 * damageLoss);
    expect(s.a.hp).toBe(hp + heals - healLoss);
    for (let k = 1; k < at.length; k++) expect(Math.abs((at[k]! - at[k - 1]!) * TICK_DT - time)).toBeLessThanOrEqual(TICK_DT * 1.5);
  });

  it("with no champion of the other side near it takes the orb and an enemy's companion, each once", () => {
    const s = scene();
    place(s.b, 2, -4);
    const standard = plantStandard(s, 1, 2.5);
    place(s.a, -8, 4.5);
    place(s.b, 0, 4.5);
    Object.assign(s.state.orb, { alive: true, x: 3, z: 6, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    const ev = cast(s);
    const order = of(ev, "chainHit").map((e) => e.target);
    expect(order[0]).toBe(s.b.id);
    expect([...order].sort((a, b) => a - b)).toEqual([-1, s.b.id, standard.id].sort((a, b) => a - b));
  });

  it("beside Tenebra it takes her effigy for an enemy: what lands on the doll is done to its victim, and it goes on", () => {
    const s = scene("grakk", "wick");
    place(s.a, -8, 4.5);
    place(s.ally!, -8, 8);
    place(s.b, -3, 4.5);
    s.ally!.energy = rules.energy.max;
    s.press(2, "ultimate", s.b.x, s.b.z);
    s.run(0.7);
    const doll = effigyOf(s.state, s.ally!)!;
    expect(doll.dead).toBe(false);
    expect(doll.target).toBe(s.b.id);
    // Nobody but the doll near the enemy: the two on his side stand out of the chord's reach.
    place(s.b, 0, 4.5);
    place(doll, 2, 1.5);
    place(s.ally!, -9, -2);
    const ev = cast(s);
    expect(of(ev, "chainHit").map((e) => [e.target, e.ally])).toEqual([[s.b.id, false], [doll.id, false]]);
    // The chord's own blow, and the share of the second the doll passes on.
    expect(damageTo(ev, s.b)).toBeGreaterThan(dmg);
  });

  it("comes back to him in the middle of a leap of his own: help still lands on whom nothing hurts", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, 0, 4.5);
    hurt(ctxOf(s.state), s.a, 38, s.b);
    const hp = s.a.hp;
    s.a.energy = rules.energy.exCost;
    s.press(0, "secondary", 0, 4.5, true);
    s.run(arpeggio.castTime! + 0.05);
    s.a.recovery = 0;
    s.press(0, "mobility", -4, 7);
    const ev = s.run(0.35);
    expect(s.a.leap).not.toBeNull();
    expect(of(ev, "chainHit").map((e) => e.target)).toContain(s.a.id);
    expect(s.a.hp).toBe(hp + heals - healLoss);
  });

  it("its tones are in every landing", () => {
    const s = scene();
    place(s.a, -4, 4.5);
    place(s.b, 0, 4.5);
    s.a.melody = { hits: 3, time: 3 };
    const plus = 3 * arpeggio.chord!.damage;
    expect(damageTo(cast(s), s.b)).toBe(2 * (dmg + plus) - 2 * damageLoss);
  });

  it("a wall and a maw on the way do not stop a jump, a leap out of it does", () => {
    const s = scene("gulp", "pyra");
    // The concrete wall at x = 8 between the friend and the enemy.
    place(s.a, 1, 2);
    place(s.ally!, 6.5, 2);
    place(s.b, 9.5, 2);
    s.b.face = -Math.PI / 2;
    s.a.energy = rules.energy.exCost;
    s.press(0, "secondary", 6.5, 2, true);
    s.press(1, "q", 0, 2);
    const ev = s.run(1.2);
    expect(of(ev, "chainHit").map((e) => e.target).slice(0, 2)).toEqual([s.ally!.id, s.b.id]);
    // It is a shot, not a blow: the open mouth answers nobody.
    expect(of(ev, "mawBlock")).toHaveLength(0);

    const t = scene("grakk", "pyra");
    place(t.a, -6, 4.5);
    place(t.ally!, -2, 4.5);
    place(t.b, 0, 2.5);
    t.a.energy = rules.energy.exCost;
    t.press(0, "secondary", -2, 4.5, true);
    let hopped = false;
    const all: SimEvent[] = [];
    for (let i = 0; i < 1.4 / TICK_DT; i++) {
      if (!hopped && t.state.projectiles.some((p) => p.hop)) {
        hopped = true;
        t.press(1, "mobility", 6, -4);
      }
      all.push(...t.run(TICK_DT));
    }
    expect(hopped).toBe(true);
    expect(of(all, "chainHit")).toHaveLength(1);
    expect(damageTo(all, t.b)).toBe(0);
    expect(t.state.projectiles).toHaveLength(0);
  });
});

describe("Aria: a chord that strikes one side and jumps to the other", () => {
  const tempoOf = aria.throughAlly!.find((st) => st.id === "tempo")!;
  const lentoOf = aria.onHit.status!.find((st) => st.id === "lento")!;
  /** From the press until a chord thrown `far` meters has landed. */
  const flight = (far: number) => aria.castTime! + far / aria.speed + 0.1;

  it("off an enemy: its blow and lento, then on to the most hurt friend within its jump, who heals and gets tempo", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    place(s.ally!, 1, 2.5);
    const ctx = ctxOf(s.state);
    hurt(ctx, s.a, 10, s.b);
    hurt(ctx, s.ally!, 30, s.b);
    const hpA = s.a.hp;
    const hpAlly = s.ally!.hp;
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(flight(6));
    expect(damageTo(ev, s.b)).toBe(aria.onHit.damage);
    expect(statusOf(s.b, "lento")?.amount).toBe(lentoOf.amount);
    expect(of(ev, "shotJump")).toMatchObject([{ from: s.b.id, to: s.ally!.id, ally: true, abilityId: aria.id }]);
    expect(s.ally!.hp).toBe(hpAlly + aria.allyHeal!);
    expect(statusOf(s.ally!, "tempo")?.amount).toBe(tempoOf.amount);
    // Further from the enemy than its jump, and less hurt: he gets nothing.
    expect(s.a.hp).toBe(hpA);
    expect(hasStatus(s.a, "tempo")).toBe(false);
  });

  it("a Double passes for a champion: struck, it jumps on as it would off her, so it tells nobody which is which", () => {
    const s = scene("feint");
    s.b.energy = rules.energy.max;
    s.press(1, "companion", s.b.x, s.b.z + 2);
    s.run(1);
    const double = companionOf(s.state, s.b)!;
    expect(double.dead).toBe(false);
    place(s.b, 10, -8);
    place(double, 0, 4.5);
    place(s.a, -4, 4.5);
    hurt(ctxOf(s.state), s.a, 30, s.b);
    const hp = s.a.hp;
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(flight(4));
    expect(of(ev, "shotJump")).toMatchObject([{ from: double.id, to: s.a.id, ally: true }]);
    expect(s.a.hp).toBe(hp + aria.allyHeal!);
  });

  it("he is a friend of his own: the most hurt one within its jump, it comes back to him", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -3, 4.5);
    place(s.b, 1, 4.5);
    place(s.ally!, 2, 2.5);
    const ctx = ctxOf(s.state);
    hurt(ctx, s.a, 30, s.b);
    hurt(ctx, s.ally!, 10, s.b);
    const hpA = s.a.hp;
    s.press(0, "secondary", 1, 4.5);
    const ev = s.run(flight(4));
    expect(of(ev, "shotJump")).toMatchObject([{ from: s.b.id, to: s.a.id, ally: true }]);
    expect(s.a.hp).toBe(hpA + aria.allyHeal!);
    expect(hasStatus(s.a, "tempo")).toBe(true);
  });

  it("stopped on a friend: they heal and get tempo, and it jumps on to the nearest enemy within its jump", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -2, 4.5);
    place(s.b, -2, 2);
    hurt(ctxOf(s.state), s.ally!, 30, s.b);
    const hpAlly = s.ally!.hp;
    s.press(0, "secondary", 3, 4.5);
    const ev = s.run(flight(4));
    expect(s.ally!.hp).toBe(hpAlly + aria.allyHeal!);
    expect(statusOf(s.ally!, "tempo")?.amount).toBe(tempoOf.amount);
    expect(of(ev, "shotJump")).toMatchObject([{ from: s.ally!.id, to: s.b.id, ally: false }]);
    expect(damageTo(ev, s.b)).toBe(aria.onHit.damage);
    expect(statusOf(s.b, "lento")?.amount).toBe(lentoOf.amount);
  });

  it("with no one of the other side within its jump, it does only what it does where it lands", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -2, 4.5);
    place(s.b, -2, 4.5 - aria.jump!.radius - 1.5);
    hurt(ctxOf(s.state), s.ally!, 30, s.b);
    s.press(0, "secondary", 3, 4.5);
    const ev = s.run(flight(4));
    expect(of(ev, "shotJump")).toHaveLength(0);
    expect(damageTo(ev, s.b)).toBe(0);

    // Off an enemy with every friend, him too, beyond its jump.
    const lone = scene("grakk", "pyra");
    place(lone.a, -8, 4.5);
    place(lone.b, 0, 4.5);
    place(lone.ally!, 0, 4.5 - aria.jump!.radius - 1.5);
    hurt(ctxOf(lone.state), lone.ally!, 30, lone.b);
    const hp = lone.ally!.hp;
    lone.press(0, "secondary", 0, 4.5);
    const hit = lone.run(flight(8));
    expect(damageTo(hit, lone.b)).toBe(aria.onHit.damage);
    expect(of(hit, "shotJump")).toHaveLength(0);
    expect(lone.ally!.hp).toBe(hp);
  });

  it("the orb is an enemy to it both ways: jumped off to a hurt friend, and jumped to from a friend when it is the nearest", () => {
    const s = scene("grakk", "pyra");
    Object.assign(s.state.orb, { alive: true, x: 0, z: 4.5, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    place(s.a, -6, 4.5);
    place(s.ally!, 1, 2.5);
    place(s.b, 6, -10);
    hurt(ctxOf(s.state), s.ally!, 30, s.b);
    const hpAlly = s.ally!.hp;
    s.press(0, "secondary", 0, 4.5);
    const off = s.run(flight(6));
    expect(of(off, "shotJump")).toMatchObject([{ from: -1, to: s.ally!.id, ally: true }]);
    expect(s.ally!.hp).toBe(hpAlly + aria.allyHeal!);
    expect(s.state.orb.hp).toBe(1e6 - aria.onHit.damage);

    const on = scene("grakk", "pyra");
    Object.assign(on.state.orb, { alive: true, x: -2, z: 2, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    place(on.a, -6, 4.5);
    place(on.ally!, -2, 4.5);
    // The enemy within the jump too, but further than the orb.
    place(on.b, -2, 4.5 + aria.jump!.radius - 1);
    on.press(0, "secondary", 3, 4.5);
    const ev = on.run(flight(4));
    expect(of(ev, "shotJump")).toMatchObject([{ from: on.ally!.id, to: -1, ally: false }]);
    expect(on.state.orb.hp).toBe(1e6 - aria.onHit.damage);
    expect(damageTo(ev, on.b)).toBe(0);
  });

  it("one at a time: no charges, its cooldown", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    expect(aria.uses).toBeUndefined();
    s.press(0, "secondary", -6, 11);
    s.run(aria.castTime! + rules.afterCast.other + 0.05);
    expect(s.a.cooldowns.secondary).toBeGreaterThan(aria.cooldown - 1);
    s.press(0, "secondary", -6, 11);
    const ev = s.run(0.3);
    expect(of(ev, "castStart").filter((e) => e.slot === "secondary")).toHaveLength(0);
  });
});

describe("Flutter and Sforzando: a leap that hastens", () => {
  it("landing gives him haste wherever he comes down, and an ally within its circle too; it hurts nobody", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -8, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, -4.5, 3.4);
    s.press(0, "mobility", -4.5, 4.5);
    const ev = s.run(flutter.duration + 0.1);
    const haste = flutter.landing.allies![0]!;
    expect(of(ev, "leapLand")).toHaveLength(1);
    expect(statusOf(s.a, "haste")?.amount).toBe(haste.amount);
    expect(statusOf(s.ally!, "haste")?.amount).toBe(haste.amount);
    expect(hasStatus(s.b, "haste")).toBe(false);
    expect(damageTo(ev, s.b)).toBe(0);

    const alone = scene("grakk", "pyra");
    place(alone.a, -8, 4.5);
    place(alone.ally!, 2, 4.5);
    place(alone.b, 6, -10);
    alone.press(0, "mobility", -4.5, 4.5);
    alone.run(flutter.duration + 0.1);
    expect(alone.a.x).toBeCloseTo(-4.5, 1);
    expect(statusOf(alone.a, "haste")?.amount).toBe(haste.amount);
    expect(hasStatus(alone.ally!, "haste")).toBe(false);
  });

  it("coming down beside his standing Fork rings it", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 6, -10);
    standFork(s, -3, 4.5);
    place(s.b, -1, 4.5);
    s.run(fork.pulse.cooldown);
    s.press(0, "mobility", -4.5, 4.5);
    const ev = s.run(flutter.duration + 0.5);
    expect(of(ev, "companionPulse")).toHaveLength(1);
    expect(damageTo(ev, s.b)).toBe(fork.pulse.onHit.damage);
    expect(s.b.x).toBeCloseTo(-1 + shove.distance, 1);

    // Far from it: no ring.
    const far = scene();
    place(far.a, -8, 4.5);
    place(far.b, 6, -10);
    standFork(far, 0.5, 4.5);
    far.run(fork.pulse.cooldown);
    far.press(0, "mobility", -4.5, 4.5);
    expect(of(far.run(flutter.duration + 0.1), "companionPulse")).toHaveLength(0);
  });

  it("Sforzando: after its wind-up, throws off whoever stands on him as he takes off, for a quarter of the bar", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -4.5, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "mobility", -12, 4.5, true);
    s.run(sforzando.castTime! / 2);
    expect(s.a.cast?.slot).toBe("mobility");
    expect(s.b.x).toBeCloseTo(-4.5, 5);
    const ev = s.run(sforzando.castTime! / 2 + sforzando.duration + 0.3);
    expect(damageTo(ev, s.b)).toBe(sforzando.takeoff!.onHit.damage);
    // Thrown away from where he took off.
    expect(s.b.x).toBeCloseTo(-4.5 + sforzando.takeoff!.onHit.knockback!.distance, 1);
    expect(s.a.x).toBeLessThan(-11);
    // A quarter of the bar, and what the blow paid back.
    expect(s.a.energy).toBeCloseTo(rules.energy.max - rules.energy.exCost + sforzando.takeoff!.onHit.damage * rules.energy.perDamage, 5);
    expect(hasStatus(s.a, "haste")).toBe(true);
    expect(s.a.cooldowns.mobility).toBeGreaterThan(flutter.cooldown - 1);
  });
});

describe("Allegro: a shield the cursor puts on a friend", () => {
  it("goes on the ally nearest the cursor: control and debuffs off, haste and a shield; nothing for him", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, 6, -10);
    const ctx = ctxOf(s.state);
    applyStatus(ctx, s.ally!, { id: "root", duration: 4 }, { source: s.b });
    applyStatus(ctx, s.ally!, { id: "burn", duration: 4, amount: 3 }, { source: s.b });
    applyStatus(ctx, s.a, { id: "slow", duration: 4, amount: 0.4 }, { source: s.b });
    s.press(0, "q", -2.5, 5);
    const ev = s.run(0.1);
    expect(of(ev, "buff")).toMatchObject([{ unit: s.a.id, target: s.ally!.id }]);
    expect(hasStatus(s.ally!, "root")).toBe(false);
    expect(hasStatus(s.ally!, "burn")).toBe(false);
    expect(statusOf(s.ally!, "shield")?.amount).toBe(allegro.status[1]!.amount);
    expect(statusOf(s.ally!, "haste")?.amount).toBe(allegro.status[0]!.amount);
    expect(hasStatus(s.a, "slow")).toBe(true);
    expect(hasStatus(s.a, "shield")).toBe(false);
  });

  it("goes on him when he is nearest the cursor, when he is alone, and when the ally is out of its reach", () => {
    for (const [allyX, aimX] of [
      [-3, -6.3],
      [-6 + allegro.target!.range + 1, -6 + allegro.target!.range + 1],
    ] as const) {
      const s = scene("grakk", "pyra");
      place(s.a, -6, 4.5);
      place(s.ally!, allyX, 4.5);
      place(s.b, 6, -10);
      s.press(0, "q", aimX, 4.5);
      s.run(0.1);
      expect(hasStatus(s.a, "shield")).toBe(true);
      expect(hasStatus(s.ally!, "shield")).toBe(false);
    }
    const duel = scene();
    place(duel.b, 6, -10);
    duel.press(0, "q", 5, 5);
    duel.run(0.1);
    expect(hasStatus(duel.a, "shield")).toBe(true);
  });
});

describe("Tacet: a shot that slows legs and buttons", () => {
  it("hurts, slows and puts lento on the enemy it hits: their cooldowns run that much slower", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "e", 0, 4.5);
    const ev = s.run(0.9);
    expect(damageTo(ev, s.b)).toBe(tacet.onHit.damage);
    expect(statusOf(s.b, "slow")?.amount).toBe(0.4);
    const spec = tacet.onHit.status!.find((st) => st.id === "lento")!;
    expect(statusOf(s.b, "lento")?.amount).toBe(spec.amount);
    s.b.cooldowns.q = 5;
    s.run(1);
    expect(s.b.cooldowns.q).toBeCloseTo(5 - (1 - spec.amount!), 5);
  });
});

describe("Ritardando: a wave that stops the enemy's cooldowns", () => {
  it("passes through every enemy on its way: its blow, a fading slow, and their running cooldowns stand still; what is ready stays ready", () => {
    const s = scene("grakk", "pyra");
    const second = s.state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!;
    // A lane the wave runs down clear of the wall's end at (-8, 3) and the wooden wall at z 6.5.
    place(s.a, -5, 4);
    place(s.ally!, -12, -8);
    place(s.b, -2, 4);
    place(second, 1, 4.7);
    Object.assign(s.b.cooldowns, { q: 5, e: 0 });
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 3, 4);
    const ev = s.run(ritardando.castTime! + 0.5);
    expect(damageTo(ev, s.b)).toBe(ritardando.onHit.damage);
    expect(damageTo(ev, second)).toBe(ritardando.onHit.damage);
    for (const u of [s.b, second]) {
      expect(statusOf(u, "lento")?.amount).toBe(1);
      expect(hasStatus(u, "slow")).toBe(true);
    }
    // The whole bar was spent; what is back is what the blows paid.
    expect(s.a.energy).toBeCloseTo(2 * ritardando.onHit.damage * rules.energy.perDamage, 5);
    const q = s.b.cooldowns.q;
    s.run(1);
    expect(s.b.cooldowns.q).toBeCloseTo(q, 5);
    expect(s.b.cooldowns.e).toBe(0);
    // Its time over, the cooldown runs again.
    s.run(3);
    expect(hasStatus(s.b, "lento")).toBe(false);
    expect(s.b.cooldowns.q).toBeLessThan(q);
  });

  it("leaves the basic attack alone: its cooldown runs at its own pace, even over a Tacet's lento, while R stands still", () => {
    const s = scene();
    const lento = ritardando.onHit.status!.find((x) => x.id === "lento")!;
    const slower = tacet.onHit.status!.find((x) => x.id === "lento")!;
    const ctx = ctxOf(s.state);
    Object.assign(s.b.cooldowns, { primary: 2, companion: 2 });
    applyStatus(ctx, s.b, slower, { source: s.a });
    s.run(0.5);
    expect(s.b.cooldowns.primary).toBeCloseTo(2 - 0.5 * (1 - slower.amount!), 2);
    applyStatus(ctx, s.b, lento, { source: s.a });
    const { primary, companion } = s.b.cooldowns;
    s.run(1);
    expect(s.b.cooldowns.primary).toBeCloseTo(primary - 1, 2);
    expect(s.b.cooldowns.companion).toBeCloseTo(companion, 5);
  });
});

describe("a round Allegro and Presto: a purge for his whole side (shelved)", () => {
  shelved("q", roundAllegro);

  it("Allegro throws control and debuffs off him and the allies in reach, and gives them haste; no tempo", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, 6, -10);
    const ctx = ctxOf(s.state);
    applyStatus(ctx, s.ally!, { id: "root", duration: 4 }, { source: s.b });
    applyStatus(ctx, s.ally!, { id: "burn", duration: 4, amount: 3 }, { source: s.b });
    applyStatus(ctx, s.a, { id: "slow", duration: 4, amount: 0.4 }, { source: s.b });
    s.press(0, "q", 0, 0);
    s.run(0.1);
    expect(hasStatus(s.ally!, "root")).toBe(false);
    expect(hasStatus(s.ally!, "burn")).toBe(false);
    expect(hasStatus(s.a, "slow")).toBe(false);
    expect(statusOf(s.a, "haste")?.amount).toBe(roundAllegro.status[0]!.amount);
    expect(statusOf(s.ally!, "haste")?.amount).toBe(roundAllegro.status[0]!.amount);
    expect(hasStatus(s.a, "tempo")).toBe(false);
  });

  it("an ally out of its reach is left as they are", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -6 + roundAllegro.radius + 2, 4.5);
    place(s.b, 6, -10);
    applyStatus(ctxOf(s.state), s.ally!, { id: "root", duration: 4 }, { source: s.b });
    s.press(0, "q", 0, 0);
    s.run(0.1);
    expect(hasStatus(s.ally!, "root")).toBe(true);
    expect(hasStatus(s.ally!, "haste")).toBe(false);
  });

  it("Presto: the same for a quarter of the bar, and tempo on everyone it touches", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, 6, -10);
    s.a.energy = rules.energy.max;
    applyStatus(ctxOf(s.state), s.ally!, { id: "root", duration: 4 }, { source: s.b });
    s.press(0, "q", 0, 0, true);
    s.run(0.1);
    const spec = presto.status.find((st) => st.id === "tempo")!;
    expect(s.a.energy).toBe(rules.energy.max - rules.energy.exCost);
    expect(hasStatus(s.ally!, "root")).toBe(false);
    for (const u of [s.a, s.ally!]) {
      expect(statusOf(u, "tempo")?.amount).toBe(spec.amount);
      expect(statusOf(u, "tempo")!.time).toBeGreaterThan(spec.duration - 0.2);
      expect(hasStatus(u, "haste")).toBe(true);
    }
    expect(s.a.cooldowns.q).toBeGreaterThan(0);
  });
});

describe("Fermata: a dome that slows shots and cooldowns (shelved)", () => {
  shelved("e", fermata);
  // His own note through the dome is the shelved one: the dome is the subject, not the note.
  shelved("primary", passNote);

  /** Speeds (m/s) a projectile of `owner` flew at, tick by tick, with where it was. */
  function flight(s: Scene, owner: ChampionUnit, seconds: number): { x: number; speed: number }[] {
    const out: { x: number; speed: number }[] = [];
    let last: { id: number; x: number; z: number } | null = null;
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      s.run(TICK_DT);
      const p = s.state.projectiles.find((q) => q.owner === owner.id);
      if (p && last && last.id === p.id) out.push({ x: p.x, speed: Math.hypot(p.x - last.x, p.z - last.z) / TICK_DT });
      last = p ? { id: p.id, x: p.x, z: p.z } : null;
    }
    return out;
  }

  it("an enemy shot inside it flies at a share of its speed, and at its own again outside; his own is not slowed", () => {
    const s = scene("pyra");
    place(s.a, -9, 4.5);
    place(s.b, 5, 4.5);
    // The dome's middle at x = -2: it reaches from -5.5 to 1.5 along the line.
    s.press(0, "e", -2, 4.5);
    const up = s.run(0.4);
    expect(of(up, "domeSpawn")).toHaveLength(1);
    expect(s.state.domes).toHaveLength(1);
    const bolt = pyra.abilities.primary!;
    if (bolt.kind !== "projectile") throw new Error("Pyra's basic attack is a shot");
    s.press(1, "primary", -9, 4.5);
    const path = flight(s, s.b, 2.4);
    const inside = path.filter((p) => p.x > -5 && p.x < 1);
    const before = path.filter((p) => p.x > 2);
    const after = path.filter((p) => p.x < -6);
    expect(inside.length).toBeGreaterThan(10);
    expect(before.length).toBeGreaterThan(0);
    expect(after.length).toBeGreaterThan(0);
    for (const p of inside) expect(p.speed).toBeCloseTo(bolt.speed * fermata.shotSpeed, 5);
    for (const p of [...before, ...after]) expect(p.speed).toBeCloseTo(bolt.speed, 5);

    // His own note through the same dome: its whole speed all the way.
    s.press(0, "primary", 5, 4.5);
    const own = flight(s, s.a, 0.8);
    expect(own.length).toBeGreaterThan(10);
    for (const p of own) expect(p.speed).toBeCloseTo(passNote.speed, 5);
  });

  it("enemy champions inside are under lento, and their cooldowns run that much slower; stepping out ends it; Trill is not", () => {
    const s = scene("pyra");
    place(s.a, -4, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "e", -1, 4.5);
    const ev = s.run(0.5);
    expect(statusOf(s.b, "lento")?.amount).toBe(lento.amount);
    expect(hasStatus(s.a, "lento")).toBe(false);
    s.b.cooldowns.q = 5;
    s.run(1);
    expect(s.b.cooldowns.q).toBeCloseTo(5 - (1 - lento.amount!), 5);
    expect(damageTo([...ev, ...s.run(0.1)], s.b)).toBe(0);
    place(s.b, 5, 4.5);
    s.run(lento.duration + 0.05);
    expect(hasStatus(s.b, "lento")).toBe(false);
    s.b.cooldowns.q = 5;
    s.run(1);
    expect(s.b.cooldowns.q).toBeCloseTo(4, 5);
  });

  it("is gone when its time is up", () => {
    const s = scene("pyra");
    place(s.a, -4, 4.5);
    place(s.b, 6, -10);
    s.press(0, "e", -1, 4.5);
    s.run(0.4);
    expect(s.state.domes).toHaveLength(1);
    s.run(fermata.duration);
    expect(s.state.domes).toHaveLength(0);
  });
});

describe("Da Capo: the last two seconds never happened (shelved)", () => {
  shelved("ultimate", daCapo);

  /** Trill stands at (-6, 4.5) for a little more than the undo's reach back, unhurt. */
  const settled = (foe = "grakk", ally?: string): Scene => {
    const s = scene(foe, ally);
    place(s.a, -6, 4.5);
    if (s.ally) place(s.ally, -4, 4.5);
    place(s.b, 6, -10);
    s.run(daCapo.seconds + 0.2);
    return s;
  };

  it("takes him back to where he stood and the health and heal cap he had, and throws control and debuffs off", () => {
    const s = settled();
    const full = s.a.hp;
    const ctx = ctxOf(s.state);
    hurt(ctx, s.a, 70, s.b);
    expect(s.a.healCap).toBe(full - 70 + rules.healCap.margin);
    place(s.a, -1, 4.5);
    applyStatus(ctx, s.a, { id: "slow", duration: 6, amount: 0.3 }, { source: s.b });
    applyStatus(ctx, s.a, { id: "burn", duration: 6, amount: 4 }, { source: s.b });
    s.run(1);
    expect(s.a.hp).toBeLessThan(full - 70);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    const ev = s.run(daCapo.castTime! + 0.1);
    expect(of(ev, "rewind")).toMatchObject([{ unit: s.a.id, target: s.a.id }]);
    expect(of(ev, "rewind")[0]!.health).toBeGreaterThan(70);
    expect(s.a.x).toBeCloseTo(-6, 1);
    expect(s.a.z).toBeCloseTo(4.5, 1);
    expect(s.a.hp).toBe(full);
    expect(s.a.healCap).toBe(full);
    expect(hasStatus(s.a, "slow")).toBe(false);
    expect(hasStatus(s.a, "burn")).toBe(false);
    expect(s.a.energy).toBe(0);
  });

  it("takes an ally within its reach back too, leaves one beyond it, and leaves the dead dead", () => {
    const near = settled("grakk", "pyra");
    const full = near.ally!.hp;
    hurt(ctxOf(near.state), near.ally!, 50, near.b);
    place(near.ally!, -1, 4.5);
    near.a.energy = rules.energy.max;
    near.press(0, "ultimate", 0, 0);
    let ev = near.run(daCapo.castTime! + 0.1);
    expect(of(ev, "rewind").map((e) => e.target).sort()).toEqual([near.a.id, near.ally!.id].sort());
    expect(near.ally!.x).toBeCloseTo(-4, 1);
    expect(near.ally!.hp).toBe(full);

    const far = settled("grakk", "pyra");
    hurt(ctxOf(far.state), far.ally!, 50, far.b);
    place(far.ally!, -6 + daCapo.radius + 2, 4.5);
    far.a.energy = rules.energy.max;
    far.press(0, "ultimate", 0, 0);
    ev = far.run(daCapo.castTime! + 0.1);
    expect(of(ev, "rewind").map((e) => e.target)).toEqual([far.a.id]);
    expect(far.ally!.hp).toBe(full - 50);
    expect(far.ally!.x).toBeCloseTo(-6 + daCapo.radius + 2, 1);

    const dead = settled("grakk", "pyra");
    hurt(ctxOf(dead.state), dead.ally!, 999, dead.b);
    expect(dead.ally!.dead).toBe(true);
    dead.a.energy = rules.energy.max;
    dead.press(0, "ultimate", 0, 0);
    ev = dead.run(daCapo.castTime! + 0.1);
    expect(of(ev, "rewind").map((e) => e.target)).toEqual([dead.a.id]);
    expect(dead.ally!.dead).toBe(true);
    expect(dead.ally!.hp).toBe(0);
  });

  it("never takes health away: what he gained since is kept", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    hurt(ctxOf(s.state), s.a, 60, s.b);
    const low = s.a.hp;
    s.run(daCapo.seconds + 0.2);
    // What the arena gives (an orb, a shard) raises the heal cap with the health.
    restore(s.a, 20);
    const cap = s.a.healCap;
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    const ev = s.run(daCapo.castTime! + 0.1);
    expect(of(ev, "rewind")[0]!.health).toBe(0);
    expect(s.a.hp).toBe(low + 20);
    expect(s.a.healCap).toBe(cap);
  });

  it("a stun on its wind-up stops it: nothing is undone and the bar is still his", () => {
    const s = settled();
    hurt(ctxOf(s.state), s.a, 70, s.b);
    place(s.a, -1, 4.5);
    const hp = s.a.hp;
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    s.run(daCapo.castTime! / 2);
    expect(s.a.cast?.slot).toBe("ultimate");
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 }, { source: s.b });
    const ev = s.run(1);
    expect(of(ev, "rewind")).toEqual([]);
    expect(s.a.cast).toBeNull();
    expect(s.a.hp).toBe(hp);
    expect(s.a.x).toBeCloseTo(-1, 1);
    expect(s.a.energy).toBe(rules.energy.max);
  });

  it("a spot that is taken now: he is set down beside what stands there", () => {
    const s = settled();
    place(s.a, -1, 4.5);
    const crate = s.state.obstacles.find((o) => o.kind === "crate")!;
    place(crate, -6, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 0);
    const ev = s.run(daCapo.castTime! + TICK_DT * 2);
    expect(of(ev, "rewind")).toHaveLength(1);
    const d = Math.hypot(s.a.x - crate.x, s.a.z - crate.z);
    expect(d).toBeGreaterThanOrEqual(crate.radius + s.a.radius - 1e-6);
    expect(d).toBeLessThan(crate.radius + s.a.radius + 0.5);
  });

  it("no history is kept on a team without an undo", () => {
    const s = settled();
    expect(s.a.past.length).toBeGreaterThan(1);
    expect(s.a.past.length).toBeLessThanOrEqual(Math.round(daCapo.seconds / daCapo.sampleInterval) + 1);
    expect(s.b.past).toEqual([]);
  });
});

describe("snapshots", () => {
  it("continues identically from a JSON copy with an Aria thrown, the Fork out and a Ritardando in flight", () => {
    const s = scene("pyra", "grakk");
    // Clear of the wall's end at (-8, 3), which the wave's edge would touch as it sets off.
    place(s.a, -5, 4);
    place(s.ally!, -6, 6);
    place(s.b, 5, 4);
    standFork(s, -6, 6.5);
    s.press(0, "secondary", 5, 4);
    s.run(aria.castTime! + 0.05);
    expect(s.state.projectiles.some((p) => p.abilityId === aria.id)).toBe(true);
    s.run(rules.afterCast.other);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 5, 4);
    s.run(ritardando.castTime! + 0.1);
    expect(s.state.projectiles.some((p) => p.abilityId === ritardando.id)).toBe(true);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const inputs = s.inputs.map(() => emptyInput());
    for (let i = 0; i < 120; i++) {
      step(s.state, inputs);
      step(copy, inputs);
    }
    expect(JSON.stringify(copy)).toBe(JSON.stringify(s.state));
  });
});

describe("snapshots of the shelved kit", () => {
  shelved("secondary", encore);
  shelved("e", fermata);
  shelved("ultimate", daCapo);

  it("continues identically from a JSON copy with a dome up, the Fork out, a history and an Encore in flight", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -8, 4.5);
    place(s.ally!, -1, 4.5);
    place(s.b, 5, 4.5);
    standFork(s, -6, 6.5);
    s.press(0, "e", -2, 4.5);
    s.run(0.4);
    s.ally!.recent = ["q"];
    s.ally!.cooldowns.q = 6;
    s.press(0, "secondary", -1, 4.5);
    // It goes once the moment after the dome is over (rules.afterCast: the dome went 0.3 s in, 0.4 s ago), after its
    // own wind-up; caught a few ticks into its flight.
    s.run(0.3 + rules.afterCast.other - 0.4 + encore.castTime! + 0.05);
    expect(s.state.projectiles.some((p) => p.encore)).toBe(true);
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const inputs = s.inputs.map(() => emptyInput());
    for (let i = 0; i < 120; i++) {
      step(s.state, inputs);
      step(copy, inputs);
    }
    expect(JSON.stringify(copy)).toBe(JSON.stringify(s.state));
    expect(s.ally!.cooldowns.q).toBe(0);
  });
});

/** A Trill bot (slot 0) with `others` human and standing still, after the countdown. */
function botScene(others: string[]): { state: MatchState; bot: ChampionUnit; units: ChampionUnit[]; ctx: Ctx } {
  const players = [{ champion: "trill", controller: "bot" as const }, ...others.map((champion) => ({ champion, controller: "human" as const }))];
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players });
  const inputs = [null, ...others.map(() => emptyInput())];
  for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
  const units = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  return { state, bot: units[0]!, units, ctx: ctxOf(state) };
}
/** Whether the bot presses `slot` within `tries` looks at the field as it is, and where it aimed. */
function presses(ctx: Ctx, bot: ChampionUnit, slot: AbilitySlot, tries = 900): PlayerInput | null {
  for (let i = 0; i < tries; i++) {
    const input = botInput(ctx, bot);
    if (input.press.includes(slot)) return input;
  }
  return null;
}

describe("Trill's bot", () => {
  it("throws Aria at the enemy when it has health to take back and stands within the chord's jump of them", () => {
    const { bot, units, ctx } = botScene(["grakk"]);
    const foe = units[1]!;
    place(bot, -4, 4.5);
    place(foe, 0, 4.5);
    hurt(ctx, bot, 30, foe);
    const input = presses(ctx, bot, "secondary");
    expect(input).not.toBeNull();
    expect(Math.hypot(input!.aim.x - foe.x, input!.aim.z - foe.z)).toBeLessThan(1);
  });

  it("throws Aria at a hurt ally in its reach with an enemy beside them, out of its own reach", () => {
    const { bot, units, ctx } = botScene(["grakk", "pyra", "cairn"]);
    const [, foe, ally, far] = units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(bot, -8, 4.5);
    place(ally, 1, 4.5);
    place(foe, 5, 4.5);
    place(far, -12, -8);
    hurt(ctx, ally, 40, foe);
    const input = presses(ctx, bot, "secondary");
    expect(input).not.toBeNull();
    expect(Math.hypot(input!.aim.x - ally.x, input!.aim.z - ally.z)).toBeLessThan(1);
  });

  it("puts Allegro on an ally that is held, aimed at them", () => {
    const { state, bot, units, ctx } = botScene(["grakk", "pyra", "cairn"]);
    const [, foe, ally, far] = units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(bot, -8, 4.5);
    place(ally, -4, 4.5);
    place(foe, 3, 4.5);
    place(far, -12, -8);
    expect(presses(ctx, bot, "q", 600)).toBeNull();
    applyStatus(ctxOf(state), ally, { id: "root", duration: 4 }, { source: foe });
    const input = presses(ctx, bot, "q");
    expect(input).not.toBeNull();
    expect(Math.hypot(input!.aim.x - ally.x, input!.aim.z - ally.z)).toBeLessThan(0.01);
  });

  it("leaps off with Sforzando when an enemy stands on it, away from them", () => {
    const { bot, units, ctx } = botScene(["grakk"]);
    const foe = units[1]!;
    place(bot, -4, 4.5);
    place(foe, -2.5, 4.5);
    bot.energy = rules.energy.max;
    bot.cooldowns.q = bot.cooldowns.e = bot.cooldowns.ultimate = 99;
    let input: PlayerInput | null = null;
    for (let i = 0; i < 900 && !input; i++) {
      const next = botInput(ctx, bot);
      if (next.press.includes("mobility") && next.ex.includes("mobility")) input = next;
    }
    expect(input).not.toBeNull();
    expect(input!.aim.x).toBeLessThan(bot.x);
  });

  it("rings its Fork with a note when the enemy stands inside the pulse", () => {
    const { state, bot, units, ctx } = botScene(["grakk"]);
    const foe = units[1]!;
    place(bot, -8, 4.5);
    const pet = companionOf(state, bot)!;
    // The Fork off the line to the enemy: a note at the enemy would not pass through it.
    Object.assign(pet, { dead: false, respawn: 0, mode: "stand", modeTime: 5, x: -2, z: 2.5, tx: -2, tz: 2.5 });
    bot.cooldowns.secondary = bot.cooldowns.e = bot.cooldowns.q = bot.cooldowns.mobility = bot.cooldowns.ultimate = 99;
    const rings = (): boolean => {
      for (let i = 0; i < 900; i++) {
        const input = botInput(ctx, bot);
        if (input.press.includes("primary") && Math.hypot(input.aim.x - pet.x, input.aim.z - pet.z) < 0.01) return true;
      }
      return false;
    };
    // The enemy a step outside the pulse: the notes go at the enemy.
    place(foe, 0, 6);
    expect(Math.hypot(foe.x - pet.x, foe.z - pet.z)).toBeGreaterThan(fork.pulse.radius);
    expect(rings()).toBe(false);
    place(foe, 0, 3.5);
    expect(Math.hypot(foe.x - pet.x, foe.z - pet.z)).toBeLessThan(fork.pulse.radius);
    expect(rings()).toBe(true);
    // Rung a moment ago, it cannot be rung yet: the bot does not waste a note on it.
    pet.ringLock = fork.pulse.cooldown;
    expect(rings()).toBe(false);
  });

  it("plays the whole kit in bot matches: the Fork and its pulse, Aria, Tacet, Ritardando", () => {
    const seen = new Set<string>();
    const wanted = ["companionStand", "companionPulse", aria.id, tacet.id, ritardando.id];
    for (const foe of ["pyra", "cairn"]) {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: "trill", controller: "bot" }, { champion: foe, controller: "bot" }] });
        // (Until everything has been seen: whole bot matches are slow on a loaded machine.)
        for (let t = 0; t < 70 / TICK_DT && state.phase !== "matchEnd" && seen.size < wanted.length; t++) {
          for (const e of step(state, [null, null])) {
            if (e.t === "companionStand" || e.t === "companionPulse") seen.add(e.t);
            if (e.t === "abilityFire" && wanted.includes(e.abilityId)) seen.add(e.abilityId);
          }
        }
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(wanted));
  }, 60_000);
});

describe("Trill's bot with the shelved kit", () => {
  shelved("secondary", encore);
  shelved("ultimate", daCapo);
  let worth: number | undefined;
  beforeAll(() => {
    worth = trill.bot.rewindWorth;
    trill.bot.rewindWorth = DA_CAPO_WORTH;
  });
  afterAll(() => {
    trill.bot.rewindWorth = worth;
  });

  it("throws its Encore at an ally waiting on a button, and not at one who is not", () => {
    const { bot, units, ctx } = botScene(["grakk", "pyra", "cairn"]);
    const [, foe, ally, far] = units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(bot, -8, 4.5);
    place(ally, -4, 4.5);
    // The enemy out of its reach: with nothing to give back, it is not thrown at all.
    place(foe, 12, -12);
    place(far, -12, -8);
    expect(presses(ctx, bot, "secondary", 600)).toBeNull();
    place(foe, 0, 4.5);
    ally.recent = ["q"];
    ally.cooldowns.q = 8;
    const input = presses(ctx, bot, "secondary");
    expect(input).not.toBeNull();
    expect(Math.hypot(input!.aim.x - ally.x, input!.aim.z - ally.z)).toBeLessThan(0.01);
  });

  it("alone, throws it at its own Fork when it is waiting on a button itself", () => {
    const { state, bot, units, ctx } = botScene(["grakk"]);
    place(bot, -8, 4.5);
    // The enemy out of its reach: it would be a shot at them otherwise.
    place(units[1]!, 12, -12);
    const pet = companionOf(state, bot)!;
    Object.assign(pet, { dead: false, respawn: 0, mode: "stand", modeTime: 5, x: -5, z: 4.5, tx: -5, tz: 4.5 });
    expect(presses(ctx, bot, "secondary", 600)).toBeNull();
    place(units[1]!, 0, 4.5);
    bot.recent = ["e"];
    bot.cooldowns.e = 8;
    const input = presses(ctx, bot, "secondary");
    expect(input).not.toBeNull();
    expect(Math.hypot(input!.aim.x - pet.x, input!.aim.z - pet.z)).toBeLessThan(0.01);
  });

  it("with nobody to give to, throws its Encore at the enemy in its reach", () => {
    const { bot, units, ctx } = botScene(["grakk"]);
    const foe = units[1]!;
    place(bot, -8, 4.5);
    place(foe, 0, 4.5);
    const input = presses(ctx, bot, "secondary", 1200);
    expect(input).not.toBeNull();
    expect(Math.hypot(input!.aim.x - foe.x, input!.aim.z - foe.z)).toBeLessThan(2);
  });

  it("presses Da Capo after a beating, and keeps it while its side has lost little", () => {
    const { state, bot, units, ctx } = botScene(["grakk"]);
    const foe = units[1]!;
    place(foe, 12, -12);
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((daCapo.seconds + 0.2) / TICK_DT); i++) step(state, inputs);
    bot.energy = rules.energy.max;
    place(foe, bot.x + 7, bot.z);
    bot.cast = null;
    bot.recovery = 0;
    bot.burst = null;
    expect(presses(ctx, bot, "ultimate", 400)).toBeNull();
    hurt(ctx, bot, DA_CAPO_WORTH + 5, foe);
    expect(presses(ctx, bot, "ultimate")).not.toBeNull();
  });

});
