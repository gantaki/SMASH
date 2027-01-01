// Senba, the origami sorceress (docs/champions/senba.md): a gate pair her Crane holds open (the lab's portal rules, owned by a
// champion and timed), a blink that goes to the Crane, a fold in the air that swallows shots and gives them back, a
// polymorph that a set amount of damage breaks, and a crease that puts enemies at their mirror image.
import { flight, lend } from "./testKinds.ts";
import { describe, expect, it, onTestFinished } from "vitest";
import { ABILITY_SLOTS, crane, fold, playableChampions, pyra, rules, type Ability, type AbilitySlot } from "@smash/content";
import { TICK_DT, bloodMax, championOfTeam, companionOf, createMatch, emptyInput, gateOf, hasStatus, immaterialPhase, isImmaterial, shoveOutcome, statusOf, statusTime, step, type ChampionUnit, type CompanionUnit, type Gate, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { botInput } from "./bot.ts";
import { applyOnHit, hurt } from "./combat.ts";
import { applyStatus, statusSpeedFactor } from "./status.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";

interface Scene {
  state: MatchState;
  /** Senba (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  /** Senba's ally (team 0), in a 2v2; undefined in a duel. */
  ally?: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** Senba (slot 0) against `foe`, with `ally` beside her in a 2v2 when given; everyone human and standing still. */
const QUARTER = rules.energy.commandCost;

function scene(foe = "grakk", ally?: string): Scene {
  const players = [
    { champion: "fold", controller: "human" as const },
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
  // A quarter of the bar in every hand: these tests are about the kit, not the opening (a round starts empty).
  for (const u of state.units) if (u.kind === "champion") u.energy = QUARTER;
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
  if (ally) place(state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!, -12, -8);
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const damageTo = (ev: SimEvent[], u: { id: number }) => of(ev, "damage").filter((e) => e.target === u.id).reduce((sum, e) => sum + e.amount, 0);
const dist = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

const dart = fold.abilities.primary!;
const crease = fold.abilities.secondary!;
const slip = fold.abilities.mobility!;
const pleat = fold.abilities.q!;
const frogCircle = fold.abilities.e!;
const foldOver = fold.abilities.ultimate!;
const gateCmd = crane.command;
if (dart.kind !== "projectile" || crease.kind !== "projectile" || !crease.onHit.knockback || slip.kind !== "blink" || !slip.toCompanion || pleat.kind !== "gravityWell" || pleat.ex?.kind !== "gravityWell" || frogCircle.kind !== "groundAoe" || foldOver.kind !== "foldOver" || gateCmd.kind !== "gate") {
  throw new Error("Senba's kit changed shape: these tests are written for two shots (one that shoves), a blink to the companion, a gravity well with an EX that returns, a delayed circle, a fold-over and a gate pair");
}
/** From the press to the circle going off. */
const frogAfter = frogCircle.castTime! + frogCircle.delay;
const frog = frogCircle.onHit.status!.find((st) => st.id === "frog")!;
const foldStun = foldOver.onHit.status!.find((st) => st.id === "stun")!;

/**
 * Senba, standing at (bx, bz), sends the Crane to (ax, az) and waits until it hangs there: her own gate is where she
 * stood, the Crane's under it. She is then put aside at `aside`, out of both rings.
 */
function openGates(s: Scene, bx: number, bz: number, ax: number, az: number, aside = { x: -3, z: 10 }): Gate {
  place(s.a, bx, bz);
  s.a.energy = rules.energy.max;
  s.press(0, "companion", ax, az);
  const ev = s.run(1.2);
  const gate = gateOf(s.state, s.a.id)!;
  expect(gate.open).toBe(true);
  expect(s.pet.mode).toBe("gate");
  expect(of(ev, "gateOpen")).toHaveLength(1);
  place(s.a, aside.x, aside.z);
  return gate;
}

// The classic arena: concrete walls stand at x = ±8 for z in [-3, 3] (their faces at ±7.65), crates at (±4, 0), a wood
// barrier at (0, 6.5); the line z = 4.5 from x = -9 to x = 6 is clear.

describe("the Crane's gate pair", () => {
  it("opens when the Crane hangs: one ring under it, one where she stood; she travels exactly once at cast", () => {
    const s = scene();
    place(s.b, 0, -10);
    place(s.a, -6, 4.5);
    s.a.energy = QUARTER;
    s.press(0, "companion", 5, 4.5);
    const ev = s.run(TICK_DT);
    expect(of(ev, "gateOpen")).toHaveLength(1);
    const gate = gateOf(s.state, s.a.id)!;
    expect(gate.open).toBe(true);
    expect(gate.radius).toBe(gateCmd.radius);
    expect(dist(gate.a, { x: 5, z: 4.5 })).toBeLessThan(1e-6);
    expect(dist(gate.b, { x: -6, z: 4.5 })).toBeLessThan(1e-6);
    expect(dist(s.pet, gate.a)).toBeLessThan(rules.companion.arriveDistance);
    expect(s.a.energy).toBe(QUARTER - fold.abilities.companion!.energyCost!);
    expect(of(ev, "portal")).toMatchObject([{ unit: s.a.id, fromX: -6, toX: 5 }]);
    expect(dist(s.a, gate.a)).toBeLessThan(0.1);
    expect(of(s.run(1), "portal")).toHaveLength(0);
    expect(dist(s.a, gate.a)).toBeLessThan(0.1);
    // Its time up, the Crane leaves and the pair is gone.
    const later = s.run(gateCmd.duration);
    expect(s.pet.dead).toBe(true);
    expect(gateOf(s.state, s.a.id)).toBeUndefined();
    expect(of(later, "gateClose")).toHaveLength(1);
  });

  it("is never laid inside something solid, and its two rings never overlap", () => {
    const s = scene();
    place(s.b, 0, -10);
    // Sent onto the concrete wall at x = 8: the ring lies beside it.
    const onWall = openGates(s, 2, 1.5, 8, 1.5);
    expect(Math.abs(onWall.a.x - 8)).toBeGreaterThanOrEqual(0.35 + gateCmd.radius - 1e-6);
    // Sent onto her own feet: the Crane's ring is laid next to hers.
    const t = scene();
    place(t.b, 0, -10);
    const close = openGates(t, -6, 4.5, -6, 4.5);
    expect(dist(close.a, close.b)).toBeGreaterThanOrEqual(gateCmd.radius * 2);
  });

  it("carries a walking champion of the other team, once, and it walks on", () => {
    const s = scene();
    const gate = openGates(s, -6, 4.5, 2, 4.5);
    place(s.b, gate.a.x + gateCmd.radius + s.b.radius, 4.5);
    s.inputs[1]!.move = { x: -1, z: 0 };
    const ev = s.run(0.6);
    const through = of(ev, "portal").filter((e) => e.unit === s.b.id);
    expect(through).toHaveLength(1);
    expect(through[0]).toMatchObject({ fromX: gate.a.x, toX: gate.b.x });
    // Out of her ring on its west side, still walking west.
    expect(s.b.x).toBeLessThan(gate.b.x);
    expect(s.b.x).toBeGreaterThan(gate.b.x - 5);
    expect(s.b.z).toBeCloseTo(4.5);
  });

  it("carries a champion her Crease throws: the wall behind the far gate is a slam, as the forecast says", () => {
    const s = scene();
    // Her gate at (-3, 2), the Crane's at (5.5, 2), in front of the concrete wall at x = 8.
    const gate = openGates(s, -3, 2, 5.5, 2, { x: -6.5, z: 2 });
    place(s.b, gate.b.x - gateCmd.radius - 0.4, 2);
    // Thrown east, it is nowhere near a wall on this side; through the pair it is.
    expect(shoveOutcome(s.state, s.b, 1, 0, crease.onHit.knockback!.distance).slam).toBe(true);
    const before = s.b.hp;
    s.press(0, "secondary", s.b.x, 2);
    const ev = s.run(1.2);
    expect(of(ev, "portal").filter((e) => e.unit === s.b.id)).toHaveLength(1);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(before - s.b.hp).toBeCloseTo(crease.onHit.damage + rules.slam.damage);
    // Against the wall's west face, beyond the far gate.
    expect(s.b.x).toBeGreaterThan(gate.a.x + gateCmd.radius);
    expect(s.b.x).toBeLessThan(8);
  });

  it("carries a sliding crate", () => {
    const s = scene();
    place(s.b, 0, -10);
    const gate = openGates(s, -6, 4.5, 2, 4.5);
    const crate = s.state.obstacles.find((o) => o.kind === "crate")!;
    place(crate, gate.b.x - gateCmd.radius - 0.5, 4.5);
    crate.vx = 10;
    const ev = s.run(0.4);
    expect(of(ev, "portal").filter((e) => e.unit === -1)).toHaveLength(1);
    // Out of the Crane's ring, sliding on the way it went in.
    expect(crate.x).toBeGreaterThan(gate.a.x - gateCmd.radius);
    expect(crate.z).toBeCloseTo(4.5);
  });

  it("carries her dart, whose range keeps counting, and an enemy's shot", () => {
    const s = scene("pyra");
    place(s.b, 0, -10);
    const gate = openGates(s, -6, 4.5, 2, 4.5, { x: -9, z: 4.5 });
    // Her dart into her own ring: out of the Crane's, and it has flown its 11 m in all when it ends, not 11 m more.
    s.press(0, "primary", gate.b.x, 4.5);
    const flight = s.run(1.2);
    expect(of(flight, "portal").filter((e) => e.unit === -1)).toHaveLength(1);
    const end = of(flight, "projectileEnd");
    expect(end).toHaveLength(1);
    expect(end[0]!.reason).toBe("expired");
    const muzzle = s.a.x + rules.projectile.muzzleOffset;
    const jump = gate.a.x - gate.b.x;
    expect(end[0]!.x).toBeGreaterThan(muzzle + jump + dart.range - 0.2);
    expect(end[0]!.x).toBeLessThan(muzzle + jump + dart.range + dart.speed * TICK_DT + 0.2);
    // The enemy beyond the far ring is hit by a dart that never crossed the ground between.
    place(s.b, gate.a.x + 3, 4.5);
    s.press(0, "primary", gate.b.x, 4.5);
    const hit = s.run(0.8);
    expect(damageTo(hit, s.b)).toBeCloseTo(dart.onHit.damage);
    // And the enemy's bolt into the Crane's ring comes out of hers, at her.
    place(s.a, gate.b.x - 3, 4.5);
    const hp = s.a.hp;
    s.press(1, "primary", gate.a.x, 4.5);
    const back = s.run(1.2);
    expect(of(back, "portal").filter((e) => e.unit === -1).length).toBeGreaterThanOrEqual(1);
    expect(s.a.hp).toBeLessThan(hp);
  });

  it("carries her ally's shots as it does hers: every shot of every kit, fired into her ring, hits the enemy past the Crane's", () => {
    // Along the clear line z = 4.5: her ring at x = -4, the Crane's at x = 3, the ally behind hers at x = -7 (clear of
    // the wall's corner at (-8, 3) for a broad wave) and the enemy past the Crane's at x = 6. Seen through the pair, the
    // enemy stands at x = -1: the ally aims there (a tongue ends where it is aimed).
    const shots = playableChampions
      .filter((c) => c.id !== fold.id)
      .flatMap((c) => ABILITY_SLOTS.flatMap((slot) => (c.abilities[slot] ? [c.abilities[slot]!, ...(c.abilities[slot]!.ex ? [c.abilities[slot]!.ex!] : [])] : []).map((a) => ({ c, slot, a }))))
      .filter((x): x is { c: (typeof playableChampions)[number]; slot: AbilitySlot; a: Extract<Ability, { kind: "projectile" }> } => x.a.kind === "projectile");
    expect(shots.length).toBeGreaterThan(20);
    for (const { c, slot, a } of shots) {
      const s = scene("grakk", c.id);
      const ally = s.ally!;
      place(s.b, 0, -10);
      const gate = openGates(s, -4, 4.5, 3, 4.5, { x: -3, z: 10 });
      // Crosscut now converges at the aimed point, translated by the portal offset.
      const cross = a.magneticReturn?.cross;
      place(ally, cross ? -5.8 : -7, 4.5);
      place(s.b, 6, 4.5);
      ally.energy = rules.energy.max;
      // (With the blood to pay for it, where a kit pays in blood: what is short of it costs health.)
      ally.blood = { charges: bloodMax(c.id), time: 8 };
      const ex = a !== c.abilities[slot];
      const hp = { senba: s.a.hp, ally: ally.hp, enemy: s.b.hp };
      s.press(2, slot, -1, 4.5, ex);
      // A fan that only strikes on its way back needs the outward flight and the lock first.
      const ev = s.run(a.magneticReturn?.repeatDamage !== undefined ? 2.3 : 1.5);
      const label = `${c.id}: ${a.id}`;
      expect(of(ev, "projectileSpawn").some((e) => e.owner === ally.id), label).toBe(true);
      expect(of(ev, "portal").some((e) => e.unit === -1 && dist({ x: e.fromX, z: e.fromZ }, gate.b) < 1e-6), label).toBe(true);
      expect(s.b.hp, label).toBeLessThan(hp.enemy);
      // Nothing of it turns on her side, and nobody ends up anywhere strange.
      expect(s.a.hp, label).toBe(hp.senba);
      expect(ally.hp, label).toBe(hp.ally);
      for (const u of s.state.units) expect(Number.isFinite(u.x) && Number.isFinite(u.z), label).toBe(true);
    }
  });

  it("carries a full-length Crosscut arc through the gate before convergence", () => {
    const s = scene("grakk", "ferro");
    const ally = s.ally!;
    place(s.b, 0, -10);
    openGates(s, -4, 4.5, 3, 4.5, { x: -3, z: 10 });
    place(ally, -5.8, 4.5);
    place(s.b, 6, 2.7);
    ally.energy = rules.energy.max;
    const hp = s.b.hp;
    s.press(2, "secondary", ally.x + 13, 4.5, true);
    const ev = s.run(1.5);
    expect(of(ev, "portal").some(e => e.unit === -1)).toBe(true);
    expect(s.b.hp).toBeLessThan(hp);
  });

  it("is passed over by a leap, and the Crane itself flies over its own ring", () => {
    const s = scene("grakk");
    const gate = openGates(s, -6, 4.5, 2, 4.5);
    // Grakk leaps from east of the Crane's ring to west of it, over it.
    place(s.b, gate.a.x + 3, 4.5);
    s.press(1, "mobility", gate.a.x - 3, 4.5);
    const ev = s.run(1.5);
    expect(of(ev, "leapLand")).toHaveLength(1);
    expect(of(ev, "portal")).toHaveLength(0);
    expect(s.b.x).toBeCloseTo(gate.a.x - 3, 1);
    expect(dist(s.pet, gate.a)).toBeLessThan(rules.companion.arriveDistance);
  });

  it("is passed over by a champion that floats, and takes a ground dash like a walk", () => {
    onTestFinished(lend("lune", "mobility", flight));
    // Lune, in her Flight, crosses the Crane's ring and is not taken.
    const s = scene("lune");
    const gate = openGates(s, -6, 4.5, 2, 4.5);
    place(s.b, gate.a.x + gateCmd.radius + 0.3, 4.5);
    s.press(1, "mobility", gate.a.x - 5, 4.5);
    s.inputs[1]!.move = { x: -1, z: 0 };
    const ev = s.run(0.7);
    expect(hasStatus(s.b, "hover")).toBe(true);
    expect(of(ev, "portal")).toHaveLength(0);
    expect(s.b.x).toBeLessThan(gate.a.x - gateCmd.radius);
    // Gochu's Side Scuttle into the Crane's ring comes out of hers and runs on the same way.
    const t = scene("gochu");
    const pair = openGates(t, -6, 4.5, 2, 4.5);
    place(t.b, pair.a.x + gateCmd.radius + 1.5, 4.5);
    // (7 m, its old reach: the run out of the other ring stays clear of the wall.)
    t.press(1, "mobility", t.b.x - 7, 4.5);
    const dash = t.run(0.5);
    expect(of(dash, "portal").filter((e) => e.unit === t.b.id)).toHaveLength(1);
    expect(t.b.x).toBeLessThan(pair.b.x);
    expect(t.b.z).toBeCloseTo(4.5);
  });

  it("closes, both rings, when the Crane is killed", () => {
    const s = scene();
    const gate = openGates(s, -6, 4.5, 2, 4.5);
    hurt(ctxOf(s.state), s.pet, crane.hp, s.b);
    expect(s.pet.dead).toBe(true);
    const ev = s.run(TICK_DT);
    expect(of(ev, "gateClose").map((e) => e.id)).toEqual([gate.id]);
    expect(s.state.gates).toHaveLength(0);
    // Nothing is carried any more.
    place(s.b, gate.a.x, gate.a.z);
    expect(of(s.run(0.2), "portal")).toHaveLength(0);
    expect(dist(s.b, gate.a)).toBeLessThan(0.1);
  });

  it("commanded again while out, the Crane's ring moves and hers stays and she arrives immediately", () => {
    const s = scene();
    place(s.b, 0, -10);
    const gate = openGates(s, -6, 4.5, 2, 4.5);
    const hers = { ...gate.b };
    // (In a match the command's cooldown outlasts the Crane: this is the range's free cooldowns, or a shorter cooldown to come.)
    s.a.cooldowns.companion = 0;
    s.a.energy = rules.energy.max;
    s.press(0, "companion", 2, 10);
    const ev = s.run(0.2);
    expect(of(ev, "gateClose")).toHaveLength(1);
    expect(of(ev, "gateOpen")).toHaveLength(1);
    expect(dist(s.a, gate.a)).toBeLessThan(0.1);
    const moved = gateOf(s.state, s.a.id)!;
    expect(s.state.gates).toHaveLength(1);
    expect(moved.id).toBe(gate.id);
    expect(moved.open).toBe(true);
    expect(dist(moved.b, hers)).toBeLessThan(1e-9);
    expect(dist(moved.a, { x: 2, z: 10 })).toBeLessThan(1e-6);
    // And it hangs its whole time again from there.
    expect(s.pet.modeTime).toBeGreaterThan(gateCmd.duration - 1);
  });

  it("is in the snapshot: a copy of the state goes on identically while a pair is open", () => {
    const s = scene("pyra");
    const gate = openGates(s, -6, 4.5, 2, 4.5, { x: -9, z: 4.5 });
    place(s.b, gate.a.x + 3, 4.5);
    s.press(0, "primary", gate.b.x, 4.5);
    s.inputs[1]!.move = { x: -1, z: 0 };
    const copy = JSON.parse(JSON.stringify(s.state)) as MatchState;
    const inputs = s.inputs.map((i) => ({ ...i }));
    for (let i = 0; i < 90; i++) {
      step(s.state, s.inputs);
      step(copy, inputs);
      for (const input of [...s.inputs, ...inputs]) input.press = [];
    }
    expect(copy).toEqual(s.state);
  });
});

describe("Slip", () => {
  it("blinks to the aim, within its range, when the Crane is not out", () => {
    const s = scene();
    place(s.b, 0, -10);
    place(s.a, -6, 4.5);
    s.press(0, "mobility", 6, 4.5);
    const ev = s.run(0.4);
    expect(of(ev, "blink")).toHaveLength(1);
    expect(s.a.x).toBeCloseTo(-6 + slip.maxRange);
    expect(s.a.z).toBeCloseTo(4.5);
  });

  it("folds to the Crane instead when it is out within range: beside its gate, on the cursor's side, not on it", () => {
    const s = scene();
    place(s.b, 0, -10);
    const gate = openGates(s, -6, 4.5, 2, 4.5, { x: -3, z: 10 });
    expect(dist(s.a, s.pet)).toBeLessThan(slip.toCompanion!.range);
    // The cursor far to the west of everything: she lands on the west side of the Crane's ring.
    s.press(0, "mobility", -14, 4.5);
    const ev = s.run(0.4);
    expect(of(ev, "blink")).toHaveLength(1);
    expect(s.a.x).toBeLessThan(gate.a.x);
    expect(s.a.z).toBeCloseTo(4.5);
    expect(dist(s.a, gate.a)).toBeGreaterThan(gateCmd.radius + s.a.radius);
    expect(dist(s.a, gate.a)).toBeLessThan(gateCmd.radius + s.a.radius + 0.5);
    // Beside the ring, not in it: the gate does not take her.
    expect(of(ev, "portal")).toHaveLength(0);
  });

  it("is Immaterial from the press, through the wind-up and for a moment after she arrives; acting again ends it", () => {
    const after = slip.immaterial!.after!;
    const s = scene("pyra");
    place(s.a, -6, 4.5);
    place(s.b, 6, 4.5);
    s.press(0, "mobility", 0, 4.5);
    s.run(TICK_DT);
    // From the first tick of the wind-up: a stun does not take hold, so nothing stops it.
    expect(s.a.cast?.slot).toBe("mobility");
    expect(immaterialPhase(s.a)).toBe("windup");
    expect(applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 1 }, { source: s.b })).toBe(false);
    s.run(slip.castTime!);
    expect(s.a.cast).toBeNull();
    expect(s.a.x).toBeCloseTo(0);
    // Arrived: still not there to be hit, for `after`.
    expect(immaterialPhase(s.a)).toBe("after");
    const hp = s.a.hp;
    expect(hurt(ctxOf(s.state), s.a, 20, s.b)).toBe(false);
    expect(s.a.hp).toBe(hp);
    s.run(after - 2 * TICK_DT);
    expect(isImmaterial(s.a)).toBe(true);
    s.run(2 * TICK_DT);
    expect(isImmaterial(s.a), "back in full").toBe(false);
    // Pressing anything in those frames brings her back at once.
    const t = scene("pyra");
    place(t.a, -6, 4.5);
    place(t.b, 6, 4.5);
    t.press(0, "mobility", 0, 4.5);
    t.run(slip.castTime! + rules.afterCast.other + 3 * TICK_DT);
    expect(immaterialPhase(t.a)).toBe("after");
    t.press(0, "primary", 6, 4.5);
    t.run(TICK_DT);
    expect(t.a.cast?.slot).toBe("primary");
    expect(isImmaterial(t.a)).toBe(false);
  });

  it("is an ordinary blink again when the Crane is further than its range", () => {
    const s = scene();
    place(s.b, 0, -10);
    openGates(s, -6, 4.5, 2, 4.5, { x: -13, z: -4 });
    expect(dist(s.a, s.pet)).toBeGreaterThan(slip.toCompanion!.range);
    s.press(0, "mobility", 0, -4);
    s.run(0.4);
    expect(s.a.x).toBeCloseTo(-13 + slip.maxRange);
    expect(s.a.z).toBeCloseTo(-4);
  });
});

describe("Pleat", () => {
  it.each([[1.1, "pause"], [1.6, "locked"]] as const)("swallows a stationary disc at %ss (%s)", (time, phase) => {
    const s = scene("ferro");
    place(s.a, -9, 4.5);
    place(s.b, 6, 4.5);
    s.a.face = Math.PI / 2;
    s.press(1, "secondary", -7, 4.5);
    s.run(time);
    expect(s.state.projectiles[0]?.disc?.phase).toBe(phase);
    s.press(0, "q", -7, 4.5);
    const ev = s.run(0.05);
    expect(of(ev, "projectileEnd").map(e => e.reason)).toEqual(["swallowed"]);
    expect(s.state.projectiles).toHaveLength(0);
  });


  /** Pyra at (3, 9) shoots a bolt west at Senba at (-3, 9), who folds the air in front of her as it flies (off the dais: no energy comes with time there). */
  function shotAt(ex: boolean) {
    const s = scene("pyra");
    place(s.a, -3, 9);
    place(s.b, 3, 9);
    s.a.face = Math.PI / 2;
    s.press(1, "primary", -3, 9);
    s.press(0, "q", 3, 9, ex);
    return s;
  }

  it("swallows an enemy shot that flies into it; nothing comes back", () => {
    const s = shotAt(false);
    const hp = s.a.hp;
    const ev = s.run(pleat.duration + 1);
    expect(of(ev, "wellOpen")).toHaveLength(1);
    expect(of(ev, "projectileEnd").map((e) => e.reason)).toEqual(["swallowed"]);
    expect(of(ev, "wellReturn")).toHaveLength(0);
    expect(s.a.hp).toBe(hp);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(s.a.energy).toBe(QUARTER);
  });

  it("Return to Sender: when it closes, the shots it swallowed fly back the way they came, as hers", () => {
    const s = shotAt(true);
    const primary = pyra.abilities.primary;
    if (primary?.kind !== "projectile") throw new Error("expected Fire Bolt");
    const bolt = primary.onHit.damage;
    const swallowed = s.run(pleat.duration - 0.2);
    expect(of(swallowed, "abilityFire").some((e) => e.unit === s.a.id && e.abilityId === pleat.ex!.id)).toBe(true);
    expect(of(swallowed, "projectileEnd").map((e) => e.reason)).toEqual(["swallowed"]);
    expect(s.state.wells[0]!.kept).toHaveLength(1);
    expect(s.state.projectiles).toHaveLength(0);
    expect(s.b.hp).toBe(s.b.maxHp);
    const back = s.run(1.2);
    expect(of(back, "wellReturn").map((e) => e.count)).toEqual([1]);
    const hits = of(back, "damage").filter((e) => e.target === s.b.id);
    expect(hits).toHaveLength(1);
    // Hers: credited to her, for the bolt's own damage.
    expect(hits[0]!.source).toBe(s.a.id);
    expect(hits[0]!.amount).toBeCloseTo(bolt);
    expect(s.a.hp).toBe(s.a.maxHp);
    // The EX's quarter of the bar, less what the returned bolt earned.
    expect(s.a.energy).toBeCloseTo(QUARTER - rules.energy.exCost + bolt * rules.energy.perDamage);
  });

  it("with the Crane's gates open, a shot it swallows flies on out of the gate under the Crane, as hers: in the shooter's back", () => {
    const s = scene("pyra");
    // Her gate at (-3, 4.5), off the bolt's line; the Crane's at (6.5, 9), behind Pyra; Senba put back at (-3, 9).
    const gate = openGates(s, -3, 4.5, 6.5, 9, { x: -3, z: 9 });
    place(s.b, 3, 9);
    s.a.face = Math.PI / 2;
    s.press(1, "primary", -3, 9);
    s.press(0, "q", 3, 9);
    const ev = s.run(1.5);
    expect(of(ev, "projectileEnd").map((e) => e.reason)[0]).toBe("swallowed");
    const out = of(ev, "wellPass");
    expect(out).toHaveLength(1);
    expect(dist(out[0]!, gate.a)).toBeLessThan(1e-6);
    expect(of(ev, "projectileEnd")[0]!.well).toBe(out[0]!.id);
    expect(out[0]!.dx).toBeCloseTo(-1);
    expect(out[0]!.dz).toBeCloseTo(0);
    const hits = of(ev, "damage").filter((e) => e.target === s.b.id);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.source).toBe(s.a.id);
    expect(s.a.hp).toBe(s.a.maxHp);
  });

  it("Return to Sender keeps what it swallows even with the gates open: nothing goes through", () => {
    const s = scene("pyra");
    openGates(s, -3, 4.5, 6.5, 9, { x: -3, z: 9 });
    place(s.b, 3, 9);
    s.a.face = Math.PI / 2;
    s.a.energy = rules.energy.max;
    s.press(1, "primary", -3, 9);
    s.press(0, "q", 3, 9, true);
    const ev = s.run(pleat.duration - 0.2);
    expect(of(ev, "wellPass")).toHaveLength(0);
    expect(s.state.wells[0]!.kept).toHaveLength(1);
  });

  it.each([false, true])("pushes a diver behind Senba only on opening, without damage or a shield (EX %s)", (ex) => {
    const s = scene();
    place(s.a, -3, 4.5);
    place(s.b, -5, 4.5);
    const hp = s.b.hp;
    s.press(0, "q", 3, 4.5, ex);
    s.run(0.4);
    expect(s.b.x).toBeCloseTo(-6.5, 1);
    expect(s.b.hp).toBe(hp);
    expect(hasStatus(s.a, "shield")).toBe(false);
    place(s.b, -5, 4.5);
    s.run(0.4);
    expect(s.b.x).toBeCloseTo(-5, 1);
  });
});

describe("Paper Frog", () => {
  /** The circle goes off on the enemy standing at (0, 4.5): a frog. */
  function frogged(foe = "grakk") {
    const s = scene(foe);
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    const hp = s.b.hp;
    s.press(0, "e", 0, 4.5);
    const ev = s.run(frogAfter + 0.05);
    expect(hasStatus(s.b, "frog")).toBe(true);
    // A touch: it deals nothing.
    expect(s.b.hp).toBe(hp);
    expect(damageTo(ev, s.b)).toBe(0);
    return s;
  }

  it("forbids abilities and the basic attack; the frog still walks; it ends when its time is up", () => {
    const s = frogged();
    const x = s.b.x;
    for (const slot of ["primary", "secondary", "mobility", "q", "e", "ultimate"] as const) {
      s.b.energy = rules.energy.max;
      s.press(1, slot, -6, 4.5);
      const ev = s.run(0.1);
      expect(of(ev, "castStart").filter((e) => e.unit === s.b.id), slot).toHaveLength(0);
      expect(of(ev, "abilityFire").filter((e) => e.unit === s.b.id), slot).toHaveLength(0);
      expect(of(ev, "pressDenied").filter((e) => e.unit === s.b.id).map((e) => e.reason), slot).toEqual(["blocked"]);
    }
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.run(0.5);
    expect(s.b.x).toBeGreaterThan(x + 2);
    expect(hasStatus(s.b, "frog")).toBe(true);
    const ev = s.run(frog.duration);
    expect(hasStatus(s.b, "frog")).toBe(false);
    expect(of(ev, "statusEnd").filter((e) => e.status === "frog").map((e) => e.reason)).toEqual(["expired"]);
    // And it attacks again.
    s.press(1, "primary", s.b.x + 1, 4.5);
    expect(of(s.run(0.1), "castStart").filter((e) => e.unit === s.b.id)).toHaveLength(1);
  });

  it("slows the frog by its own steady 30%, which goes with it when it breaks", () => {
    const s = frogged();
    expect(frog.slow).toBe(0.3);
    // Steady: the same at the start and late in its time (it does not wear off).
    expect(statusSpeedFactor(s.b)).toBeCloseTo(1 - frog.slow!);
    s.run(frog.duration * 0.8);
    expect(hasStatus(s.b, "frog")).toBe(true);
    expect(statusSpeedFactor(s.b)).toBeCloseTo(1 - frog.slow!);
    // Broken by damage: he walks at his own speed again.
    hurt(ctxOf(s.state), s.b, frog.amount!, s.a);
    expect(hasStatus(s.b, "frog")).toBe(false);
    expect(statusSpeedFactor(s.b)).toBe(1);
  });

  it("a frog walks slower than he would: about 30% less ground in the same time", () => {
    const free = scene("grakk");
    place(free.b, 0, 4.5);
    free.inputs[1]!.move = { x: 1, z: 0 };
    free.run(1);
    const walked = free.b.x;
    const s = frogged();
    const x = s.b.x;
    s.inputs[1]!.move = { x: 1, z: 0 };
    s.run(1);
    expect((s.b.x - x) / walked).toBeCloseTo(1 - frog.slow!, 1);
  });

  it("amplifies damage by 25% through the breaking hit, then stops", () => {
    const s = frogged();
    const ctx = ctxOf(s.state);
    expect(statusOf(s.b, "frog")!.amount).toBe(frog.amount);
    // A touch that deals nothing (another circle, a slowing tick).
    applyOnHit(ctx, s.b, { damage: 0, status: [{ id: "slow", amount: 0.3, duration: 1 }] }, s.a, s.a.x, s.a.z);
    expect(statusOf(s.b, "frog")!.amount).toBe(frog.amount);
    const hp = s.b.hp;
    hurt(ctx, s.b, dart.onHit.damage, s.a);
    expect(statusOf(s.b, "frog")!.amount).toBeCloseTo(frog.amount! - 12.5);
    hurt(ctx, s.b, crease.onHit.damage, s.a);
    expect(s.b.hp).toBeCloseTo(hp - 12.5 - 22.5);
    expect(hasStatus(s.b, "frog")).toBe(false);
    hurt(ctx, s.b, dart.onHit.damage, s.a);
    expect(s.b.hp).toBeCloseTo(hp - 35 - 10);
    expect(of(ctx.events, "statusEnd").filter((e) => e.status === "frog").map((e) => e.reason)).toEqual(["broken"]);
  });

  it("interrupts a wind-up, and is not put on allies", () => {
    const s = scene("pyra", "grakk");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    place(s.ally!, 1, 4.5);
    s.press(0, "e", 0, 4.5);
    s.run(frogAfter - 0.2);
    // Pyra starts her Meteor's wind-up just before the circle goes off.
    s.b.energy = rules.energy.max;
    s.press(1, "ultimate", -6, 4.5);
    s.run(0.1);
    expect(s.b.cast).not.toBeNull();
    const ev = s.run(0.2);
    expect(hasStatus(s.b, "frog")).toBe(true);
    expect(s.b.cast).toBeNull();
    expect(of(ev, "castCancel").filter((e) => e.unit === s.b.id).map((e) => e.reason)).toEqual(["interrupted"]);
    expect(hasStatus(s.ally!, "frog")).toBe(false);
  });
});

describe("Fold Over", () => {
  it("puts an enemy beyond the crease at its mirror image, hurts and stuns it; who is out of its depth or length stays", () => {
    const s = scene("grakk", "pyra");
    const far = s.state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!;
    place(s.a, -6, 4.5);
    // The crease across her aim at x = -2, five meters to each side, four meters deep beyond it.
    place(s.b, 0, 3);
    // Her ally beyond the line too: not moved, not hurt.
    place(s.ally!, 1, 6);
    // The second enemy, deeper than the fold reaches.
    place(far, -2 + foldOver.depth + 1.5, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -2, 4.5);
    const wind = s.run(foldOver.castTime! + 0.05);
    expect(of(wind, "foldSpawn")).toHaveLength(1);
    expect(s.state.folds).toHaveLength(1);
    expect(s.state.folds[0]).toMatchObject({ x: -2, z: 4.5, nx: 1, halfLength: foldOver.halfLength, depth: foldOver.depth });
    expect(s.b.x).toBeCloseTo(0);
    const hp = s.b.hp;
    const ev = s.run(foldOver.delay + 0.05);
    expect(s.state.folds).toHaveLength(0);
    expect(of(ev, "foldBurst")).toHaveLength(1);
    // Two meters beyond the line: two meters on her side of it now, at the same place along it.
    expect(s.b.x).toBeCloseTo(-4);
    expect(s.b.z).toBeCloseTo(3);
    expect(of(ev, "foldMove")).toEqual([{ t: "foldMove", unit: s.b.id, fromX: 0, fromZ: 3, toX: -4, toZ: 3, slam: false }]);
    expect(hp - s.b.hp).toBeCloseTo(foldOver.onHit.damage);
    expect(statusTime(s.b, "stun")).toBeGreaterThan(foldStun.duration - 0.15);
    expect(statusTime(s.b, "stun")).toBeLessThanOrEqual(foldStun.duration);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(s.ally!.x).toBeCloseTo(1);
    expect(s.ally!.hp).toBe(s.ally!.maxHp);
    expect(far.x).toBeCloseTo(-2 + foldOver.depth + 1.5);
    expect(far.hp).toBe(far.maxHp);
    expect(s.a.energy).toBeCloseTo(foldOver.onHit.damage * rules.energy.perDamage);
  });

  it("leaves who stands on her side of the crease, and who stands past its ends", () => {
    const s = scene("grakk", "pyra");
    const other = s.state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!;
    place(s.a, -6, 4.5);
    place(s.b, -3, 4.5);
    place(other, 0, 4.5 + foldOver.halfLength + 1);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -2, 4.5);
    const ev = s.run(foldOver.castTime! + foldOver.delay + 0.1);
    expect(of(ev, "foldBurst")).toHaveLength(1);
    expect(of(ev, "foldMove")).toHaveLength(0);
    expect(damageTo(ev, s.b) + damageTo(ev, other)).toBe(0);
  });

  it("a mirror place inside something solid: set down beside it, and slammed on top", () => {
    const s = scene();
    // She stands east of the concrete wall at x = 8 and draws the crease at x = 6.5; the enemy 1.5 m beyond it would
    // land inside the wall.
    place(s.a, 12, 1.5);
    place(s.b, 5, 1.5);
    const hp = s.b.hp;
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 6.5, 1.5);
    const ev = s.run(foldOver.castTime! + foldOver.delay + 0.05);
    expect(of(ev, "foldMove").map((e) => e.slam)).toEqual([true]);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    // Beside the wall (0.35 thick each way), not in it.
    expect(Math.abs(s.b.x - 8)).toBeGreaterThanOrEqual(0.35 + s.b.radius - 1e-6);
    expect(Math.abs(s.b.x - 8)).toBeLessThan(0.35 + s.b.radius + 0.1);
    expect(s.b.z).toBeCloseTo(1.5);
    expect(hp - s.b.hp).toBeCloseTo(foldOver.onHit.damage + rules.slam.damage);
    // The slam's stun on top of the fold's own.
    expect(statusTime(s.b, "stun")).toBeGreaterThan(foldStun.duration + rules.slam.stun - 0.15);
  });

  it("a mirror place inside wood: set down beside it with a bump, not a slam (wood gives, ADR 0029)", () => {
    const s = scene();
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.alive)!;
    // The crease 1.5 m west of a crate, drawn from the east (within its reach): the enemy 1.5 m beyond it would land
    // inside the crate.
    place(s.a, crate.x + foldOver.maxRange - 1.5, crate.z);
    place(s.b, crate.x - 3, crate.z);
    const hp = s.b.hp;
    const crateHp = crate.hp;
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", crate.x - 1.5, crate.z);
    const ev = s.run(foldOver.castTime! + foldOver.delay + 0.05);
    expect(of(ev, "foldMove").map((e) => e.slam)).toEqual([false]);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(of(ev, "bump").map((e) => [e.unit, e.into])).toEqual([[s.b.id, { kind: "obstacle", id: crate.id }]]);
    // Beside the crate, not in it.
    expect(Math.hypot(s.b.x - crate.x, s.b.z - crate.z)).toBeGreaterThan(s.b.radius);
    expect(hp - s.b.hp).toBeCloseTo(foldOver.onHit.damage + rules.bump.damage);
    // The fold's own stun and no more; the bump's slow on top.
    expect(statusTime(s.b, "stun")).toBeLessThanOrEqual(foldStun.duration);
    expect(statusTime(s.b, "slow")).toBeGreaterThan(0);
    // Set down, not thrown: the wood takes nothing.
    expect(crate.hp).toBe(crateHp);
  });

  it("is a ground strike no stance turns, passes under a leap, and moves nobody who cannot be moved", () => {
    // Grakk's Counter does not parry it.
    const s = scene("grakk");
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -2, 4.5);
    s.run(foldOver.castTime! + foldOver.delay - 0.2);
    s.press(1, "q", -6, 4.5);
    const ev = s.run(0.3);
    expect(of(ev, "counter")).toHaveLength(0);
    expect(s.b.x).toBeCloseTo(-4);
    // In the air over it, Grakk is not caught.
    const t = scene("grakk");
    place(t.a, -6, 4.5);
    place(t.b, 0, 4.5);
    t.a.energy = rules.energy.max;
    t.press(0, "ultimate", -2, 4.5);
    t.run(foldOver.castTime! + foldOver.delay - 0.25);
    t.press(1, "mobility", 0.5, 4.5);
    const air = t.run(0.3);
    expect(of(air, "foldBurst")).toHaveLength(1);
    expect(of(air, "foldMove")).toHaveLength(0);
    expect(damageTo(air, t.b)).toBe(0);
    // Stoneskin blocks the displacement even though it no longer grants damage immunity.
    const c = scene("cairn");
    place(c.a, -6, 4.5);
    place(c.b, 0, 4.5);
    c.a.energy = rules.energy.max;
    c.press(0, "ultimate", -2, 4.5);
    c.run(foldOver.castTime! + foldOver.delay - 0.2);
    c.press(1, "q", 0, 4.5);
    const braced = c.run(0.3);
    expect(of(braced, "foldMove")).toHaveLength(0);
    expect(c.b.x).toBeCloseTo(0);
  });
});

