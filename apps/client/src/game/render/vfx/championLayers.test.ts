import { abilityById, getChampion, playableChampions, rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, companionOf, createMatch, emptyInput, setStatus, step } from "@smash/sim";
import { describe, expect, it } from "vitest";
import { Particles } from "../Particles.ts";
import { borzaFx } from "./borza/index.ts";
import { efuaFx } from "./efua/index.ts";
import { Standard, isStandard } from "./grakk/Standard.ts";
import { charmFx } from "./Charms.ts";
import { flourish } from "./Flourish.ts";
import { jump } from "./trill/Chord.ts";
import { Seal } from "./wick/Seal.ts";
import { Engine } from "./wick/engine.ts";
import { Kit } from "./kit.ts";
import type { FxCtx } from "./kits.ts";
import type { Layer } from "./layer.ts";
import { Ebb } from "./lune/Ebb.ts";
import { Moonshard } from "./lune/Moonshard.ts";
import { Moonbeam } from "./lune/Moonbeam.ts";
import { nagiFx } from "./nagi/index.ts";

function range(champion: string) {
  const state = createMatch({
    mode: "duel", seed: 5, testGround: true,
    players: [{ champion, controller: "human" }, { champion: "pyra", controller: "human" }],
  });
  const inputs = [emptyInput(), emptyInput()];
  for (let i = 0; i < (rules.countdown + 0.1) / TICK_DT; i++) step(state, inputs);
  const u = championOfTeam(state, 0);
  u.x = -5;
  u.z = 4;
  const kit = new Kit(new Particles());
  const hidden = new Set<number>();
  const c: FxCtx = {
    state, kit, hidden, pos: (v) => v, seen: (id) => !hidden.has(id), viewerTeam: 0, time: 0,
    palette: () => ({ col: [[1, 1, 1], [0, 0, 0]], hex: "#ffffff" }), spine: () => false, fist: () => false,
  };
  function press(slot: AbilitySlot, ex = false) {
    u.energy = 100;
    inputs[0]!.aim = { x: 4, z: 4 };
    inputs[0]!.press = [slot];
    inputs[0]!.ex = ex ? [slot] : [];
    step(state, inputs);
    inputs[0] = emptyInput();
    for (let i = 0; i < 90 && u.cast; i++) step(state, inputs);
  }
  return { c, kit, u, hidden, press };
}

describe("champion releases", () => {
  it("covers every playable hero with a single fading surface and one program", () => {
    const { kit } = range("wick");
    const programs = new Set<string>();
    for (const { id } of playableChampions) {
      flourish(kit, id, 1, .1, 2, 1.4, .3, .35, true);
      expect(kit.group.children).toHaveLength(1);
      const m = kit.group.children[0] as Layer;
      programs.add(m.material.fragmentShader);
      expect(m.material.uniforms.uMotif!.value).toBeTypeOf("number");
      kit.update(.36, .36);
      expect(kit.group.children).toHaveLength(0);
    }
    expect(programs.size).toBe(1);
    kit.particles.dispose();
  });

  it.each([
    ["wick", "e", "wick.jinx", 0],
    ["latch", "secondary", "latch.dragline", 1],
  ] as const)("keeps %s %s centred and drops the wake on a lost snapshot", (id, slot, abilityId, shape) => {
    const { c, kit, press, hidden, u } = range(id);
    const fx = charmFx(kit);
    const a = abilityById(abilityId)!;
    hidden.add(u.id);
    fx.cast!(u.id, u.x, u.z, 1, 0, a, .5, c, TICK_DT);
    expect(kit.group.children).toHaveLength(0);
    hidden.clear();
    fx.cast!(u.id, u.x, u.z, 1, 0, a, .5, c, TICK_DT);
    fx.frame!(c, TICK_DT);
    expect(kit.group.children).toHaveLength(1);
    press(slot);
    const p = c.state.projectiles[0]!;
    expect(p.abilityId).toBe(abilityId);
    expect(fx.head!(p, c.state)).toBe(true);
    expect(fx.projectile!(p, 2, 3, 1, 0, c, TICK_DT)).toBe(true);
    fx.frame!(c, TICK_DT);
    expect(kit.group.children).toHaveLength(1);
    const m = kit.group.children[0] as Layer;
    expect(m.position.x + m.scale.x * 1.4).toBeCloseTo(2);
    expect(m.position.z).toBe(3);
    expect(m.material.uniforms.uShape!.value).toBe(shape);
    fx.frame!(c, 0);
    expect(kit.group.children).toHaveLength(0);
    fx.event!({ t: "projectileEnd", abilityId, reason: "swallowed", id: p.id, x: 2, z: 3, team: 0, heavy: false }, c);
    expect(kit.group.children).toHaveLength(0);
    kit.particles.dispose();
  });

  it("uses the live block angle, turns with Tenebra and drops the seal in fog", () => {
    const { c, kit, press, hidden, u } = range("wick");
    const engine = new Engine(kit);
    const seal = new Seal(engine);
    const size = kit.group.children.length;
    press("q");
    u.face = 1.6;
    seal.frame(c);
    expect(kit.group.children).toHaveLength(size + 1);
    const m = kit.group.children.at(-1) as Layer;
    expect(m.rotation.y).toBe(1.6);
    expect(m.material.uniforms.uHalf!.value).toBeCloseTo(Math.PI / 3);
    hidden.add(u.id);
    seal.frame(c);
    expect(m.parent).toBeNull();
    engine.clear();
    kit.particles.dispose();
  });

  it("does not draw a stave to a hidden target or leave one behind", () => {
    const { c, kit, hidden, u } = range("trill");
    const other = championOfTeam(c.state, 1);
    const event = { t: "shotJump", abilityId: "trill.aria", ally: true, from: other.id, to: u.id } as const;
    hidden.add(u.id);
    jump(event, c);
    expect(kit.group.children).toHaveLength(0);
    hidden.clear();
    jump(event, c);
    expect(kit.group.children).toHaveLength(1);
    kit.clear();
    expect(kit.group.children).toHaveLength(0);
    kit.particles.dispose();
  });
});

