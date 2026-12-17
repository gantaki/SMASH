// Phalena, the moth of the lantern (docs/champions/phalena.md): dust that passes through friends and feeds her
// lantern, pollen that heals where it lands, a lantern that heals whoever stands in its light, a lullaby any damage
// breaks, a blink that blinds, a wind that blows enemies off her, and a vigil that heals and puts to sleep whoever stays. Every heal
// is held back by the heal cap.
import { describe, expect, it } from "vitest";
import { hush, lanternMoth, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, hasStatus, step, visibleTo, type ChampionUnit, type CompanionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { botInput } from "./bot.ts";
import { hurt } from "./combat.ts";
import { applyStatus, removeStatus, statusOf } from "./status.ts";

interface Scene {
  state: MatchState;
  /** Phalena (team 0). */
  a: ChampionUnit;
  /** The enemy (team 1). */
  b: ChampionUnit;
  /** Phalena's ally (team 0), in a 2v2; undefined in a duel. */
  ally?: ChampionUnit;
  pet: CompanionUnit;
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number, ex?: boolean): void;
  run(seconds: number): SimEvent[];
}

/** Phalena (slot 0) against `foe`, with `ally` beside her in a 2v2 when given; everyone human and standing still. */
function scene(foe = "grakk", ally?: string): Scene {
  const players = [
    { champion: "hush", controller: "human" as const },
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
const healOf = (ev: SimEvent[], u: { id: number }) => of(ev, "heal").filter((e) => e.unit === u.id).reduce((sum, e) => sum + e.amount, 0);

const dust = hush.abilities.primary!;
const pollen = hush.abilities.secondary!;
const burst = pollen.ex!;
const lullaby = hush.abilities.e!;
const flit = hush.abilities.mobility!;
const wingbeat = hush.abilities.q!;
const vigil = hush.abilities.ultimate!;
const lamp = lanternMoth.command;
if (dust.kind !== "projectile" || burst.kind !== "groundAoe" || lullaby.kind !== "groundAoe" || pollen.kind !== "groundAoe" || !pollen.allies || !pollen.cloud || !vigil_finale() || flit.kind !== "blink" || !flit.departure || wingbeat.kind !== "gust" || vigil.kind !== "channel" || lamp.kind !== "lantern") {
  throw new Error("Phalena's kit changed shape: these tests are written for a shot, a blast, a healing circle, a delayed circle, a blink, a wind round her, a channel that ends in a sleep and a lantern");
}
function vigil_finale(): boolean {
  return vigil.kind === "channel" && !!vigil.finale?.status?.some((st) => st.id === "sleep");
}
const finaleSleep = vigil.finale!.status!.find((st) => st.id === "sleep")!;
const sleep = lullaby.onHit.status!.find((st) => st.id === "sleep")!;

/** Sends the lantern to (x, z) and waits until it hangs there. */
function hangLantern(s: Scene, x: number, z: number): void {
  s.a.energy = rules.energy.max;
  s.press(0, "companion", x, z);
  s.run(1.2);
  expect(s.pet.dead).toBe(false);
  expect(s.pet.mode).toBe("lantern");
}

// The classic arena: a concrete wall stands at x = 8 for z in [-3, 3] (its face at x = 7.4); the line z = 4.5 from
// x = -9 to x = 6 is clear.

describe("Moonburst", () => {
  it("shares Moonpollen's cooldown and spends energy at release, without healing, blinding or leaving a cloud", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -7, 4.5);
    place(s.b, 0, 4.5);
    place(s.ally!, -2, 4.5);
    hurt(ctxOf(s.state), s.ally!, 30, s.b);
    s.a.energy = rules.energy.exCost;
    s.press(0, "secondary", -1, 4.5, true);
    s.run(0.5);
    expect(s.a.energy).toBe(0);
    expect(s.state.grounds[0]?.abilityId).toBe(burst.id);
    expect(s.a.cooldowns.secondary).toBeCloseTo(pollen.cooldown, 0);
    s.press(0, "secondary", -1, 4.5);
    const ev = s.run(1);
    expect(damageTo(ev, s.b)).toBe(16);
    expect(s.b.x).toBeCloseTo(3);
    expect(healOf(ev, s.ally!)).toBe(0);
    expect(hasStatus(s.b, "blind")).toBe(false);
    expect(s.state.clouds).toHaveLength(0);
    expect(dust.ex).toBeUndefined();
  });

  it("uses the direction from Phalena for an exact centre hit", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 0, 4.5);
    s.a.energy = rules.energy.exCost;
    s.press(0, "secondary", s.b.x, s.b.z, true);
    expect(damageTo(s.run(1.1), s.b)).toBe(16);
    expect(s.b.x).toBeCloseTo(3);
  });

  it("spends the charges on a miss and lets the next Mothdust recharge the lamp", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 6, -10);
    hangLantern(s, -4, 4.5);
    s.pet.light = lamp.light.max;
    s.press(0, "secondary", -4, 4.5, true);
    expect(damageTo(s.run(1), s.b)).toBe(0);
    expect(s.pet.light).toBe(lamp.light.base);
    s.press(0, "primary", 1, 4.5);
    s.run(0.8);
    expect(s.pet.light).toBe(lamp.light.base + lamp.feed.light);
  });

  it.each([0, 1, 2, 3, 4])("spends %i charges once for both targets and keeps the lamp burning", (charges) => {
    const s = scene("grakk", "pyra");
    place(s.a, -8, 4.5);
    place(s.b, 1.5, 4.5);
    place(s.ally!, -8, -6);
    const other = s.state.units.find((u) => u.kind === "champion" && u.slot === 3)!;
    place(other, -1.5, 4.5);
    hangLantern(s, 0, 4.5);
    s.pet.light = lamp.light.base + charges;
    const left = s.pet.modeTime;
    s.press(0, "secondary", 0, 4.5, true);
    const ev = s.run(1.1);
    expect(damageTo(ev, s.b)).toBe(16 + charges * 2);
    expect(damageTo(ev, other)).toBe(16 + charges * 2);
    expect(other.x).toBeCloseTo(-4.5);
    expect(s.b.x).toBeCloseTo(4.5);
    expect(s.pet.light).toBe(lamp.light.base);
    expect(s.pet.hp).toBe(lanternMoth.hp);
    expect(s.pet.modeTime).toBeCloseTo(left - 1.1);
    expect(s.pet.mode).toBe("lantern");
  });

  it("wakes without the Mothdust bonus and slams away from the blast, even across the caster's aim", () => {
    const s = scene();
    place(s.a, 5, 7);
    place(s.b, 5.8, 2);
    s.a.energy = rules.energy.exCost;
    s.press(0, "e", s.b.x, s.b.z);
    s.run(1.2);
    expect(hasStatus(s.b, "sleep")).toBe(true);
    s.press(0, "secondary", 4.5, 2, true);
    const ev = s.run(0.95);
    expect(hasStatus(s.b, "sleep")).toBe(false);
    expect(of(ev, "slam")).toHaveLength(1);
    expect(damageTo(ev, s.b)).toBe(16 + rules.slam.damage);
    expect(hasStatus(s.b, "stun")).toBe(true);
  });

  it("checks the lantern at impact and spends nothing outside the blast", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 1.5, 4.5);
    hangLantern(s, -4, 4.5);
    s.pet.light = lamp.light.max;
    s.press(0, "secondary", 0, 4.5, true);
    expect(damageTo(s.run(1), s.b)).toBe(16);
    expect(s.pet.light).toBe(lamp.light.max);
  });

  it("loses the bonus if the lantern dies during the delay", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 1.5, 4.5);
    hangLantern(s, 0, 4.5);
    s.pet.light = lamp.light.max;
    s.press(0, "secondary", 0, 4.5, true);
    s.run(0.5);
    expect(s.pet.light).toBe(lamp.light.max);
    hurt(ctxOf(s.state), s.pet, lanternMoth.hp, s.b);
    expect(damageTo(s.run(0.6), s.b)).toBe(16);
  });
});

