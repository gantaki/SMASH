import { describe, expect, it } from "vitest";
import type { ChampionId } from "@smash/content";
import type { PeerControlMessage } from "@smash/protocol";
import {
  EMPTY_REMATCH,
  applyLocalChampionPick,
  applyLocalRematch,
  applyPeerRematch,
  applyPeerStateRematch,
  benchedAfterMatch,
  fightersAfterRoom,
  isPlayableChampionId,
  type RematchState,
} from "./rematch.ts";

interface PeerSim {
  role: "host" | "guest";
  me: { name: string; champion: ChampionId; ready: boolean };
  opponent: { champion: ChampionId };
  rematch: RematchState;
}

function deliver(sender: PeerSim, receiver: PeerSim, msg: PeerControlMessage): { startMatch?: [ChampionId, ChampionId] } {
  if (msg.t === "state") {
    const prev = receiver.opponent;
    const champ = isPlayableChampionId(msg.champion) ? msg.champion : prev.champion;
    receiver.opponent = { champion: champ };
    receiver.rematch = applyPeerStateRematch(prev, champ, receiver.rematch);
    return {};
  }
  if (msg.t === "rematch") {
    const res = applyPeerRematch(receiver.role, receiver.opponent, receiver.rematch, msg);
    if (res.opponent) receiver.opponent = res.opponent;
    receiver.rematch = res.rematch;
    if (res.shouldStartMatch) {
      return {
        startMatch:
          receiver.role === "host"
            ? [receiver.me.champion, receiver.opponent.champion]
            : [receiver.opponent.champion, receiver.me.champion],
      };
    }
  }
  return {};
}