describe("champion shader lifetimes", () => {
  it.each([
    ["primary", false, "borza.bolt"],
    ["secondary", true, "borza.windlass.ex"],
  ] as const)("draws one head for Borza's %s and releases it even without projectileEnd", (slot, ex, id) => {
    const { c, kit, press } = range("borza");
    const fx = borzaFx(kit);
    const size = kit.group.children.length;
    press(slot, ex);
    const p = c.state.projectiles[0]!;
    expect(p.abilityId).toBe(id);
    const fly = () => {
      expect(fx.projectile!(p, p.x, p.z, 1, 0, c, TICK_DT)).toBe(true);
      fx.frame!(c, TICK_DT);
    };
    fly();
    const head = kit.group.children.at(-1) as Layer;
    let disposed = false;
    head.material.addEventListener("dispose", () => { disposed = true; });
    fly();
    expect(kit.group.children.length).toBe(size + 1);
    expect(kit.group.children.at(-1)).toBe(head);
    fx.frame!(c, 0);
    expect(head.parent).toBeNull();
    expect(disposed).toBe(true);
  });

  it("drops the draw as soon as the caster is hidden and leaves expired traps silent", () => {
    const { c, kit, u, hidden, press } = range("borza");
    const fx = borzaFx(kit);
    const cast = () => {
      fx.cast!(u.id, u.x, u.z, 1, 0, abilityById("borza.windlass")!, 0.9, c, TICK_DT);
      fx.frame!(c, TICK_DT);
    };
    cast();
    expect(kit.group.children).toHaveLength(1);
    hidden.add(u.id);
    cast();
    expect(kit.group.children).toHaveLength(0);
    press("e");
    const t = c.state.traps[0]!;
    fx.frame!(c, TICK_DT);
    expect(kit.group.children).toHaveLength(1);
    t.age = t.armTime;
    fx.frame!(c, TICK_DT);
    expect(kit.group.children).toHaveLength(0);
    const end = { t: "trapEnd", id: t.id, x: t.x, z: t.z, abilityId: t.abilityId } as const;
    fx.event!({ ...end, sprung: false }, c);
    expect(kit.group.children).toHaveLength(0);
    fx.event!({ ...end, sprung: true }, c);
    expect(kit.group.children).toHaveLength(1);
    kit.update(0.5, 0.5);
    expect(kit.group.children).toHaveLength(0);
  });

  it("draws caltrops at the sim radius and clears them on rewind", () => {
    const { c, kit, press } = range("borza");
    const fx = borzaFx(kit);
    press("mobility");
    fx.frame!(c, TICK_DT);
    const z = c.state.zones[0]!;
    const steel = kit.group.children.find((o) => (o as Layer).material.uniforms.uRadius) as Layer;
    expect(steel.material.uniforms.uRadius!.value).toBe(z.radius);
    expect(steel.position.x).toBe(z.x);
    fx.clear();
    expect(kit.group.children).toHaveLength(0);
  });

  it("draws both Moonbeam zones and releases the spotlights when they expire", () => {
    const { c, kit, press } = range("lune");
    const beam = new Moonbeam(kit);
    press("mobility");
    beam.frame(c, 0);
    expect(kit.group.children).toHaveLength(4);
    c.state.zones.length = 0;
    beam.frame(c, 0);
    expect(kit.group.children).toHaveLength(0);
  });

  it("shows all five stacks of light with a single layer and fades it with the target", () => {
    const { c, kit, u, hidden } = range("lune");
    const shard = new Moonshard(kit);
    const light = setStatus(u, "light", { time: 2, amount: 3 });
    shard.frame(c, 0);
    const stars = kit.group.children[0] as Layer;
    expect(stars.material.uniforms.uAge!.value).toBe(3);
    light.amount = 5;
    shard.frame(c, 0);
    expect(kit.group.children).toHaveLength(1);
    expect(stars.material.uniforms.uAge!.value).toBe(5);
    hidden.add(u.id);
    shard.frame(c, 0);
    expect(kit.group.children).toHaveLength(0);
  });

  it("pins the wake behind a turning wave and starts a fresh path after a portal", () => {
    const { c, kit, press } = range("lune");
    const ebb = new Ebb(kit);
    press("secondary", true);
    const shot = c.state.projectiles[0]!;
    expect(shot.abilityId).toBe("lune.ebb.ex");
    const fly = (d: number, x: number, z: number, dx: number, dz: number) => {
      shot.dist = d;
      ebb.projectile(shot, x, z, dx, dz, c, 0);
      ebb.frame(c, 0);
    };
    fly(2, 2, 0, 1, 0);
    const wake = kit.group.children[0] as Layer;
    const path = wake.material.uniforms.uPath!.value as Float32Array;
    const origin = path.slice(0, 4);
    fly(3, 2.8, 0.6, 0.8, 0.6);
    expect(path.slice(0, 4)).toEqual(origin);
    expect(path.at(-1)).toBeCloseTo(-0.8);
    fly(3.5, -9, 5, 0, 1);
    expect(path[0]).toBeCloseTo(-9);
    expect(path[1]).toBeCloseTo(5);
    ebb.clear();
    expect(kit.group.children).toHaveLength(0);
  });

  it("keeps the Standard's aura off other cover and releases it when the Standard leaves", () => {
    const { c, kit, u } = range("grakk");
    const flag = companionOf(c.state, u)!;
    expect(isStandard(flag)).toBe(true);
    expect(isStandard(companionOf(c.state, championOfTeam(c.state, 1)))).toBe(false);
    const standard = new Standard(kit);
    standard.hold(flag, 1, 2);
    standard.endFrame();
    expect(kit.group.children).toHaveLength(1);
    standard.endFrame();
    expect(kit.group.children).toHaveLength(0);
  });
});

