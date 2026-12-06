// The training range's mechanics lab (docs/ARENAS.md "Mechanics lab"): floor surfaces and interactive objects, one scenario each.
import { describe, expect, it, onTestFinished } from "vitest";
import { arena, lab, pyra, rules, surfaces, testGround } from "@smash/content";
import { knock } from "./combat.ts";
import { hasStatus, setStatus, statusOf } from "./status.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { lendHarpoon } from "./testHarpoon.ts";
import {
  TICK_DT,
  championOfTeam,
  createMatch,
  emptyInput,
  step,
  surfaceAt,
  surfaceOfTile,
  tileAt,
  trainingCommand,
  visibleTo,
  type ChampionUnit,
  type MatchState,
  type PlayerInput,
  type SimEvent,
} from "./index.ts";

const of = <T extends SimEvent["t"]>(events: SimEvent[], t: T) => events.filter((e): e is Extract<SimEvent, { t: T }> => e.t === t);

interface Lab {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  input: PlayerInput;
  run(seconds: number): SimEvent[];
}

function labScene(champ = "pyra", opts: { lab?: boolean; mode?: "training" | "duel" } = {}): Lab {
  const mode = opts.mode ?? "training";
  const state = createMatch({
    testGround: true,
    seed: 3,
    mode,
    lab: opts.lab ?? true,
    players: [
      { champion: champ, controller: "human" },
      mode === "training" ? { champion: "dummy", controller: "dummy" } : { champion: "grakk", controller: "human" },
    ],
  });
  const input = emptyInput();
  const s: Lab = {
    state,
    a: championOfTeam(state, 0),
    b: championOfTeam(state, 1),
    input,
    run(seconds) {
      const out: SimEvent[] = [];
      for (let i = 0, n = Math.round(seconds / TICK_DT); i < n; i++) {
        out.push(...step(state, [input, null]));
        input.press = [];
      }
      return out;
    },
  };
  for (const u of state.units) if (u.kind === "companion") u.respawn = 1e9;
  return s;
}

const place = (u: { x: number; z: number; mvx?: number; mvz?: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
  if (u.mvx !== undefined) u.mvx = u.mvz = 0;
};

const ctxOf = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(1), dt: TICK_DT });

const patch = (surface: string) => lab.surfaces.find((p) => p.surface === surface)!;

