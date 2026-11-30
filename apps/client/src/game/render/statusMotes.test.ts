import { describe, expect, it } from "vitest";
import { STATUSES, STATUS_IDS } from "@smash/content";
import { championOfTeam, createMatch, setStatus } from "@smash/sim";
import { Particles } from "./Particles.ts";
import { DRAWN, emitStatusMotes, motesOn } from "./statusMotes.ts";

const unit = () => championOfTeam(createMatch({ seed: 1, mode: "duel", players: [{ champion: "grakk", controller: "bot" }, { champion: "pyra", controller: "bot" }] }), 1);

describe("status motes", () => {
  it("every status shows on the model: drawn by hand, or by the mote its row names, never both", () => {
    for (const id of STATUS_IDS) {
      const drawn = DRAWN.includes(id);
      const mote = STATUSES[id].mote !== undefined;
      expect(drawn !== mote, `${id}: ${drawn ? "drawn by hand and has a mote" : "has no visual on the model (add \`mote\` to its row)"}`).toBe(true);
    }
    for (const id of DRAWN) expect(STATUSES[id], id).toBeDefined();
  });

  it("lists the statuses on a unit that show as motes, and only while they last", () => {
    const u = unit();
    expect(motesOn(u)).toEqual([]);
    setStatus(u, "silence", { time: 1 });
    setStatus(u, "root", { time: 1 });
    // A stun has its stars: it is not a mote.
    setStatus(u, "stun", { time: 1 });
    expect(motesOn(u)).toEqual(["root", "silence"]);
    u.status.root!.time = 0;
    expect(motesOn(u)).toEqual(["silence"]);
    // A model with no drawings of its own (a companion) shows the stun this way too.
    expect(motesOn(u, true)).toEqual(["stun", "silence"]);
  });

  it("emits motes for each place a row can name", () => {
    const u = unit();
    const particles = new Particles();
    for (const id of ["root", "disarm", "silence"] as const) setStatus(u, id, { time: 1 });
    expect(new Set(["root", "disarm", "silence"].map((id) => STATUSES[id as "root"].mote))).toEqual(new Set(["feet", "body", "head"]));
    // A long frame, so that every status is sure to emit.
    expect(() => emitStatusMotes(particles, u, 0, 0, 2.1, 0, 1)).not.toThrow();
  });
});
