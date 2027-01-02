// The shove rule (docs/MECHANICS.md "Knockback and the slam"): whatever can shove an enemy champion shoves the orb and the crates too. Every
// ability (and EX version) whose data holds a knockback is cast at the orb, then at a crate, and has to move it. And the
// orb is an enemy to both sides: every ability that holds damage or a burn is cast at it and has to hurt it.
import { describe, expect, it } from "vitest";
import { ABILITY_SLOTS, getChampion, playableChampions, rules, type Ability, type AbilitySlot, type Champion } from "@smash/content";
import { TICK_DT, buildObstacles, championOfTeam, companionOf, createMatch, createRng, emptyInput, step, type MatchState, type PlayerInput, type SimEvent } from "./index.ts";
import { launchCompanion } from "./companions.ts";

/** Abilities that hold a knockback but cannot be aimed at the orb or a crate, and why. */
const EXEMPT: Record<string, string> = {
  // The command only sends it out as cover; it shoves when Tumble launches it (tested on its own below).
  "quill.hoglet": "shoves when launched",
  // It throws only those it swallowed, and what a mouth holds is champions: the orb is left out, a crate goes in by the Tongue.
  "gulp.bigGulp": "throws whoever it swallowed",
  // The command only stands it up; it shoves when a Note rings it (tested on its own below).
  "trill.fork": "shoves when rung",
  // Its own catch is a drag; the shove is the Anchor's, when the line rips it out (haul.test.ts, "Harpoon, rule 2").
  "haul.harpoon": "shoves with the Anchor it rips out",
  // The yank only grabs the enemy champion the Spirit sits on (not the orb or a crate).
  "efua.spirit": "yanks the enemy champion it sits on",
};

/** Abilities that shove a champion and do something else to the orb, and what. */
const ORB_EXEMPT: Record<string, string> = {
  // It takes the orb into the mouth instead of dragging it (gulp.test.ts, "swallows the orb").
  "gulp.tongue": "swallows it",
};

/** Whether `a` (not its EX version) can shove: a knockback anywhere in its data, or a charge that carries. A command shoves when its companion's does. */
function shoves(a: Ability, c: Champion): boolean {
  if (a.kind === "dash") return true;
  if (a.kind === "companionCommand") return !!c.companion && hasKnockback(c.companion.command);
  return hasKnockback(a);
}

function hasKnockback(a: unknown): boolean {
  const walk = (o: unknown): boolean => {
    if (typeof o !== "object" || o === null) return false;
    for (const [k, v] of Object.entries(o)) {
      if (k === "ex" || k === "visual") continue;
      if (k === "knockback" && v) return true;
      if (walk(v)) return true;
    }
    return false;
  };
  return walk(a);
}

const CASTER = { x: 0, z: 6 };
/** Where the orb or the crate stands: in front of the caster, along its aim, near enough for a blast around it. */
const TARGET = { x: 0, z: 4 };
/** Where it is aimed: a step past it, so that a blast centred on the aim has a way to throw it (out of its middle). */
const AIM = { x: 0, z: 3 };

type Thing = "orb" | "crate";

/** Casts `slot` (its EX with `ex`) at the orb or a crate: whether it moved. `before` sets something up once the field is laid. */
function moves(champion: string, slot: AbilitySlot | null, ex: boolean, thing: Thing, before?: (state: MatchState) => void): boolean {
  const { state, events } = castAt(champion, slot, ex, thing, before);
  if (thing === "orb") return events.some((e) => e.t === "orbShove");
  const crate = state.obstacles[0]!;
  return Math.hypot(crate.x - crate.homeX, crate.z - crate.homeZ) > 0.2;
}

