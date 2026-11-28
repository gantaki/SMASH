import { getChampion, playableChampions, type BotDifficulty, type ChampionId } from "@smash/content";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { TILES } from "./art.ts";
import { CHAMPION_EMBLEMS } from "./icons.ts";
import type { PlayMode } from "./Menu.tsx";

const DIFFICULTY_NAMES: Record<BotDifficulty, string> = { easy: "лёгкий", normal: "средний", hard: "сложный" };

export interface EndScreenProps {
  won: boolean;
  score: [number, number];
  mode: PlayMode;
  difficulty: BotDifficulty;
  champion: ChampionId;
  onlineRole: "host" | "guest" | null;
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
  onlineRole,
  online,
  onChampion,
  onRematch,
  onToggleOnlineRematch,
  onMenu,
}: EndScreenProps) {
  const picked = getChampion(champion);
  const onlineConnected = onlineRole !== null && online.status === "connected";
  const showPicker = !onlineRole || onlineConnected;

  const modeLabel = onlineRole
    ? "онлайн 1 на 1 (P2P)"
    : mode === "duel2"
      ? `2 на 2 · бот (${DIFFICULTY_NAMES[difficulty]})`
      : `бот (${DIFFICULTY_NAMES[difficulty]})`;

  return (
    <div className="screen">
      <div className="panel end" style={{ "--c": picked.color } as React.CSSProperties}>
        <h1 style={{ color: won ? "var(--ally)" : "var(--foe)" }}>{won ? "Победа" : "Поражение"}</h1>
        <p className="sub">
          Счёт {score[0]} : {score[1]} · {modeLabel}
        </p>

        {onlineRole && online.status !== "connected" && <p className="keys warn">Соперник покинул комнату.</p>}

        {onlineConnected && (
          <ul className="players end-players">
            <li className="ally">
              <span>
                {online.me.name} · {picked.name}
              </span>
              <i className={online.rematchState.mine ? "ready" : ""}>{online.rematchState.mine ? "готов к реваншу" : "выбирает"}</i>
            </li>
            {online.opponent && (
              <li className="enemy">
                <span>
                  {online.opponent.name} · {getChampion(online.opponent.champion).name}
                </span>
                <i className={online.rematchState.theirs ? "ready" : ""}>{online.rematchState.theirs ? "готов к реваншу" : "выбирает"}</i>
              </li>
            )}
          </ul>
        )}

        {showPicker && (
          <div className="end-pick">
            <div className="end-pick-head">
              <span>Чемпион для реванша</span>
              <b>
                {picked.name} · {picked.roleRu}
              </b>
            </div>
            <div className="champs end-champs" role="group" aria-label="Чемпион для реванша">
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
                    ? "Отменить"
                    : online.rematchState.theirs
                      ? "Соперник ждёт — Реванш!"
                      : "Реванш"}
                </button>
              )}
              <button className="ghost" onClick={onMenu}>
                Выйти в меню
              </button>
            </>
          ) : (
            <>
              <button className="go" onClick={onRematch}>
                Реванш
              </button>
              <button className="ghost" onClick={onMenu}>
                Выйти в меню
              </button>
            </>
          )}
        </div>

        {onlineConnected && online.rematchState.mine && <p className="play-note end-note">Ждём подтверждения соперника…</p>}
      </div>
    </div>
  );
}
