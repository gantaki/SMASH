import { useState } from "react";
import { getChampion, playableChampions, score as scoreRules } from "@smash/content";
import { RANDOM_PICK, type ChampionPick } from "@smash/protocol";
import type { SummaryRow } from "@smash/sim";
import type { MatchSummary } from "../game/Game.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { championRole } from "../i18n/content.ts";
import { fixed, t, tKey } from "../i18n/t.ts";
import { LOGO, PORTRAITS, TILES } from "./art.ts";
import { CHAMPION_EMBLEMS } from "./icons.ts";
import { pickedChampion } from "../net/championPick.ts";
import { RandomChampTile, pickName } from "./menuParts.tsx";

export interface EndScreenProps {
  won: boolean;
  /** "us : them". */
  score: [number, number];
  /** The match score, one row a champion. */
  summary: MatchSummary;
  /** What was played, as the line under the score says it (App's `matchLabel`). */
  label: string;
  /** The champion picked for the rematch, or the random pick. */
  champion: ChampionPick;
  onlineRole: "host" | "guest" | null;
  /** Online: the two players were a team against bots. */
  onlineCoop: boolean;
  online: OnlineRoomHandle;
  onChampion(id: string): void;
  onRematch(): void;
  onToggleOnlineRematch(): void;
  onMenu(): void;
}

/**
 * Post-match screen (ART_STYLE §7): the viewer's champion beside the result, the rounds, the match score, and
 * Menu / Change champion / Rematch. The champion picker for the rematch opens from its button.
 */
