import { playableChampions } from "@smash/content";
import { championOfSlot, createMatch, emptyInput, step, type SimEvent } from "@smash/sim";
import { describe, expect, it } from "vitest";
import { cameraWeight, directContact, HitSequence, ImpactMotion, strongestContacts, strongestKick } from "./impactMotion.ts";

const hit: Extract<SimEvent, { t: "damage" }> = {
  t: "damage", source: 1, target: 2, targetKind: "champion", dot: false, amount: 20, absorbed: 0,
  reduced: 0, fromX: 0, fromZ: 0, x: 1, z: 0,
};

describe("combat reactions", () => {
  it("uses direct damage, shield and mitigation without flinching for a burn", () => {
    expect(directContact(hit)).toBe("heavy");
    expect(directContact({ ...hit, amount: 4 })).toBe("light");
    expect(directContact({ ...hit, amount: 0, absorbed: 20 })).toBe("guard");
    expect(directContact({ ...hit, amount: 2, reduced: 18 })).toBe("guard");
    expect(directContact({ ...hit, dot: true })).toBeNull();
    expect(cameraWeight({ ...hit, amount: 0, absorbed: 20 })).toBe(7);
    expect(cameraWeight({ ...hit, dot: true })).toBe(0);
  });

  it("chooses one strong hit without summing a fan or kicking for ticks and the orb", () => {
    expect(strongestKick([hit, { ...hit, dot: true, amount: 100 }, { ...hit, amount: 50, targetKind: "orb" },
      { ...hit, source: 2, amount: 50 }, { ...hit, amount: 19 }, { ...hit, amount: 21, x: 0 }], 1)).toBe(hit);
    expect(strongestKick([hit, hit, hit], 1)).toBe(hit);
    expect(strongestKick([hit], 2)).toBeUndefined();
  });

  it("bends in the direction of contact in model space, even while casting", () => {
    const motion = new ImpactMotion();
    motion.hit("heavy", 1, 0);
    motion.update(0.045, Math.PI / 2, true, null, false);
    expect(motion.x).toBeCloseTo(0);
    expect(motion.z).toBeCloseTo(0.255 * 0.55);
    motion.update(0.4, 0, false, null, false);
    expect(motion.z).toBe(0);
    expect(motion.x).toBe(0);
  });

  it("holds the wall accent for 70 ms and eases out of stun without moving the simulation", () => {
    const motion = new ImpactMotion();
    motion.hit("wall", 1, 0);
    motion.update(0.032, 0, false, null, false);
    const peak = motion.x;
    motion.hit("light", 0, -1);
    motion.update(0.07, 0, false, null, false);
    expect(motion.x).toBeCloseTo(peak);
    motion.update(0.32, 0, false, null, true);
    expect(motion.x).toBe(0);
    expect(motion.z).toBeGreaterThan(0.2);
    motion.update(1, 0, false, null, false);
    expect(motion.z).toBeCloseTo(0);
  });

  it.each([["wall", 0.07, 0.83], ["wood", 0.025, 0.9]] as const)(
    "%s compresses, rebounds and holds only the overlapping part of each frame",
    (kind, hold, compressed) => {
      const motion = new ImpactMotion();
      motion.hit(kind, 0, 1);
      motion.update(0.04, 0, false, null, false);
      expect(motion.squash).toBeCloseTo(compressed);
      const first = motion.heldTime;
      motion.update(0.16, 0, false, null, false);
      expect(first + motion.heldTime).toBeCloseTo(hold);
      expect(motion.squash).toBeGreaterThan(1);
      motion.update(0.4, 0, false, null, false);
      expect(motion.squash).toBe(1);
      motion.hit(kind, 0, 1);
      motion.update(0.1, 0, true, null, false);
      expect(motion.heldTime).toBe(0);
    },
  );

  it("trails a strong knock, leaving weak displacement alone", () => {
    const motion = new ImpactMotion();
    const push = { kind: "knock", source: 1, vx: 6, vz: 0, total: 0.2, time: 0.1, slamStun: 1, slamDamage: 10 } as const;
    motion.update(1 / 60, 0, false, push, false);
    expect(motion.x).toBeCloseTo(-0.18);
    motion.update(1 / 60, 0, false, { ...push, weak: true }, false);
    expect(motion.x).toBe(0);
  });
});

