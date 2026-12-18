// Tala, the clockwork sheriff (docs/champions/tala.md): a drum that empties and reloads, a blast that throws both ways, a
// shot that disarms, a mine that runs its prey down, and a volley whose last slug throws.
import { describe, expect, it } from "vitest";
import { STATUSES, STATUS_IDS, rules, tally, ticker, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, step, trainingCommand, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { hurt, shoveDistance } from "./combat.ts";
import { stolenBy } from "./projectiles.ts";
import { applyStatus } from "./status.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  pet: CompanionUnit;
  inputs: [PlayerInput, PlayerInput];
  press(who: 0 | 1, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** Tala (team 0) against `foe` (team 1), both human and standing still, past the countdown. */
const QUARTER = rules.energy.commandCost;

function scene(foe = "pyra"): Scene {
  const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "tally", controller: "human" }, { champion: foe, controller: "human" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const a = championOfTeam(state, 0);
  // A quarter of the bar in every hand: these tests are about the kit, not the opening (a round starts empty).
  for (const u of state.units) if (u.kind === "champion") u.energy = QUARTER;
  const s: Scene = {
    state,
    a,
    b: championOfTeam(state, 1),
    pet: companionOf(state, a)!,
    inputs,
    press(who, slot, x, z, ex = false) {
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

const shot = tally.abilities.primary!;
const fanfire = shot.ex!;
const longshot = tally.abilities.secondary!;
const kickback = tally.abilities.mobility!;
const overwind = tally.abilities.q!;
const drumfire = tally.abilities.ultimate!;
if (shot.kind !== "projectile" || !shot.magazine || fanfire.kind !== "projectile" || kickback.kind !== "recoil" || overwind.kind !== "buff" || !overwind.spendsMagazine || drumfire.kind !== "projectile" || ticker.command.kind !== "chase") {
  throw new Error("Tala's kit changed shape: these tests are written for a drum, a recoil, a buff paid with the drum, a volley and a mine");
}
it("extends the regular revolver only", () => {
  expect(shot.range).toBe(9);
  expect(fanfire.range).toBe(8.5);
});

const drum = shot.magazine;
/** Seconds of the Overwind a round in the drum buys. */
const perRound = overwind.spendsMagazine.perRound;
const heat = drum.damage!;
/** What a whole drum deals when every round lands. */
const drumDamage = heat.reduce((sum, d) => sum + d, 0);
const mine = ticker.command;
/** Seconds from one shot of a held basic attack to the next. */
const cadence = (shot.castTime ?? 0) + shot.cooldown;

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3] (its face at x = 7.4); the line z = 2 up to it
// is clear, and so is the line z = 4.5 from x = -9 to x = 6.

describe("Six-Shooter: a drum of six", () => {
  it("fires six rounds, then reloads: no basic attack until the drum is full again, and the status says so", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    expect(s.a.ammo).toBe(drum.rounds);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    // Long enough for a seventh shot, were there one.
    const volley = s.run(cadence * drum.rounds + 0.2);
    expect(fired(volley, s.a)).toEqual(Array(drum.rounds).fill(shot.id));
    expect(s.a.ammo).toBe(0);
    expect(hasStatus(s.a, "reload")).toBe(true);
    // The rest of the reload: still nothing.
    expect(fired(s.run(drum.reload - 0.4), s.a)).toEqual([]);
    const after = s.run(0.6);
    expect(hasStatus(s.a, "reload")).toBe(false);
    expect(fired(after, s.a).length).toBeGreaterThanOrEqual(1);
    expect(s.a.ammo).toBeLessThan(drum.rounds);
  });

  it("is topped up when left alone with rounds missing, without the reload", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    const two = s.run(cadence * 2);
    expect(fired(two, s.a)).toHaveLength(2);
    s.inputs[0].holdPrimary = false;
    expect(s.a.ammo).toBe(drum.rounds - 2);
    // The pause is counted from the last shot, which left a moment before the button was let go.
    const idle = s.run(drum.idle - cadence);
    expect(s.a.ammo).toBe(drum.rounds - 2);
    idle.push(...s.run(cadence + 0.1));
    expect(s.a.ammo).toBe(drum.rounds);
    expect(of(idle, "status").some((e) => e.status === "reload")).toBe(false);
  });

  it("does not slow: a bullet takes its damage off and nothing else", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 4, 4.5);
    s.press(0, "primary", 4, 4.5);
    s.run(0.5);
    expect(s.b.hp).toBe(s.b.maxHp - shot.onHit.damage);
    expect(STATUS_IDS.filter((id) => hasStatus(s.b, id))).toEqual([]);
  });

  it("reload is a status of its own kind: it forbids the basic attack and nothing else, and a cleanse does not lift it", () => {
    expect(STATUSES.reload.blocks).toEqual({ basic: true });
    expect(STATUSES.reload.category).toBe("stance");
  });
});

