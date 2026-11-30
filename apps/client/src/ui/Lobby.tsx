import { useState } from "react";
import { BOT_DIFFICULTIES, getChampion, type BotDifficulty, type ChampionId } from "@smash/content";
import type { OnlineMode } from "@smash/protocol";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";

export interface LobbyProps {
  champion: ChampionId;
  online: OnlineRoomHandle;
  /** Co-op: how well the bots play (the host's pick). */
  difficulty: BotDifficulty;
  onDifficulty(d: BotDifficulty): void;
  difficultyLabels: Record<BotDifficulty, string>;
}

const ROOM_MODES: readonly { id: OnlineMode; label: string; title: string }[] = [
  { id: "duel", label: "1v1", title: "You against your friend" },
  { id: "coop", label: "2v2 vs bots", title: "You and your friend together against two bots" },
];

/**
 * WebRTC P2P room lobby: pick what the room plays (a duel, or both players against two bots), create or join by
 * 4-char /r/CODE link, pick champion, ready up. Lives in the menu's play bar.
 */
export function Lobby({ champion, online, difficulty, onDifficulty, difficultyLabels }: LobbyProps) {
  const [codeInput, setCodeInput] = useState("");
  const [copied, setCopied] = useState(false);
  // The host picks what the room plays; its guest sees the pick.
  const canPick = !online.code || online.role === "host";
  const coop = online.mode === "coop";

  const modePicker = (
    <>
      <div className="levels arenas" role="group" aria-label="Room mode">
        {ROOM_MODES.map((m) => (
          <button key={m.id} aria-pressed={online.mode === m.id} title={m.title} disabled={!canPick} onClick={() => online.setMode(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      {coop && canPick && (
        <div className="levels arenas" role="group" aria-label="Bot difficulty">
          {BOT_DIFFICULTIES.map((d) => (
            <button key={d} aria-pressed={difficulty === d} onClick={() => onDifficulty(d)}>
              {difficultyLabels[d]}
            </button>
          ))}
        </div>
      )}
    </>
  );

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
          {modePicker}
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
          <p className="play-note">
            {coop ? "You and a friend against two bots, over a link, no server" : "You play directly, over a link, no server"}
          </p>
        </>
      ) : (
        <>
          <div className="lobby-head">
            <span>Room</span>
            <b>{online.code}</b>
          </div>
          <p className={`net-status ${online.status}`}>
            {online.status === "waiting" && `Waiting for a${coop ? " team-mate" : "n opponent"}: send a friend the link`}
            {online.status === "connected" && `${coop ? "Team-mate" : "Opponent"} connected${online.pingMs !== null ? ` · ${online.pingMs} ms` : ""}`}
            {online.status === "disconnected" && `${coop ? "Team-mate" : "Opponent"} disconnected`}
          </p>
          {modePicker}
          <ul className="players">
            <li className="ally">
              <span>
                {online.me.name} · {getChampion(online.me.champion).name}
              </span>
              <i className={online.me.ready ? "ready" : ""}>{online.me.ready ? "ready" : online.role === "host" ? "you, host" : "you"}</i>
            </li>
            {online.opponent && (
              <li className={coop ? "ally" : "enemy"}>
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
              <p className="play-note">
                {coop ? "Together against two bots: the match starts when both are ready" : "The match starts when both are ready"}
              </p>
            </>
          )}
        </>
      )}
      {online.error && <p className="net-status disconnected">{online.error}</p>}
    </div>
  );
}