describe("Mothdust: waking shot", () => {
  it("rewards her own Lullaby once", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -4, 4.5);
    hurt(ctxOf(s.state), s.a, 10, s.b);
    s.a.energy = rules.energy.max;
    s.press(0, "e", s.b.x, s.b.z);
    s.run(1.2);
    expect(hasStatus(s.b, "sleep")).toBe(true);
    s.press(0, "primary", s.b.x, s.b.z);
    const events = s.run(1);
    expect(damageTo(events, s.b)).toBe(20);
    expect(healOf(events, s.a)).toBe(0);
    expect(hasStatus(s.b, "sleep")).toBe(false);
    s.press(0, "primary", s.b.x, s.b.z);
    expect(damageTo(s.run(1), s.b)).toBe(9);
  });

  it("does not claim another player's sleep", () => {
    const s = scene("grakk", "hush");
    place(s.a, -6, 4.5);
    place(s.b, -2, 4.5);
    place(s.ally!, -8, 4.5);
    applyStatus(ctxOf(s.state), s.b, { id: "sleep", duration: 2 }, { source: s.ally! });
    s.press(0, "primary", s.b.x, s.b.z);
    expect(damageTo(s.run(1), s.b)).toBe(9);
  });
});

describe("Mothdust: through friends", () => {
  it("passes through her ally, without healing them, and hits the enemy behind", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, 2, 4.5);
    hurt(ctxOf(s.state), s.ally!, 30, s.b);
    const before = s.ally!.hp;
    s.press(0, "primary", 2, 4.5);
    const ev = s.run(2.5);
    expect(of(ev, "throughAlly")).toEqual([]);
    expect(damageTo(ev, s.ally!)).toBe(0);
    expect(s.ally!.hp - before).toBe(0);
    expect(damageTo(ev, s.b)).toBeGreaterThan(0);
  });

  it("does not touch the enemy's allies or Phalena herself: a shot ignores friends without throughAlly", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -3, 4.5);
    place(s.b, 4, 4.5);
    // Pyra's bolt has no throughAlly: it flies through Phalena as ever, and leaves nothing on her.
    s.press(2, "primary", -9, 4.5);
    const ev = s.run(1.5);
    expect(of(ev, "throughAlly")).toEqual([]);
    expect(hasStatus(s.a, "regen")).toBe(false);
  });
});

