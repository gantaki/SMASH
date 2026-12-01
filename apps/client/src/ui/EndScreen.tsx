import { getChampion, rosterFor, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { TILES } from "./art.ts";
import { CHAMPION_EMBLEMS } from "./icons.ts";
import type { PlayMode } from "./Menu.tsx";

const DIFFICULTY_NAMES: Record<BotDifficulty, string> = { easy: "easy", normal: "normal", hard: "hard" };

export interface EndScreenProps {
  won: boolean;
  score: [number, number];
  mode: PlayMode;
  difficulty: BotDifficulty;
  champion: ChampionId;
  /** The arena of the match: the rematch picker offers its roster (rosterFor). */
  arena: ArenaId;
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
  mode,
  difficulty,
  champion,
  arena,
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
              {rosterFor(arena).map((ch) => {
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
