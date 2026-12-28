import { describe, expect, it } from "vitest";
import { getChampion, playableChampions, type ProjectileAbility } from "@smash/content";
import { championOfSlot, createMatch, emptyInput, step, TICK_DT } from "@smash/sim";
import { Particles } from "../Particles.ts";
import { ChampionView } from "../Units.ts";
import { ShotLights, shotLight } from "./ShotLights.ts";
import { WindUp, windUpRadius, windUpShare } from "./WindUp.ts";

function light(a: ProjectileAbility) {
  return shotLight({ abilityId: a.id, radius: a.radius, visual: a.visual })!;
}

describe("attack hierarchy", () => {
  it("covers every projectile on either attack button including EX, independently of the heavy art flag", () => {
    for (const hero of playableChampions) {
      for (const slot of ["primary", "secondary"] as const) {
        const a = hero.abilities[slot];
        for (const shot of [a, a?.ex]) {
          if (shot?.kind !== "projectile") continue;
          const style = light(shot);
          expect(style, shot.id).toBeDefined();
          expect(style.width).toBeGreaterThan(0);
          expect(style.width).toBeLessThanOrEqual(shot.radius);
        }
      }
      const { primary, secondary, ultimate } = hero.abilities;
      if (ultimate?.kind === "projectile") expect(light(ultimate)).toBeUndefined();
      if (primary?.kind !== "projectile" || secondary?.kind !== "projectile") continue;
      const quick = light(primary), heavy = light(secondary);
      expect(heavy.width, hero.name).toBeGreaterThan(quick.width);
      expect(heavy.gain, hero.name).toBeGreaterThan(quick.gain);
      expect(heavy.length, hero.name).toBeGreaterThan(quick.length);
    }
  });

  it("draws a complete fan in one batch and drops old lights before the next snapshot", () => {
    const state = createMatch({ seed: 3, mode: "duel", testGround: true, players: [
      { champion: "quill", controller: "human" }, { champion: "pyra", controller: "human" },
    ] });
    state.phase = "fight";
    const u = championOfSlot(state, 0);
    const target = championOfSlot(state, 1);
    const inputs = [{ ...emptyInput(), aim: { x: target.x, z: target.z } }, emptyInput()];
    inputs[0]!.press = ["primary"];
    step(state, inputs);
    inputs[0]!.press = [];
    for (let i = 0; i < 60 && u.cast; i++) step(state, inputs);
    const batch = new ShotLights();
    expect(batch.mesh.visible).toBe(false);
    for (const p of state.projectiles) batch.add(shotLight(p)!, p, p.x, p.z, p.vx / p.speed, p.vz / p.speed);
    expect(batch.mesh.geometry.instanceCount).toBe(5);
    expect(batch.mesh.visible).toBe(true);
    batch.reset();
    expect(batch.mesh.geometry.instanceCount).toBe(0);
    expect(batch.mesh.visible).toBe(false);
  });

  it("tracks a held crossbow and held heal beyond the minimum wind-up", () => {
    for (const id of ["borza", "solara"]) {
      const a = getChampion(id).abilities.secondary;
      const time = a?.kind === "projectile" ? a.charge!.time : a?.kind === "groundAoe" ? a.allies!.bloom!.time : 0;
      expect(time).toBeGreaterThan(0);
      const cast = { slot: "secondary", time: -0.1, total: 0.25, charge: { held: time / 2, released: false } } as const;
      expect(windUpShare(cast, a)).toBeCloseTo(0.5);
      expect(windUpShare({ ...cast, charge: { held: time * 2, released: true } }, a)).toBe(1);
    }
  });

  it("makes the secondary glint larger throughout, follows the rig and disappears on a cancelled cast", () => {
    for (const k of [0, 0.5, 1]) expect(windUpRadius("secondary", k)).toBeGreaterThan(windUpRadius("primary", k));
    const state = createMatch({ seed: 3, mode: "duel", testGround: true, players: [
      { champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" },
    ] });
    const u = championOfSlot(state, 0);
    const view = new ChampionView(u, false, new Particles());
    const lights: WindUp[] = [];
    view.root.traverse(o => { if (o instanceof WindUp) lights.push(o); });
    expect(lights).toHaveLength(1);
    const glow = lights[0]!;
    u.cast = { slot: "secondary", time: 0.35, total: 0.7 };
    view.update(u, u, 0, TICK_DT);
    expect(glow.visible).toBe(true);
    expect(glow.material.uniforms.k!.value).toBeCloseTo(0.5);
    expect(glow.material.uniforms.heavy!.value).toBe(1);
    u.cast = null;
    view.update(u, u, TICK_DT, TICK_DT);
    expect(glow.visible).toBe(false);
    view.dispose();
  });
});