describe("Fanfire: the EX of the basic attack", () => {
  it("fires every round left at once, as a fan, and leaves the drum empty and reloading", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 2, 4.5);
    s.a.energy = rules.energy.exCost;
    s.press(0, "primary", 2, 4.5, true);
    const ev = s.run((fanfire.castTime ?? 0) + 0.3);
    expect(fired(ev, s.a)).toEqual([fanfire.id]);
    expect(of(ev, "projectileSpawn")).toHaveLength(drum.rounds);
    // Paid in full: what is on the bar now is what the hit and the clock gave back.
    expect(s.a.energy - fanfire.onHit.damage * rules.energy.perDamage).toBeLessThan(1.5);
    expect(s.a.ammo).toBe(0);
    expect(hasStatus(s.a, "reload")).toBe(true);
    // One blast, however many bullets of it touch: a shove, not six hits.
    expect(s.b.hp).toBe(s.b.maxHp - fanfire.onHit.damage);
  });

  it("turned back on her at the muzzle it throws her as hard as it would have thrown: its distance is from where it turned", () => {
    const s = scene();
    const wall = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    // Her back to the concrete, the foe at the far end of the blast's reach.
    place(s.a, wall.x - wall.halfDepth - s.a.radius - 0.6, 0);
    place(s.b, s.a.x - 8, 0);
    s.a.energy = rules.energy.exCost;
    s.press(0, "primary", s.b.x, 0, true);
    let shots: MatchState["projectiles"] = [];
    for (let t = 0; t < 1 && !shots.length; t += TICK_DT) {
      s.run(TICK_DT);
      shots = s.state.projectiles.filter((p) => p.owner === s.a.id);
    }
    expect(shots.length).toBeGreaterThan(0);
    // Turned where they are, as a deflect turns them (NovaAbility.deflect): the foe's from here on, flying back.
    for (const p of shots) {
      stolenBy(ctxOf(s.state), p, s.b);
      p.vx = -p.vx;
      p.vz = -p.vz;
    }
    const ev = s.run(0.4);
    // Point-blank from where it turned: the whole throw, which is a strong one, into the wall behind her.
    expect(of(ev, "slam").some((e) => e.unit === s.a.id)).toBe(true);
  });

  it("has a timer of its own: the revolver fires again after the reload, the Fanfire only once its cooldown is over", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.a.energy = rules.energy.max;
    s.press(0, "primary", 5, 4.5, true);
    s.run((fanfire.castTime ?? 0) + drum.reload + 0.1);
    expect(s.a.ammo).toBe(drum.rounds);
    const timer = fanfire.exCooldown!;
    expect(timer).toBeGreaterThan(drum.reload);
    // The plain shot is not held back by it.
    s.press(0, "primary", 5, 4.5);
    expect(fired(s.run(cadence), s.a)).toEqual([shot.id]);
    // (Past the moment after the shot, rules.afterCast, which a press would wait out without a word.)
    s.run(rules.afterCast.basicRanged);
    // The EX is, and the press says why.
    s.press(0, "primary", 5, 4.5, true);
    const denied = s.run(TICK_DT);
    expect(fired(denied, s.a)).toEqual([]);
    expect(of(denied, "pressDenied").find((e) => e.unit === s.a.id)).toMatchObject({ slot: "primary", ex: true, reason: "cooldown" });
    s.run(s.a.exCooldowns.primary + TICK_DT);
    s.press(0, "primary", 5, 4.5, true);
    expect(fired(s.run((fanfire.castTime ?? 0) + 0.1), s.a)).toEqual([fanfire.id]);
  });

  it("shoves hardest at the muzzle and least at the end of its reach", () => {
    const blast = fanfire.onHit.knockback!;
    const thrown = (gap: number): number => {
      const s = scene("quill");
      place(s.a, -6, 4.5);
      place(s.b, -6 + gap, 4.5);
      s.a.energy = rules.energy.exCost;
      s.press(0, "primary", -6 + gap, 4.5, true);
      s.run((fanfire.castTime ?? 0) + 1);
      return s.b.x - (-6 + gap);
    };
    // Hystrix weighs 1: he flies what the shove says.
    expect(thrown(1.6)).toBeCloseTo(blast.distance, 1);
    const far = thrown(8);
    expect(far).toBeGreaterThan(blast.falloff!.min - 0.05);
    expect(far).toBeLessThan(blast.distance / 2);
    expect(shoveDistance(blast, 0)).toBe(blast.distance);
    expect(shoveDistance(blast, 100)).toBe(blast.falloff!.min);
    expect(shoveDistance(blast, (blast.falloff!.from + blast.falloff!.to) / 2)).toBeCloseTo((blast.distance + blast.falloff!.min) / 2);
  });

  it("fires only what is left: three rounds after three shots", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    s.run(cadence * 3);
    s.inputs[0].holdPrimary = false;
    expect(s.a.ammo).toBe(3);
    s.a.energy = rules.energy.exCost;
    // Wait for the shared button before pressing the EX.
    s.run(s.a.cooldowns.primary + TICK_DT);
    s.press(0, "primary", 5, 4.5, true);
    const ev = s.run((fanfire.castTime ?? 0) + 0.3);
    expect(fired(ev, s.a)).toEqual([fanfire.id]);
    expect(of(ev, "projectileSpawn")).toHaveLength(3);
    expect(s.a.ammo).toBe(0);
  });

  it("does not start on an empty drum, and costs nothing then", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    s.run(cadence * drum.rounds + 0.05);
    s.inputs[0].holdPrimary = false;
    expect(hasStatus(s.a, "reload")).toBe(true);
    s.a.energy = rules.energy.exCost;
    s.run(s.a.cooldowns.primary + TICK_DT);
    expect(hasStatus(s.a, "reload")).toBe(true);
    s.press(0, "primary", 5, 4.5, true);
    const ev = s.run(0.2);
    expect(fired(ev, s.a)).toEqual([]);
    // Refused for the empty drum, and it says so (the reload is what blocks the button, the drum is why).
    expect(of(ev, "pressDenied")[0]).toMatchObject({ slot: "primary", reason: "reload" });
    expect(s.a.energy).toBeGreaterThanOrEqual(rules.energy.exCost);
  });
});