describe("impact hierarchy", () => {
  it.each(playableChampions)("recognises $name by slot even when damage or delivery differs", (hero) => {
    for (const [slot, kind] of [["primary", "light"], ["secondary", "heavy"], ["ultimate", "ultimate"]] as const) {
      const a = hero.abilities[slot];
      if (!a) continue;
      for (const ability of [a, a.ex]) {
        if (!ability) continue;
        const e = { ...hit, amount: slot === "primary" ? 24 : 7 };
        expect(directContact({ ...e, abilityId: ability.id })).toBe(kind);
        expect(directContact({ ...e, impactId: ability.id })).toBe(kind);
        expect(directContact({ ...e, impactId: ability.id, dot: true })).toBeNull();
        expect(directContact({ ...e, abilityId: ability.id, absorbed: 30 })).toBe("guard");
      }
    }
  });

  it("chooses one blow per target independently of pellet order", () => {
    const ultimate = { ...hit, impactId: "pyra.meteor", amount: 8 };
    const other = { ...hit, target: 3, abilityId: "pyra.fireball", amount: 10 };
    const events = [hit, ultimate, other, { ...hit, dot: true, amount: 45 }, hit];
    for (const batch of [events, [...events].reverse()]) {
      const picks = strongestContacts(batch);
      expect(picks.size).toBe(2);
      expect(picks.get(2)).toBe(ultimate);
      expect(picks.get(3)).toBe(other);
    }
  });

  it("softens a rapid series but accents its finisher, another caster and the next round", () => {
    const seq = new HitSequence();
    const shot = { ...hit, abilityId: "tally.drumfire", amount: 14 };
    expect(seq.resolve(shot, 0)).toBe("ultimate");
    expect(seq.resolve(shot, 0.3)).toBe("pulse");
    expect(seq.resolve(shot, 0.6)).toBe("pulse");
    expect(seq.resolve({ ...shot, amount: 20 }, 0.9)).toBe("ultimate");
    expect(seq.resolve({ ...shot, source: 4 }, 1)).toBe("ultimate");
    expect(seq.resolve(shot, 1.05)).toBe("pulse");
    seq.reset();
    expect(seq.resolve({ ...shot, source: 4 }, 1.1)).toBe("ultimate");
    expect(seq.resolve({ ...shot, source: 4 }, 1.9)).toBe("ultimate");
  });

  it.each([30, 60, 120])("preserves the peak, hold and full recovery at %i fps", (fps) => {
    let previous = 0;
    for (const [kind, pause] of [["light", 0], ["heavy", 0.035], ["ultimate", 0.068]] as const) {
      const motion = new ImpactMotion();
      motion.hit(kind, 1, 0);
      let held = 0, peak = 0;
      for (let i = 0; i < fps; i++) {
        motion.update(1 / fps, 0, false, null, false);
        held += motion.heldTime;
        peak = Math.max(peak, motion.x);
        expect(motion.squash).toBe(1);
      }
      expect(held).toBeCloseTo(pause, 6);
      expect(peak).toBeGreaterThan(previous);
      previous = peak;
      expect(Math.hypot(motion.x, motion.z, motion.twist)).toBe(0);
      motion.hit(kind, -1, 0);
      motion.update(0.08, 0, true, null, false);
      expect(motion.heldTime).toBe(0);
      expect(motion.twist).toBeGreaterThan(0);
    }
  });

  it("protects a centred impact from pellets, limits combined lean and resets on hide", () => {
    const motion = new ImpactMotion();
    motion.hit("ultimate", 0, 0);
    motion.update(0.1, 0, false, null, true);
    expect(motion.z).toBeCloseTo(0.46);
    expect(motion.twist).toBeCloseTo(0);
    expect(motion.hit("light", 1, 0)).toBe(false);
    motion.reset();
    expect(motion.hit("light", 1, 0)).toBe(true);
    motion.update(0.02, 0, false, null, false);
    expect(motion.z).toBe(0);
  });
});

it.each([["pyra", "pyra.meteor", 5], ["grakk", "grakk.whirlwind", 2.4]] as const)(
  "keeps the visual identity of %s's indirect ultimate separate from ability audio", (hero, id, distance) => {
    const state = createMatch({ mode: "duel", seed: 21, testGround: true, players: [
      { champion: hero === "grakk" ? "pyra" : "grakk", controller: "human" },
      { champion: hero, controller: "human" },
    ] });
    state.phase = "fight";
    state.obstacles = [];
    const target = championOfSlot(state, 0);
    Object.assign(target, { x: distance / 2, z: 4.5 });
    Object.assign(championOfSlot(state, 1), { x: -distance / 2, z: 4.5, energy: 100, face: Math.PI / 2 });
    const series = new HitSequence();
    const reactions = [];
    for (let t = 0; t < 90; t++) {
      const events = step(state, [emptyInput(), { ...emptyInput(), aim: { x: target.x, z: target.z }, press: t ? [] : ["ultimate"] }]);
      const e = strongestContacts(events).get(target.id);
      if (!e) continue;
      expect(e.abilityId).toBeUndefined();
      expect(e.impactId).toBe(id);
      reactions.push(series.resolve(e, t / 60));
    }
    expect(reactions[0]).toBe("ultimate");
    if (hero === "grakk") expect(reactions[1]).toBe("pulse");
  },
);