describe("Lantern Moth: a light that heals", () => {
  it("hangs where it was sent and heals Phalena in its light, up to the heal cap and no further", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    hurt(ctxOf(s.state), s.a, 60, s.b);
    const cap = s.a.healCap;
    expect(cap).toBe(s.a.hp + rules.healCap.margin);
    hangLantern(s, -5, 4.5);
    expect(s.pet.light).toBe(lamp.light.base);
    const ev = s.run(lamp.duration);
    // About the base light for its time, and never past the heal cap.
    expect(healOf(ev, s.a)).toBeGreaterThan(lamp.light.base * (lamp.duration - 1.5));
    expect(s.a.hp).toBeLessThanOrEqual(cap);
    expect(s.pet.dead).toBe(true);
  });

  it("heals nobody outside its light", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    hurt(ctxOf(s.state), s.a, 30, s.b);
    hangLantern(s, -6 + lamp.radius + 3, 4.5);
    const ev = s.run(2);
    expect(healOf(ev, s.a)).toBe(0);
  });

  it("is fed by every Mothdust that passes through it: the light grows to its most, its health stays the same, and the dust flies on", () => {
    const s = scene();
    place(s.a, -8, 4.5);
    place(s.b, 2, 4.5);
    hangLantern(s, -4, 4.5);
    s.pet.hp -= 20;
    const hp = s.pet.hp;
    const feeds = Math.round((lamp.light.max - lamp.light.base) / lamp.feed.light);
    let hits = 0;
    for (let k = 0; k < feeds + 1; k++) {
      s.press(0, "primary", 2, 4.5);
      hits += damageTo(s.run(0.9), s.b) > 0 ? 1 : 0;
    }
    expect(s.pet.light).toBe(lamp.light.max);
    expect(s.pet.hp).toBe(hp);
    // Every shot went on to the enemy behind it.
    expect(hits).toBe(feeds + 1);
  });

  it("stunned, it shines no more and its time runs on all the same", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    hangLantern(s, -5, 4.5);
    applyStatus(ctxOf(s.state), s.pet, { id: "stun", duration: lamp.duration }, { source: s.b });
    s.run(lamp.duration);
    expect(s.pet.dead).toBe(true);
  });

  it("Wingbeat blows it on along the aim, and it hangs there for the time it had left", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    hangLantern(s, -4, 4.5);
    const left = s.pet.modeTime;
    s.press(0, "q", 0, 4.5);
    s.run(1.2);
    expect(s.pet.x).toBeCloseTo(-4 + wingbeat.blowsCompanion!, 0);
    expect(s.pet.modeTime).toBeLessThan(left);
    expect(s.pet.mode).toBe("lantern");
  });
});

