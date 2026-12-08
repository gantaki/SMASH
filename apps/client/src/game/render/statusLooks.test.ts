import { describe, expect, it } from "vitest";
import { STATUSES, STATUS_IDS } from "@smash/content";
import { championOfTeam, createMatch, setStatus, type MatchState } from "@smash/sim";
import { BY_HAND, LOOKS, glyphCount, placeOf, reachOf, shownOn } from "./statusLooks.ts";

const match = (): MatchState => createMatch({ seed: 1, mode: "duel", players: [{ champion: "grakk", controller: "bot" }, { champion: "pyra", controller: "bot" }] });

describe("status looks", () => {
  it("every status shows on a champion: a look in its place, or drawn by hand, never both", () => {
    for (const id of STATUS_IDS) {
      const look = LOOKS[id];
      expect(!!look !== BY_HAND.includes(id), `${id}: ${look ? "has a look and is drawn by hand" : "has no look (add it to LOOKS)"}`).toBe(true);
    }
  });

  it("puts each look where its row says, with only what that place can show", () => {
    for (const id of STATUS_IDS) {
      const look = LOOKS[id];
      if (!look) continue;
      if (look.shell) {
        expect(look.band ?? look.glyph ?? look.floor, `${id}: a shell is all it is`).toBeUndefined();
        continue;
      }
      const place = placeOf(id);
      expect(place, `${id}: a look needs a place (\`mote\` in its row)`).toBeDefined();
      // A sign or a band, one of them.
      expect(!!look.band !== !!look.glyph, `${id}: a band or a sign`).toBe(true);
      if (look.glyph) expect(place, `${id}: signs circle the head`).toBe("head");
      if (look.floor || look.reach) expect(place, `${id}: a mark on the floor and a reach are for the feet`).toBe("feet");
      if (place === "feet") expect(look.reach, `${id}: a band at the feet says how far up it reaches`).toBeGreaterThan(0);
      // Only a unit that can do nothing pales.
      if (look.pale || look.freeze) expect(STATUSES[id].rank, id).toBe(4);
    }
  });

  it("shows one status in each place, the one of highest rank, and a rim only for rank 4", () => {
    const u = championOfTeam(match(), 1);
    expect(shownOn(u)).toEqual({});
    for (const id of ["slow", "root", "burn", "weaken", "revealed"] as const) setStatus(u, id, { time: 2, amount: 0.5 });
    // Root takes the feet from slow, weaken the body from burn.
    expect(shownOn(u)).toEqual({ feet: "root", body: "weaken", head: "revealed" });
    setStatus(u, "stun", { time: 1 });
    expect(shownOn(u)).toEqual({ feet: "root", body: "weaken", head: "stun", rim: "stun" });
    setStatus(u, "guard", { time: 1, amount: 0.5 });
    expect(shownOn(u).shell).toBe("guard");
    // A shield its kit draws itself gets no shell.
    expect(shownOn(u, (id) => id !== "guard").shell).toBeUndefined();
  });

  it("does not show a slow held off by a haste", () => {
    const u = championOfTeam(match(), 1);
    setStatus(u, "haste", { time: 2, amount: 0.3 });
    setStatus(u, "slow", { time: 2, amount: 0.6 });
    expect(shownOn(u).feet).toBe("haste");
    u.status.haste!.time = 0;
    expect(shownOn(u).feet).toBe("slow");
  });

  it("counts a sign a stack, and melts a slow's frost with its strength", () => {
    const u = championOfTeam(match(), 1);
    setStatus(u, "light", { time: 2, amount: 3 });
    expect(glyphCount(u, "light")).toBe(3);
    setStatus(u, "stun", { time: 1 });
    expect(glyphCount(u, "stun")).toBe(3);
    setStatus(u, "slow", { time: 2, amount: 0.7 });
    expect(reachOf(u, "slow")).toBeCloseTo(1);
    setStatus(u, "slow", { time: 2, amount: 0.1 });
    expect(reachOf(u, "slow")).toBeLessThan(0.5);
    expect(reachOf(u, "root")).toBe(1);
  });
});