/** Casts `slot` (its EX with `ex`) at the orb or a crate standing at `target`, aimed at `aim`; the match after 5 s and what happened in it. */
function castAt(champion: string, slot: AbilitySlot | null, ex: boolean, thing: Thing, before?: (state: MatchState) => void, target = TARGET, aim = AIM): { state: MatchState; events: SimEvent[] } {
  const state = createMatch({ testGround: true, seed: 5, mode: "training", players: [{ champion, controller: "human" }, { champion: "dummy", controller: "dummy" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const events: SimEvent[] = [];
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      events.push(...step(state, inputs));
      inputs[0].press = [];
      inputs[0].ex = [];
    }
  };
  run(rules.countdown + TICK_DT);
  const me = championOfTeam(state, 0);
  const dummy = championOfTeam(state, 1);
  // Out of the way: the dummy far off to the side, companions parked, the floor bare.
  dummy.x = 14;
  dummy.z = -14;
  me.x = CASTER.x;
  me.z = CASTER.z;
  for (const u of state.units) {
    if (u.kind !== "companion") continue;
    // The command's own companion stands at hand, beside the caster; every other one is parked.
    if (slot === "companion" && u.owner === me.id) {
      u.x = CASTER.x + 1.5;
      u.z = CASTER.z;
    } else {
      u.dead = true;
      u.respawn = 1e9;
    }
  }
  me.face = Math.PI;
  me.energy = rules.energy.max;
  state.obstacles = thing === "crate" ? buildObstacles([{ kind: "crate", x: target.x, z: target.z, radius: 0.75, hp: 1e6 }], () => state.nextId++) : [];
  const orb = state.orb;
  orb.alive = thing === "orb";
  orb.x = thing === "orb" ? target.x : 30;
  orb.z = target.z;
  orb.vx = orb.vz = 0;
  orb.hp = orb.maxHp = 1e6;
  orb.nextAt = 1e9;
  // A swap and a recall both need a pin on the ground.
  if (me.sewing && (slot === "mobility" || slot === "secondary")) {
    me.sewing.pins.push({ ...aim, id: state.nextId++, left: 4 });
  }
  before?.(state);
  events.length = 0;
  // A shot drawn by holding its key (ShotCharge) is held to its full draw: only that one shoves.
  const drawn = slot && !ex && (() => {
    const a = getChampion(champion).abilities[slot];
    return a?.kind === "projectile" && !!a.charge;
  })();
  if (slot) inputs[0] = { ...emptyInput(), press: [slot], ex: ex ? [slot] : [], held: drawn ? [slot] : [], aim: { ...aim }, holdPrimary: slot === "primary" };
  // Long enough for a mine to be thrown, lie armed and go off at the end of its fuse, and for a crate the Tongue
  // swallowed to be spat out at the end of its time in the mouth.
  run(5);
  return { state, events };
}

describe("whatever shoves a champion shoves the orb and the crates", () => {
  for (const c of playableChampions) {
    for (const slot of ABILITY_SLOTS) {
      const base = c.abilities[slot];
      if (!base) continue;
      for (const [a, ex] of [[base, false], ...(base.ex ? [[base.ex, true] as const] : [])] as const) {
        if (!shoves(a, c) || a.id in EXEMPT) continue;
        if (!(a.id in ORB_EXEMPT)) it(`${a.id}: the orb`, () => expect(moves(c.id, slot, ex, "orb")).toBe(true));
        it(`${a.id}: a crate`, () => expect(moves(c.id, slot, ex, "crate")).toBe(true));
      }
    }
  }
});

/** Abilities whose data holds damage that cannot be aimed at the orb, and why. */
const HURT_EXEMPT: Record<string, string> = {
  // It is tied to an enemy champion, and what hurts is leaving it.
  "wick.effigy": "hurts the champion who leaves it",
  // A counter or a shield answers a blow (or a shot), and the orb never strikes.
  "wick.waxSeal": "answers a blow",
  "quill.bristle": "answers a blow",
  "quill.bristle.ex": "answers a blow",
  // The ambush springs on an enemy who walks into the steam; the orb does not walk.
  "gochu.brothSteam.ex": "springs on one who walks in",
  // A companion that attacks on its own picks an enemy champion: the sentry's sparks, the hound's pounce.
  "pyra.wisp": "picks a champion",
  "borza.hound": "picks a champion",
  // A trap springs on an enemy who walks onto it; the orb does not walk.
  "borza.snare": "springs on one who walks onto it",
  // It swallows champions only (see EXEMPT).
  "gulp.bigGulp": "throws whoever it swallowed",
  // What they deal is their owner's shots, repeated: `damage` is the share (her shots hit the orb on their own).
  "feint.double": "repeats her shots",
  "feint.hallOfMirrors": "repeats her shots",
  // They hurt when launched or rung, as they shove (above, and below).
  "quill.hoglet": "hurts when launched",
  "trill.fork": "hurts when rung",
  // Standing, it hurts nobody: its brine spills when it breaks, and its toss is Pinch Toss's.
  "gochu.kimchiJar": "hurts when broken",
  // It hunts an enemy champion and bites nobody else.
  "varga.bat": "picks a champion",
  // It walks an enemy champion and hurts nobody: the damage in its data is the bite of her bat.
  "varga.possession.ex": "walks a champion, without a blow",
  // Only yanks an enemy champion it sits on (not the orb).
  "efua.spirit": "yanks the enemy champion it sits on",
};

/** Whether `a` (not its EX version) hurts: damage or a damage-over-time status anywhere in its data; a command, its companion's. */
function hurtsChampion(a: Ability, c: Champion): boolean {
  const walk = (o: unknown): boolean => {
    if (typeof o !== "object" || o === null) return false;
    for (const [k, v] of Object.entries(o)) {
      if (k === "ex" || k === "visual") continue;
      if (k === "damage" && typeof v === "number" && v > 0) return true;
      if (k === "id" && v === "burn") return true;
      if (walk(v)) return true;
    }
    return false;
  };
  return walk(a) || (a.kind === "companionCommand" && walk(c.companion));
}

/** Where the orb stands and the cast is aimed: a step past it (a blast, a shot), on it (a wall laid across the aim), or a step short of it (a crease it lies beyond). */
const LAYOUTS = [
  { target: TARGET, aim: AIM },
  { target: TARGET, aim: TARGET },
  { target: { x: 0, z: 2 }, aim: { x: 0, z: 3.5 } },
  { target: { x: 0, z: 4.5 }, aim: { x: 0, z: 3.5 } },
];

describe("whatever hurts a champion hurts the orb", () => {
  for (const c of playableChampions) {
    for (const slot of ABILITY_SLOTS) {
      const base = c.abilities[slot];
      if (!base) continue;
      for (const [a, ex] of [[base, false], ...(base.ex ? [[base.ex, true] as const] : [])] as const) {
        if (!hurtsChampion(a, c) || a.id in HURT_EXEMPT) continue;
        it(a.id, () => {
          const hurt = LAYOUTS.some(({ target, aim }) => {
            const { state } = castAt(c.id, slot, ex, "orb", undefined, target, aim);
            return state.orb.hp < state.orb.maxHp;
          });
          expect(hurt).toBe(true);
        });
      }
    }
  }
});

describe("the Hoglet launched by Tumble", () => {
  // Curled up as cover at Hystrix's feet, then sent off by his roll straight at the orb or the crate.
  const launched = (state: MatchState) => {
    const quill = championOfTeam(state, 0);
    const hoglet = companionOf(state, quill)!;
    // As if it had run there: curled up a step in front of him, between him and the target.
    Object.assign(hoglet, { dead: false, respawn: 0, mode: "cover", modeTime: 5, x: CASTER.x, z: CASTER.z - 1.3 });
    expect(launchCompanion({ state, events: [], rng: createRng(1), dt: TICK_DT }, quill, 0, -1)).toBe(true);
  };
  it("shoves the orb", () => expect(moves("quill", null, false, "orb", launched)).toBe(true));
  it("shoves a crate", () => expect(moves("quill", null, false, "crate", launched)).toBe(true));
});

describe("the Fork rung by a Note", () => {
  // Standing between Trill and the target, the target inside its pulse; he stands further back than the other
  // casters, so that her note is past the stretch in which it ignores her own companion when it reaches the Fork.
  const standing = (state: MatchState) => {
    const trill = championOfTeam(state, 0);
    const fork = companionOf(state, trill)!;
    trill.z = CASTER.z + 3;
    Object.assign(fork, { dead: false, respawn: 0, mode: "stand", modeTime: 5, ringLock: 0, x: TARGET.x, z: TARGET.z + 2.5, tx: TARGET.x, tz: TARGET.z + 2.5 });
  };
  it("shoves the orb", () => expect(moves("trill", "primary", false, "orb", standing)).toBe(true));
  it("shoves a crate", () => expect(moves("trill", "primary", false, "crate", standing)).toBe(true));
  // Without the Fork the same note moves neither: the shove is the pulse's.
  it("a note alone shoves nothing", () => expect(moves("trill", "primary", false, "orb")).toBe(false));
});

describe("a charge that shoves the orb on its way", () => {
  it("still catches the enemy behind it: the orb is no catch", () => {
    const state = createMatch({ testGround: true, seed: 5, mode: "duel", players: [{ champion: "cairn", controller: "human" }, { champion: "pyra", controller: "human" }] });
    const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
    const events: SimEvent[] = [];
    const run = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
        events.push(...step(state, inputs));
        inputs[0].press = [];
      }
    };
    run(rules.countdown + TICK_DT);
    const me = championOfTeam(state, 0);
    const foe = championOfTeam(state, 1);
    state.obstacles = [];
    for (const u of state.units) if (u.kind === "companion") Object.assign(u, { dead: true, respawn: 1e9 });
    Object.assign(me, { x: 0, z: 6, face: Math.PI });
    // The orb a little to the side of the charge's line, so the charge grazes it and runs on; the enemy straight ahead.
    Object.assign(state.orb, { alive: true, x: 0.9, z: 4, vx: 0, vz: 0, hp: 1e6, maxHp: 1e6, nextAt: 1e9 });
    Object.assign(foe, { x: 0, z: 1.5 });
    events.length = 0;
    inputs[0] = { ...emptyInput(), press: ["mobility"], aim: { x: 0, z: -6 }, held: ["mobility"] };
    run(2);
    expect(events.some((e) => e.t === "orbShove")).toBe(true);
    expect(events.filter((e) => e.t === "dashHit")).toHaveLength(1);
  });
});