describe("rematch state machine", () => {
  it("validates playable champion ids and rejects dummy/unknown", () => {
    expect(isPlayableChampionId("pyra")).toBe(true);
    expect(isPlayableChampionId("gochu")).toBe(true);
    expect(isPlayableChampionId("dummy")).toBe(false);
    expect(isPlayableChampionId("unknown")).toBe(false);
    expect(isPlayableChampionId(null)).toBe(false);
  });

  it("updates champion before rematch without toggling rematch readiness", () => {
    const res = applyLocalChampionPick({ name: "Host", champion: "pyra", ready: false }, EMPTY_REMATCH, "grakk");
    expect(res.changed).toBe(true);
    expect(res.me.champion).toBe("grakk");
    expect(res.rematch).toEqual(EMPTY_REMATCH);
    expect(res.outgoing).toEqual([{ t: "state", name: "Host", champion: "grakk", ready: false }]);

    const noop = applyLocalChampionPick(res.me, res.rematch, "grakk");
    expect(noop.changed).toBe(false);
    expect(noop.outgoing).toEqual([]);
  });

  it("cancels local rematch when changing champion after confirming rematch", () => {
    const res = applyLocalChampionPick(
      { name: "Host", champion: "pyra", ready: false },
      { mine: true, theirs: true },
      "lune",
      1,
    );
    expect(res.changed).toBe(true);
    expect(res.me.champion).toBe("lune");
    expect(res.rematch).toEqual({ mine: false, theirs: true });
    expect(res.outgoing).toEqual([
      { t: "state", name: "Host", champion: "lune", ready: false },
      { t: "rematch", matchId: 1, ready: false, champion: "lune" },
    ]);
  });

  it("resets peer rematch flag only when peer state changes champion", () => {
    expect(applyPeerStateRematch({ champion: "grakk" }, "cairn", { mine: true, theirs: true })).toEqual({
      mine: true,
      theirs: false,
    });
    expect(applyPeerStateRematch({ champion: "grakk" }, "grakk", { mine: true, theirs: true })).toEqual({
      mine: true,
      theirs: true,
    });
  });

  it("handles legacy rematch messages, cancellations, and ignores non-playable champions", () => {
    const legacy = applyPeerRematch("host", { champion: "grakk" }, { mine: true, theirs: false }, { t: "rematch", matchId: 1 });
    expect(legacy.rematch).toEqual({ mine: true, theirs: true });
    expect(legacy.opponent).toEqual({ champion: "grakk" });
    expect(legacy.shouldStartMatch).toBe(true);

    const cancel = applyPeerRematch(
      "host",
      { champion: "grakk" },
      { mine: true, theirs: true },
      { t: "rematch", matchId: 1, ready: false, champion: "cairn" },
    );
    expect(cancel.rematch).toEqual({ mine: true, theirs: false });
    expect(cancel.opponent).toEqual({ champion: "cairn" });
    expect(cancel.shouldStartMatch).toBe(false);

    const badChamp = applyPeerRematch(
      "host",
      { champion: "grakk" },
      { mine: false, theirs: false },
      { t: "rematch", matchId: 1, ready: true, champion: "dummy" },
    );
    expect(badChamp.opponent).toEqual({ champion: "grakk" });
    expect(badChamp.rematch).toEqual({ mine: false, theirs: true });

    const unknownChamp = applyPeerRematch(
      "host",
      { champion: "grakk" },
      { mine: false, theirs: false },
      { t: "rematch", matchId: 1, ready: true, champion: "unknown" as ChampionId },
    );
    expect(unknownChamp.opponent).toEqual({ champion: "grakk" });
  });

  it("flows two-peer rematch when both swap champions before confirming", () => {
    const host: PeerSim = {
      role: "host",
      me: { name: "Host", champion: "pyra", ready: false },
      opponent: { champion: "grakk" },
      rematch: { ...EMPTY_REMATCH },
    };
    const guest: PeerSim = {
      role: "guest",
      me: { name: "Guest", champion: "grakk", ready: false },
      opponent: { champion: "pyra" },
      rematch: { ...EMPTY_REMATCH },
    };

    const hPick = applyLocalChampionPick(host.me, host.rematch, "lune", 1);
    host.me = hPick.me;
    host.rematch = hPick.rematch;
    for (const m of hPick.outgoing) deliver(host, guest, m);

    const gPick = applyLocalChampionPick(guest.me, guest.rematch, "gochu", 1);
    guest.me = gPick.me;
    guest.rematch = gPick.rematch;
    for (const m of gPick.outgoing) deliver(guest, host, m);

    const gRematch = applyLocalRematch(guest.role, guest.me, guest.opponent, guest.rematch, true, 1);
    guest.rematch = gRematch.rematch;
    expect(gRematch.shouldStartMatch).toBe(false);
    const afterGuest = deliver(guest, host, gRematch.outgoing);
    expect(afterGuest.startMatch).toBeUndefined();

    const hRematch = applyLocalRematch(host.role, host.me, host.opponent, host.rematch, true, 1);
    host.rematch = hRematch.rematch;
    expect(hRematch.shouldStartMatch).toBe(true);
    expect([host.me.champion, host.opponent.champion]).toEqual(["lune", "gochu"]);
  });

  it("does not start prematurely when guest swaps champion after host confirms", () => {
    const host: PeerSim = {
      role: "host",
      me: { name: "Host", champion: "pyra", ready: false },
      opponent: { champion: "grakk" },
      rematch: { ...EMPTY_REMATCH },
    };
    const guest: PeerSim = {
      role: "guest",
      me: { name: "Guest", champion: "grakk", ready: false },
      opponent: { champion: "pyra" },
      rematch: { ...EMPTY_REMATCH },
    };

    const hRematch = applyLocalRematch(host.role, host.me, host.opponent, host.rematch, true, 1);
    host.rematch = hRematch.rematch;
    deliver(host, guest, hRematch.outgoing);

    const gPick = applyLocalChampionPick(guest.me, guest.rematch, "cairn", 1);
    guest.me = gPick.me;
    guest.rematch = gPick.rematch;
    for (const m of gPick.outgoing) {
      const res = deliver(guest, host, m);
      expect(res.startMatch).toBeUndefined();
    }
    expect(host.opponent.champion).toBe("cairn");
    expect(host.rematch).toEqual({ mine: true, theirs: false });

    const gRematch = applyLocalRematch(guest.role, guest.me, guest.opponent, guest.rematch, true, 1);
    guest.rematch = gRematch.rematch;
    const finalRes = deliver(guest, host, gRematch.outgoing);
    expect(finalRes.startMatch).toEqual(["pyra", "cairn"]);
  });

  it("cancels host readiness on champion swap and waits for host re-confirm", () => {
    const host: PeerSim = {
      role: "host",
      me: { name: "Host", champion: "pyra", ready: false },
      opponent: { champion: "grakk" },
      rematch: { ...EMPTY_REMATCH },
    };
    const guest: PeerSim = {
      role: "guest",
      me: { name: "Guest", champion: "grakk", ready: false },
      opponent: { champion: "pyra" },
      rematch: { ...EMPTY_REMATCH },
    };

    const hRematch1 = applyLocalRematch(host.role, host.me, host.opponent, host.rematch, true, 1);
    host.rematch = hRematch1.rematch;
    deliver(host, guest, hRematch1.outgoing);
    expect(guest.rematch.theirs).toBe(true);

    const hPick = applyLocalChampionPick(host.me, host.rematch, "gochu", 1);
    host.me = hPick.me;
    host.rematch = hPick.rematch;
    for (const m of hPick.outgoing) deliver(host, guest, m);
    expect(host.rematch.mine).toBe(false);
    expect(guest.rematch.theirs).toBe(false);
    expect(guest.opponent.champion).toBe("gochu");

    const gRematch = applyLocalRematch(guest.role, guest.me, guest.opponent, guest.rematch, true, 1);
    guest.rematch = gRematch.rematch;
    const afterGuest = deliver(guest, host, gRematch.outgoing);
    expect(afterGuest.startMatch).toBeUndefined();

    const hRematch2 = applyLocalRematch(host.role, host.me, host.opponent, host.rematch, true, 1);
    host.rematch = hRematch2.rematch;
    expect(hRematch2.shouldStartMatch).toBe(true);
    expect([host.me.champion, host.opponent.champion]).toEqual(["gochu", "grakk"]);
  });

  it("applies champion from rematch message on host even if state packet was skipped", () => {
    const host: PeerSim = {
      role: "host",
      me: { name: "Host", champion: "pyra", ready: false },
      opponent: { champion: "grakk" },
      rematch: { mine: true, theirs: false },
    };
    const guest: PeerSim = {
      role: "guest",
      me: { name: "Guest", champion: "lune", ready: false },
      opponent: { champion: "pyra" },
      rematch: { mine: false, theirs: true },
    };

    const gRematch = applyLocalRematch(guest.role, guest.me, guest.opponent, guest.rematch, true, 1);
    const res = deliver(guest, host, gRematch.outgoing);
    expect(res.startMatch).toEqual(["pyra", "lune"]);
  });
});

