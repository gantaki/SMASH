// Where the kits of December 2026 meet each other (Chanchu, Trill, Tenebra, Jana, Senba, Atrax, Rosmar were built side by side,
// each tested alone): what one kit's button does to a champion in the middle of another kit's action. One scenario for
// every fault the review of the merge found that a match of two or four can reach. (One it cannot: an Encore caught by an
// ally who is inside another ally needs three on a side; projectiles.ts asks `onField` of the catcher all the same.)
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { feint, fold, grakk, gulp, haul, hush, latch, lune, rules, tally, trill, wick, type AbilitySlot } from "@smash/content";
import { TICK_DT, companionOf, createMatch, effigyOf, effigyVictim, emptyInput, gateOf, hasStatus, isReady, seenBy, spiritHost, step, veiledFrom, visibleTo, type ChampionUnit, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import type { Ctx } from "./context.ts";
import { createRng } from "./rng.ts";
import { applyOnHit, hurt, pull } from "./combat.ts";
import { applyStatuses } from "./status.ts";
import { placeDouble, rideOn } from "./companions.ts";
import { daCapo, fermata, grakkCounter, lend } from "./testKinds.ts";

// Grakk's Counter, shelved when Shield Wall took his Q, is the counter these scenarios stand on (testKinds.ts); his own
// Shield Wall is put back for the scenarios about it.
const shieldWall = grakk.abilities.q!;
let giveBack: () => void = () => {};
beforeAll(() => void (giveBack = lend("grakk", "q", grakkCounter)));
afterAll(() => giveBack());

interface Scene {
  state: MatchState;
  /** The champions by player slot: even slots are team 0, odd ones team 1. */
  c: ChampionUnit[];
  press(who: number, slot: AbilitySlot, x: number, z: number): void;
  run(seconds: number): SimEvent[];
}

/** Everyone human and standing still, the fight on; the champions are then put where a scenario wants them. */
function scene(...champions: string[]): Scene {
  const players = champions.map((champion) => ({ champion, controller: "human" as const }));
  const state = createMatch({ testGround: true, seed: 7, mode: "duel", players });
  const inputs: PlayerInput[] = players.map(() => emptyInput());
  const s: Scene = {
    state,
    c: players.map((_, slot) => state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!),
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
const fired = (ev: SimEvent[], abilityId: string) => ev.some((e) => e.t === "abilityFire" && e.abilityId === abilityId);

describe("directed attacks and defensive stances across kits", () => {
  it.each(["cairn", "haul"])("%s breaks a counter as it carries or slides its target", (champion) => {
    const s = scene(champion, "grakk");
    const [attacker, defender] = s.c as [ChampionUnit, ChampionUnit];
    place(attacker, -3.1, 4.5);
    place(defender, 0, 4.5);
    s.press(1, "q", attacker.x, attacker.z);
    // The counter is raised (rules.counter) before the blow is sent.
    const raised = s.run(rules.counter.castTime + TICK_DT);
    s.press(0, "mobility", defender.x, defender.z);
    const events = [...raised, ...s.run(0.67)];
    expect(events).toContainEqual({ t: "counterBroken", unit: defender.id, attacker: attacker.id });
    expect(hasStatus(defender, "counter")).toBe(false);
    expect(events.some((e) => e.t === "counter")).toBe(false);
  });

  it("the Wisp does not acquire a veiled enemy whose location its team cannot see", () => {
    const s = scene("pyra", "gochu");
    const [pyra, gochu] = s.c as [ChampionUnit, ChampionUnit];
    place(pyra, 4, 12);
    place(gochu, -6, 8);
    pyra.energy = 100;
    s.press(0, "companion", 4, 8);
    s.run(0.85);
    s.press(1, "q", 3, 8);
    s.run(0.05);
    place(gochu, -0.5, 8);
    expect(visibleTo(s.state, pyra.team, gochu)).toBe(false);
    expect(s.run(0.75).some((e) => e.t === "companionAttack" && e.target === gochu.id)).toBe(false);
    expect(hasStatus(gochu, "veil")).toBe(true);
  });

  it("punishes the Wisp that shot from within counter range while its champion is far away", () => {
    const s = scene("pyra", "grakk");
    const [pyra, grakk] = s.c as [ChampionUnit, ChampionUnit];
    place(pyra, -10, 4.5);
    place(grakk, 0, 4.5);
    pyra.energy = 100;
    s.press(0, "companion", -2.5, 4.5);
    const wisp = companionOf(s.state, pyra)!;
    let fired = false;
    for (let t = 0; t < 120 && !fired; t++) fired = s.run(TICK_DT).some((e) => e.t === "companionAttack");
    expect(fired).toBe(true);
    // Raised (rules.counter) in time for the Wisp's next shot.
    s.run(0.4);
    s.press(1, "q", wisp.x, wisp.z);
    const events = s.run(0.9);
    expect(events).toContainEqual({ t: "counter", unit: grakk.id, attacker: wisp.id });
    expect(wisp.hp).toBeLessThan(wisp.maxHp);
    expect(pyra.hp).toBe(pyra.maxHp);
  });

  it("catches an enemy tongue in an open maw", () => {
    const s = scene("gulp", "gulp");
    const [a, b] = s.c as [ChampionUnit, ChampionUnit];
    place(a, -4, 4.5);
    place(b, 1, 4.5);
    s.press(0, "secondary", b.x, b.z);
    s.run(0.35);
    s.press(1, "q", a.x, a.z);
    const events = s.run(0.75);
    expect(events).toContainEqual(expect.objectContaining({ t: "swallow", unit: b.id, what: "shots" }));
    expect(b.hp).toBe(b.maxHp);
  });

  it("a Tadpole takes the shot but its host still loses Veil and its ambush", () => {
    const s = scene("gulp", "pyra", "gochu", "grakk");
    const [gulp, pyra, gochu, grakk] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(gulp, -2, 4.5);
    place(pyra, 5, 4.5);
    place(gochu, 0, 4.5);
    place(grakk, -9, -7);
    gulp.energy = 100;
    s.press(0, "companion", gochu.x, gochu.z);
    s.run(0.65);
    const pet = companionOf(s.state, gulp)!;
    expect(pet.inside).toBe(gochu.id);
    s.press(2, "q", pyra.x, pyra.z);
    s.press(1, "primary", gochu.x, gochu.z);
    const events = s.run(0.65);
    expect(events).toContainEqual(expect.objectContaining({ t: "damage", target: pet.id, source: pyra.id }));
    expect(events).toContainEqual({ t: "unveil", unit: gochu.id });
    expect(gochu.hp).toBe(gochu.maxHp);
    expect(hasStatus(gochu, "empowered")).toBe(false);
  });

  it("Jinx locks Aria through the end of silence without spending a charge", () => {
    const s = scene("wick", "trill");
    const [tenebra, trill] = s.c as [ChampionUnit, ChampionUnit];
    place(tenebra, -6, 4.5);
    place(trill, 0, 4.5);
    s.press(0, "e", trill.x, trill.z);
    s.run(0.65);
    s.press(1, "secondary", trill.x, trill.z);
    expect(s.run(TICK_DT)).toContainEqual(expect.objectContaining({ t: "fizzle", unit: trill.id, slot: "secondary" }));
    s.run(2.03);
    expect(hasStatus(trill, "silence")).toBe(false);
    expect(isReady(trill, "secondary")).toBe(false);
    expect(trill.spent.secondary).toBe(0);
    s.press(1, "secondary", trill.x, trill.z);
    expect(fired(s.run(0.4), "trill.aria")).toBe(false);
    s.run(0.8);
    expect(isReady(trill, "secondary")).toBe(true);
    s.press(1, "secondary", trill.x, trill.z);
    expect(fired(s.run(0.6), "trill.aria")).toBe(true);
  });
});

const dragline = latch.abilities.secondary!;
const tongue = gulp.abilities.secondary!;
const pincer = feint.abilities.secondary!;
const melt = wick.abilities.mobility!;
const paperFrog = fold.abilities.e!;
const pounce = latch.abilities.mobility!;
const jinx = wick.abilities.e!;
const frenzy = latch.abilities.ultimate!;
const crease = fold.abilities.secondary!;
const effigy = wick.abilities.ultimate!;
const bigGulp = gulp.abilities.ultimate!;
const flutter = trill.abilities.mobility!;
const snuffer = wick.companion!.command;
if (frenzy.kind !== "buff" || crease.kind !== "projectile" || !crease.onHit.knockback) throw new Error("A kit changed shape: these tests are written for a frenzy and a shot that shoves");
if (bigGulp.kind !== "gulp" || flutter.kind !== "leap" || !hush.companion) throw new Error("A kit changed shape: these tests are written for a Big Gulp, a Flutter leap and Phalena's lantern");
if (dragline.kind !== "projectile" || !dragline.tether || tongue.kind !== "projectile" || !tongue.tongue || pincer.kind !== "projectile" || melt.kind !== "melt") {
  throw new Error("A kit changed shape: these tests are written for a line that perches, a tongue, a shove shot and a melt");
}
if (paperFrog.kind !== "groundAoe" || paperFrog.onHit.damage !== 0 || pounce.kind !== "leap" || !pounce.recast || jinx.kind !== "projectile" || !jinx.onHit.status?.some((st) => st.id === "jinx")) {
  throw new Error("A kit changed shape: these tests are written for a circle that only puts a status on, a leap with a second press and a shot that jinxes");
}

/** The classic arena's concrete wall beside the middle stands along z at x = 8 (docs/ARENAS.md "Obstacles"). */
const WALL_X = 8;

/** Atrax (player `who`) throws his line at the wall beside the middle from 3 m and is up on it. */
function perchOnWall(s: Scene, who: number): ChampionUnit {
  const l = s.c[who]!;
  place(l, WALL_X - 3, 0);
  s.press(who, "secondary", WALL_X, 0);
  s.run(dragline.castTime! + 0.6);
  expect(l.perch).not.toBeNull();
  expect(hasStatus(l, "perch")).toBe(true);
  return l;
}

describe("a hook meets Grakk's Shield Wall", () => {
  /** Grakk at (-10, 4) with his shield raised toward -z; Rosmar harpoons him from (-10, z). */
  const harpooned = (z: number) => {
    onTestFinished(lend("grakk", "q", shieldWall));
    const s = scene("grakk", "haul");
    const [g, h] = s.c as [ChampionUnit, ChampionUnit];
    place(g, -10, 4);
    place(h, -10, z);
    g.face = Math.PI;
    s.press(0, "q", -10, -4);
    s.run(0.15);
    expect(hasStatus(g, "block")).toBe(true);
    s.press(1, "secondary", -10, 4);
    const ev = s.run(0.95);
    return { g, h, ev };
  };

  it("from in front the harpoon stops on the shield: no drag, no slow, no damage", () => {
    const { g, ev } = harpooned(-2);
    expect(ev.some((e) => e.t === "shieldBlock" && e.unit === g.id)).toBe(true);
    expect(g.hp).toBe(g.maxHp);
    expect(g.z).toBeCloseTo(4, 1);
    expect(hasStatus(g, "slow")).toBe(false);
  });

  it("from behind it takes him: he is dragged to Rosmar", () => {
    const { g, h } = harpooned(8.5);
    expect(g.hp).toBeLessThan(g.maxHp);
    expect(Math.hypot(g.x - h.x, g.z - h.z)).toBeLessThan(3);
  });
});

describe("other kits' shots and a champion up on a wall", () => {
  it("an enemy's bolt from the far side of the wall Atrax sits on hits him; an ally's bolt lined up through him is still stopped by it", () => {
    const s = scene("latch", "pyra", "pyra", "grakk");
    const [l, foe, friend, other] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(other, -12, -8);
    place(friend, -12, 8);
    place(foe, 14, 0);
    perchOnWall(s, 0);
    const hp = l.hp;
    s.press(1, "primary", WALL_X, 0);
    s.run(0.6);
    expect(l.hp).toBeLessThan(hp);
    // His ally fires at the enemy hiding behind the wall, through him (clear of the crate at (4, 0)): the wall takes it.
    const t = scene("latch", "grakk", "pyra", "grakk");
    const [, hidden, ally, far] = t.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(hidden, WALL_X + 2, 0);
    perchOnWall(t, 0);
    place(ally, WALL_X - 3, 0);
    const before = hidden.hp;
    t.press(2, "primary", WALL_X + 2, 0);
    t.run(1);
    expect(hidden.hp).toBe(before);
  });
});

describe("a line that reels its caster in, and what takes him off it", () => {
  it("Pounce's second press from the perch takes him off it: he stays where he lands, not perched in the open", () => {
    const s = scene("latch", "haul");
    const [l, h] = s.c as [ChampionUnit, ChampionUnit];
    place(h, -12, 8);
    perchOnWall(s, 0);
    // The second press of a Pounce he leapt a moment before the line (its window is longer than the line takes).
    l.recast = { slot: "mobility", time: 1 };
    s.press(0, "mobility", WALL_X - 6, 0);
    const ev = s.run(pounce.duration + 0.1);
    expect(fired(ev, pounce.id)).toBe(true);
    expect(l.perch).toBeNull();
    expect(hasStatus(l, "perch")).toBe(false);
    // Nothing drops him from a wall he is no longer on when the perch would have run out.
    const at = { x: l.x, z: l.z };
    const after = s.run(2);
    expect(Math.hypot(l.x - at.x, l.z - at.z)).toBeLessThan(0.05);
    expect(after.some((e) => e.t === "touchDown" && e.unit === l.id)).toBe(false);
  });

  it("an enemy's pull that lands on him mid-reel takes him off his line: he does not snap back to the wall", () => {
    const s = scene("latch", "haul");
    const [l, h] = s.c as [ChampionUnit, ChampionUnit];
    // (Off the line of the crate that stands between the wall and the middle.)
    place(l, WALL_X - 3, 2);
    place(h, -3, 4);
    s.press(0, "secondary", WALL_X, 2);
    // Until the line has stuck and is reeling him in.
    for (let i = 0; i < 60 && !l.reel; i++) s.run(TICK_DT);
    expect(l.reel).not.toBeNull();
    // A harpoon's drag takes hold of him now.
    pull(ctxOf(s.state), l, h.x, h.z, 1.5, 0.3, h.id);
    s.run(0.8);
    expect(l.reel).toBeNull();
    expect(l.perch).toBeNull();
    expect(hasStatus(l, "perch")).toBe(false);
    // Dragged to the harpooner, not put back beside the wall.
    expect(Math.hypot(l.x - h.x, l.z - h.z)).toBeLessThan(2.5);
  });
});

describe("a rewind and a swallow end what another kit's champion was in the middle of", () => {
  it("Da Capo (shelved) brings a perched ally back down: it stands where it stood, on the floor", () => {
    const back = lend("trill", "ultimate", daCapo);
    try {
      const s = scene("trill", "grakk", "latch", "cairn");
      const [t, , l, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
      place(far, -12, -8);
      place(s.c[1]!, -12, 8);
      place(l, 2, 0);
      place(t, 3, 2);
      // Long enough for the history to hold where he stood before the line.
      s.run(daCapo.seconds);
      perchOnWall(s, 2);
      place(t, WALL_X - 4, 1);
      t.energy = rules.energy.max;
      s.press(0, "ultimate", t.x, t.z);
      const ev = s.run(daCapo.castTime! + 0.2);
      expect(ev.some((e) => e.t === "rewind" && e.target === l.id)).toBe(true);
      expect(l.perch).toBeNull();
      expect(l.reel).toBeNull();
      expect(hasStatus(l, "perch")).toBe(false);
      // Back where he stood before he threw the line (he was at x = 2, then put 3 m from the wall for the throw).
      expect(l.x).toBeLessThan(WALL_X - 2);
    } finally {
      back();
    }
  });

  it("an ally taken by the Tongue off its perch comes out standing, not perched in the open", () => {
    const s = scene("gulp", "grakk", "latch", "cairn");
    const [g, , l, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(s.c[1]!, -12, 8);
    perchOnWall(s, 2);
    // From the side, clear of the crate between the wall and the middle.
    place(g, l.x - 2.5, l.z + 3.5);
    s.press(0, "secondary", l.x, l.z);
    s.run(tongue.castTime! + 0.5);
    expect(l.inside).toBe(g.id);
    expect(l.perch).toBeNull();
    expect(hasStatus(l, "perch")).toBe(false);
  });

  it("an ally taken by the Tongue mid-chain comes out with the chain broken: his next swing is a plain one", () => {
    const s = scene("gulp", "grakk", "haul", "cairn");
    const [g, , h, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(s.c[1]!, -12, 8);
    place(h, 0, 4);
    place(g, -3, 4);
    // Two swings at the air: the next would hook.
    for (let i = 0; i < 2; i++) {
      s.press(2, "primary", 6, 4);
      s.run(0.8);
    }
    expect(h.weapon.chain).toBe(2);
    s.press(0, "secondary", h.x, h.z);
    s.run(tongue.castTime! + 0.5);
    expect(h.inside).toBe(g.id);
    expect(h.weapon.chain).toBe(0);
  });

  it("an ally taken by the Tongue while his Harpoon holds his Anchor lets go of it: it lies where it lay, nothing flies", () => {
    const s = scene("gulp", "grakk", "haul", "cairn");
    const [g, , h, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(s.c[1]!, -12, 8);
    place(h, 0, 4);
    place(g, -3, 4);
    const pet = companionOf(s.state, h)!;
    Object.assign(pet, { dead: false, respawn: 0, mode: "cover", modeTime: 6, x: 0, z: -1, tx: 0, tz: -1 });
    const harpoon = haul.abilities.secondary!;
    if (harpoon.kind !== "projectile" || harpoon.throughCompanion?.kind !== "fling") throw new Error("Rosmar's Harpoon changed shape");
    // The tongue pressed so that it reaches him halfway through the latch: the harpoon's wind-up and its 5 m to the
    // Anchor, less the tongue's wind-up and its 3 m to him.
    const lead = harpoon.castTime! + 5 / harpoon.speed + harpoon.throughCompanion.latch / 2 - (tongue.castTime! + 3 / tongue.speed);
    s.press(2, "secondary", pet.x, pet.z);
    s.run(Math.round(lead / TICK_DT) * TICK_DT);
    s.press(0, "secondary", h.x, h.z);
    const ev: SimEvent[] = [];
    let held = false;
    for (let i = 0; i < Math.round((tongue.castTime! + 1.2) / TICK_DT); i++) {
      ev.push(...s.run(TICK_DT));
      if (h.inside !== g.id) held = h.yank?.pet === pet.id;
    }
    // Held on the line until the very tick he was taken in.
    expect(held).toBe(true);
    expect(h.inside).toBe(g.id);
    expect(h.yank).toBeNull();
    expect(ev.some((e) => e.t === "companionFling")).toBe(false);
    expect(pet.mode).toBe("cover");
    expect(Math.hypot(pet.x, pet.z + 1)).toBeLessThan(0.01);
  });

  it("a melted ally taken by the Tongue is no puddle when it comes out", () => {
    // (A melted ENEMY cannot be moved, so no mouth takes it; an ally is taken whatever it is doing.)
    const s = scene("gulp", "grakk", "wick", "cairn");
    const [g, , w, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(s.c[1]!, -12, 8);
    place(g, -3, 5);
    place(w, -3, 8);
    s.press(2, "mobility", w.x, w.z);
    s.run(0.15);
    expect(w.melt?.slot).toBe("mobility");
    expect(hasStatus(w, "invulnerable")).toBe(true);
    s.press(0, "secondary", w.x, w.z);
    s.run(tongue.castTime! + 0.3);
    expect(w.inside).toBe(g.id);
    expect(w.melt).toBeNull();
    // The melt's guard goes with the puddle: out early, she is no longer untouchable.
    expect(0.15 + tongue.castTime! + 0.3).toBeLessThan(melt.duration);
    expect(hasStatus(w, "invulnerable")).toBe(false);
    s.press(2, "mobility", w.x, w.z + 3);
    s.run(0.1);
    expect(w.inside).toBe(-1);
    expect(hurt(ctxOf(s.state), w, 10, s.c[1]!)).toBe(true);
  });
});

describe("a rider on a champion, and that champion's own stance", () => {
  it("a parry still turns the blow: the Tadpole riding the parrying champion loses nothing", () => {
    const s = scene("gulp", "cairn", "grakk", "pyra");
    const [g, foe, ally, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(ally, 2, 0);
    place(foe, 2, 2);
    const pet = companionOf(s.state, g)!;
    const ctx = ctxOf(s.state);
    rideOn(ctx, pet, g, ally, 5, pet.maxHp);
    s.press(2, "q", foe.x, foe.z);
    s.run(rules.counter.castTime + 0.1);
    expect(hasStatus(ally, "counter")).toBe(true);
    const hp = pet.hp;
    const landed = hurt(ctxOf(s.state), ally, 12, foe);
    expect(landed).toBe(false);
    expect(pet.hp).toBe(hp);
    // The parry was spent on it.
    expect(hasStatus(ally, "counter")).toBe(false);
  });
});

describe("a mouth that fills while its champion winds something else up", () => {
  it("a basic attack being wound up when the Tongue brings a crate in is dropped: nothing is spat without Spit Out's own wind-up", () => {
    const s = scene("gulp", "grakk");
    const [g, foe] = s.c as [ChampionUnit, ChampionUnit];
    place(foe, -10, -10);
    const crate = s.state.obstacles.find((o) => o.kind === "crate" && o.alive)!;
    place(g, crate.x, crate.z - 3);
    s.press(0, "secondary", crate.x, crate.z);
    s.run(0.1);
    // Pressed during the tongue's wind-up. By the time it could start (after the moment that follows the tongue,
    // rules.afterCast) the crate is in and the button is Spit Out: the press was for the basic attack, so it is dropped.
    s.press(0, "primary", crate.x, crate.z + 6);
    const ev = s.run(tongue.castTime! + 0.9);
    expect(g.mouth?.content.kind).toBe("crate");
    expect(fired(ev, gulp.mouth!.spit.id)).toBe(false);
  });

  it("under an enemy's slow dome (shelved Fermata) the Tongue still swallows only an ally at its tip, not one a little short of it", () => {
    const back = lend("trill", "e", fermata);
    try {
      const s = scene("gulp", "trill", "grakk", "cairn");
      const [g, tr, ally, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
      place(far, -12, -8);
      // (A lane clear of the wooden barrier in front of the spawn.)
      place(tr, 1, 8);
      place(g, -5, 4);
      // The tongue is aimed 8 m out; the ally stands on its way, further from the tip than the tip takes an ally from.
      const short = tongue.tongue!.allyRadius + 0.3;
      place(ally, -5, 12 - short);
      s.press(1, "e", -5, 10);
      s.run(fermata.castTime! + 0.1);
      expect(s.state.domes.length).toBe(1);
      s.press(0, "secondary", -5, 12);
      // Slowed in the dome, the tongue takes its time to the tip: it gets there.
      const ev = s.run(tongue.castTime! + 2);
      expect(ev.some((e) => e.t === "projectileEnd" && e.reason === "expired")).toBe(true);
      expect(ally.inside).toBe(-1);
      expect(g.mouth).toBeNull();
    } finally {
      back();
    }
  });
});

describe("the shots of one press, a champion's and its Double's", () => {
  it("a Pincer breaks through a counter (a directed shove): the first feather throws him, the Double's behind it no more", () => {
    const s = scene("feint", "grakk");
    const [f, foe] = s.c as [ChampionUnit, ChampionUnit];
    place(f, 0, -4);
    place(foe, 0, 0);
    // The Double stands beyond him: its feather comes from the other side, a moment later.
    const double = placeDouble(ctxOf(s.state), f, 0, 5, 6, 0.5);
    expect(double).not.toBeNull();
    s.press(0, "secondary", foe.x, foe.z);
    s.run(pincer.castTime! - 0.1);
    s.press(1, "q", f.x, f.z);
    const ev = s.run(1);
    // The first feather broke the counter instead of being answered…
    expect(ev.some((e) => e.t === "counterBroken" && e.unit === foe.id)).toBe(true);
    expect(ev.some((e) => e.t === "counter" && e.unit === foe.id)).toBe(false);
    // …and threw him along its own flight, away from Jana: one press shoves once, so the Double's feather does not throw him back.
    expect(foe.z).toBeGreaterThan(1.5);
  });
});

describe("what one kit's control does to a champion in the middle of another kit's action (the review of the pull request)", () => {
  describe("an enemy held in its ally's mouth is not on the field: what looks for a champion looks past it", () => {
    /** Tenebra and an ally against a Grakk and the Chanchu that has just swallowed him at the tip of its tongue. */
    function heldAlly(): { s: Scene; w: ChampionUnit; held: ChampionUnit; g: ChampionUnit } {
      const s = scene("wick", "grakk", "cairn", "gulp");
      const [w, held, far, g] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
      place(far, -12, -8);
      place(g, -5, 4);
      place(held, -5, 12);
      place(w, 3, 4);
      s.press(3, "secondary", -5, 12);
      s.run(tongue.castTime! + 1);
      expect(held.inside).toBe(g.id);
      return { s, w, held, g };
    }

    it("an Effigy is raised of the Chanchu, not of the champion in its mouth, who stands in the same place", () => {
      const { s, w, held, g } = heldAlly();
      if (effigy.kind !== "effigy") throw new Error("Tenebra's ultimate is no longer an effigy");
      expect(Math.hypot(held.x - g.x, held.z - g.z)).toBeLessThan(0.01);
      expect(effigyVictim(s.state, w, effigy, { x: g.x, z: g.z })?.id).toBe(g.id);
      w.energy = rules.energy.max;
      s.press(0, "ultimate", g.x, g.z);
      const ev = s.run(effigy.castTime! + 0.1);
      expect(ev.filter((e) => e.t === "effigy" && e.phase === "rise").map((e) => e.t === "effigy" && e.victim)).toEqual([g.id]);
      expect(effigyOf(s.state, w)?.target).toBe(g.id);
    });

    it("taken out of the Snuffer's circle on its ally's tongue, a champion crosses no line: the circle stands, and stuns the Chanchu that walks in", () => {
      const s = scene("wick", "grakk", "cairn", "gulp");
      const [w, held, far, g] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
      if (snuffer.kind !== "circle") throw new Error("the Snuffer no longer draws a circle");
      place(far, -12, -8);
      place(g, -5, 4);
      place(held, -5, 12);
      place(w, 3, 12);
      // The circle closes round the Grakk; the Chanchu stands outside it, a tongue's length away.
      w.energy = rules.energy.max;
      s.press(0, "companion", held.x, held.z);
      const pet = companionOf(s.state, w)!;
      for (let i = 0; i < 180 && !(pet.mode === "circle" && pet.modeTime <= snuffer.duration); i++) s.run(TICK_DT);
      expect(pet.mode).toBe("circle");
      expect(pet.ringed).toEqual([held.id]);
      // Aimed a step short of him: the Snuffer hangs over the middle of its circle, on the Grakk, and a tongue that
      // touched it would lick the Snuffer instead.
      s.press(3, "secondary", held.x, held.z - 0.9);
      const ev = s.run(tongue.castTime! + 1);
      expect(held.inside).toBe(g.id);
      // Carried out like a blink: nobody walked over the line, so nothing broke it and nobody is stunned.
      expect(ev.some((e) => e.t === "circleBreak")).toBe(false);
      expect(pet.mode).toBe("circle");
      expect(pet.ringed).toEqual([]);
      // The Chanchu steps over the line with the Grakk in its mouth: the crossing is the Chanchu's.
      place(g, pet.tx, pet.tz + snuffer.radius - 0.5);
      const over = s.run(0.1);
      expect(over.filter((e) => e.t === "circleBreak").map((e) => e.t === "circleBreak" && e.target)).toEqual([g.id]);
      expect(hasStatus(g, "stun")).toBe(true);
    });
  });

  it("a ground strike that deals no damage does not reach a perch: a Paper Frog under a perched champion folds nobody", () => {
    const s = scene("fold", "latch");
    const [f] = s.c as [ChampionUnit, ChampionUnit];
    const l = perchOnWall(s, 1);
    // The circle goes off under him: a ground strike, as a damaging one that the perch is over.
    expect(applyOnHit(ctxOf(s.state), l, paperFrog.onHit, f, l.x, l.z, { ground: true })).toBe(false);
    expect(hasStatus(l, "frog")).toBe(false);
    // Down from the wall, the same circle folds him.
    s.press(1, "primary", l.x - 2, l.z);
    s.run(0.2);
    expect(l.perch).toBeNull();
    expect(applyOnHit(ctxOf(s.state), l, paperFrog.onHit, f, l.x, l.z, { ground: true })).toBe(true);
    expect(hasStatus(l, "frog")).toBe(true);
  });

  it("a jinx on him in a frenzy is not spent by the presses the frenzy refuses: it waits for his first button after", () => {
    const s = scene("wick", "latch");
    const [w, l] = s.c as [ChampionUnit, ChampionUnit];
    place(w, -10, 6);
    place(l, -2, -2);
    l.energy = rules.energy.max;
    s.press(1, "ultimate", 0, -2);
    s.run(0.1);
    expect(hasStatus(l, "frenzy")).toBe(true);
    applyStatuses(ctxOf(s.state), l, jinx.onHit.status!.filter((st) => st.id === "jinx"), { source: w });
    s.press(1, "e", 0, -2);
    const ev = s.run(0.2);
    expect(ev.some((e) => e.t === "fizzle" && e.unit === l.id)).toBe(false);
    expect(hasStatus(l, "jinx")).toBe(true);
    expect(l.cooldowns.e).toBe(0);
  });

  it("Gochu's Broth Steam does not hide her from his Frenzy: she is seen far off, veil and all", () => {
    const s = scene("gochu", "latch");
    const [g, l] = s.c as [ChampionUnit, ChampionUnit];
    place(g, 6, 2);
    place(l, -2, 2);
    s.press(0, "q", 6, 4);
    s.run(0.1);
    expect(hasStatus(g, "veil")).toBe(true);
    expect(visibleTo(s.state, 1, g)).toBe(false);
    l.energy = rules.energy.max;
    s.press(1, "ultimate", 6, 2);
    s.run(0.1);
    expect(seenBy(s.state, l, g)).toBe(true);
    // His alone: to his side she is as veiled as before.
    expect(veiledFrom(s.state, 1, g)).toBe(true);
  });

  it("Senba's Crease throws him into his own Grapple Stake: iron to him as to anyone, a slam", () => {
    const s = scene("latch", "fold");
    const [l, f] = s.c as [ChampionUnit, ChampionUnit];
    place(f, 12, -8);
    place(l, -7, 4.5);
    l.energy = rules.energy.max;
    s.press(0, "companion", -3, 4.5);
    s.run(1);
    expect(s.state.obstacles.some((o) => o.kind === "stake")).toBe(true);
    place(l, -0.5, 4.5);
    place(f, 5, 4.5);
    s.press(1, "secondary", -10, 4.5);
    const ev = s.run(crease.castTime! + 0.6);
    expect(ev.some((e) => e.t === "slam" && e.unit === l.id)).toBe(true);
    expect(hasStatus(l, "stun")).toBe(true);
    expect(l.x).toBeGreaterThan(-3);
  });

  it("a jinx takes a leap's second press as it takes any start: no second leap, the window shut, the jinx spent", () => {
    const s = scene("wick", "latch");
    const [w, l] = s.c as [ChampionUnit, ChampionUnit];
    place(w, -10, 6);
    place(l, -2, -2);
    s.press(1, "mobility", 1, -2);
    for (let i = 0; i < 120 && !(l.recast && !l.leap); i++) s.run(TICK_DT);
    expect(l.recast).not.toBeNull();
    expect(l.leap).toBeNull();
    // Tenebra's Jinx lands on him inside the window.
    applyStatuses(ctxOf(s.state), l, jinx.onHit.status!.filter((st) => st.id === "jinx"), { source: w });
    expect(hasStatus(l, "jinx")).toBe(true);
    const at = { x: l.x, z: l.z };
    s.press(1, "mobility", l.x + 3, l.z);
    const ev = s.run(0.1);
    expect(ev.some((e) => e.t === "fizzle" && e.unit === l.id)).toBe(true);
    expect(l.leap).toBeNull();
    expect(l.recast).toBeNull();
    expect(Math.hypot(l.x - at.x, l.z - at.z)).toBeLessThan(0.5);
    expect(hasStatus(l, "jinx")).toBe(false);
    expect(hasStatus(l, "silence")).toBe(true);
  });
});

describe("a champion in a mouth is off the field: nothing that falls on the field round its holder reaches it", () => {
  /** Chanchu (player `who`) swallows the champion `victim` with Big Gulp from 1.5 m, and holds it. */
  function gulpDown(s: Scene, who: number, victim: number): void {
    const g = s.c[who]!;
    const v = s.c[victim]!;
    place(v, g.x + 1.5, g.z);
    g.energy = rules.energy.max;
    s.press(who, "ultimate", v.x, v.z);
    s.run(bigGulp.castTime! + 0.05);
    expect(v.inside).toBe(g.id);
  }

  it("Flutter landing beside an enemy Chanchu holding Trill's ally hastes only him: no ally stands beside him", () => {
    const s = scene("trill", "gulp", "cairn", "pyra");
    const [t, g, ally, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(g, -3, 4.5);
    place(t, -9, 6.5);
    gulpDown(s, 1, 2);
    s.press(0, "mobility", -3, 6.5);
    const ev = s.run(flutter.duration + 0.1);
    expect(ev.some((e) => e.t === "leapLand" && e.unit === t.id)).toBe(true);
    expect(Math.hypot(t.x - g.x, t.z - g.z)).toBeLessThan(flutter.landing.radius + ally.radius * rules.areaBodyFactor);
    // He is an ally of his own: the haste is his wherever he lands.
    expect(hasStatus(t, "haste")).toBe(true);
    expect(hasStatus(ally, "haste")).toBe(false);
  });

  it("Tala's rope on a champion its own Chanchu swallows ends there: carried off, it snaps into nothing", () => {
    const s = scene("tally", "gulp", "cairn", "grakk");
    const [t, g, , k] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(s.c[2]!, -12, -8);
    place(t, -9, 4.5);
    place(g, -3, 4.5);
    const lasso = tally.abilities.e!;
    if (lasso.kind !== "projectile") throw new Error("expected Tala's Lasso to be a shot");
    applyStatuses(ctxOf(s.state), k, lasso.onHit.status, { source: t });
    expect(hasStatus(k, "tied")).toBe(true);
    gulpDown(s, 1, 3);
    s.run(2 * TICK_DT);
    expect(hasStatus(k, "tied")).toBe(false);
    // Carried far off inside his ally, nothing snaps: no root waits for him when he is spat out.
    place(g, 8, 4.5);
    s.run(0.3);
    expect(hasStatus(k, "root")).toBe(false);
  });

  it("the Fork's hum gives no tempo to Trill's ally held in an enemy Chanchu beside it", () => {
    const s = scene("trill", "gulp", "cairn", "pyra");
    const [t, g, ally, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(g, -3, 4.5);
    place(t, -6, 4.5);
    gulpDown(s, 1, 2);
    t.energy = rules.energy.max;
    s.press(0, "companion", -4.5, 4.5);
    s.run(1);
    expect(companionOf(s.state, t)!.mode).toBe("stand");
    expect(hasStatus(t, "tempo")).toBe(true);
    expect(hasStatus(ally, "tempo")).toBe(false);
  });

  it("Fermata (shelved) puts no lento on an enemy held in Trill's allied Chanchu under the dome", () => {
    const back = lend("trill", "e", fermata);
    try {
      const s = scene("trill", "cairn", "gulp", "pyra");
      const [t, held, g, foe] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
      place(g, -3, 4.5);
      place(t, -7, 4.5);
      gulpDown(s, 2, 1);
      // An enemy standing under the dome is slowed: the held one, at the same spot, is not.
      place(foe, -2.5, 6);
      s.press(0, "e", -3, 5);
      s.run(0.5);
      expect(hasStatus(foe, "lento")).toBe(true);
      expect(hasStatus(held, "lento")).toBe(false);
    } finally {
      back();
    }
  });

  it("the Lantern Moth's light heals Phalena and not her ally held in an enemy Chanchu under it", () => {
    const s = scene("hush", "gulp", "cairn", "pyra");
    const [h, g, ally, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(g, -3, 4.5);
    place(h, -5, 4.5);
    gulpDown(s, 1, 2);
    h.energy = rules.energy.max;
    s.press(0, "companion", -4, 4.5);
    s.run(1.2);
    expect(companionOf(s.state, h)!.mode).toBe("lantern");
    expect(hasStatus(h, "regen")).toBe(true);
    // (Big Gulp heals only the holder's own side: the regen would be the lantern's.)
    expect(hasStatus(ally, "regen")).toBe(false);
  });
});

describe("immaterial frames meet a catch (ADR 0047)", () => {
  it("Big Gulp does not swallow Gochu in the middle of his Side Scuttle, and does in its first moment", () => {
    for (const [elapsed, caught] of [
      [0.1, false],
      [0, true],
    ] as const) {
      const s = scene("gulp", "gochu");
      const [g, go] = s.c as [ChampionUnit, ChampionUnit];
      place(g, 0, 0);
      place(go, 1.5, 0);
      g.face = Math.PI / 2;
      g.energy = rules.energy.max;
      s.press(0, "ultimate", go.x, go.z);
      // Just before the gulp goes off: a scuttle on the spot, `elapsed` seconds into it.
      s.run(bigGulp.castTime! - 2 * TICK_DT);
      go.scurry = { slot: "mobility", vx: 0, vz: 0, time: 1 - elapsed, total: 1, dropped: 99 };
      s.run(0.1);
      expect(go.inside === g.id, `${elapsed} s into the scuttle`).toBe(caught);
    }
  });
});

describe("Gochu hidden in his jar (ADR 0059) meets another kit", () => {
  /** Gochu (slot 1) in his jar standing at (1.5, 0), as Side Scuttle would have put him there. */
  const hideIn = (s: Scene, go: ChampionUnit): void => {
    const jar = companionOf(s.state, go)!;
    Object.assign(jar, { dead: false, respawn: 0, mode: "cover", modeTime: 4, x: 1.5, z: 0, tx: 1.5, tz: 0 });
    place(go, 1.5, 4);
    go.scurry = { slot: "mobility", vx: 0, vz: -20, time: 0.3, total: 0.3, dropped: 99 };
    s.run(0.2);
    expect(go.inside).toBe(jar.id);
  };

  it("Big Gulp over the jar takes nobody out of it: Gochu is off the field, and stays in", () => {
    const s = scene("gulp", "gochu");
    const [g, go] = s.c as [ChampionUnit, ChampionUnit];
    hideIn(s, go);
    place(g, 0, 0);
    g.face = Math.PI / 2;
    g.energy = rules.energy.max;
    s.press(0, "ultimate", 1.5, 0);
    s.run(bigGulp.castTime! + 0.1);
    expect(go.inside).toBe(companionOf(s.state, go)!.id);
    // (What else lies in the cone, the orb or a crate, it may take; no champion.)
    expect(g.mouth?.content.kind === "gulp" ? g.mouth.content.units : []).toEqual([]);
  });

  it("a Pincer that breaks the jar lets him out stunned, and its shove does not carry him: it hit the jar, not him", () => {
    const s = scene("feint", "gochu");
    const [f, go] = s.c as [ChampionUnit, ChampionUnit];
    hideIn(s, go);
    const jar = companionOf(s.state, go)!;
    jar.hp = 1;
    // (Along x = 1.5: the test ground's crate stands at (-4, 0).)
    place(f, 1.5, -5);
    s.press(0, "secondary", 1.5, 0);
    s.run((pincer.castTime ?? 0) + 6 / (pincer.kind === "projectile" ? pincer.speed : 1) + 0.1);
    expect(jar.dead).toBe(true);
    expect(go.inside).toBe(-1);
    expect(hasStatus(go, "stun")).toBe(true);
    expect(go.forced).toBeNull();
  });
});

describe("a hook or a line through Senba's gate pair (an ally's or an enemy's alike)", () => {
  const harpoon = haul.abilities.secondary!;
  if (harpoon.kind !== "projectile" || !harpoon.onHit.pull) throw new Error("Rosmar's Harpoon is a hook that drags");
  const dist = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

  /** Senba (slot 0) at `b` sends the Crane to `a` and is put out of the way once it hangs: her ring at b, its at a. */
  function gates(s: Scene, b: { x: number; z: number }, a: { x: number; z: number }) {
    place(s.c[0]!, b.x, b.z);
    s.c[0]!.energy = rules.energy.max;
    s.press(0, "companion", a.x, a.z);
    s.run(1.2);
    const gate = gateOf(s.state, s.c[0]!.id)!;
    expect(gate.open).toBe(true);
    place(s.c[0]!, -3, 10);
    return gate;
  }

  it("the Harpoon drags its catch back through the pair to Rosmar and stops short, not 12 m on through him", () => {
    const s = scene("fold", "grakk", "haul", "cairn");
    place(s.c[1]!, 0, -10);
    place(s.c[3]!, -12, -8);
    const gate = gates(s, { x: -6, z: 4.5 }, { x: 2, z: 4.5 });
    place(s.c[2]!, -9, 4.5);
    place(s.c[1]!, gate.a.x + 3, 4.5);
    s.press(2, "secondary", gate.b.x, 4.5);
    const ev = s.run(1.5);
    expect(ev.some((e) => e.t === "portal" && e.unit === s.c[1]!.id)).toBe(true);
    expect(s.c[2]!.x).toBeCloseTo(-9);
    expect(dist(s.c[1]!, s.c[2]!)).toBeCloseTo(harpoon.onHit.pull!.stopDistance, 1);
  });

  it("the Harpoon's catch still goes back through the pair when Rosmar has stepped aside while it flew", () => {
    const s = scene("fold", "grakk", "haul", "cairn");
    place(s.c[1]!, 0, -10);
    place(s.c[3]!, -12, -8);
    const gate = gates(s, { x: -6, z: 4.5 }, { x: 2, z: 4.5 });
    place(s.c[2]!, -9, 4.5);
    place(s.c[1]!, gate.a.x + 3, 4.5);
    s.press(2, "secondary", gate.b.x, 4.5);
    // Thrown: he steps 2.5 m aside before it lands.
    let ev: SimEvent[] = [];
    for (let i = 0; i < 90 && !ev.some((e) => e.t === "projectileSpawn" && e.owner === s.c[2]!.id); i++) ev = s.run(TICK_DT);
    place(s.c[2]!, -9, 7);
    const after = s.run(1.5);
    expect(after.some((e) => e.t === "portal" && e.unit === s.c[1]!.id)).toBe(true);
    expect(dist(s.c[1]!, s.c[2]!)).toBeLessThan(harpoon.onHit.pull!.stopDistance + 1);
  });

  it("Dragline reels Atrax through the pair to the enemy past it and he lands short of him; the enemy is not run over", () => {
    const s = scene("fold", "grakk", "latch", "cairn");
    place(s.c[1]!, 0, -10);
    place(s.c[3]!, -12, -8);
    const gate = gates(s, { x: -6, z: 4.5 }, { x: 2, z: 4.5 });
    place(s.c[2]!, -9, 4.5);
    place(s.c[1]!, gate.a.x + 3, 4.5);
    const at = { x: s.c[1]!.x, z: s.c[1]!.z };
    s.press(2, "secondary", gate.b.x, 4.5);
    const ev = s.run(1.5);
    expect(ev.some((e) => e.t === "portal" && e.unit === s.c[2]!.id)).toBe(true);
    expect(s.c[2]!.x).toBeLessThan(at.x);
    expect(dist(s.c[2]!, at)).toBeLessThan(dragline.tether!.stopDistance + 0.3);
    expect(dist(s.c[1]!, at)).toBeLessThan(0.3);
  });

  it("Dragline through the pair to a wall perches him on it; the Crane killed while he is reeled, he lands at her ring", () => {
    // Along z = 2.5, clear of the crates at (±4, 0): her ring at x = -5, the Crane's at x = 2, the concrete wall at x = 8.
    const s = scene("fold", "grakk", "latch", "cairn");
    place(s.c[1]!, 0, -10);
    place(s.c[3]!, -12, -8);
    const gate = gates(s, { x: -5, z: 2.5 }, { x: 2, z: 2.5 });
    place(s.c[2]!, -7, 2.5);
    s.press(2, "secondary", gate.b.x, 2.5);
    s.run(1.5);
    expect(hasStatus(s.c[2]!, "perch")).toBe(true);
    expect(s.c[2]!.x).toBeGreaterThan(WALL_X - 1.5);
    // Again, and the Crane is killed the moment the line sticks.
    const t = scene("fold", "grakk", "latch", "cairn");
    place(t.c[1]!, 0, -10);
    place(t.c[3]!, -12, -8);
    const pair = gates(t, { x: -5, z: 2.5 }, { x: 2, z: 2.5 });
    place(t.c[2]!, -7, 2.5);
    t.press(2, "secondary", pair.b.x, 2.5);
    let ev: SimEvent[] = [];
    for (let i = 0; i < 90 && !ev.some((e) => e.t === "tether"); i++) ev = t.run(TICK_DT);
    hurt(ctxOf(t.state), companionOf(t.state, t.c[0]!)!, 1000, t.c[1]!);
    t.run(1);
    expect(gateOf(t.state, t.c[0]!.id)).toBeUndefined();
    expect(hasStatus(t.c[2]!, "perch")).toBe(false);
    expect(dist(t.c[2]!, pair.b)).toBeLessThan(1);
  });
});

describe("Senba's Pleat with her gates open, and another kit's shot that is more than a shot", () => {
  it("Rosmar's Harpoon swallowed by the fold comes out of the Crane's gate as hers and strikes him: his line is gone", () => {
    const s = scene("fold", "haul");
    const [senba, rosmar] = s.c as [ChampionUnit, ChampionUnit];
    place(rosmar, 0, -10);
    place(senba, -3, 4.5);
    senba.energy = rules.energy.max;
    s.press(0, "companion", 6.5, 9);
    s.run(1.2);
    expect(gateOf(s.state, senba.id)?.open).toBe(true);
    place(senba, -3, 9);
    place(rosmar, 3, 9);
    senba.face = Math.PI / 2;
    const harpoon = haul.abilities.secondary!;
    s.press(1, "secondary", -3, 9);
    // The fold goes up while the harpoon winds up.
    const wind = s.run(harpoon.castTime! - 0.2);
    s.press(0, "q", 3, 9);
    const ev = [...wind, ...s.run(1.5)];
    expect(ev.some((e) => e.t === "wellPass")).toBe(true);
    const hits = ev.filter((e): e is Extract<SimEvent, { t: "damage" }> => e.t === "damage" && e.target === rosmar.id);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((e) => e.source === senba.id)).toBe(true);
    expect(senba.hp).toBe(senba.maxHp);
    // Nothing of his own throw holds him: he can act again.
    s.run(1);
    expect(rosmar.forced).toBeNull();
    expect(s.state.projectiles).toHaveLength(0);
  });
});

describe("Phalena's wind and a champion in the middle of another kit's action", () => {
  const wingbeat = hush.abilities.q!;
  if (wingbeat.kind !== "gust") throw new Error("A kit changed shape: this test is written for Wingbeat, a wind round its caster");

  it("Wingbeat does not blow a perched Atrax off his wall: up there he is off the ground, out of the wind", () => {
    const s = scene("latch", "hush");
    const [, p] = s.c as [ChampionUnit, ChampionUnit];
    place(p, -12, 8);
    const l = perchOnWall(s, 0);
    const at = { x: l.x, z: l.z };
    place(p, l.x - 1.5, l.z);
    p.face = Math.PI / 2;
    s.press(1, "q", l.x, l.z);
    s.run((wingbeat.castTime ?? 0) + 0.5);
    expect(l.perch).not.toBeNull();
    expect(hasStatus(l, "perch")).toBe(true);
    expect(Math.hypot(l.x - at.x, l.z - at.z)).toBeLessThan(0.05);
    expect(hasStatus(l, "weaken")).toBe(false);
  });

  it("an unstoppable champion in the wind stands where he stood, but is weakened all the same", () => {
    const s = scene("latch", "hush");
    const [l, p] = s.c as [ChampionUnit, ChampionUnit];
    place(l, 1.5, 0);
    place(p, 0, 0);
    applyStatuses(ctxOf(s.state), l, [{ id: "unstoppable", duration: 3 }], { source: l });
    s.press(1, "q", 1.5, 0);
    s.run((wingbeat.castTime ?? 0) + 0.5);
    expect(l.x).toBeCloseTo(1.5, 1);
    expect(hasStatus(l, "weaken")).toBe(true);
  });
});

describe("Solara's cover across kits", () => {
  it("breaks the bond when Chanchu swallows the guard", () => {
    const s = scene("gulp", "grakk", "solara", "cairn");
    const [frog, enemy, guard, far] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(far, -12, -8);
    place(enemy, -12, 8);
    place(frog, 0, 5);
    place(guard, 0, 1);
    s.press(2, "q", frog.x, frog.z);
    s.run(0.1);
    expect(frog.cover?.owner).toBe(guard.id);
    s.press(0, "secondary", guard.x, guard.z);
    s.run(tongue.castTime! + 0.5);
    expect(guard.inside).toBe(frog.id);
    expect(frog.cover).toBeUndefined();
  });
});

describe("Zari against a support", () => {
  it("Unravel reduces Solara's Solar Bloom to an ally and to herself", () => {
    for (const self of [false, true]) {
      const s = scene("nagi", "solara", "grakk", "pyra");
      const [zari, solara, far, ally] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
      place(zari, -4, 4.5);
      place(solara, 1, 4.5);
      place(far, -12, -8);
      place(ally, 5, 4.5);
      for (let i = 0; i < 2; i++) {
        s.press(0, "primary", solara.x, solara.z);
        s.run(0.8);
      }
      s.press(0, "secondary", solara.x, solara.z);
      s.run(1);
      expect(hasStatus(solara, "weaken")).toBe(true);
      const recipient = self ? solara : ally;
      recipient.hp -= 30;
      const before = recipient.hp;
      s.press(1, "secondary", recipient.x, recipient.z);
      s.run(0.8);
      expect(recipient.hp - before).toBeCloseTo(12 * 0.65);
    }
  });


  it("Unravel reduces both halves of Trill's Aria, including the jump back to himself", () => {
    const s = scene("nagi", "trill");
    const [nagi, fiddler] = s.c as [ChampionUnit, ChampionUnit];
    place(nagi, -4, 4.5);
    place(fiddler, 1, 4.5);
    for (let i = 0; i < 2; i++) {
      s.press(0, "primary", fiddler.x, fiddler.z);
      s.run(0.8);
    }
    s.press(0, "secondary", fiddler.x, fiddler.z);
    s.run(1);
    expect(hasStatus(fiddler, "weaken")).toBe(true);
    const before = fiddler.hp;
    s.press(1, "secondary", nagi.x, nagi.z);
    s.run(1);
    expect(nagi.maxHp - nagi.hp).toBeCloseTo(14 * 0.65);
    expect(fiddler.hp - before).toBeCloseTo(12 * 0.65);
  });
});

// Efua's Spirit sits on a champion without being inside it (spirit.ts): it follows its host by position, so what takes
// the host off the field leaves the Spirit behind, hanging.
describe("Efua's Spirit on a host another kit takes hold of", () => {
  /** Efua (slot 0) sends her Spirit to (x, z); it has settled when this returns. */
  const sendSpirit = (s: Scene, x: number, z: number) => {
    const efua = s.c[0]!;
    efua.energy = rules.energy.max;
    s.press(0, "companion", x, z);
    s.run(1.2);
    return companionOf(s.state, efua)!;
  };

  it("an enemy host swallowed by its own Chanchu's Tongue: the Spirit hangs where the host stood, and can sit again", () => {
    const s = scene("efua", "gulp", "pyra", "grakk");
    const [efua, chanchu, ally, host] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(efua, -6, 4.5);
    place(ally, -7, -4);
    place(host, 1, 4.5);
    place(chanchu, 4.5, 2.5);
    const spirit = sendSpirit(s, host.x, host.z);
    expect(spiritHost(s.state, spirit)).toBe(host);
    expect(hasStatus(host, "weaken")).toBe(true);
    const at = { x: spirit.x, z: spirit.z };
    s.press(1, "secondary", host.x, host.z);
    s.run(tongue.castTime! + 0.5);
    expect(host.inside).toBe(chanchu.id);
    // Not carried into the mouth with its host: on the field, hanging where it was, its clock running on.
    expect(spirit.dead).toBe(false);
    expect(spirit.inside).toBe(-1);
    expect(spirit.mode).toBe("hang");
    expect(Math.hypot(spirit.x - at.x, spirit.z - at.z)).toBeLessThan(0.5);
    // Whoever walks into it now is sat on: the Chanchu, with its ally still in its mouth.
    place(chanchu, spirit.x + 0.5, spirit.z);
    s.run(TICK_DT * 2);
    expect(spiritHost(s.state, spirit)).toBe(chanchu);
    expect(hasStatus(chanchu, "weaken")).toBe(true);
  });

  it("she is swallowed by her ally Chanchu with the Spirit on her: it hangs, and does not ride on in the mouth", () => {
    const s = scene("efua", "pyra", "gulp", "grakk");
    const [efua, , chanchu] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(s.c[1]!, 9, -6);
    place(s.c[3]!, 10, -6);
    place(efua, 1, 4.5);
    place(chanchu, -2.5, 4.5);
    const spirit = sendSpirit(s, efua.x, efua.z);
    expect(spiritHost(s.state, spirit)).toBe(efua);
    s.press(2, "secondary", efua.x, efua.z);
    s.run(tongue.castTime! + 0.5);
    expect(efua.inside).toBe(chanchu.id);
    expect(spirit.dead).toBe(false);
    expect(spirit.mode).toBe("hang");
    expect(spirit.inside).toBe(-1);
  });

  it("with Chanchu's Tadpole on the same ally: both ride; a shot from in front bursts on the bubble, one from behind meets the Spirit", () => {
    const s = scene("efua", "pyra", "gulp", "grakk");
    const [efua, pyra, chanchu] = s.c as [ChampionUnit, ChampionUnit, ChampionUnit, ChampionUnit];
    place(s.c[3]!, 10, -6);
    place(efua, -6, 4.5);
    // (Clear of the wood and the crates 3 m round him, whichever way he faces.)
    place(chanchu, 0, 2);
    place(pyra, 6, 4.5);
    // The Tadpole on Chanchu himself, then the Spirit on him too.
    chanchu.energy = rules.energy.max;
    s.press(2, "companion", chanchu.x, chanchu.z);
    s.run(0.65);
    const tadpole = companionOf(s.state, chanchu)!;
    expect(tadpole.inside).toBe(chanchu.id);
    const spirit = sendSpirit(s, chanchu.x, chanchu.z);
    expect(spiritHost(s.state, spirit)).toBe(chanchu);
    expect(tadpole.inside).toBe(chanchu.id);
    expect(tadpole.dead).toBe(false);
    expect(hasStatus(chanchu, "haste")).toBe(true);
    // From in front (the Spirit is on his back): the shot is the host's, and the bubble takes it.
    const front = { x: chanchu.x + (chanchu.x - spirit.x) * 5, z: chanchu.z + (chanchu.z - spirit.z) * 5 };
    place(pyra, front.x, front.z);
    const hp = tadpole.hp;
    s.press(1, "primary", chanchu.x, chanchu.z);
    s.run(0.7);
    expect(tadpole.hp).toBeLessThan(hp);
    expect(chanchu.hp).toBe(chanchu.maxHp);
    expect(spirit.hp).toBe(spirit.maxHp);
    // From behind: the Spirit is what the shot meets first.
    place(pyra, chanchu.x - (chanchu.x - spirit.x) * 5, chanchu.z - (chanchu.z - spirit.z) * 5);
    const left = tadpole.hp;
    s.press(1, "primary", spirit.x, spirit.z);
    s.run(0.7);
    expect(spirit.hp).toBeLessThan(spirit.maxHp);
    expect(tadpole.hp).toBe(left);
    expect(chanchu.hp).toBe(chanchu.maxHp);
  });
});