describe("Lullaby: sleep that any damage breaks", () => {
  it("puts enemies in the circle to sleep when it goes off, and the next hit wakes them", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    s.press(0, "e", 2, 4.5);
    s.run((lullaby.castTime ?? 0) + lullaby.delay - 0.1);
    expect(hasStatus(s.b, "sleep")).toBe(false);
    s.run(0.2);
    expect(hasStatus(s.b, "sleep")).toBe(true);
    // Asleep: nothing of its own, until the sleep is over or it is hurt.
    s.run(sleep.duration / 2);
    expect(hasStatus(s.b, "sleep")).toBe(true);
    hurt(ctxOf(s.state), s.b, 1, s.a);
    expect(hasStatus(s.b, "sleep")).toBe(false);
  });

  it("is a ground strike: a parry does not turn it", () => {
    const s = scene("grakk");
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    s.press(0, "e", 2, 4.5);
    s.run((lullaby.castTime ?? 0) + lullaby.delay - 0.2);
    applyStatus(ctxOf(s.state), s.b, { id: "counter", duration: 1 }, { slot: "q" });
    const ev = s.run(0.4);
    expect(of(ev, "counter")).toEqual([]);
    expect(hasStatus(s.b, "sleep")).toBe(true);
  });

  it("whoever walks out of the circle before it goes off is not put to sleep", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 2, 4.5);
    s.press(0, "e", 2, 4.5);
    s.run(0.3);
    place(s.b, 2 + lullaby.radius + 1.5, 4.5);
    s.run(lullaby.delay + 0.2);
    expect(hasStatus(s.b, "sleep")).toBe(false);
  });
});

describe("Moonpollen: a cloud whoever touches gets it from", () => {
  const allies = pollen.allies!;
  const regen = allies.status!.find((st) => st.id === "regen")!;
  /** Health a friend gets from it all told: at once, then the regen it leaves. */
  const whole = allies.heal + regen.amount! * regen.duration;
  const settle = (pollen.castTime ?? 0) + pollen.delay;

  it("as it settles: she and her ally inside heal and get [regen]; the enemy inside is blinded, not hurt, and sleeps on", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -5, 4.5);
    place(s.b, -4.5, 6);
    const ctx = ctxOf(s.state);
    hurt(ctx, s.a, 30, s.b);
    hurt(ctx, s.ally!, 30, s.b);
    applyStatus(ctx, s.b, { id: "sleep", duration: 3 }, { source: s.a });
    const enemyHp = s.b.hp;
    s.press(0, "secondary", -5.5, 5);
    const ev = s.run(settle + TICK_DT);
    expect(healOf(ev, s.a)).toBe(allies.heal);
    expect(healOf(ev, s.ally!)).toBe(allies.heal);
    expect(hasStatus(s.a, "regen")).toBe(true);
    expect(hasStatus(s.ally!, "regen")).toBe(true);
    expect(hasStatus(s.b, "blind")).toBe(true);
    expect(s.b.hp).toBe(enemyHp);
    expect(hasStatus(s.b, "sleep")).toBe(true);
  });

  it("what a friend got stays with them when they step out: the whole heal, once", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -5, 4.5);
    place(s.b, 6, -10);
    hurt(ctxOf(s.state), s.ally!, 35, s.b);
    hurt(ctxOf(s.state), s.a, 35, s.b);
    s.press(0, "secondary", -5, 4.5);
    const first = s.run(settle + TICK_DT);
    // Out of it at once (well past its edge), and back in while it still hangs: nothing more.
    place(s.ally!, -5 + pollen.radius + 2, 4.5);
    const out = s.run(pollen.cloud!.duration / 2);
    place(s.ally!, -5, 4.5);
    const back = s.run(pollen.cloud!.duration);
    expect(whole).toBe(18);
    expect(healOf([...first, ...out, ...back], s.a)).toBe(whole);
    expect(healOf([...first, ...out, ...back], s.ally!)).toBe(whole);
    expect(of(back, "cloudTouch")).toHaveLength(0);
  });

  it("whoever comes into it while it hangs gets it, once: a friend the heal, an enemy the blind", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -10, 4.5);
    place(s.ally!, -5 + pollen.radius + 2, 4.5);
    place(s.b, -5, 4.5 - pollen.radius - 2);
    hurt(ctxOf(s.state), s.ally!, 35, s.b);
    s.press(0, "secondary", -5, 4.5);
    const settled = s.run(settle + TICK_DT);
    expect(healOf(settled, s.ally!)).toBe(0);
    expect(hasStatus(s.b, "blind")).toBe(false);
    // A second in, both walk into it.
    s.run(1);
    place(s.ally!, -5.5, 4.5);
    place(s.b, -4.5, 4.5);
    const came = s.run(TICK_DT);
    expect(of(came, "cloudTouch").map((e) => [e.unit, e.ally])).toEqual(expect.arrayContaining([[s.ally!.id, true], [s.b.id, false]]));
    expect(healOf(came, s.ally!)).toBe(allies.heal);
    expect(hasStatus(s.ally!, "regen")).toBe(true);
    expect(statusOf(s.b, "blind")?.time).toBeCloseTo(pollen.onHit.status![0]!.duration, 1);
    // Its time out, it is gone, and gives nothing more.
    s.run(pollen.cloud!.duration);
    expect(s.state.clouds).toHaveLength(0);
  });

  it("after its time no one who walks in gets anything", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -10, 4.5);
    place(s.ally!, -5 + pollen.radius + 2, 4.5);
    place(s.b, 6, -10);
    hurt(ctxOf(s.state), s.ally!, 35, s.b);
    s.press(0, "secondary", -5, 4.5);
    s.run(settle + pollen.cloud!.duration + 0.1);
    place(s.ally!, -5, 4.5);
    const late = s.run(0.5);
    expect(healOf(late, s.ally!)).toBe(0);
    expect(of(late, "cloudTouch")).toHaveLength(0);
  });

  it("one at a time: pressed again before its cooldown, nothing", () => {
    const s = scene("grakk");
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    s.press(0, "secondary", -4, 4.5);
    s.run(0.8);
    s.press(0, "secondary", -4, 4.5);
    const second = s.run(0.8);
    expect(of(second, "groundSpawn").filter((e) => e.abilityId === pollen.id)).toHaveLength(0);
    s.run(pollen.cooldown);
    s.press(0, "secondary", -4, 4.5);
    const third = s.run(0.8);
    expect(of(third, "groundSpawn").filter((e) => e.abilityId === pollen.id)).toHaveLength(1);
  });

  it("over her hanging lantern it feeds it as four Mothdust would: the light at its full", () => {
    const s = scene("grakk");
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    hangLantern(s, -4, 4.5);
    s.press(0, "secondary", -4, 4.5);
    const ev = s.run(settle + TICK_DT);
    expect(of(ev, "companionFeed")).toHaveLength(allies.feedsCompanion!);
    expect(s.pet.light).toBe(lamp.light.max);
  });
});