describe("the players of a server room's match", () => {
  const room = (playing: boolean, ...ids: string[]) => ({ playing, players: ids.map((id) => ({ id })) });

  it("stay as they are while everyone who played is in the room", () => {
    expect(fightersAfterRoom(["a", "b"], room(false, "a", "b", "s"), true)).toEqual({ fighters: ["a", "b"], interrupted: false });
  });

  it("are stopped by one leaving while the match is played", () => {
    expect(fightersAfterRoom(["a", "b"], room(false, "a"), true).interrupted).toBe(true);
    expect(fightersAfterRoom(["a", "b"], room(true, "a"), false).interrupted).toBe(true);
  });

  it("accepts a replacement when the other fighter leaves on the deciding tick", () => {
    expect(fightersAfterRoom(["a", "b"], { ...room(false, "a", "c"), decided: true }, true)).toEqual({ fighters: ["a"], interrupted: false });
  });

  it("let one leave once the match is over, and play on with whoever takes the seat", () => {
    expect(fightersAfterRoom(["a", "b"], room(false, "a", "c"), false)).toEqual({ fighters: ["a"], interrupted: false });
  });
});

describe("a player of a server room's match put among the spectators", () => {
  const room = (playing: boolean, visibility: string, team: 0 | null) => ({ playing, visibility, players: [{ id: "a", team: 0 as const }, { id: "b", team }] });

  it("goes back to the room's lobby once the match is over", () => {
    expect(benchedAfterMatch(room(false, "public", null), "b")).toBe(true);
    expect(benchedAfterMatch(room(false, "public", 0), "b")).toBe(false);
  });

  it("stays on during a match, in a quick match's room, and when it has no room", () => {
    expect(benchedAfterMatch(room(true, "public", null), "b")).toBe(false);
    expect(benchedAfterMatch(room(false, "matched", null), "b")).toBe(false);
    expect(benchedAfterMatch(null, "b")).toBe(false);
    expect(benchedAfterMatch(room(false, "public", null), "c")).toBe(false);
  });
});
