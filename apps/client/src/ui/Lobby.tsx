import { useState } from "react";
import { BOT_DIFFICULTIES, type BotDifficulty } from "@smash/content";
import type { ChampionPick, OnlineMode } from "@smash/protocol";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { t, tKey } from "../i18n/t.ts";
import { pickName } from "./menuParts.tsx";

export interface LobbyProps {
  champion: ChampionPick;
  online: OnlineRoomHandle;
  /** Co-op: how well the bots play (the host's pick). */
  difficulty: BotDifficulty;
  onDifficulty(d: BotDifficulty): void;
  difficultyLabels: Record<BotDifficulty, string>;
}

const ROOM_MODES: readonly { id: OnlineMode; label: string; title: string }[] = [
  { id: "duel", label: tKey("1v1"), title: tKey("You against your friend") },
  { id: "coop", label: tKey("2v2 vs bots"), title: tKey("You and your friend together against two bots") },
];

/**
 * Online room lobby (on the game server, or a P2P room with ?p2p=1): pick what the room plays (a duel, or both players against two bots), create or join by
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
      <div className="levels arenas" role="group" aria-label={t("Room mode")}>
        {ROOM_MODES.map((m) => (
          <button key={m.id} aria-pressed={online.mode === m.id} title={t(m.title)} disabled={!canPick} onClick={() => online.setMode(m.id)}>
            {t(m.label)}
          </button>
        ))}
      </div>
      {coop && canPick && (
        <div className="levels arenas" role="group" aria-label={t("Bot difficulty")}>
          {BOT_DIFFICULTIES.map((d) => (
            <button key={d} aria-pressed={difficulty === d} onClick={() => onDifficulty(d)}>
              {difficultyLabels[d]}
            </button>
          ))}
        </div>
      )}
    </>
  );

  // A P2P room's link keeps the friend on P2P too (App.tsx: the server is the default).
  const shareUrl = online.code ? `${location.origin}/r/${online.code}${online.transport === "p2p" ? "?p2p=1" : ""}` : "";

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
            {t("Create room")}
          </button>
          <div className="lobby-join">
            <input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder={t("Room code")}
              maxLength={4}
              aria-label={t("Room code")}
            />
            <button className="ghost" onClick={() => online.joinRoom(codeInput, champion)} disabled={codeInput.trim().length !== 4}>
              {t("Join")}
            </button>
          </div>
          <p className="play-note">
            {coop ? t("You and a friend against two bots, over a link, no server") : t("You play directly, over a link, no server")}
          </p>
        </>
      ) : (
        <>
          <div className="lobby-head">
            <span>{t("Room")}</span>
            <b>{online.code}</b>
          </div>
          <p className={`net-status ${online.status}`}>
            {online.status === "waiting" && (coop ? t("Waiting for a team-mate: send a friend the link") : t("Waiting for an opponent: send a friend the link"))}
            {online.reconnecting && t("Connection lost. Reconnecting…")}
            {!online.reconnecting && online.status === "connected" && online.opponent?.awayUntil !== undefined &&
              (coop ? t("Team-mate lost the connection: waiting for them") : t("Opponent lost the connection: waiting for them"))}
            {!online.reconnecting && online.status === "connected" && online.opponent?.awayUntil === undefined &&
              (coop ? t("Team-mate connected") : t("Opponent connected")) + (online.pingMs !== null ? ` · ${t("{{ms}} ms", { ms: online.pingMs })}` : "")}
            {online.status === "disconnected" && (coop ? t("Team-mate disconnected") : t("Opponent disconnected"))}
          </p>
          {modePicker}
          <ul className="players">
            <li className="ally">
              <span>
                {online.me.name} · {pickName(online.me.champion)}
              </span>
              <i className={online.me.ready ? "ready" : ""}>{online.me.ready ? t("ready") : online.role === "host" ? t("you, host") : t("you")}</i>
            </li>
            {online.opponent && (
              <li className={coop ? "ally" : "enemy"}>
                <span>
                  {online.opponent.name} · {pickName(online.opponent.champion)}
                </span>
                <i className={online.opponent.ready ? "ready" : ""}>{online.opponent.ready ? t("ready") : online.role === "guest" ? t("host") : t("picking")}</i>
              </li>
            )}
          </ul>
          <div className="lobby-actions">
            <button className="ghost copy-btn" onClick={copyLink}>
              {copied ? t("Copied") : t("Copy link")}
            </button>
            <button className="ghost" onClick={online.leaveRoom}>
              {t("Leave")}
            </button>
          </div>
          <p className="share">{shareUrl}</p>
          {online.status === "connected" && (
            <>
              <button className="go big" aria-pressed={online.me.ready} onClick={() => online.setReady(!online.me.ready)}>
                {online.me.ready ? t("Not ready") : t("Ready")}
              </button>
              <p className="play-note">
                {coop ? t("Together against two bots: the match starts when both are ready") : t("The match starts when both are ready")}
              </p>
            </>
          )}
        </>
      )}
      {online.error && <p className="net-status disconnected">{t(online.error.text, online.error.vars)}</p>}
    </div>
  );
}
