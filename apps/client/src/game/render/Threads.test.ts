import { describe, expect, it } from "vitest";
import { championOfSlot, companionOf, createMatch } from "@smash/sim";
import { Mesh, type BufferGeometry, type ShaderMaterial } from "three";
import { FOE, G } from "./gfx.ts";
import { Silk } from "./vfx/nagi/silk.ts";
import { Threads } from "./Threads.ts";

describe("thread warnings", () => {
  it("keeps ground danger visible through fog without drawing a tether to a hidden unit", () => {
    const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [
      { champion: "nagi", controller: "human" }, { champion: "pyra", controller: "human" },
    ] });
    const u = championOfSlot(state, 0);
    const other = championOfSlot(state, 1);
    const view = new Threads(FOE);
    const visible = () => view.group.children.filter(m => m.visible && m instanceof Mesh) as Mesh[];
    const hidden = new Set([u.id]);
    u.sewing!.knot = { slot: "q", left: 1, limit: 8, target: other.id };
    u.sewing!.pins = [{ id: 90, left: 3, x: 1, z: 1 }, { id: 91, left: 3, x: 5, z: 1 }];
    u.sewing!.trip = { slot: "mobility", left: 1, from: 90, to: 91 };
    view.sync(state, u, hidden);
    expect(visible().some(m => m.geometry === G.line && m.position.y < 0.2)).toBe(true);
    const braids = () => visible().filter(m => m.name === "Zari thread");
    expect(braids()).toHaveLength(1);
    expect(braids()[0]!.position.y).toBeCloseTo(Silk.eye);
    expect(braids()[0]!.position.x).toBeCloseTo(3);
    expect(braids()[0]!.position.z).toBeCloseTo(1);
    view.sync(state, u, new Set());
    expect(braids()).toHaveLength(2);
    view.sync(state, u, new Set([other.id]));
    expect(braids()).toHaveLength(1);

    // All four cursor samples coincide. The warning still needs an area, even without a line.
    delete u.sewing!.trip;
    u.sewing!.pins = [];
    u.sewing!.pattern = { slot: "ultimate", left: 0.25, points: Array.from({ length: 4 }, () => ({ x: 2, z: 3 })) };
    view.sync(state, u, hidden);
    expect(visible().some(m => m.geometry === G.circle && m.scale.x > 0)).toBe(true);
    delete u.sewing!.pattern;
    view.sync(state, u, hidden);
    expect(visible()).toHaveLength(0);
  });

  it("threads the moving eye, the planted eye and the taller Shuttle in a single seam", () => {
    const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [
      { champion: "nagi", controller: "human" }, { champion: "pyra", controller: "human" },
    ] });
    const u = championOfSlot(state, 0);
    const shuttle = companionOf(state, u)!;
    Object.assign(shuttle, { x: 2, z: 3, dead: false, mode: "cover" });
    const pin = { id: 91, left: 4, x: 1, z: 1 };
    u.sewing!.pins = [pin];
    u.sewing!.seam = { slot: "e", left: 1, anchor: { x: -2, z: 1 }, bends: [pin.id, shuttle.id] };
    const view = new Threads(FOE);
    const heights = () => view.group.children.filter(m => m.visible && m.name === "Zari thread").map(m => {
      const rise = (m as Mesh<BufferGeometry, ShaderMaterial>).material.uniforms.uRise!.value;
      return [m.position.y - rise / 2, m.position.y + rise / 2];
    });
    view.sync(state, u, new Set());
    const rising = heights();
    expect(rising[0]![1]).toBeGreaterThan(Silk.eye);
    expect(rising[1]![0]).toBeCloseTo(rising[0]![1]!);
    pin.left -= .1;
    view.sync(state, u, new Set());
    const landed = heights();
    expect(landed[0]![1]).toBeCloseTo(Silk.eye);
    expect(landed[1]![0]).toBeCloseTo(Silk.eye);
    expect(landed[1]![1]).toBeCloseTo(1.96);
    expect(landed[2]![0]).toBeCloseTo(1.96);
    expect(view.group.children.some(o => o.visible && o.name === "Zari sparks")).toBe(true);
  });

  it("lifts the needle, carries it over the marked path and replants it on the return", () => {
    const state = createMatch({ testGround: true, seed: 4, mode: "duel", players: [
      { champion: "nagi", controller: "human" }, { champion: "pyra", controller: "human" },
    ] });
    const u = championOfSlot(state, 0);
    const view = new Threads(FOE);
    const f = { from: { x: -4, z: 2 }, to: { x: 4, z: 2 }, age: -0.25, temporary: false, returning: false, touched: [] };
    u.sewing!.recalls = [{ slot: "secondary", release: 0, ex: false, flights: [f], hits: {} }];
    function pose(age: number) {
      f.age = age;
      view.sync(state, u, new Set());
      const shaft = view.group.children.find(m => m.visible && m instanceof Mesh && m.name === "Zari needle")!;
      return shaft.position.clone();
    }
    const planted = pose(-0.25);
    expect(pose(-0.05).y).toBeGreaterThan(planted.y + 0.8);
    expect(pose(0.1).x).toBeCloseTo(0);
    expect(view.group.children.some(o => o.visible && o.name === "Zari thread")).toBe(false);
    expect(view.group.children.some(o => o.visible && o.name === "Zari trail")).toBe(true);
    [f.from, f.to] = [f.to, f.from];
    f.returning = true;
    expect(pose(-0.5).x).toBe(4);
    expect(pose(-0.35).y).toBeCloseTo(planted.y);
    expect(pose(-0.05).y).toBeGreaterThan(planted.y + 0.8);
    expect(pose(0.15).x).toBeCloseTo(-2);
    expect(pose(0.2).distanceTo(planted)).toBeLessThan(0.001);
    delete u.sewing!.recalls;
    u.sewing!.pins = [{ ...f.to, left: 4, id: 92 }];
    view.sync(state, u, new Set());
    const landed = view.group.children.find(o => o.visible && o.name === "Zari needle")!;
    expect(landed.position.distanceTo(planted)).toBeLessThan(.001);
  });
});