describe("Flit: a blink that leaves dust behind", () => {
  it("blinds the enemies where she was, without a hit: no damage, and she is not given away", () => {
    const s = scene();
    place(s.a, -2, 4.5);
    place(s.b, 0, 4.5);
    s.b.revealUntil = 0;
    s.a.revealUntil = 0;
    s.press(0, "mobility", -8, 4.5);
    const ev = s.run((flit.castTime ?? 0) + 0.1);
    expect(s.a.x).toBeCloseTo(-8, 0);
    expect(hasStatus(s.b, "blind")).toBe(true);
    expect(statusOf(s.b, "blind")!.amount).toBe(flit.departure!.status[0]!.amount);
    expect(of(ev, "damage")).toEqual([]);
    expect(s.a.revealUntil).toBe(0);
  });

  it("blinds the enemies where she lands too, with the same puff", () => {
    const s = scene();
    place(s.a, -2, 4.5);
    place(s.b, -8.5, 4.5);
    s.press(0, "mobility", -8, 4.5);
    const ev = s.run((flit.castTime ?? 0) + 0.1);
    expect(s.a.x).toBeCloseTo(-8, 0);
    expect(hasStatus(s.b, "blind")).toBe(true);
    expect(of(ev, "puff").map((e) => !!e.landing)).toEqual([false, true]);
    expect(of(ev, "damage")).toEqual([]);
  });

  it("does not blind whoever was not in the puff", () => {
    const s = scene();
    place(s.a, -2, 4.5);
    place(s.b, -2 + flit.departure!.radius + 2, 4.5);
    s.press(0, "mobility", -8, 4.5);
    s.run((flit.castTime ?? 0) + 0.1);
    expect(hasStatus(s.b, "blind")).toBe(false);
  });
});

