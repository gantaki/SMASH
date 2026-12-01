import { getChampion, playableChampions, score as scoreRules, type BotDifficulty, type ChampionId } from "@smash/content";
import type { MatchSummary } from "../game/Game.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { TILES } from "./art.ts";
import { CHAMPION_EMBLEMS } from "./icons.ts";
import type { PlayMode } from "./Menu.tsx";

const DIFFICULTY_NAMES: Record<BotDifficulty, string> = { easy: "easy", normal: "normal", hard: "hard" };

export interface EndScreenProps {
  won: boolean;
  score: [number, number];
  /** The match score, one row a champion. */
  summary: MatchSummary;
  mode: PlayMode;
  difficulty: BotDifficulty;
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

/** Post-match screen: score, hero swap for rematch (offline & online), and rematch / menu actions. */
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
  const picked = getChampion(champion);
  const onlineConnected = onlineRole !== null && online.status === "connected";
  const showPicker = !onlineRole || onlineConnected;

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
    <div className="screen">
      <div className="panel end" style={{ "--c": picked.color } as React.CSSProperties}>
        <h1 style={{ color: won ? "var(--ally)" : "var(--foe)" }}>{won ? "Victory" : "Defeat"}</h1>
        <p className="sub">
          Score {score[0]} : {score[1]} · {modeLabel}
        </p>

        <ScoreTable summary={summary} />

        {onlineRole && online.status !== "connected" && <p className="keys warn">The {peer} left the room.</p>}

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

        {showPicker && (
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
                    onClick={() => onChampion(ch.id)}
                  >
                    <span className="champ-face">
                      {tile ? (
                        <img src={tile} alt="" draggable={false} />
                      ) : (
                        <svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CHAMPION_EMBLEMS[ch.id] ?? "" }} />
                      )}
                    </span>
                    {ch.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="row">
          {onlineRole ? (
            <>
              {onlineConnected && (
                <button className="go" aria-pressed={online.rematchState.mine} onClick={onToggleOnlineRematch}>
                  {online.rematchState.mine
                    ? "Cancel"
                    : online.rematchState.theirs
                      ? `${onlineCoop ? "Team-mate" : "Opponent"} is waiting: Rematch!`
                      : "Rematch"}
                </button>
              )}
              <button className="ghost" onClick={onMenu}>
                Back to menu
              </button>
            </>
          ) : (
            <>
              <button className="go" onClick={onRematch}>
                Rematch
              </button>
              <button className="ghost" onClick={onMenu}>
                Back to menu
              </button>
            </>
          )}
        </div>

        {onlineConnected && online.rematchState.mine && <p className="play-note end-note">Waiting for the {peer} to confirm…</p>}
      </div>
    </div>
  );
}

/** The match score: one compact row a champion, the viewer's team first, the MVP marked (GAME_DESIGN §2 "Match score"). */
function ScoreTable({ summary }: { summary: MatchSummary }) {
  const { rows, viewerSlot, viewerTeam } = summary;
  if (!rows.length) return null;
  const ordered = [...rows.filter((r) => r.team === viewerTeam), ...rows.filter((r) => r.team !== viewerTeam)];
  return (
    <table className="score-table">
      <thead>
        <tr>
          <th>Player</th>
          <th title="Kills / deaths">K/D</th>
          <th title="Damage dealt to enemy champions">Damage</th>
          <th title="Healing on yourself and allies, and damage your shields took off them">Protection</th>
          <th title="Seconds of control on enemies; a slow counts for less than a stun">Control</th>
          <th title={`Damage + protection + ${scoreRules.perControlSecond} a second of control + ${scoreRules.perKill} a kill`}>Score</th>
        </tr>
      </thead>
      <tbody>
        {ordered.map((r) => {
          const ch = getChampion(r.champion);
          const tile = TILES[r.champion];
          const side = r.team === viewerTeam ? "ally" : "enemy";
          return (
            <tr key={r.unit} className={`${side}${r.slot === viewerSlot ? " me" : ""}`} style={{ "--c": ch.color } as React.CSSProperties}>
              <td>
                <span className="score-who">
                  <span className="score-face">{tile ? <img src={tile} alt="" draggable={false} /> : null}</span>
                  {ch.name}
                  {r.slot === viewerSlot && <i>you</i>}
                  {r.mvp && <b className="mvp">MVP</b>}
                </span>
              </td>
              <td>
                {r.kills}/{r.deaths}
              </td>
              <td>{Math.round(r.damage)}</td>
              <td>{Math.round(r.protection)}</td>
              <td>{r.control.toFixed(1)} s</td>
              <td className="score-total">{r.score}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