describe("Kickback: a blast in front, thrown back the other way", () => {
  it("throws the enemy into the wall behind them, throws her back, and fills the drum", () => {
    const s = scene();
    place(s.a, 4.4, 2);
    place(s.b, 6.2, 2);
    // An empty drum, half way through its reload.
    s.a.ammo = 0;
    applyStatus(ctxOf(s.state), s.a, { id: "reload", duration: drum.reload }, { source: s.a, slot: "primary" });
    s.press(0, "mobility", 6.2, 2);
    const ev = s.run((kickback.castTime ?? 0) + kickback.duration + 0.2);
    expect(fired(ev, s.a)).toEqual([kickback.id]);
    expect(of(ev, "slam").map((e) => e.unit)).toEqual([s.b.id]);
    expect(hasStatus(s.b, "stun")).toBe(true);
    expect(s.b.hp).toBe(s.b.maxHp - kickback.cone.onHit.damage - rules.slam.damage);
    // She went the other way, the whole distance: nothing stands on that line.
    expect(s.a.x).toBeCloseTo(4.4 - kickback.distance, 1);
    expect(s.a.z).toBeCloseTo(2, 1);
    expect(s.a.ammo).toBe(drum.rounds);
    expect(hasStatus(s.a, "reload")).toBe(false);
  });

  it("throws her back through the air, over a tall wall behind her", () => {
    const s = scene();
    // The concrete wall at x = 8 stands between where she is and where she is thrown.
    place(s.a, 9.5, 1);
    place(s.b, 11.5, 1);
    s.press(0, "mobility", 11.5, 1);
    s.run((kickback.castTime ?? 0) + kickback.duration / 2);
    expect(s.a.leap, "in the air").not.toBeNull();
    s.run(kickback.duration / 2 + 0.2);
    expect(s.a.leap).toBeNull();
    expect(s.a.x).toBeCloseTo(9.5 - kickback.distance, 1);
    expect(s.a.z).toBeCloseTo(1, 1);
  });

  it("is mobility: a root keeps her where she is", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 1.8, 4.5);
    applyStatus(ctxOf(s.state), s.a, { id: "root", duration: 2 }, { source: s.b });
    s.press(0, "mobility", 1.8, 4.5);
    expect(fired(s.run(0.6), s.a)).toEqual([]);
    expect(s.a.x).toBeCloseTo(0);
  });
});