describe("mechanics lab", () => {
  it("replaces the arena's obstacles and paints the floor, and the range can switch it off and on", () => {
    const s = labScene();
    expect(s.state.training.lab).toBe(true);
    expect(s.state.obstacles.map((o) => o.kind).sort()).toEqual(lab.obstacles.map((o) => o.kind).sort());
    const ice = patch("ice");
    expect(surfaceAt(s.state, ice.x, ice.z)).toBe(surfaces.ice);
    expect(surfaceOfTile(s.state, tileAt(ice.x, ice.z))).toBe("ice");

    trainingCommand(s.state, { t: "toggleLab" });
    expect(s.state.training.lab).toBe(false);
    expect(s.state.obstacles).toHaveLength(testGround.obstacles.length);
    expect(surfaceAt(s.state, ice.x, ice.z)).toBe(surfaces.stone);
    trainingCommand(s.state, { t: "toggleLab" });
    expect(s.state.obstacles.some((o) => o.kind === "bumper")).toBe(true);
  });

  it("puts every station inside the arena: pads land on plain stone, the spawn is plain stone", () => {
    const s = labScene();
    for (const pad of lab.pads) {
      expect(surfaceAt(s.state, pad.to.x, pad.to.z), `pad to ${pad.to.x},${pad.to.z}`).toBe(surfaces.stone);
      expect(tileAt(pad.x, pad.z)).toBeGreaterThanOrEqual(0);
    }
    for (const p of lab.portals) for (const end of [p.a, p.b]) expect(tileAt(end.x, end.z)).toBeGreaterThanOrEqual(0);
    for (const o of s.state.obstacles) expect(tileAt(o.x, o.z), `${o.kind} at ${o.x},${o.z}`).toBeGreaterThanOrEqual(0);
    const spawn = arena.spawns[0];
    expect(surfaceAt(s.state, spawn.x, spawn.z)).toBe(surfaces.stone);
  });

  it("is never on in a real match", () => {
    const s = labScene("pyra", { mode: "duel" });
    expect(s.state.training.lab).toBe(false);
    const ice = patch("ice");
    expect(surfaceAt(s.state, ice.x, ice.z)).toBe(surfaces.stone);
  });

  it("ice carries a shove further and is slow to get going on; mud cuts both down", () => {
    // Measured as the shove ends: on ice the body then slides on (the next test).
    const shove = (x: number, z: number) => {
      const s = labScene();
      place(s.b, x, z);
      knock(ctxOf(s.state), s.b, 0, -1, 2, 0.2, null);
      s.run(0.2);
      expect(s.b.forced).toBeNull();
      return z - s.b.z;
    };
    const ice = patch("ice");
    const mud = patch("mud");
    const stone = shove(0, 7);
    expect(shove(ice.x, ice.z + 2)).toBeCloseTo(stone * surfaces.ice.knockback, 3);
    expect(shove(mud.x, mud.z + 1)).toBeCloseTo(stone * surfaces.mud.knockback, 3);

    const start = (x: number, z: number, seconds: number) => {
      const s = labScene();
      place(s.a, x, z);
      s.input.move = { x: 0, z: -1 };
      s.run(seconds);
      return -s.a.mvz;
    };
    const top = rules.movement.speed;
    expect(start(0, 8, rules.movement.accelTime + 0.05)).toBeCloseTo(top, 3);
    expect(start(ice.x, ice.z + 4, rules.movement.accelTime + 0.05)).toBeLessThan(top * 0.5);
    expect(start(mud.x, mud.z + 2, 0.5)).toBeCloseTo(top * surfaces.mud.speed, 3);
  });

  it("water puts a burn out, hot stone sets one", () => {
    const s = labScene();
    const hot = patch("hot");
    place(s.b, hot.x, hot.z);
    s.run(0.6);
    expect(hasStatus(s.b, "burn")).toBe(true);
    expect(s.b.hp).toBeLessThan(s.b.maxHp);
    const water = patch("water");
    place(s.b, water.x, water.z);
    s.run(TICK_DT * 2);
    expect(hasStatus(s.b, "burn")).toBe(false);
  });

  it("a conveyor carries whoever stands on it along its arrows", () => {
    const s = labScene();
    const belt = patch("conveyor");
    if (belt.shape !== "rect" || belt.flowDeg === undefined) throw new Error("expected a conveyor with a direction");
    place(s.b, belt.x, belt.z);
    s.run(1);
    const a = (belt.flowDeg * Math.PI) / 180;
    expect((s.b.x - belt.x) * Math.sin(a) + (s.b.z - belt.z) * Math.cos(a)).toBeCloseTo(surfaces.conveyor.flow!, 0);
  });

  it("a bumper kicks away whoever touches it, and a shove into it bounces instead of slamming", () => {
    const s = labScene();
    const bumper = s.state.obstacles.find((o) => o.kind === "bumper")!;
    place(s.a, bumper.x, bumper.z + bumper.radius + s.a.radius + 0.3);
    s.input.move = { x: 0, z: -1 };
    const ev = s.run(0.2);
    expect(of(ev, "bumper").some((e) => e.unit === s.a.id)).toBe(true);
    expect(s.a.forced).not.toBeNull();

    const t = labScene();
    const bump = t.state.obstacles.filter((o) => o.kind === "bumper")[1]!;
    place(t.b, bump.x, bump.z + bump.radius + t.b.radius + 0.5);
    knock(ctxOf(t.state), t.b, 0, -1, 3, 0.2, t.a);
    const ev2 = t.run(0.6);
    expect(of(ev2, "slam")).toHaveLength(0);
    expect(of(ev2, "bumper").some((e) => e.unit === t.b.id)).toBe(true);
    expect(hasStatus(t.b, "stun")).toBe(false);
    expect(t.b.z).toBeGreaterThan(bump.z + bump.radius + rules.bumper.bounce * 0.8);
  });

  it("a bumper's own kick is a weak shove: into a wall beside it, the body is only stopped", () => {
    expect(rules.bumper.kick).toBeLessThan(rules.impact.minShove);
    expect(rules.bumper.bounce).toBeGreaterThanOrEqual(rules.impact.minShove);
    const s = labScene();
    const spikes = s.state.obstacles.find((o) => o.kind === "spikes")!;
    // As a bumper kicks whoever touches it: nobody's shove, and short.
    place(s.b, spikes.x, spikes.z + spikes.halfDepth + s.b.radius + 0.5);
    knock(ctxOf(s.state), s.b, 0, -1, rules.bumper.kick, rules.bumper.duration, null);
    const ev = s.run(0.4);
    expect(of(ev, "slam")).toHaveLength(0);
    expect(hasStatus(s.b, "stun")).toBe(false);
    expect(s.b.hp).toBe(s.b.maxHp);
    expect(s.b.z).toBeCloseTo(spikes.z + spikes.halfDepth + s.b.radius, 1);
  });

  it("a slam into spikes hurts more than into a plain wall", () => {
    const s = labScene();
    const spikes = s.state.obstacles.find((o) => o.kind === "spikes")!;
    place(s.b, spikes.x, spikes.z + spikes.halfDepth + s.b.radius + 0.5);
    knock(ctxOf(s.state), s.b, 0, -1, 3, 0.2, s.a);
    const ev = s.run(0.4);
    expect(of(ev, "slam")).toHaveLength(1);
    const hit = of(ev, "damage").find((e) => e.target === s.b.id)!;
    expect(hit.amount).toBe(rules.slam.damage + rules.spikes.slamDamage);
  });

  it("a powder barrel burns for its fuse once broken, then blows up and throws everyone near", () => {
    const s = labScene();
    const barrel = s.state.obstacles.find((o) => o.explosive)!;
    place(s.a, barrel.x, barrel.z + 6);
    place(s.b, barrel.x + 1.6, barrel.z);
    const crate = s.state.obstacles.find((o) => o.explosive && o !== barrel)!;
    s.input.aim = { x: barrel.x, z: barrel.z };
    s.input.holdPrimary = true;
    // Bolts until it breaks: a few of them, wind-ups and flight included.
    const lit = s.run(1.6);
    s.input.holdPrimary = false;
    expect(of(lit, "barrelLit").some((e) => e.id === barrel.id)).toBe(true);
    const boom = [...lit, ...s.run(rules.barrel.fuse + 0.1)];
    expect(of(boom, "explosion").some((e) => e.id === barrel.id)).toBe(true);
    expect(barrel.alive).toBe(false);
    expect(of(boom, "damage").some((e) => e.target === s.b.id && e.amount >= rules.barrel.onHit.damage)).toBe(true);
    expect(crate.alive).toBe(true);
  });

  it("a portal takes a champion out of the other ring, once, and a shot through it too", () => {
    const s = labScene();
    const portal = lab.portals[0]!;
    place(s.a, portal.a.x - portal.radius - s.a.radius, portal.a.z);
    s.input.move = { x: 1, z: 0 };
    const ev = s.run(0.6);
    expect(of(ev, "portal").filter((e) => e.unit === s.a.id)).toHaveLength(1);
    expect(Math.hypot(s.a.x - portal.b.x, s.a.z - portal.b.z)).toBeLessThan(portal.radius + 3);

    const t = labScene();
    place(t.a, portal.a.x - 4, portal.a.z);
    place(t.b, portal.b.x + 1.7, portal.b.z);
    t.input.aim = { x: portal.a.x, z: portal.a.z };
    t.input.press = ["primary"];
    const shot = t.run(1);
    expect(of(shot, "portal").some((e) => e.unit === -1)).toBe(true);
    expect(of(shot, "damage").some((e) => e.target === t.b.id)).toBe(true);
  });

  it("a jump pad throws a champion to its landing spot, without a landing blow", () => {
    const s = labScene("grakk");
    const pad = lab.pads[0]!;
    place(s.a, pad.x, pad.z);
    const ev = s.run(pad.airTime + 0.2);
    expect(of(ev, "pad")).toHaveLength(1);
    expect(of(ev, "leapLand")).toHaveLength(0);
    expect(Math.hypot(s.a.x - pad.to.x, s.a.z - pad.to.z)).toBeLessThan(0.5);
    expect(s.a.dead).toBe(false);
  });

  it("tall grass hides a champion from far eyes, not from near ones", () => {
    const s = labScene();
    const grass = patch("grass");
    place(s.b, grass.x, grass.z);
    place(s.a, grass.x, grass.z + 8);
    s.run(TICK_DT);
    expect(visibleTo(s.state, 0, s.b)).toBe(false);
    place(s.a, grass.x, grass.z + surfaces.grass.hideRange! - 0.5);
    s.run(TICK_DT);
    expect(visibleTo(s.state, 0, s.b)).toBe(true);
  });

  it("a shove that ends on ice slides on along it, slows like a run let go, and can be steered out of; on stone it stops dead", () => {
    const slide = (x: number, z: number, steer?: { x: number; z: number }) => {
      const s = labScene();
      place(s.a, x, z);
      knock(ctxOf(s.state), s.a, 0, -1, 2, 0.2, null);
      s.run(0.2);
      const end = s.a.z;
      const speed = -s.a.mvz;
      if (steer) s.input.move = steer;
      s.run(2);
      return { speed, after: end - s.a.z, still: Math.hypot(s.a.mvx, s.a.mvz) };
    };
    const ice = patch("ice");
    const onIce = slide(ice.x, ice.z + 2);
    expect(onIce.speed).toBeCloseTo(surfaces.ice.glide!, 3);
    // From the floor's glide speed down to rest at the rate the floor stops a run: v² / 2a with a = top / (decel × traction).
    const top = rules.movement.speed;
    const decel = top / (rules.movement.decelTime * surfaces.ice.traction);
    expect(onIce.after).toBeCloseTo(surfaces.ice.glide! ** 2 / (2 * decel), 0);
    expect(onIce.still).toBe(0);
    const onStone = slide(0, 7);
    expect(Math.abs(onStone.speed)).toBe(0);
    expect(onStone.after).toBeCloseTo(0, 5);
    // Walking against the slide stops it sooner than letting it run out.
    expect(slide(ice.x, ice.z + 2, { x: 0, z: 1 }).after).toBeLessThan(onIce.after);
  });

  describe("review fixes", () => {
    it("a carry keeps pace with the charge on ice and mud", () => {
      const carry = (x: number, z: number) => {
        const s = labScene();
        place(s.b, x, z);
        knock(ctxOf(s.state), s.b, 0, -1, 2, 0.2, s.a, 0, 0, true);
        s.run(0.2);
        return z - s.b.z;
      };
      const ice = patch("ice");
      const mud = patch("mud");
      const stone = carry(0, 7);
      expect(carry(ice.x, ice.z + 2)).toBeCloseTo(stone, 3);
      expect(carry(mud.x, mud.z + 1)).toBeCloseTo(stone, 3);
    });

    it("a hooked crate on ice still stops in front of the caster", () => {
      onTestFinished(lendHarpoon());
      const s = labScene("grakk");
      const crate = s.state.obstacles.find((o) => o.kind === "crate" && !o.explosive && surfaceAt(s.state, o.x, o.z) === surfaces.ice)!;
      // From the south, clear of the portal north-east of the crate.
      place(s.a, crate.x, crate.z - 6);
      s.input.aim = { x: crate.x, z: crate.z };
      s.input.press = ["secondary"];
      const start = { x: s.a.x, z: s.a.z };
      s.run(3);
      expect(crate.alive).toBe(true);
      // Stopped just short of the caster: it did not slide on into them and shove them back.
      expect(Math.hypot(s.a.x - start.x, s.a.z - start.z)).toBeLessThan(0.05);
      expect(crate.z).toBeGreaterThan(s.a.z);
      expect(crate.z - s.a.z).toBeLessThan(3);
    });

    it("hot stone takes an enemy's burn over, so the floor's damage is nobody's credit", () => {
      const s = labScene();
      const hot = patch("hot");
      place(s.b, hot.x, hot.z);
      setStatus(s.b, "burn", { time: 0.5, amount: 2, source: s.a.id });
      s.run(TICK_DT * 2);
      expect(statusOf(s.b, "burn")?.source).toBe(-1);
    });

    it("a jump pad interrupts a wind-up with a castCancel event", () => {
      const s = labScene();
      const pad = lab.pads[0]!;
      place(s.a, pad.x, pad.z + pad.radius + 1);
      s.input.aim = { x: pad.x, z: pad.z - 5 };
      s.input.press = ["secondary"];
      s.run(TICK_DT * 2);
      expect(s.a.cast).not.toBeNull();
      place(s.a, pad.x, pad.z);
      const ev = s.run(TICK_DT * 2);
      expect(of(ev, "pad")).toHaveLength(1);
      expect(of(ev, "castCancel").some((e) => e.unit === s.a.id && e.reason === "interrupted")).toBe(true);
    });
  });
});