export function EndScreen({
  won,
  score,
  summary,
  label,
  champion,
  onlineRole,
  onlineCoop,
  online,
  onChampion,
  onRematch,
  onToggleOnlineRematch,
  onMenu,
}: EndScreenProps) {
  const [picking, setPicking] = useState(false);
  /** Which table is shown: the whole match (null, what the screen opens on) or one round. */
  const [round, setRound] = useState<number | null>(null);
  const rows = round === null ? summary.rows : (summary.roundRows[round] ?? summary.rows);
  const picked = pickedChampion(champion);
  const onlineConnected = onlineRole !== null && online.status === "connected";
  const canPick = !onlineRole || onlineConnected;
  // The champion the viewer fought with, not the one picked for the rematch.
  const played = summary.rows.find((r) => r.slot === summary.viewerSlot)?.champion ?? picked?.id;
  const portrait = played ? PORTRAITS[played] : undefined;

  // A server room: everyone who played, from its seats (a 2v2 or a 3v3 has more than one other player).
  const room = online.lobby?.room ?? null;
  const myTeam = room?.players.find((p) => p.id === online.lobby?.myId)?.team ?? null;
  const others = room ? room.players.filter((p) => p.team !== null && p.id !== online.lobby?.myId) : [];
  const { asking, seated } = online.rematchState;
  const counted = asking !== undefined && seated !== undefined && seated > 2 ? ` (${asking}/${seated})` : "";

  return (
    <div className="screen end-screen" style={{ "--c": played ? getChampion(played).color : "var(--gold)" } as React.CSSProperties}>
      <img className="end-logo" src={LOGO} alt="SMASH" draggable={false} />
      {portrait && <img className="end-portrait" src={portrait} alt="" draggable={false} />}

      <div className="end-body">
        <h1 className={won ? "end-title won" : "end-title lost"}>{won ? t("Victory") : t("Defeat")}</h1>
        <div className="end-score" aria-label={t("Score {{us}} to {{them}}", { us: score[0], them: score[1] })}>
          <b className="us">{score[0]}</b>
          <span>:</span>
          <b className="them">{score[1]}</b>
        </div>
        <RoundStrip
          summary={summary}
          selected={round}
          onSelect={(r) => {
            setRound(r);
            setPicking(false);
          }}
        />
        <p className="sub end-sub">{label}</p>

        {onlineRole && online.status !== "connected" && <p className="keys warn">{onlineCoop ? t("The team-mate left the room.") : t("The opponent left the room.")}</p>}

        {picking && canPick ? (
          <div className="end-pick">
            <div className="end-pick-head">
              <span>{t("Champion for the rematch")}</span>
              <b>
                {picked ? `${picked.name} · ${championRole(picked)}` : t("Random")}
              </b>
            </div>
            <div className="champs end-champs" role="group" aria-label={t("Champion for the rematch")}>
              {playableChampions.map((ch) => {
                const tile = TILES[ch.id];
                return (
                  <button
                    key={ch.id}
                    className="champ"
                    aria-pressed={ch.id === champion}
                    style={{ "--c": ch.color } as React.CSSProperties}
                    onClick={() => {
                      onChampion(ch.id);
                      setPicking(false);
                    }}
                  >
                    <span className="champ-face">
                      {tile ? (
                        <img src={tile} alt="" draggable={false} />
                      ) : (
                        <svg
                          viewBox="0 0 48 48"
                          aria-hidden="true"
                          dangerouslySetInnerHTML={{
                            __html: CHAMPION_EMBLEMS[ch.id] ?? "",
                          }}
                        />
                      )}
                    </span>
                    {ch.name}
                  </button>
                );
              })}
              <RandomChampTile
                pressed={champion === RANDOM_PICK}
                onPick={() => {
                  onChampion(RANDOM_PICK);
                  setPicking(false);
                }}
              />
            </div>
          </div>
        ) : (
          <ScoreTable rows={rows} viewerSlot={summary.viewerSlot} viewerTeam={summary.viewerTeam} />
        )}

        {onlineConnected && (
          <ul className="players end-players">
            <li className="ally">
              <span>
                {online.me.name} · {pickName(champion)}
              </span>
              <i className={online.rematchState.mine ? "ready" : ""}>{online.rematchState.mine ? t("ready for a rematch") : t("picking")}</i>
            </li>
            {room
              ? others.map((p) => (
                  <li key={p.id} className={p.team === myTeam ? "ally" : "enemy"}>
                    <span>
                      {p.name} · {pickName(p.champion)}
                    </span>
                    <i className={p.rematch ? "ready" : ""}>{p.rematch ? t("ready for a rematch") : t("picking")}</i>
                  </li>
                ))
              : online.opponent && (
                  <li className={onlineCoop ? "ally" : "enemy"}>
                    <span>
                      {online.opponent.name} · {pickName(online.opponent.champion)}
                    </span>
                    <i className={online.rematchState.theirs ? "ready" : ""}>{online.rematchState.theirs ? t("ready for a rematch") : t("picking")}</i>
                  </li>
                )}
          </ul>
        )}

        <div className="end-actions">
          <button className="ghost" onClick={onMenu}>
            {t("Menu")}
          </button>
          {canPick && (
            <button className="ghost" aria-pressed={picking} onClick={() => setPicking((v) => !v)}>
              {picking ? t("Back to score") : t("Change champion")}
            </button>
          )}
          {onlineRole ? (
            onlineConnected && (
              // Held while the connection is being taken back: the server would not hear it.
              <button className="go" aria-pressed={online.rematchState.mine} disabled={online.reconnecting} onClick={onToggleOnlineRematch}>
                {online.rematchState.mine
                  ? t("Cancel") + counted
                  : online.rematchState.theirs
                    ? others.length > 1
                      ? t("Everyone is waiting: Rematch!")
                      : onlineCoop
                        ? t("Team-mate is waiting: Rematch!")
                        : t("Opponent is waiting: Rematch!")
                    : t("Rematch") + counted}
              </button>
            )
          ) : (
            <button className="go" onClick={onRematch}>
              {t("Rematch")}
            </button>
          )}
        </div>

        {onlineConnected && online.rematchState.mine && (
          <p className="play-note end-note">{others.length > 1 ? t("Waiting for the others to confirm…") : onlineCoop ? t("Waiting for the team-mate to confirm…") : t("Waiting for the opponent to confirm…")}</p>
        )}
      </div>
    </div>
  );
}

/**
 * One chip a round (won, lost, or a draw that was replayed), after a chip for the whole match: each picks which table
 * is shown. The match is picked when the screen opens.
 */