describe("The drum runs hotter as it empties", () => {
  it("every round is hit harder than the one before, and the count is the drum's own", () => {
    const s = scene("cairn");
    place(s.a, 0, 4.5);
    place(s.b, 4, 4.5);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 4, z: 4.5 };
    const ev = s.run(cadence * drum.rounds + 0.3);
    const hits = of(ev, "damage").filter((e) => e.target === s.b.id).map((e) => e.amount);
    expect(hits).toEqual([...heat]);
    expect(s.b.hp).toBe(s.b.maxHp - drumDamage);
  });

  it("a full drum starts cold again, whatever filled it: the Kickback gives the rounds back and takes the heat away", () => {
    const s = scene("cairn");
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    // Four rounds out: the next would be the fifth, a hot one.
    s.run(cadence * 4);
    s.inputs[0].holdPrimary = false;
    expect(s.a.ammo).toBe(2);
    s.press(0, "mobility", 5, 4.5);
    s.run((kickback.castTime ?? 0) + kickback.duration + 0.2);
    expect(s.a.ammo).toBe(drum.rounds);
    place(s.b, s.a.x + 4, s.a.z);
    s.press(0, "primary", s.b.x, s.b.z);
    const ev = s.run(0.5);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id).map((e) => e.amount)).toEqual([heat[0]]);
  });
});

