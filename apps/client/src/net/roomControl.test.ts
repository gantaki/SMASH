import { expect, it, vi } from "vitest";
import type { PeerControlMessage } from "@smash/protocol";
import { bindRoomControl } from "./roomControl.ts";

function setup() {
  const room = {
    onControl: vi.fn<(fn: (msg: PeerControlMessage, id: string) => void) => () => void>(),
    onPeerLeave: vi.fn<(fn: (id: string) => void) => () => void>(),
  };
  const lobby = {
    currentRoom: vi.fn<() => typeof room | null>(() => room),
    opponentId: vi.fn<() => string | undefined>(() => "opponent"),
    onMessage: vi.fn(),
    onLeave: vi.fn(),
  };
  bindRoomControl(room, lobby);
  return { lobby, control: room.onControl.mock.calls[0]![0], leave: room.onPeerLeave.mock.calls[0]![0] };
}

it("only the opponent's leave packet or transport disconnect ends the duel", () => {
  const { control, leave, lobby } = setup();
  control({ t: "leave" }, "visitor");
  leave("visitor");
  expect(lobby.onLeave).not.toHaveBeenCalled();
  control({ t: "leave" }, "opponent");
  expect(lobby.onLeave).toHaveBeenCalledTimes(1);
  leave("opponent");
  expect(lobby.onLeave).toHaveBeenCalledTimes(2);
});

it("ignores a pending match start and ready state from the room left for local play", () => {
  const { control, leave, lobby } = setup();
  lobby.currentRoom.mockReturnValue(null);
  control({ t: "state", name: "Peer", champion: "grakk", ready: true }, "opponent");
  control({ t: "matchStart", matchId: 1, seed: 1, champions: ["pyra", "grakk"] }, "opponent");
  leave("opponent");
  expect(lobby.onMessage).not.toHaveBeenCalled();
  expect(lobby.onLeave).not.toHaveBeenCalled();
});

it("accepts the initial greeting and the selected opponent's readiness", () => {
  const { control, lobby } = setup();
  lobby.opponentId.mockReturnValueOnce(undefined);
  control({ t: "hello", name: "Peer", champion: "pyra", ready: false, wantsHost: false }, "opponent");
  const ready = { t: "state", name: "Peer", champion: "pyra", ready: true } as const;
  control(ready, "visitor");
  control(ready, "opponent");
  expect(lobby.onMessage).toHaveBeenCalledTimes(2);
  expect(lobby.onMessage).toHaveBeenLastCalledWith(ready, "opponent");
});
