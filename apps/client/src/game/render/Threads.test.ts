import { describe, expect, it } from "vitest";
import { championOfSlot, createMatch } from "@smash/sim";
import { Mesh } from "three";
import { FOE, G } from "./gfx.ts";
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
    u.sewing!.trip = { slot: "mobility", left: 1, from: { x: 1, z: 1 }, to: { x: 5, z: 1 } };
    view.sync(state, u, hidden);
    expect(visible().some(m => m.geometry === G.line && m.position.y < 0.2)).toBe(true);
    expect(visible().some(m => m.position.y >= 1)).toBe(false);

    // All four cursor samples coincide. The warning still needs an area, even without a line.
    delete u.sewing!.trip;
    u.sewing!.pattern = { slot: "ultimate", left: 0.25, points: Array.from({ length: 4 }, () => ({ x: 2, z: 3 })) };
    view.sync(state, u, hidden);
    expect(visible().some(m => m.geometry === G.circle && m.scale.x > 0)).toBe(true);
    delete u.sewing!.pattern;
    view.sync(state, u, hidden);
    expect(visible()).toHaveLength(0);
  });
});