describe("Wingbeat: a wind that blows enemies off her", () => {
  const weaken = wingbeat.status!.find((st) => st.id === "weaken")!;

  it("blows the enemy beside her out to the edge of the wind and holds it there, weakened once, without a hit", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -5, 4.5);
    s.press(0, "q", 0, 4.5);
    const ev = s.run((wingbeat.castTime ?? 0) + wingbeat.duration / 2);
    // Out at the edge (a body is in the wind while half of it is inside), and still there while the wind blows.
    const edge = s.a.x + wingbeat.radius + s.b.radius * rules.areaBodyFactor;
    expect(s.b.x).toBeGreaterThan(edge - 0.2);
    expect(s.b.x).toBeLessThan(edge + 0.2);
    expect(hasStatus(s.b, "weaken")).toBe(true);
    expect(statusOf(s.b, "weaken")!.amount).toBe(weaken.amount);
    expect(of(ev, "status").filter((e) => e.unit === s.b.id && e.status === "weaken")).toHaveLength(1);
    expect(of(ev, "damage")).toEqual([]);
    expect(of(ev, "gust")).toHaveLength(1);
    // She keeps a shield for herself.
    expect(statusOf(s.a, "shield")?.amount).toBe(wingbeat.self!.find((st) => st.id === "shield")!.amount);
  });

  it("follows her and keeps blowing for its whole time, then stops", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 0, 4.5);
    s.press(0, "q", 0, 4.5);
    s.run((wingbeat.castTime ?? 0) + 0.1);
    // She walks up to the enemy: the wind goes with her and blows it on.
    place(s.a, -0.5, 4.5);
    s.run(0.3);
    expect(s.b.x - s.a.x).toBeGreaterThan(wingbeat.radius - 0.2);
    // Its time over, nothing blows.
    s.run(wingbeat.duration);
    expect(s.state.gusts).toHaveLength(0);
    place(s.b, s.a.x + 2, 4.5);
    s.run(0.3);
    expect(s.b.x).toBeCloseTo(s.a.x + 2, 5);
  });

  it("blows into a wall only as far as the wall: no slam, no stun", () => {
    const s = scene();
    // The test ground's concrete wall at x = 8 has its face at x = 7.65; the wind's edge would be past it.
    place(s.a, 4.5, 2);
    place(s.b, 5.8, 2);
    s.press(0, "q", 8, 2);
    const ev = s.run((wingbeat.castTime ?? 0) + wingbeat.duration);
    expect(of(ev, "slam")).toEqual([]);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(s.b.x).toBeGreaterThan(7.65 - s.b.radius - 0.15);
    expect(s.b.x).toBeLessThan(7.65 - s.b.radius + 0.02);
  });

  it("blows the orb off her too, as it does the enemy", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, 6, -10);
    const orb = s.state.orb;
    orb.alive = true;
    orb.vx = orb.vz = 0;
    place(orb, -4.5, 4.5);
    s.press(0, "q", 0, 4.5);
    s.run((wingbeat.castTime ?? 0) + 0.5);
    expect(orb.x).toBeGreaterThan(-6 + wingbeat.radius);
  });

  it("does not wake a sleeper it blows away", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -5, 4.5);
    applyStatus(ctxOf(s.state), s.b, { id: "sleep", duration: 3 }, { source: s.a });
    s.press(0, "q", 0, 4.5);
    s.run((wingbeat.castTime ?? 0) + 0.5);
    expect(s.b.x).toBeGreaterThan(-5.5);
    expect(hasStatus(s.b, "sleep")).toBe(true);
  });

  it("a weakened blow lands lighter", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -5, 4.5);
    s.press(0, "q", 0, 4.5);
    s.run((wingbeat.castTime ?? 0) + 0.2);
    delete s.a.status.shield;
    const hp = s.a.hp;
    hurt(ctxOf(s.state), s.a, 20, s.b);
    expect(hp - s.a.hp).toBeCloseTo(20 * (1 - weaken.amount!), 5);
  });
});

