// Counters and the stances that hold (docs/MECHANICS.md "Counters and stances"). A counter (Backflip, Fake Out, and
// Grakk's shelved Counter) answers the first blow it meets and is over; a directed shove breaks through it, an area shove
// and a shot that only holds are answered, a ground strike passes under it and leaves it up. A stance that holds (a
// bristle, a veil, an open maw) is ended by control that shuts abilities, never by a shove.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { feint, getChampion, rules, type AbilitySlot, type OnHit } from "@smash/content";
import { TICK_DT, createMatch, emptyInput, hasStatus, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { applyOnHit } from "./combat.ts";
import { applyStatuses, setStatus } from "./status.ts";
import { grakkCounter, lend } from "./testKinds.ts";

// Grakk's Counter, shelved when Shield Wall took his Q, is the counter these scenarios stand on (testKinds.ts).
let giveBack: () => void = () => {};
beforeAll(() => void (giveBack = lend("grakk", "q", grakkCounter)));
afterAll(() => giveBack());

interface Scene {
  state: MatchState;
  /** The champions by player slot: slot 0 is team 0, slot 1 team 1. */
  c: ChampionUnit[];
  inputs: PlayerInput[];
  press(who: number, slot: AbilitySlot, x: number, z: number): void;
  run(seconds: number): SimEvent[];
}

function scene(...champions: string[]): Scene {
  const players = champions.map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 7, mode: "duel", players });
  const inputs: PlayerInput[] = players.map(() => emptyInput());
  const s: Scene = {
    state,
    c: players.map((_, slot) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!),
    inputs,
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
  s.c[0]!.x = 0;
  s.c[0]!.z = 4;
  s.c[1]!.x = 0;
  s.c[1]!.z = 0;
  return s;
}

const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });
const has = (ev: SimEvent[], t: SimEvent["t"]) => ev.some((e) => e.t === t);

const SHOVE: OnHit = { damage: 10, knockback: { distance: 3, duration: 0.25 } };
const SILENCE: OnHit = { damage: 10, status: [{ id: "silence", duration: 1 }] };
const STUN: OnHit = { damage: 10, status: [{ id: "stun", duration: 0.5 }] };

