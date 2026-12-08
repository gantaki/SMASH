// The quick match's splash (ADR 0057): who was matched, team by team, the arena drawn, and the seconds until the match
// starts. Shown from the server's matchFound until its matchStart; a match called off takes it away.

import { useEffect, useState } from "react";
import { getChampion } from "@smash/content";
import type { PlayerId, RoomState } from "@smash/protocol";
import { arenaName } from "../i18n/content.ts";
import { t } from "../i18n/t.ts";
import { ARENA_THUMBS, TILES } from "./art.ts";
import { sizeLabel } from "./menuParts.tsx";

export function MatchFound({ room, myId, until }: { room: RoomState; myId: PlayerId | null; until: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(id);
  }, []);
  const myTeam = room.players.find((p) => p.id === myId)?.team ?? 0;
  const side = (mine: boolean) => room.players.filter((p) => p.team !== null && (p.team === myTeam) === mine);
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <div className="screen match-found" role="status" aria-live="assertive">
      <div className="found-card">
        <p className="eyebrow">
          {t("Quick match")} · {sizeLabel(room.format.size)}
        </p>
        <h1>{t("Match found")}</h1>
        <div className="found-teams">
          <FoundSide players={side(true)} myId={myId} ally />
          <span className="vs">VS</span>
          <FoundSide players={side(false)} myId={myId} ally={false} />
        </div>
        <div className="found-arena" style={{ backgroundImage: `url(${ARENA_THUMBS[room.arena]})` }}>
          <b>{arenaName(room.arena)}</b>
        </div>
        <p className="found-count">{seconds > 0 ? t("Starts in {{n}}", { n: seconds }) : t("Starting…")}</p>
      </div>
    </div>
  );
}

function FoundSide({ players, myId, ally }: { players: RoomState["players"]; myId: PlayerId | null; ally: boolean }) {
  return (
    <div className={ally ? "found-side ally" : "found-side foe"}>
      {players.map((p) => {
        const tile = TILES[p.champion];
        return (
          <div key={p.id} className={p.id === myId ? "found-player me" : "found-player"} style={{ "--c": getChampion(p.champion).color } as React.CSSProperties}>
            <span className="seat-face">{tile && <img src={tile} alt="" draggable={false} />}</span>
            <b>{p.name}</b>
            <small>{getChampion(p.champion).name}</small>
          </div>
        );
      })}
    </div>
  );
}
