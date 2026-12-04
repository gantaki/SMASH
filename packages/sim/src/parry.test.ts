// Bots and a parry (Counter, Backflip) or an open maw: a person stops swinging into a stance that turns the blow and
// punishes it; a bot that sees the stance does the same, one that does not walks into it.
import { describe, expect, it } from "vitest";
import { abilityById, rules, type ChampionId } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, hasStatus, step, type PlayerInput, type SimEvent } from "./index.ts";
import { setStatus } from "./status.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);
const fired = (ev: SimEvent[], u: { id: number }) => of(ev, "abilityFire").filter((e) => e.unit === u.id).map((e) => e.abilityId);
/** What the bot fired that lands as a direct blow (a companion command, a blink or a firewall does not). */
const blows = (ids: string[]) => ids.filter((id) => ["projectile", "cone", "nova"].includes(abilityById(id)?.kind ?? ""));

function scene(bot: ChampionId = "pyra") {
  const state = createMatch({ seed: 7, mode: "duel", players: [{ champion: "grakk", controller: "human" }, { champion: bot, controller: "bot", difficulty: "hard" }] });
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

  it("Trill's bot holds Encore as well: aimed at an enemy, it is a shot", () => {
    const { state, inputs, a, b, ai } = scene("trill");
    setStatus(a, "counter", { time: 2, slot: "q" });
    step(state, inputs);
    ai.parryHold = true;
    const ev: SimEvent[] = [];
    for (let i = 0; i < 1.8 / TICK_DT; i++) ev.push(...step(state, inputs));
    expect(fired(ev, b)).not.toContain("trill.encore");
    expect(of(ev, "counter")).toEqual([]);
  });
});
