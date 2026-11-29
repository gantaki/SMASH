import { useState } from "react";
import { getChampion, type ChampionId } from "@smash/content";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";

export interface LobbyProps {
  champion: ChampionId;
  online: OnlineRoomHandle;
}

/** WebRTC P2P room lobby: create or join by 4-char /r/CODE link, pick champion, ready up. Lives in the menu's play bar. */
export function Lobby({ champion, online }: LobbyProps) {
  const [codeInput, setCodeInput] = useState("");
  const [copied, setCopied] = useState(false);

  const shareUrl = online.code ? `${location.origin}/r/${online.code}` : "";

  const copyLink = () => {
    if (!shareUrl || !navigator.clipboard) return;
    void navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="lobby">
      {!online.code ? (
        <>
          <button className="go big" onClick={() => online.createRoom(champion)}>
            Create room
          </button>
          <div className="lobby-join">
            <input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Room code"
              maxLength={4}
              aria-label="Room code"
            />
            <button className="ghost" onClick={() => online.joinRoom(codeInput, champion)} disabled={codeInput.trim().length !== 4}>
              Join
            </button>
          </div>
          <p className="play-note">You play directly, over a link, no server</p>
        </>
      ) : (
        <>
          <div className="lobby-head">
            <span>Room</span>
            <b>{online.code}</b>
          </div>
          <p className={`net-status ${online.status}`}>
            {online.status === "waiting" && "Waiting for an opponent: send a friend the link"}
            {online.status === "connected" && `Opponent connected${online.pingMs !== null ? ` · ${online.pingMs} ms` : ""}`}
            {online.status === "disconnected" && "Opponent disconnected"}
          </p>
          <ul className="players">
            <li className="ally">
              <span>
                {online.me.name} · {getChampion(online.me.champion).name}
              </span>
              <i className={online.me.ready ? "ready" : ""}>{online.me.ready ? "ready" : online.role === "host" ? "you, host" : "you"}</i>
            </li>
            {online.opponent && (
              <li className="enemy">
                <span>
                  {online.opponent.name} · {getChampion(online.opponent.champion).name}
                </span>
                <i className={online.opponent.ready ? "ready" : ""}>{online.opponent.ready ? "ready" : online.role === "guest" ? "host" : "picking"}</i>
              </li>
            )}
          </ul>
          <div className="lobby-actions">
            <button className="ghost copy-btn" onClick={copyLink}>
              {copied ? "Copied" : "Copy link"}
            </button>
            <button className="ghost" onClick={online.leaveRoom}>
              Leave
            </button>
          </div>
          <p className="share">{shareUrl}</p>
          {online.status === "connected" && (
            <>
              <button className="go big" aria-pressed={online.me.ready} onClick={() => online.setReady(!online.me.ready)}>
                {online.me.ready ? "Not ready" : "Ready"}
              </button>
              <p className="play-note">The match starts when both are ready</p>
            </>
          )}
        </>
      )}
      {online.error && <p className="net-status disconnected">{online.error}</p>}
    </div>
  );
}