describe("Zari's moving double stitch", () => {
  it("keeps only a short, reusable glint behind a flying needle", () => {
    const { c, kit, press } = range("nagi");
    const fx = nagiFx(kit);
    press("primary");
    const p = c.state.projectiles[0]!;
    p.dist = 4;
    function draw(time: number) {
      const ctx = { ...c, time };
      expect(fx.projectile!(p, p.x, p.z, 1, 0, ctx, TICK_DT)).toBe(true);
      fx.frame!(ctx, TICK_DT);
      return kit.group.getObjectByName("Zari trail") as Layer;
    }
    const trail = draw(.2);
    expect(trail.material.uniforms.uSize!.value.x).toBeLessThanOrEqual(.33);
    expect(kit.group.getObjectByName("Zari thread")).toBeUndefined();
    const start = trail.position.clone();
    expect(trail.material.uniforms.uTime!.value).toBe(.2);
    expect(draw(.3)).toBe(trail);
    expect(trail.position).toEqual(start);
    expect(trail.material.uniforms.uTime!.value).toBe(.3);
    fx.frame!(c, 0);
    expect(trail.visible).toBe(false);
    fx.clear();
    expect(trail.parent).toBeNull();
  });
});

describe("Efua's masks, mist and smoke", () => {
  /** How many of her parts are drawn this frame (each is one draw, whatever it holds). */
  const drawn = (kit: Kit) => kit.group.children.filter((m) => m.visible).length;

  it.each(["primary", "secondary"] as const)("leaves Efua's %s to her mask renderer alone", (slot) => {
    const { c, kit, press } = range("efua");
    const masks = efuaFx(kit), charms = charmFx(kit);
    press(slot);
    const p = c.state.projectiles[0]!;
    expect(charms.head!(p, c.state)).toBe(false);
    expect(charms.projectile!(p, p.x, p.z, 1, 0, c, TICK_DT)).toBe(false);
    expect(masks.projectile!(p, p.x, p.z, 1, 0, c, TICK_DT)).toBe(true);
    const end = { t: "projectileEnd", abilityId: p.abilityId, id: p.id, team: p.team, x: p.x, z: p.z, heavy: false } as const;
    expect(masks.claims!({ ...end, reason: "hit" }, c)).toBe(true);
    expect(masks.claims!({ ...end, reason: "swallowed" }, c)).toBe(false);
    masks.clear();
    kit.particles.dispose();
  });

  it("draws the Spirit and the Mask Circle while they are seen, with no more meshes than it started with", () => {
    const { c, kit, u, hidden, press } = range("efua");
    const fx = efuaFx(kit);
    const parts = kit.group.children.length;
    fx.frame!(c, TICK_DT);
    expect(drawn(kit)).toBe(0);
    press("e");
    fx.frame!(c, TICK_DT);
    expect(drawn(kit)).toBeGreaterThan(0);
    c.state.grounds.length = 0;
    fx.frame!(c, TICK_DT);
    expect(drawn(kit)).toBe(0);
    const pet = companionOf(c.state, u)!;
    pet.dead = false;
    pet.mode = "hang";
    pet.x = pet.tx = 1;
    pet.z = pet.tz = 4;
    fx.frame!(c, TICK_DT);
    expect(drawn(kit)).toBeGreaterThan(0);
    // Fog takes the Spirit and all that is on it, at once.
    hidden.add(pet.id);
    fx.frame!(c, TICK_DT);
    expect(drawn(kit)).toBe(0);
    expect(kit.group.children).toHaveLength(parts);
  });

  it("calls the Spirit back to her hand when it is dismissed, and drops everything on clear", () => {
    const { c, kit, u } = range("efua");
    const fx = efuaFx(kit);
    const pet = companionOf(c.state, u)!;
    pet.dead = false;
    pet.hp = 40;
    pet.mode = "hang";
    fx.frame!(c, TICK_DT);
    pet.dead = true;
    fx.frame!(c, TICK_DT);
    fx.frame!(c, TICK_DT);
    expect(drawn(kit)).toBeGreaterThan(0);
    for (let t = 0; t < 1; t += TICK_DT) fx.frame!(c, TICK_DT);
    expect(drawn(kit)).toBe(0);
    pet.dead = false;
    fx.frame!(c, TICK_DT);
    fx.clear();
    expect(drawn(kit)).toBe(0);
  });

  it("shows a wind-up on her for every button but the Cowrie, and none of it once the cast is gone", () => {
    const { c, kit, u } = range("efua");
    const fx = efuaFx(kit);
    for (const [slot, shows] of [["primary", false], ["secondary", true], ["mobility", true], ["q", true], ["e", true], ["ultimate", true]] as const) {
      const a = getChampion("efua").abilities[slot]!;
      fx.cast!(u.id, u.x, u.z, 1, 0, a, 0.5, c, TICK_DT);
      fx.frame!(c, TICK_DT);
      expect([slot, drawn(kit) > 0]).toEqual([slot, shows]);
      fx.frame!(c, TICK_DT);
      expect(drawn(kit)).toBe(0);
    }
  });
});
