import type { PeerControlMessage } from "@smash/protocol";
import type { P2PRoom } from "./p2p.ts";

type ControlChannel = Pick<P2PRoom, "onControl" | "onPeerLeave">;
type LobbyMessage = Exclude<PeerControlMessage, { t: "leave" }>;

/** Apply room events only to the current two-peer room. Both ways to leave use the same opponent check. */
export function bindRoomControl(room: ControlChannel, lobby: {
  currentRoom(): ControlChannel | null;
  opponentId(): string | undefined;
  onLeave(): void;
  onMessage(msg: LobbyMessage, fromId: string): void;
}): void {
  const onLeave = (fromId: string) => {
    if (room === lobby.currentRoom() && fromId === lobby.opponentId()) lobby.onLeave();
  };
  room.onPeerLeave(onLeave);
  room.onControl((msg, fromId) => {
    if (typeof msg !== "object" || msg === null) return;
    if (msg.t === "leave") return onLeave(fromId);
    if (room !== lobby.currentRoom()) return;
    const opponent = lobby.opponentId();
    if (opponent !== undefined && fromId !== opponent) return;
    if (opponent === undefined && msg.t !== "hello" && msg.t !== "state") return;
    lobby.onMessage(msg, fromId);
  });
}