describe("Senba's bot", () => {
  const botCtx = (state: MatchState, seed: number): Ctx => ({ state, events: [], rng: createRng(seed), dt: TICK_DT });

  it("aims a dart into her own ring when the enemy stands in line with the far one and there is no straight shot", () => {
    const s = scene();
    // Her ring at (-3, 2), the Crane's at (3, 10): the enemy east of it, out of a dart's reach from where she stands.
    const gate = openGates(s, -3, 2, 3, 10, { x: -6.5, z: 2 });
    place(s.b, gate.a.x + 3, gate.a.z);
    expect(dist(s.a, s.b)).toBeGreaterThan(dart.range);
    s.a.controller = "bot";
    // A steady hand: the line through the pair is what is asked here, not the bot's aim error.
    const ai = s.state.bots[s.a.slot]!;
    let aimed: PlayerInput | undefined;
    for (let seed = 1; seed <= 20 && !aimed; seed++) {
      ai.think = 1;
      ai.aimError = 0;
      const input = botInput(botCtx(s.state, seed), s.a);
      if (input.press.includes("primary")) aimed = input;
    }
    expect(aimed).toBeDefined();
    // At the enemy's image on her side of the pair: three meters east of her own ring, on the line through it.
    expect(aimed!.aim.x).toBeCloseTo(gate.b.x + 3, 0);
    expect(aimed!.aim.z).toBeCloseTo(gate.b.z, 0);
  });

  it("sends the Crane beside the enemy from a distance, and draws the crease on her side of an enemy in reach", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    s.a.controller = "bot";
    let sent: PlayerInput | undefined;
    for (let seed = 1; seed <= 400 && !sent; seed++) {
      const input = botInput(botCtx(s.state, seed), s.a);
      if (input.press.includes("companion")) sent = input;
    }
    expect(sent).toBeDefined();
    const off = dist(sent!.aim, s.b);
    expect(off).toBeGreaterThan(gateCmd.radius + s.b.radius);
    expect(off).toBeLessThan(gateCmd.radius + s.b.radius + 1);
    // With the bar full and the enemy held, the crease: between them, the enemy in the middle of what folds.
    s.a.energy = rules.energy.max;
    s.a.cooldowns.companion = 5;
    s.b.cast = { slot: "primary", time: 0.3, total: 0.3 };
    let drawn: PlayerInput | undefined;
    for (let seed = 1; seed <= 400 && !drawn; seed++) {
      const input = botInput(botCtx(s.state, seed), s.a);
      if (input.press.includes("ultimate")) drawn = input;
    }
    expect(drawn).toBeDefined();
    expect(drawn!.aim.x).toBeCloseTo(s.b.x - foldOver.depth / 2);
    expect(drawn!.aim.z).toBeCloseTo(4.5);
  });

  it("plays whole rounds against a bot without breaking the rules of a match", () => {
    const state = createMatch({ testGround: true, seed: 11, mode: "duel", players: [{ champion: "fold", controller: "bot" }, { champion: "tally", controller: "bot" }] });
    const fired = new Set<string>();
    let gates = 0;
    for (let t = 0; t < 60 / TICK_DT && state.phase !== "matchEnd"; t++) {
      for (const e of step(state, [null, null])) {
        if (e.t === "abilityFire") fired.add(e.abilityId);
        if (e.t === "gateOpen") gates++;
      }
      for (const u of state.units) expect(Number.isFinite(u.x) && Number.isFinite(u.z)).toBe(true);
    }
    expect(fired.has(dart.id)).toBe(true);
    expect(fired.has(fold.abilities.companion!.id)).toBe(true);
    expect(gates).toBeGreaterThan(0);
    // A whole bot match: a second alone, more on a loaded runner.
  }, 30_000);
});