describe("Vigil: a channel that heals", () => {
  it("heals allies inside every tick, slows enemies inside, and feeds the lantern", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -4, 4.5);
    place(s.b, -3, 6);
    hangLantern(s, -6, 3);
    const ctx = ctxOf(s.state);
    hurt(ctx, s.a, 40, s.b);
    hurt(ctx, s.ally!, 40, s.b);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -3, 6);
    const ev = s.run(0.6);
    expect(hasStatus(s.b, "slow")).toBe(true);
    const more = s.run(vigil.duration);
    const all = [...ev, ...more];
    expect(healOf(all, s.a)).toBeGreaterThan(vigil.allyTick![0]!.amount! * (vigil.duration - 0.5));
    expect(healOf(all, s.ally!)).toBeGreaterThan(vigil.allyTick![0]!.amount! * (vigil.duration - 0.5));
    expect(s.pet.light).toBe(lamp.light.max);
  });

  it("does not wake an enemy asleep in it, and a parry does not turn its slowing tick: a touch that deals nothing is no blow", () => {
    const s = scene("grakk");
    place(s.a, -6, 4.5);
    place(s.b, -3, 4.5);
    const ctx = ctxOf(s.state);
    applyStatus(ctx, s.b, { id: "sleep", duration: 3 }, { source: s.a });
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -3, 4.5);
    const ev = s.run(1.2);
    expect(hasStatus(s.b, "sleep")).toBe(true);
    expect(hasStatus(s.b, "slow")).toBe(true);
    expect(of(ev, "damage").filter((e) => e.target === s.b.id)).toEqual([]);
    // Awake and parrying: the tick slows it all the same, and the parry is still up for a real blow.
    removeStatus(ctx, s.b, "sleep", "broken");
    applyStatus(ctx, s.b, { id: "counter", duration: 1 }, { slot: "q" });
    const more = s.run(0.6);
    expect(of(more, "counter")).toEqual([]);
    expect(hasStatus(s.b, "counter")).toBe(true);
    expect(s.a.channel).not.toBeNull();
  });

  it("run its whole length, it puts to sleep the enemies still inside, and spares whoever walked out", () => {
    const s = scene("grakk", "pyra");
    place(s.a, -6, 4.5);
    place(s.ally!, -12, 8);
    place(s.b, -4, 4.5);
    const far = s.state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === 3)!;
    place(far, -3, 2);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4, 4.5);
    s.run(1);
    // The second enemy walks out before it ends.
    place(far, 4, -8);
    const ev: SimEvent[] = [];
    for (let i = 0; i < vigil.duration / TICK_DT && s.a.channel; i++) ev.push(...s.run(TICK_DT));
    expect(of(ev, "channelEnd").some((e) => e.unit === s.a.id)).toBe(true);
    expect(statusOf(s.b, "sleep")?.time ?? 0).toBeGreaterThan(finaleSleep.duration - 0.1);
    expect(hasStatus(far, "sleep")).toBe(false);
  });

  it("stopped early, it puts nobody to sleep", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -4, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -4, 4.5);
    s.run(1);
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.3 }, { source: s.b });
    s.run(vigil.duration);
    expect(hasStatus(s.b, "sleep")).toBe(false);
  });

  it("can be stopped: a stun ends it", () => {
    const s = scene();
    place(s.a, -6, 4.5);
    place(s.b, -3, 4.5);
    s.a.energy = rules.energy.max;
    s.press(0, "ultimate", -3, 4.5);
    s.run(0.6);
    expect(s.a.channel).not.toBeNull();
    applyStatus(ctxOf(s.state), s.a, { id: "stun", duration: 0.5 }, { source: s.b });
    expect(s.a.channel).toBeNull();
  });
});

