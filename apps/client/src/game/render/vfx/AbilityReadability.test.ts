import { describe, expect, it } from "vitest";
import { playableChampions, type ProjectileAbility } from "@smash/content";
import { championOfSlot, companionOf, createMatch } from "@smash/sim";
import { DurationArc, showDeployment } from "./DurationArc.ts";
import { ShotLights, shotLight } from "./ShotLights.ts";
import { ReleaseMark, WindUp } from "./WindUp.ts";

function light(a: ProjectileAbility) {
  return shotLight({ abilityId: a.id, radius: a.radius, visual: a.visual })!;
}

function duel(hero: string) {
  const state = createMatch({ seed: 7, mode: "duel", testGround: true, players: [
    { champion: hero, controller: "human" }, { champion: "pyra", controller: "human" },
  ] });
  state.phase = "fight";
  return state;
}

describe("Q, E, companion commands and EX", () => {
  it("gives E its own silhouette and distinguishes EX without widening a projectile", () => {
    for (const { abilities } of playableChampions) {
      const { primary, secondary, e } = abilities;
      for (const a of [primary, secondary, e]) {
        if (a?.kind !== "projectile") continue;
        const base = light(a);
        expect(base.width, a.id).toBeLessThanOrEqual(a.radius);
        if (a === e && primary?.kind === "projectile") expect(base.style).not.toBe(light(primary).style);
        if (a.ex?.kind !== "projectile") continue;
        const ex = light(a.ex);
        expect(ex.style, a.ex.id).not.toBe(base.style);
        expect(ex.width).toBeLessThanOrEqual(a.ex.radius);
      }
    }
  });

  it("clears EX accents on the next ordinary wind-up and respects reduced motion and veil opacity", () => {
    const hand = new WindUp();
    hand.show("q", "#eeeeff", 0.6, 0, true);
    const u = hand.material.uniforms;
    const q = u.focus!.value;
    expect(u.ex!.value).toBe(1);
    hand.show("e", "#eeeeff", 0.6, 0);
    expect(u.focus!.value).not.toBe(q);
    expect(u.ex!.value).toBe(0);
    const mark = new ReleaseMark();
    expect(mark.visible).toBe(false);
    mark.material.opacity = 0.25;
    mark.play("#eeeeff", true);
    mark.update(0.02, true);
    const first = mark.material.uniforms.k!.value;
    mark.update(0.12, true);
    expect(mark.material.uniforms.k!.value).toBe(first);
    expect(mark.material.uniforms.fade!.value).toBeLessThanOrEqual(0.25);
    mark.update(0.21, true);
    expect(mark.visible).toBe(false);
  });

  it("drains the stance symmetrically without changing its reach or other players' clocks", () => {
    const a = new DurationArc(2.2, 0.1, "red", Math.PI / 3);
    const b = new DurationArc(2.2, 0.1, "blue", Math.PI / 3);
    a.setTime(1, 2);
    b.setTime(3, 2);
    const total = b.geometry.index!.count;
    expect(a.geometry.drawRange).toEqual({ start: total / 4, count: total / 2 });
    expect(b.geometry.drawRange).toEqual({ start: 0, count: total });
    a.setTime(-0.1, 2);
    expect(a.geometry.drawRange.count).toBe(0);
    expect(a.scale.x).toBe(1);
  });

  it("keeps the wake off a held roll, a stopped pet and a deployed pet", () => {
    const state = duel("cairn");
    const c = companionOf(state, championOfSlot(state, 0))!;
    const batch = new ShotLights();
    c.mode = "roll";
    c.modeTime = 0;
    c.chargeHold = { held: 0.4, released: false };
    c.vx = 9;
    const draw = () => batch.wake(c, c.x, c.z, "#55ff66");
    draw();
    c.chargeHold = null;
    c.vx = 0;
    draw();
    c.mode = "cover";
    c.vx = 9;
    draw();
    expect(batch.mesh.visible).toBe(false);
    c.mode = "go";
    draw();
    expect(batch.mesh.geometry.instanceCount).toBe(1);
  });

  it("shows a deployed double's remaining time only to its team, and removes it in fog", () => {
    const state = duel("feint");
    const owner = championOfSlot(state, 0);
    const c = companionOf(state, owner)!;
    c.dead = false;
    c.mode = "double";
    c.modeTime = 2;
    const hidden = new Set<number>();
    expect(showDeployment(c, owner.team, hidden)).toBe(true);
    expect(showDeployment(c, owner.team === 0 ? 1 : 0, hidden)).toBe(false);
    hidden.add(c.id);
    expect(showDeployment(c, owner.team, hidden)).toBe(false);
  });

  it("hides the rider timer with its host, including when the pet itself is visible", () => {
    const state = duel("gulp");
    const owner = championOfSlot(state, 0);
    const c = companionOf(state, owner)!;
    c.dead = false;
    c.mode = "ride";
    c.inside = c.target = owner.id;
    expect(showDeployment(c, owner.team, new Set())).toBe(true);
    expect(showDeployment(c, owner.team, new Set([owner.id]))).toBe(false);
  });
});