describe("Overwind: the rounds left, fed to her spring", () => {
  const haste = overwind.status.find((st) => st.id === "haste")!;

  it("gives haste for every round in the drum, empties it and starts the reload", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.press(0, "q", 5, 4.5);
    const ev = s.run(TICK_DT * 2);
    expect(fired(ev, s.a)).toEqual([overwind.id]);
    expect(of(ev, "status").find((e) => e.status === "haste")?.duration).toBeCloseTo(perRound * drum.rounds);
    expect(haste.duration).toBeCloseTo(perRound * drum.rounds);
    expect(s.a.ammo).toBe(0);
    expect(hasStatus(s.a, "reload")).toBe(true);
    // The drum is back long before the spring has run down: she shoots again on the run.
    s.run(drum.reload + 0.1);
    expect(s.a.ammo).toBe(drum.rounds);
    expect(hasStatus(s.a, "haste")).toBe(true);
  });

  it("with two rounds left it lasts a third as long", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    s.run(cadence * 4);
    s.inputs[0].holdPrimary = false;
    expect(s.a.ammo).toBe(2);
    s.run(rules.afterCast.basicRanged);
    s.press(0, "q", 5, 4.5);
    const ev = s.run(TICK_DT * 2);
    expect(of(ev, "status").find((e) => e.status === "haste")?.duration).toBeCloseTo(perRound * 2);
  });

  it("throws off what slows or holds her, and makes her faster", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    const ctx = ctxOf(s.state);
    applyStatus(ctx, s.a, { id: "slow", duration: 3, amount: 0.4 }, { source: s.b });
    applyStatus(ctx, s.a, { id: "root", duration: 3 }, { source: s.b });
    s.press(0, "q", 5, 4.5);
    s.inputs[0].move = { x: 1, z: 0 };
    s.run(1);
    expect(hasStatus(s.a, "slow")).toBe(false);
    expect(hasStatus(s.a, "root")).toBe(false);
    // A second of running at 35% over her own pace (less the moment it takes to get going).
    expect(s.a.x).toBeGreaterThan(rules.movement.speed * (1 + haste.amount!) * 0.9);
  });

  it("does not start on an empty drum", () => {
    const s = scene();
    place(s.a, 0, 4.5);
    place(s.b, 0, -12);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    s.run(cadence * drum.rounds + 0.05);
    s.inputs[0].holdPrimary = false;
    expect(hasStatus(s.a, "reload")).toBe(true);
    s.press(0, "q", 5, 4.5);
    expect(fired(s.run(0.2), s.a)).toEqual([]);
    expect(hasStatus(s.a, "haste")).toBe(false);
  });
});