describe("Bots and sleep", () => {
  it("aims Moonburst beside a sleeper for a wall slam, keeping the angle through the wind-up", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "hush", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    state.phase = "fight";
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    place(bot, 0, 2);
    place(foe, 5.8, 2);
    bot.energy = rules.energy.exCost;
    bot.cooldowns.companion = 10;
    const ctx = ctxOf(state);
    applyStatus(ctx, foe, { id: "sleep", duration: 5 }, { source: bot });
    const events: SimEvent[] = [];
    for (let i = 0; i < 150; i++) events.push(...step(state, [null, emptyInput()]));
    expect(of(events, "groundBurst").some(e => e.abilityId === burst.id)).toBe(true);
    expect(of(events, "slam")).toHaveLength(1);
  });

  it("a bot does not wake a sleeping enemy with its basic attack, until the sleep is about to end", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "pyra", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    place(bot, -6, 4.5);
    place(foe, 2, 4.5);
    const ctx = ctxOf(state);
    applyStatus(ctx, foe, { id: "sleep", duration: 5 }, { source: bot });
    let pressed = false;
    for (let i = 0; i < 120; i++) {
      bot.cooldowns.primary = 0;
      const input = botInput(ctx, bot);
      if (input.press.includes("primary")) pressed = true;
    }
    expect(pressed).toBe(false);
    // With the sleep almost over, it shoots again.
    statusOf(foe, "sleep")!.time = 0.1;
    pressed = false;
    for (let i = 0; i < 120 && !pressed; i++) {
      bot.cooldowns.primary = 0;
      pressed = botInput(ctx, bot).press.includes("primary");
    }
    expect(pressed).toBe(true);
  });

  it("a ranged bot does not peel a sleeper off itself unless the shove ends in something solid", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [{ champion: "pyra", controller: "bot" }, { champion: "grakk", controller: "human" }] });
    const bot = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    const inputs = [null, emptyInput()];
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, inputs);
    // Open floor all round: no wall within a shove of the sleeper.
    place(bot, -6, 4.5);
    place(foe, -4, 4.5);
    const ctx = ctxOf(state);
    applyStatus(ctx, foe, { id: "sleep", duration: 5 }, { source: bot });
    let peeled = false;
    for (let i = 0; i < 240; i++) {
      bot.cooldowns.q = 0;
      bot.cooldowns.primary = 0;
      const press = botInput(ctx, bot).press;
      if (press.includes("q") || press.includes("primary")) peeled = true;
    }
    expect(peeled).toBe(false);
  });

  it("Phalena's bot can aim Moonpollen at an injured ally while every opponent is out of sight", () => {
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players: [
      { champion: "hush", controller: "bot" }, { champion: "gochu", controller: "human" },
      { champion: "grakk", controller: "human" }, { champion: "pyra", controller: "human" },
    ] });
    state.phase = "fight";
    const [bot, foe, ally, far] = state.units.filter((u) => u.kind === "champion") as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(bot, -3, 12);
    place(ally, -3, 13);
    place(foe, -3, -12);
    place(far, -2, -12);
    ally.hp -= 40;
    expect([foe, far].some((u) => visibleTo(state, bot.team, u))).toBe(false);
    const ctx = ctxOf(state);
    for (let i = 0; i < 600; i++) {
      const input = botInput(ctx, bot);
      if (input.press.includes("secondary")) {
        expect(input.aim).toEqual({ x: ally.x, z: ally.z });
        return;
      }
    }
    throw new Error("Moonpollen was never aimed");
  });

  it("Phalena's bot lands Moonpollen on a hurt ally, even beside a sleeping enemy, and Vigil with the enemy deep inside", () => {
    const players = [{ champion: "hush", controller: "bot" as const }, ...["grakk", "pyra", "cairn"].map((champion) => ({ champion, controller: "human" as const }))];
    const state = createMatch({ testGround: true, seed: 3, mode: "duel", players });
    for (let i = 0; i < Math.round((rules.countdown + 0.1) / TICK_DT); i++) step(state, [null, emptyInput(), emptyInput(), emptyInput()]);
    const [bot, foe, ally, far] = state.units.filter((u): u is ChampionUnit => u.kind === "champion") as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    const ctx = ctxOf(state);
    place(bot, -8, 4.5);
    place(ally, -3, 4.5);
    place(foe, -1, 4.5);
    place(far, -12, -8);
    applyStatus(ctx, foe, { id: "sleep", duration: 5 }, { source: bot });
    hurt(ctx, ally, 40, foe);
    let aim: { x: number; z: number } | null = null;
    for (let i = 0; i < 900 && !aim; i++) {
      const input = botInput(ctx, bot);
      if (input.press.includes("secondary")) aim = input.aim;
    }
    expect(aim).not.toBeNull();
    expect(Math.hypot(aim!.x - ally.x, aim!.z - ally.z)).toBeLessThan(1);
    // Nobody hurt, the enemy awake and well inside the circle: the Vigil is for the sleep.
    removeStatus(ctx, foe, "sleep", "broken");
    ally.hp = ally.healCap;
    place(foe, -7, 4.5);
    bot.energy = rules.energy.max;
    let vigilPressed = false;
    for (let i = 0; i < 900 && !vigilPressed; i++) vigilPressed = botInput(ctx, bot).press.includes("ultimate");
    expect(vigilPressed).toBe(true);
  });

  it("Phalena's bot hangs its lantern, feeds it and heals with it in a whole match", () => {
    let fed = 0;
    let healed = 0;
    // Feeding is a choice the bot makes now and then, not every match: a few matches, so that one seed's chances (a
    // shove that lands somewhere else) do not decide the test. Eight seeds since the run went to Battlerite's near-instant
    // start and stop: the bot feeds in about a third of its matches (before, two thirds).
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) for (const foe of ["pyra", "cairn"]) {
      const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: "hush", controller: "bot" }, { champion: foe, controller: "bot" }] });
      const me = championOfTeam(state, 0);
      for (let t = 0; t < 60 / TICK_DT && state.phase !== "matchEnd"; t++) {
        for (const e of step(state, [null, null])) {
          if (e.t === "companionFeed") fed++;
          if (e.t === "heal" && e.unit === me.id) healed += e.amount;
        }
      }
    }
    expect(fed).toBeGreaterThan(0);
    expect(healed).toBeGreaterThan(0);
    // Sixteen whole matches: well past vitest's default 5 s on a loaded machine.
  }, 90_000);
});