describe("a counter", () => {
  it.each(["grakk", "latch", "feint"])("%s raises it in a tenth of a second and stands still through the raise and the stance", (champion) => {
    const s = scene(champion, "lune");
    const [u] = s.c as [ChampionUnit];
    const a = getChampion(champion).abilities.q!;
    expect(a.kind === "counter" || a.kind === "fakeOut").toBe(true);
    if (a.kind !== "counter" && a.kind !== "fakeOut") return;
    const up = () => hasStatus(u, "counter") || !!u.fakeOut;
    // Its player holds a direction the whole time: none of it is walked.
    s.inputs[0]!.move = { x: 1, z: 0 };
    const x0 = u.x;
    const z0 = u.z;
    s.press(0, "q", 0, 0);
    s.run(rules.counter.castTime - 2 * TICK_DT);
    expect(u.cast?.slot).toBe("q");
    expect(up()).toBe(false);
    s.run(3 * TICK_DT);
    expect(u.cast).toBeNull();
    expect(up()).toBe(true);
    s.run(a.duration - 3 * TICK_DT);
    expect(up()).toBe(true);
    expect(u.x).toBeCloseTo(x0, 5);
    expect(u.z).toBeCloseTo(z0, 5);
    s.run(4 * TICK_DT);
    expect(up()).toBe(false);
  });

  it("is broken through by a directed shove: the stance is gone, the blow lands whole and nobody is answered", () => {
    const { state, c } = scene("grakk", "lune");
    const [g, l] = c as [ChampionUnit, ChampionUnit];
    setStatus(g, "counter", { time: 1, slot: "q" });
    const hp = g.hp;
    const ctx = ctxOf(state);
    expect(applyOnHit(ctx, g, SHOVE, l, l.x, l.z, { directed: true })).toBe(true);
    expect(hasStatus(g, "counter")).toBe(false);
    expect(has(ctx.events, "counterBroken")).toBe(true);
    expect(has(ctx.events, "counter")).toBe(false);
    expect(g.hp).toBe(hp - SHOVE.damage);
    expect(g.forced).not.toBeNull();
    expect(hasStatus(l, "stun")).toBe(false);
  });

  it("is broken through by a real shot that shoves (Jana's Pincer)", () => {
    const { state, c, press, run } = scene("grakk", "feint");
    const [g] = c as [ChampionUnit];
    const pincer = feint.abilities.secondary!;
    expect(pincer.kind === "projectile" && pincer.onHit.knockback).toBeTruthy();
    setStatus(g, "counter", { time: 3, slot: "q" });
    press(1, "secondary", g.x, g.z);
    const ev = run(1.5);
    expect(has(ev, "counterBroken")).toBe(true);
    expect(has(ev, "counter")).toBe(false);
    expect(hasStatus(g, "counter")).toBe(false);
    expect(state.phase).toBe("fight");
  });

  it("answers a directed blow that only holds (a silencing shot): no silence, no damage, the attacker punished", () => {
    const { state, c } = scene("grakk", "lune");
    const [g, l] = c as [ChampionUnit, ChampionUnit];
    setStatus(g, "counter", { time: 1, slot: "q" });
    const hp = g.hp;
    const ctx = ctxOf(state);
    expect(applyOnHit(ctx, g, SILENCE, l, l.x, l.z, { directed: true, shot: true })).toBe(false);
    expect(has(ctx.events, "counter")).toBe(true);
    expect(hasStatus(g, "silence")).toBe(false);
    expect(g.hp).toBe(hp);
    expect(hasStatus(l, "stun")).toBe(true);
  });

  it("answers an area shove (a nova round its dealer): it is not broken through", () => {
    const { state, c } = scene("grakk", "lune");
    const [g, l] = c as [ChampionUnit, ChampionUnit];
    setStatus(g, "counter", { time: 1, slot: "q" });
    const ctx = ctxOf(state);
    expect(applyOnHit(ctx, g, SHOVE, l, l.x, l.z)).toBe(false);
    expect(has(ctx.events, "counter")).toBe(true);
    expect(has(ctx.events, "counterBroken")).toBe(false);
    expect(g.forced).toBeNull();
  });

  it("lets a ground strike pass under it: its stun lands and the counter stays up", () => {
    const { state, c } = scene("grakk", "lune");
    const [g, l] = c as [ChampionUnit, ChampionUnit];
    setStatus(g, "counter", { time: 1, slot: "q" });
    const ctx = ctxOf(state);
    expect(applyOnHit(ctx, g, STUN, l, l.x, l.z, { ground: true })).toBe(true);
    expect(hasStatus(g, "stun")).toBe(true);
    expect(hasStatus(g, "counter")).toBe(true);
    expect(has(ctx.events, "counter")).toBe(false);
  });

  it("is not ended by control that lands some other way (a silence put on it)", () => {
    const { state, c } = scene("grakk", "lune");
    const [g, l] = c as [ChampionUnit, ChampionUnit];
    setStatus(g, "counter", { time: 1, slot: "q" });
    applyStatuses(ctxOf(state), g, [{ id: "silence", duration: 1 }], { source: l });
    expect(hasStatus(g, "silence")).toBe(true);
    expect(hasStatus(g, "counter")).toBe(true);
  });

  it("Jana's Fake Out is broken through by a directed shove the same way: she takes the blow where she stands", () => {
    const { state, c, press, run } = scene("feint", "lune");
    const [j, l] = c as [ChampionUnit, ChampionUnit];
    press(0, "q", j.x, j.z + 2);
    run(0.3);
    expect(j.fakeOut).not.toBeNull();
    const hp = j.hp;
    const ctx = ctxOf(state);
    expect(applyOnHit(ctx, j, SHOVE, l, l.x, l.z, { directed: true })).toBe(true);
    expect(j.fakeOut).toBeNull();
    expect(has(ctx.events, "counterBroken")).toBe(true);
    expect(j.hp).toBe(hp - SHOVE.damage);
  });
});

describe("a stance that holds", () => {
  it("Hystrix's Bristle stays up through a shove and drops when a stun lands", () => {
    const { state, c, press, run } = scene("quill", "lune");
    const [h, l] = c as [ChampionUnit, ChampionUnit];
    press(0, "q", h.x, h.z + 2);
    run(0.45);
    expect(hasStatus(h, "bristle")).toBe(true);
    applyOnHit(ctxOf(state), h, SHOVE, l, l.x, l.z, { directed: true });
    run(0.1);
    expect(hasStatus(h, "bristle")).toBe(true);
    applyStatuses(ctxOf(state), h, [{ id: "stun", duration: 0.3 }], { source: l });
    expect(hasStatus(h, "bristle")).toBe(false);
  });

  it("Gochu's Broth Steam drops when a silence lands, and he is seen again", () => {
    const { state, c, press, run } = scene("gochu", "lune");
    const [g, l] = c as [ChampionUnit, ChampionUnit];
    press(0, "q", g.x, g.z + 2);
    run(0.3);
    expect(hasStatus(g, "veil")).toBe(true);
    const ctx = ctxOf(state);
    applyStatuses(ctx, g, [{ id: "silence", duration: 1 }], { source: l });
    expect(hasStatus(g, "veil")).toBe(false);
    expect(has(ctx.events, "unveil")).toBe(true);
  });

  it("Chanchu's Open Wide stays open through a shove and closes when a silence lands", () => {
    const { state, c, press, run } = scene("gulp", "lune");
    const [g, l] = c as [ChampionUnit, ChampionUnit];
    press(0, "q", g.x, g.z + 2);
    run(0.15);
    expect(g.maw).not.toBeNull();
    // From below, so that the open mouth does not swallow the blow itself.
    applyOnHit(ctxOf(state), g, SHOVE, l, l.x, l.z, { ground: true });
    expect(g.forced).not.toBeNull();
    run(TICK_DT * 2);
    expect(g.maw).not.toBeNull();
    applyStatuses(ctxOf(state), g, [{ id: "silence", duration: 1 }], { source: l });
    run(TICK_DT * 2);
    expect(g.maw).toBeNull();
  });
});