function RoundStrip({ summary, selected, onSelect }: { summary: MatchSummary; selected: number | null; onSelect(round: number | null): void }) {
  if (!summary.rounds.length) return null;
  return (
    <div className="end-rounds" role="group" aria-label={t("Score of the match or of one round")}>
      <button className="match" aria-pressed={selected === null} onClick={() => onSelect(null)}>
        {t("Match")}
      </button>
      {summary.rounds.map((w, i) => {
        const result = w === -1 ? "draw" : w === summary.viewerTeam ? "won" : "lost";
        // A round with no table of its own (a summary from before they were kept) is only a chip.
        const has = !!summary.roundRows[i]?.length;
        return (
          <button key={i} className={result} aria-pressed={selected === i} disabled={!has} onClick={() => onSelect(i)}>
            {t(ROUND_CHIPS[result], { n: i + 1 })}
          </button>
        );
      })}
    </div>
  );
}

/** A round's chip: its number and how it went for the viewer. */
const ROUND_CHIPS = { won: tKey("R{{n}} won"), lost: tKey("R{{n}} lost"), draw: tKey("R{{n}} draw") } as const;

const per = (n: number, what: string) => (n === 1 ? what : `${n} × ${what}`);
/** The score's formula, from the weights in content, in the language in force. */
const scoreFormula = (): string =>
  [
    per(scoreRules.perDamage, t("damage")),
    per(scoreRules.perProtection, t("protection")),
    t("{{n}} a second of control", { n: scoreRules.perControlSecond }),
    t("{{n}} a kill", { n: scoreRules.perKill }),
  ].join(" + ");

const CROWN = (
  <svg viewBox="0 0 24 16" aria-hidden="true">
    <path d="M2 14 L1 3 L7 8 L12 1 L17 8 L23 3 L22 14 Z" />
  </svg>
);

/** The match score (or one round's): one compact row a champion, the viewer's team first, the MVP marked (docs/GAME_DESIGN.md §2 "Match score"). */
function ScoreTable({ rows, viewerSlot, viewerTeam }: { rows: readonly SummaryRow[]; viewerSlot: number; viewerTeam: 0 | 1 }) {
  if (!rows.length) return null;
  const teams = [rows.filter((r) => r.team === viewerTeam), rows.filter((r) => r.team !== viewerTeam)];
  return (
    <div className="score-scroll">
      <table className="score-table">
        <thead>
          <tr>
            <th>{t("Player")}</th>
            <th title={t("Kills / deaths")}>{t("K/D")}</th>
            <th title={t("Damage dealt to enemy champions")}>{t("Damage")}</th>
            <th title={t("Healing on yourself and allies, plus damage your shields, guards and stances took off a hit")}>{t("Protection")}</th>
            <th title={t("Seconds of control on enemies; a slow counts for less than a stun")}>{t("Control")}</th>
            <th title={scoreFormula()}>{t("Score")}</th>
          </tr>
        </thead>
        {teams.map((team, side) => (
          <tbody key={side} className={side === 0 ? "ally" : "enemy"}>
            {team.map((r) => {
              const ch = getChampion(r.champion);
              const tile = TILES[r.champion];
              return (
                <tr key={r.unit} className={r.slot === viewerSlot ? "me" : undefined} style={{ "--c": ch.color } as React.CSSProperties}>
                  <td>
                    <span className="score-who">
                      <span className="score-face">{tile ? <img src={tile} alt="" draggable={false} /> : null}</span>
                      {ch.name}
                      {r.slot === viewerSlot && <i>{t("you")}</i>}
                      {r.mvp && <b className="mvp">{CROWN}MVP</b>}
                    </span>
                  </td>
                  <td>
                    {r.kills}/{r.deaths}
                  </td>
                  <td>{Math.round(r.damage)}</td>
                  <td>{Math.round(r.protection)}</td>
                  <td>{t("{{n}} s", { n: fixed(r.control, 1) })}</td>
                  <td className={r.mvp ? "score-total top" : "score-total"}>{r.score}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
