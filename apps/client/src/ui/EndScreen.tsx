import { useState } from "react";
import { getChampion, playableChampions, score as scoreRules, type BotDifficulty, type ChampionId } from "@smash/content";
import type { SummaryRow } from "@smash/sim";
import type { MatchSummary } from "../game/Game.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { LOGO, PORTRAITS, TILES } from "./art.ts";
import { CHAMPION_EMBLEMS } from "./icons.ts";
import type { PlayMode } from "./Menu.tsx";

const DIFFICULTY_NAMES: Record<BotDifficulty, string> = {
  easy: "easy",
  normal: "normal",
  hard: "hard",
};

export interface EndScreenProps {
  won: boolean;
  /** "us : them". */
  score: [number, number];
  /** The match score, one row a champion. */
  summary: MatchSummary;
  mode: PlayMode;
  difficulty: BotDifficulty;
  /** The champion picked for the rematch. */
  champion: ChampionId;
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
  mode,
  difficulty,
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
  const picked = getChampion(champion);
  const onlineConnected = onlineRole !== null && online.status === "connected";
  const canPick = !onlineRole || onlineConnected;
  // The champion the viewer fought with, not the one picked for the rematch.
  const played = summary.rows.find((r) => r.slot === summary.viewerSlot)?.champion ?? champion;
  const portrait = PORTRAITS[played];

  // The other player: a team-mate in co-op, the opponent in a duel.
  const peer = onlineCoop ? "team-mate" : "opponent";
  const modeLabel = onlineRole
    ? onlineCoop
      ? "online 2v2 vs bots (P2P)"
      : "online 1v1 (P2P)"
    : mode === "duel2"
      ? `2v2 · bot (${DIFFICULTY_NAMES[difficulty]})`
      : `bot (${DIFFICULTY_NAMES[difficulty]})`;

  return (
    <div className="screen end-screen" style={{ "--c": getChampion(played).color } as React.CSSProperties}>
      <img className="end-logo" src={LOGO} alt="SMASH" draggable={false} />
      {portrait && <img className="end-portrait" src={portrait} alt="" draggable={false} />}

      <div className="end-body">
        <h1 className={won ? "end-title won" : "end-title lost"}>{won ? "Victory" : "Defeat"}</h1>
        <div className="end-score" aria-label={`Score ${score[0]} to ${score[1]}`}>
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
        <p className="sub end-sub">{modeLabel}</p>

        {onlineRole && online.status !== "connected" && <p className="keys warn">The {peer} left the room.</p>}

        {picking && canPick ? (
          <div className="end-pick">
            <div className="end-pick-head">
              <span>Champion for the rematch</span>
              <b>
                {picked.name} · {picked.role}
              </b>
            </div>
            <div className="champs end-champs" role="group" aria-label="Champion for the rematch">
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
            </div>
          </div>
        ) : (
          <ScoreTable rows={rows} viewerSlot={summary.viewerSlot} viewerTeam={summary.viewerTeam} />
        )}

        {onlineConnected && (
          <ul className="players end-players">
            <li className="ally">
              <span>
                {online.me.name} · {picked.name}
              </span>
              <i className={online.rematchState.mine ? "ready" : ""}>{online.rematchState.mine ? "ready for a rematch" : "picking"}</i>
            </li>
            {online.opponent && (
              <li className={onlineCoop ? "ally" : "enemy"}>
                <span>
                  {online.opponent.name} · {getChampion(online.opponent.champion).name}
                </span>
                <i className={online.rematchState.theirs ? "ready" : ""}>{online.rematchState.theirs ? "ready for a rematch" : "picking"}</i>
              </li>
            )}
          </ul>
        )}

        <div className="end-actions">
          <button className="ghost" onClick={onMenu}>
            Menu
          </button>
          {canPick && (
            <button className="ghost" aria-pressed={picking} onClick={() => setPicking((v) => !v)}>
              {picking ? "Back to score" : `Change champion`}
            </button>
          )}
          {onlineRole ? (
            onlineConnected && (
              <button className="go" aria-pressed={online.rematchState.mine} onClick={onToggleOnlineRematch}>
                {online.rematchState.mine
                  ? "Cancel"
                  : online.rematchState.theirs
                    ? `${onlineCoop ? "Team-mate" : "Opponent"} is waiting: Rematch!`
                    : "Rematch"}
              </button>
            )
          ) : (
            <button className="go" onClick={onRematch}>
              Rematch
            </button>
          )}
        </div>

        {onlineConnected && online.rematchState.mine && <p className="play-note end-note">Waiting for the {peer} to confirm…</p>}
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
    <div className="end-rounds" role="group" aria-label="Score of the match or of one round">
      <button className="match" aria-pressed={selected === null} onClick={() => onSelect(null)}>
        Match
      </button>
      {summary.rounds.map((w, i) => {
        const result = w === -1 ? "draw" : w === summary.viewerTeam ? "won" : "lost";
        // A round with no table of its own (a summary from before they were kept) is only a chip.
        const has = !!summary.roundRows[i]?.length;
        return (
          <button key={i} className={result} aria-pressed={selected === i} disabled={!has} onClick={() => onSelect(i)}>
            R{i + 1} {result}
          </button>
        );
      })}
    </div>
  );
}

