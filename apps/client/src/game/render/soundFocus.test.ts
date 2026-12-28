import { describe, expect, it } from "vitest";
import { playableChampions } from "@smash/content";
import { championOfTeam, createMatch, type SimEvent } from "@smash/sim";
import { soundFocus } from "./soundFocus.ts";

const state = createMatch({ seed: 4, mode: "duel", players: [
  { champion: "grakk", controller: "human" }, { champion: "grakk", controller: "human" },
] });
const me = championOfTeam(state, 0);
const foe = championOfTeam(state, 1);

describe("combat source ownership", () => {
  it("recognises the player's companion and separates teams without guessing the owner of scenery", () => {
    const e: SimEvent = { t: "companionBlast", unit: 14, x: 0, z: 1, radius: 1 };
    expect(soundFocus(me, me, e)).toBe("local");
    expect(soundFocus(me, { ...foe, team: me.team }, e)).toBe("ally");
    expect(soundFocus(me, foe, e)).toBe("enemy");
    expect(soundFocus(me, { kind: "companion", team: me.team, owner: me.id }, e)).toBe("local");
    expect(soundFocus(me, { kind: "companion", team: foe.team, owner: foe.id }, e)).toBe("enemy");
    expect(soundFocus(me, undefined, e)).toBeUndefined();
  });

  it.each(playableChampions)("keeps $id ultimate follow-ups loud, even after the caster is gone", c => {
    const abilityId = c.abilities.ultimate!.id;
    const e: SimEvent = { t: "groundBurst", id: 7, abilityId, falling: true, x: 2, z: 5, radius: 3 };
    expect(soundFocus(me, foe, e)).toBe("ultimate");
    expect(soundFocus(me, undefined, e)).toBe("ultimate");
    expect(soundFocus(me, foe, { t: "castStart", unit: foe.id, slot: "ultimate", abilityId })).toBe("ultimate");
  });

  it("keeps a shared swing quiet for normal strikes and loud during Whirlwind", () => {
    const e: SimEvent = { t: "channelTick", unit: foe.id, x: 2, z: 2, radius: 3, abilityId: "grakk.whirlwind" };
    expect(soundFocus(me, foe, e)).toBe("ultimate");
    expect(soundFocus(me, foe, { ...e, abilityId: "grakk.cleave" })).toBe("enemy");
    expect(soundFocus(me, foe, { t: "discPhase", phase: "return", owner: foe.id, abilityId: "ferro.singularity", x: 0, z: 0 })).toBe("ultimate");
  });
});
