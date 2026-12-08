import { describe, expect, it } from "vitest";
import { STATUSES } from "@smash/content";
import { championOfTeam, createMatch, setStatus } from "@smash/sim";
import { Particles } from "./Particles.ts";
import { emitStatusMotes, motesOn } from "./statusMotes.ts";

const unit = () => championOfTeam(createMatch({ seed: 1, mode: "duel", players: [{ champion: "grakk", controller: "bot" }, { champion: "pyra", controller: "bot" }] }), 1);

describe("status motes (companions)", () => {
  it("lists the statuses on a unit that show as motes, and only while they last", () => {
    const u = unit();
    expect(motesOn(u)).toEqual([]);
    setStatus(u, "silence", { time: 1 });
    setStatus(u, "root", { time: 1 });
    setStatus(u, "stun", { time: 1 });
    expect(motesOn(u)).toEqual(["stun", "root", "silence"]);
    u.status.root!.time = 0;
    expect(motesOn(u)).toEqual(["stun", "silence"]);
  });

  it("emits motes for each place a row can name", () => {
    const u = unit();
    const particles = new Particles();
    for (const id of ["root", "disarm", "silence"] as const) setStatus(u, id, { time: 1 });
    expect(new Set(["root", "disarm", "silence"].map((id) => STATUSES[id as "root"].mote))).toEqual(new Set(["feet", "body", "head"]));
    // A long frame, so that every status is sure to emit.
    expect(() => emitStatusMotes(particles, u, 0, 0, 1, 0, 1)).not.toThrow();
  });
});
