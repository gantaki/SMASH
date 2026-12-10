// A shot that bursts where it stops (ProjectileSpec.splash): Gochu's Spicy Tteokbokki. It lands what it carries on
// every enemy within its radius of the point it stopped at, on an enemy or against something solid, and not at the end
// of its range.
import { describe, expect, it } from "vitest";
import { gochu, rules, type ProjectileAbility } from "@smash/content";
import { TICK_DT, createMatch, emptyInput, hasStatus, step, type ChampionUnit, type MatchState, type Obstacle, type PlayerInput, type SimEvent } from "./index.ts";

const tteok = gochu.abilities.secondary as ProjectileAbility;
const splash = tteok.splash!.radius;

interface Scene {
  state: MatchState;
  /** Gochu (team 0). */
  a: ChampionUnit;
  /** The two enemies (team 1). */
  b: ChampionUnit;
  b2: ChampionUnit;
  inputs: PlayerInput[];
  run(seconds: number): SimEvent[];
}

/** Gochu and Pyra against Grakk and Krom, in a 2v2 on the test ground, no companions, past the countdown. */
function scene(): Scene {
  const players = (["gochu", "grakk", "pyra", "cairn"] as const).map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 7, mode: "duel", players });
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  const inputs = players.map(() => emptyInput());
  const bySlot = (slot: number) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!;
  const s: Scene = {
    state,
    a: bySlot(0),
    b: bySlot(1),
    b2: bySlot(3),
    inputs,
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, inputs));
        for (const input of inputs) input.press = [];
      }
      return out;
    },
  };
  s.run(rules.countdown + TICK_DT);
  expect(state.phase).toBe("fight");
  // The ally stands far away, out of everything.
  place(bySlot(2), -12, -9);
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};

/** Gochu throws at (x, z) and the shot has time to fly `meters`. */
function throwAt(s: Scene, x: number, z: number, meters: number): SimEvent[] {
  s.inputs[0]!.press = ["secondary"];
  s.inputs[0]!.aim = { x, z };
  return s.run((tteok.castTime ?? 0) + meters / tteok.speed + 0.15);
}

/** The hits (not the burn's ticks) a unit took from the throw. */
const hitsOn = (ev: SimEvent[], u: ChampionUnit) => ev.filter((e) => e.t === "damage" && e.target === u.id && !e.dot).map((e) => (e as { amount: number }).amount);

describe("a shot that splashes (ProjectileSpec.splash)", () => {
  it("lands on the enemy it hits and on every enemy within its radius of there, each once", () => {
    const s = scene();
    place(s.a, 0, -4);
    place(s.b, 0, 4);
    // Beside the one it hits, off its line and inside the burst.
    place(s.b2, splash - 0.5, 4.5);
    const ev = throwAt(s, 0, 4, 8);
    expect(hitsOn(ev, s.b)).toEqual([tteok.onHit.damage]);
    expect(hitsOn(ev, s.b2)).toEqual([tteok.onHit.damage]);
    expect(hasStatus(s.b, "burn")).toBe(true);
    expect(hasStatus(s.b2, "burn")).toBe(true);
  });

  it("leaves an enemy beyond its radius alone", () => {
    const s = scene();
    place(s.a, 0, -4);
    place(s.b, 0, 4);
    place(s.b2, splash + 2, 4);
    const ev = throwAt(s, 0, 4, 8);
    expect(hitsOn(ev, s.b)).toEqual([tteok.onHit.damage]);
    expect(hitsOn(ev, s.b2)).toEqual([]);
    expect(hasStatus(s.b2, "burn")).toBe(false);
  });

  it("bursts against a wall, and on whoever stands by it", () => {
    const s = scene();
    const wall: Obstacle = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    const face = wall.x - wall.halfDepth;
    // Along z = 1.5, clear of the crate on the middle line; the wall runs 3 m either side of it.
    place(s.a, face - 7, 1.5);
    // By the wall, off the shot's line.
    place(s.b, face - 1, 0);
    place(s.b2, -12, 9);
    const ev = throwAt(s, wall.x, 1.5, 7);
    expect(ev.some((e) => e.t === "projectileEnd" && e.abilityId === tteok.id && e.reason === "blocked")).toBe(true);
    expect(hitsOn(ev, s.b)).toEqual([tteok.onHit.damage]);
    expect(hasStatus(s.b, "burn")).toBe(true);
  });

  it("does not burst at the end of its range", () => {
    const s = scene();
    // Along z = -4, where nothing stands in its way.
    place(s.a, -6, -4);
    // Just past where it falls, beside its line.
    const end = -6 + rules.projectile.muzzleOffset + tteok.range;
    place(s.b, end + 0.6, -4 + 1.2);
    place(s.b2, -12, 9);
    const ev = throwAt(s, 10, -4, tteok.range);
    expect(ev.some((e) => e.t === "projectileEnd" && e.abilityId === tteok.id && e.reason === "expired")).toBe(true);
    expect(hitsOn(ev, s.b)).toEqual([]);
  });
});
