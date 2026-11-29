import { describe, expect, it } from "vitest";
import { LABEL_MAX_LETTERS, STATUSES, STATUS_IDS, getChampion } from "@smash/content";
import { championOfTeam, createMatch, setStatus } from "@smash/sim";
import { CRATE_TAG, unitTag } from "./statusTags.ts";

const champion = (id: string) => championOfTeam(createMatch({ seed: 1, mode: "duel", players: [{ champion: id, controller: "bot" }, { champion: "pyra", controller: "bot" }] }), 0);

describe("the status tag over a unit", () => {
  it("is nothing while the unit is under nothing: its name stays", () => {
    expect(unitTag(champion("grakk"))).toBeNull();
  });

  it("is the status's word and colour from content, with the share of its time left", () => {
    const u = champion("grakk");
    setStatus(u, "stun", { time: 0.3, total: 1.2 });
    expect(unitTag(u)).toMatchObject({ key: "stun", text: STATUSES.stun.label, color: STATUSES.stun.color });
    expect(unitTag(u)!.left).toBeCloseTo(0.25);
  });

  it("goes to the higher rank, however long the rest last: a stun cuts in on a burn and gives the slot back", () => {
    const u = champion("grakk");
    setStatus(u, "burn", { time: 0.2, amount: 4 });
    setStatus(u, "mark", { time: 3, amount: 2 });
    setStatus(u, "root", { time: 2 });
    setStatus(u, "stun", { time: 1.2 });
    expect(unitTag(u)?.key).toBe("stun");
    delete u.status.stun;
    expect(unitTag(u)?.key).toBe("root");
    delete u.status.root;
    // A mark outranks a burn, though the burn ends sooner.
    expect(unitTag(u)?.key).toBe("mark");
    delete u.status.mark;
    expect(unitTag(u)?.key).toBe("burn");
  });

  it("goes to the one that ends soonest among equals: a short slow cuts in on a long burn", () => {
    const u = champion("grakk");
    setStatus(u, "burn", { time: 3, amount: 4 });
    expect(unitTag(u)?.key).toBe("burn");
    setStatus(u, "slow", { time: 0.6, amount: 0.3 });
    expect(unitTag(u)?.key).toBe("slow");
    // ...and the other way round: it is the time left that counts, not which status it is.
    setStatus(u, "slow", { time: 4, amount: 0.3 });
    expect(unitTag(u)?.key).toBe("burn");
    // The same between two controls of one rank.
    setStatus(u, "silence", { time: 1.5 });
    setStatus(u, "root", { time: 0.4 });
    expect(unitTag(u)?.key).toBe("root");
  });

  it("does not depend on the order the statuses were put on in", () => {
    const a = champion("grakk");
    const b = champion("grakk");
    for (const id of ["slow", "haste", "burn"] as const) setStatus(a, id, { time: 1, amount: 1 });
    for (const id of ["burn", "haste", "slow"] as const) setStatus(b, id, { time: 1, amount: 1 });
    expect(unitTag(a)?.key).toBe(unitTag(b)?.key);
  });

  it("counts a mark's stacks, and leaves a shield to the health bar", () => {
    const u = champion("grakk");
    setStatus(u, "shield", { time: 2, amount: 25 });
    expect(unitTag(u)).toBeNull();
    setStatus(u, "mark", { time: 3, amount: 2 });
    expect(unitTag(u)?.text).toBe(`${STATUSES.mark.label} ×2`);
  });

  it("tags every status from its row in content, so a new one needs no client code", () => {
    for (const id of STATUS_IDS) {
      const u = champion("grakk");
      setStatus(u, id, { time: 1, amount: 1 });
      const def = STATUSES[id];
      if (def.rank === 0) expect(unitTag(u), id).toBeNull();
      else expect(unitTag(u), id).toMatchObject({ key: id, color: def.color, rank: def.rank });
    }
  });

  it("reads an action that gives an immunity as that immunity, on the action's clock", () => {
    const cairn = champion("cairn");
    const brace = getChampion("cairn").abilities.q;
    if (cairn.kind !== "champion" || brace?.kind !== "brace") throw new Error("Cairn's Q is a brace");
    cairn.brace = { slot: "q", time: brace.duration / 2 };
    expect(unitTag(cairn)).toMatchObject({ key: "invulnerable", text: STATUSES.invulnerable.label });
    expect(unitTag(cairn)!.left).toBeCloseTo(0.5);

    const grakk = champion("grakk");
    const whirl = getChampion("grakk").abilities.ultimate;
    if (grakk.kind !== "champion" || whirl?.kind !== "channel" || !whirl.unstoppable) throw new Error("Grakk's ultimate is an unstoppable channel");
    grakk.channel = { slot: "ultimate", time: whirl.duration, tick: 0 };
    expect(unitTag(grakk)).toMatchObject({ key: "unstoppable", left: 1 });
  });

  it("tags a held crate with the time before it is put down, behind any status; a knockback has no tag", () => {
    const u = champion("cairn");
    if (u.kind !== "champion") throw new Error("a champion");
    u.forced = { vx: 1, vz: 0, time: 0.1, kind: "knock", source: -1, slamStun: 0, slamDamage: 0, skim: false };
    expect(unitTag(u)).toBeNull();
    u.held = { id: 0, time: 1 };
    expect(unitTag(u)).toMatchObject({ key: "crate", left: 1 });
    setStatus(u, "burn", { time: 3, amount: 4 });
    expect(unitTag(u)?.key).toBe("burn");
    // The crate's word follows the rule for status words.
    expect(CRATE_TAG.text.length).toBeLessThanOrEqual(LABEL_MAX_LETTERS);
  });
});