const per = (n: number, what: string) => (n === 1 ? what : `${n} × ${what}`);
/** The score's formula, from the weights in content. */
const SCORE_FORMULA = [
  per(scoreRules.perDamage, "damage"),
  per(scoreRules.perProtection, "protection"),
  `${scoreRules.perControlSecond} a second of control`,
  `${scoreRules.perKill} a kill`,
].join(" + ");

const CROWN = (
  <svg viewBox="0 0 24 16" aria-hidden="true">
    <path d="M2 14 L1 3 L7 8 L12 1 L17 8 L23 3 L22 14 Z" />
  </svg>
);

/** The match score (or one round's): one compact row a champion, the viewer's team first, the MVP marked (GAME_DESIGN §2 "Match score"). */
function ScoreTable({ rows, viewerSlot, viewerTeam }: { rows: readonly SummaryRow[]; viewerSlot: number; viewerTeam: 0 | 1 }) {
  if (!rows.length) return null;
  const teams = [rows.filter((r) => r.team === viewerTeam), rows.filter((r) => r.team !== viewerTeam)];
  return (
    <div className="score-scroll">
      <table className="score-table">
        <thead>
          <tr>
            <th>Player</th>
            <th title="Kills / deaths">K/D</th>
            <th title="Damage dealt to enemy champions">Damage</th>
            <th title="Healing on yourself and allies, plus damage your shields, guards and stances took off a hit">Protection</th>
            <th title="Seconds of control on enemies; a slow counts for less than a stun">Control</th>
            <th title={SCORE_FORMULA}>Score</th>
          </tr>
        </thead>
        {teams.map((team, t) => (
          <tbody key={t} className={t === 0 ? "ally" : "enemy"}>
            {team.map((r) => {
              const ch = getChampion(r.champion);
              const tile = TILES[r.champion];
              return (
                <tr key={r.unit} className={r.slot === viewerSlot ? "me" : undefined} style={{ "--c": ch.color } as React.CSSProperties}>
                  <td>
                    <span className="score-who">
                      <span className="score-face">{tile ? <img src={tile} alt="" draggable={false} /> : null}</span>
                      {ch.name}
                      {r.slot === viewerSlot && <i>you</i>}
                      {r.mvp && <b className="mvp">{CROWN}MVP</b>}
                    </span>
                  </td>
                  <td>
                    {r.kills}/{r.deaths}
                  </td>
                  <td>{Math.round(r.damage)}</td>
                  <td>{Math.round(r.protection)}</td>
                  <td>{r.control.toFixed(1)} s</td>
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
