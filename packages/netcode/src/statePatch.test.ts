import { describe, expect, it } from "vitest";
import { emptyInput, type MatchState } from "@smash/sim";
import type { OnlineMatchConfig } from "@smash/protocol";
import { applyNode, applyStatePatch, diffState, diffValue, type PatchNode } from "./statePatch.ts";
import { GuestSession, HostSession, type GameSnapshot } from "./reconcile.ts";

/** Through the wire, as the guest gets it. */
const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const roundTrip = (prev: unknown, next: unknown): unknown => {
  const node = diffValue(prev, next);
  return node ? applyNode(wire(prev), wire(node)) : wire(prev);
};

describe("state patches", () => {
  it("leaves out what did not change, down to the field of an item", () => {
    const prev = { units: [{ id: 1, champion: "pyra", x: 1, cooldowns: { q: 0, e: 2 } }, { id: 2, champion: "grakk", x: 5 }] };
    const next = { units: [{ id: 1, champion: "pyra", x: 1.5, cooldowns: { q: 0, e: 1.9 } }, { id: 2, champion: "grakk", x: 5 }] };
    expect(diffValue(prev, next)).toEqual({ o: { units: { a: { 0: { o: { x: { r: 1.5 }, cooldowns: { o: { e: { r: 1.9 } } } } } } } } });
    expect(diffValue(prev, structuredClone(prev))).toBeUndefined();
    expect(roundTrip(prev, next)).toEqual(next);
  });

  it("replaces an object whose keys changed or moved, so the guest keeps the host's key order", () => {
    const prev = { status: { stun: 1, slow: 2 } };
    const reordered = { status: { slow: 2, stun: 1 } };
    const node = diffValue(prev, reordered) as { o: Record<string, PatchNode> };
    expect(node.o.status).toEqual({ r: { slow: 2, stun: 1 } });
    expect(Object.keys((roundTrip(prev, reordered) as typeof reordered).status)).toEqual(["slow", "stun"]);
    // A key that became undefined is gone, as JSON leaves it out.
    expect(roundTrip({ a: 1, b: 2 }, { a: 1, b: undefined })).toEqual({ a: 1 });
    expect(roundTrip({ a: 1 }, { a: 1, b: 3 })).toEqual({ a: 1, b: 3 });
  });

  it("replaces an array whose length changed, and writes an item that became undefined as JSON would (null)", () => {
    expect(diffValue([1, 2], [1, 2, 3])).toEqual({ r: [1, 2, 3] });
    expect(roundTrip([1, 2], [1, undefined])).toEqual([1, null]);
    expect(roundTrip({ v: null }, { v: { x: 1 } })).toEqual({ v: { x: 1 } });
    expect(roundTrip({ v: [1] }, { v: { 0: 1 } })).toEqual({ v: { 0: 1 } });
  });

  it("never changes the state it patches", () => {
    const prev = { tick: 1, units: [{ id: 1, x: 0, past: [{ x: 0 }] }] };
    const frozen = JSON.stringify(prev);
    const next = applyStatePatch(prev, wire(diffState(prev, { tick: 2, units: [{ id: 1, x: 1, past: [{ x: 1 }] }] }, new Set())));
    expect(JSON.stringify(prev)).toBe(frozen);
    expect(next).toEqual({ tick: 2, units: [{ id: 1, x: 1, past: [{ x: 1 }] }] });
  });

  it("over 40 s of a co-op match the guest's authoritative state is the host's, byte for byte, after every snapshot", () => {
    // Co-op: two bots on the host, companions, projectiles and the floor all moving.
    const cfg: OnlineMatchConfig = { matchId: 3, seed: 4242, champions: ["lune", "feint", "gulp", "hush"], mode: "coop", difficulty: "hard" };
    const host = new HostSession(cfg);
    const guest = new GuestSession(cfg, 2);
    // The bots' memory stays on the host (ADR 0061).
    const fields = (s: MatchState) => JSON.stringify({ ...s, config: undefined, training: undefined, bots: undefined });
    let checked = 0;
    for (let t = 0; t < 60 * 40 && host.state.phase !== "matchEnd"; t++) {
      const move = { ...emptyInput(), move: { x: Math.sin(t / 40), z: Math.cos(t / 55) }, press: t % 37 === 0 ? (["primary"] as const).slice() : [] };
      host.pushInput(2, guest.stepLocal(move));
      const { snapshot } = host.stepTick({ ...emptyInput(), move: { x: Math.cos(t / 30), z: Math.sin(t / 45) } });
      if (!snapshot) continue;
      const res = guest.applySnapshot(wire(snapshot) as GameSnapshot);
      expect(res).not.toBeNull();
      expect(fields(res!.authState)).toBe(fields(wire(host.state)));
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
  }, 30_000);
});
