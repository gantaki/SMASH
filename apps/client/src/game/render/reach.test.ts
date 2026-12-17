import { describe, expect, it } from "vitest";
import { getChampion, playableChampions, type Ability } from "@smash/content";
import { previewKey, reachOf, spitReach } from "./reach.ts";

const versions = (a: Ability): Ability[] => (a.ex ? [a, a.ex] : [a]);
const ability = (champ: string, id: string): Ability => {
  const c = getChampion(champ);
  const a = Object.values(c.abilities).flatMap((b) => (b ? versions(b) : [])).find((x) => x.id === id);
  if (!a) throw new Error(id);
  return a;
};

describe("what a button covers on the floor (reach.ts)", () => {
  it("draws a shot's range, a ground area at the edge of its reach, an area round the caster", () => {
    expect(reachOf(ability("pyra", "pyra.fireBolt"), getChampion("pyra"))).toEqual({ reach: 11 });
    expect(reachOf(ability("pyra", "pyra.meteor"), getChampion("pyra"))).toEqual({ reach: 13, area: { radius: 4, at: "edge" } });
    expect(reachOf(ability("pyra", "pyra.flameShield"), getChampion("pyra"))).toEqual({ area: { radius: 3.4, at: "self" } });
    expect(reachOf(ability("cairn", "cairn.ram"), getChampion("cairn"))).toEqual({ reach: 8 });
    // A buff the cursor puts on a friend reaches as far as it can pick one.
    expect(reachOf(ability("trill", "trill.allegro"), getChampion("trill"))).toEqual({ reach: 8 });
  });

  it("draws what a leap strikes where it comes down, a blink where it arrives, and a wall leap's extra reach", () => {
    expect(reachOf(ability("grakk", "grakk.leap"), getChampion("grakk"))).toEqual({ reach: 8, area: { radius: 2.4, at: "edge" } });
    expect(reachOf(ability("pyra", "pyra.blink"), getChampion("pyra"))).toEqual({ reach: 8 });
    expect(reachOf(ability("pyra", "pyra.blink.ex"), getChampion("pyra"))).toEqual({ reach: 8, area: { radius: 2.5, at: "edge" } });
    // Wallrunner's leaps are always off a wall: 6 m and its 3 m more.
    expect(reachOf(ability("latch", "latch.pounce.ex"), getChampion("latch"))?.reach).toBe(9);
    expect(reachOf(ability("latch", "latch.pounce"), getChampion("latch"))?.reach).toBe(6);
  });

  it("distinguishes departures, arrivals, wider charges and line widths", () => {
    const reach = (id: string, slot: "primary" | "secondary" | "q" | "e" | "mobility" | "ultimate", ex = false) => {
      const c = getChampion(id);
      const a = c.abilities[slot]!;
      return reachOf(ex ? a.ex! : a, c);
    };
    for (const ex of [false, true]) expect(reach("fold", "q", ex)).toEqual({ reach: 2, departure: 2.5, area: { radius: 2, at: "edge" } });
    expect(reach("hush", "mobility")).toEqual({ reach: 7, departure: 2.5, area: { radius: 2.5, at: "edge" } });
    expect(reach("trill", "mobility", true)?.departure).toBe(3);
    expect(reach("ferro", "mobility")?.area).toEqual({ at: "self", radius: 3 });
    expect(reach("ferro", "mobility", true)).toEqual({ reach: 8, departure: 3, area: { radius: 3, at: "edge" } });
    expect(reach("ferro", "q")?.area).toEqual({ at: "self", radius: 2.5 });
    expect(reach("borza", "mobility")?.area).toEqual({ at: "self", radius: 2.5 });
    expect(reach("borza", "e")?.area).toEqual({ at: "edge", radius: 1.2 });
    expect(reach("gochu", "secondary")?.area).toEqual({ at: "edge", radius: 2 });
    expect(reach("solara", "secondary")).toMatchObject({ area: { radius: 2.5 }, outer: 3.5 });
    expect(reach("cairn", "primary")).toMatchObject({ area: { radius: 1.8 }, outer: 2.8 });
    expect(reach("nagi", "secondary")).toEqual({ reach: 10 });
    expect(reach("nagi", "e")).toEqual({ reach: 9, area: { at: "edge", radius: 2 } });
    expect(reach("nagi", "ultimate")).toEqual({ reach: 10, area: { at: "edge", radius: 3.5 } });
  });

  it("draws a companion command's throw and what the thing covers where it lands", () => {
    expect(reachOf(ability("lune", "lune.moon"), getChampion("lune"))).toEqual({ reach: 10, area: { radius: 4, at: "edge" } });
    expect(reachOf(ability("pyra", "pyra.wisp"), getChampion("pyra"))).toEqual({ reach: 11, area: { radius: 6, at: "edge" } });
    // A gate's size is no area: only where the Crane can be sent.
    expect(reachOf(ability("fold", "fold.crane"), getChampion("fold"))).toEqual({ reach: 11 });
  });

  it("draws a full mouth's spit by what it holds", () => {
    const spit = getChampion("gulp").mouth!.spit;
    expect(spitReach(spit, "ally")).toEqual({ reach: spit.ally.distance });
    expect(spitReach(spit, "companion")).toEqual({ reach: spit.companion.range });
    expect(previewKey(spit.id, "ally")).toBe(`${spit.id}:ally`);
    expect(previewKey("pyra.blink")).toBe("pyra.blink");
  });

  it("finds something to show for nearly every button, and nothing past the arena", () => {
    let shown = 0;
    let all = 0;
    for (const c of playableChampions)
      for (const b of Object.values(c.abilities)) {
        if (!b) continue;
        for (const a of versions(b)) {
          all++;
          const r = reachOf(a, c);
          if (r) shown++;
          if (r?.reach) expect(r.reach, a.id).toBeLessThanOrEqual(20);
          if (r?.area) expect(r.area.radius, a.id).toBeLessThanOrEqual(8);
        }
      }
    // What has none: a stance, a veil, a hover, a buff on herself alone, a flight off the walls.
    expect(shown / all).toBeGreaterThan(0.85);
  });
});
