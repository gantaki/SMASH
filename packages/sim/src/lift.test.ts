// The December 2026 lift of the supports and the weaker kits (docs/OPEN_QUESTIONS.md): a blow that heals whoever dealt it
// (OnHit.healsCaster), shields on the defence of kits whose defence is no full block, a regen on Rosmar's Blubber and a
// slow after his Harpoon's drag. Numbers come from the content; these hold what the sim does with them.
import { describe, expect, it, onTestFinished } from "vitest";
import { cairn, feint, gochu, gulp, haul, hush, latch, playableChampions, rules, trill, type AbilitySlot, type ChampionId } from "@smash/content";
import { TICK_DT, createMatch, emptyInput, hasStatus, statusOf, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { heal, hurt } from "./combat.ts";
import { createRng } from "./rng.ts";
import { setStatus } from "./status.ts";
import type { Ctx } from "./context.ts";
import { lend, novaRepulse } from "./testKinds.ts";

interface Scene {
  state: MatchState;
  units: ChampionUnit[];
  press(who: number, slot: AbilitySlot, x: number, z: number): void;
  run(seconds: number): SimEvent[];
}

function scene(champions: ChampionId[]): Scene {
  const players = champions.map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 3, mode: "duel", players });
  const inputs: PlayerInput[] = players.map(() => emptyInput());
  const s: Scene = {
    state,
    units: champions.map((_, slot) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!),
    press(who, slot, x, z) {
      inputs[who]!.press = [slot];
      inputs[who]!.aim = { x, z };
    },
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        for (const input of inputs) input.press = [];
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
const healOf = (ev: SimEvent[], u: { id: number }) => of(ev, "heal").filter((e) => e.unit === u.id).reduce((sum, e) => sum + e.amount, 0);

const dust = hush.abilities.primary!;
const tongue = gulp.abilities.secondary!;
const allegro = trill.abilities.q!;
const repulse = novaRepulse;
const blubber = haul.abilities.q!;
const harpoon = haul.abilities.secondary!;
if (dust.kind !== "projectile" || tongue.kind !== "projectile" || allegro.kind !== "buff" || blubber.kind !== "buff" || harpoon.kind !== "projectile") {
  throw new Error("these tests are written for a dust shot, a tongue shot, two buffs and a harpoon shot");
}
const shieldOf = (list: readonly { id: string; amount?: number }[] | undefined) => list!.find((st) => st.id === "shield")!.amount!;

// The classic arena: the line z = 4.5 from x = -9 to x = 6 is clear.

describe("a blow that heals whoever dealt it", () => {
  it("Phalena's Mothdust heals her when it lands on an enemy champion, up to her heal cap", () => {
    const s = scene(["hush", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 0, 4.5);
    hurt(ctxOf(s.state), a, 30, b);
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(0.8);
    expect(of(ev, "damage").some((e) => e.target === b.id && e.source === a.id)).toBe(true);
    expect(healOf(ev, a)).toBe(dust.onHit.healsCaster);
  });

  it("nothing off a companion: the dust that hits an enemy's Fork heals nobody", () => {
    const s = scene(["hush", "trill"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 6, -8);
    hurt(ctxOf(s.state), a, 30, b);
    const hound = s.state.units.find((u) => u.kind === "companion" && u.owner === b.id)!;
    Object.assign(hound, { dead: false, respawn: 0, mode: "stand", modeTime: 5, x: 0, z: 4.5, tx: 0, tz: 4.5 });
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(0.8);
    expect(of(ev, "damage").some((e) => e.target === hound.id)).toBe(true);
    expect(healOf(ev, a)).toBe(0);
  });

  it("Chanchu's Tongue heals him for what it deals", () => {
    const s = scene(["gulp", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 0, 4.5);
    hurt(ctxOf(s.state), a, 30, b);
    s.press(0, "secondary", 0, 4.5);
    const ev = s.run(0.9);
    expect(of(ev, "damage").some((e) => e.target === b.id && e.source === a.id)).toBe(true);
    expect(healOf(ev, a)).toBe(tongue.onHit.healsCaster);
    expect(tongue.onHit.healsCaster).toBe(tongue.onHit.damage);
  });

  it("a full champion is healed nothing: the heal cap holds it as any heal", () => {
    const s = scene(["hush", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 0, 4.5);
    s.press(0, "primary", 0, 4.5);
    const ev = s.run(0.8);
    expect(a.hp).toBe(a.maxHp);
    expect(healOf(ev, a)).toBe(0);
  });
});

describe("energy for healing", () => {
  it("health given back pays the healer's bar as damage does, and only what came back", () => {
    const s = scene(["hush", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 6, -8);
    hurt(ctxOf(s.state), a, 30, b);
    a.energy = 0;
    const ctx = ctxOf(s.state);
    const healed = heal(ctx, a, 10, a);
    expect(healed).toBe(10);
    expect(a.energy).toBeCloseTo(10 * rules.energy.perHeal, 5);
    // Full up to the heal cap: what does not come back pays nothing.
    a.hp = a.healCap;
    expect(heal(ctx, a, 10, a)).toBe(0);
    expect(a.energy).toBeCloseTo(10 * rules.energy.perHeal, 5);
  });

  it("an enemy's heal pays nobody on the other side", () => {
    const s = scene(["hush", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    hurt(ctxOf(s.state), b, 30, a);
    a.energy = 0;
    heal(ctxOf(s.state), b, 10, a);
    expect(a.energy).toBe(0);
  });
});

describe("shields on the defence", () => {
  it("Trill's Allegro shields the ally nearest the cursor, or him", () => {
    const s = scene(["trill", "grakk", "pyra", "cairn"]);
    const [a, , ally, far] = s.units as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(a, -6, 4.5);
    place(ally, -2, 4.5);
    s.press(0, "q", -2.5, 4.5);
    s.run(0.2);
    expect(statusOf(ally, "shield")?.amount).toBe(shieldOf(allegro.status));
    expect(statusOf(a, "shield")).toBeUndefined();
    expect(statusOf(far, "shield")).toBeUndefined();
    a.cooldowns.q = 0;
    s.press(0, "q", -6.5, 4.5);
    s.run(0.2);
    expect(statusOf(a, "shield")?.amount).toBe(shieldOf(allegro.status));
  });

  it("a nova's shield for its caster takes the next blow (Lune's first Repulse)", () => {
    const back = lend("lune", "q", novaRepulse);
    onTestFinished(back);
    const s = scene(["lune", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 6, -8);
    s.press(0, "q", 0, 4.5);
    s.run(0.2);
    const amount = shieldOf(repulse.self);
    expect(statusOf(a, "shield")?.amount).toBe(amount);
    const hp = a.hp;
    hurt(ctxOf(s.state), a, amount - 5, b);
    expect(a.hp).toBe(hp);
    expect(statusOf(a, "shield")?.amount).toBe(5);
  });
});

describe("Rosmar", () => {
  it("Blubber guards him and gives him regen", () => {
    const s = scene(["haul", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 6, -8);
    hurt(ctxOf(s.state), a, 30, b);
    s.press(0, "q", 0, 4.5);
    const regen = blubber.status.find((st) => st.id === "regen")!;
    const ev = s.run(0.1);
    expect(hasStatus(a, "guard")).toBe(true);
    expect(hasStatus(a, "regen")).toBe(true);
    ev.push(...s.run(regen.duration + 0.4));
    expect(healOf(ev, a)).toBeCloseTo(regen.amount! * regen.duration, 5);
  });

  it("the Harpoon leaves its catch slowed after the drag, still in the Gaff's reach", () => {
    const s = scene(["haul", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -8, 4.5);
    place(b, 1, 4.5);
    s.press(0, "secondary", 1, 4.5);
    s.run(harpoon.castTime! + 9 / harpoon.speed + harpoon.onHit.pull!.duration + 0.1);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(haul.abilities.primary!.kind === "cone" ? haul.abilities.primary!.range + b.radius : 0);
    expect(hasStatus(b, "slow")).toBe(true);
  });
});

describe("shots at Battlerite's pace (docs/BATTLERITE_FEEL.md §4)", () => {
  // Its M1 flies at 30–37 m/s in our units, its M2 and E faster still: a slower shot is a miss against anyone who
  // walks, which the weakest kits paid for most (December 2026).
  const floor: Partial<Record<AbilitySlot, number>> = { primary: 30, secondary: 32, e: 34 };
  // Below the floor on purpose: Rosmar's Harpoon (26 m/s) and Tangle (28 m/s), the owner's pick (4 December 2026);
  // Gochu's Tteokbokki (28 m/s), the owner's pick (8 December 2026).
  const slowOnPurpose = new Set(["haul.harpoon", "haul.tangle", "gochu.tteokbokki"]);
  for (const [slot, min] of Object.entries(floor) as [AbilitySlot, number][]) {
    it(`no ${slot} shot flies slower than ${min} m/s`, () => {
      const slow = playableChampions.flatMap((c) => {
        const a = c.abilities[slot];
        return a?.kind === "projectile" && a.speed < min && !slowOnPurpose.has(a.id) ? [`${a.id} ${a.speed}`] : [];
      });
      expect(slow).toEqual([]);
    });
  }
});

// The second pass (4 December 2026): the melee kits the shields left behind get their own answer to them.
describe("the divers' answer to a shield", () => {
  it("Atrax's Fang after a landing heals him", () => {
    const fang = latch.abilities.primary!;
    if (fang.kind !== "cone" || !fang.empoweredOnHit?.healsCaster) throw new Error("Fang is an empowered cone that heals");
    const s = scene(["latch", "pyra"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, 0, 0);
    place(b, 0, 1.8);
    a.hp -= 40;
    setStatus(a, "empowered", { time: 3 });
    const ev = s.run(0);
    s.press(0, "primary", 0, 5);
    ev.push(...s.run(0.4));
    expect(of(ev, "damage").some((e) => e.target === b.id && e.amount === fang.empoweredOnHit!.damage)).toBe(true);
    expect(healOf(ev, a)).toBe(fang.empoweredOnHit.healsCaster);
  });

  it("Gochu's Side Scuttle pulls him into his shell: a shield as he goes", () => {
    const s = scene(["gochu", "pyra"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 8, -8);
    s.press(0, "mobility", -1, 4.5);
    s.run(0.1);
    expect(statusOf(a, "shield")?.amount).toBe(shieldOf(gochu.abilities.mobility!.self));
  });

  it("Krom's Stoneskin leaves him a shield after the stance", () => {
    const skin = cairn.abilities.q!;
    if (skin.kind !== "brace") throw new Error("Stoneskin is a brace");
    const s = scene(["cairn", "pyra"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 8, -8);
    s.press(0, "q", 0, 4.5);
    s.run(skin.duration + 0.3);
    const amount = shieldOf(skin.self);
    expect(statusOf(a, "shield")?.amount).toBe(amount);
    const hp = a.hp;
    hurt(ctxOf(s.state), a, amount - 5, b);
    expect(a.hp).toBe(hp);
  });
});

// The third pass (4 December 2026): the ranged kits the divers came back for.
describe("the ranged kits' answer to a diver", () => {
  it("Jana's Switch leaves her with a shield, where she lands", () => {
    const s = scene(["feint", "grakk"]);
    const [a, b] = s.units as [ChampionUnit, ChampionUnit];
    place(a, -6, 4.5);
    place(b, 8, -8);
    s.press(0, "mobility", -3, 4.5);
    s.run(0.4);
    expect(statusOf(a, "shield")?.amount).toBe(shieldOf(feint.abilities.mobility!.self));
  });
});
