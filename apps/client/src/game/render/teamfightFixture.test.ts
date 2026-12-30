import { describe, expect, it } from "vitest";
import { type SimEvent } from "@smash/sim";
import { directContact, ImpactMotion } from "./impactMotion.ts";
import { fightTicks, teamfightFixture } from "./teamfightFixture.ts";

function runFight() {
  const { champions, advance } = teamfightFixture();
  const events: SimEvent[] = [];
  const positions = [];
  for (let tick = 0; tick < fightTicks; tick++) {
    events.push(...advance(tick).events);
    positions.push(champions.map(u => [u.x, u.z, u.hp]));
  }
  return { events, positions };
}

describe("six-player readability fixture", () => {
  it("replays the same inputs and contains confirmed overlaps, blocks, control, rescue and EX", () => {
    const result = runFight();
    expect(result).toEqual(runFight());
    const { events, positions } = result;
    expect(positions[0]).toHaveLength(6);
    expect(events.filter(e => e.t === "pressDenied")).toHaveLength(0);
    expect(events).toContainEqual(expect.objectContaining({ t: "statusEnd", reason: "cleansed", status: "root" }));
    expect(events).toContainEqual(expect.objectContaining({ t: "statusEnd", reason: "broken", status: "shield" }));
    expect(events).toContainEqual(expect.objectContaining({ t: "projectileEnd", abilityId: "pyra.fireball", shielded: true }));
    expect(events.some(e => e.t === "heal" && e.amount > 0)).toBe(true);
    const hits = events.filter(e => e.t === "damage" && e.targetKind === "champion");
    const contacts = hits.flatMap(e => e.t === "damage" ? [[e.impactId ?? e.abilityId, directContact(e)]] : []);
    expect(contacts).toEqual(expect.arrayContaining([
      ["grakk.shieldBash", "bash"], ["borza.snare", "snare"], ["borza.hound", "companion"],
      ["grakk.axeThrow.ex", "heavy"], ["trill.ritardando", "ultimate"], ["nagi.cut", "ultimate"], ["pyra.meteor", "ultimate"],
    ]));
  });

  it("picks the shape from the action, even for a low damage displacement or EX", () => {
    for (const [id, kind] of [
      ["lune.repulse", "repulse"], ["pyra.flameShield", "repulse"], ["trill.tacet", "echo"],
      ["tally.lasso", "tether"], ["gochu.pinchToss.ex", "bash"], ["borza.hound", "companion"],
    ]) {
      const e = { impactId: id, amount: 4, dot: false, absorbed: 0, reduced: 0 };
      expect(directContact(e)).toBe(kind);
      expect(directContact({ ...e, dot: true })).toBeNull();
      expect(directContact({ ...e, absorbed: 6 })).toBe("guard");
    }
  });

  it("pulls toward a tether, leans away from a bash and settles even during a cast", () => {
    for (const kind of ["bash", "tether", "repulse", "echo", "snare", "companion"] as const) {
      const body = new ImpactMotion();
      body.hit(kind, 1, 0);
      body.update(0.032, 0, true, null, false);
      expect(Math.sign(body.x)).toBe(kind === "tether" ? -1 : 1);
      expect(body.heldTime).toBe(0);
      expect(body.squash).toBe(1);
      body.update(0.4, 0, true, null, false);
      expect(Math.hypot(body.x, body.z, body.twist)).toBe(0);
    }
  });
});
