// The slam cue (GAME_DESIGN §2.3): what the interface is told about a shove before it happens has to be what happens.
import { describe, expect, it } from "vitest";
import { ABILITY_SLOTS, arena, cairn, grakk, pyra, quill, rules, type ArenaId } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, shoveOutcome, slamCues, step, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";

interface Scene {
  state: MatchState;
  a: ChampionUnit;
  b: ChampionUnit;
  input: PlayerInput;
  run(seconds: number): SimEvent[];
}

/** `champ` (team 0, human) against `foe` (team 1, standing still), past the countdown. */
function scene(champ: string, foe = "pyra", lab = false, arenaId: ArenaId = "classic"): Scene {
  const state = createMatch({
    seed: 9,
    mode: lab ? "training" : "duel",
    lab,
    arena: arenaId,
    players: [
      { champion: champ, controller: "human" },
      { champion: lab ? "dummy" : foe, controller: lab ? "dummy" : "human" },
    ],
  });
  const input = emptyInput();
  const s: Scene = {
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
  if (!lab) s.run(rules.countdown + 0.1);
  expect(state.phase).toBe("fight");
  return s;
}

const place = (u: { x: number; z: number }, x: number, z: number) => {
  u.x = x;
  u.z = z;
};
const slams = (ev: SimEvent[]) => ev.filter((e) => e.t === "slam");

describe("shoveOutcome", () => {
  it("in the open, ends where the shove ends: its distance divided by the target's weight", () => {
    const s = scene("pyra", "grakk");
    place(s.b, -4.5, 12);
    const out = shoveOutcome(s.state, s.b, 0, -1, 3);
    expect(out.slam).toBe(false);
    expect(out.x).toBeCloseTo(-4.5);
    expect(out.z).toBeCloseTo(12 - 3 / grakk.stats.weight);
    // Carried by a charge, the weight does not count.
    expect(shoveOutcome(s.state, s.b, 0, -1, 3, true).z).toBeCloseTo(9);
  });

  it("is a slam into a wall, into the arena wall and into a companion lying as cover, where the body stops", () => {
    const s = scene("cairn");
    const wall = s.state.obstacles.find((o) => o.kind === "concrete" && o.x > 0 && o.z === 0)!;
    place(s.b, wall.x - 2.5, 0);
    const intoWall = shoveOutcome(s.state, s.b, 1, 0, 4);
    expect(intoWall.slam).toBe(true);
    expect(intoWall.x).toBeCloseTo(wall.x - wall.halfDepth - s.b.radius, 1);

    place(s.b, 0, arena.radius - 2.5);
    const intoRim = shoveOutcome(s.state, s.b, 0, 1, 4);
    expect(intoRim.slam).toBe(true);
    expect(Math.hypot(intoRim.x, intoRim.z)).toBeCloseTo(arena.radius - arena.wallMargin, 1);

    const boulder = companionOf(s.state, s.a)!;
    Object.assign(boulder, { dead: false, respawn: 0, mode: "cover", modeTime: 9, x: -4.5, z: 6 });
    place(s.b, -4.5, 9);
    expect(shoveOutcome(s.state, s.b, 0, -1, 3).slam).toBe(true);
    expect(shoveOutcome(s.state, s.b, 0, 1, 3).slam).toBe(false);
  });

  it("a bumper is not a slam: it throws the body back out", () => {
    const s = scene("grakk", "pyra", true);
    const bumper = s.state.obstacles.find((o) => o.kind === "bumper")!;
    place(s.b, bumper.x, bumper.z + bumper.radius + s.b.radius + 1);
    expect(shoveOutcome(s.state, s.b, 0, -1, 3).slam).toBe(false);
  });
});

describe("slamCues", () => {
  /** Lune three meters from Pyra, who has the concrete wall at x = 8 a little behind her (clear of the middle crate). */
  const ebbAtWall = () => {
    const s = scene("lune");
    place(s.a, 3, 2);
    place(s.b, 6, 2);
    s.input.aim = { x: 6, z: 2 };
    s.run(TICK_DT);
    return s;
  };

  it("names the ability that would slam the enemy as it is aimed now, and where the body would hit", () => {
    const s = ebbAtWall();
    const cues = slamCues(s.state, s.a);
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({ slot: "secondary", target: s.b.id });
    expect(cues[0]!.nx).toBeCloseTo(1);
    // What it promised is what happens.
    s.input.press = ["secondary"];
    const ev = s.run(1);
    expect(slams(ev)).toHaveLength(1);
    expect(s.b.x).toBeCloseTo(cues[0]!.x, 1);
  });

  it("says nothing when the shove would end in the open, is aimed elsewhere, or is on cooldown", () => {
    const open = scene("lune");
    place(open.a, -4.5, 13);
    place(open.b, -4.5, 10.3);
    open.input.aim = { x: -4.5, z: 10.3 };
    open.run(TICK_DT);
    expect(slamCues(open.state, open.a)).toHaveLength(0);

    const s = ebbAtWall();
    // Aimed the other way: the shot would not touch her.
    s.input.aim = { x: 0, z: 2 };
    s.run(TICK_DT);
    expect(slamCues(s.state, s.a)).toHaveLength(0);
    s.input.aim = { x: 6, z: 2 };
    s.run(TICK_DT);
    s.a.cooldowns.secondary = 3;
    expect(slamCues(s.state, s.a)).toHaveLength(0);
  });

  it("follows the wind-up: while an ability is being wound up, only that one counts", () => {
    const s = ebbAtWall();
    s.input.press = ["secondary"];
    s.run(TICK_DT * 2);
    expect(s.a.cast?.slot).toBe("secondary");
    expect(slamCues(s.state, s.a).map((c) => c.slot)).toEqual(["secondary"]);
    // Winding up the Moonshard instead (it does not shove): no cue, though the Ebb is ready.
    const c = ebbAtWall();
    c.input.press = ["primary"];
    c.run(TICK_DT * 2);
    expect(c.a.cast?.slot).toBe("primary");
    expect(slamCues(c.state, c.a)).toHaveLength(0);
  });

  it("does not give away an enemy the viewer cannot see, and is silent about one that cannot be moved", () => {
    const s = ebbAtWall();
    // Unstoppable: the shove would do nothing.
    s.b.status.unstoppable = { time: 2, total: 2, amount: 0, fading: false, source: -1, slot: null, tick: 0 };
    expect(slamCues(s.state, s.a)).toHaveLength(0);
    delete s.b.status.unstoppable;
    expect(slamCues(s.state, s.a)).toHaveLength(1);
    // Behind the wall, out of sight.
    place(s.b, 9.5, 2);
    s.b.revealUntil = 0;
    expect(slamCues(s.state, s.a)).toHaveLength(0);
  });

  it("has nothing to say for a kit whose base buttons shove nobody (Grakk), until its EX can be paid for", () => {
    const s = scene("grakk");
    place(s.a, 4.3, 2);
    place(s.b, 6, 2);
    s.input.aim = { x: 6, z: 2 };
    s.a.energy = 0;
    s.run(TICK_DT);
    expect(slamCues(s.state, s.a)).toHaveLength(0);
    // The Felling Axe (EX Axe Throw) would nail them to the wall at x = 8: the cue says which version it takes.
    s.a.energy = rules.energy.exCost;
    const cues = slamCues(s.state, s.a);
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({ slot: "secondary", ex: true, target: s.b.id });
    // And what it says is what happens.
    s.input.press = ["secondary"];
    s.input.ex = ["secondary"];
    const ev = s.run(1);
    expect(slams(ev)).toHaveLength(1);
  });

  it("knows a projectile shoves along its flight and a charge carries to its end", () => {
    // Lune's Ebb down the line toward the wall at x = 8 (clear of the crate in the middle).
    const l = scene("lune", "grakk");
    place(l.a, 0, 2);
    place(l.b, 6, 2);
    l.input.aim = { x: 6, z: 2 };
    l.run(TICK_DT);
    expect(slamCues(l.state, l.a)[0]).toMatchObject({ slot: "secondary", target: l.b.id });
    l.input.press = ["secondary"];
    expect(slams(l.run(1))).toHaveLength(1);

    // Cairn's Ram: aimed short of the wall it only carries her a little way; aimed past her, into it.
    const c = scene("cairn");
    place(c.a, -2, 2);
    place(c.b, 0, 2);
    c.input.aim = { x: 0, z: 2 };
    c.run(TICK_DT);
    expect(slamCues(c.state, c.a).filter((q) => q.slot === "mobility")).toHaveLength(0);
    c.input.aim = { x: 8, z: 2 };
    c.run(TICK_DT);
    expect(slamCues(c.state, c.a).some((q) => q.slot === "mobility")).toBe(true);
    c.input.press = ["mobility"];
    expect(slams(c.run(1))).toHaveLength(1);
    expect(pyra.stats.weight).toBeLessThan(1);
  });

  it("says nothing when the way to the enemy is blocked: a charge or a roll that would stop short, a shot something else would take", () => {
    // The Forge: the wood barrier in front of the spawn stands between Cairn and Pyra, who has a pillar behind her.
    for (const champ of ["cairn", "quill"]) {
      const s = scene(champ, "pyra", false, "forge");
      place(s.a, -2, 9.9);
      place(s.b, 3, 7.73);
      s.input.aim = { x: 6.3, z: 6.3 };
      s.run(TICK_DT);
      expect(slamCues(s.state, s.a).filter((c) => c.slot === "mobility"), champ).toHaveLength(0);
      s.input.press = ["mobility"];
      expect(slams(s.run(1.5)), champ).toHaveLength(0);
    }
    // Lune's Ebb at Pyra against the wall, with the orb on the line: the orb takes the shot.
    const l = scene("lune");
    place(l.a, 1, 2);
    place(l.b, 6, 2);
    Object.assign(l.state.orb, { alive: true, hp: l.state.orb.maxHp, x: 3.5, z: 2 });
    l.input.aim = { x: 6, z: 2 };
    l.run(TICK_DT);
    expect(slamCues(l.state, l.a)).toHaveLength(0);
    l.state.orb.alive = false;
    expect(slamCues(l.state, l.a)).toHaveLength(1);
  });

  it("knows every shove in the roster: Flame Shield, Stoneskin, Tumble and Quillburst", () => {
    /** `champ` beside Pyra, who stands 1.6 m from the concrete wall's face; the cue for `slot`, then the press. */
    const check = (champ: string, slot: "q" | "mobility" | "ultimate", gap: number, wait: number) => {
      const s = scene(champ);
      place(s.b, 5.1, 2);
      place(s.a, 5.1 - gap, 2);
      s.input.aim = { x: 5.1, z: 2 };
      s.a.energy = rules.energy.max;
      // One cue an enemy: the first slot that slams. Everything else is on cooldown, so that it is this one.
      for (const other of ABILITY_SLOTS) if (other !== slot) s.a.cooldowns[other] = 9;
      s.run(TICK_DT);
      const cue = slamCues(s.state, s.a).find((c) => c.slot === slot);
      expect(cue, `${champ} ${slot}`).toMatchObject({ target: s.b.id });
      expect(cue!.nx, `${champ} ${slot}`).toBeCloseTo(1, 1);
      s.input.press = [slot];
      expect(slams(s.run(wait)), `${champ} ${slot}`).toHaveLength(1);
    };
    const tumble = quill.abilities.mobility!;
    const skin = cairn.abilities.q!;
    if (tumble.kind !== "roll" || skin.kind !== "brace") throw new Error("unexpected kits");
    check("pyra", "q", 2, 0.5);
    check("cairn", "q", 2, skin.duration + 0.5);
    check("quill", "mobility", 3, tumble.windup + tumble.duration + 0.5);
    check("quill", "ultimate", 2.5, 1.6);
  });

  it("knows the EX shoves: Flash Fire's arrival, the ambush out of Crab Ambush, the reach of Landslide", () => {
    const cost = rules.energy.exCost;
    // Pyra blinks in beside her: the blast throws away from where she arrives, not from where she stands.
    const p = scene("pyra");
    place(p.a, 0, 2);
    place(p.b, 6, 2);
    p.input.aim = { x: 4.6, z: 2 };
    p.a.energy = cost;
    p.run(TICK_DT);
    const flash = slamCues(p.state, p.a);
    expect(flash).toMatchObject([{ slot: "mobility", ex: true, target: p.b.id }]);
    expect(flash[0]!.nx).toBeCloseTo(1, 1);
    p.input.press = ["mobility"];
    p.input.ex = ["mobility"];
    expect(slams(p.run(1))).toHaveLength(1);
    expect(p.b.x).toBeCloseTo(flash[0]!.x, 1);

    // Gochu: nothing to say until the EX veil is up; then his plain pinch is the shove.
    const g = scene("gochu");
    place(g.a, 4.3, 2);
    place(g.b, 6, 2);
    g.input.aim = { x: 6, z: 2 };
    g.a.energy = cost;
    g.a.cooldowns.companion = 9;
    g.run(TICK_DT);
    expect(slamCues(g.state, g.a)).toHaveLength(0);
    g.input.press = ["q"];
    g.input.ex = ["q"];
    g.run(2 * TICK_DT);
    g.input.ex = [];
    expect(slamCues(g.state, g.a)).toMatchObject([{ slot: "primary", ex: false, target: g.b.id }]);
    g.input.press = ["primary"];
    expect(slams(g.run(1))).toHaveLength(1);

    // Cairn from where the Ram falls short: only the Landslide gets there, and carries her into the wall.
    const c = scene("cairn");
    place(c.a, -2, 2);
    place(c.b, 6, 2);
    c.input.aim = { x: 7, z: 2 };
    c.a.energy = 0;
    c.a.cooldowns.companion = 9;
    c.run(TICK_DT);
    expect(slamCues(c.state, c.a)).toHaveLength(0);
    c.a.energy = cost;
    expect(slamCues(c.state, c.a)).toMatchObject([{ slot: "mobility", ex: true, target: c.b.id }]);
    c.input.press = ["mobility"];
    c.input.ex = ["mobility"];
    expect(slams(c.run(1.5))).toHaveLength(1);
  });

  it("knows a tug (Undertow) throws back toward the caster: a slam only where the body clips what the wave cleared", () => {
    const cost = rules.energy.exCost;
    // Along x = 5.3 the wave (r 0.5) clears the crate at (4, 0), and a body (r 0.7) dragged back past it does not.
    // The plain Ebb would send him on up the same line, into the open: the cue is the EX version's alone.
    const s = scene("lune", "grakk");
    place(s.a, 5.3, -4);
    place(s.b, 5.3, 1.6);
    s.input.aim = { x: 5.3, z: 1.6 };
    s.a.energy = cost;
    s.a.cooldowns.companion = 9;
    s.run(TICK_DT);
    const cues = slamCues(s.state, s.a);
    expect(cues).toMatchObject([{ slot: "secondary", ex: true, target: s.b.id }]);
    expect(cues[0]!.nz).toBeCloseTo(-1, 1);
    s.input.press = ["secondary"];
    s.input.ex = ["secondary"];
    expect(slams(s.run(1.2))).toHaveLength(1);

    // In the open the same tug ends short of her and slams nothing: no cue.
    const o = scene("lune", "grakk");
    place(o.a, -2, 2);
    place(o.b, 3, 2);
    o.input.aim = { x: 3, z: 2 };
    o.a.energy = cost;
    o.a.cooldowns.companion = 9;
    o.run(TICK_DT);
    expect(slamCues(o.state, o.a)).toHaveLength(0);
  });
});
