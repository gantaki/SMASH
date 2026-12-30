import * as THREE from "three";
import { StatusMarks } from "./statusMarks.ts";
import { describe, expect, it } from "vitest";
import { STATUSES, STATUS_IDS } from "@smash/content";
import { championOfTeam, createMatch, setStatus, type MatchState } from "@smash/sim";
import { BY_HAND, LOOKS, TAG_ONLY, freezes, glyphCount, markStrength, placeOf, shownOn } from "./statusLooks.ts";

const match = (): MatchState => createMatch({ seed: 1, mode: "duel", players: [{ champion: "grakk", controller: "bot" }, { champion: "pyra", controller: "bot" }] });

describe("status looks", () => {
  it("every status has one way to show on a champion: a look in its place, drawn by hand, or the tag alone", () => {
    for (const id of STATUS_IDS) {
      const ways = [!!LOOKS[id], BY_HAND.includes(id), TAG_ONLY.includes(id)].filter(Boolean).length;
      expect(ways, `${id}: ${ways ? "more than one way" : "no way: add it to LOOKS, BY_HAND or TAG_ONLY"}`).toBe(1);
    }
  });

  it("signs round the head only for a stun and a sleep", () => {
    expect(STATUS_IDS.filter((id) => LOOKS[id]?.glyph)).toEqual(["stun", "sleep"]);
  });

  it("puts each look where its row says, with only what that place can show", () => {
    for (const id of STATUS_IDS) {
      const look = LOOKS[id];
      if (!look) continue;
      if (look.shell) {
        expect(look.glyph ?? look.floor ?? look.embers ?? look.drops, `${id}: a shell is all it is`).toBeUndefined();
        continue;
      }
      const place = placeOf(id);
      expect(place, `${id}: a look needs a place (\`mote\` in its row)`).toBeDefined();
      // One thing, the one its place draws: a mark on the floor, embers or drops off the body, signs round the head.
      const drawn = { feet: look.floor, body: look.embers ?? look.drops, head: look.glyph };
      expect(drawn[place!], `${id}: what its place (${place}) draws`).toBeTruthy();
      expect([look.floor, look.embers, look.drops, look.glyph].filter(Boolean).length, `${id}: one thing`).toBe(1);
      // Only a unit that can do nothing stands still.
      if (look.freeze) expect(STATUSES[id].rank, id).toBe(4);
    }
  });

  it("shows one status in each place, the one of highest rank, and the shell for a protection", () => {
    const u = championOfTeam(match(), 1);
    expect(shownOn(u)).toEqual({});
    for (const id of ["slow", "root", "burn", "weaken", "revealed"] as const) setStatus(u, id, { time: 2, amount: 0.5 });
    // Root takes the feet from slow; burn has the body to itself; weaken and revealed are the tag's alone.
    expect(shownOn(u)).toEqual({ feet: "root", body: "burn" });
    setStatus(u, "stun", { time: 1 });
    expect(shownOn(u)).toEqual({ feet: "root", body: "burn", head: "stun" });
    expect(freezes("stun") && freezes("sleep") && !freezes("root")).toBe(true);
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

  it("draws three stars and two Zs, and melts a slow's frost with its strength", () => {
    const u = championOfTeam(match(), 1);
    expect([glyphCount("stun"), glyphCount("sleep"), glyphCount("weaken")]).toEqual([3, 2, 0]);
    setStatus(u, "slow", { time: 2, amount: 0.7 });
    expect(markStrength(u, "slow")).toBeCloseTo(1);
    setStatus(u, "slow", { time: 2, amount: 0.1 });
    expect(markStrength(u, "slow")).toBeLessThan(0.5);
    expect(markStrength(u, "root")).toBe(1);
  });
});

it("switches control immediately, takes down a broken shield and never adds head icons", () => {
  const u = championOfTeam(match(), 0);
  const marks = new StatusMarks(new THREE.Group(), 2);
  const frame = { time: 0, dt: 1 / 60, lift: 0, opacity: 1, shellOk: () => true, off: false };
  setStatus(u, "slow", { time: 2, amount: 0.4 });
  setStatus(u, "shield", { time: 2, amount: 12 });
  marks.update(u, frame);
  expect(marks.shown.shell).toBe("shield");
  u.status.shield!.time = 0;
  setStatus(u, "root", { time: 1 });
  marks.update(u, frame);
  expect(marks.shown.feet).toBe("root");
  expect(marks.shown.shell).toBeUndefined();
  u.status.root!.time = u.status.slow!.time = 0;
  for (const id of ["silence", "fear", "disarm"] as const) {
    setStatus(u, id, { time: 1 });
    marks.update(u, frame);
    expect(marks.shown.feet).toBe(id);
    expect(marks.shown.head).toBeUndefined();
    u.status[id]!.time = 0;
  }
});