describe("Around the drum", () => {
  it("a bot does not press the Overwind on an empty drum: it goes on to what it can do", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "tally", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    for (let t = 0; t < (rules.countdown + 0.1) / TICK_DT; t++) step(state, [null, emptyInput()]);
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, 0, 4.5);
    place(foe, 6, 4.5);
    const ctx = ctxOf(state);
    bot.ammo = 0;
    applyStatus(ctx, bot, { id: "reload", duration: drum.reload }, { source: bot, slot: "primary" });
    applyStatus(ctx, bot, { id: "slow", duration: 2, amount: 0.3 }, { source: foe });
    for (let seed = 1; seed <= 40; seed++) {
      const input = botInput({ state, events: [], rng: createRng(seed), dt: TICK_DT }, bot);
      expect(input.press).not.toContain("q");
    }
  });

  it("on the training range, resetting cooldowns fills the drum and ends the reload", () => {
    const state = createMatch({ testGround: true, seed: 5, mode: "training", players: [{ champion: "tally", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
    const me = championOfTeam(state, 0);
    me.ammo = 0;
    applyStatus(ctxOf(state), me, { id: "reload", duration: drum.reload }, { source: me, slot: "primary" });
    trainingCommand(state, { t: "resetCooldowns" });
    expect(me.ammo).toBe(drum.rounds);
    expect(hasStatus(me, "reload")).toBe(false);
  });

  it("on the training range, No CD leaves the drum alone: it still runs dry and reloads", () => {
    const state = createMatch({ testGround: true, seed: 5, mode: "training", players: [{ champion: "tally", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
    const me = championOfTeam(state, 0);
    trainingCommand(state, { t: "toggleFreeCooldowns" });
    me.ammo = 0;
    applyStatus(ctxOf(state), me, { id: "reload", duration: drum.reload }, { source: me, slot: "primary" });
    step(state, [emptyInput(), null]);
    expect(me.ammo).toBe(0);
    expect(hasStatus(me, "reload")).toBe(true);
  });
});

describe("Ticker: a mine on legs", () => {
  it("lies where it was thrown, wakes, runs at a foe within reach and blows up on touch", () => {
    const s = scene();
    place(s.a, -5, 4.5);
    place(s.b, 2, 4.5);
    s.press(0, "companion", 0, 4.5);
    const flight = s.run(0.35);
    expect(of(flight, "companionSummon")).toHaveLength(1);
    expect(s.pet.mode).toBe("arm");
    expect(Math.hypot(s.pet.x - 0, s.pet.z - 4.5)).toBeLessThan(rules.companion.arriveDistance);
    // Not before it has lain its time.
    const lying = s.run(mine.armTime - 0.15);
    expect(of(lying, "companionArmed")).toEqual([]);
    expect(s.b.hp).toBe(s.b.maxHp);
    const ev = s.run(0.7);
    expect(of(ev, "companionArmed")).toHaveLength(1);
    expect(of(ev, "companionChase").map((e) => e.target)).toEqual([s.b.id]);
    expect(of(ev, "companionBlast")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - mine.onHit.damage);
    // Thrown away from it: further along the line it came running on.
    s.run(0.3);
    expect(s.b.x).toBeGreaterThan(2 + 2.5);
    // Gone, not killed: it can be thrown again as soon as the command is ready.
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(0);
  });

  it("with nobody within reach it waits, and goes off when its fuse is over", () => {
    const s = scene();
    place(s.a, -5, 4.5);
    place(s.b, 0, -12);
    s.press(0, "companion", 0, 4.5);
    const early = s.run(0.35 + mine.armTime + mine.fuse - 0.3);
    expect(of(early, "companionBlast")).toEqual([]);
    expect(of(early, "companionChase")).toEqual([]);
    expect(of(s.run(0.5), "companionBlast")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp);
  });

  it("whoever is out of its reach when it wakes is not followed", () => {
    const s = scene("lune");
    place(s.a, -6, 4.5);
    place(s.b, 1, 4.5);
    s.press(0, "companion", 0, 4.5);
    // She walks away the moment it is thrown.
    s.inputs[1].move = { x: 1, z: 0 };
    const ev = s.run(0.35 + mine.armTime + 0.3);
    expect(of(ev, "companionArmed")).toHaveLength(1);
    expect(Math.hypot(s.b.x - s.pet.x, s.b.z - s.pet.z)).toBeGreaterThan(mine.acquireRadius);
    expect(of(ev, "companionChase")).toEqual([]);
    expect(s.pet.target).toBe(-1);
  });

  it("killed before it goes off, it does not blow up, and cannot be thrown for a while", () => {
    const s = scene();
    place(s.a, -5, 4.5);
    place(s.b, 0, -12);
    s.press(0, "companion", 0, 4.5);
    s.run(0.5);
    hurt(ctxOf(s.state), s.pet, ticker.hp, s.b);
    expect(s.pet.dead).toBe(true);
    expect(s.pet.respawn).toBe(rules.companion.respawn);
    expect(of(s.run(mine.armTime + mine.fuse + 0.5), "companionBlast")).toEqual([]);
  });

  it("is kicked on by the Kickback: straight at the enemy, and it goes off on them", () => {
    const s = scene();
    place(s.a, -3, 4.5);
    place(s.b, 3, 4.5);
    // Just in front of her: too far from the enemy to pick it up by itself.
    s.press(0, "companion", -1.5, 4.5);
    s.run(0.3);
    expect(s.pet.mode).toBe("arm");
    s.press(0, "mobility", 3, 4.5);
    const ev = s.run((kickback.castTime ?? 0) + 0.5);
    expect(of(ev, "companionKick")).toHaveLength(1);
    expect(of(ev, "companionBlast")).toHaveLength(1);
    expect(s.b.hp).toBe(s.b.maxHp - mine.onHit.damage);
    // And she went the other way.
    expect(s.a.x).toBeCloseTo(-3 - kickback.distance, 1);
  });

  it("is knocked on by her bullets, a step a bullet, and is not woken by them", () => {
    const s = scene();
    place(s.a, -5, 4.5);
    place(s.b, 0, -12);
    s.press(0, "companion", -2, 4.5);
    s.run(0.25);
    expect(s.pet.mode).toBe("arm");
    const x0 = s.pet.x;
    const asleep = s.pet.modeTime;
    s.press(0, "primary", 5, 4.5);
    // Past the mine, short of the end of the bullet's range.
    const ev = s.run((shot.castTime ?? 0) + (shot.range / shot.speed) * 0.9);
    expect(of(ev, "companionInteract").map((e) => e.kind)).toEqual(["nudge"]);
    if (shot.throughCompanion?.kind !== "nudge") throw new Error("her bullets knock the mine on");
    expect(s.pet.x - x0).toBeCloseTo(shot.throughCompanion.distance, 1);
    // Still lying, with the time it had left less what has passed: a bullet is no way round the half second.
    expect(of(ev, "companionArmed")).toEqual([]);
    expect(s.pet.mode).toBe("arm");
    expect(s.pet.modeTime).toBeLessThan(asleep);
    expect(of(ev, "companionBlast")).toEqual([]);
    // The bullet flew on.
    expect(of(ev, "projectileEnd").some((e) => e.reason === "expired")).toBe(false);
    expect(s.state.projectiles.length).toBe(1);
  });

  it("a drum walks it to the enemy, and there it goes off", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 5, 4.5);
    s.press(0, "companion", -3, 4.5);
    // Awake, with nobody within its reach.
    s.run(0.25 + mine.armTime + 0.1);
    expect(s.pet.mode).toBe("chase");
    expect(s.pet.target).toBe(-1);
    s.inputs[0].holdPrimary = true;
    s.inputs[0].aim = { x: 5, z: 4.5 };
    const ev = s.run(cadence * drum.rounds + 0.6);
    expect(of(ev, "companionInteract").length).toBeGreaterThanOrEqual(3);
    expect(of(ev, "companionBlast")).toHaveLength(1);
    expect(s.b.hp).toBeLessThanOrEqual(s.b.maxHp - mine.onHit.damage);
  });

  it("is set off by the Longshot at once, asleep or awake, and the shot flies on", () => {
    const s = scene();
    place(s.a, -3, 4.5);
    place(s.b, 5, 4.5);
    // The mine a step from the enemy: within its blast, and it has only just landed when the rifle goes off.
    s.press(0, "secondary", 5, 4.5);
    s.run((longshot.castTime ?? 0) - 0.3);
    s.press(0, "companion", 3.6, 4.5);
    const ev = s.run(0.75);
    expect(of(ev, "companionInteract").map((e) => e.kind)).toEqual(["detonate"]);
    expect(of(ev, "companionArmed")).toEqual([]);
    expect(of(ev, "companionBlast")).toHaveLength(1);
    if (longshot.kind !== "projectile") throw new Error("Longshot is a projectile");
    // The blast, and the shot that went on into them.
    expect(s.b.hp).toBe(s.b.maxHp - mine.onHit.damage - longshot.onHit.damage);
  });
});

describe("Longshot and Drumfire", () => {
  it("Longshot reaches across the arena, after the longest wind-up there is", () => {
    const s = scene();
    place(s.a, -9, 4.5);
    place(s.b, 6, 4.5);
    s.press(0, "secondary", 6, 4.5);
    expect(s.run((longshot.castTime ?? 0) - 0.1).some((e) => e.t === "abilityFire")).toBe(false);
    s.run(0.8);
    if (longshot.kind !== "projectile") throw new Error("Longshot is a projectile");
    expect(s.b.hp).toBe(s.b.maxHp - longshot.onHit.damage);
  });

  it("Longshot goes through two things, weaker each time, and the third stops it", () => {
    if (longshot.kind !== "projectile" || !longshot.pierce) throw new Error("Longshot pierces");
    const { damageLoss, count } = longshot.pierce;
    expect(count).toBe(2);
    // A crate stands at (4, 0); the enemy behind it on the same line, far enough for the crate not to slide into him.
    const setup = () => {
      const s = scene("grakk");
      place(s.a, 4, -6);
      place(s.b, 4, 5);
      const crate = s.state.obstacles.find((o) => o.kind === "crate" && Math.abs(o.x - 4) < 0.1 && Math.abs(o.z) < 0.1)!;
      s.press(0, "secondary", 4, 5);
      return { s, crate, ev: s.run((longshot.castTime ?? 0) + 0.02) };
    };
    const one = setup();
    one.ev.push(...one.s.run(0.7));
    expect(of(one.ev, "projectilePierce")).toHaveLength(2);
    // The crate took the full shot, the enemy behind it one step less; and the shot flew on to the end of its reach.
    expect(one.crate.hp).toBe(one.crate.maxHp - longshot.onHit.damage);
    expect(one.s.b.hp).toBe(one.s.b.maxHp - (longshot.onHit.damage - damageLoss));
    expect(of(one.ev, "projectileEnd").map((e) => e.reason)).toEqual(["expired"]);
    // A shot that has already gone through one thing: the crate is its second, and the enemy stops it.
    const two = setup();
    expect(two.s.state.projectiles).toHaveLength(1);
    two.s.state.projectiles[0]!.pierced = 1;
    two.ev.push(...two.s.run(0.7));
    expect(of(two.ev, "projectilePierce")).toHaveLength(1);
    expect(two.s.b.hp).toBe(two.s.b.maxHp - (longshot.onHit.damage - damageLoss * 2));
    expect(of(two.ev, "projectileEnd").map((e) => e.reason)).toEqual(["hit"]);
  });

  it("Longshot goes through a wood barrier, and concrete stops it", () => {
    if (longshot.kind !== "projectile" || !longshot.pierce) throw new Error("Longshot pierces");
    const s = scene();
    // The wood barrier in front of the spawn stands at (0, 6.5); the enemy behind it.
    place(s.a, 0, 2);
    place(s.b, 0, 9);
    s.press(0, "secondary", 0, 9);
    const through = s.run((longshot.castTime ?? 0) + 0.5);
    expect(of(through, "projectilePierce").length).toBeGreaterThanOrEqual(1);
    expect(s.b.hp).toBe(s.b.maxHp - (longshot.onHit.damage - longshot.pierce.damageLoss));
    // Concrete: the wall at x = 8.
    const t = scene();
    place(t.a, 4, 0);
    place(t.b, 11, 0);
    t.press(0, "secondary", 11, 0);
    const stopped = t.run((longshot.castTime ?? 0) + 0.5);
    expect(of(stopped, "projectilePierce")).toEqual([]);
    expect(t.b.hp).toBe(t.b.maxHp);
  });

  it("Drumfire: three slugs slow, the fourth throws", () => {
    const s = scene();
    place(s.a, -5, 4.5);
    place(s.b, 0, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", 0, 4.5);
    const burst = drumfire.burst!;
    // The first three have landed, the fourth is not out yet.
    s.run((drumfire.castTime ?? 0) + burst.interval * 2 + 0.3);
    expect(s.b.hp).toBe(s.b.maxHp - drumfire.onHit.damage * 3);
    expect(hasStatus(s.b, "slow")).toBe(true);
    expect(s.b.x).toBeCloseTo(0);
    s.run(burst.interval + 0.4);
    expect(s.b.hp).toBe(s.b.maxHp - drumfire.onHit.damage * 3 - burst.last!.damage);
    expect(s.b.x).toBeCloseTo(burst.last!.knockback!.distance, 1);
  });
});
