import { afterEach, describe, expect, it } from "vitest";
import { getChampion, playableChampions, rules } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, step, type PlayerInput, type SimEvent } from "@smash/sim";
import { applyKitPatch, kitChanges, kitChangesText, kitGroups } from "./kitTuning.ts";

const pyra = () => getChampion("pyra");
const boltDamage = () => {
  const a = pyra().abilities.primary;
  return a?.kind === "projectile" ? a.onHit.damage : Number.NaN;
};
const loadedBolt = boltDamage();
const field = (champion: string, group: string, label: string) => kitGroups(champion).find((g) => g.title.startsWith(group))?.fields.find((f) => f.label === label);

afterEach(() => applyKitPatch({}));

describe("kit table", () => {
  it("lists every button of every playable champion, with its numbers as loaded", () => {
    for (const c of playableChampions) {
      const titles = kitGroups(c.id).map((g) => g.title);
      expect(titles[0]).toBe("Stats");
      for (const key of ["LMB", "RMB", "Space", "Q", "E", "R", "X"]) expect(titles.some((t) => t.startsWith(`${key} · `)), `${c.id} ${key}`).toBe(true);
    }
    expect(field("pyra", "LMB", "onHit · damage")).toMatchObject({ path: "abilities.primary.onHit.damage", base: loadedBolt });
    expect(field("pyra", "RMB", "onHit · status · burn · duration")?.base).toBe(3);
    expect(field("pyra", "Stats", "hp")?.base).toBe(170);
  });

  it("leaves out looks and sounds", () => {
    const paths = kitGroups("pyra").flatMap((g) => g.fields.map((f) => f.path));
    expect(paths.some((p) => /\.(visual|vfx|sfx)\./.test(p) || p.startsWith("bot."))).toBe(false);
  });

  it("shows an EX's own numbers only", () => {
    const ex = kitGroups("pyra").find((g) => g.title.startsWith("Space EX"))!;
    expect(ex.fields.map((f) => f.path)).toContain("abilities.mobility.ex.arrival.onHit.damage");
    expect(ex.fields.map((f) => f.path)).not.toContain("abilities.mobility.ex.cooldown");
  });

  it("links a number one button shares with another to that one's path", () => {
    const shared = kitGroups("quill").flatMap((g) => g.fields).filter((f) => f.sharedWith);
    expect(shared.length).toBeGreaterThan(0);
    for (const f of shared) expect(f.path.startsWith("abilities.primary.")).toBe(true);
  });
});

describe("kit patch", () => {
  it("writes into the content the sim reads, and puts it back", () => {
    applyKitPatch({ pyra: { "abilities.primary.onHit.damage": 13, "stats.hp": 200 } });
    expect(boltDamage()).toBe(13);
    expect(pyra().stats.hp).toBe(200);
    applyKitPatch({});
    expect(boltDamage()).toBe(loadedBolt);
    expect(pyra().stats.hp).toBe(170);
  });

  it("each patch starts from the loaded kit: a number left out goes back", () => {
    applyKitPatch({ pyra: { "abilities.q.cooldown": 5 } });
    applyKitPatch({ pyra: { "abilities.e.cooldown": 6 } });
    expect(pyra().abilities.q!.cooldown).toBe(9.5);
    expect(pyra().abilities.e!.cooldown).toBe(6);
  });

  it("carries a base number over to the EX that inherits it, not to one it changes", () => {
    applyKitPatch({ pyra: { "abilities.mobility.cooldown": 5 } });
    expect(pyra().abilities.mobility!.ex!.cooldown).toBe(5);
    applyKitPatch({ pyra: { "abilities.mobility.cooldown": 5, "abilities.mobility.ex.cooldown": 9 } });
    expect(pyra().abilities.mobility!.ex!.cooldown).toBe(9);
  });

  it("ignores paths that are not numbers of the kit", () => {
    applyKitPatch({ pyra: { "abilities.primary.color": 3, "nope.nothing": 1 }, nobody: { "stats.hp": 1 } });
    expect(pyra().abilities.primary!.color).toBe("#ff7a2b");
  });

  it("copies only what differs from the loaded value, as from → to", () => {
    // The cooldown as loaded counts as no change.
    const patch = { pyra: { "abilities.primary.onHit.damage": 13, "abilities.primary.cooldown": pyra().abilities.primary!.cooldown } };
    expect(kitChanges(patch)).toEqual({ pyra: { "abilities.primary.onHit.damage": 13 } });
    expect(kitChangesText(patch)).toEqual({ pyra: { "abilities.primary.onHit.damage": `${loadedBolt} → 13` } });
  });
});

/** Pyra shoots one Fire Bolt at the range's dummy: the damage it takes. */
function boltOnDummy(): number {
  const state = createMatch({ seed: 3, mode: "training", players: [{ champion: "pyra", controller: "human" }, { champion: "dummy", controller: "dummy" }] });
  const inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  const run = (seconds: number) => {
    const out: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
      out.push(...step(state, inputs));
      inputs[0].press = [];
    }
    return out;
  };
  run(rules.countdown + TICK_DT);
  const [me, dummy] = [championOfTeam(state, 0), championOfTeam(state, 1)];
  me.x = dummy.x;
  me.z = dummy.z + 5;
  inputs[0] = { ...emptyInput(), press: ["primary"], aim: { x: dummy.x, z: dummy.z } };
  return run(1.5)
    .filter((e): e is Extract<SimEvent, { t: "damage" }> => e.t === "damage" && e.target === dummy.id)
    .reduce((sum, e) => sum + e.amount + e.absorbed, 0);
}

describe("kit patch in a match", () => {
  it("the sim deals the patched damage", () => {
    const loaded = boltOnDummy();
    expect(loaded).toBeGreaterThan(0);
    applyKitPatch({ pyra: { "abilities.primary.onHit.damage": loadedBolt * 3 } });
    expect(boltOnDummy()).toBeCloseTo(loaded * 3, 5);
  });
});
