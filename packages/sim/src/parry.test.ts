// Bots and a parry (Counter, Backflip) or an open maw: a person stops swinging into a stance that turns the blow and
// punishes it; a bot that sees the stance does the same, one that does not walks into it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abilityById, rules, type ChampionId } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, hasStatus, step, type ChampionUnit, type PlayerInput, type SimEvent } from "./index.ts";
import { setStatus } from "./status.ts";
import { encoreShot, grakkCounter, lend } from "./testKinds.ts";

// Grakk's Counter, shelved when Shield Wall took his Q, is the counter these scenarios stand on (testKinds.ts).
let giveBack: () => void = () => {};
beforeAll(() => void (giveBack = lend("grakk", "q", grakkCounter)));
afterAll(() => giveBack());

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const fired = (ev: SimEvent[], u: { id: number }) => of(ev, "abilityFire").filter((e) => e.unit === u.id).map((e) => e.abilityId);
/** What the bot fired that lands as a direct blow (a companion command, a blink or a firewall does not). */
const blows = (ids: string[]) => ids.filter((id) => ["projectile", "cone", "nova"].includes(abilityById(id)?.kind ?? ""));

function scene(bot: ChampionId = "pyra", seed = 7) {
  const state = createMatch({ testGround: true, seed, mode: "duel", players: [{ champion: "grakk", controller: "human" }, { champion: bot, controller: "bot", difficulty: "hard" }] });
  const inputs: (PlayerInput | null)[] = [emptyInput(), null];
  for (let i = 0; i < (rules.countdown + 0.1) / TICK_DT; i++) step(state, inputs);
  const a = championOfTeam(state, 0);
  const b = championOfTeam(state, 1);
  a.x = 0;
  a.z = 6;
  b.x = 0;
  b.z = -1;
  return { state, inputs, a, b, ai: state.bots[b.slot]! };
}

describe("a bot against a parry", () => {
  it("one that sees the stance holds its shots until it is over, then shoots again", () => {
    const { state, inputs, a, b, ai } = scene();
    setStatus(a, "counter", { time: 2, slot: "q" });
    step(state, inputs);
    expect(ai.parrySeen).toBe(true);
    ai.parryHold = true;
    const ev: SimEvent[] = [];
    for (let i = 0; i < 1.8 / TICK_DT; i++) ev.push(...step(state, inputs));
    expect(hasStatus(a, "counter")).toBe(true);
    expect(blows(fired(ev, b))).toEqual([]);
    expect(of(ev, "counter")).toEqual([]);
    // Over, it has forgotten it and shoots again.
    const after: SimEvent[] = [];
    for (let i = 0; i < 3 / TICK_DT; i++) after.push(...step(state, inputs));
    expect(ai.parrySeen).toBe(false);
    expect(blows(fired(after, b)).length).toBeGreaterThan(0);
  });

  it("one that does not see it shoots into it and is punished", () => {
    const { state, inputs, a, b, ai } = scene();
    setStatus(a, "counter", { time: 3, slot: "q" });
    step(state, inputs);
    ai.parryHold = false;
    const ev: SimEvent[] = [];
    for (let i = 0; i < 2.8 / TICK_DT && !of(ev, "counter").length; i++) ev.push(...step(state, inputs));
    expect(of(ev, "counter")).toHaveLength(1);
    expect(hasStatus(b, "stun")).toBe(true);
  });

  it("Trill's bot holds Encore as well (shelved): aimed at an enemy, it is a shot", () => {
    const back = lend("trill", "secondary", encoreShot);
    try {
      const { state, inputs, a, b, ai } = scene("trill");
      setStatus(a, "counter", { time: 2, slot: "q" });
      // Seen from the first tick: a Note pressed on the tick the stance went up would already be in its wind-up.
      ai.parrySeen = ai.parryHold = true;
      step(state, inputs);
      const ev: SimEvent[] = [];
      for (let i = 0; i < 1.8 / TICK_DT; i++) ev.push(...step(state, inputs));
      expect(fired(ev, b)).not.toContain(encoreShot.id);
      expect(of(ev, "counter")).toEqual([]);
    } finally {
      back();
    }
  });

  it("Rosmar's bot holds Belly Slide and the anchor too: a slide that shoves and a thrown anchor strike whom they reach", () => {
    for (const seed of [5, 7, 9]) {
      const { state, inputs, a, b, ai } = scene("haul", seed);
      // Close enough that the slide is the way in.
      b.z = 2;
      setStatus(a, "counter", { time: 2, slot: "q" });
      // Seen and held from the first tick: the Gaff reaches 4 m, so a bot that has not seen it yet swings at once.
      ai.parrySeen = ai.parryHold = true;
      step(state, inputs);
      const ev: SimEvent[] = [];
      for (let i = 0; i < 1.8 / TICK_DT; i++) ev.push(...step(state, inputs));
      expect(of(ev, "counter")).toEqual([]);
      expect(hasStatus(b, "stun")).toBe(false);
    }
  });

  it("Trill's bot still throws Encore (shelved) to an ally waiting on a button, away from the stance", () => {
    const back = lend("trill", "secondary", encoreShot);
    try {
      const state = createMatch({ testGround: true, seed: 7, mode: "duel", players: [{ champion: "grakk", controller: "human" }, { champion: "trill", controller: "bot", difficulty: "hard" }, { champion: "cairn", controller: "human" }, { champion: "grakk", controller: "human" }] });
      const inputs: (PlayerInput | null)[] = [emptyInput(), null, emptyInput(), emptyInput()];
      for (let i = 0; i < (rules.countdown + 0.1) / TICK_DT; i++) step(state, inputs);
      // Even slots are one side, odd ones the other: the bot (1) and its ally (3) against Grakk (0); Krom (2) stands aside.
      const bySlot = (slot: number) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!;
      const [foe, b, ally] = [bySlot(0), bySlot(1), bySlot(3)];
      for (const u of state.units) if (u.kind === "champion" && u !== b && u !== foe && u !== ally) Object.assign(u, { x: 12, z: 12 });
      Object.assign(b, { x: 0, z: 0 });
      Object.assign(foe, { x: 0, z: 5 });
      Object.assign(ally, { x: 5, z: -2 });
      // The ally just used a button and waits on it.
      ally.recent = ["q"];
      ally.cooldowns.q = 8;
      setStatus(foe, "counter", { time: 2, slot: "q" });
      step(state, inputs);
      const ai = state.bots[b.slot]!;
      ai.parryHold = true;
      const ev: SimEvent[] = [];
      for (let i = 0; i < 1.8 / TICK_DT && !fired(ev, b).includes(encoreShot.id); i++) {
        ally.cooldowns.q = 8;
        ev.push(...step(state, inputs));
      }
      expect(fired(ev, b)).toContain(encoreShot.id);
      expect(of(ev, "counter")).toEqual([]);
    } finally {
      back();
    }
  });
});
