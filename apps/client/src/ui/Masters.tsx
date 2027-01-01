// Everyone's mastery (ADR 0071): who has played the champions the most, all of them together or one. The game server
// makes the board (`masters`); it is asked for at each opening.

import { useEffect, useId, useState } from "react";
import { getChampion, hasTitle, playableChampions, type ChampionId } from "@smash/content";
import { useLang } from "../i18n/locale.ts";
import { t } from "../i18n/t.ts";
import type { ServerLobby } from "../net/serverLobby.ts";
import { masterRows, type MasterRow } from "./masters.ts";
import { Title } from "./Mastery.tsx";
import { PickFace } from "./menuParts.tsx";
import { useDialog } from "./useDialog.ts";

/** Longer than the server waits for its database: after this, no answer is coming. */
const ANSWER_MS = 10_000;
/** Champions shown in a player's row; the rest are a number. */
const FACES = 6;

export function MastersButton({ onClick }: { onClick(): void }) {
  return (
    <button className="pill icon" aria-label={t("Players' mastery")} title={t("Players' mastery")} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 4h10v6a5 5 0 0 1-10 0z" />
        <path d="M7 6H3.5c0 3 1.2 5 4 5M17 6h3.5c0 3-1.2 5-4 5M12 15v5M8 20h8" />
      </svg>
    </button>
  );
}

export function MastersPanel({ lobby, onClose }: { lobby: ServerLobby; onClose(): void }) {
  const id = useId();
  const close = useDialog(onClose);
  const [champion, setChampion] = useState<ChampionId | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [late, setLate] = useState(false);
  const { masters, up, askMasters } = lobby;

  useEffect(() => {
    setLate(false);
    if (up) askMasters();
    const timer = window.setTimeout(() => setLate(true), ANSWER_MS);
    return () => window.clearTimeout(timer);
  }, [up, askMasters, attempt]);

  const failed = masters ? !masters.players : late;
  return (
    <div className="screen" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel how profile masters" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}>
        <div className="how-head">
          <h2 id={`${id}-title`}>{t("Players' mastery")}</h2>
          <button ref={close} className="pill" onClick={onClose}>
            {t("Close")}
          </button>
        </div>
        {failed ? (
          <div className="profile-note" role="alert">
            <p>{t("Could not load the players' mastery.")}</p>
            <button className="pill" onClick={() => setAttempt(attempt + 1)}>
              {t("Try again")}
            </button>
          </div>
        ) : !masters ? (
          <p className="profile-note" role="status">{t("Loading…")}</p>
        ) : (
          <>
            <div className="masters-pick" role="group" aria-label={t("Champion")}>
              <button className="masters-all" aria-pressed={champion === null} onClick={() => setChampion(null)}>
                {t("All")}
              </button>
              {playableChampions.map((c) => (
                <button key={c.id} className="face" aria-pressed={champion === c.id} aria-label={c.name} title={c.name} onClick={() => setChampion(c.id as ChampionId)}>
                  <PickFace pick={c.id as ChampionId} />
                </button>
              ))}
            </div>
            {/* Keyed by the champion: another list starts from its top. */}
            <Board key={champion} rows={masterRows(masters, champion)} champion={champion} />
          </>
        )}
      </div>
    </div>
  );
}

function Board({ rows, champion }: { rows: readonly MasterRow[]; champion: ChampionId | null }) {
  const language = useLang();
  const mine = rows.findIndex((r) => r.me);
  return (
    <div className="masters-board">
      <div className="masters-head">
        <h3>{champion ? getChampion(champion).name : t("All champions")}</h3>
        {mine >= 0 && <span>{t("Your place: {{n}}", { n: mine + 1 })}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="profile-empty">{t("Nobody has played online yet.")}</p>
      ) : (
        <ol className="profile-list">
          {rows.map((r, i) => (
            <li key={i} className={r.me ? "me" : undefined}>
              <span className="place">{i + 1}</span>
              <b>{r.name}</b>
              {champion && <Title champion={champion} level={r.champions[0]?.level} />}
              <span className="faces">
                {r.champions.slice(0, FACES).map((c) => (
                  <Face key={c.id} {...c} />
                ))}
                {r.champions.length > FACES && <small>+{r.champions.length - FACES}</small>}
              </span>
              <span className="tally">
                <b>{r.xp.toLocaleString(language)}</b> <small>{t("XP")}</small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** A champion with the level on its corner, gold at the last. */
function Face({ id, level }: { id: ChampionId; level: number }) {
  const text = t("{{name}}: mastery {{level}}", { name: getChampion(id).name, level });
  return (
    <i className={hasTitle(level) ? "master full" : "master"} role="img" aria-label={text} title={text}>
      <span className="face">
        <PickFace pick={id} />
      </span>
      <b>{level}</b>
    </i>
  );
}
